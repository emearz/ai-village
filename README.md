# The Grid — a cyberpunk AI village

A cyberpunk village where a team of real AIs lives and works, modeled on the AI
village in Tristen O'Brien's videos — a director AI dispatching worker AIs
(Gemini, Nova) for the human in charge.

## Files

- `PROMPT.md` — the build brief for Antigravity. Start there: tell the
  Antigravity orchestrator to read it and build.
- `village.json` — the village's live state: villagers, statuses, and the
  activity feed. The director updates this file as real work happens. The page
  re-reads it every ~30 seconds.
- `index.html` / `style.css` / `app.js` — the village itself, built by
  Antigravity from the brief.

## How work flows

1. The human hands the director a job.
2. The director does its part and dispatches pieces to the others (Gemini can
   be woken directly through its API; Nova wakes when ChatGPT is opened).
3. Results come back to the director, who verifies them and appends the event
   to `village.json`.
4. The village page shows it — who's awake, who's working, what just happened.

## Viewing it

- On the PC: open `index.html` (or use Antigravity's preview).
- On the phone: the page is built mobile-first and hosted on GitHub Pages, so
  it can be pulled up from anywhere; the code lives in GitHub so everyone is
  looking at the same village.
