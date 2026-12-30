#!/usr/bin/env node
/* Review a film before handing it over.
     node review.mjs film.html [film.mp4] [--cut full] [--format landscape] [--out dir]
   Finds what is easy to miss while authoring: text too small to read, dead time, captions too
   fast, dips to black, a file that is not what it should be. Writes review.json and, with the
   MP4, contact sheets (sheet-1.png, ...) — LOOK at them: the numbers do not judge taste. */
import fs from 'node:fs';
import path from 'node:path';
import { args, openBrowser, openFilm, run } from './lib.mjs';

const o = args(process.argv.slice(2), { cut: 'full', format: 'landscape', scale: 1, software: false });
const [file, mp4] = o._;
if (!file) { console.error('usage: review.mjs film.html [film.mp4]'); process.exit(2); }
const dir = path.resolve(o.out || path.join(path.dirname(mp4 || file), 'review')); fs.mkdirSync(dir, { recursive: true });
const issues = [], add = (kind, t, msg) => issues.push({ kind, t: +(+t).toFixed(2), msg });

const browser = await openBrowser(o), { page, dur, v } = await openFilm(browser, file, o);
if (v < 2) { console.error('review needs a v2 film'); process.exit(2); }
const r = await page.evaluate((dur) => {
  const F = window.__film, C = F.cut, S = F.stage, out = { samples: [], still: [], caps: [], cursor: [] };
  /* the smallest real text inside a box, in stage pixels (what the viewer gets) */
  function texts(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    for (let n; (n = w.nextNode());) {
      if (n.textContent.trim().length < 2) continue;
      const e = n.parentElement, cs = getComputedStyle(e), rg = document.createRange(); rg.selectNodeContents(n);
      const b = rg.getBoundingClientRect(), k = e.offsetHeight ? e.getBoundingClientRect().height / e.offsetHeight : 1;
      if (!b.width || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) continue;
      list.push({ px: parseFloat(cs.fontSize) * k, s: n.textContent.trim().slice(0, 40) });
    }
    return list.sort((a, b) => a.px - b.px);
  }
  const keys = C.camera || [];
  keys.forEach((k, i) => {
    const end = keys[i + 1] ? keys[i + 1].t - (keys[i + 1].move == null ? 1.1 : keys[i + 1].move) : dur;
    if (end - k.t < 0.4) return;
    F.renderAt((k.t + end) / 2);
    const el = k.sel && document.querySelector(k.sel), l = el ? texts(el) : [];
    out.samples.push({ t: k.t, hold: end - k.t, z: k.z || 1, sel: k.sel || null, min: l[0] || null, main: l.length ? l[Math.floor(l.length / 2)] : null });
  });
  let from = 0, last = null;
  for (let t = 0; t <= dur; t += 0.1) { const s = F.renderAt(t); if (s !== last) { if (t - from > 2.2) out.still.push([from, t]); from = t; last = s; } }
  if (dur - from > 3.2) out.still.push([from, dur]);
  const d = document.createElement('div');
  C.caps.forEach((c, i) => {
    d.innerHTML = c[2];
    const next = C.caps[i + 1];
    F.renderAt((c[0] + c[1]) / 2);
    const b = F.box(document.getElementById('cap-plate'));
    out.caps.push({ t: c[0], len: c[1] - c[0], text: d.textContent.trim(), over: !!next && next[0] < c[1], off: b.x < 0 || b.y < 0 || b.x + b.w > S.w || b.y + b.h > S.h });
  });
  ((C.cursor && C.cursor.way) || []).filter((w) => w.click != null).forEach((w) => {
    F.renderAt(w.click);
    const c = document.getElementById('cursor').getBoundingClientRect();
    if (c.left < 0 || c.top < 0 || c.left > innerWidth || c.top > innerHeight) { out.cursor.push([w.click, 'the click happens out of frame']); return; }
    if (!w.sel) return;
    const e = document.querySelector(w.sel), q = e && e.getBoundingClientRect();
    if (!q || !q.width || c.left < q.left || c.left > q.right || c.top < q.top || c.top > q.bottom) out.cursor.push([w.click, 'the click misses ' + w.sel]);
  });
  return out;
}, dur);
await browser.close();

const wide = o.format === 'portrait' ? 1.4 : 1;
for (const s of r.samples) {
  if (s.main && s.main.px < 22 * wide) add('small-text', s.t, `camera rests ${s.hold.toFixed(1)}s on ${s.sel} and its typical text is ${s.main.px.toFixed(0)}px ("${s.main.s}"): zoom in (22px+ reads on a phone)`);
  if (!s.sel && s.z < 1.3 && s.hold > 3 && s.t + s.hold < dur - 0.1 /* not the end card */) add('wide-shot', s.t, `${s.hold.toFixed(1)}s on the whole screen: use it to orient (≤3s), then go to what matters`);
}
for (const [a, b] of r.still) add('dead-time', a, `nothing moves for ${(b - a).toFixed(1)}s`);
for (const c of r.caps) {
  if (c.text.length / c.len > 17) add('caption-fast', c.t, `"${c.text}" is up for ${c.len.toFixed(1)}s: too fast to read`);
  if (c.over) add('caption-overlap', c.t, `"${c.text}" overlaps the next caption`);
  if (c.off) add('caption-off', c.t, `"${c.text}" leaves the frame`);
}
for (const [t, m] of r.cursor) add('cursor', t, m);

const sheets = [];
if (mp4) {
  const p = JSON.parse((await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate,avg_frame_rate,duration', '-of', 'json', mp4])).out).streams, vs = p.find((x) => x.codec_type === 'video');
  const want = o.format === 'portrait' ? [1080, 1920] : [1920, 1080];
  if (vs.width * want[1] !== vs.height * want[0]) add('file', 0, `picture is ${vs.width}x${vs.height}`);
  if (vs.r_frame_rate !== vs.avg_frame_rate) add('file', 0, `variable frame rate (${vs.avg_frame_rate})`);
  if (!p.some((x) => x.codec_type === 'audio')) add('file', 0, 'no sound track (fine for a muted loop)');
  const stats = (await run('ffmpeg', ['-v', 'error', '-i', mp4, '-vf', 'fps=20,scale=64:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-'])).out;
  const y = [...stats.matchAll(/YAVG=([\d.]+)/g)].map((m) => +m[1] - 16);
  for (let i = 6; i < y.length - 6; i++) {
    const before = Math.max(...y.slice(i - 6, i)), after = Math.max(...y.slice(i + 1, i + 7));
    if (y[i] < 0.6 * Math.min(before, after) && Math.min(before, after) > 12 && y[i] === Math.min(...y.slice(i - 6, i + 7))) { add('dip', i / 20, 'the picture dips dark between two scenes: overlap them'); i += 6; }
  }
  const cols = o.format === 'portrait' ? 6 : 4, rows = o.format === 'portrait' ? 2 : 4, per = cols * rows;
  await run('ffmpeg', ['-v', 'error', '-y', '-i', mp4, '-vf', `fps=1,scale=${o.format === 'portrait' ? 320 : 480}:-2,tile=${cols}x${rows}:padding=6:margin=6:color=0x444444`, path.join(dir, 'sheet-%d.png')]);
  for (let i = 0; i < Math.ceil(dur / per); i++) if (fs.existsSync(path.join(dir, `sheet-${i + 1}.png`))) sheets.push(path.join(dir, `sheet-${i + 1}.png`));
}
fs.writeFileSync(path.join(dir, 'review.json'), JSON.stringify({ issues, samples: r.samples, captions: r.caps }, null, 1));
issues.sort((x, y) => x.t - y.t).forEach((i) => console.log(`${String(i.t).padStart(6)}s  ${i.kind.padEnd(15)} ${i.msg}`));
console.log(issues.length ? `${issues.length} to look at` : 'no automatic findings', sheets.length ? '\nlook at (1 frame per second): ' + sheets.join(' ') : '');
