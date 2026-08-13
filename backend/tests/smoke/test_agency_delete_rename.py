"""Delete-project + rename-agency endpoints.

Replaces /app/tests/smoke_agency_delete_rename.py.
"""
import uuid

import pytest


def _assert(label, response, expected):
    assert response.status_code == expected, (
        f"{label}: expected {expected}, got {response.status_code} — {response.text[:200]}"
    )


@pytest.fixture
def _admin_with_agency(api, http, admin_token):
    """Make sure the admin has an agency before tests (idempotent)."""
    http.post(f"{api}/agency/create", json={"name": "PytestAgency"},
              headers=admin_token["headers"])
    return admin_token


@pytest.mark.smoke
@pytest.mark.integration
class TestRenameAgency:
    def test_rename_valid(self, api, http, _admin_with_agency):
        r = http.put(f"{api}/agency/rename",
                     json={"name": "PytestAgency Renamed"},
                     headers=_admin_with_agency["headers"])
        _assert("rename valid", r, 200)

    def test_rename_empty_400(self, api, http, _admin_with_agency):
        r = http.put(f"{api}/agency/rename",
                     json={"name": "   "},
                     headers=_admin_with_agency["headers"])
        _assert("rename empty", r, 400)

    def test_rename_no_agency_404(self, api, http, seed_session):
        _, _, headers = seed_session(credits=5000)
        r = http.put(f"{api}/agency/rename",
                     json={"name": "Ghost"}, headers=headers)
        _assert("nonadmin rename no-agency", r, 404)

    def test_rename_unauthed_401(self, api, http):
        r = http.put(f"{api}/agency/rename", json={"name": "X"})
        _assert("unauth rename", r, 401)


@pytest.mark.smoke
@pytest.mark.integration
class TestDeleteProject:
    def test_admin_delete_cascades(self, api, http, _admin_with_agency, mongo_db):
        # Create
        r = http.post(f"{api}/agency/projects",
                      json={"name": f"DeleteTest_{uuid.uuid4().hex[:6]}"},
                      headers=_admin_with_agency["headers"])
        _assert("seed project", r, 200)
        proj_id = r.json()["project_id"]

        # Seed cascade child docs
        seed = {
            "briefs": {"brief_id": uuid.uuid4().hex, "project_id": proj_id},
            "brief_attachments": {"attachment_id": uuid.uuid4().hex, "project_id": proj_id},
            "characters": {"character_id": uuid.uuid4().hex, "project_id": proj_id},
            "storyboards": {"storyboard_id": uuid.uuid4().hex, "project_id": proj_id},
            "scripts": {"script_id": uuid.uuid4().hex, "project_id": proj_id},
            "comments": {"comment_id": uuid.uuid4().hex, "project_id": proj_id,
                         "stage": "brief", "text": "x"},
        }
        for coll, doc in seed.items():
            mongo_db[coll].insert_one(doc)

        r = http.delete(f"{api}/agency/projects/{proj_id}",
                        headers=_admin_with_agency["headers"])
        _assert("admin delete project", r, 200)
        cascade = r.json().get("cascade", {})
        for coll in seed:
            assert cascade.get(coll, 0) >= 1, f"cascade missing for {coll}"

        # Verify project gone
        gone = mongo_db.projects.find_one({"project_id": proj_id})
        assert gone is None, "project still in DB after delete"

    def test_nonowner_403(self, api, http, _admin_with_agency, seed_session):
        # Admin creates project
        r = http.post(f"{api}/agency/projects",
                      json={"name": f"DelGuard_{uuid.uuid4().hex[:6]}"},
                      headers=_admin_with_agency["headers"])
        _assert("seed project", r, 200)
        proj_id = r.json()["project_id"]

        _, _, other_headers = seed_session(credits=5000)
        r = http.delete(f"{api}/agency/projects/{proj_id}", headers=other_headers)
        _assert("nonowner delete", r, 403)

    def test_missing_project_404(self, api, http, _admin_with_agency):
        r = http.delete(f"{api}/agency/projects/missing_{uuid.uuid4().hex[:8]}",
                        headers=_admin_with_agency["headers"])
        _assert("delete missing", r, 404)
