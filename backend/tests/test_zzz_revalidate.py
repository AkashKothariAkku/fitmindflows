"""The API -> web on-demand ISR ping: goes to REVALIDATE_URL when set, carries the secret, and an "everything" request sends no
tags (the web route treats that as ALL; it used to send tags=["all"], which refreshed nothing)."""
import asyncio

from fastapi import FastAPI, Request

from app.core.config import settings
from tests.fakes.server import LiveServer


async def test_revalidate_pings_web_container_url_with_secret_and_empty_means_all(client, admin_h, monkeypatch):
    got: list[dict] = []
    app = FastAPI()

    @app.post("/api/revalidate")
    async def rv(request: Request):
        got.append({"secret": request.headers.get("x-revalidate-secret"), "body": await request.json()})
        return {"ok": True}

    srv = LiveServer(app).start()
    try:
        monkeypatch.setattr(settings, "revalidate_url", srv.url + "/")
        monkeypatch.setattr(settings, "revalidate_secret", "s3cret")
        r = await client.post("/admin/revalidate", headers=admin_h, json={})
        assert r.status_code == 200
        for _ in range(100):
            if got:
                break
            await asyncio.sleep(0.05)
        assert got and got[0]["secret"] == "s3cret" and got[0]["body"]["tags"] == [] and got[0]["body"]["paths"] == []
        got.clear()
        await client.post("/admin/revalidate", headers=admin_h, json={"tags": ["plans"], "paths": ["/memberships"]})
        for _ in range(100):
            if got:
                break
            await asyncio.sleep(0.05)
        assert got[0]["body"] == {"secret": "s3cret", "tags": ["plans"], "paths": ["/memberships"]}
    finally:
        srv.stop()
