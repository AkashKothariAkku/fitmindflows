"""Fake MSG91 (flow API) and Twilio (Messages.json) endpoints, with switchable failure modes."""
import base64

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from tests.fakes.server import LiveServer


class FakeSms:
    def __init__(self, msg91_authkey="msg91-key", twilio_sid="ACfake123", twilio_token="twilio-token"):
        self.msg91_authkey, self.twilio_sid, self.twilio_token = msg91_authkey, twilio_sid, twilio_token
        self.msg91: list[dict] = []
        self.twilio: list[dict] = []
        self.mode = "ok"  # ok | http500 | msg91_error_200 | twilio_400
        me = self
        app = FastAPI()

        @app.post("/msg91/flow/")
        async def flow(request: Request):
            body = await request.json()
            me.msg91.append({"headers": dict(request.headers), "json": body})
            if request.headers.get("authkey") != me.msg91_authkey:
                return JSONResponse({"type": "error", "message": "AuthenticationFailure"}, status_code=401)
            if me.mode == "http500":
                return JSONResponse({"type": "error", "message": "boom"}, status_code=500)
            if me.mode == "msg91_error_200":
                return {"type": "error", "message": "Template not found"}
            return {"type": "success", "message": "3763646c3058373530393238"}

        @app.post("/twilio/Accounts/{sid}/Messages.json")
        async def messages(sid: str, request: Request):
            form = dict((await request.form()).items())
            me.twilio.append({"sid": sid, "headers": dict(request.headers), "form": form})
            try:
                user, _, pw = base64.b64decode(request.headers["authorization"].split(" ", 1)[1]).decode().partition(":")
            except Exception:  # noqa: BLE001
                user = pw = ""
            if (user, pw) != (me.twilio_sid, me.twilio_token) or sid != me.twilio_sid:
                return JSONResponse({"code": 20003, "message": "Authenticate", "status": 401}, status_code=401)
            if me.mode == "http500":
                return JSONResponse({"code": 500, "message": "boom"}, status_code=500)
            if me.mode == "twilio_400":
                return JSONResponse({"code": 21211, "message": "Invalid 'To' Phone Number", "status": 400}, status_code=400)
            return JSONResponse({"sid": "SMfake", "status": "queued", "to": form.get("To"), "body": form.get("Body")}, status_code=201)

        self.live = LiveServer(app)

    @property
    def msg91_base(self) -> str:
        return f"{self.live.url}/msg91"

    @property
    def twilio_base(self) -> str:
        return f"{self.live.url}/twilio"

    def start(self):
        self.live.start()
        return self

    def stop(self):
        self.live.stop()
