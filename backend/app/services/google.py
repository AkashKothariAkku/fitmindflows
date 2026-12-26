"""Google ID-token verification (signature, expiry, issuer and audience) via google-auth."""
import asyncio
import logging

from google.auth.transport import requests as g_requests
from google.oauth2 import id_token

from app.core.config import settings

log = logging.getLogger("app.google")


class GoogleTokenError(Exception):
    pass


def _verify_sync(token: str, client_id: str) -> dict:
    # verify_oauth2_token checks signature against Google's certs, exp, iss in (accounts.google.com, https://...) and aud == client_id
    return id_token.verify_oauth2_token(token, g_requests.Request(), client_id)


async def verify_google_token(token: str) -> dict:
    """Return verified claims or raise GoogleTokenError."""
    if not settings.google_client_id:
        raise GoogleTokenError("Google sign-in is not configured")
    try:
        info = await asyncio.to_thread(_verify_sync, token, settings.google_client_id)
    except Exception as e:  # noqa: BLE001  (ValueError for bad tokens, TransportError for cert fetch)
        log.info("google token rejected: %s", e.__class__.__name__)
        raise GoogleTokenError("Invalid Google token") from e
    if info.get("aud") != settings.google_client_id:
        raise GoogleTokenError("Invalid Google token")
    if info.get("email_verified") not in (True, "true") or not info.get("email"):
        raise GoogleTokenError("Google account email is not verified")
    return info
