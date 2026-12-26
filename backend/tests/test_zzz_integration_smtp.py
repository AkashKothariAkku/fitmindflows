"""Real SMTP delivery into an in-process aiosmtpd sink (STARTTLS off): verify-email, forgot-password and lead-notification mails
are actually transmitted over the SMTP protocol and their content is checked. Links must be built from SITE_URL."""
import asyncio
import email
import re
import socket
import uuid
from email import policy

import pytest
from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult, LoginPassword

from app.core.config import settings
from app.services.notify import send_email

SITE = "https://www.fitmindflows.example"


class Sink:
    def __init__(self):
        self.messages: list[dict] = []

    async def handle_DATA(self, server, session, envelope):
        msg = email.message_from_bytes(envelope.content, policy=policy.default)
        body = msg.get_body(preferencelist=("plain",))
        self.messages.append({"mail_from": envelope.mail_from, "rcpt": list(envelope.rcpt_tos), "msg": msg,
                              "text": body.get_content() if body else "", "authenticated": bool(getattr(session, "authenticated", False))})
        return "250 OK queued"


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture
def sink(monkeypatch):
    handler = Sink()
    port = _free_port()
    ctl = Controller(handler, hostname="127.0.0.1", port=port)  # no TLS, no auth: a plain local sink
    ctl.start()
    monkeypatch.setattr(settings, "smtp_host", "127.0.0.1")
    monkeypatch.setattr(settings, "smtp_port", port)
    monkeypatch.setattr(settings, "smtp_user", "")
    monkeypatch.setattr(settings, "smtp_password", "")
    monkeypatch.setattr(settings, "smtp_starttls", False)
    monkeypatch.setattr(settings, "smtp_ssl", False)
    monkeypatch.setattr(settings, "site_url", SITE)
    monkeypatch.setattr(settings, "next_public_site_url", "")
    monkeypatch.setattr(settings, "email_from", "FitMindFlows <noreply@fitmindflows.example>")
    monkeypatch.setattr(settings, "leads_notify_email", "leads@fitmindflows.example")
    yield handler
    ctl.stop()


async def _wait_for(sink: Sink, n: int, timeout=8.0, rcpt=None):
    for _ in range(int(timeout / 0.05)):
        found = [m for m in sink.messages if rcpt is None or rcpt in m["rcpt"]]
        if len(found) >= n:
            return found
        await asyncio.sleep(0.05)
    raise AssertionError(f"expected {n} mail(s) to {rcpt}, sink has {[(m['rcpt'], m['msg']['Subject']) for m in sink.messages]}")


def _token(text: str, path: str) -> str:
    m = re.search(re.escape(SITE) + path + r"\?token=([\w\-.]+)", text)
    assert m, f"no {path} link on {SITE} in mail body:\n{text}"
    return m.group(1)


async def test_verify_email_is_delivered_over_smtp_and_link_works(client, sink):
    addr = f"smtp-{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/auth/signup", json={"full_name": "Mail Tester", "email": addr, "password": "Passw0rd!x"})
    assert r.status_code == 201
    (m,) = await _wait_for(sink, 1, rcpt=addr)
    assert m["mail_from"] == "noreply@fitmindflows.example"
    assert m["msg"]["From"] == "FitMindFlows <noreply@fitmindflows.example>" and m["msg"]["To"] == addr
    assert m["msg"]["Subject"] == "Verify your FitMindFlows email"
    assert "Hi Mail Tester" in m["text"] and "48 hours" in m["text"]
    token = _token(m["text"], "/verify-email")
    assert token == r.json()["dev_verify_token"]  # the mailed link carries the real token
    assert (await client.post("/auth/verify-email", json={"token": token})).json() == {"ok": True, "already_verified": False}
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert (await client.get("/auth/me", headers=h)).json()["is_verified"] is True


async def test_forgot_password_mail_delivered_and_reset_link_works(client, sink):
    addr = f"smtp-{uuid.uuid4().hex[:8]}@example.com"
    await client.post("/auth/signup", json={"full_name": "Forgetful", "email": addr, "password": "OldPassw0rd!"})
    await _wait_for(sink, 1, rcpt=addr)  # verification mail
    r = await client.post("/auth/forgot-password", json={"email": addr})
    assert r.status_code == 200
    mails = await _wait_for(sink, 2, rcpt=addr)
    m = next(x for x in mails if "Reset" in x["msg"]["Subject"])
    assert m["msg"]["Subject"] == "Reset your FitMindFlows password" and "30 minutes" in m["text"]
    token = _token(m["text"], "/reset-password")
    assert (await client.post("/auth/reset-password", json={"token": token, "new_password": "NewPassw0rd!"})).status_code == 200
    assert (await client.post("/auth/login", json={"email": addr, "password": "NewPassw0rd!"})).status_code == 200
    assert (await client.post("/auth/login", json={"email": addr, "password": "OldPassw0rd!"})).status_code == 401
    # unknown address: same 200 response, and no mail is sent
    ghost = f"ghost-{uuid.uuid4().hex[:8]}@example.com"
    assert (await client.post("/auth/forgot-password", json={"email": ghost})).status_code == 200
    await asyncio.sleep(0.5)
    assert not [x for x in sink.messages if ghost in x["rcpt"]]


async def test_lead_notification_delivered_to_ops_inbox(client, sink):
    name = f"Lead {uuid.uuid4().hex[:6]}"
    r = await client.post("/public/leads", json={"type": "free_trial", "name": name, "phone": "9876543210", "email": "lead@example.com", "message": "Interested in HIIT batches"})
    assert r.status_code == 201
    (m,) = await _wait_for(sink, 1, rcpt="leads@fitmindflows.example")
    assert m["msg"]["Subject"] == f"[FitMindFlows] New free_trial lead - {name}"
    for needle in (name, "+919876543210", "lead@example.com", "Interested in HIIT batches"):
        assert needle in m["text"]


async def test_smtp_auth_credentials_are_used_when_configured(monkeypatch):
    seen = {}

    def authenticator(server, session, envelope, mechanism, auth_data):
        seen["creds"] = (auth_data.login, auth_data.password) if isinstance(auth_data, LoginPassword) else None
        ok = seen["creds"] == (b"smtp-user@example.com", b"app-password")
        return AuthResult(success=ok, handled=True)

    handler = Sink()
    port = _free_port()
    ctl = Controller(handler, hostname="127.0.0.1", port=port, authenticator=authenticator, auth_required=True, auth_require_tls=False)
    ctl.start()
    try:
        monkeypatch.setattr(settings, "smtp_host", "127.0.0.1")
        monkeypatch.setattr(settings, "smtp_port", port)
        monkeypatch.setattr(settings, "smtp_starttls", False)
        monkeypatch.setattr(settings, "smtp_user", "smtp-user@example.com")
        monkeypatch.setattr(settings, "smtp_password", "wrong")
        assert await send_email("a@example.com", "s", "b") is False  # bad password -> reported, not raised
        monkeypatch.setattr(settings, "smtp_password", "app-password")
        assert await send_email("a@example.com", "hello", "body text") is True
        assert seen["creds"] == (b"smtp-user@example.com", b"app-password")
        assert handler.messages[-1]["msg"]["Subject"] == "hello"
    finally:
        ctl.stop()


async def test_starttls_default_fails_against_a_non_tls_server_and_smtp_down_is_survivable(client, sink, monkeypatch):
    monkeypatch.setattr(settings, "smtp_starttls", True)  # production default; the sink has no TLS, so delivery must fail...
    assert await send_email("a@example.com", "s", "b") is False
    monkeypatch.setattr(settings, "smtp_starttls", False)
    monkeypatch.setattr(settings, "smtp_port", 1)  # ...and a dead port must not break the API request that triggered the mail
    addr = f"smtp-{uuid.uuid4().hex[:8]}@example.com"
    r = await client.post("/auth/signup", json={"full_name": "Down Tester", "email": addr, "password": "Passw0rd!x"})
    assert r.status_code == 201
    assert (await client.post("/auth/forgot-password", json={"email": addr})).status_code == 200
    assert (await client.post("/public/leads", json={"type": "contact", "name": "Still Works", "phone": "9876500000"})).status_code == 201


async def test_unconfigured_smtp_falls_back_to_console(monkeypatch):
    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_user", "x@gmail.com")
    monkeypatch.setattr(settings, "smtp_password", "")
    assert await send_email("a@example.com", "s", "b") is False  # gmail-style config without a password: console only, no connection attempt
