"""Anti-spam smoke: rate limiter (429 after 5 rapid requests) + honeypot
(silent 200 with `website` filled, no email or DB row created).

Endpoints under test:
    POST /api/notify              — contact form / support / admin messages
    POST /api/template-requests   — Done-For-You lead intake
"""
import time
import uuid

import pytest


def _spoof_ip():
    """Unique X-Forwarded-For per test so rate-limit state doesn't leak between
    them. slowapi keys on the IP header we defined in _rate_key()."""
    o = uuid.uuid4().int
    return f"203.0.113.{o % 254 + 1}"


@pytest.mark.smoke
@pytest.mark.integration
class TestRateLimit:
    def test_notify_5_then_429(self, api, http):
        ip = _spoof_ip()
        h = {"Content-Type": "application/json", "X-Forwarded-For": ip}
        codes = []
        for i in range(7):
            r = http.post(f"{api}/notify", headers=h, json={
                "email": f"burst{i}@t.com", "name": "Burst",
                "subject": "x", "message": "y", "type": "contact",
            })
            codes.append(r.status_code)
        # 5 allowed, then 429 for the last two
        assert codes[:5] == [200, 200, 200, 200, 200], f"early codes: {codes}"
        assert codes[5] == 429, f"expected 429 on 6th, got {codes[5]}"
        assert codes[6] == 429, f"expected 429 on 7th, got {codes[6]}"

    def test_template_requests_5_then_429(self, api, http):
        ip = _spoof_ip()
        h = {"Content-Type": "application/json", "X-Forwarded-For": ip}
        codes = []
        for i in range(7):
            r = http.post(f"{api}/template-requests", headers=h, json={
                "template_id": "skincare_promo", "template_label": "Skincare",
                "name": f"Lead {i}", "email": f"lead{i}@t.com",
                "brief": "Testing rate limit — this is a longer brief to pass validation.",
                "source": "smoke",
            })
            codes.append(r.status_code)
        assert codes[:5] == [200] * 5, f"early codes: {codes}"
        assert codes[5] == 429
        assert codes[6] == 429


@pytest.mark.smoke
@pytest.mark.integration
class TestHoneypot:
    def test_notify_honeypot_silent_accept(self, api, http, mongo_db):
        ip = _spoof_ip()
        # Count baseline notification docs
        # (we filter on the unique subject to isolate this test's writes)
        subject = f"honeypot-notify-{uuid.uuid4().hex[:8]}"
        before = mongo_db.notifications.count_documents({"subject": subject})
        assert before == 0

        r = http.post(f"{api}/notify", json={
            "email": "bot@spam.io",
            "name": "SPAM BOT",
            "subject": subject,
            "message": "please buy my crypto",
            "type": "contact",
            "website": "https://spam.example.com",  # <— honeypot
        }, headers={"Content-Type": "application/json", "X-Forwarded-For": ip})

        assert r.status_code == 200, r.text
        assert r.json() == {"sent": True}
        # DB should have NO record because the honeypot bailed before insert
        after = mongo_db.notifications.count_documents({"subject": subject})
        assert after == 0, "Honeypot request landed in notifications collection!"

    def test_template_requests_honeypot_silent_accept(self, api, http, mongo_db):
        ip = _spoof_ip()
        brand = f"honeypot-brand-{uuid.uuid4().hex[:8]}"
        before = mongo_db.template_requests.count_documents({"brand": brand})
        assert before == 0

        r = http.post(f"{api}/template-requests", json={
            "template_id": "skincare_promo", "template_label": "Skincare",
            "name": "SPAM", "email": "spam@spam.io",
            "brand": brand,
            "brief": "spam brief - long enough to pass validation - this is bait",
            "website": "https://spammer.io",  # <— honeypot
        }, headers={"Content-Type": "application/json", "X-Forwarded-For": ip})

        assert r.status_code == 200, r.text
        # Honeypot returns a decoy request_id prefixed hp_
        assert r.json()["request_id"].startswith("hp_")
        # No DB row written
        after = mongo_db.template_requests.count_documents({"brand": brand})
        assert after == 0, "Honeypot request landed in template_requests collection!"

    def test_normal_request_still_works(self, api, http, mongo_db):
        """Sanity: the honeypot must not break legitimate submissions."""
        ip = _spoof_ip()
        subject = f"legit-{uuid.uuid4().hex[:8]}"
        r = http.post(f"{api}/notify", json={
            "email": "real.user@example.com",
            "name": "Real User",
            "subject": subject,
            "message": "Actual message — honeypot left empty.",
            "type": "contact",
            "website": "",  # empty — normal user
        }, headers={"Content-Type": "application/json", "X-Forwarded-For": ip})
        assert r.status_code == 200
        # DB record IS created
        got = mongo_db.notifications.find_one({"subject": subject})
        assert got is not None, "Legit submission was dropped"
        mongo_db.notifications.delete_one({"_id": got["_id"]})
