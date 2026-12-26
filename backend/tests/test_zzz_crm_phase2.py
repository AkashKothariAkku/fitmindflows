"""End-to-end tests for Phase 2 CRM: message templates, in-gym POS, and owner analytics."""
import pytest


async def _login(client, email: str, password: str) -> dict:
    r = await client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_crm_phase2_templates_pos_and_analytics(client):
    admin_h = await _login(client, "admin@fitmindflows.com", "ChangeMe@12345")
    member_h = await _login(client, "member@fitmindflows.com", "Demo@12345")

    members = (await client.get("/admin/members", headers=admin_h)).json()["items"]
    assert members
    member_id = members[0]["id"]

    # Member role must be denied
    assert (await client.get("/admin/crm/analytics", headers=member_h)).status_code == 403
    assert (await client.get("/admin/pos/products", headers=member_h)).status_code == 403

    # 1. Message Templates CRUD
    r_tpl = await client.post(
        "/admin/crm/templates",
        headers=admin_h,
        json={"name": "Contest Prep Check-in", "channel": "whatsapp", "category": "pt", "body": "Hi {name}, send your morning fasted weight & poses!"},
    )
    assert r_tpl.status_code == 201, r_tpl.text
    tpl_id = r_tpl.json()["id"]

    r_list = await client.get("/admin/crm/templates", headers=admin_h)
    assert r_list.status_code == 200
    assert any(t["id"] == tpl_id for t in r_list.json()["items"])

    r_patch = await client.patch(f"/admin/crm/templates/{tpl_id}", headers=admin_h, json={"is_active": False})
    assert r_patch.status_code == 200
    assert r_patch.json()["is_active"] is False

    # 2. In-Gym POS Product + Order + Stock Decrement + Activity Log
    r_prod = await client.post(
        "/admin/pos/products",
        headers=admin_h,
        json={"name": "Whey Isolate 2kg", "sku": "WHEY-2KG", "category": "supplement", "price": 5499, "stock_qty": 10},
    )
    assert r_prod.status_code == 201, r_prod.text
    prod_id = r_prod.json()["id"]

    # Oversell should 409
    r_over = await client.post(
        "/admin/pos/orders",
        headers=admin_h,
        json={"user_id": member_id, "items": [{"product_id": prod_id, "qty": 15}], "payment_method": "upi"},
    )
    assert r_over.status_code == 409

    # Valid order
    r_ord = await client.post(
        "/admin/pos/orders",
        headers=admin_h,
        json={"user_id": member_id, "items": [{"product_id": prod_id, "qty": 2}], "payment_method": "upi", "reference": "UPI123"},
    )
    assert r_ord.status_code == 201, r_ord.text
    ord_data = r_ord.json()
    assert float(ord_data["total"]) == 10998.0
    assert ord_data["invoice_no"].startswith("POS-")

    # Verify stock decremented from 10 -> 8
    prods = (await client.get("/admin/pos/products", headers=admin_h)).json()["items"]
    whey = next(p for p in prods if p["id"] == prod_id)
    assert whey["stock_qty"] == 8

    # Verify order appears in list & member activity timeline
    orders = (await client.get("/admin/pos/orders", headers=admin_h)).json()["items"]
    assert any(o["id"] == ord_data["id"] for o in orders)
    acts = (await client.get(f"/admin/members/{member_id}/activities", headers=admin_h)).json()["items"]
    assert any(ord_data["invoice_no"] in a["summary"] for a in acts)

    # 3. Owner CRM Analytics
    r_an = await client.get("/admin/crm/analytics", headers=admin_h)
    assert r_an.status_code == 200, r_an.text
    an = r_an.json()
    assert an["revenue"]["pos_total"] >= 10998.0
    assert "mrr_estimate" in an["revenue"]
    assert "retention_rate_pct" in an["membership_health"]
    assert "lead_funnel" in an
    assert "sales_leaderboard" in an
    assert "trainer_scorecard" in an
