# The Grid — Edward's AI Village

A cyberpunk village where Edward's real AIs live and work, modeled on the AI
village in Tristen O'Brien's videos — a director (Glitch) dispatching workers
(Gemini, Nova) for the Chief Human (Edward).

## Files

- `PROMPT.md` — the build brief Glitch wrote for Antigravity. Start there:
  tell the Antigravity orchestrator to read it and build.
- `village.json` — the village's live state: villagers, statuses, and the
  activity feed. Glitch updates this file as real work happens (it mirrors the
  AI Team shared Google Doc's activity log). The page re-reads it every
  ~30 seconds.
- `index.html` / `style.css` / `app.js` — the village itself, built by
  Antigravity from the brief.

## How work flows

1. Edward gives Glitch a job.
2. Glitch does her part and dispatches pieces to the others (today she can wake
   Gemini directly through its API; Nova wakes when Edward opens ChatGPT).
3. Results come back to Glitch, who verifies them and appends the event to
   `village.json` and to the AI Team shared Doc.
4. The village page shows it — who's awake, who's working, what just happened.

## Viewing it

- On the PC: open `index.html` (or use Antigravity's preview).
- On the phone: the page is built mobile-first. The planned next step is
  hosting it (GitHub Pages) so Edward can pull it up from anywhere; the code
  lives in GitHub so Glitch, Antigravity, and Edward are all looking at the
  same village.
