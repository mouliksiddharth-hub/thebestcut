"""End-to-end generator smoke: script → character → storyboard.

Replaces /app/tests/smoke_generators.py and the relevant pieces of
/app/tests/smoke_storyboard_v2.py.

All three tests cost real Gemini / fal.ai credits — marked accordingly so
they're skipped by default. Run with:
    pytest /app/backend/tests/smoke/test_generators.py -m "live_fal or live_gemini"
"""
import pytest


@pytest.mark.smoke
@pytest.mark.live_gemini
@pytest.mark.integration
def test_script_generator(api, http, admin_token):
    r = http.post(
        f"{api}/generators/script",
        headers=admin_token["headers"],
        json={
            "platform": "Instagram Reels",
            "tone": "Confident",
            "language": "English",
            "hook_style": "Question",
            "duration": "15s",
            "viral_formula": True,
            "product_description": "an organic cold-pressed coffee brand for Gen Z students",
            "tab": "ai_script",
        },
        timeout=180,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert isinstance(data.get("script"), str) and len(data["script"]) > 20


@pytest.mark.smoke
@pytest.mark.live_fal
@pytest.mark.live_gemini
@pytest.mark.integration
@pytest.mark.slow
def test_character_generator_returns_four_seeds(api, http, admin_token):
    r = http.post(
        f"{api}/generators/character",
        headers=admin_token["headers"],
        json={
            "ethnicity": "South Asian",
            "age": "24",
            "gender": "Female",
            "style": "Studio Portrait",
            "expression": "Confident",
            "framing": "Lifestyle",
            "aspect_ratio": "1:1",
            "brief": "oversized cream sweater, gold hoop earrings",
            "tab": "realism",
        },
        timeout=300,
    )
    assert r.status_code == 200, r.text
    data = r.json()
    variations = data.get("variations") or data.get("images") or []
    assert len(variations) == 4, f"expected 4 variations, got {len(variations)}"
    if "variations" in data:
        seeds = [v.get("seed") for v in variations]
        assert len(set(seeds)) == 4, f"expected unique seeds, got {seeds}"


@pytest.mark.smoke
@pytest.mark.live_fal
@pytest.mark.live_gemini
@pytest.mark.integration
@pytest.mark.slow
def test_storyboard_parse_only(api, http, admin_token):
    """Free part of the storyboard pipeline — Gemini call, no fal.ai cost.
    Validates Character Bible + per-panel prompt extraction at 6 panels."""
    r = http.post(
        f"{api}/generators/storyboard/parse",
        headers=admin_token["headers"],
        json={
            "script": (
                "Hook: Coffee that doesn't taste like a punishment? "
                "Body: Cold-brew, single-origin Ethiopia, ready in 5 seconds. "
                "Show pour, sip, smile, lifestyle moment with friends. "
                "CTA: 30% off your first bag — thebestcoffee.in"
            ),
            "num_panels": 6,
            "style": "Cinematic",
            "has_character_image": True,
            "has_scene_image": False,
        },
        timeout=120,
    )
    assert r.status_code == 200, r.text
    d = r.json()
    assert d.get("num_panels") == 6
    assert len(d.get("panels", [])) == 6
    assert "character_bible" in d
    assert d["estimated_cost"] > 0
