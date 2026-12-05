#!/usr/bin/env bash
# =============================================================================
# build_run.sh — сборка и деплой Action Hub на этапе разработки.
#
# Запуск сервисов описан в docker-compose.yml (postgres, api, web).
# Этот скрипт собирает образы API и веба и поднимает тот же compose.
#
#   ./build_run.sh              # сборка + деплой
#   ./build_run.sh build        # только сборка образов
#   ./build_run.sh run          # деплой уже собранных образов
#   ./build_run.sh clean        # очистка артефактов сборки
# =============================================================================
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

REQUIRED_KEYS=(
  API_PORT WEB_PORT DEV_PORT
  API_IMAGE WEB_IMAGE
  TZ PYTHON_VERSION UV_VERSION
  POSTGRES_IMAGE POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB
  POSTGRES_HOST POSTGRES_PORT POSTGRES_IPV4 DOCKER_SUBNET
  COOKIE_SECURE
)

log() { printf '[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
die() { printf '[%s] ОШИБКА: %s\n' "$(date '+%H:%M:%S')" "$*" >&2; exit 1; }

usage() {
  cat <<EOF
Использование: $0 [build|run|clean]

  (без параметров)  собрать образы API и веба и поднять docker-compose.yml
  build             только сборка образов
  run               поднять сервисы из docker-compose.yml
  clean             очистка build/

Сервисы: postgres (наружу не публикуется), api, web.
Параметры деплоя читаются из .env (образец — .env.example).
EOF
}

parse_args() {
  ACTION="all"
  for arg in "$@"; do
    case "$arg" in
      -h|--help) usage; exit 0 ;;
      build|run|clean) ACTION="$arg" ;;
      *) die "Неизвестный параметр: $arg. См. --help" ;;
    esac
  done
}

load_env_file() {
  local file="$1"
  [[ -f "$file" ]] || die "Нет ${file}. Скопируйте .env.example в .env"
  log "Читаю переменные из $file"
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ -z "$line" || "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]] || continue
    key="${line%%=*}"
    value="${line#*=}"
    value="${value%\"}"; value="${value#\"}"
    value="${value%\'}"; value="${value#\'}"
    if [[ -z "${!key+x}" ]]; then
      export "$key=$value"
    fi
  done <"$file"
}

apply_env() {
  ENV_FILE="${ENV_FILE:-.env}"
  load_env_file "$ENV_FILE"
  local key
  for key in "${REQUIRED_KEYS[@]}"; do
    [[ -n "${!key:-}" ]] || die "В ${ENV_FILE} нет ${key}"
  done
  BUILD_DIR="${BUILD_DIR:-build}"
  export API_PORT WEB_PORT TZ PYTHON_VERSION UV_VERSION API_IMAGE WEB_IMAGE
  CACHE_DIR="${BUILD_DIR}/cache"
  SOURCE_HASH_FILE="${CACHE_DIR}/source.hash"
  NEED_REBUILD=1
}

ensure_docker() {
  if docker info >/dev/null 2>&1; then
    DOCKER=(docker)
  elif command -v sudo >/dev/null 2>&1 && sudo -n docker info >/dev/null 2>&1; then
    DOCKER=(sudo docker)
  else
    die "Docker недоступен. Запустите Docker или добавьте пользователя в группу docker."
  fi
  if ! "${DOCKER[@]}" compose version >/dev/null 2>&1; then
    die "Нужен Docker Compose (docker compose)."
  fi
}

compose() {
  "${DOCKER[@]}" compose "$@"
}

ensure_dirs() {
  mkdir -p "$BUILD_DIR" "$CACHE_DIR"
  if [[ -f .gitignore ]] && ! grep -qE '^/?build/?$' .gitignore; then
    printf '\n# build_run.sh\nbuild/\n' >>.gitignore
  fi
}

source_hash() {
  if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    git ls-files -z -- backend frontend build_run.sh docker-compose.yml \
      | xargs -0 sha256sum 2>/dev/null | sha256sum | awk '{print $1}'
    return 0
  fi
  find backend frontend docker-compose.yml build_run.sh -type f \
    ! -path '*/node_modules/*' ! -path '*/.venv/*' ! -path '*/dist/*' \
    ! -path '*/__pycache__/*' -print0 \
    | sort -z | xargs -0 sha256sum | sha256sum | awk '{print $1}'
}

detect_source_changes() {
  log "Проверяю изменения исходников"
  local hash=""
  hash="$(source_hash || true)"
  if [[ -z "$hash" ]]; then
    log "Не удалось вычислить хэш исходников — выполняю повторную сборку"
    NEED_REBUILD=1
    return 0
  fi
  if [[ -f "$SOURCE_HASH_FILE" ]] && [[ "$(cat "$SOURCE_HASH_FILE")" == "$hash" ]]; then
    if "${DOCKER[@]}" image inspect "$API_IMAGE" >/dev/null 2>&1 \
      && "${DOCKER[@]}" image inspect "$WEB_IMAGE" >/dev/null 2>&1; then
      log "Изменений нет — пропускаю сборку образов"
      NEED_REBUILD=0
      return 0
    fi
  fi
  log "Нужна сборка образов API и веба"
  NEED_REBUILD=1
  printf '%s\n' "$hash" >"${CACHE_DIR}/source.hash.next"
}

docker_build_images() {
  log "Собираю образы через docker compose"
  DOCKER_BUILDKIT=1 compose build api web
  if [[ -f "${CACHE_DIR}/source.hash.next" ]]; then
    mv -f "${CACHE_DIR}/source.hash.next" "$SOURCE_HASH_FILE"
  fi
}

port_busy() {
  local port="$1"
  if ss -lntH 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${port}$"; then
    return 0
  fi
  return 1
}

ensure_ports_free() {
  if port_busy "$API_PORT"; then
    die "Порт API ${API_PORT} занят другим процессом. Задайте свободный API_PORT."
  fi
  if port_busy "$WEB_PORT"; then
    die "Порт веба ${WEB_PORT} занят другим процессом. Задайте свободный WEB_PORT."
  fi
  log "Порты свободны: API ${API_PORT}, веб ${WEB_PORT}. Postgres наружу не публикуется."
}

wait_ready() {
  local title="$1"
  shift
  local i
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30; do
    if "$@" >/dev/null 2>&1; then
      log "${title} отвечает"
      return 0
    fi
    sleep 2
  done
  compose logs --tail 80 api web || true
  die "${title} не ответил"
}

api_ready() {
  compose exec -T api uv run --no-sync python -c 'import urllib.request
try:
    urllib.request.urlopen("http://127.0.0.1:8000/api/v1/auth/me", timeout=2)
except Exception as exc:
    raise SystemExit(0 if getattr(exc, "code", None) == 401 else 1)'
}

web_ready() {
  compose exec -T web wget -q -O /dev/null http://127.0.0.1/
}

deploy_compose() {
  log "Останавливаю api и web, чтобы освободить порты"
  compose stop api web >/dev/null 2>&1 || true
  ensure_ports_free
  log "Поднимаю docker-compose.yml"
  if ! compose up -d; then
    compose logs --tail 80 api web || true
    die "docker compose up не удался"
  fi
  wait_ready "API" api_ready
  wait_ready "Веб" web_ready
  log "Готово: http://127.0.0.1:${WEB_PORT}/"
  log "API: http://127.0.0.1:${API_PORT}/"
  log "Логи: ${DOCKER[*]} compose logs -f api web"
}

clean_build() {
  log "Очищаю ${BUILD_DIR}/"
  rm -rf "${BUILD_DIR}"
  log "Очистка завершена"
}

do_build() {
  ensure_dirs
  detect_source_changes
  if [[ "$NEED_REBUILD" -eq 0 ]]; then
    return 0
  fi
  docker_build_images
}

main() {
  parse_args "$@"
  apply_env
  log "Действие=${ACTION}, веб=${WEB_PORT}, API=${API_PORT}"
  case "$ACTION" in
    clean) clean_build ;;
    build)
      ensure_docker
      do_build
      log "Сборка завершена"
      ;;
    run)
      ensure_docker
      ensure_dirs
      deploy_compose
      ;;
    all)
      ensure_docker
      do_build
      deploy_compose
      ;;
  esac
}

main "$@"
