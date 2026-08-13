"""Agency credit deduction + admin bypass on cost endpoints.

Replaces /app/tests/smoke_credit_gates.py. The original script wiped admin
user rows — this version uses fresh anonymous emails (no destructive ops on
real users) and the existing admin_token fixture for the bypass case.
"""
import pytest


@pytest.mark.smoke
@pytest.mark.integration
class TestZeroCreditWritesBlocked:
    def test_post_brief_blocked(self, api, http, seed_session, mongo_db):
        # Seed with credits so we can create an agency + project, then drop to 0.
        user_id, _, headers = seed_session(credits=5000)
        http.post(f"{api}/agency/create", json={"name": "GateAgency"}, headers=headers)
        r = http.post(f"{api}/agency/projects", json={"name": "GateProject"},
                      headers=headers)
        assert r.status_code == 200, r.text
        proj_id = r.json()["project_id"]

        # Drop credits to 0 directly
        mongo_db.users.update_one(
            {"user_id": user_id},
            {"$set": {"credits": 0, "credits_remaining": 0}},
        )

        r = http.post(f"{api}/agency/projects/{proj_id}/brief",
                      json={"raw_text": "Launch a cold brew for Gen Z."},
                      headers=headers, timeout=60)
        assert r.status_code == 402, (
            f"expected 402, got {r.status_code}: {r.text[:200]}"
        )

    def test_get_timeline_still_allowed(self, api, http, seed_session, mongo_db):
        user_id, _, headers = seed_session(credits=5000)
        http.post(f"{api}/agency/create", json={"name": "GateAgency2"}, headers=headers)
        r = http.post(f"{api}/agency/projects", json={"name": "GateProject2"},
                      headers=headers)
        assert r.status_code == 200, r.text
        proj_id = r.json()["project_id"]

        mongo_db.users.update_one(
            {"user_id": user_id},
            {"$set": {"credits": 0, "credits_remaining": 0}},
        )

        r = http.get(f"{api}/agency/projects/{proj_id}/timeline", headers=headers)
        assert r.status_code == 200, r.text


@pytest.mark.smoke
@pytest.mark.live_gemini
@pytest.mark.integration
def test_admin_bypasses_charge(api, http, admin_token, mongo_db):
    """Admin invoking a cost endpoint should NOT decrement credits.

    Uses the existing admin (moulik.siddharth@gmail.com) without touching the
    real document — reads credits before/after and asserts unchanged.
    """
    http.post(f"{api}/agency/create", json={"name": "AdminBypassAgency"},
              headers=admin_token["headers"])
    r = http.post(f"{api}/agency/projects", json={"name": "AdminBypassProject"},
                  headers=admin_token["headers"])
    assert r.status_code == 200, r.text
    proj_id = r.json()["project_id"]

    try:
        def _credits():
            u = mongo_db.users.find_one({"user_id": admin_token["user_id"]})
            return (u or {}).get("credits_remaining") or (u or {}).get("credits") or 0

        before = _credits()
        http.post(f"{api}/agency/projects/{proj_id}/script/write",
                  json={}, headers=admin_token["headers"], timeout=180)
        after = _credits()

        assert before == after, (
            f"Admin credits should bypass — before={before}, after={after}"
        )
    finally:
        mongo_db.projects.delete_one({"project_id": proj_id})
