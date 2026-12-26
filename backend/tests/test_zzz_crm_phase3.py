"""End-to-end tests for Phase 3 CRM: member self-service (/me/crm, /me/checkins, /me/prs) + coach review loop."""
import pytest


async def _login(client, email: str, password: str) -> dict:
    r = await client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_member_coaching_checkin_and_pr_loop(client):
    admin_h = await _login(client, "admin@fitmindflows.com", "ChangeMe@12345")
    member_h = await _login(client, "member@fitmindflows.com", "Demo@12345")

    # 1. Member submits a weekly check-in from /account/coaching
    r_chk = await client.post(
        "/me/checkins",
        headers=member_h,
        json={
            "weight_kg": 79.4,
            "adherence_diet": 9,
            "adherence_training": 10,
            "sleep_hours": 8.0,
            "energy_level": 8,
            "soreness_level": 5,
            "client_notes": "Hit a PR on incline dumbbell press!",
        },
    )
    assert r_chk.status_code == 201, r_chk.text
    chk_id = r_chk.json()["id"]
    assert r_chk.json()["status"] == "pending"

    # 2. Member logs a Strength PR from /account/coaching
    r_pr = await client.post(
        "/me/prs",
        headers=member_h,
        json={"exercise": "Squat", "weight_kg": 150.0, "reps": 3},
    )
    assert r_pr.status_code == 201, r_pr.text
    assert float(r_pr.json()["estimated_1rm"]) == 165.0

    # 3. Check-in appears in admin CRM overview pending_checkins
    ov = (await client.get("/admin/crm/overview", headers=admin_h)).json()
    assert any(c["id"] == chk_id for c in ov["pending_checkins"])

    # 4. Coach reviews the check-in
    r_rev = await client.patch(
        f"/admin/coach-checkins/{chk_id}",
        headers=admin_h,
        json={
            "coach_feedback": "Awesome progression! Keep sleep at 8h.",
            "macro_adjustments": "+20g carbs on leg days",
            "status": "reviewed",
        },
    )
    assert r_rev.status_code == 200

    # 5. Member sees the reviewed check-in + feedback + PR in GET /me/crm
    r_me = await client.get("/me/crm", headers=member_h)
    assert r_me.status_code == 200, r_me.text
    me_crm = r_me.json()
    reviewed = next(c for c in me_crm["checkins"] if c["id"] == chk_id)
    assert reviewed["status"] == "reviewed"
    assert reviewed["macro_adjustments"] == "+20g carbs on leg days"
    assert any(p["exercise"] == "Squat" and float(p["estimated_1rm"]) == 165.0 for p in me_crm["prs"])
