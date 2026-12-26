"""Thin Razorpay REST client. Base URL comes from RAZORPAY_API_BASE (default https://api.razorpay.com/v1) so a local
fake gateway can stand in for it in tests."""
import hmac
import logging

import httpx
from fastapi import HTTPException

from app.core.config import settings
from app.core.security import hmac_sha256

log = logging.getLogger("app.razorpay")


class GatewayError(Exception):
    def __init__(self, status: int, body: str):
        super().__init__(f"razorpay {status}: {body[:200]}")
        self.status = status
        self.body = body


def _base() -> str:
    return settings.razorpay_api_base.rstrip("/")


def _auth() -> tuple[str, str]:
    return settings.razorpay_key_id, settings.razorpay_key_secret


async def _request(method: str, path: str, **kw) -> dict:
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.request(method, f"{_base()}{path}", auth=_auth(), **kw)
    except httpx.HTTPError as e:
        log.error("razorpay unreachable: %s", e.__class__.__name__)
        raise GatewayError(0, f"unreachable: {e.__class__.__name__}") from e
    if r.status_code >= 400:
        log.error("razorpay %s %s failed: %s %s", method, path, r.status_code, r.text[:300])
        raise GatewayError(r.status_code, r.text)
    return r.json()


async def create_order(amount_paise: int, receipt: str, notes: dict) -> str:
    try:
        data = await _request("POST", "/orders", json={"amount": amount_paise, "currency": "INR", "receipt": receipt[:40], "notes": notes})
    except GatewayError:
        raise HTTPException(502, "Payment gateway error. Please try again.")
    return data["id"]


async def fetch_payment(payment_id: str) -> dict:
    return await _request("GET", f"/payments/{payment_id}")


async def refund_payment(payment_id: str, amount_paise: int, notes: dict) -> dict:
    return await _request("POST", f"/payments/{payment_id}/refund", json={"amount": amount_paise, "notes": notes})


def checkout_signature(order_id: str, payment_id: str) -> str:
    return hmac_sha256(settings.razorpay_key_secret, f"{order_id}|{payment_id}")


def signature_ok(expected: str, given: str) -> bool:
    return hmac.compare_digest(expected.encode(), (given or "").encode())
