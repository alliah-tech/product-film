#!/usr/bin/env node
/* Narration from the film's `voice` track, synthesized on this machine with Piper (offline, free).
     node voice.mjs film.html --model pt_BR-faber-medium.onnx [--cut full] [--out voice] [--piper piper]
   Writes one WAV per line plus voice.json; then: render.mjs film.html --voice voice
   A line recorded by a person works the same way: replace its WAV and keep the name. */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { args, openBrowser, openFilm, run } from './lib.mjs';

const o = args(process.argv.slice(2), { cut: 'full', format: 'landscape', piper: 'piper', software: false });
if (!o._[0] || !o.model) { console.error('usage: voice.mjs film.html --model <voice.onnx>   (voices: https://huggingface.co/rhasspy/piper-voices · install: pip install piper-tts)'); process.exit(2); }
const dir = path.resolve(o.out || path.join(path.dirname(o._[0]), 'voice')); fs.mkdirSync(dir, { recursive: true });
const browser = await openBrowser(o), { page, dur } = await openFilm(browser, o._[0], o);
const lines = await page.evaluate(() => window.__film.cut.voice || []);
await browser.close();
if (!lines.length) { console.error(`the "${o.cut}" cut has no voice lines`); process.exit(1); }
const made = [];
for (const [i, l] of lines.entries()) {
  const file = `${o.cut}-${String(i + 1).padStart(2, '0')}.wav`;
  await new Promise((ok, no) => { const p = spawn(o.piper, ['--model', o.model, '--output_file', path.join(dir, file)], { stdio: ['pipe', 'ignore', 'inherit'] }); p.on('error', no); p.on('close', (c) => (c ? no(new Error('piper failed')) : ok())); p.stdin.end(l.text); });
  const len = +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, file)])).out;
  const room = (lines[i + 1] ? lines[i + 1].t : dur) - l.t;
  console.log(`${l.t.toFixed(1)}s  ${len.toFixed(1)}s of ${room.toFixed(1)}s  ${len > room ? 'TOO LONG  ' : ''}${l.text}`);
  made.push({ t: l.t, file, len, text: l.text });
}
const idx = path.join(dir, 'voice.json'), all = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, 'utf8')) : {};
all[o.cut] = made; fs.writeFileSync(idx, JSON.stringify(all, null, 1));
