# The built-in player and studio

The film is also a page people can open: start screen, playback controls, format and speed
pickers, and a studio that records the tab. **`scripts/render.mjs` replaced recording as the way
to get the MP4** — the studio stays for whoever only has the HTML and a browser. Read this file
only when changing the player, or when the user wants to record by hand.

Recording by hand: open the HTML in Chrome → `● Record` on the cut's card → confirm "this tab" →
the file downloads at the end (MP4 on Chrome/Edge/Safari, WebM on Firefox). It is a screen capture:
it can drop frames and come out a few pixels off 1920×1080. Sound effects do not enter a hand-made
take; theme music does. Embedded previews (iframe) deny fullscreen and recording, and offer
`⬇ Download the HTML` instead.

## Behavior (non-negotiable)

| Item | Behavior |
|---|---|
| Start screen | Big per-cut cards, each with its own `▶ Watch` and `● Record`; prominent `♪ Theme music` button. In embeds, `● Record` gives way to `⬇ Download the HTML` (self-copy via blob). Sized for 1920×1080 scaled DOWN |
| Play/restart | 4·3·2·1 countdown (Space skips, Esc cancels) |
| During play | Controls disappear IMMEDIATELY + `cursor: none`; only the bottom edge reveals them |
| Stage click | Playing → pause + menu (Resume / Restart / Record / Music / Start screen); paused → resume. Clicks on the furniture (controls, panels, toasts) are not clicks on the film |
| Keyboard | Space/K, R restart, ←/→ ±2s, F fullscreen, Esc pause/close menu, `[` / `]` speed |
| Mid-take | Nothing cuts the take: stage clicks and Space/K/R/Esc/arrows are ignored (only F works); it ends at the end card or on ● (partial). Chrome's share picker leaves fullscreen — the take tries to return and the countdown shows "Press F" otherwise |
| Speed | `⏱ Speed` on the start screen, in the pause menu and in the controls: 0.5× · 0.67× · 0.75× · 1× · 1.25× · 1.5× (click = next, Shift+click = previous); `?speed=0.75`; remembered per film. Only the clock that advances `t` changes — seek/loop/captions stay f(t), a take records at the chosen speed, music keeps its tempo. Author the tables at 1×: pacing for slower readers is the viewer's choice, never a stretched timeline |
| Format | `▭ Format` on the start screen, in the pause menu and in the controls: **Landscape 16:9** (1920×1080) or **Vertical 9:16 (phone)** (1080×1920); `?format=portrait`; remembered per film. The stage changes size and `#app` gets `fmt-portrait`: the film restyles its scenes under that class. Size it for a phone held in the hand: the replica as tall as the frame allows (height is the limit — ~1.7× in 1080×1920), captions tight at the top, NO corner brandmark (the opening and closing cards already sign the film; the brand strip only steals height from the phone), and the opening/closing cards re-typeset — headline ~72–76px, wordmark ~110px, subline ~36–42px on the 1080-wide stage (landscape sizes look tiny on a phone). Selector-anchored cursor waypoints follow the layout by themselves; coordinate ones go through `FILM_FORMATS.portrait.mapXY(x, y)` when the film defines it (declare `var FILM_FORMATS = {...}` in the tables). The start screen, pause menu and countdown grow 1.6× in the vertical format. A take records at the stage size, upright: on a landscape screen a vertical take plays rotated 90° while it records (the stage spans the screen's long side) and the recorder draws the frames back upright onto a 1080×1920 canvas — letterboxed, the take came out ~540×960, soft on the phone it was made for. Stage-relative math goes through `stageBox()`, which knows the rotation: never compare `getBoundingClientRect()` against the stage by hand. Ship the vertical layout whenever the audience watches on a phone |
| Stage | 1920×1080 fixed (1080×1920 in the vertical format), black letterbox, scales to fit. The fixed furniture outside the stage (music/GIF panels, controls, toast, fs-hint) does NOT scale with it: a `width=device-width` viewport meta (without it a phone lays the page out at ~980px and every panel lands half-size) plus a `≤820px` media query that grows them — a 460px card of 13px type next to a film whose own type is twice that is the bug |
| Loop | `t -= dur`; splice by texture/continuous frame, no hard cut |
| In-page REC | ● arms capture ("this tab" + stage crop) → countdown → records t=0→end → downloads MP4/WebM. Chrome's MediaRecorder MP4 is FRAGMENTED (moof/mdat pieces, empty index in moov) and lists the audio track first (0×0): Windows shows a bogus length/bitrate and WhatsApp can't find the frame size, boxing a 9:16 take as landscape. `plainMp4()` rewrites the same samples (no re-encode, ~0.1 s for 80 MB) as ftyp + moov (full sample tables, video track first) + one mdat before the download — same result as `ffmpeg -c copy -movflags +faststart` |
| Music | Mixed into the take via WebAudio on either cut; fade-in 0.5s, fade-out 1.5s; ▶ audition in the panel (never routed into the take); panel notes that Product Hunt autoplays muted |

## Mistakes already made here

| Mistake | Fix |
|---|---|
| Trusting F/fullscreen in a preview | A cross-origin iframe denies the API — detect the rejection + hint with the ways out |
| Studio overlay/panel visible during the take | Tab capture records EVERYTHING in it: startRecorder hides toast/panels; never draw a REC indicator on the stage |
| `buildX()` called before the `var` tables | Hoisting: declarations hoist, assignments don't — boot at the end of the script |
