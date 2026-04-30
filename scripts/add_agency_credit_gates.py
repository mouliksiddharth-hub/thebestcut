#!/usr/bin/env python3
"""
Re-place credit gates so they run OUTSIDE any try/except block.
Idempotent — removes any existing `_charge_or_block` lines first, then re-inserts
right BEFORE the `try:` that precedes the `chat = LlmChat(` call.
"""
from pathlib import Path
import re

FILE = Path("/app/backend/agency_routes.py")

ROUTE_TO_KEY = {
    "/projects/{project_id}/brief":                                 "brief_parse",
    "/projects/{project_id}/brief/brand-guidelines":                "brief_brand_guidelines_parse",
    "/projects/{project_id}/brief/brand-guidelines/summarize":      "brief_brand_guidelines_summary",
    "/projects/{project_id}/characters/{character_id}/ai-suggest":  "character_ai_suggest",
    "/projects/{project_id}/character/guide/write":                 "character_guide_write",
    "/projects/{project_id}/character/guide/upload":                "character_guide_upload_parse",
    "/projects/{project_id}/character/guide/enhance":               "character_guide_enhance",
    "/projects/{project_id}/script/upload":                         "script_upload_parse",
    "/projects/{project_id}/script/write":                          "script_write",
    "/projects/{project_id}/script/enhance":                        "script_enhance",
    "/projects/{project_id}/script/generate":                       "script_generate",
    "/projects/{project_id}/storyboard/generate":                   "storyboard_generate",
    "/projects/{project_id}/feedback-summary":                      "feedback_summary",
    "/projects/{project_id}/pm/chat":                               "pm_chat",
}

route_pat = re.compile(r'@router\.(post|get|put|delete)\("([^"]+)"')

# Step 1 — remove any previously-inserted charge lines
raw = FILE.read_text()
cleaned = re.sub(r"^[ \t]*await _charge_or_block\(user, ['\"][^'\"]+['\"]\)\n",
                 "", raw, flags=re.MULTILINE)

lines = cleaned.split("\n")

# Step 2 — for each endpoint, find the first `chat = LlmChat(` and walk back
# to find the nearest `try:` on a line of its own. Insert the charge BEFORE it.
out = []
current_key = None
inserted = 0

i = 0
while i < len(lines):
    line = lines[i]

    m = route_pat.search(line)
    if m:
        path = m.group(2)
        current_key = ROUTE_TO_KEY.get(path)

    if current_key and "chat = LlmChat(" in line:
        # Walk backwards in `out` (lines already emitted) to find the `try:`
        # or the `if EMERGENT_LLM_KEY:` that wraps this LlmChat. Insert the
        # charge on its own line ABOVE that wrapper.
        insert_at = None
        for j in range(len(out) - 1, max(-1, len(out) - 15), -1):
            stripped = out[j].strip()
            if stripped == "try:" or stripped.startswith("if EMERGENT_LLM_KEY"):
                insert_at = j
                break

        if insert_at is not None:
            indent = " " * (len(out[insert_at]) - len(out[insert_at].lstrip()))
            charge_line = f"{indent}await _charge_or_block(user, {current_key!r})"
            out.insert(insert_at, charge_line)
            inserted += 1
        current_key = None

    out.append(line)
    i += 1

FILE.write_text("\n".join(out))
print(f"Re-inserted {inserted} credit-gate calls (outside try/except).")
