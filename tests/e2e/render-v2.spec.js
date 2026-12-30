'use strict';
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const FILM = path.join(ROOT, 'plugins/product-film/references/engine-skeleton.html');
const SCRIPTS = path.join(ROOT, 'plugins/product-film/scripts');
const PAGE = '/plugins/product-film/references/engine-skeleton.html?cut=full&t=0&paused=1';

test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1920, height: 1080 }); });

test('neighbouring scenes never dip: one of them is always solid', async ({ page }) => {
  await page.goto(PAGE);
  const min = await page.evaluate(() => {
    let m = 1;
    for (let t = 7.5; t < 8.5; t += 0.02) {
      window.__film.renderAt(t);
      m = Math.min(m, Math.max(...[...document.querySelectorAll('.scene')].map((s) => +s.style.opacity)));
    }
    return m;
  });
  expect(min).toBe(1);
});

test('the camera rests centred on the target and never shows the edge of the stage', async ({ page }) => {
  await page.goto(PAGE);
  const r = await page.evaluate(() => {
    let edge = 0;
    for (let t = 0; t < 8; t += 0.05) {
      window.__film.renderAt(t);
      for (const s of document.querySelectorAll('.scene')) {
        const b = s.getBoundingClientRect();
        if (+s.style.opacity) edge = Math.max(edge, b.left, b.top, 1920 - b.right, 1080 - b.bottom);
      }
    }
    window.__film.renderAt(3.85); /* key at 3.8: zoom 1.7 on .card */
    const c = document.querySelector('.card').getBoundingClientRect();
    return { edge, z: window.__film.cam.z, dx: c.left + c.width / 2 - 960 };
  });
  expect(r.edge).toBeLessThan(0.5);
  expect(r.z).toBeCloseTo(1.7, 1);
  expect(Math.abs(r.dx)).toBeLessThan(25);
});

test('a cut frames the new scene without moving the one that leaves', async ({ page }) => {
  await page.goto(PAGE);
  const r = await page.evaluate(() => {
    const c = window.__film.cut, [a, b] = c.scenes.map((s) => s.el), z = (e) => (e.style.transform.match(/scale\(([\d.]+)/) || [0, 1])[1];
    c.camera = [{ t: 0, z: 1 }, { t: 5, z: 2, sel: '.card' }, { t: 7.7, z: 1.5, x: 960, y: 540, cut: true }, { t: 9.5, z: 1 }];
    const at = (t) => { window.__film.renderAt(t); return [+z(a), +z(b)]; };
    return { fade: at(7.85), late: at(8.1), end: at(9.6) };
  });
  expect(r).toEqual({ fade: [2, 1.5], late: [2, 1.5], end: [2, 1] });
});

test('renderAt is a pure function of t: same picture whatever came before', async ({ page }) => {
  await page.goto(PAGE);
  const at = async (t) => { const s = await page.evaluate((x) => window.__film.renderAt(x), t); return [s, (await page.screenshot()).toString('base64')]; };
  const [s1, p1] = await at(8.1);
  for (const t of [2.2, 9.9, 5.12, 0]) await page.evaluate((x) => { window.__film.renderAt(x); }, t);
  const [s2, p2] = await at(8.1);
  expect(s2).toBe(s1);
  expect(p2 === p1).toBe(true);
});

test('the click lands on the button with the camera zoomed in', async ({ page }) => {
  await page.goto(PAGE);
  const r = await page.evaluate(() => {
    window.__film.renderAt(5.1);
    const c = document.getElementById('cursor').getBoundingClientRect(), b = document.getElementById('btn-acao').getBoundingClientRect();
    return { z: window.__film.cam.z, in: c.left > b.left && c.left < b.right && c.top > b.top && c.top < b.bottom, kind: document.getElementById('cursor').dataset.kind };
  });
  expect(r.z).toBeGreaterThan(1.9);
  expect(r.in).toBe(true);
  expect(r.kind).toBe('arrow');
});

test('the soundtrack has the click exactly where the cursor clicks', async ({ page }) => {
  await page.goto(PAGE);
  const r = await page.evaluate(async () => {
    const b = Uint8Array.from(atob(await window.__film.renderAudio({})), (c) => c.charCodeAt(0));
    const v = new DataView(b.buffer), peak = (a, z) => { let m = 0; for (let i = Math.round(a * 48000); i < z * 48000; i++) m = Math.max(m, Math.abs(v.getInt16(44 + i * 4, true))); return m; };
    return { len: (b.length - 44) / 4 / 48000, before: peak(4, 5.09), click: peak(5.09, 5.2) };
  });
  expect(r.len).toBeCloseTo(10, 2);
  expect(r.before).toBe(0);
  expect(r.click).toBeGreaterThan(1500);
});

test('render.mjs delivers an exact file: size, frame count, sound, subtitles', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-test-')), out = path.join(dir, 'a.mp4');
  const log = execFileSync('node', [path.join(SCRIPTS, 'render.mjs'), FILM, '--from', '4.9', '--to', '5.4', '--fps', '12', '--workers', '1', '--out', out], { cwd: ROOT, encoding: 'utf8' });
  const r = JSON.parse(log.trim().split('\n').pop());
  expect(r).toMatchObject({ size: '1920x1080', fps: '12/1', frames: 6 });
  const kinds = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', out], { encoding: 'utf8' });
  expect(kinds).toContain('audio');
  expect(fs.readFileSync(out.replace('.mp4', '.srt'), 'utf8')).toContain('00:00:04,200 --> 00:00:06,500');
  fs.rmSync(dir, { recursive: true });
});

test('review.mjs reports text too small to read', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-test-')), film = path.join(dir, 'f.html');
  fs.writeFileSync(film, fs.readFileSync(FILM, 'utf8').replace("{ t: 3.8, z: 1.7, sel: '.card' }", "{ t: 3.8, z: 1, sel: '#btn-acao' }").replace("{ t: 5.0, z: 2.1, sel: '#btn-acao' }", "{ t: 6.2, z: 2.1, sel: '#btn-acao' }"));
  const log = execFileSync('node', [path.join(SCRIPTS, 'review.mjs'), film, '--out', dir], { cwd: ROOT, encoding: 'utf8' });
  expect(log).toMatch(/3\.8s\s+small-text/);
  fs.rmSync(dir, { recursive: true });
});

test('harvest copies the look of a page and keeps it scoped', async ({ page }) => {
  const { harvester } = await import(path.join(SCRIPTS, 'harvest.mjs'));
  await page.setContent(`<style>[data-theme="x"]{--c:rgb(1, 2, 3)} body{letter-spacing:2px} *{margin:0} @layer u{.a{color:var(--c);padding:7px}} @media (min-width:100px){.a{font-size:31px}} @media (max-width:100px){.a{font-size:9px}} .never{color:red} .a:hover{color:blue}</style><div id="root"><p class="a">hello</p><input id="i"></div>`);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'x'; });
  await page.fill('#i', 'typed');
  const h = harvester(page);
  await h.shot('one', { root: '#root' });
  const { css, shots } = await h.finish();
  expect(css).not.toContain('.never');
  expect(css).not.toContain('9px');
  await page.setContent(`<style>${css}</style><p class="a" id="out">x</p>${shots.one}`);
  const r = await page.evaluate(() => { const g = (s) => { const c = getComputedStyle(document.querySelector(s)); return [c.color, c.padding, c.fontSize, c.letterSpacing]; }; return { in: g('.pf-shot .a'), out: g('#out'), v: document.querySelector('.pf-shot input').value }; });
  expect(r.in).toEqual(['rgb(1, 2, 3)', '7px', '31px', '2px']);
  expect(r.out[2]).toBe('16px');
  expect(r.v).toBe('typed');
});
