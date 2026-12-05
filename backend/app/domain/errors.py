class AppError(Exception):
    code = "error"
    status = 400
    message = "Ошибка"

    def __init__(self, message: str | None = None, details: object = None) -> None:
        self.message = message or self.message
        self.details = details
        super().__init__(self.message)


class EmailTaken(AppError):
    code = "email_taken"
    status = 409
    message = "Этот email уже зарегистрирован"


class InvalidCredentials(AppError):
    code = "invalid_credentials"
    status = 401
    message = "Неверный email или пароль"


class InvalidInterval(AppError):
    code = "invalid_interval"
    status = 422
    message = "Окончание позже начала"


class InvalidWorkHours(AppError):
    code = "invalid_work_hours"
    status = 422
    message = "Окончание рабочего времени позже начала"


class InvalidReminderMinutes(AppError):
    code = "invalid_reminder_minutes"
    status = 422
    message = "Напоминание — от 1 до 1440 минут"


class SubscriptionLimit(AppError):
    code = "subscription_limit"
    status = 409
    message = "Уже 10 устройств принимают пуш"


class InvalidPushSubscription(AppError):
    code = "invalid_push_subscription"
    status = 422
    message = "Подписка браузера неполная"


class PushNotConfigured(AppError):
    code = "push_not_configured"
    status = 503
    message = "Пуш на сервере не настроен"


class InvalidTimezone(AppError):
    code = "invalid_timezone"
    status = 422
    message = "Неизвестный часовой пояс"


class RateLimited(AppError):
    code = "rate_limited"
    status = 429
    message = "Слишком много попыток, подождите немного"


class Unauthorized(AppError):
    code = "unauthorized"
    status = 401
    message = "Нужен вход"


class AccessExpired(Unauthorized):
    code = "access_expired"
    message = "Сессия требует обновления"


class SessionInvalid(Unauthorized):
    code = "session_invalid"
    message = "Сессия недействительна"


class NotFound(AppError):
    code = "not_found"
    status = 404
    message = "Не найдено"


class InvalidLabel(AppError):
    code = "invalid_label"
    status = 422
    message = "Метка длиннее 80 символов"


class InvalidProject(AppError):
    code = "invalid_project"
    status = 422
    message = "Проект длиннее 200 символов"


class ProjectTaken(AppError):
    code = "project_taken"
    status = 409
    message = "Такой проект уже есть"


class NoteLinkLimit(AppError):
    code = "note_link_limit"
    status = 422
    message = "Не больше 20 связей"


class InvalidTaskParent(AppError):
    code = "invalid_task_parent"
    status = 422
    message = "Подзадача вкладывается только в задачу без родителя"


class InvalidNoteParent(AppError):
    code = "invalid_note_parent"
    status = 422
    message = "Заметка не вкладывается сама в себя"


class InvalidLink(AppError):
    code = "invalid_link"
    status = 422
    message = "Не больше 20 ссылок, каждая до 2000 символов"


class InvalidSiyuanDomain(AppError):
    code = "invalid_siyuan_domain"
    status = 422
    message = "Домен SiYuan — имя хоста без пути"


class LabelTaken(AppError):
    code = "label_taken"
    status = 409
    message = "Такая метка уже есть"


class SeriesDeadline(AppError):
    code = "series_deadline"
    status = 422
    message = "У серии нет дедлайна"


class SeriesShape(AppError):
    code = "series_shape"
    status = 422
    message = "Повтор включается у задачи на календаре, без родителя и без подзадач"


class SeriesEnded(AppError):
    code = "series_ended"
    status = 422
    message = "У серии больше нет появлений"


class NextOccurrenceTouched(AppError):
    code = "next_occurrence_touched"
    status = 422
    message = "Следующее появление уже изменено"


class InvalidRRule(AppError):
    code = "invalid_rrule"
    status = 422
    message = "Такое правило повтора не поддерживается"


class RitualDay(AppError):
    code = "ritual_day"
    status = 422
    message = "Время ритуала ставится на сегодня"


class RitualPickTaken(AppError):
    code = "ritual_pick"
    status = 409
    message = "Эта задача уже выбрана"


class RitualHidden(AppError):
    code = "ritual_hidden"
    status = 422
    message = "Эту задачу ритуал не показывает"


class ExchangeUnavailable(AppError):
    code = "exchange_unavailable"
    status = 503
    message = "Сервер не готов хранить пароль Exchange"


class ExchangeRejected(AppError):
    code = "exchange_rejected"
    status = 422
    message = "Не удалось подключиться к Exchange"
