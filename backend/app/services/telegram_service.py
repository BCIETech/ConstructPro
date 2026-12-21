"""Telegram notifications, sent as a FastAPI/Starlette background task after the response.

Flow: log_activity() -> queue_notification() collects messages for the current request ->
TelegramNotifyMiddleware attaches send_telegram_messages() as the response's background task.
Recipients: every chat that subscribed by sending the bot "/start <TELEGRAM_JOIN_CODE>" (private chat or
group), found by a long-polling task started in the app lifespan, plus the optional TELEGRAM_CHAT_ID.
Disabled (no-op) until TELEGRAM_BOT_TOKEN is set in .env.
"""

import asyncio
import logging
from contextvars import ContextVar
from typing import List, Optional

import httpx
from starlette.background import BackgroundTask
from starlette.requests import Request

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.entities import TelegramChat

logger = logging.getLogger(__name__)

# One list per request, set by the middleware; None outside a request (scripts, tests) = ignore.
_pending: ContextVar[Optional[List[str]]] = ContextVar("telegram_pending", default=None)


def telegram_enabled() -> bool:
    return bool(settings.TELEGRAM_BOT_TOKEN)


def queue_notification(message: str) -> None:
    pending = _pending.get()
    if pending is not None and telegram_enabled():
        pending.append(message)


def _api(method: str) -> str:
    return f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/{method}"


def _set_chat(chat_id: str, active: bool, title: Optional[str] = None) -> None:
    db = SessionLocal()
    try:
        row = db.query(TelegramChat).filter(TelegramChat.chat_id == chat_id).first()
        if row:
            row.active = active
            row.title = title or row.title
        elif active:
            db.add(TelegramChat(chat_id=chat_id, title=title, active=True))
        db.commit()
    finally:
        db.close()


def send_telegram_messages(messages: List[str]) -> None:
    """Runs after the response is sent; must never raise (a failed notification can't break an order)."""
    try:
        db = SessionLocal()
        try:
            chat_ids = {c.chat_id for c in db.query(TelegramChat).filter(TelegramChat.active.is_(True)).all()}
        finally:
            db.close()
    except Exception as exc:  # noqa: BLE001
        logger.warning("Telegram recipients lookup failed: %s", type(exc).__name__)
        chat_ids = set()
    if settings.TELEGRAM_CHAT_ID:
        chat_ids.add(settings.TELEGRAM_CHAT_ID)

    for chat_id in chat_ids:
        for text in messages:
            try:
                r = httpx.post(_api("sendMessage"), json={"chat_id": chat_id, "text": text}, timeout=10)
                if r.status_code in (400, 403) and chat_id != settings.TELEGRAM_CHAT_ID:
                    _set_chat(chat_id, False)  # blocked the bot / kicked from the group / chat gone
                    break
                if r.status_code != 200:
                    logger.warning("Telegram send failed: %s %s", r.status_code, r.text[:200])
            except Exception as exc:  # noqa: BLE001
                # Don't log the exception text: httpx errors can include the URL, which contains the bot token.
                logger.warning("Telegram send error: %s", type(exc).__name__)


def _handle_update(u: dict) -> Optional[tuple]:
    """Returns (chat_id, active, title, reply_text) for an update that changes a subscription, else None."""
    member = u.get("my_chat_member")
    if member and member.get("new_chat_member", {}).get("status") in ("left", "kicked"):
        return str(member["chat"]["id"]), False, None, None
    msg = u.get("message") or {}
    text = (msg.get("text") or "").strip()
    chat = msg.get("chat") or {}
    if not text.startswith("/") or "id" not in chat:
        return None
    cmd, _, arg = text.partition(" ")
    cmd = cmd.split("@")[0].lower()
    title = chat.get("title") or chat.get("first_name") or chat.get("username")
    if cmd == "/start":
        code = settings.TELEGRAM_JOIN_CODE
        if code and arg.strip() != code:
            return str(chat["id"]), None, title, "Send /start followed by the join code to subscribe."
        return str(chat["id"]), True, title, "Subscribed. You will get ConstructPro notifications here. Send /stop to unsubscribe."
    if cmd == "/stop":
        return str(chat["id"]), False, title, "Unsubscribed."
    return None


async def poll_telegram_updates() -> None:
    """Long-polls getUpdates so users/groups can subscribe with /start. Run one instance only (one backend worker)."""
    offset = None
    async with httpx.AsyncClient(timeout=40) as client:
        while True:
            try:
                r = await client.post(_api("getUpdates"), json={
                    "offset": offset, "timeout": 30, "allowed_updates": ["message", "my_chat_member"],
                })
                if r.status_code != 200:
                    logger.warning("Telegram getUpdates failed: %s (webhook set, or another instance polling?)", r.status_code)
                    await asyncio.sleep(30)
                    continue
                for u in r.json().get("result", []):
                    offset = u["update_id"] + 1
                    change = _handle_update(u)
                    if not change:
                        continue
                    chat_id, active, title, reply = change
                    if active is not None:
                        await asyncio.to_thread(_set_chat, chat_id, active, title)
                    if reply:
                        await client.post(_api("sendMessage"), json={"chat_id": chat_id, "text": reply})
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                logger.warning("Telegram polling error: %s", type(exc).__name__)
                await asyncio.sleep(10)


async def telegram_notify_middleware(request: Request, call_next):
    """Collect this request's notifications, then send them as the response's background task."""
    if not telegram_enabled():
        return await call_next(request)
    messages: List[str] = []
    token = _pending.set(messages)
    try:
        response = await call_next(request)
    finally:
        _pending.reset(token)
    if messages and response.status_code < 400:
        response.background = BackgroundTask(send_telegram_messages, messages)
    return response
