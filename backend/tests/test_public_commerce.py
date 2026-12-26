import uuid

from tests.conftest import bearer


async def test_public_settings_and_pages(client):
    s = (await client.get("/public/settings")).json()
    assert s["site_name"] == "FitMindFlows" and "seo.defaults" in s
    home = (await client.get("/public/pages/home")).json()
    assert home["slug"] == "home" and any(b["type"] == "hero" for b in home["blocks"]) and "title" in home["seo"]
    assert (await client.get("/public/pages/privacy")).status_code == 200
    assert (await client.get("/public/pages/does-not-exist")).status_code == 404


async def test_public_lists(client):
    b = (await client.get("/public/branches")).json()
    assert b["total"] == 3 and set(b) == {"items", "total", "page", "page_size"}
    first = b["items"][0]
    assert first["slug"] and isinstance(first["seo"], dict) and len(first["amenities"]) == 12
    detail = (await client.get(f"/public/branches/{first['slug']}")).json()
    assert detail["trainers"] and detail["plans"] and detail["programs"]
    assert (await client.get("/public/branches/nope")).status_code == 404

    p = (await client.get("/public/programs")).json()
    assert p["total"] >= 10
    assert (await client.get("/public/programs/hiit-fat-burn")).json()["related"]
    plans = (await client.get("/public/plans", params={"type": "gym"})).json()
    assert {x["plan_type"] for x in plans["items"]} == {"gym"} and plans["total"] == 4
    assert plans["items"][0]["price"] > 0
    assert (await client.get("/public/trainers")).json()["total"] == 6
    assert (await client.get("/public/trainers/akash-kothari")).status_code == 200
    assert (await client.get("/public/testimonials")).json()["total"] == 8
    assert (await client.get("/public/faqs", params={"page": "pricing"})).json()["total"] >= 3
    assert (await client.get("/public/gallery")).json()["total"] >= 10
    assert (await client.get("/public/offers/active")).json()["total"] >= 1
    assert (await client.get("/public/jobs")).json()["total"] >= 1


async def test_blog(client):
    lst = (await client.get("/public/blog")).json()
    assert lst["total"] == 4 and "content_html" not in lst["items"][0] and lst["items"][0]["category"]
    cats = (await client.get("/public/blog/categories")).json()
    assert cats["total"] == 4
    slug = lst["items"][0]["slug"]
    post = (await client.get(f"/public/blog/{slug}")).json()
    assert len(post["content_html"].split()) > 400 and post["related"] and post["seo"]["title"]
    by_cat = (await client.get("/public/blog", params={"category": "nutrition"})).json()
    assert by_cat["total"] == 1
    assert (await client.get("/public/blog/none")).status_code == 404


async def test_schedule(client):
    s = (await client.get("/public/classes/schedule", params={"branch": "jaisinghpura-khor"})).json()
    assert s["total"] > 0
    it = s["items"][0]
    assert it["trainer"]["name"] and it["branch"]["slug"] == "jaisinghpura-khor" and it["spots_left"] > 0


async def test_sitemap_redirects_search(client):
    sm = (await client.get("/public/sitemap")).json()
    paths = {i["path"] for i in sm["items"]}
    assert {"/", "/locations/jaisinghpura-khor", "/programs/hiit-fat-burn", "/blog/indian-diet-plan-for-fat-loss-what-to-eat", "/privacy"} <= paths
    assert all(i["lastmod"] for i in sm["items"])
    rd = (await client.get("/public/redirects")).json()
    assert any(r["source"] == "/gym-blog" and r["destination"] == "/blog" for r in rd["items"])
    res = (await client.get("/public/search", params={"q": "yoga"})).json()
    assert res["total"] > 0 and {"type", "title", "url"} <= set(res["items"][0])


async def test_cache_hit_and_invalidation(client, admin_h):
    await client.get("/public/faqs", params={"page": "franchise"})
    r = await client.get("/public/faqs", params={"page": "franchise"})
    assert r.headers.get("x-cache") == "HIT"
    created = await client.post("/admin/faqs", headers=admin_h, json={"question": "Cache buster franchise?", "answer_html": "<p>x</p>", "page": "franchise"})
    assert created.status_code == 201
    after = await client.get("/public/faqs", params={"page": "franchise"})
    assert after.headers.get("x-cache") == "MISS"
    assert any(f["question"] == "Cache buster franchise?" for f in after.json()["items"])
    await client.delete(f"/admin/faqs/{created.json()['id']}", headers=admin_h)


# ------------------------------ leads / newsletter / coupons ------------------------------
async def test_create_lead(client, admin_h):
    r = await client.post("/public/leads", json={"type": "free_trial", "name": "Asha Verma", "phone": "98765 43210", "email": "asha@example.com",
                                                  "branch": "vaishali-nagar", "source": {"utm_source": "google"}, "message": "Evening batch please"})
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["ok"] and data["whatsapp_url"].startswith("https://wa.me/")
    lead = (await client.get(f"/admin/leads/{data['id']}", headers=admin_h)).json()
    assert lead["phone"] == "+919876543210" and lead["status"] == "new" and lead["source"]["utm_source"] == "google"
    # CRM actions
    note = await client.post(f"/admin/leads/{lead['id']}/notes", headers=admin_h, json={"text": "Called, will visit tomorrow"})
    assert note.status_code == 201 and note.json()["notes"][0]["text"].startswith("Called")
    st = await client.patch(f"/admin/leads/{lead['id']}", headers=admin_h, json={"status": "contacted"})
    assert st.json()["status"] == "contacted"
    assert (await client.patch(f"/admin/leads/{lead['id']}", headers=admin_h, json={"status": "bogus"})).status_code == 422


async def test_lead_validation_and_honeypot(client, admin_h):
    assert (await client.post("/public/leads", json={"type": "free_trial", "name": "X"})).status_code == 422
    assert (await client.post("/public/leads", json={"type": "nonsense", "name": "Valid Name", "phone": "9876543211"})).status_code == 422
    assert (await client.post("/public/leads", json={"type": "free_trial", "name": "Valid Name", "email": "a@b.co"})).status_code == 422  # phone required
    before = (await client.get("/admin/leads", headers=admin_h, params={"q": "Botty"})).json()["total"]
    bot = await client.post("/public/leads", json={"type": "contact", "name": "Botty McBot", "phone": "9876543212", "website": "http://spam"})
    assert bot.status_code == 201
    assert (await client.get("/admin/leads", headers=admin_h, params={"q": "Botty"})).json()["total"] == before


async def test_lead_rate_limit(client, monkeypatch):
    from app.core.config import settings
    from app.core.redis import get_redis

    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    r = get_redis()
    for k in [k async for k in r.scan_iter("rl:*")]:
        await r.delete(k)
    codes = [(await client.post("/public/leads", json={"type": "contact", "name": "Rate Limited", "phone": "9876543213"})).status_code for _ in range(12)]
    assert codes[0] == 201 and codes[-1] == 429
    for k in [k async for k in r.scan_iter("rl:*")]:
        await r.delete(k)


async def test_newsletter(client):
    email = f"news-{uuid.uuid4().hex[:6]}@example.com"
    assert (await client.post("/public/newsletter", json={"email": email})).status_code == 201
    assert (await client.post("/public/newsletter", json={"email": email})).status_code == 201  # idempotent
    assert (await client.post("/public/newsletter", json={"email": "not-an-email"})).status_code == 422


async def test_coupon_validate(client):
    plan = (await client.get("/public/plans", params={"type": "gym"})).json()["items"][1]
    ok = (await client.post("/public/coupons/validate", json={"code": "welcome10", "plan_id": plan["id"]})).json()
    assert ok["valid"] and ok["discount"] == round(plan["price"] * 0.1, 2) and ok["final_amount"] == plan["price"] - ok["discount"]
    bad = (await client.post("/public/coupons/validate", json={"code": "NOPE", "plan_id": plan["id"]})).json()
    assert bad["valid"] is False and bad["message"]


# ------------------------------ checkout (mock gateway) + member flows ------------------------------
async def _new_member(client):
    email = f"m-{uuid.uuid4().hex[:8]}@example.com"
    t = (await client.post("/auth/signup", json={"full_name": "Checkout Member", "email": email, "password": "Passw0rd!x"})).json()
    return t, bearer(t)


async def test_checkout_mock_flow(client, admin_h):
    _, h = await _new_member(client)
    plan = (await client.get("/public/plans", params={"type": "gym"})).json()["items"][1]
    assert (await client.post("/me/checkout", headers=h, json={"plan_id": str(uuid.uuid4())})).status_code == 404
    assert (await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"], "coupon": "BADCODE"})).status_code == 422
    order = await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"], "coupon": "WELCOME10"})
    assert order.status_code == 200, order.text
    o = order.json()
    assert o["mock"] is True and o["order_id"].startswith("order_dev_")
    assert o["discount"] > 0 and o["amount"] == int(o["total"] * 100)
    # not active until verified
    assert (await client.get("/me/subscriptions", headers=h)).json()["total"] == 0
    v = await client.post("/me/checkout/verify", headers=h, json={"razorpay_order_id": o["order_id"]})
    assert v.status_code == 200, v.text
    assert v.json()["status"] == "paid" and v.json()["invoice_no"].startswith("FMF-")
    # idempotent
    assert (await client.post("/me/checkout/verify", headers=h, json={"razorpay_order_id": o["order_id"]})).json()["invoice_no"] == v.json()["invoice_no"]
    subs = (await client.get("/me/subscriptions", headers=h)).json()
    assert subs["total"] == 1 and subs["items"][0]["status"] == "active" and subs["items"][0]["days_left"] >= 89
    pays = (await client.get("/me/payments", headers=h)).json()
    assert pays["total"] == 1 and pays["items"][0]["status"] == "paid"
    inv = (await client.get(f"/me/invoices/{pays['items'][0]['id']}", headers=h)).json()
    assert inv["tax"]["gst_percent"] == 18 and abs(inv["tax"]["taxable_value"] + inv["tax"]["gst_amount"] - inv["tax"]["total"]) < 0.02
    # someone else's order cannot be verified
    _, h2 = await _new_member(client)
    assert (await client.post("/me/checkout/verify", headers=h2, json={"razorpay_order_id": o["order_id"]})).status_code == 404
    # freeze
    sid = subs["items"][0]["id"]
    fr = await client.post(f"/me/subscriptions/{sid}/freeze", headers=h, json={"days": 10})
    assert fr.status_code == 200 and fr.json()["status"] == "frozen"
    assert (await client.post(f"/me/subscriptions/{sid}/freeze", headers=h, json={"days": 5})).status_code == 409
    # admin sees the payment and can refund it
    pid = pays["items"][0]["id"]
    ap = (await client.get("/admin/payments", headers=admin_h, params={"status": "paid", "q": "Checkout Member"})).json()
    assert any(p["id"] == pid for p in ap["items"])
    rf = await client.post(f"/admin/payments/{pid}/refund", headers=admin_h, json={"reason": "test"})
    assert rf.status_code == 200 and rf.json()["status"] == "refunded"


async def test_booking_flow(client):
    _, h = await _new_member(client)
    sessions = (await client.get("/public/classes/schedule", params={"branch": "jaisinghpura-khor", "to": "2099-01-01"})).json()
    # only 62 days allowed
    assert sessions.get("detail")
    sessions = (await client.get("/public/classes/schedule", params={"branch": "jaisinghpura-khor"})).json()["items"]
    future = [s for s in sessions if s["starts_at"] > __import__("datetime").datetime.now(__import__("datetime").UTC).isoformat()]
    sid = future[0]["id"]
    # needs active membership
    assert (await client.post("/me/bookings", headers=h, json={"session_id": sid})).status_code == 402
    plan = (await client.get("/public/plans", params={"type": "day_pass"})).json()["items"][0]
    o = (await client.post("/me/checkout", headers=h, json={"plan_id": plan["id"]})).json()
    await client.post("/me/checkout/verify", headers=h, json={"razorpay_order_id": o["order_id"]})
    b = await client.post("/me/bookings", headers=h, json={"session_id": sid})
    assert b.status_code == 201 and b.json()["status"] == "booked"
    assert (await client.post("/me/bookings", headers=h, json={"session_id": sid})).status_code == 409
    mine = (await client.get("/me/bookings", headers=h)).json()
    assert mine["total"] == 1
    assert (await client.delete(f"/me/bookings/{b.json()['id']}", headers=h)).status_code == 200
    assert (await client.get("/me/bookings", headers=h)).json()["items"][0]["status"] == "cancelled"


async def test_offline_sale_and_checkin(client, admin_h):
    _, h = await _new_member(client)
    me = (await client.get("/auth/me", headers=h)).json()
    plan = (await client.get("/public/plans", params={"type": "gym"})).json()["items"][0]
    sale = await client.post(f"/admin/members/{me['id']}/subscriptions", headers=admin_h, json={"plan_id": plan["id"], "method": "cash", "reference": "RCPT-1"})
    assert sale.status_code == 201, sale.text
    assert sale.json()["payment"]["gateway"] == "cash" and sale.json()["subscription"]["status"] == "active"
    m360 = (await client.get(f"/admin/members/{me['id']}", headers=admin_h)).json()
    assert m360["subscriptions"][0]["plan_name"] == plan["name"] and m360["payments"][0]["status"] == "paid"
    qr = (await client.get("/me/qr", headers=h)).json()["token"]
    ci = await client.post("/admin/attendance/check-in", headers=admin_h, json={"token": qr})
    assert ci.status_code == 200 and ci.json()["allowed"] and not ci.json()["duplicate"]
    again = await client.post("/admin/attendance/check-in", headers=admin_h, json={"member_id": me["id"]})
    assert again.json()["duplicate"] is True
    assert (await client.get("/me/attendance", headers=h)).json()["total_visits"] == 1
    # member with no plan is refused
    _, h3 = await _new_member(client)
    me3 = (await client.get("/auth/me", headers=h3)).json()
    denied = await client.post("/admin/attendance/check-in", headers=admin_h, json={"member_id": me3["id"]})
    assert denied.json()["allowed"] is False


async def test_dashboard_reports_media_generate(client, admin_h):
    st = (await client.get("/admin/dashboard/stats", headers=admin_h)).json()
    assert {"members", "revenue_mtd", "new_leads", "expiring", "attendance_today", "charts"} <= set(st) and len(st["charts"]["revenue"]) == 30
    for kind in ("revenue", "leads", "attendance", "retention"):
        assert (await client.get(f"/admin/reports/{kind}", headers=admin_h)).status_code == 200, kind
    assert (await client.get("/admin/reports/bogus", headers=admin_h)).status_code == 404
    up = await client.post("/admin/media", headers=admin_h, files={"file": ("pic.png", b"\x89PNG\r\n\x1a\n" + b"0" * 64, "image/png")}, data={"alt": "test"})
    assert up.status_code == 201 and up.json()["url"].startswith("/uploads/")
    assert (await client.post("/admin/media", headers=admin_h, files={"file": ("x.exe", b"MZ", "application/x-msdownload")})).status_code == 415
    static = await client.get(up.json()["url"].replace("/uploads", "http://test/uploads"))
    assert static.status_code == 200
    gen = await client.post("/admin/class-sessions/generate", headers=admin_h, json={"days": 21})
    assert gen.status_code == 200 and gen.json()["created"] > 0
    assert (await client.post("/admin/class-sessions/generate", headers=admin_h, json={"days": 21})).json()["created"] == 0
    assert (await client.post("/admin/revalidate", headers=admin_h)).json()["ok"] is True
