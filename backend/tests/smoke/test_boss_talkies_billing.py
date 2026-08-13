"""Boss Talkies tier-based billing — verifies the duration → cost mapping.

≤30s → 1,500 credits
>30s, ≤60s → 3,000 credits
<5s or >65s → 400 rejection (no credits charged)
missing duration → 400 rejection
"""
import uuid

import pytest


def _payload(duration_s):
    """Minimal Boss Talkies input — all required fields present."""
    return {
        "template_id": "boss_talkies",
        "input_data": {
            "name": "Pytest Founder",
            "designation": "CEO",
            "company_website": "https://pytest.example.com",
            "user_video_url": "https://cdn.example.com/v.mp4",
            "user_logo_url": "https://cdn.example.com/l.png",
            "video_duration": duration_s,
            "audio_source": "extract_from_video",
            "language": "english",
            "country": "India",
            "brand_brief": "Pytest billing check.",
        },
    }


@pytest.mark.smoke
@pytest.mark.integration
class TestBossTalkiesTieredBilling:
    def test_short_video_charges_1500(self, api, http, seed_session, mongo_db):
        user_id, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(25), headers=headers,
                      timeout=15)
        assert r.status_code == 200, r.text
        gen_id = r.json()["generation_id"]
        gen = mongo_db.generations.find_one({"generation_id": gen_id})
        assert gen["credits_charged"] == 1500
        user = mongo_db.users.find_one({"user_id": user_id})
        assert user["credits_remaining"] == 5000 - 1500
        mongo_db.generations.delete_one({"generation_id": gen_id})

    def test_long_video_charges_3000(self, api, http, seed_session, mongo_db):
        user_id, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(55), headers=headers,
                      timeout=15)
        assert r.status_code == 200, r.text
        gen_id = r.json()["generation_id"]
        gen = mongo_db.generations.find_one({"generation_id": gen_id})
        assert gen["credits_charged"] == 3000
        user = mongo_db.users.find_one({"user_id": user_id})
        assert user["credits_remaining"] == 5000 - 3000
        mongo_db.generations.delete_one({"generation_id": gen_id})

    def test_boundary_30s_charges_1500(self, api, http, seed_session, mongo_db):
        """Exactly 30s is the cheap tier (≤30)."""
        user_id, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(30), headers=headers,
                      timeout=15)
        assert r.status_code == 200, r.text
        gen_id = r.json()["generation_id"]
        assert mongo_db.generations.find_one({"generation_id": gen_id})["credits_charged"] == 1500
        mongo_db.generations.delete_one({"generation_id": gen_id})

    def test_boundary_30_001s_charges_3000(self, api, http, seed_session, mongo_db):
        """30.001s flips to the expensive tier."""
        user_id, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(30.001), headers=headers,
                      timeout=15)
        assert r.status_code == 200, r.text
        gen_id = r.json()["generation_id"]
        assert mongo_db.generations.find_one({"generation_id": gen_id})["credits_charged"] == 3000
        mongo_db.generations.delete_one({"generation_id": gen_id})

    def test_too_short_rejected(self, api, http, seed_session):
        _, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(3), headers=headers,
                      timeout=15)
        assert r.status_code == 400, r.text
        assert "too short" in r.json()["detail"].lower()

    def test_too_long_rejected(self, api, http, seed_session):
        _, _, headers = seed_session(credits=5000)
        r = http.post(f"{api}/generations", json=_payload(70), headers=headers,
                      timeout=15)
        assert r.status_code == 400, r.text
        assert "60 seconds" in r.json()["detail"]

    def test_missing_duration_rejected(self, api, http, seed_session):
        _, _, headers = seed_session(credits=5000)
        payload = _payload(45)
        del payload["input_data"]["video_duration"]
        r = http.post(f"{api}/generations", json=payload, headers=headers,
                      timeout=15)
        assert r.status_code == 400, r.text
        assert "duration" in r.json()["detail"].lower()

    def test_insufficient_credits_for_long_tier(self, api, http, seed_session):
        """User has 2,000 credits — enough for ≤30s (1500) but NOT for >30s (3000)."""
        user_id, _, headers = seed_session(credits=2000)
        # Short tier passes
        r = http.post(f"{api}/generations", json=_payload(20), headers=headers,
                      timeout=15)
        assert r.status_code == 200, r.text
        # Long tier 402s
        _, _, headers2 = seed_session(credits=2000)
        r = http.post(f"{api}/generations", json=_payload(50), headers=headers2,
                      timeout=15)
        assert r.status_code == 402, r.text
        assert "3000" in r.json()["detail"]

    def test_admin_bypass_charges_zero_regardless_of_tier(
        self, api, http, admin_token, mongo_db
    ):
        before = mongo_db.users.find_one({"user_id": admin_token["user_id"]})
        before_cr = before.get("credits_remaining") or before.get("credits") or 0
        r = http.post(f"{api}/generations", json=_payload(55),
                      headers=admin_token["headers"], timeout=15)
        assert r.status_code == 200, r.text
        gen_id = r.json()["generation_id"]
        try:
            after = mongo_db.users.find_one({"user_id": admin_token["user_id"]})
            after_cr = after.get("credits_remaining") or after.get("credits") or 0
            assert before_cr == after_cr, (
                f"admin charged for boss_talkies: {before_cr} → {after_cr}"
            )
        finally:
            mongo_db.generations.delete_one({"generation_id": gen_id})
