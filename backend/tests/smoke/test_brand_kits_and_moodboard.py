"""Brand Kits CRUD + async moodboard polling.

Replaces /app/tests/smoke_async_brandkits.py. Moodboard test is marked slow
because gpt-image-2 can take 60–120s.
"""
import time

import pytest


@pytest.mark.smoke
@pytest.mark.integration
def test_brand_kits_crud(api, http, admin_token):
    headers = admin_token["headers"]

    # Create
    r = http.post(
        f"{api}/generators/brand-kits",
        headers=headers,
        json={
            "name": "Pytest Skincare",
            "character_bible": {
                "outfit": "cream linen shirt, beige slacks, white sneakers",
                "hair": "shoulder-length wavy chestnut",
                "accessories": "small gold hoops",
                "makeup_or_grooming": "natural",
                "props_held": "branded glass bottle",
            },
            "character_image_url": "https://example.com/char.jpg",
            "scene_image_url": "https://example.com/scene.jpg",
            "seed": 1234567,
            "style": "Cinematic",
            "aspect_ratio": "16:9",
            "notes": "Pytest run",
        },
        timeout=60,
    )
    assert r.status_code == 200, r.text
    kit = r.json()
    kit_id = kit["kit_id"]

    try:
        # List
        r = http.get(f"{api}/generators/brand-kits", headers=headers, timeout=30)
        assert r.status_code == 200
        assert any(k["kit_id"] == kit_id for k in r.json().get("kits", []))

        # Fetch
        r = http.get(f"{api}/generators/brand-kits/{kit_id}", headers=headers, timeout=30)
        assert r.status_code == 200
        assert r.json()["character_bible"]["outfit"].startswith("cream linen")

        # Update
        upd_payload = {
            **{k: v for k, v in kit.items()
               if k not in ("kit_id", "user_id", "created_at", "updated_at")},
            "name": "Pytest Skincare — Updated",
        }
        r = http.put(f"{api}/generators/brand-kits/{kit_id}",
                     headers=headers, json=upd_payload, timeout=30)
        assert r.status_code == 200
        assert r.json().get("name") == "Pytest Skincare — Updated"
    finally:
        r = http.delete(f"{api}/generators/brand-kits/{kit_id}",
                        headers=headers, timeout=30)
        assert r.status_code == 200


@pytest.mark.slow
@pytest.mark.live_fal
@pytest.mark.integration
def test_moodboard_async_poll(api, http, admin_token):
    """Async moodboard returns a job_id immediately; poll until done/failed
    (max 4 min). Skipped by default — gpt-image-2 spends real credits."""
    base_image = "https://images.unsplash.com/photo-1556228720-195a672e8a03?w=800"
    r = http.post(
        f"{api}/generators/storyboard/moodboard",
        headers=admin_token["headers"],
        json={
            "base_image_url": base_image,
            "style_prompt": "premium organic skincare, warm beige tones, magazine editorial",
            "preserve_label_text": True,
        },
        timeout=30,
    )
    assert r.status_code == 200, r.text
    job_id = r.json()["job_id"]

    deadline = time.time() + 240
    while time.time() < deadline:
        time.sleep(4)
        s = http.get(f"{api}/generators/storyboard/moodboard/{job_id}",
                     headers=admin_token["headers"], timeout=15)
        d = s.json()
        if d["status"] == "done":
            assert d.get("moodboard_url"), "done without moodboard_url"
            return
        if d["status"] == "failed":
            pytest.skip(f"moodboard generation failed at fal: {d.get('error')}")
    pytest.fail("Moodboard poll timeout (240s)")
