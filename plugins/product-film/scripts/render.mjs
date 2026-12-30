#!/usr/bin/env node
/* Render a product film to MP4, frame by frame — no screen recording, no human.
     node render.mjs film.html [--cut full|ph] [--format landscape|portrait] [--out film.mp4]
       [--fps 60] [--from s --to s] [--workers n] [--crf 16] [--scale 1]
       [--music none|glass|drift|track.mp3] [--music-volume .55] [--no-sfx] [--voice dir]
       [--chrome path] [--software]
   Every frame is the page at t = n/fps, so the result is exact: constant frame rate, stage-size
   picture, nothing dropped. An interrupted render picks up where it stopped. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { args, openBrowser, openFilm, run, idleWorkers } from './lib.mjs';

const o = args(process.argv.slice(2), { cut: 'full', format: 'landscape', fps: 60, crf: 16, scale: 1, music: 'none', sfx: true, software: false });
const file = o._[0];
if (!file || !fs.existsSync(file)) { console.error('usage: render.mjs film.html [options]'); process.exit(2); }
const fps = +o.fps, out = path.resolve(o.out || file.replace(/\.html$/, '') + `-${o.cut}${o.format === 'portrait' ? '-9x16' : ''}.mp4`);
const t0 = Date.now(), browser = await openBrowser(o);

const first = await openFilm(browser, file, o);
const from = Math.max(0, +(o.from || 0)), to = Math.min(first.dur, +(o.to || first.dur));
const a = Math.round(from * fps), total = Math.round(to * fps) - a;
const key = crypto.createHash('sha1').update(fs.readFileSync(file)).update([o.cut, o.format, fps, o.scale].join()).digest('hex').slice(0, 12);
const dir = path.join(os.homedir(), '.cache/product-film', 'render-' + key); /* on disk: /tmp is often RAM */
fs.mkdirSync(dir, { recursive: true });
const name = (n) => path.join(dir, 'f' + String(n).padStart(6, '0') + '.jpg');

/* blocks of consecutive frames, taken by whoever is free */
const BLOCK = first.v < 2 ? total : 30, blocks = [];
for (let i = 0; i < total; i += BLOCK) blocks.push([a + i, a + Math.min(total, i + BLOCK)]);
const workers = first.v < 2 ? 1 : Math.min(blocks.length, +(o.workers || idleWorkers()));
let done = 0, shots = 0, said = Date.now();
async function work(film) {
  const cdp = await film.page.context().newCDPSession(film.page);
  if (film.v < 2) for (let t = Math.max(0, from - 1.5); t < from; t += 1 / fps) await film.page.evaluate((x) => { window.__film.renderAt(x); }, t);
  for (let b; (b = blocks.shift());) {
    let sig = null, last = null;
    for (let n = b[0]; n < b[1]; n++) {
      if (film.v >= 2 && fs.existsSync(name(n))) { sig = null; done++; continue; }
      const s = await film.page.evaluate((x) => window.__film.renderAt(x), n / fps);
      if (s === sig && last) fs.linkSync(last, name(n));
      else {
        const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true });
        fs.writeFileSync(name(n) + '.tmp', Buffer.from(r.data, 'base64')); fs.renameSync(name(n) + '.tmp', name(n));
        shots++;
      }
      sig = s; last = name(n); done++;
      if (Date.now() - said > 15000) { said = Date.now(); console.log(`${done}/${total} frames · ${((Date.now() - t0) / 1000).toFixed(0)}s`); }
    }
  }
}
const films = [first];
while (films.length < workers) films.push(await openFilm(browser, file, o));
await Promise.all(films.map(work));

/* sound: effects from the tables, optional music and narration, mixed by the page itself */
let wav = null;
const film = first.page;
if (first.v >= 2) {
  let voice = [];
  if (o.voice) {
    const list = JSON.parse(fs.readFileSync(path.join(o.voice, 'voice.json'), 'utf8'))[o.cut] || [];
    voice = list.map((v) => ({ t: v.t, wav: fs.readFileSync(path.join(o.voice, v.file)).toString('base64') }));
  }
  const isFile = !['none', 'glass', 'drift'].includes(o.music);
  const opts = { sfx: o.sfx !== false, voice, music: isFile ? null : o.music, musicData: isFile ? fs.readFileSync(o.music).toString('base64') : null, musicVolume: o['music-volume'] ? +o['music-volume'] : undefined };
  if (opts.sfx || voice.length || o.music !== 'none') { wav = path.join(dir, 'sound.wav'); fs.writeFileSync(wav, Buffer.from(await film.evaluate((x) => window.__film.renderAudio(x), opts), 'base64')); }
  const lines = await film.evaluate(() => { const c = window.__film.cut, d = document.createElement('div'); return (c.voice || []).length ? c.voice.map((v, i) => [v.t, (c.voice[i + 1] || { t: c.dur }).t, v.text]) : c.caps.map((x) => { d.innerHTML = x[2]; return [x[0], x[1], [...d.childNodes].map((n) => n.textContent.trim()).filter(Boolean).join(' ')]; }); });
  const ts = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
  if (lines.length) fs.writeFileSync(out.replace(/\.mp4$/, '.srt'), lines.map((l, i) => `${i + 1}\n${ts(l[0])} --> ${ts(l[1])}\n${l[2]}\n`).join('\n'));
}
await browser.close();

const loud = wav && (o.music !== 'none' || o.voice) ? ['-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000'] : [];
await run('ffmpeg', ['-v', 'error', '-y', '-framerate', String(fps), '-start_number', String(a), '-i', path.join(dir, 'f%06d.jpg'),
  ...(wav ? ['-ss', String(from), '-t', String(total / fps), '-i', wav] : []),
  '-frames:v', String(total), '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(o.crf), '-profile:v', 'high',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
  ...(wav ? ['-c:a', 'aac', '-b:a', '192k', ...loud] : []), '-movflags', '+faststart', out]);
const pr = JSON.parse((await run('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=width,height,avg_frame_rate,nb_read_packets', '-of', 'json', out])).out).streams[0];
if (+pr.nb_read_packets !== total) throw new Error(`expected ${total} frames, the file has ${pr.nb_read_packets}`);
fs.rmSync(dir, { recursive: true, force: true });
console.log(JSON.stringify({ out, size: `${pr.width}x${pr.height}`, fps: pr.avg_frame_rate, frames: total, captured: shots, seconds: +(total / fps).toFixed(2), workers, tookSeconds: Math.round((Date.now() - t0) / 1000), mb: +(fs.statSync(out).size / 1048576).toFixed(1) }));
