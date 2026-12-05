"""Web Push through pywebpush. The private VAPID key stays on the server."""

import json
from typing import Protocol

import structlog
from py_vapid import Vapid
from pywebpush import WebPushException, webpush

from app.config import Settings

log = structlog.get_logger()


def signing_key(private: str) -> str | Vapid | None:
    """A PEM stored as one line must be loaded before pywebpush sees it."""
    text = private.replace("\\n", "\n").strip()
    if not text:
        return None
    if "-----BEGIN" in text:
        return Vapid.from_pem(text.encode())
    return text


def device_of(user_agent: str) -> str:
    """Android subscriptions are the phone. Every other agent is the computer."""
    if "Android" in user_agent:
        return "phone"
    return "computer"


def accepts(channel: str, user_agent: str) -> bool:
    if channel == "both":
        return True
    return channel == device_of(user_agent)


class PushPoster(Protocol):
    def post(self, endpoint: str, p256dh: str, auth: str, payload: str, ttl: int) -> int: ...


class WebPushGateway:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def post(self, endpoint: str, p256dh: str, auth: str, payload: str, ttl: int) -> int:
        private = signing_key(self.settings.vapid_private_key)
        if private is None or not self.settings.vapid_public_key:
            log.error("push_not_configured")
            return 0
        try:
            webpush(
                subscription_info={
                    "endpoint": endpoint,
                    "keys": {"p256dh": p256dh, "auth": auth},
                },
                data=payload,
                vapid_private_key=private,
                vapid_claims={"sub": self.settings.vapid_subject},
                ttl=ttl,
            )
        except WebPushException as exc:
            response = getattr(exc, "response", None)
            status = int(response.status_code) if response is not None else 0
            log.info("push_rejected", status=status)
            return status
        except Exception as exc:
            log.error("push_failed", error=str(exc))
            return 0
        return 201


def payload_of(
    title: str,
    object_id: str,
    object_type: str,
    starts_at: str,
    notice_id: str,
    body: str = "Напоминание",
) -> str:
    return json.dumps(
        {
            "title": title,
            "body": body,
            "object_id": object_id,
            "object_type": object_type,
            "object_starts_at": starts_at,
            "notice_id": notice_id,
        },
        ensure_ascii=False,
    )
