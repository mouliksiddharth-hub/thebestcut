# TheBestCut — Test Suite

Pytest-driven test suite for the backend. All tests live under `/app/backend/tests/`.

## Layout

```
/app/backend/tests/
├── conftest.py                  # Shared fixtures: api, mongo_db, seed_session, admin_token
├── pytest.ini                   # markers + collection paths (one level up at /app/backend)
├── test_agency_api.py           # legacy agency CRUD coverage (older, unit-style)
├── test_agency_fixes.py
├── test_agency_phase2_api.py
├── test_boss_talkies.py         # Boss Talkies — full backend coverage
├── test_character_stage.py      # legacy
├── test_*.py                    # 11 legacy unit-style suites (Apr 2026)
└── smoke/                       # Migrated smoke scripts (Feb 2026)
    ├── test_agency_credit_gate.py
    ├── test_agency_delete_rename.py
    ├── test_agency_refactor.py
    ├── test_brand_awareness_webhook.py
    ├── test_brand_kits_and_moodboard.py
    ├── test_credit_deduction.py
    ├── test_delivery_polish.py
    ├── test_generators.py
    ├── test_razorpay_keys.py
    └── test_storyboard_two_pass.py
```

## Quick start

```bash
cd /app/backend
pytest tests/smoke -m "not slow and not live_fal and not live_gemini and not live_n8n and not live_razorpay"
```

That runs the cheap, deterministic subset (admin bypass, credit gates, delivery
manifest, brand kit CRUD, route-parity, storyboard parse). No third-party API
spend, no n8n webhook fired.

## Markers

| Marker            | Meaning                                              |
|-------------------|------------------------------------------------------|
| `smoke`           | All smoke tests (default).                           |
| `integration`     | Needs live FastAPI + Mongo (supervisor must be up).  |
| `live_n8n`        | Fires a real n8n webhook — skip in CI by default.    |
| `live_fal`        | Spends fal.ai credits.                               |
| `live_gemini`     | Spends Gemini credits.                               |
| `live_razorpay`   | Creates a real Razorpay order (no capture, no money).|
| `slow`            | Multi-minute (moodboard poll, character gen).        |

### Run subsets

```bash
# Cheap & fast (CI default)
pytest tests/smoke -m "not slow and not live_n8n and not live_fal and not live_gemini and not live_razorpay"

# Everything (will spend credits + fire n8n)
pytest tests/smoke

# Only billing-critical
pytest tests/smoke -m "live_razorpay"

# Only the webhook
pytest tests/smoke -m "live_n8n"
```

## Fixtures (defined in `conftest.py`)

- `api_base` → `https://bestcut-continue.preview.emergentagent.com` (or local 8001)
- `api` → `api_base + "/api"`
- `http` → `requests.Session()` with no preset auth
- `mongo_db` → Motor async handle on the live DB
- `seed_session(credits=N, admin=False)` → mints a throw-away user + 24h Bearer token; cleaned up at end-of-test
- `admin_token` → module-scoped Bearer token for `moulik.siddharth@gmail.com`

## Notes

- **No destructive ops on real users.** Tests seed disposable users (`pytest_<hex>@test.local`) and clean up by `user_id`. The admin account is only ever read; its session row is the only thing removed on teardown.
- **The legacy `/app/tests/`** dir is removed. The `test_razorpay_keys.py` and `agency_tour.py` Playwright sketch were moved here / deleted respectively.
- **MongoDB cleanup is best-effort.** If a test crashes mid-run, leftover `pytest_*@test.local` rows can be cleared with `db.users.deleteMany({email: /^pytest_/})`.
- **Why no `pytest-asyncio`?** Smoke tests use sync `requests` for HTTP + sync
  `pymongo` for DB ops. Avoids loop-juggling issues we hit with Motor across
  sync test bodies. The production app still uses Motor for hot-path async I/O;
  tests only need short setup/teardown ops where sync is simpler. The one
  exception is `test_brand_awareness_webhook.py::test_simulate_video_generation_dispatches`
  which runs the async `simulate_video_generation` server function inside a
  one-shot `asyncio.new_event_loop()`.
