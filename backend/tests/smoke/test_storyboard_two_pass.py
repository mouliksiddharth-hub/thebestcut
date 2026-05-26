"""Storyboard P2/P3 — two-pass + environment lock contract.

Replaces /app/tests/smoke_storyboard_two_pass.py.
"""
import pytest


@pytest.mark.smoke
@pytest.mark.integration
def test_parse_returns_bible_and_panels(api, http, admin_token):
    r = http.post(
        f"{api}/generators/storyboard/parse",
        headers=admin_token["headers"],
        json={
            "script": ("Scene 1: Hero walks in. Scene 2: Hero picks up product. "
                       "Scene 3: Hero smiles."),
            "num_panels": 3,
            "has_character_image": True,
            "has_scene_image": True,
            "style": "Cinematic",
        },
        timeout=180,
    )
    assert r.status_code == 200, r.text
    d = r.json()
    assert "character_bible" in d
    assert "panels" in d
    assert len(d["panels"]) == 3
    assert all("prompt" in p and "panel" in p for p in d["panels"])


@pytest.mark.smoke
@pytest.mark.live_fal
@pytest.mark.live_gemini
@pytest.mark.integration
def test_generate_from_prompts_accepts_two_pass_and_scene_ref(api, http, admin_token):
    """Validates schema acceptance — bogus URLs may cause fal to 500 in CI;
    we accept either 200 (real fal call) or 500 (fal rejected bogus URL).
    A 422 would mean our pydantic schema is wrong, which IS the failure."""
    r = http.post(
        f"{api}/generators/storyboard/generate-from-prompts",
        headers=admin_token["headers"],
        json={
            "panels": [
                {"panel": 1, "prompt": "shot 1", "beat": "intro"},
                {"panel": 2, "prompt": "shot 2", "beat": "middle"},
                {"panel": 3, "prompt": "shot 3", "beat": "outro"},
            ],
            "character_bible": {
                "outfit": "blue jacket", "hair": "short",
                "accessories": "none", "makeup_or_grooming": "natural",
                "props_held": "phone",
            },
            "character_image_url": "https://example.com/char.jpg",
            "scene_image_url": "https://example.com/scene.jpg",
            "aspect_ratio": "16:9",
            "style": "Cinematic",
            "two_pass": True,
        },
        timeout=180,
    )
    assert r.status_code in (200, 500), (
        f"unexpected schema status: {r.status_code} {r.text[:300]}"
    )
    if r.status_code == 200:
        d = r.json()
        assert d.get("two_pass") is True, f"two_pass not echoed: {list(d.keys())}"
