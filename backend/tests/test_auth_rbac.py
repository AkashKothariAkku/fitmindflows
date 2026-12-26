import uuid

from tests.conftest import ADMIN, bearer, login


def _email() -> str:
    return f"user-{uuid.uuid4().hex[:8]}@example.com"


async def test_health(client):
    r = await client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


async def test_signup_login_me(client):
    email = _email()
    r = await client.post("/auth/signup", json={"full_name": "Test User", "email": email, "password": "Passw0rd!x"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["access_token"] and body["refresh_token"] and body["user"]["role_name"] == "member"

    dup = await client.post("/auth/signup", json={"full_name": "Test User", "email": email, "password": "Passw0rd!x"})
    assert dup.status_code == 409 and "detail" in dup.json()

    bad = await client.post("/auth/login", json={"email": email, "password": "wrong-password"})
    assert bad.status_code == 401

    tokens = await login(client, email, "Passw0rd!x")
    me = await client.get("/auth/me", headers=bearer(tokens))
    assert me.status_code == 200
    data = me.json()
    assert data["email"] == email and data["permissions"] == [] and data["role"]["name"] == "member"

    patched = await client.patch("/auth/me", headers=bearer(tokens), json={"full_name": "Renamed User", "gender": "female"})
    assert patched.status_code == 200 and patched.json()["full_name"] == "Renamed User"


async def test_me_requires_auth(client):
    assert (await client.get("/auth/me")).status_code == 401
    assert (await client.get("/auth/me", headers={"Authorization": "Bearer garbage"})).status_code == 401


async def test_super_admin_permissions(client, admin_h):
    me = (await client.get("/auth/me", headers=admin_h)).json()
    assert me["permissions"] == ["*"] and me["role_name"] == "super_admin"


async def test_refresh_rotation_and_logout(client):
    email = _email()
    t = (await client.post("/auth/signup", json={"full_name": "Rot Ation", "email": email, "password": "Passw0rd!x"})).json()
    r1 = await client.post("/auth/refresh", json={"refresh_token": t["refresh_token"]})
    assert r1.status_code == 200
    new = r1.json()
    assert new["refresh_token"] != t["refresh_token"]
    # old refresh token is single-use (denylisted)
    assert (await client.post("/auth/refresh", json={"refresh_token": t["refresh_token"]})).status_code == 401
    # an access token is not accepted as a refresh token
    assert (await client.post("/auth/refresh", json={"refresh_token": new["access_token"]})).status_code == 401
    # logout revokes both
    out = await client.post("/auth/logout", headers=bearer(new), json={"refresh_token": new["refresh_token"]})
    assert out.status_code == 200
    assert (await client.get("/auth/me", headers=bearer(new))).status_code == 401
    assert (await client.post("/auth/refresh", json={"refresh_token": new["refresh_token"]})).status_code == 401


async def test_forgot_and_reset_password(client):
    email = _email()
    await client.post("/auth/signup", json={"full_name": "Forgetful", "email": email, "password": "OldPassw0rd!"})
    r = await client.post("/auth/forgot-password", json={"email": email})
    assert r.status_code == 200
    token = r.json()["dev_reset_token"]
    ok = await client.post("/auth/reset-password", json={"token": token, "new_password": "NewPassw0rd!"})
    assert ok.status_code == 200
    assert (await client.post("/auth/reset-password", json={"token": token, "new_password": "Another1234!"})).status_code == 400
    await login(client, email, "NewPassw0rd!")
    assert (await client.post("/auth/login", json={"email": email, "password": "OldPassw0rd!"})).status_code == 401
    # unknown email does not leak
    assert (await client.post("/auth/forgot-password", json={"email": _email()})).status_code == 200


async def test_change_password(client):
    email = _email()
    t = (await client.post("/auth/signup", json={"full_name": "Changer", "email": email, "password": "Passw0rd!x"})).json()
    h = bearer(t)
    assert (await client.post("/auth/change-password", headers=h, json={"current_password": "nope", "new_password": "Brandnew123"})).status_code == 400
    assert (await client.post("/auth/change-password", headers=h, json={"current_password": "Passw0rd!x", "new_password": "Brandnew123"})).status_code == 200
    await login(client, email, "Brandnew123")


async def test_phone_otp_login(client):
    phone = "9" + str(uuid.uuid4().int)[:9]
    r = await client.post("/auth/otp/request", json={"phone": phone})
    assert r.status_code == 200
    otp = r.json()["dev_otp"]
    assert (await client.post("/auth/otp/verify", json={"phone": phone, "otp": "000000"})).status_code == 400
    v = await client.post("/auth/otp/verify", json={"phone": phone, "otp": otp, "full_name": "Phone User"})
    assert v.status_code == 200, v.text
    assert v.json()["user"]["phone"] == f"+91{phone}"
    # OTP is single use
    assert (await client.post("/auth/otp/verify", json={"phone": phone, "otp": otp})).status_code == 400


async def test_google_not_configured(client):
    r = await client.post("/auth/google", json={"id_token": "x"})
    assert r.status_code == 501


async def test_rate_limit_login(client, monkeypatch):
    from app.core.config import settings
    from app.core.redis import get_redis

    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    await get_redis().delete(*[k async for k in get_redis().scan_iter("rl:*")] or ["rl:none"])
    codes = []
    for _ in range(12):
        codes.append((await client.post("/auth/login", json={"email": "ratelimit@example.com", "password": "bad-password"})).status_code)
    assert codes[0] == 401 and 429 in codes
    await get_redis().delete(*[k async for k in get_redis().scan_iter("rl:*")] or ["rl:none"])


# ------------------------------ RBAC ------------------------------
async def test_member_denied_admin(client, member_h):
    r = await client.get("/admin/leads", headers=member_h)
    assert r.status_code == 403
    assert r.json()["required"] == "leads:read" and r.json()["detail"] == "Forbidden"
    assert (await client.get("/admin/dashboard/stats", headers=member_h)).status_code == 403
    assert (await client.post("/admin/faqs", headers=member_h, json={"question": "q", "answer_html": "a"})).status_code == 403


async def test_anonymous_denied_admin(client):
    assert (await client.get("/admin/users")).status_code == 401


async def test_sales_allow_and_deny(client, sales_h):
    assert (await client.get("/admin/leads", headers=sales_h)).status_code == 200
    r = await client.get("/admin/blog-posts", headers=sales_h)
    assert r.status_code == 403 and r.json()["required"] == "blog:read"
    assert (await client.get("/admin/users", headers=sales_h)).status_code == 403
    assert (await client.get("/admin/audit-logs", headers=sales_h)).status_code == 403


async def test_editor_can_write_content_and_is_audited(client, editor_h, admin_h):
    r = await client.post("/admin/faqs", headers=editor_h, json={"question": "Is parking free?", "answer_html": "<p>Yes.</p>", "page": "home", "sort": 99})
    assert r.status_code == 201, r.text
    fid = r.json()["id"]
    assert (await client.patch(f"/admin/faqs/{fid}", headers=editor_h, json={"answer_html": "<p>Yes, for members.</p>"})).status_code == 200
    assert (await client.get("/admin/plans", headers=editor_h)).status_code == 200  # plans:read
    assert (await client.post("/admin/plans", headers=editor_h, json={"name": "x", "price": 1})).status_code == 403  # no plans:create
    logs = (await client.get("/admin/audit-logs", headers=admin_h, params={"resource": "faqs"})).json()
    actions = {(l["action"], l["resource_id"]) for l in logs["items"]}
    assert ("create", fid) in actions and ("update", fid) in actions
    assert (await client.delete(f"/admin/faqs/{fid}", headers=editor_h)).status_code == 200


async def test_manage_implies_all_and_role_editing(client, admin_h):
    perms = (await client.get("/admin/permissions", headers=admin_h)).json()
    assert "leads:manage" in perms["catalog"]
    r = await client.post("/admin/roles", headers=admin_h, json={"name": "seo_only", "label": "SEO Only", "permissions": ["seo:manage", "pages:read"]})
    assert r.status_code == 201, r.text
    bad = await client.post("/admin/roles", headers=admin_h, json={"name": "bad_role", "label": "Bad", "permissions": ["nope:read"]})
    assert bad.status_code == 422
    email = _email()
    u = await client.post("/admin/users", headers=admin_h, json={"email": email, "full_name": "Seo Person", "password": "Passw0rd!x", "role": "seo_only"})
    assert u.status_code == 201, r.text
    h = bearer(await login(client, email, "Passw0rd!x"))
    assert (await client.post("/admin/redirects", headers=h, json={"from_path": f"/old-{uuid.uuid4().hex[:6]}", "to_path": "/new"})).status_code == 201  # seo:manage => create
    assert (await client.get("/admin/pages", headers=h)).status_code == 200
    assert (await client.patch(f"/admin/pages/{(await client.get('/admin/pages', headers=h)).json()['items'][0]['id']}", headers=h, json={"title": "x"})).status_code == 403


async def test_super_admin_role_protected(client, admin_h, sales_h):
    roles = (await client.get("/admin/roles", headers=admin_h, params={"q": "super_admin"})).json()["items"]
    rid = roles[0]["id"]
    assert (await client.patch(f"/admin/roles/{rid}", headers=admin_h, json={"permissions": []})).status_code == 403
    assert (await client.delete(f"/admin/roles/{rid}", headers=admin_h)).status_code == 409


async def test_branch_scoping(client, admin_h):
    branches = (await client.get("/admin/branches", headers=admin_h)).json()["items"]
    b1, b2 = branches[0]["id"], branches[1]["id"]
    l1 = (await client.post("/admin/leads", headers=admin_h, json={"name": "Lead Branch One", "phone": "9000000001", "branch_id": b1})).json()
    l2 = (await client.post("/admin/leads", headers=admin_h, json={"name": "Lead Branch Two", "phone": "9000000002", "branch_id": b2})).json()
    email = _email()
    r = await client.post("/admin/users", headers=admin_h, json={"email": email, "full_name": "Branch Mgr", "password": "Passw0rd!x", "role": "branch_manager", "branch_id": b1})
    assert r.status_code == 201, r.text
    h = bearer(await login(client, email, "Passw0rd!x"))
    me = (await client.get("/auth/me", headers=h)).json()
    assert me["branch"]["id"] == b1
    items = (await client.get("/admin/leads", headers=h, params={"page_size": 200})).json()["items"]
    ids = {i["id"] for i in items}
    assert l1["id"] in ids and l2["id"] not in ids
    assert (await client.get(f"/admin/leads/{l2['id']}", headers=h)).status_code == 404
    bl = (await client.get("/admin/branches", headers=h)).json()
    assert [b["id"] for b in bl["items"]] == [b1]


async def test_generic_crud_search_sort_filter_export(client, admin_h):
    slug = f"test-prog-{uuid.uuid4().hex[:6]}"
    r = await client.post("/admin/programs", headers=admin_h, json={"title": "Zzz Test Program", "slug": slug, "category": "yoga"})
    assert r.status_code == 201, r.text
    pid = r.json()["id"]
    assert (await client.post("/admin/programs", headers=admin_h, json={"title": "Dup", "slug": slug})).status_code == 409
    assert (await client.post("/admin/programs", headers=admin_h, json={"title": "Bad", "category": "nonsense"})).status_code == 422
    assert (await client.post("/admin/programs", headers=admin_h, json={"slug": "no-title"})).status_code == 422
    lst = (await client.get("/admin/programs", headers=admin_h, params={"q": "Zzz", "sort": "-title", "page_size": 5})).json()
    assert lst["total"] == 1 and lst["items"][0]["id"] == pid and set(lst) == {"items", "total", "page", "page_size"}
    assert (await client.get("/admin/programs", headers=admin_h, params={"category": "yoga"})).json()["total"] >= 2
    csv = await client.get("/admin/export/programs.csv", headers=admin_h)
    assert csv.status_code == 200 and csv.headers["content-type"].startswith("text/csv") and slug in csv.text
    assert (await client.delete(f"/admin/programs/{pid}", headers=admin_h)).status_code == 200
    assert (await client.get(f"/admin/programs/{pid}", headers=admin_h)).status_code == 404


async def test_admin_login_credentials():
    assert ADMIN[0] and ADMIN[1]
