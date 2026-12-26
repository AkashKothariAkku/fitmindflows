"""Fake Razorpay REST API: orders, payment fetch, refunds. Mirrors the real API's auth (HTTP Basic key_id:key_secret),
error envelope ({"error": {...}}) and entity shapes closely enough for the client code paths under test."""
import base64
import secrets
import time

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from tests.fakes.server import LiveServer


class FakeRazorpay:
    def __init__(self, key_id="rzp_test_fake", key_secret="fake_secret_123"):
        self.key_id, self.key_secret = key_id, key_secret
        self.orders: dict[str, dict] = {}
        self.payments: dict[str, dict] = {}
        self.refunds: dict[str, dict] = {}
        self.calls: list[tuple[str, str, dict | None]] = []
        self.fail: dict[str, int] = {}  # e.g. {"GET /payments": 500} forces that endpoint to fail
        self.app = self._build()
        self.live = LiveServer(self.app)

    # ---- test helpers
    @property
    def base(self) -> str:
        return f"{self.live.url}/v1"

    def capture_payment(self, order_id: str, payment_id: str | None = None, amount: int | None = None, status="captured") -> str:
        pid = payment_id or f"pay_{secrets.token_hex(7)}"
        self.payments[pid] = {
            "id": pid, "entity": "payment", "amount": amount if amount is not None else self.orders[order_id]["amount"],
            "currency": "INR", "status": status, "order_id": order_id, "method": "upi", "captured": status == "captured",
            "amount_refunded": 0, "created_at": int(time.time()),
        }
        return pid

    def calls_to(self, method: str, prefix: str) -> list[dict | None]:
        return [b for m, p, b in self.calls if m == method and p.startswith(prefix)]

    # ---- app
    @staticmethod
    def _err(status: int, desc: str, code: str = "BAD_REQUEST_ERROR"):
        return JSONResponse({"error": {"code": code, "description": desc, "source": "business", "reason": "input_validation_failed"}}, status_code=status)

    def _build(self) -> FastAPI:
        app = FastAPI()
        me = self

        @app.middleware("http")
        async def auth_and_log(request: Request, call_next):
            body = None
            if request.method in ("POST", "PUT", "PATCH"):
                try:
                    body = await request.json()
                except Exception:  # noqa: BLE001
                    body = None
            path = request.url.path[len("/v1"):]
            me.calls.append((request.method, path, body))
            hdr = request.headers.get("authorization", "")
            try:
                user, _, pw = base64.b64decode(hdr.split(" ", 1)[1]).decode().partition(":")
            except Exception:  # noqa: BLE001
                user = pw = ""
            if (user, pw) != (me.key_id, me.key_secret):
                return me._err(401, "The api key provided is invalid")
            key = f"{request.method} /{path.lstrip('/').split('/')[0]}"
            if key in me.fail:
                return JSONResponse({"error": {"description": "Server error"}}, status_code=me.fail[key])
            return await call_next(request)

        @app.post("/v1/orders")
        async def create_order(request: Request):
            b = await request.json()
            if not isinstance(b.get("amount"), int) or b["amount"] < 100:
                return me._err(400, "Order amount less than minimum amount allowed")
            oid = f"order_{secrets.token_hex(7)}"
            me.orders[oid] = {
                "id": oid, "entity": "order", "amount": b["amount"], "amount_paid": 0, "amount_due": b["amount"],
                "currency": b.get("currency", "INR"), "receipt": b.get("receipt"), "status": "created", "attempts": 0,
                "notes": b.get("notes") or {}, "created_at": int(time.time()),
            }
            return me.orders[oid]

        @app.get("/v1/payments/{pid}")
        async def fetch_payment(pid: str):
            p = me.payments.get(pid)
            return p if p else me._err(400, "The id provided does not exist")

        @app.post("/v1/payments/{pid}/refund")
        async def refund(pid: str, request: Request):
            b = await request.json()
            p = me.payments.get(pid)
            if not p:
                return me._err(400, "The id provided does not exist")
            if p["status"] != "captured":
                return me._err(400, "The payment has not been captured")
            amt = b.get("amount", p["amount"])
            if amt > p["amount"] - p["amount_refunded"]:
                return me._err(400, "The refund amount provided is greater than amount captured")
            rid = f"rfnd_{secrets.token_hex(7)}"
            p["amount_refunded"] += amt
            me.refunds[rid] = {
                "id": rid, "entity": "refund", "amount": amt, "currency": "INR", "payment_id": pid, "notes": b.get("notes") or {},
                "status": "processed", "created_at": int(time.time()),
            }
            return me.refunds[rid]

        return app

    def start(self) -> "FakeRazorpay":
        self.live.start()
        return self

    def stop(self) -> None:
        self.live.stop()
