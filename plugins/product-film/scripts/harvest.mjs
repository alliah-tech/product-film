/* Harvest: turn the REAL product UI into film scenes.
   Instead of redrawing a screen by hand, open the running product (Playwright), drive it to
   the state the film needs and take its DOM plus the CSS rules that actually matched.

     import { harvester } from '<plugin>/scripts/harvest.mjs';
     const h = harvester(page);
     await h.shot('cockpit', { root: '#root' });   // once per state, same page session (SPA)
     const { css, shots } = await h.finish();      // css: one scoped sheet; shots: { cockpit: html }

   Every shot is wrapped in <div class="pf-shot" data-shot="...">, with the page's html/body
   (classes and data-* included) as the .pf-page right inside it; the sheet lives in
   `@scope (.pf-shot)`, so the product's resets and tokens never leak into the engine.
   Media queries are resolved at harvest time (the film's viewport is not the product's). */

function inPage() {
  if (window.__pf) return;
  const used = new WeakSet();
  const vw = innerWidth, vh = innerHeight;
  /* a stylesheet from another origin (Google Fonts, a CDN) hides its rules: read a copy */
  const foreign = new Map();
  const readForeign = async () => {
    for (const s of document.styleSheets) {
      try { void s.cssRules; } catch {
        if (foreign.has(s.href)) continue;
        try { const c = new CSSStyleSheet(); c.replaceSync(await (await fetch(s.href)).text()); foreign.set(s.href, c); } catch { console.warn('harvest: could not read ' + s.href); }
      }
    }
  };
  const all = () => [...document.styleSheets].map((s) => { try { void s.cssRules; return s; } catch { return foreign.get(s.href); } }).filter(Boolean).concat(document.adoptedStyleSheets);
  const bare = (sel) => sel
    .replace(/::[\w-]+(\([^)]*\))?/g, '')
    .replace(/:(hover|focus|active|focus-visible|focus-within|visited|target|placeholder-shown|autofill|-webkit-autofill)\b/g, '');
  const interactive = /:(hover|focus|active|focus-visible|focus-within)\b/;
  function* sheets(list) { for (const s of list) { let r; try { r = s.cssRules; } catch { continue; } yield* walk(r); } }
  function* walk(rules) {
    for (const r of rules) {
      if (r instanceof CSSStyleRule) yield r;
      else if (r instanceof CSSImportRule) { try { yield* walk(r.styleSheet.cssRules); } catch {} }
      else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) yield* walk(r.cssRules); }
      else if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) yield* walk(r.cssRules); }
      else if (r.cssRules && !(r instanceof CSSKeyframesRule)) yield* walk(r.cssRules);
    }
  }
  const mark = (root) => {
    for (const r of sheets(all())) {
      if (used.has(r)) continue;
      for (const part of r.selectorText.split(/,(?![^(]*\))/)) {
        const s = bare(part).trim() || '*';
        if (interactive.test(part) && !/:not\(/.test(part)) continue;
        try {
          if (document.documentElement.matches(s) || document.body.matches(s) || root.matches(s) || root.querySelector(s)) { used.add(r); break; }
        } catch { used.add(r); break; }   /* selector we cannot test: keep it */
      }
    }
  };
  const units = (txt) => txt
    .replace(/(-?\d*\.?\d+)[dsl]?vh\b/g, (_, n) => (n * vh / 100) + 'px')
    .replace(/(-?\d*\.?\d+)[dsl]?vw\b/g, (_, n) => (n * vw / 100) + 'px');
  const scopeSel = (sel) => sel.replace(/(^|[\s,>+~(])(:root|html|body)(?![\w-])/g, '$1.pf-page').replace(/(\.pf-page[^\s>,]*)\s*>?\s*\.pf-page/g, '$1');
  function body(r) {
    let out = r.style.cssText;
    for (const n of r.cssRules || []) {
      if (n instanceof CSSMediaRule) { if (matchMedia(n.conditionText).matches) for (const k of n.cssRules) out += k instanceof CSSStyleRule ? emit(k) : (k.style ? k.style.cssText : ''); }
      else if (n instanceof CSSStyleRule) { if (!interactive.test(n.selectorText)) out += emit(n, true); }
      else if (n instanceof CSSSupportsRule) { if (CSS.supports(n.conditionText)) for (const k of n.cssRules) out += k instanceof CSSStyleRule ? emit(k, true) : (k.style ? k.style.cssText : ''); }
      else out += n.cssText;
    }
    return out;
  }
  function emit(r, nested) { return (nested ? r.selectorText : scopeSel(r.selectorText)) + '{' + units(body(r)) + '}\n'; }
  function serialize(rules, anims) {
    let out = '', run = '';
    const flush = () => { if (run) { out += '@scope (.pf-shot) {\n' + run + '}\n'; run = ''; } };
    for (const r of rules) {
      if (r instanceof CSSStyleRule) { if (used.has(r)) { run += emit(r); (r.cssText.match(/animation(?:-name)?:\s*[^;}]+/g) || []).forEach((a) => anims.add(a)); } continue; }
      flush();
      if (r instanceof CSSImportRule) { try { out += serialize(r.styleSheet.cssRules, anims); } catch {} }
      else if (r instanceof CSSMediaRule) { if (matchMedia(r.conditionText).matches) out += serialize(r.cssRules, anims); }
      else if (r instanceof CSSSupportsRule) { if (CSS.supports(r.conditionText)) out += serialize(r.cssRules, anims); }
      else if (window.CSSLayerBlockRule && r instanceof CSSLayerBlockRule) out += '@layer ' + r.name + ' {\n' + serialize(r.cssRules, anims) + '}\n';
      else if ((window.CSSLayerStatementRule && r instanceof CSSLayerStatementRule) || (window.CSSPropertyRule && r instanceof CSSPropertyRule)) out += r.cssText + '\n';
      else if (r instanceof CSSKeyframesRule) out += '/*kf:' + r.name + '*/' + r.cssText + '/*fk*/\n';
    }
    flush();
    return out;
  }
  const toData = async (url) => {
    const b = await (await fetch(url)).blob();
    return new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); });
  };
  async function shot(id, rootSel) {
    const root = document.querySelector(rootSel);
    await readForeign();
    mark(root);
    const live = root.querySelectorAll('*'), copy = root.cloneNode(true), dead = copy.querySelectorAll('*');
    const jobs = [];
    live.forEach((el, i) => {
      const c = dead[i];
      if (el instanceof HTMLInputElement) { c.setAttribute('value', el.value); c.toggleAttribute('checked', el.checked); }
      if (el instanceof HTMLTextAreaElement) c.textContent = el.value;
      if (el instanceof HTMLSelectElement) [...c.options].forEach((o, k) => o.toggleAttribute('selected', k === el.selectedIndex));
      if (el instanceof HTMLCanvasElement) { const im = document.createElement('img'); im.src = el.toDataURL(); im.style.cssText = getComputedStyle(el).cssText; c.replaceWith(im); }
      if (el instanceof HTMLImageElement && !el.currentSrc.startsWith('data:')) jobs.push(toData(el.currentSrc).then((d) => { c.src = d; c.removeAttribute('srcset'); }).catch(() => {}));
      if (el.scrollTop) c.dataset.pfScroll = el.scrollTop;
    });
    await Promise.all(jobs);
    copy.querySelectorAll('script,style,link,noscript').forEach((n) => n.remove());
    const attrs = [document.documentElement, document.body].flatMap((e) => [...e.attributes]).filter((a) => a.name !== 'style' && a.name !== 'class' && a.name !== 'lang');
    const cls = ['pf-page', document.documentElement.className, document.body.className].join(' ').trim();
    return '<div class="pf-shot" data-shot="' + id + '" style="position:relative;overflow:hidden;width:' + vw + 'px;height:' + vh + 'px"><div class="' + cls + '" ' + attrs.map((a) => a.name + '="' + a.value.replace(/"/g, '&quot;') + '"').join(' ') +
      ' style="width:100%;height:100%">' + copy.outerHTML + '</div></div>';
  }
  async function finish() {
    const anims = new Set();
    let css = '';
    for (const s of all()) { let r; try { r = s.cssRules; } catch { continue; } css += serialize(r, anims); }
    const names = [...anims].join(' ') + css.replace(/\/\*kf:[\s\S]*?\/\*fk\*\//g, '');
    css = css.replace(/\/\*kf:([^*]+)\*\/([\s\S]*?)\/\*fk\*\//g, (_, n, body) => (names.includes(n) ? body : ''));
    /* fonts: only the faces the page really loaded, embedded (previews block CDNs) */
    const loaded = new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '') + '|' + f.weight + '|' + f.style + '|' + f.unicodeRange));
    const faces = new Map(); /* a variable font arrives as one file repeated per weight: embed it once */
    const visit = async (rules, base) => {
      for (const r of rules) {
        if (r instanceof CSSFontFaceRule) {
          const g = (p) => r.style.getPropertyValue(p);
          const key = [g('font-family').replace(/["']/g, ''), g('font-weight') || 'normal', g('font-style') || 'normal', g('unicode-range') || 'U+0-10FFFF'].join('|');
          const same = [...loaded].some((l) => l.split('|')[0] === key.split('|')[0] && l.split('|')[1] === key.split('|')[1] && l.split('|')[2] === key.split('|')[2] && l.split('|')[3].replace(/\s/g, '').toLowerCase() === key.split('|')[3].replace(/\s/g, '').toLowerCase());
          if (!same) continue;
          const m = g('src').match(/url\(["']?([^"')]+)["']?\)/);
          if (!m) continue;
          const data = m[1].startsWith('data:') ? m[1] : await toData(new URL(m[1], base || location.href).href);
          const w = (g('font-weight') || '400').replace('normal', '400').replace('bold', '700').split(' ').map(Number), k = [g('font-family'), g('font-style') || 'normal', g('unicode-range'), data].join('|');
          const f = faces.get(k) || { fam: g('font-family'), st: g('font-style') || 'normal', ur: g('unicode-range'), data, w: [] };
          f.w.push(...w); faces.set(k, f);
        } else if (r instanceof CSSImportRule) { try { await visit(r.styleSheet.cssRules, r.styleSheet.href); } catch {} }
        else if (r.cssRules && !(r instanceof CSSStyleRule)) await visit(r.cssRules, base);
      }
    };
    for (const s of all()) await visit(s.cssRules, s.href);
    const fonts = [...faces.values()].map((f) => {
      const lo = Math.min(...f.w), hi = Math.max(...f.w);
      return '@font-face{font-family:' + f.fam + ';font-weight:' + (lo === hi ? lo : lo + ' ' + hi) + ';font-style:' + f.st + ";font-display:block;src:url(" + f.data + ") format('woff2');" + (f.ur ? 'unicode-range:' + f.ur + ';' : '') + '}\n';
    }).join('');
    return { css, fonts };
  }
  window.__pf = { shot, finish };
}

export function harvester(page) {
  const shots = {};
  return {
    async shot(id, { root = 'body > *:first-child' } = {}) {
      await page.evaluate(inPage);
      await page.evaluate(() => document.fonts.ready.then(() => 1));
      shots[id] = await page.evaluate(([i, r]) => window.__pf.shot(i, r), [id, root]);
      return shots[id];
    },
    async finish() {
      const { css, fonts } = await page.evaluate(() => window.__pf.finish());
      return { css, fonts, shots };
    }
  };
}
