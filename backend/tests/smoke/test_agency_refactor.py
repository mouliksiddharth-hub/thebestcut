"""Post-refactor route-parity smoke for /app/backend/agency/* submodules.

Replaces /app/tests/smoke_agency_refactor.py.
"""
import uuid

import pytest


CORE_GETS = [
    ("agency_core", "/api/agency/me"),
    ("agency_core", "/api/agency/dashboard"),
    ("agency_core", "/api/agency/members"),
    ("agency_core", "/api/agency/clients"),
    ("agency_core", "/api/agency/vendors"),
    ("projects",    "/api/agency/projects"),
    ("templates",   "/api/agency/templates"),
    ("analytics",   "/api/agency/analytics/revenue"),
]


@pytest.mark.smoke
@pytest.mark.integration
@pytest.mark.parametrize("mod, path", CORE_GETS, ids=[p for _, p in CORE_GETS])
def test_core_get_endpoints(api_base, http, admin_token, mod, path):
    r = http.get(f"{api_base}{path}", headers=admin_token["headers"])
    assert r.status_code == 200, f"[{mod}] GET {path} → {r.status_code}: {r.text[:200]}"


@pytest.mark.smoke
@pytest.mark.integration
def test_project_subresource_endpoints(api, api_base, http, admin_token, mongo_db):
    # Ensure agency exists
    http.post(f"{api}/agency/create", json={"name": "RefactorSmokeAgency"},
              headers=admin_token["headers"])
    # Create a project
    r = http.post(f"{api}/agency/projects",
                  json={"name": f"RefactorSmoke_{uuid.uuid4().hex[:6]}"},
                  headers=admin_token["headers"])
    assert r.status_code == 200, f"create project: {r.status_code} {r.text}"
    proj_id = r.json()["project_id"]

    try:
        sub_paths = [
            f"/api/agency/projects/{proj_id}/brief",
            f"/api/agency/projects/{proj_id}/brief/attachments",
            f"/api/agency/projects/{proj_id}/characters",
            f"/api/agency/projects/{proj_id}/character/guide",
            f"/api/agency/projects/{proj_id}/storyboards",
            f"/api/agency/projects/{proj_id}/storyboard/references",
            f"/api/agency/projects/{proj_id}/storyboard/assets",
            f"/api/agency/projects/{proj_id}/scripts",
            f"/api/agency/projects/{proj_id}/script/references",
            f"/api/agency/projects/{proj_id}/production",
            f"/api/agency/projects/{proj_id}/delivery",
            f"/api/agency/projects/{proj_id}/delivery/files",
            f"/api/agency/projects/{proj_id}/comments",
            f"/api/agency/projects/{proj_id}/timeline",
            f"/api/agency/projects/{proj_id}/activity",
            f"/api/agency/projects/{proj_id}/chat",
            f"/api/agency/projects/{proj_id}/assignments",
            f"/api/agency/projects/{proj_id}/reminders",
        ]
        for path in sub_paths:
            r = http.get(f"{api_base}{path}", headers=admin_token["headers"])
            assert 200 <= r.status_code < 400, f"GET {path} → {r.status_code}: {r.text[:200]}"
    finally:
        mongo_db.projects.delete_one({"project_id": proj_id})
