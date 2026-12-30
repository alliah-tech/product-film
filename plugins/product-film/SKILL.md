---
name: product-film
description: Use when a product demo video is needed (Product Hunt, landing, YouTube, WhatsApp, articles) — requests like "vídeo do produto", "vídeo do launch", "product film", "demo em vídeo", "demo auto-reproduzível", "refaz o filme", or when a demo script/storyboard needs to become a finished video faithful to the product in production. Delivers the MP4 itself, with camera, sound and captions; nobody records the screen.
---

# Product Film

A single HTML file **is** the film: the product's real screens, driven by tables. Every picture is a
pure function of `t`, so a script renders it frame by frame into an exact MP4 (constant 60 fps,
1920×1080 or 1080×1920) and you review the result before the user sees it.

`<skill>` below is the folder of this file. The scripts need Node, ffmpeg and `playwright-core`
(they say how to install it if it is missing).

## Process

1. **Truth first.** Run the real flow in the product (Playwright, real input) before writing
   anything, and note exact values and texts. It usually knocks down something in the script: tell
   the user and record it as a debt. If a film already exists, check that the screens did not change
   since then — an old replica advertises a product that no longer exists.
2. **Script, on one line per beat**: what the viewer must understand, which screen shows it, where
   the camera is. One idea per film. Read `references/direction.md` before writing it.
3. **Take the screens from the product, do not redraw them.** `scripts/harvest.mjs` copies the DOM
   and the CSS of the running UI, state by state, into scenes. With no safe data at hand, run the
   real front end against stubbed API responses with fictional, coherent data (numbers that add up
   from one screen to the next). Hand-made replica only when the UI cannot run.
   Never show a customer's real data, a state the product cannot reach, or a feature still marked
   as coming soon.
4. **Build** on `references/engine-skeleton.html`: tokens, scenes, and the `defFull()` / `defPh()`
   tables (documented in the file). Do not touch the engine.
5. **Render**: `node <skill>/scripts/render.mjs film.html --cut full --music glass`.
   Try a stretch first (`--from 8 --to 11 --fps 30`). It uses the GPU and only idle CPUs, takes
   minutes, resumes if interrupted: run it in the background. Also writes an `.srt`.
6. **Review, then fix, then render again**: `node <skill>/scripts/review.mjs film.html film.mp4`.
   Solve what it lists and LOOK at the contact sheets as a stranger would: does each second say
   something? is the text readable at phone size? Deliver only after a pass with nothing left that
   you would not defend.
7. **Deliver** the MP4 (say length, size, and what was left out and why) and keep the HTML in the
   repo (`docs/marketing/demo-film/`) — it is the source for the next version. MP4s stay out of git.

## Cuts

| Cut | Length | Sound |
|---|---|---|
| Full (landing, YouTube) | 30–60 s | effects + quiet music; narration if the user wants it |
| Loop (Product Hunt, previews) | 15–20 s | none needed: these players start muted (`--no-sfx`) |
| Phone (WhatsApp, Reels) | same tables, `--format portrait` | the film restyles its scenes under `#app.fmt-portrait`; the replica as tall as the frame allows |

Narration: fill the `voice` track, then `scripts/voice.mjs` (Piper, offline) and `render --voice`.
It sounds synthetic; for a launch film, offer the user the lines to record with their own voice.

## Rules that are easy to break

| Rule | Why |
|---|---|
| No CSS `transition`/timers for what the film moves: use `tweens`, `camera`, `counts` | the renderer jumps to any `t`; easing on the wall clock is lost |
| Overlap neighbouring scenes by ≥ 0.3 s | without overlap the picture dips to dark |
| A cursor waypoint on an element that becomes `display:none` flies to (0,0) | anchor by coordinates in that stretch |
| Scroll stops at the end of the page | the engine clamps it; do not fake more content |
| Fonts as woff2 data URIs | previews block CDNs (harvest already embeds them) |
| Harvested CSS stays inside `@scope (.pf-shot)` | the product's resets would restyle the player |

`references/player.md` covers the page's own player and recording by hand.
