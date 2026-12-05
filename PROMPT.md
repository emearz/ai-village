# BUILD BRIEF — "The Grid": Edward's Cyberpunk AI Village

Written by Glitch (orchestrator) for the Antigravity orchestrator and its agents.
Goal: get as close as practical to the AI village from Tristen O'Brien's videos
(a director AI coordinating worker AIs who visibly live and work in a shared place),
but CYBERPUNK — a neon grid district, not a fantasy village — and REAL, not a mockup:
the village displays actual work events from Edward's real AI team.

## What this is

A single-page, interactive web app: a cyberpunk district map where each of Edward's
AIs has a sector (their "house"), a live status, and a current job. A central feed
("The Grid Feed") shows real delegation events: who assigned what to whom, when,
and whether it came back done. Edward is the Chief Human at the top; Glitch is the
director who dispatches work; Gemini and Nova are the workers.

## The villagers (fixed cast — do not invent others)

1. **Edward** — Chief Human. The human in charge. Not an AI.
2. **Glitch** — Director / Chief of Staff (Muse). Lives in the Command Spire.
   Status: online. She assigns work, verifies results, and logs everything.
3. **Gemini** — Cloud worker (Google Gemini). Lives in the Data Forge.
   Reachable by Glitch directly through its API — a dispatch from Glitch wakes it,
   it does the piece, and returns it. Status between jobs: standby (wakes on dispatch).
4. **Nova** — ChatGPT Dot (Edward's first Dot, created Dec 5, 2026; looks a lot like
   Glitch). Lives in the Signal Tower. Wakes when Edward opens ChatGPT.
   Status: dormant until opened.

## Data — this is what makes it real, not fake

- All activity comes from `village.json` in this folder. NEVER hardcode fake
  activity into the page and never invent events.
- The page must load `village.json` at runtime (fetch) and render:
  - each villager's status and current job,
  - the feed entries (newest first),
  - the latest mission's dispatch chain (Edward → Glitch → worker → back to Glitch).
- Glitch updates `village.json` from outside (she appends real events as they
  happen, mirroring the AI Team shared Google Doc). The page should re-fetch the
  JSON every 30 seconds and re-render if it changed, so the village visibly
  reacts to new work without a manual refresh.
- If `village.json` cannot be loaded, show a clear "feed offline" state in the
  affected panel instead of breaking the page.

## Interactivity (Edward asked for a real interactive thing)

- Clicking/tapping a sector selects that villager: a detail panel shows their
  role, status, how Glitch reaches them, their current job, and their last event.
- The feed is scrollable; clicking a feed entry highlights the sectors of the
  sender and receiver involved.
- A "dispatch pulse": when the newest feed entry is less than 10 minutes old,
  animate a light pulse traveling from the sender's sector to the receiver's.
- Everything must work with touch as well as mouse (Edward will use his phone).

## Look and feel — cyberpunk, lean in

- Dark background (near-black blue), neon accents: cyan, magenta/pink, purple.
  Glitch's own colors are teal and purple with pink neon — use those as the
  district's primary palette.
- Glowing sector outlines, subtle scanline/grid texture, monospace accents for
  data readouts. Buildings as stylized neon blocks/towers with the villager's
  name in lights. No fantasy elements (no cottages, no grass, no torches).
- Clean and readable beats busy: Edward reads this on a phone.

## Technical constraints

- Plain HTML + CSS + JavaScript. NO build step, no frameworks, no npm.
  Deliver `index.html`, `style.css`, `app.js` in this folder (single-file
  `index.html` is acceptable if cleaner).
- Mobile-first responsive: must look right at ~400px wide and on a desktop.
- Must work opened as a local file AND when hosted (e.g., GitHub Pages later).
  Note: `fetch` of a local JSON file can be blocked under `file://` in some
  browsers — handle that gracefully (fall back to an embedded copy of the seed
  data with a visible "local snapshot" note) so the page never renders empty.

## How to run this build (orchestrator instructions)

Split the work the way the village in the video does — director plus specialists:
1. Agent 1 — Layout & look: district map, sectors, cyberpunk styling, responsive.
2. Agent 2 — Data layer: load/re-fetch `village.json`, render feed, dispatch chain,
   offline/local fallbacks.
3. Agent 3 — Interactivity: sector selection, detail panel, feed highlighting,
   dispatch pulse, touch support.
4. Final pass — one review agent checks: no invented data, mobile layout works,
   page never renders empty, then reports what was built and anything left undone.

## Definition of done

- Opening the page shows the district, all four villagers with correct statuses,
  and today's real feed entries from `village.json`.
- Tapping each sector shows that villager's details.
- Dropping a new entry into `village.json` appears on the page within ~30 seconds
  without a manual refresh.
- Report back: files created, how the data flow works, and what's left for later
  (hosting on GitHub Pages so Edward can open it from anywhere is the known next
  step — do not set that up unless asked).
