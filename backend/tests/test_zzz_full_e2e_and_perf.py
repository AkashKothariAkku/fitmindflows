"""Full E2E, User-Flow, Admin-to-Web Connection & Performance tests."""
import time
import pytest


async def _login(client, email: str, password: str) -> dict:
    r = await client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_full_jaipur_gym_e2e_and_performance(client):
    admin_h = await _login(client, "admin@fitmindflows.com", "ChangeMe@12345")
    member_h = await _login(client, "member@fitmindflows.com", "Demo@12345")

    # 1. Sync Google Sheet & verify Single Jaipur Branch on public web
    r_sync = await client.post("/admin/crm/sync-sheet", headers=admin_h)
    assert r_sync.status_code == 200, r_sync.text
    assert r_sync.json()["plans_synced"] == 19

    branches = (await client.get("/public/branches")).json()["items"]
    assert len(branches) == 1
    assert branches[0]["slug"] == "jaisinghpura-khor"

    # 2. Cash-First Checkout -> Admin Cash Confirmation
    plans = (await client.get("/public/plans")).json()["items"]
    plan_id = plans[0]["id"]
    r_chk = await client.post("/me/checkout", headers=member_h, json={"plan_id": plan_id})
    assert r_chk.status_code == 200, r_chk.text
    chk_data = r_chk.json()
    assert chk_data["cash_mode"] is True
    assert chk_data["invoice_no"].startswith("CASH-")

    r_conf = await client.post(f"/admin/payments/{chk_data['payment_id']}/confirm-cash", headers=admin_h)
    assert r_conf.status_code == 200
    assert r_conf.json()["payment"]["status"] == "paid"

    # 3. Assign Exercises + 6-Slot Diet -> Check-in -> Member Daily Checklist -> Missed/Absent Alerts
    me_id = (await client.get("/auth/me", headers=member_h)).json()["id"]
    r_ex = await client.post("/admin/exercises", headers=admin_h, json={"name": "Incline Smith Bench", "muscle_group": "chest"})
    assert r_ex.status_code == 201

    from datetime import date
    today_name = date.today().strftime("%A")
    await client.post(
        f"/admin/members/{me_id}/assign-exercises",
        headers=admin_h,
        json={"title": "Jaipur Hypertrophy", "days": [{"day": today_name, "exercises": [{"name": "Incline Smith Bench", "sets": 4, "reps": "10"}]}]},
    )
    await client.post(
        f"/admin/members/{me_id}/assign-diet",
        headers=admin_h,
        json={"title": "6-Meal Lean Gain", "meals": [{"slot": "morning", "items": "Oats + 6 Egg Whites"}, {"slot": "post_workout", "items": "Whey Isolate 1 scoop"}]},
    )

    r_ci = await client.post("/admin/attendance/check-in", headers=admin_h, json={"member_id": me_id, "method": "manual"})
    assert r_ci.status_code == 200
    assert r_ci.json()["allowed"] is True

    dc = (await client.get("/me/daily-checklist", headers=member_h)).json()
    assert dc["checked_in_today"] is True
    assert len(dc["exercises"]) >= 1
    assert len(dc["diets"]) == 6

    # Toggle first exercise done
    first_ex_id = dc["exercises"][0]["id"]
    r_tog = await client.post(f"/me/daily-checklist/{first_ex_id}/toggle", headers=member_h, json={})
    assert r_tog.status_code == 200
    assert r_tog.json()["status"] == "completed"

    # Admin marks remaining pending items & absent members as missed
    r_miss = await client.post("/admin/compliance/check-missed", headers=admin_h, json={})
    assert r_miss.status_code == 200
    assert r_miss.json()["missed_items_marked"] >= 6

    # 4. Partial Balance Collection, Loyalty, Expenses, Lockers, Payroll, Automations, Biometrics, CSV Import
    m360 = (await client.get(f"/admin/members/{me_id}", headers=admin_h)).json()
    sub_id = m360["subscriptions"][0]["id"]
    r_bal = await client.post(f"/admin/members/{me_id}/subscriptions/{sub_id}/collect-balance", headers=admin_h, json={"amount": 500, "method": "cash"})
    assert r_bal.status_code == 200

    assert (await client.post("/admin/expenses", headers=admin_h, json={"title": "Electricity Bill", "category": "electricity", "amount": 4500})).status_code == 201
    exp_ov = (await client.get("/admin/expenses", headers=admin_h)).json()
    assert exp_ov["summary"]["total_expenses"] >= 4500

    r_loc = await client.post("/admin/lockers", headers=admin_h, json={"number": "JPR-01", "size": "large"})
    assert r_loc.status_code == 201
    loc_id = r_loc.json()["id"]
    assert (await client.post(f"/admin/lockers/{loc_id}/rent", headers=admin_h, json={"user_id": me_id, "ends_on": "2027-01-31", "fee": 300, "amount_paid": 300})).status_code == 201
    assert (await client.post(f"/admin/lockers/{loc_id}/return", headers=admin_h)).status_code == 200

    assert (await client.post("/admin/biometric-devices", headers=admin_h, json={"name": "Gate ZKTeco", "brand": "ZKTeco", "device_ip": "192.168.1.201"})).status_code == 201
    assert (await client.post("/admin/automations/run-now", headers=admin_h)).status_code == 200
    assert (await client.post("/admin/crm/import-csv", headers=admin_h, json={"kind": "leads", "csv_text": "name,phone,notes\nRohit Test,+919988776655,Evening batch"})).json()["imported"] == 1
    assert (await client.get("/admin/attendance/heatmap", headers=admin_h)).status_code == 200

    # 4b. Admin-managed Site Menus -> Public /public/menus
    r_menu = await client.post("/admin/site-menus", headers=admin_h, json={"location": "header", "label": "Transformations", "href": "/gallery", "sort_order": 9})
    assert r_menu.status_code == 201
    pub_menus = (await client.get("/public/menus")).json()["items"]
    assert any(m["label"] == "Transformations" and m["href"] == "/gallery" for m in pub_menus)
    assert (await client.delete(f"/admin/site-menus/{r_menu.json()['id']}", headers=admin_h)).status_code == 200

    # 5. Performance / Latency Check across key endpoints
    timings = []
    for method, path, hdr in [
        ("GET", "/public/branches", {}),
        ("GET", "/public/plans", {}),
        ("GET", "/admin/crm/overview", admin_h),
        ("GET", "/admin/crm/analytics", admin_h),
        ("GET", "/admin/compliance/daily", admin_h),
        ("GET", "/me/daily-checklist", member_h),
    ]:
        t0 = time.perf_counter()
        resp = await client.request(method, path, headers=hdr)
        assert resp.status_code == 200
        timings.append((time.perf_counter() - t0) * 1000)
    assert max(timings) < 1000, f"Slow endpoint detected: {timings}"
