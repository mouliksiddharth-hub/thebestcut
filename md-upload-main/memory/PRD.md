# The Best Cut — PRD

## Original Problem Statement
AI-powered video ad template platform with Agency Mode, modular pipeline, and AI generation tools.

## Architecture
- **Frontend**: React.js + Tailwind CSS + Framer Motion + Shadcn/UI
- **Backend**: FastAPI + MongoDB (Motor async)
- **Auth**: Google OAuth (Emergent-managed)
- **AI**: Gemini 2.5 Flash (scripts via Emergent Integrations), fal.ai Flux (images)

## What's Been Implemented

### Landing Page — invideo.io white theme
- Mega-menu nav, VideoText hero, horizontal template carousel, ROI calculator
- Templates: UGC With/Without Product (video), Script/Character/Storyboard generators (unlocked), locked agency templates

### Generators (NEW — Feb 2026)
1. **Script Generator** (`/script-generator`) — 3 tabs (AI Script 50cr, AI Enhanced 100cr, Human Writer ₹1999). Gemini 2.5 Flash via emergentintegrations. Platform/tone/language/hook/viral tiles.
2. **Character Generator** (`/character-generator`) — 2 tabs (Realism 200cr fal-ai/flux/dev, Hyperreal 300cr fal-ai/flux-pro). 4 parallel variations.
3. **Storyboard Maker** (`/storyboard-maker`) — Gemini parses script → fal.ai generates panels. 3/5/8 panels (300/500/800cr).

### Agency Mode — Complete
- 6-stage pipeline, stage locking, approval gates, per-file feedback, unlock/revert

### Dashboard & Media Library — Complete
- Delete with React modals, credits display

## Credit System
- All generators require credits, no free usage
- Script: 50/100 credits | Character: 200/300 | Storyboard: 300/500/800
- Credits refunded on generation failure
- Admin emails bypass credit checks for video generation

## Key Files
- `/app/backend/generator_routes.py` — All 3 generator endpoints
- `/app/frontend/src/pages/ScriptGenerator.jsx`
- `/app/frontend/src/pages/CharacterGenerator.jsx`
- `/app/frontend/src/pages/StoryboardMaker.jsx`
- `/app/frontend/src/pages/LandingPage.jsx`
- `/app/backend/server.py` — Templates data, video generation

## Backlog
- P1: Human Writer Razorpay integration (₹1999)
- P2: Phase 2 video templates, video expiry & share links
- P3: Refactor agency_routes.py
