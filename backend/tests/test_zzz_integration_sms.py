"""OTP SMS through fake MSG91 / Twilio HTTP servers (MSG91_API_BASE / TWILIO_API_BASE): request shape, delivery of the code that
/auth/otp/verify then accepts, and failure handling (provider down / rejecting / unconfigured -> 503, no OTP leaked or left live)."""
import base64
import logging
import re

import pytest

from app.core.config import settings
from app.core.redis import get_redis
from app.services.notify import send_sms
from tests.fakes.sms import FakeSms

FIXED_OTP = "482913"


@pytest.fixture(scope="module")
def fake():
    f = FakeSms().start()
    yield f
    f.stop()


@pytest.fixture(autouse=True)
def _reset(fake, monkeypatch):
    fake.mode = "ok"
    fake.msg91.clear()
    fake.twilio.clear()
    monkeypatch.setattr(settings, "msg91_api_base", fake.msg91_base)
    monkeypatch.setattr(settings, "msg91_auth_key", fake.msg91_authkey)
    monkeypatch.setattr(settings, "msg91_template_id", "tmpl_otp_123")
    monkeypatch.setattr(settings, "twilio_api_base", fake.twilio_base)
    monkeypatch.setattr(settings, "twilio_account_sid", fake.twilio_sid)
    monkeypatch.setattr(settings, "twilio_auth_token", fake.twilio_token)
    monkeypatch.setattr(settings, "twilio_from", "+15005550006")
    monkeypatch.setattr("app.api.v1.auth.router.random_otp", lambda: FIXED_OTP)


async def _otp_key_exists(phone: str) -> bool:
    return bool(await get_redis().exists(f"otp:{phone}"))


async def test_msg91_request_shape_and_end_to_end_login(client, fake, monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "msg91")
    r = await client.post("/auth/otp/request", json={"phone": "9812300001"})
    assert r.status_code == 200
    assert r.json() == {"ok": True, "expires_in": 300}  # provider != console: the code is NOT echoed back
    (call,) = fake.msg91
    assert call["headers"]["authkey"] == fake.msg91_authkey and call["headers"]["content-type"].startswith("application/json")
    assert call["json"] == {"template_id": "tmpl_otp_123", "recipients": [{"mobiles": "919812300001", "otp": FIXED_OTP}]}
    ok = await client.post("/auth/otp/verify", json={"phone": "9812300001", "otp": FIXED_OTP, "full_name": "Sms User"})
    assert ok.status_code == 200 and ok.json()["user"]["phone"] == "+919812300001"
    assert (await client.post("/auth/otp/verify", json={"phone": "9812300001", "otp": FIXED_OTP})).status_code == 400  # single use


async def test_twilio_request_shape_and_end_to_end_login(client, fake, monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "twilio")
    r = await client.post("/auth/otp/request", json={"phone": "+919812300002"})
    assert r.status_code == 200 and "dev_otp" not in r.json()
    (call,) = fake.twilio
    assert call["sid"] == fake.twilio_sid
    scheme, _, cred = call["headers"]["authorization"].partition(" ")
    assert scheme == "Basic" and base64.b64decode(cred).decode() == f"{fake.twilio_sid}:{fake.twilio_token}"
    assert call["headers"]["content-type"].startswith("application/x-www-form-urlencoded")
    assert call["form"]["To"] == "+919812300002" and call["form"]["From"] == "+15005550006"
    assert re.search(rf"\b{FIXED_OTP}\b", call["form"]["Body"]) and "5 minutes" in call["form"]["Body"]
    assert (await client.post("/auth/otp/verify", json={"phone": "+919812300002", "otp": FIXED_OTP})).status_code == 200
    assert (await client.post("/auth/otp/verify", json={"phone": "+919812300002", "otp": "000000"})).status_code == 400


@pytest.mark.parametrize("provider,mode", [("msg91", "http500"), ("msg91", "msg91_error_200"), ("twilio", "http500"), ("twilio", "twilio_400")])
async def test_provider_failure_gives_clear_error_and_leaks_no_otp(client, fake, monkeypatch, caplog, provider, mode):
    monkeypatch.setattr(settings, "sms_provider", provider)
    fake.mode = mode
    phone = "9812300010"
    with caplog.at_level(logging.DEBUG):
        r = await client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 503
    assert "could not send" in r.json()["detail"].lower()
    assert FIXED_OTP not in r.text and "dev_otp" not in r.text
    assert FIXED_OTP not in caplog.text  # nothing logged the code either
    assert not await _otp_key_exists("+91" + phone)  # no live code left behind that nobody received
    assert (await client.post("/auth/otp/verify", json={"phone": phone, "otp": FIXED_OTP})).status_code == 400


async def test_provider_unreachable_is_503(client, monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "msg91")
    monkeypatch.setattr(settings, "msg91_api_base", "http://127.0.0.1:1/msg91")
    r = await client.post("/auth/otp/request", json={"phone": "9812300011"})
    assert r.status_code == 503 and FIXED_OTP not in r.text


async def test_wrong_credentials_rejected_by_provider(client, fake, monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "msg91")
    monkeypatch.setattr(settings, "msg91_auth_key", "not-the-key")
    assert (await client.post("/auth/otp/request", json={"phone": "9812300012"})).status_code == 503
    monkeypatch.setattr(settings, "sms_provider", "twilio")
    monkeypatch.setattr(settings, "twilio_auth_token", "bad-token")
    assert (await client.post("/auth/otp/request", json={"phone": "9812300013"})).status_code == 503


async def test_selected_but_unconfigured_provider_fails_instead_of_logging_the_code(client, fake, monkeypatch, caplog):
    monkeypatch.setattr(settings, "sms_provider", "msg91")
    monkeypatch.setattr(settings, "msg91_auth_key", "")
    with caplog.at_level(logging.DEBUG):
        r = await client.post("/auth/otp/request", json={"phone": "9812300014"})
    assert r.status_code == 503 and fake.msg91 == []
    assert FIXED_OTP not in caplog.text and "[SMS console]" not in caplog.text  # used to silently console-log the OTP and report success
    monkeypatch.setattr(settings, "sms_provider", "carrier-pigeon")
    assert await send_sms("+919812300015", "x") is False


async def test_console_provider_unchanged_dev_echo(client, monkeypatch):
    monkeypatch.setattr(settings, "sms_provider", "console")
    r = await client.post("/auth/otp/request", json={"phone": "9812300016"})
    assert r.status_code == 200 and r.json()["dev_otp"] == FIXED_OTP
