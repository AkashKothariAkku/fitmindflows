"""End-to-end tests for Bodybuilding Gym CRM modules."""
import pytest


async def _login(client, email: str, password: str) -> dict:
    r = await client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.asyncio
async def test_bodybuilding_crm_full_flow(client):
    admin_h = await _login(client, "admin@fitmindflows.com", "ChangeMe@12345")
    member_h = await _login(client, "member@fitmindflows.com", "Demo@12345")

    # 1. Find a member & a trainer
    members = (await client.get("/admin/members", headers=admin_h)).json()["items"]
    assert members
    member_id = members[0]["id"]

    trainers = (await client.get("/admin/trainers", headers=admin_h)).json()["items"]
    trainer_id = trainers[0]["id"] if trainers else None

    # Member role must be forbidden from CRM endpoints
    r_forbid = await client.get("/admin/crm/overview", headers=member_h)
    assert r_forbid.status_code == 403

    # 2. Upsert CRM Profile (goal, PAR-Q, waiver, injuries, tags, coach)
    r_prof = await client.patch(
        f"/admin/members/{member_id}/crm-profile",
        headers=admin_h,
        json={
            "goal": "contest_prep",
            "experience_level": "advanced",
            "training_split": "Push / Pull / Legs",
            "height_cm": 178.0,
            "target_weight_kg": 82.5,
            "target_body_fat": 8.0,
            "assigned_trainer_id": trainer_id,
            "tags": ["VIP", "Contest Prep"],
            "sign_waiver": True,
            "injuries": "Mild left shoulder impingement",
            "supplement_stack": "Whey Isolate, Creatine 5g, Omega-3",
        },
    )
    assert r_prof.status_code == 200, r_prof.text
    prof = r_prof.json()
    assert prof["goal"] == "contest_prep"
    assert prof["parq_completed"] is True
    assert prof["waiver_signed_at"] is not None
    assert "Contest Prep" in prof["tags"]

    # 3. Log Activity
    r_act = await client.post(
        f"/admin/members/{member_id}/activities",
        headers=admin_h,
        json={"kind": "call", "summary": "Called regarding prep check-in", "details": "Confirmed Saturday 9am posing."},
    )
    assert r_act.status_code == 201, r_act.text
    acts = (await client.get(f"/admin/members/{member_id}/activities", headers=admin_h)).json()["items"]
    assert any(a["kind"] == "call" and "posing" in (a["details"] or "") for a in acts)

    # 4. Log Bodybuilding BCA Measurements
    r_meas = await client.post(
        f"/admin/members/{member_id}/measurements",
        headers=admin_h,
        json={
            "weight_kg": 86.4,
            "body_fat": 11.2,
            "muscle_mass_kg": 42.1,
            "bmr_kcal": 1980,
            "chest": 112.0,
            "shoulders": 128.5,
            "waist": 79.0,
            "arms_left": 41.5,
            "arms_right": 42.0,
            "thighs_left": 63.0,
            "thighs_right": 63.5,
            "calves": 40.0,
        },
    )
    assert r_meas.status_code == 201, r_meas.text
    meas = r_meas.json()
    assert float(meas["muscle_mass_kg"]) == 42.1
    assert float(meas["arms_right"]) == 42.0

    # 5. Log Strength PR & verify Epley 1RM
    r_pr = await client.post(
        f"/admin/members/{member_id}/prs",
        headers=admin_h,
        json={"exercise": "Bench Press", "weight_kg": 120.0, "reps": 5, "notes": "Paused"},
    )
    assert r_pr.status_code == 201, r_pr.text
    assert float(r_pr.json()["estimated_1rm"]) == 140.0

    # 6. PT Package + Session Burn-down
    r_pt = await client.post(
        "/admin/pt-packages",
        headers=admin_h,
        json={
            "user_id": member_id,
            "trainer_id": trainer_id,
            "title": "2-Session Posing & Prep",
            "sessions_total": 2,
            "price": 5000,
        },
    )
    assert r_pt.status_code == 201, r_pt.text
    pkg_id = r_pt.json()["id"]
    assert r_pt.json()["sessions_left"] == 2

    u1 = await client.post(f"/admin/pt-packages/{pkg_id}/use-session", headers=admin_h)
    assert u1.status_code == 200
    assert u1.json()["sessions_left"] == 1
    assert u1.json()["status"] == "active"

    u2 = await client.post(f"/admin/pt-packages/{pkg_id}/use-session", headers=admin_h)
    assert u2.status_code == 200
    assert u2.json()["sessions_left"] == 0
    assert u2.json()["status"] == "completed"

    # 7. Coach Check-in & Review
    r_chk = await client.post(
        "/admin/coach-checkins",
        headers=admin_h,
        json={
            "user_id": member_id,
            "trainer_id": trainer_id,
            "weight_kg": 86.0,
            "adherence_diet": 9,
            "adherence_training": 10,
            "sleep_hours": 7.5,
            "energy_level": 8,
            "soreness_level": 6,
            "client_notes": "Pumps are great, legs sore.",
        },
    )
    assert r_chk.status_code == 201, r_chk.text
    chk_id = r_chk.json()["id"]

    r_rev = await client.patch(
        f"/admin/coach-checkins/{chk_id}",
        headers=admin_h,
        json={"coach_feedback": "Looking sharper!", "macro_adjustments": "-25g carbs on rest days", "status": "reviewed"},
    )
    assert r_rev.status_code == 200
    assert r_rev.json()["status"] == "reviewed"

    # 8. Member 360 includes all CRM data
    m360 = (await client.get(f"/admin/members/{member_id}", headers=admin_h)).json()
    assert m360["crm_profile"]["goal"] == "contest_prep"
    assert len(m360["activities"]) >= 4
    assert len(m360["pt_packages"]) >= 1
    assert len(m360["checkins"]) >= 1
    assert len(m360["prs"]) >= 1

    # 9. Subscription Freeze & Unfreeze (if member has an active subscription)
    active_sub = next((s for s in m360["subscriptions"] if s["status"] == "active"), None)
    if active_sub:
        sub_id = active_sub["id"]
        r_frz = await client.post(
            f"/admin/members/{member_id}/subscriptions/{sub_id}/freeze",
            headers=admin_h,
            json={"days": 7, "reason": "Travel"},
        )
        assert r_frz.status_code == 200, r_frz.text
        assert r_frz.json()["status"] == "frozen"

        r_unfrz = await client.post(
            f"/admin/members/{member_id}/subscriptions/{sub_id}/unfreeze",
            headers=admin_h,
        )
        assert r_unfrz.status_code == 200, r_unfrz.text
        assert r_unfrz.json()["status"] == "active"

    # 10. CRM Overview
    ov = (await client.get("/admin/crm/overview", headers=admin_h)).json()
    assert "kpis" in ov
    assert "renewals" in ov
    assert "at_risk" in ov
    assert "followups" in ov
    assert "pending_checkins" in ov


@pytest.mark.asyncio
async def test_create_member_and_user_with_plan(client):
    admin_h = await _login(client, "admin@fitmindflows.com", "ChangeMe@12345")
    plans = (await client.get("/admin/plans", headers=admin_h)).json()["items"]
    assert plans
    plan_id = plans[0]["id"]

    # Create member via /admin/members with plan_id
    r_m = await client.post(
        "/admin/members",
        headers=admin_h,
        json={"full_name": "Plan Member", "phone": "+919876500111", "plan_id": plan_id, "payment_method": "upi"},
    )
    assert r_m.status_code == 201, r_m.text
    assert r_m.json()["subscription"]["status"] == "active"
    assert r_m.json()["invoice_no"].startswith("FMF-")

    # Create user via /admin/users with plan_id
    roles = (await client.get("/admin/roles", headers=admin_h)).json()["items"]
    member_role = next(r for r in roles if r["name"] == "member")
    r_u = await client.post(
        "/admin/users",
        headers=admin_h,
        json={
            "full_name": "Plan User",
            "email": "planuser@example.com",
            "role_id": member_role["id"],
            "plan_id": plan_id,
            "payment_method": "cash",
        },
    )
    assert r_u.status_code == 201, r_u.text
    m360 = (await client.get(f"/admin/members/{r_u.json()['id']}", headers=admin_h)).json()
    assert any(s["status"] == "active" and s["plan_id"] == plan_id for s in m360["subscriptions"])
