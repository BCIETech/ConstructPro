from unittest import mock

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core.config import settings
from app.services import telegram_service as t
from app.services.sales_workflow_service import log_activity


def _client():
    app = FastAPI()
    app.middleware("http")(t.telegram_notify_middleware)

    @app.post("/ok")
    def ok():
        log_activity(mock.Mock(), "2026-01-01", "Order SO-1 created")
        return {}

    @app.post("/bad")
    def bad():
        log_activity(mock.Mock(), "2026-01-01", "rolled back")
        raise HTTPException(400, "x")

    return TestClient(app)


def test_sends_only_on_success():
    with mock.patch.object(settings, "TELEGRAM_BOT_TOKEN", "x"), mock.patch.object(settings, "TELEGRAM_CHAT_ID", "1"), \
            mock.patch.object(t, "send_telegram_messages") as send:
        c = _client()
        c.post("/bad")
        assert not send.called
        c.post("/ok")
        send.assert_called_once_with(["Order SO-1 created"])


def test_disabled_without_token():
    with mock.patch.object(settings, "TELEGRAM_BOT_TOKEN", ""), mock.patch.object(t, "send_telegram_messages") as send:
        _client().post("/ok")
        assert not send.called
