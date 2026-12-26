"""Google sign-in through the real google-auth `verify_oauth2_token` path: RSA-signed RS256 ID tokens, verified against certs
served by a local fake (google-auth's cert URL constant is pointed at it). Nothing in app code is mocked."""
import uuid

import pytest
from google.oauth2 import id_token as g_id_token
from sqlalchemy import select

from app.core.config import settings
from app.db.session import SessionLocal
from app.models import User
from tests.fakes.google import FakeGoogle

CLIENT_ID = "1234567890-fitmindflows.apps.googleusercontent.com"


@pytest.fixture(scope="module")
def google():
    g = FakeGoogle().start()
    yield g
    g.stop()


@pytest.fixture(autouse=True)
def _wire(google, monkeypatch):
    monkeypatch.setattr(g_id_token, "_GOOGLE_OAUTH2_CERTS_URL", google.certs_url)
    monkeypatch.setattr(settings, "google_client_id", CLIENT_ID)


def _mail() -> str:
    return f"g-{uuid.uuid4().hex[:8]}@example.com"


async def _login(client, token):
    return await client.post("/auth/google", json={"id_token": token})


async def test_valid_token_creates_verified_member_and_returns_session(client, google):
    email = _mail()
    r = await _login(client, google.token(CLIENT_ID, email=email, name="Gina Google", sub="sub-" + uuid.uuid4().hex[:10]))
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["access_token"] and j["refresh_token"]
    assert j["user"]["email"] == email and j["user"]["full_name"] == "Gina Google" and j["user"]["is_verified"] is True
    assert j["user"]["role_name"] == "member" and j["user"]["avatar_url"].startswith("https://")
    assert google.cert_fetches >= 1  # the signing cert was actually fetched over HTTP
    me = await client.get("/auth/me", headers={"Authorization": f"Bearer {j['access_token']}"})
    assert me.json()["email"] == email


async def test_existing_email_account_is_linked_not_duplicated(client, google):
    email = _mail()
    await client.post("/auth/signup", json={"full_name": "Local First", "email": email, "password": "Passw0rd!x"})
    sub = "sub-" + uuid.uuid4().hex[:10]
    r = await _login(client, google.token(CLIENT_ID, email=email, sub=sub))
    assert r.status_code == 200 and r.json()["user"]["is_verified"] is True
    async with SessionLocal() as db:
        rows = (await db.execute(select(User).where(User.email == email))).scalars().all()
        assert len(rows) == 1 and rows[0].google_sub == sub
    # a different Google identity claiming the same email is refused
    other = await _login(client, google.token(CLIENT_ID, email=email, sub="sub-someone-else"))
    assert other.status_code == 401


async def test_wrong_audience_rejected(client, google):
    r = await _login(client, google.token("999-someone-elses-app.apps.googleusercontent.com"))
    assert r.status_code == 401 and r.json()["detail"] == "Invalid Google token"


async def test_expired_token_rejected(client, google):
    r = await _login(client, google.token(CLIENT_ID, exp_in=-3600))
    assert r.status_code == 401


async def test_unverified_email_rejected_and_no_account_created(client, google):
    email = _mail()
    r = await _login(client, google.token(CLIENT_ID, email=email, email_verified=False))
    assert r.status_code == 401 and "not verified" in r.json()["detail"]
    async with SessionLocal() as db:
        assert (await db.execute(select(User).where(User.email == email))).first() is None


async def test_wrong_issuer_rejected(client, google):
    assert (await _login(client, google.token(CLIENT_ID, iss="https://evil.example.com"))).status_code == 401
    assert (await _login(client, google.token(CLIENT_ID, iss="accounts.google.com"))).status_code == 200  # Google's second legal issuer form


async def test_token_signed_with_unpublished_key_rejected(client, google):
    assert (await _login(client, google.token(CLIENT_ID, signer="attacker"))).status_code == 401


async def test_unknown_kid_and_garbage_rejected(client, google):
    assert (await _login(client, google.token(CLIENT_ID, kid="not-a-published-kid"))).status_code == 401
    for junk in ("", "abc", "a.b.c", google.token(CLIENT_ID)[:-6] + "AAAAAA"):
        assert (await _login(client, junk)).status_code == 401, junk


async def test_alg_none_token_rejected(client, google):
    import base64
    import json

    def b64(d):
        return base64.urlsafe_b64encode(json.dumps(d).encode()).rstrip(b"=").decode()

    forged = f"{b64({'alg': 'none', 'typ': 'JWT'})}.{b64({'iss': 'https://accounts.google.com', 'aud': CLIENT_ID, 'email': 'a@b.com', 'email_verified': True, 'exp': 9999999999})}."
    assert (await _login(client, forged)).status_code == 401


async def test_missing_email_claim_rejected(client, google):
    assert (await _login(client, google.token(CLIENT_ID, email=""))).status_code == 401


async def test_cert_server_down_gives_401_not_500(client, google, monkeypatch):
    tok = google.token(CLIENT_ID)
    monkeypatch.setattr(g_id_token, "_GOOGLE_OAUTH2_CERTS_URL", "http://127.0.0.1:1/certs")
    r = await _login(client, tok)
    assert r.status_code == 401


async def test_not_configured_is_501(client, google, monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "")
    assert (await _login(client, google.token(CLIENT_ID))).status_code == 501
