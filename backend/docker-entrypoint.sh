#!/bin/sh
set -eu

uv run --no-sync python - <<'PY'
import os
import socket
import time
from urllib.parse import urlparse

raw = os.environ["DATABASE_URL"].replace("postgresql+asyncpg", "postgresql", 1)
parsed = urlparse(raw)
host = parsed.hostname or "postgres"
port = parsed.port or 5432
for _ in range(60):
    try:
        with socket.create_connection((host, port), 2):
            break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit(f"Postgres {host}:{port} не ответил")
PY

uv run --no-sync alembic upgrade head
exec uv run --no-sync uvicorn app.main:app --host 0.0.0.0 --port 8000
