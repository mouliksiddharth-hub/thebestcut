"""Agency credit-gate: zero-credit users blocked (402) on writes, allowed on reads.

Replaces /app/tests/smoke_agency_credit_gate.py.
"""
import uuid

import pytest


def _assert(label, response, expected):
    assert response.status_code == expected, (
        f"{label}: expected {expected}, got {response.status_code} — {response.text[:200]}"
    )


@pytest.mark.smoke
@pytest.mark.integration
class TestZeroCreditUserBlocked:
    def test_post_agency_create_blocked(self, api, http, seed_session):
        _, _, headers = seed_session(credits=0)
        r = http.post(f"{api}/agency/create", json={"name": "Demo"}, headers=headers)
        _assert("0cred POST /agency/create", r, 402)

    def test_get_agency_me_allowed(self, api, http, seed_session):
        _, _, headers = seed_session(credits=0)
        r = http.get(f"{api}/agency/me", headers=headers)
        _assert("0cred GET /agency/me", r, 200)

    def test_get_agency_templates_allowed(self, api, http, seed_session):
        _, _, headers = seed_session(credits=0)
        r = http.get(f"{api}/agency/templates", headers=headers)
        _assert("0cred GET /agency/templates", r, 200)

    def test_post_projects_blocked(self, api, http, seed_session):
        _, _, headers = seed_session(credits=0)
        r = http.post(f"{api}/agency/projects", json={"name": "Demo"}, headers=headers)
        _assert("0cred POST /agency/projects", r, 402)

    def test_upload_blocked(self, api, http, seed_session):
        _, _, headers_auth = seed_session(credits=0)
        # multipart — strip Content-Type so requests sets the boundary.
        headers = {"Authorization": headers_auth["Authorization"]}
        files = {"file": ("x.png", b"\x89PNG", "image/png")}
        r = http.post(f"{api}/agency/upload", files=files, headers=headers)
        _assert("0cred POST /agency/upload", r, 402)

    def test_member_invite_blocked(self, api, http, seed_session):
        _, _, headers = seed_session(credits=0)
        r = http.post(
            f"{api}/agency/members/invite",
            json={"email": "x@y.com", "role": "client", "name": "T"},
            headers=headers,
        )
        _assert("0cred POST /agency/members/invite", r, 402)


@pytest.mark.smoke
@pytest.mark.integration
class TestAdminBypasses:
    def test_admin_can_get(self, api, http, admin_token):
        r = http.get(f"{api}/agency/me", headers=admin_token["headers"])
        _assert("admin GET /agency/me", r, 200)

    def test_admin_can_create_project(self, api, http, admin_token, mongo_db):
        # Ensure the admin has an agency first (idempotent)
        http.post(f"{api}/agency/create", json={"name": "SmokeAdminAgency"},
                  headers=admin_token["headers"])
        r = http.post(
            f"{api}/agency/projects",
            json={"name": f"AdminTest_{uuid.uuid4().hex[:6]}"},
            headers=admin_token["headers"],
        )
        _assert("admin POST /agency/projects", r, 200)
        proj_id = r.json().get("project_id")
        assert proj_id, "Admin project create did not return project_id"
        mongo_db.projects.delete_one({"project_id": proj_id})


@pytest.mark.smoke
@pytest.mark.integration
class TestToppedUpUserAllowed:
    def test_topup_unlocks_writes(self, api, http, seed_session, mongo_db):
        user_id, _, headers = seed_session(credits=0)
        # Top up directly in DB
        mongo_db.users.update_one(
            {"user_id": user_id},
            {"$set": {"credits": 5000, "credits_remaining": 5000}},
        )
        r = http.post(f"{api}/agency/create", json={"name": "After Topup"}, headers=headers)
        _assert("topped POST /agency/create", r, 200)

