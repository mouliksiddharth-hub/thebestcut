"""Delivery stage polish — final vendor + export manifest.

Replaces /app/tests/smoke_delivery_polish.py.
"""
import uuid
from datetime import datetime, timezone

import pytest


@pytest.fixture
def delivery_project(api, http, admin_token, mongo_db):
    """Seed a project with brief / script / character / production / delivery
    children so the export manifest has real content to compose."""
    # Ensure agency
    http.post(f"{api}/agency/create", json={"name": "DeliverySmokeAgency"},
              headers=admin_token["headers"])
    r = http.post(f"{api}/agency/projects",
                  json={"name": f"DeliverySmoke_{uuid.uuid4().hex[:6]}"},
                  headers=admin_token["headers"])
    assert r.status_code == 200, f"create project: {r.text}"
    proj_id = r.json()["project_id"]

    mongo_db.scripts.insert_one({
        "project_id": proj_id,
        "content": "VO: Hello world",
        "version": 1,
    })
    mongo_db.characters.insert_one({
        "project_id": proj_id,
        "character_id": "c1",
        "name": "Hero",
        "image_url": "/api/uploads/x.jpg",
    })
    mongo_db.production_files.insert_one({
        "project_id": proj_id,
        "file_id": "pf1",
        "file_url": "/api/uploads/v.mp4",
        "original_name": "v.mp4",
        "file_type": "video",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    mongo_db.delivery_files.insert_one({
        "project_id": proj_id,
        "delivery_file_id": "df1",
        "file_url": "/api/uploads/final.mp4",
        "original_name": "final.mp4",
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    yield proj_id

    for coll in ("scripts", "characters", "production_files",
                 "delivery_files", "projects"):
        mongo_db[coll].delete_many({"project_id": proj_id})


@pytest.mark.smoke
@pytest.mark.integration
class TestFinalVendor:
    def test_set_persist_and_clear(self, api, http, admin_token, delivery_project):
        proj_id = delivery_project
        # set
        r = http.put(f"{api}/agency/projects/{proj_id}/delivery/final-vendor",
                     json={"vendor_email": "alice@vendor.io"},
                     headers=admin_token["headers"])
        assert r.status_code == 200, r.text
        assert r.json().get("delivery_final_vendor") == "alice@vendor.io"

        # persisted
        r = http.get(f"{api}/agency/projects/{proj_id}",
                     headers=admin_token["headers"])
        assert r.status_code == 200
        assert r.json().get("delivery_final_vendor") == "alice@vendor.io"

        # clear
        r = http.put(f"{api}/agency/projects/{proj_id}/delivery/final-vendor",
                     json={"vendor_email": ""},
                     headers=admin_token["headers"])
        assert r.status_code == 200, r.text
        assert r.json().get("delivery_final_vendor") is None


@pytest.mark.smoke
@pytest.mark.integration
class TestExportManifest:
    def test_manifest_content(self, api, http, admin_token, delivery_project):
        proj_id = delivery_project
        r = http.get(f"{api}/agency/projects/{proj_id}/delivery/export",
                     headers=admin_token["headers"])
        assert r.status_code == 200, r.text
        m = r.json()
        assert m["schema"] == "thebestcut.delivery.manifest.v1"
        assert m["project"]["project_id"] == proj_id
        assert m["counts"]["characters"] == 1
        assert m["counts"]["production_files"] == 1
        assert m["counts"]["delivery_files"] == 1
        assert len(m["delivery_files"]) == 1
        assert m["delivery_files"][0]["url"] == "/api/uploads/final.mp4"
        assert m["script"]["content"] == "VO: Hello world"

    def test_unauth_export_401(self, api, http, delivery_project):
        r = http.get(f"{api}/agency/projects/{delivery_project}/delivery/export")
        assert r.status_code == 401, f"expected 401, got {r.status_code}"
