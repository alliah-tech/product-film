/* Shared by render / review / voice: argument parsing, browser launch, film page. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

export function args(argv, defaults) {
  const o = { ...defaults, _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const [k, v] = a.slice(2).split('=');
    if (k.startsWith('no-')) o[k.slice(3)] = false;
    else if (v !== undefined) o[k] = v;
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') && typeof defaults[k] !== 'boolean') o[k] = argv[++i];
    else o[k] = true;
  }
  return o;
}

export async function chromium() {
  const from = [process.cwd() + '/', import.meta.url, ...(process.env.PF_PLAYWRIGHT ? [path.join(process.env.PF_PLAYWRIGHT, 'x.js')] : [])];
  for (const base of from.reverse()) for (const name of ['playwright-core', 'playwright', '@playwright/test']) {
    try { const m = createRequire(base)(name); if (m.chromium) return m.chromium; } catch {}
  }
  throw new Error('playwright-core not found. Install it anywhere and point to it:\n  npm i --prefix ~/.cache/product-film playwright-core && export PF_PLAYWRIGHT=~/.cache/product-film');
}

/* Any installed Chromium will do: the one Playwright wants, any other it has downloaded, or Chrome. */
function browserPath(pw, asked) {
  if (asked) return asked;
  try { const p = pw.executablePath(); if (p && fs.existsSync(p)) return p; } catch {}
  const cache = { darwin: 'Library/Caches/ms-playwright', win32: 'AppData/Local/ms-playwright' }[process.platform] || '.cache/ms-playwright';
  const dir = path.join(os.homedir(), cache);
  const rel = ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-win64/chrome.exe', 'chrome-win/chrome.exe',
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'];
  if (fs.existsSync(dir)) for (const d of fs.readdirSync(dir).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse()) for (const r of rel) {
    const p = path.join(dir, d, r); if (fs.existsSync(p)) return p;
  }
  return undefined;
}

export async function openBrowser(o = {}) {
  const pw = await chromium(), exe = browserPath(pw, o.chrome);
  /* full Chromium (not the headless shell) with the GPU on: ~4x faster per frame than software */
  const gpu = o.software ? [] : ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', ...(process.platform === 'linux' ? ['--use-angle=gl'] : [])];
  return pw.launch({ executablePath: exe, channel: exe ? undefined : 'chrome', args: [...gpu, '--force-color-profile=srgb', '--font-render-hinting=none', '--allow-file-access-from-files'] });
}

export async function openFilm(browser, file, { cut = 'full', format = 'landscape', scale = 1 } = {}) {
  const size = format === 'portrait' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: +scale });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(file)).href + `?cut=${cut}&format=${format}&speed=1&t=0&paused=1`);
  await page.evaluate(() => document.fonts.ready.then(() => 1));
  if (errors.length) throw new Error('the film throws on load: ' + errors[0]);
  const v = await page.evaluate(() => window.__film.v || 1);
  if (v < 2) await page.evaluate(() => {
    /* v1 films ease with CSS transitions: play them by hand, in order, on the film clock */
    const seen = new Map(), c = document.querySelector('#controls'); if (c) c.style.visibility = 'hidden';
    window.__film.renderAt = (t) => {
      window.__film.seek(t); void document.documentElement.offsetWidth;
      for (const a of document.getAnimations()) {
        if (!seen.has(a)) { seen.set(a, t); a.pause(); }
        const ms = (t - seen.get(a)) * 1000;
        if (ms >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = Math.max(0, ms);
      }
      return 't' + t;
    };
  });
  const dur = await page.evaluate(() => window.__film.cut ? window.__film.cut.dur : parseFloat(document.getElementById('c-time').textContent.split('/')[1]));
  return { page, v, dur, size };
}

export function run(cmd, argv, { quiet } = {}) {
  return new Promise((ok, no) => {
    const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('error', no);
    p.on('close', (c) => (c && !quiet ? no(new Error(cmd + ' failed: ' + err.slice(-800))) : ok({ out, err, code: c })));
  });
}

/* CPUs nobody is using right now: the render must not choke a shared machine. */
export function idleWorkers(max = 4) {
  const free = os.cpus().length - (os.loadavg()[0] || 0);
  return Math.max(1, Math.min(max, Math.floor(free)));
}
