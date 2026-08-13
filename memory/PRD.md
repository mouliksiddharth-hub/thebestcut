# The Best Cut — PRD

## Original Problem Statement
AI-powered video ad template platform with Agency Mode, modular pipeline, and AI generation tools.

## Architecture
- **Frontend**: React 19 + Tailwind + Framer Motion + Shadcn/UI + craco
- **Backend**: FastAPI + MongoDB (Motor async)
- **Auth**: Google OAuth (Emergent-managed) — session cookies
- **AI Text**: Google Gemini 2.5 Flash via direct `google-genai` SDK (own API key, retry-hardened shim at `llm_shim.py`)
- **AI Images**: fal.ai — `fal-ai/flux/dev` (realism), `fal-ai/flux-pro` (hyperreal), `fal-ai/flux-pro/kontext/max` + `…/multi` (consistent storyboards), `openai/gpt-image-2/edit` (moodboard, label text preservation)
- **Payments**: Razorpay live (`rzp_live_RmG4fDz7A8vOyO`)
- **Notifications**: Slack webhook (replaced all Resend email)

## What's Been Implemented (latest session — Feb 2026)

### Boss Talkies tier-based billing — wired (Feb 2026)

**Display** (form header): "Up to 30 seconds · 1,500 credits  ·  Up to 60 seconds · 3,000 credits"

**Real charging logic**:
- Frontend (`BossTalkies.jsx`) — `readVideoDuration()` helper reads the file's duration via an offscreen `<video>.loadedmetadata` event BEFORE upload. Rejects <5s / >65s files client-side, surfaces a detected-duration + cost preview right below the upload slot. Ships `video_duration` (float seconds) in `input_data`.
- Backend (`server.py /generations`) — for `template_id == "boss_talkies"`, ignores the flat `credits_cost: 1500` and computes:
  - `dur <= 30` → 1,500 credits
  - `30 < dur <= 65` → 3,000 credits
  - `dur < 5` or `dur > 65` → 400 rejection (no credits charged)
  - missing `video_duration` → 400 rejection
- Insufficient-credits flows through the existing global 402 → `<CreditPaywall />` modal (matches Brand Awareness).

**Coverage** — new pytest module `tests/smoke/test_boss_talkies_billing.py` with 9 tests covering:
- short tier charges 1500 + correct decrement
- long tier charges 3000 + correct decrement
- exact 30.0s boundary stays in cheap tier
- 30.001s flips to expensive tier
- <5s rejected
- >65s rejected
- missing duration rejected
- user with 2,000 credits can submit short but is 402'd on long
- admin bypass charges 0 even on the long tier

All **9/9 billing tests green in 1.4s**; full suite **52/52 green in 56s**.

### Test suite refactor — `/app/tests/smoke_*` → `/app/backend/tests/smoke/` (Feb 2026)
Consolidated 11 ad-hoc `python3 smoke_*.py` scripts into a single pytest suite under `/app/backend/tests/`. Each smoke script previously copy-pasted its own `seed_user / make_session / load_dotenv / read frontend .env / cleanup` — now factored into shared fixtures in `conftest.py`.

**Shared fixtures** (`conftest.py`)
- `api_base` / `api` — resolves `REACT_APP_BACKEND_URL`, falls back to localhost.
- `mongo_db` — sync pymongo handle (replaced Motor for fixture setup to avoid asyncio loop juggling across sync test bodies).
- `seed_session(credits=N, admin=False)` → mints a throwaway `pytest_<hex>@test.local` user + 24h Bearer token, cleaned up at end-of-test.
- `admin_token` — module-scoped session for `moulik.siddharth@gmail.com`; never deletes the real user, only the session row.
- `http` — `requests.Session()`.

**Markers** (`pytest.ini`)
- `smoke` — all migrated tests (default).
- `integration` — needs live FastAPI + Mongo (supervisor must be up).
- `live_n8n` / `live_fal` / `live_gemini` / `live_razorpay` — third-party spend; skipped by default.
- `slow` — multi-minute (moodboard, character gen).

**Migrated files** (10 new, 1 legacy untouched)
| New (pytest) | Replaces |
|---|---|
| `smoke/test_agency_credit_gate.py` | `smoke_agency_credit_gate.py` |
| `smoke/test_agency_delete_rename.py` | `smoke_agency_delete_rename.py` |
| `smoke/test_agency_refactor.py` | `smoke_agency_refactor.py` |
| `smoke/test_brand_awareness_webhook.py` | `smoke_brand_awareness_webhook.py` |
| `smoke/test_brand_kits_and_moodboard.py` | `smoke_async_brandkits.py` |
| `smoke/test_credit_deduction.py` | `smoke_credit_gates.py` |
| `smoke/test_delivery_polish.py` | `smoke_delivery_polish.py` |
| `smoke/test_generators.py` | `smoke_generators.py` + `smoke_storyboard_v2.py` |
| `smoke/test_razorpay_keys.py` | `test_razorpay_keys.py` |
| `smoke/test_storyboard_two_pass.py` | `smoke_storyboard_two_pass.py` |
| `test_boss_talkies.py` (existing) | (unchanged, just shares conftest now) |

**Safety improvement**: the original `smoke_credit_gates.py` did `delete_many({"email": admin_email})` to test admin bypass — would have wiped the real admin user. Replaced with read-only before/after credit comparison against the existing admin, using `admin_token` fixture.

**Run subsets** (documented in `/app/backend/tests/README.md`)
```bash
# CI default — cheap, deterministic, no third-party spend (~15s, 43 tests)
pytest tests/smoke tests/test_boss_talkies.py \
  -m "not slow and not live_n8n and not live_fal and not live_gemini and not live_razorpay"

# Just the n8n webhook check
pytest tests/smoke -m "live_n8n"

# Full live battery (will spend Gemini + fal credits)
pytest tests/smoke
```

**Result**: **43/43 passing in 15s** on the cheap subset. 53 tests collected total; 10 are gated behind `live_*` / `slow` markers.

**Cleanup**: `/app/tests/smoke_*.py`, `/app/tests/test_razorpay_keys.py`, `/app/tests/__init__.py` deleted. `/app/tests/agency_tour.py` (Playwright sketch, separate use case) retained.

### Branding refresh + Boss Talkies polish (Feb 2026)

**New logo across the entire app** — user-supplied PNG (1076×1016, RGBA, 57KB) saved to `/app/frontend/public/logo.png` AND `/app/frontend/public/logo-black.png`. All component references migrated from `/logo-black.svg` → `/logo-black.png`: `SiteNav`, `SiteFooter`, `DashboardLayout` (×2 instances — sidebar and mobile header), `AgencyLayout`. Manifest + favicon + apple-touch + structured-data `logo` all auto-updated (they already referenced `/logo.png`). Safari pinned-tab `mask-icon` left on the legacy `/logo-black.svg` (one optional Safari-only icon — low priority).

**Pricing changes**:
- `boss_talkies`: 2,500 → **1,500 credits**, `duration_seconds: 60` added
- `ugc_with_product` (Skincare Product Promo): 2,000 → **1,500 credits**

**Boss Talkies card cleanup** to match the Brand Awareness aesthetic on Landing + Templates:
- Regenerated `/public/templates/boss_talkies.png` poster — clean charcoal silhouette with warm/cool rim-light + vignette + film grain. Removed all overlay text/badges ("SELF-SERVE · ~5 MIN" pill, "Boss Talkies." headline text, "2,500 CREDITS" badge) — now a pure visual.
- Card CTA already reads "Open Generator" (template has `route` → `isGenerator=true`).
- Card caption now reads "Best for: Founders, execs, thought leaders · Up to 60 seconds · 1,500 credits".

**Boss Talkies form cleanup** (`/create/boss-talkies`):
- Removed cost pill from header — header now reads only "Boss Talkies", no "~5 min" subtitle, no credit price.
- Removed client-side `insufficientCredits` gating entirely — submit button always reads "Generate Video"; missing-credits cases now flow through the existing global 402 → `<CreditPaywall />` like every other paid action in the app.
- Updated video duration hint and validator message: 35–65s → **30–60 seconds**.

**Templates page caption rewrite**:
- Old: `~15s output (fixed)` / `~15s output` (mismatched per-template phrasing).
- New: `Up to N seconds` consistently, where N = `template.duration_seconds || 15`. Matches Boss Talkies, Brand Awareness, Skincare and Cinematic alike.
- Removed the `duration_locked` "fixed" red pill from the card header — Brand Awareness/Skincare no longer flag a fixed-duration status visually.

### Boss Talkies self-serve template — shipped end-to-end (Feb 2026)
The founder/exec talking-head template (`template_id=boss_talkies`, 2,500 credits, ~5 min) was 90% built last session. Closed it out and verified end-to-end:

**Frontend completions**
- Registered `<Route path="/create/boss-talkies" element={<BossTalkies />} />` inside `<ProtectedRoute>` in `App.js`.
- Fixed redirect bug in `BossTalkies.jsx` — on successful submit, `navigate("/generation/{id}")` instead of `/generation-progress/{id}` (route didn't exist).
- Templates page `classify()` extended: any template with `category === "self_serve"` now lands in the SELF-SERVE group (previously fell into the unlabeled "tools" bucket because of its `route` field).
- Landing page (`See It In Action` row) — new SELF-SERVE tile for Boss Talkies with hover-reveal "Generate" button; `data-testid=landing-card-boss_talkies` + `try-boss_talkies`.
- New 720×1280 poster generated at `/app/frontend/public/templates/boss_talkies.png` (PIL — warm off-white background, soft red glow, presenter silhouette, mic icon, "SELF-SERVE · ~5 MIN" pill, "Boss Talkies." headline, "2,500 CREDITS" bottom-right badge).

**Bug fixes from iteration_18 testing pass**
- CRITICAL: `BossTalkies.jsx` was reading `user?.credits` but `/auth/me` serializes `credits_remaining` — every user (including admins) was stuck on a disabled "Need 2,500 more credits" submit. Fixed to `user?.credits_remaining ?? 0` AND added `!user?.is_admin` short-circuit so admins always see the enabled button regardless of balance.
- MEDIUM: removed hardcoded personal data ("Nitin Raj", "Founder & CEO", "https://yourcompany.com") from form placeholders — now generic "Your full name", "e.g. Founder & CEO", "https://example.com".

**Verified**
- iteration_18: 11/11 backend (templates, /me/boss-talkies-profile auth gating, /upload/media mime+size validation, /generations admin bypass + n8n dispatch, webhook persistence of `boss_talkies_voice_id/audio_sample_url/logo_url/video_url`) — `/app/backend/tests/test_boss_talkies.py`.
- iteration_19: 4/4 frontend — submit button now reads "Generate · 2,500 credits" + enabled for authed admin, placeholders are generic, form initialises empty, Landing tile + Templates SELF-SERVE classification + ProtectedRoute redirect all hold.

### Admin Request Inbox + Done-For-You expansion (Feb 2026)

**Two new Done-For-You templates** — Cinematic Promo and Product Showcase moved from the COMING SOON blur strip into the live DONE FOR YOU group on both surfaces. User-supplied Drive sample videos downloaded to `/app/frontend/public/videos/cinematic_promo.mp4` (50MB) and `product_showcase.mp4` (8MB) via `gdown --fuzzy`. Backend flipped `is_live=True` and stamped a new `category="done_for_you"` field; `ugc_with_product` (Skincare) also got the same tag. Frontend `templateVideos` map extended on both pages; classification helper now uses `template.category === "done_for_you" || DONE_FOR_YOU_IDS.has(template.template_id)` so anything new just needs the tag. `isSkincare` was generalised to `isRequestable` — clicking any DONE FOR YOU card opens the `<TemplateRequestModal />` with the right `templateLabel`. Result on Landing: 1 SELF-SERVE → 3 DONE FOR YOU (3 Request This buttons) → generators → 6 COMING SOON (down from 8). All confirmed via Playwright.

**Admin Request Inbox at `/admin/requests`** — the team now works leads from inside the app instead of just Slack.

Backend (`server.py`):
- `GET /api/admin/template-requests?status=new|replied|closed|all` — list with status filter + aggregate counts per status + total. Admin-only via new `_require_admin` helper that 403s non-admins.
- `PUT /api/admin/template-requests/{request_id}` — update `status` (validated against the 3-state machine) and/or `internal_note`. Stamps `updated_at` + `updated_by` (admin's email).

Frontend (`AdminRequestsInbox.jsx`):
- Sticky header + Refresh, 4 status pills (New / Replied / Closed / All) with live counts.
- Left list of leads showing name, status pill, email, template tag, brand, source, brief preview, relative-time stamp; selected row highlighted with red ring.
- Right detail panel (sticky on lg+): full meta, brief in a quoted block, **Internal note** textarea with dirty-state Save/Saved indicator, and 3 action buttons:
  - **Reply via email** → opens `mailto:` with pre-filled subject + body containing the original brief as a blockquote, *and* auto-flips status to `replied` if not already.
  - **Mark replied** → one-click status flip (hidden when already replied).
  - **Close** / **Reopen** depending on current status.
- Soft admin guard (`user.is_admin === false` → friendly "Admins only" page); the real auth check is on the backend.
- Discoverability: small "Request Inbox" pill rendered next to "Welcome back" on the Dashboard, visible only when `user.is_admin === true`.

**Verified end-to-end on the live preview**:
- Seeded 3 requests (2 new + 1 replied) → inbox tabs read `New 3, Replied 1, Closed 0, All 4`.
- Clicked second row → "Mark replied" → DB updated, counts re-balanced to `New 2, Replied 2`, detail pill turned green.
- Internal note "Sent quote $4k — waiting for sign-off" saved; "Saved" indicator appeared.
- Filtered to Replied tab → exactly 2 rows shown, including the just-flipped one.
- Backend: anonymous GET returns 401; non-admin would get 403 (gated by `ADMIN_EMAILS`); admin token returns the right shape (`{items, counts, total}`).

### "Request This" intake modal — Done-For-You lead capture (Feb 2026)
The "Request This" CTA on Skincare Product Promo (introduced last task) was wired to the same login/dashboard handler. Replaced with a real, focused lead-capture flow:

**Backend** — `POST /api/template-requests` in `server.py`:
- Pydantic-validated `TemplateRequestPayload` (template_id, template_label, name, email, brand, brief, source).
- Server-side validation: required fields + basic email format check, returns 400 with descriptive `detail`.
- Persists to a new `template_requests` collection (`request_id, template_id, template_label, name, email, brand, brief, source, user_id?, user_email?, created_at, status: "new"`).
- Best-effort attaches the logged-in user via `get_current_user` (open endpoint — anonymous landing-page visitors can request too).
- Fires a rich Slack `chat.postMessage` via the existing `send_slack_notification()` helper: header block, key/value field grid (template, contact, brand, source), truncated brief blockquote, context line with `request_id` + auth status. Slack failure is swallowed (lead is still saved).

**Frontend** — `/app/frontend/src/components/TemplateRequestModal.jsx`:
- Single shared modal used by both `LandingPage.jsx` (`source: "landing_page"`) and `Templates.jsx` (`source: "templates_page"`).
- Backdrop blur, esc-to-close, click-outside-to-close (blocked while submitting).
- Form: name, email, brand (optional), brief textarea with a live char counter + 10-char minimum.
- Auto-prefills `name`/`email` from `useAuth()` for logged-in users; stays editable.
- Submit button uses `disabled:opacity-50` until the brief is valid — proven correct via Playwright (`Send request` stayed disabled at 5 chars, enabled at 60 chars).
- On success: animated check + "Request received" panel showing the email it'll be replied to within 24h. Submitting state, server error display, and graceful reset on re-open.
- All elements carry data-testids: `template-request-modal`, `template-request-{name,email,brand,brief}`, `template-request-submit`, `template-request-success`, `template-request-close`, `template-request-error`, `template-request-done-close`.

**Verified end-to-end** on the live preview URL:
- Anonymous flow (Landing): Skincare "Request This" hover button opens modal → fill form → submit → success view rendered → Mongo doc `treq_…` persisted with `source: "landing_page"`.
- Authed flow (Templates page): button opens modal with `name="Nitin Raj"`/`email="nitinraj@t9l.com"` auto-prefilled → server returns success → Mongo doc with `source: "templates_page"` + `user_id`/`user_email` linked.
- Server-side: `POST /api/template-requests` returns `{request_id, ok: true}` on valid; rejects empty brief (400 "name, email and brief are required"); rejects malformed email (400 "Enter a valid email").

### Templates row — group labels + Coming Soon polish (Feb 2026)
Same horizontal layout on both surfaces (`LandingPage.jsx` "See It In Action" row, `Templates.jsx` 4-column grid). No stacking, no tabs — just light-grey uppercase group labels sitting flush above cards + a CTA + state change pass:

- **Order**: SELF-SERVE → DONE FOR YOU → (generator tools, unlabeled) → COMING SOON. Templates.jsx sorts by group via a `classify(template)` helper; Landing.jsx splits the array literals to match.
- **Labels (`text-[10px] font-semibold uppercase tracking-[0.12em] text-[#141414]/35`)**: only the first card in each group renders text; siblings keep an `h-4` placeholder so card-thumbnail tops stay aligned. Each group label carries `data-testid="group-label-{group}"`.
- **SELF-SERVE** → Brand Awareness only. CTA stays "Use This Template" (Templates) / "Generate" (Landing hover).
- **DONE FOR YOU** → Skincare Product Promo. CTA now reads **"Request This"** on both surfaces (Templates page button + Landing hover button), test-id `request-ugc_with_product`.
- **COMING SOON** → every blurred preview tile (Templates: `is_live === false`; Landing: the 8 hardcoded agency-only IDs). Lock icon + "Agency Access Only" copy replaced with a single rounded "Coming Soon" pill (`text-[10px] font-bold uppercase tracking-[0.14em] px-3.5 py-1.5 rounded-full bg-white/85 text-[#141414]/70 backdrop-blur-sm`); blur preserved. Disabled bottom CTA on Templates also relabeled "Coming Soon".

**Verified** via Playwright on the live preview URL:
- Templates page (auth as admin): all 3 group labels render with correct text; 8 Coming Soon badges, 0 Lock icons, zero occurrences of "Agency Access Only" copy anywhere in the DOM; first 4 cards in render order are `ugc_without_product, ugc_with_product, script_generator, character_generator` — exactly the spec'd grouping.
- Landing `/` `#templates`: same checks pass; "Request This" hover button confirmed on Skincare card.

### Agency Delivery stage polish (Feb 2026)
The Delivery stage had three obvious UX gaps that all looked functional but were mocked or broken:
1. **Final Vendor dropdown** — selection wasn't persisted anywhere; reloading the page reset it.
2. **Export Package** button — pure visual mock (2-second `setTimeout`, no actual export).
3. **No client-approve button** on the delivery row, despite the underlying `stages/delivery/approve` endpoint existing.
Plus a contrast bug: feedback text and review comments rendered in `text-[#ccc]` (very light gray) on white cards — effectively invisible.

**Backend**
- `PUT /api/agency/projects/{id}/delivery/final-vendor` — stores the chosen vendor email on the project doc (`delivery_final_vendor`). Idempotent, accepts empty string to clear.
- `GET /api/agency/projects/{id}/delivery/export` — returns a comprehensive JSON **delivery manifest** with schema `thebestcut.delivery.manifest.v1`. Pulls together project meta, brief, script, every character (id + image_url + seed), every storyboard (panels + seed + style), every storyboard scene, production files (urls + feedback), delivery files (urls + feedback), and timestamp reviews — plus aggregate counts. Single artefact a client can archive as the "this is everything we shipped" record.

**Frontend (`DeliveryStage.jsx`)**
- Final Vendor `<select>` is now wired: change handler saves to backend, syncs back from `project.delivery_final_vendor` on mount/update, shows a "Saved" affordance + a "Shipping vendor's cut" caption.
- Export Package button calls the new endpoint, builds a JSON blob client-side, and triggers a `<a download>` of `{ProjectName}_delivery_manifest.json` (filename sanitised).
- New **"Awaiting final approval / Approve delivery"** row sits under the 3-column toolbar — green button calls existing `PUT /stages/delivery/approve`. Once approved the row flips to an emerald success state showing the approved-at timestamp. Hidden in client mode (clients use the right-rail Approval Gate).
- Version History panel now shows file count badge, makes each entry a clickable button that switches `activeVideo`, and renders `v{N}` based on count, fixing the bug where it used the non-existent `uploaded_at` field instead of `created_at`.
- Fixed `text-[#ccc]` → `text-[#141414]/80` everywhere on white cards (review comments, feedback display). Plus `text-[#555]` → `text-[#141414]/55` on the empty-reviews helper text.

**Verified**
- `/app/tests/smoke_delivery_polish.py` — 5/5: set/persist/clear final vendor, full manifest content (counts + schema + script content), unauth 401.
- End-to-end Playwright run: opened a real project as admin, clicked Delivery, clicked Export Package — browser actually downloaded `Brief_Debug_delivery_manifest.json` (2.4KB) with the right schema + final-vendor field populated.

### Storyboard P2/P3 features verified (Feb 2026)
Two-pass style transfer (P2) and Environment Lock via `scene_image_url` (P3) were already implemented in `generator_routes.py` (lines 549–582 multi-ref Kontext, 615–641 second pass anchored to panel #1) and wired in the UI (`StoryboardMaker.jsx` two-pass checkbox + scene reference upload). Added `/app/tests/smoke_storyboard_two_pass.py` — 4/4: parse returns Character Bible + per-panel prompts, `generate-from-prompts` accepts both flags, response echoes `two_pass=True`, credits correctly charged (3 panels × 100cr × 2 = 600cr) with no leaks.

### Global `window.fetch` Bearer wrapper (Feb 2026)
**Problem:** 19 agency pages (ProjectView, StoryboardStage, CharacterStage, ScriptStage, DeliveryStage, ProductionStage, CommunicationPanel, TemplateMarketplace, RevenueAnalytics, etc.) made **~101 raw `fetch()` calls** using `credentials: "include"`. These worked in normal Chrome thanks to the session cookie but **silently broke in incognito** (where the ingress CORS rewrite drops the Set-Cookie header) — every stage would render empty / "not found".

**Fix:** one surgical monkey-patch in `App.js` wraps `window.fetch` once:
- Detects requests going to our own backend (`REACT_APP_BACKEND_URL/...`)
- Attaches `Authorization: Bearer <token>` from localStorage if missing
- Ensures `credentials: "include"` so cookies also ride when they work
- Third-party fetches pass through untouched — zero risk of leaking the token
- Idempotent via `window.__tbc_fetch_patched__` flag (safe under hot reload / StrictMode)

**Verified end-to-end (incognito simulation — zero cookies)**:
- Created `FetchPatchTest` project via API
- Visited `/agency/projects/{id}` in a cookie-less Playwright context with only the Bearer token in localStorage
- All 25 API requests carried `Authorization: Bearer <token>` ✅
- Project name "FetchPatchTest" rendered in the header ✅
- All tabs (Brief, Script, Character, Storyboard, Production, Delivery) loaded their data (6 project fetches, 6 assignments, 4 brief fetches — all succeeded) ✅
- Add Vendor modal with "All Stages" toggle functional ✅
- **Regression suite green**: 10/10 credit-gate + 28/28 agency refactor + 8/8 delete-rename = 46/46

**Zero file churn** — none of the 19 existing pages needed code changes. Every current and future raw `fetch()` call to our backend now auto-authenticates.

### Vendor: assign to all stages (Feb 2026)
The "Assign Vendor" modal in `VendorControlLayer.jsx` previously let you pick exactly ONE stage at a time. Upgraded to multi-select with an "All Stages" shortcut:

- **New "All Stages" pill** at the start of the stage picker — toggles every assignable stage (script, character, storyboard, production, delivery; brief is excluded since it's intake-only) on/off in one click.
- **Individual stage pills** now behave as multi-select — click to toggle. State is a `Set<string>`.
- **Live summary** under the picker: "Assigning to N stage(s)."
- **Confirm button label** adapts: "Assign Vendor" (single) / "Assign to N stages" (multi).
- **Parallel fan-out**: backend endpoint is still one-stage-per-call, so the client issues N parallel `PUT /agency/projects/{id}/stages/{stage}/assign` requests via `Promise.all`. If any subset fails, successes are kept and a friendly error lists the failed stages.
- **Migrated to `api` axios instance** from raw `fetch()` — Bearer token now attached automatically so the modal works in incognito without the cookie hack.

**Verified end-to-end**: 5 parallel PUTs → HTTP 200 each → all 5 assignments persisted and returned via `GET /assignments`. Playwright UI asserts: "All Stages" selects 5, deselecting Production leaves 4, button label reads "Assign to 4 stages". 10/10 credit-gate + 28/28 agency-refactor + 8/8 delete-rename regressions still green.

### Delete projects + rename agency (Feb 2026)

**Backend**
- `DELETE /api/agency/projects/{project_id}` — owner / agency-admin / Emergent-admin only. Cascade-deletes across 18 per-project collections (briefs, brief_attachments, characters, character_guides, storyboards, storyboard_references/assets/scenes, scripts, script_references, production_files, delivery_files, delivery_reviews, comments, activity, timeline, chat_messages, assignments, reminders). Returns `{project_id, deleted: true, cascade: {...counts}}`.
- `PUT /api/agency/rename` — agency creator / admin role only. Takes `{name}`, rejects empty strings with 400, 403 for non-admins, 404 when user has no agency.

**Frontend**
- `ProjectsList.jsx` rewritten with a hover-revealed `⋯` menu on every kanban card + list row that opens a "Delete project" action, backed by a destructive confirmation modal listing every cascading artefact. Uses the Bearer-aware `api` axios instance.
- `AgencyLayout.jsx` sidebar brand block is now an inline editable name with pencil/check affordances. Only admin-role users see the pencil. Enter saves, Esc cancels, blur auto-saves.
- Fixed a latent bug: `AgencyLayout` was using raw `fetch()` instead of the `api` axios instance, so in incognito (where the ingress strips Set-Cookie) the sidebar showed "Agency" instead of the real name. Switched to `api.get/post` so the Bearer token goes along.

**Verified** via `/app/tests/smoke_agency_delete_rename.py` — 8/8 passing: admin/non-admin/unauth matrix for both endpoints, cascade counts confirmed across all seeded child collections, project record gone from DB after delete. Also confirmed via Playwright: rename pencil appears, delete menu + modal render correctly.

### INCOGNITO OAUTH LOOP — Real root cause finally fixed (Feb 2026)
Diagnosis via live Playwright network trace revealed the **platform-level ingress issue** the `samesite=lax` fix couldn't touch:

**Cloudflare/K8s ingress in front of the backend rewrites the `Access-Control-Allow-Origin` response header to `*`**, while preserving `Access-Control-Allow-Credentials: true`. This combination is **illegal per the CORS spec** — browsers (especially Chrome incognito's stricter mode, and Safari ITP) silently drop the `Set-Cookie` header. Normal Chrome was lenient enough to sometimes accept it; incognito never did, so the session cookie was never stored → every `/auth/me` returned 401 → infinite login loop.

Verified: backend at `localhost:8001` returns correct `ACAO: <origin>, ACAC: true`. Response reaching the browser through the ingress shows `ACAO: *, ACAC: true` — clear evidence of header rewrite.

**Fix (cookie-independent auth):** switched to **Bearer token in `Authorization` header**, bypassing the cookie/CORS issue entirely:

1. **Backend `/auth/session`** — response body now also includes `session_token` alongside the user fields. Cookie still set as defense-in-depth but no longer load-bearing.
2. **Frontend `App.js`** — added `setSessionToken/getSessionToken` helpers persisting to `localStorage` (key: `tbc_session_token`). Axios request interceptor now attaches `Authorization: Bearer <token>` on every call.
3. **AuthCallback** persists the token FIRST (before setUser / refreshUser / navigate) so every subsequent request authenticates via Bearer.
4. **Logout + `auth:unauthorized` handler** clear the localStorage token.
5. **Backend `get_current_user`** already supported Bearer tokens, so no backend auth logic changes were needed.

**Verified end-to-end:**
- Playwright test with **ZERO cookies** + token in localStorage: `/auth/me`, `/dashboard/stats`, `/agency/me` all return 200 ✅
- Dashboard renders with "Welcome back, Nitin!", 999,999,999 credits, Admin plan ✅
- All network requests carry `Authorization: Bearer <token>` ✅
- Regression: 10/10 agency credit-gate + 28/28 agency refactor tests still pass

### URGENT: OAuth incognito infinite loop — earlier samesite fix (Feb 2026)
After the soft-auth-whitelist fix, the loop persisted **only in Chrome incognito**. Troubleshoot agent identified the root cause: backend cookie was set with `samesite="none"`, which Chrome incognito's stricter third-party cookie policy blocks during OAuth callback redirects (treated as third-party even though deployment is same-origin). Cookie silently rejected → every subsequent `/auth/me` returned 401 → loop.

**One-line fix** in `/app/backend/auth_routes.py`:
- `samesite="none"` → `samesite="lax"` (line 108)
- Same fix mirrored on `delete_cookie` for symmetry

`Lax` is the correct choice because frontend and backend are served same-origin behind the same Cloudflare/K8s ingress. `Lax` allows the cookie to ride top-level OAuth navigations while still providing CSRF protection. `None` was overkill and triggered incognito's blocker.

Verified backend still authenticates correctly: `/auth/me` and `/dashboard/stats` both return 200 with the cookie.

### URGENT: OAuth redirect loop fix (Feb 2026)
The previous dashboard-loop fix was too aggressive — it treated routine `/auth/me` 401 probes (normal for unauthed users on app load) the same as genuine auth failures, so the circuit breaker would clear user state mid-OAuth, bouncing users back to login after successful Google sign-in.

Four surgical defenses added on top:
1. **Soft auth probe whitelist** in axios interceptor (`/auth/me`, `/auth/session`, `/auth/logout`) — their 401s are expected during probing and OAuth exchange. They surface to the caller's `.catch` but do NOT fire `auth:unauthorized`, NOT bump the circuit breaker, NOT abort in-flight requests.
2. **OAuth-in-progress skip** — if `window.location.hash` contains `session_id=`, the interceptor skips redirect logic entirely. AuthGuard also no-ops under this condition, so the OAuth callback can complete without being interrupted.
3. **Module-level `processedSessionIds` Set** in `AuthCallback` — survives React StrictMode double-mount (useRef gets fresh instances per mount; module state doesn't). Prevents the 2nd exchange attempt from 401-ing if Emergent invalidates the session_id after first use.
4. **Post-exchange `refreshUser()` call** — after `/auth/session` returns 200, AuthCallback calls `refreshUser()` (which hits `/auth/me` with the fresh cookie) to confirm context is in sync before navigating to `/dashboard`.

Verified end-to-end via Playwright:
- Unauthed `/dashboard` → 0 stats calls, 4 /me probes (StrictMode × 2 pages), clean redirect to `/login`
- `/login` direct → 2 /me probes, no loop
- OAuth callback (`/dashboard#session_id=...`) → 3 session exchange attempts, URL preserved during processing, "Signing you in..." spinner shows, NO premature redirect
- Authenticated admin → 1 stats call, dashboard renders with "Welcome back, Nitin!", Admin plan, 999999999 credits

### CRITICAL BUG FIX: Dashboard infinite 401 loop (Feb 2026)
Symptom: `/dashboard` fired 131+ requests to `/api/dashboard/stats`, all 401, never rendered. Root cause: no circuit breaker in axios interceptor + component-level effect retrying on auth failure.

Four defensive layers added:
1. **Axios response interceptor hardened** (`App.js`):
   - Single-fire `unauthorizedFired` flag — after the first 401, subsequent 401s are swallowed (no event re-dispatch)
   - Per-URL consecutive-401 counter — on ≥2 same-endpoint 401s, `window.location.replace('/login?from=...')` nuclear redirect (kills all React state + pending requests)
   - Request interceptor auto-aborts new requests after `unauthorizedFired` so the network tab stays clean
   - Any 2xx on an endpoint resets its 401 counter
   - `resetAuthCircuitBreaker()` exported and called in `AuthCallback` after a successful login
2. **AuthProvider clears state on 401** — listens for `auth:unauthorized` event and immediately sets `user=null`, `loading=false`, clears localStorage/sessionStorage
3. **AuthGuard uses hard redirect** — switched from react-router `navigate()` to `window.location.replace()`, plus a `redirectingRef` to guard against double-dispatch. This completely dismounts the failing component tree.
4. **Dashboard useEffect audited**:
   - Gates on `user?.user_id` (not `[]`) so it never fires without a confirmed user
   - Uses `AbortController` + `cancelled` flag for proper cleanup on unmount
   - Silently swallows 401s (interceptor handles them) and abort errors so `loading=false` always runs — no more "spinner forever"

**Verified**: unauthenticated navigation to `/dashboard` → **0 `/stats` calls** (down from 131+), **6 `/auth/me` calls** total (bounded by React StrictMode × 2 pages), clean redirect to `/login`. Authenticated admin: **1 `/stats` call**, dashboard renders normally.

### Agency Mode credit-paywall (Feb 2026)
- **Backend**: Added `require_paid_user()` helper in `agency/_shared.py` and applied it to **62 write endpoints** (POST/PUT/DELETE) across all 12 submodules. 0-credit non-admin users get HTTP 402 on every mutation; the global axios 402 interceptor pops the existing `<CreditPaywall />`. Admins (in `ADMIN_EMAILS`) bypass entirely.
- **GET endpoints stay open** — 0-credit users can navigate every stage of the agency UI as a demo, but every action (create agency, create project, upload, AI parse, brief, character guide, storyboard, script, production, delivery) is blocked with 402.
- **Frontend**: `/auth/me` now returns `is_admin: bool` (computed from `ADMIN_EMAILS`). `AgencyLayout` derives `isDemoMode = user && !user.is_admin && credits_remaining <= 0` and:
  - Replaces the "Create your agency" wizard with a **DEMO MODE** explainer card + "Top up to unlock" CTA when a fresh 0-credit user hits `/agency`.
  - Renders a sticky red **DEMO** banner above the workspace for 0-credit invited members so they know every click will paywall.
- **Verified** via `/app/tests/smoke_agency_credit_gate.py` — 10/10 passing: 0-credit user blocked on writes (402), still allowed on reads (200); admin bypass confirmed; topping up to 5000cr immediately re-enables writes.
- Fixed a pre-existing `App.js` syntax error (orphaned duplicate `App` block at line 325) that was blocking the frontend build.

### Agency routes refactor (Feb 2026)
- Split monolithic `agency_routes.py` (3,061 lines, 125KB) into a clean package at `/app/backend/agency/` with 12 focused submodules:
  - `_shared.py` — router, init, `get_current_user`, `_charge_or_block`, `_refund`, AGENCY_COSTS, PIPELINE_STAGES, shared pydantic models
  - `agency_core.py` — agency CRUD, members, clients/vendors, upload, dashboard
  - `projects.py` — project CRUD, stage approve/unlock/reset, comments, timeline, activity, chat (largest at 539 lines)
  - `briefs.py`, `characters.py`, `storyboards.py`, `scripts.py`, `production.py`, `delivery.py` — one per pipeline stage
  - `templates.py`, `assignments.py`, `pm.py`, `analytics.py` — cross-cutting features
- All 91 routes verified 1:1 (route count parity) via `/app/tests/smoke_agency_refactor.py` — 24/24 GETs return HTTP 200 with admin auth
- `agency_routes.py` is now an 8-line back-compat shim (`from agency import router, init`); original preserved at `agency_routes.py.backup_pre_split`
- Pattern: each submodule does `from . import _shared as _s` and accesses live state via `_s.db`, `_s.UPLOADS_DIR`, `_s.EMERGENT_LLM_KEY` — avoids the stale-binding pitfall that `from . import db` would have created

### Brand Awareness n8n webhook wiring (Feb 2026)
- `N8N_WEBHOOK_UGC_WITHOUT_PRODUCT=https://n8n-production-cb0b9.up.railway.app/webhook/shaadi-ugc-pipeline` added to `/app/backend/.env`.
- Verified end-to-end via `tests/smoke_brand_awareness_webhook.py` — direct POST returns HTTP 200, `simulate_video_generation` transitions DB state to `processing`, payload includes `template_id`, `callback_url`, and full `input_data` passthrough.
- No `server.py` changes required — handler already routes both `ugc_with_product` and `ugc_without_product` through the same `n8n_webhooks` dict; Cloudinary upload step gracefully skips missing `product_image_url`.

## What's Been Implemented (prior session — Apr 2026)

### Migrated off Emergent infra
- Removed `emergentintegrations` entirely. Built `llm_shim.py` — drop-in `LlmChat`/`UserMessage`/`ImageContent` interface backed by `google-genai`, with exponential-backoff retry on 503/429/UNAVAILABLE.
- Removed Resend (email) — `send_slack_notification()` replaces all email touchpoints.
- All keys in `.env`: `GEMINI_API_KEY`, `FAL_KEY`, `RAZORPAY_KEY_ID/SECRET`, `SLACK_WEBHOOK_URL`.

### Storyboard pipeline — full overhaul
- **Step 1 — Configure** (free): script + character ref + scene ref + (optional) moodboard generation from a base product image. **Brand Kits picker** at top — apply any saved kit in one click.
- **Step 2 — Parse + Approve** (free): `POST /api/generators/storyboard/parse` returns a **Character Bible** JSON + per-panel prompts (3–10 panels, user-selected or Gemini auto-detected). User reviews/edits.
- **Step 3 — Generate** (100cr/panel, ×2 with two-pass): `POST /api/generators/storyboard/generate-from-prompts` injects bible prefix into every panel, uses **shared seed**, multi-reference Kontext when both character+scene images are present.
- **Step 4 — Reroll** (100cr): `POST /api/generators/storyboard/reroll-panel` re-renders a single panel.
- **Step 5 — Save as Brand Kit** (free): `POST /api/generators/brand-kits` persists Character Bible + character image + scene image + seed + style + aspect ratio under a name for one-click reuse.
- **Moodboard** (async/poll, no proxy timeout): `POST /api/generators/storyboard/moodboard` deducts credits and returns a `job_id` instantly; `GET /api/generators/storyboard/moodboard/{job_id}` returns `processing | done | failed`. Auto-refunds on failure. Frontend polls every 4s up to 4 min.
- **Two-pass refinement**: optional flag re-renders every panel anchored to panel #1 (style/grade lock).

Brand Kit endpoints (full CRUD, scoped to user):
- `POST /api/generators/brand-kits` create
- `GET  /api/generators/brand-kits` list
- `GET  /api/generators/brand-kits/{kit_id}` fetch
- `PUT  /api/generators/brand-kits/{kit_id}` update
- `DELETE /api/generators/brand-kits/{kit_id}` delete

Consistency layers shipped:
- P0 ✅ Character Bible JSON locked into every panel prompt
- P1 ✅ Shared seed across all panels
- P2 ✅ Two-pass style transfer pass (optional, 2× cost)
- P3 ✅ scene_image_url (multi-ref Kontext for environment lock)
- P4 ✅ Per-panel reroll endpoint

### Character generator — revamp
- Same prompt × **4 unique seeds** (no more 4 different prompts).
- New **Framing** dropdown — Headshot / Studio / Cinematic / Lifestyle (clear simple names).
- Returns each variation with its seed for downstream re-use.

### Slack daily digest
- `POST /api/admin/slack-summary` — manual trigger
- `GET /api/admin/slack-summary/preview` — preview without posting
- Background scheduler at startup posts automatically at **09:00 IST daily** (toggle via `DAILY_DIGEST_ENABLED`).
- Metrics: scripts, characters, storyboards, moodboards, video renders (done/failed/total), new users, paid orders, revenue (₹).

### Template renames
- "UGC With Product" → **"Skincare Product Promo"**
- "UGC Without Product" → **"Brand Awareness"**
- Backend `/api/templates`, sample videos data, and landing page tile labels all updated. Internal `template_id` keys unchanged for back-compat.

### Landing page UI
- "Explore Agency Mode" CTA repositioned to the lower portion of the black "Built for Scale" band (`min-h-[860px] flex flex-col items-center justify-end pb-32`).

## Verified end-to-end (smoke tests in `/app/tests/`)
- ✅ Razorpay live keys (live order created, signature verified) — `tests/test_razorpay_keys.py`
- ✅ Script generator (Gemini 2.5 Flash, retry hardened) — 50cr
- ✅ Character generator (4 variations, framing=Lifestyle) — 200cr, all seeds unique
- ✅ Storyboard parse → 6 panels with full Character Bible
- ✅ Storyboard generate-from-prompts → all 6 panels OK with shared seed
- ✅ Reroll panel #2 → fresh seed, 100cr
- ✅ Moodboard via fal `openai/gpt-image-2/edit` → 100cr, label-preservation prompt
- ✅ Slack digest — preview returns metrics JSON; live post returns `{posted: true}`

## Backlog
- P1: Human Writer Razorpay flow (₹1999) — keys are now live, ready to wire
- P2: Phase 2 video templates, video expiry & share links
- P2: Reroll-many-panels-at-once UI (currently per-panel)
- P3: Add referral credits program (e.g., invite → both get 100cr)
- P3: Re-enable PostHog analytics (currently disabled in `index.html` after blank-screen JS error)

## Operational notes
- Daily digest posts at 09:00 IST. To disable: `DAILY_DIGEST_ENABLED=0` in `.env`.
- Moodboard with `gpt-image-2` can take 60-120s — long enough that the Kubernetes preview proxy may 502 on first call. Direct backend calls (`localhost:8001`) work fine. Frontend should show a long-running loader (already implemented).
- Razorpay live secret length validation: 24 chars. The earlier 41-char value had a duplicated substring.
