# product-film (skill)

A Claude Code skill that turns the real screens of a product into a finished demo video (MP4), with
camera, cursor, captions and sound. The film is one HTML file; a script renders it frame by frame.

Core principle: **all visual state is a pure function of `t`** — an idempotent `renderAt(t)` makes
exact rendering, seek, loop and testing the same thing.

## Files

| File | What it is |
|---|---|
| `SKILL.md` | The process. It's what Claude reads when invoking `/product-film`. |
| `references/engine-skeleton.html` | The engine: scenes, tweens, camera keyframes, cursor, captions, spotlight, scroll, sound effects, plus the page's own player and studio. |
| `references/direction.md` | How to direct: rhythm, camera, captions, sound. |
| `references/player.md` | The player and the recording by hand. |
| `scripts/harvest.mjs` | Copies DOM + CSS of the running product into scenes. |
| `scripts/render.mjs` | Film → MP4 + `.srt`. Resumes if interrupted; uses the GPU and only idle CPUs. |
| `scripts/review.mjs` | Text size, dead time, captions, dips, file; contact sheets. |
| `scripts/voice.mjs` | Optional narration with Piper (offline). |

## Invocation

`/product-film` — describe the product/flow to demo. Recommended: the most capable model available
with effort `high`; small touch-ups do fine with `medium`.

## Built-in studio (recording by hand, optional)

Every generated film ships with a studio: each cut card has its own `▶ Watch` and
`● Record` — recording captures its own tab (`getDisplayMedia`), starts exactly at t=0
and stops at the end of the cut — the MP4 (Chrome/Edge/Safari; WebM on Firefox) downloads
ready, no editor: Chrome's fragmented recording is rewritten as a plain MP4 (video track
first, no re-encode), so Windows shows the right length and WhatsApp keeps a 9:16 take upright. Clicking the stage pauses with a menu (resume / restart / record /
music / start screen). Optional theme music mixed into the file on either cut (built-in
synthesized tracks with ▶ audition, local MP3 or CC search on Openverse with copyable
credit; the panel reminds that Product Hunt autoplays muted). From the take you can
derive a GIF (256 palette + dithering) right in the browser. A `⏱ Speed` picker (start
screen, pause menu, controls, `[`/`]`) plays the film from 0.5× to 1.5× — and records the
take at that speed — without touching the timeline. A `▭ Format` toggle switches the stage
between landscape 16:9 and vertical 9:16 (phone) — the film restyles its scenes under
`#app.fmt-portrait` and the take comes out upright and sharp for WhatsApp: 1080×1920 even
from a landscape monitor (the film plays sideways while it records). In the artifact preview
(iframe) recording is blocked by the browser — the start screen offers a ⬇ button that
downloads the HTML itself; open it locally and record.

Dev: `npm install && npx playwright install chromium && npm test` runs the suite
(Playwright headed with a fake getDisplayMedia — deterministic, no picker).
