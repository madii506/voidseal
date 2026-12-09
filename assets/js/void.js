/* VOID — tamper seals for Solana programs. Everything here reads real data from /api or computes it in the browser. */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOBILE = matchMedia('(max-width: 760px)').matches;
const HEXC = '0123456789abcdef';
const CFG = window.VOID_CONFIG || {};
const fmt = n => (n == null || isNaN(n)) ? '—' : Math.round(n).toLocaleString('en-US');
const short = (a, n = 4) => a ? a.slice(0, n) + '…' + a.slice(-n) : '—';
const ago = t => { if (!t) return '—'; const s = Math.max(0, Date.now() / 1000 - t); if (s < 90) return Math.round(s) + ' s ago'; if (s < 5400) return Math.round(s / 60) + ' min ago'; if (s < 172800) return Math.round(s / 3600) + ' h ago'; if (s < 86400 * 60) return Math.round(s / 86400) + ' days ago'; if (s < 86400 * 730) return Math.round(s / 2592000) + ' months ago'; return (s / 31536000).toFixed(1) + ' years ago'; };
const dstr = t => t ? new Date(t * 1000).toISOString().slice(0, 10) : '—';
const kb = b => b == null ? '—' : b >= 1048576 ? (b / 1048576).toFixed(2) + ' MB' : Math.round(b / 1024) + ' KB';
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async (u8) => hex(await crypto.subtle.digest('SHA-256', u8));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
async function api(path, ms = 30000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(path, { signal: ctl.signal, cache: 'no-store' });
    const j = await r.json().catch(() => ({ error: 'Bad response' }));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'The chain took too long to answer. Try again.' : e.message); }
  finally { clearTimeout(t); }
}
const vis = () => document.visibilityState === 'visible';

/* ---------- seals kept in this browser ---------- */
const SK = 'void:seals:v1';
const seals = { all() { try { return JSON.parse(localStorage.getItem(SK) || '{}'); } catch (e) { return {}; } },
  save(m) { try { localStorage.setItem(SK, JSON.stringify(m)); } catch (e) { } },
  get(id) { return this.all()[id]; },
  put(id, v) { const m = this.all(); m[id] = v; this.save(m); },
  del(id) { const m = this.all(); delete m[id]; this.save(m); } };

/* ---------- the mask drawn in hash glyphs ---------- */
class Mask {
  constructor(cv, data, o = {}) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.d = data; this.o = Object.assign({ fill: .92, alpha: 1, cursor: true, flicker: 34 }, o);
    this.cells = []; const { cols, rows, v, t, g } = data;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const k = r * cols + c; if (t[k] === '.') continue; this.cells.push({ r, c, b: +v[k], red: t[k] === 'r', ch: g[k] }); }
    this.reds = this.cells.filter(x => x.red).sort((a, b) => a.r - b.r || a.c - b.c);
    this.reds.forEach((x, i) => x.ri = i);
    this.cols = cols; this.rows = rows; this.pal = [];
    for (let i = 0; i <= 9; i++) { const a = i / 9; this.pal.push(`rgb(${242 * a | 0},${238 * a | 0},${231 * a | 0})`); }
    this.base = document.createElement('canvas'); this.bx = this.base.getContext('2d');
    this.px = -1e4; this.py = -1e4; this.shift = 0; this.on = false; this.t0 = performance.now();
    this.resize(); addEventListener('resize', () => this.resize());
    if (this.o.cursor) { cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); this.px = (e.clientX - r.left) * this.dpr; this.py = (e.clientY - r.top) * this.dpr; }); cv.addEventListener('pointerleave', () => { this.px = this.py = -1e4; }); }
  }
  resize() {
    const r = this.cv.getBoundingClientRect(); this.dpr = Math.min(devicePixelRatio || 1, MOBILE ? 1.5 : 2);
    if (this.lw && Math.abs(r.width - this.lw) < 2 && Math.abs(r.height - this.lh) < r.height * .15) return; this.lw = r.width; this.lh = r.height;
    const W = Math.max(10, r.width * this.dpr | 0), H = Math.max(10, r.height * this.dpr | 0);
    this.cv.width = this.base.width = W; this.cv.height = this.base.height = H;
    // cell size: glyph cells are 0.6 wide : 1.18 tall of the font size
    const fsW = (W * this.o.fill) / (this.cols * 0.6), fsH = (H * this.o.fill) / (this.rows * 1.18);
    this.fs = Math.max(3, Math.min(fsW, fsH)); this.cw = this.fs * 0.6; this.ch = this.fs * 1.18;
    this.ox = (W - this.cols * this.cw) / 2; this.oy = (H - this.rows * this.ch) / 2;
    this.font = `500 ${this.fs.toFixed(2)}px PM, ui-monospace, monospace`;
    this.drawBase();
  }
  pos(x) { return [this.ox + x.c * this.cw, this.oy + x.r * this.ch]; }
  drawCell(x, ctx = this.bx, dx = 0, dy = 0, clear = true) {
    const [X, Y] = this.pos(x);
    if (clear) { ctx.fillStyle = '#000'; ctx.fillRect(X - .5, Y, this.cw + 1, this.ch); }
    if (x.red) { ctx.fillStyle = '#ff3e32'; ctx.fillText('VOID'[(x.ri + this.shift) % 4], X + dx, Y + dy); }
    else { ctx.fillStyle = this.pal[x.b]; ctx.fillText(x.ch, X + dx, Y + dy); }
  }
  drawBase() {
    const b = this.bx; b.fillStyle = '#000'; b.fillRect(0, 0, this.base.width, this.base.height);
    b.font = this.font; b.textBaseline = 'top';
    for (const x of this.cells) this.drawCell(x, b, 0, 0, false);
  }
  start() { if (this.on) return; this.on = true; const loop = (now) => { if (!this.on) return; if (vis()) this.frame(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  stop() { this.on = false; }
  frame(now) {
    const c = this.ctx, b = this.bx; const t = (now - this.t0) / 1000;
    if (!RM) {
      b.font = this.font; b.textBaseline = 'top';
      for (let i = 0; i < this.o.flicker; i++) { const x = this.cells[Math.random() * this.cells.length | 0]; if (!x.red) { x.ch = HEXC[Math.random() * 16 | 0]; this.drawCell(x); } }
      const sh = (t * 6) | 0; if (sh !== this.shift) { this.shift = sh; for (const x of this.reds) this.drawCell(x); }
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000'; c.fillRect(0, 0, this.cv.width, this.cv.height);
    c.globalAlpha = this.o.alpha; c.drawImage(this.base, 0, 0);
    if (!RM && this.o.glitch !== false) {
      if (!this.gNext) this.gNext = now + 2200 + Math.random() * 3000;
      if (now > this.gNext) { this.gUntil = now + 140 + Math.random() * 170; this.gNext = now + 3000 + Math.random() * 5000; this.gBands = Array.from({ length: 1 + (Math.random() * 3 | 0) }, () => ({ y: Math.random() * this.cv.height * .92, h: this.cv.height * (.012 + Math.random() * .05), dx: (Math.random() - .5) * this.cv.width * .09 })); }
      if (now < (this.gUntil || 0)) for (const g of this.gBands) { c.fillStyle = '#000'; c.fillRect(0, g.y, this.cv.width, g.h); c.drawImage(this.base, 0, g.y, this.cv.width, g.h, g.dx, g.y, this.cv.width, g.h); c.fillStyle = 'rgba(255,62,50,.6)'; c.fillRect(0, g.y, this.cv.width, Math.max(1, this.dpr)); }
    }
    if (!RM) {
      // a slow light band sweeping down the face
      const H = this.cv.height, y = ((t * .16) % 1.4 - .2) * H, bh = H * .12;
      c.save(); c.beginPath(); c.rect(0, y, this.cv.width, bh); c.clip(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = .45 * this.o.alpha; c.drawImage(this.base, 0, 0); c.restore();
      // glyphs part around the pointer
      if (this.px > -1e3) {
        const R = 120 * this.dpr; c.font = this.font; c.textBaseline = 'top'; c.globalAlpha = this.o.alpha;
        for (const x of this.cells) {
          const [X, Y] = this.pos(x); const dx = X - this.px, dy = Y - this.py, d2 = dx * dx + dy * dy;
          if (d2 > R * R) continue;
          const d = Math.sqrt(d2) || 1, f = (1 - d / R) ** 2 * 26 * this.dpr;
          c.fillStyle = '#000'; c.fillRect(X - .5, Y, this.cw + 1, this.ch);
          if (x.red) { c.fillStyle = '#ff3e32'; c.fillText('VOID'[(x.ri + this.shift) % 4], X + dx / d * f, Y + dy / d * f); }
          else { c.fillStyle = this.pal[Math.min(9, x.b + 2)]; c.fillText(HEXC[Math.random() * 16 | 0], X + dx / d * f, Y + dy / d * f); }
        }
      }
    }
    c.globalAlpha = 1;
  }
}

/* ---------- intro: a heartbeat, glyphs spiral into the void, the mask forms where it lives, tears, cracks ---------- */
function intro(hero, done) {
  const box = $('#intro'), cv = $('#introCv');
  const forced = /[?&]intro/.test(location.search), skipQ = /[?&]nointro/.test(location.search);
  let seen = false; try { seen = sessionStorage.getItem('void:intro') === '1'; } catch (e) { }
  if (RM || skipQ || (seen && !forced)) { box.remove(); done(); return; }
  try { sessionStorage.setItem('void:intro', '1'); } catch (e) { }
  document.body.classList.add('lock'); scrollTo(0, 0);
  const ctx = cv.getContext('2d'); const dpr = Math.min(devicePixelRatio || 1, MOBILE ? 1.25 : 1.75);
  const W = cv.width = innerWidth * dpr | 0, H = cv.height = innerHeight * dpr | 0; const cx = W / 2, cy = H / 2;
  const r = hero.cv.getBoundingClientRect(); const k = dpr / hero.dpr;
  const tx0 = r.left * dpr + hero.ox * k, ty0 = r.top * dpr + hero.oy * k, cw = hero.cw * k, ch = hero.ch * k, fs = hero.fs * k;
  const font = `500 ${fs.toFixed(2)}px PM, ui-monospace, monospace`; const step = MOBILE ? 2 : 1;
  const parts = hero.cells.filter((x, i) => !x.red && i % step === 0).map(x => ({ x, a: Math.random() * Math.PI * 2, R: Math.max(W, H) * (.55 + Math.random() * .55), spin: 1.4 + Math.random() * 1.9, tx: tx0 + x.c * cw, ty: ty0 + x.r * ch, d: Math.random() }));
  const ring = Math.min(W, H) * .15; const T0 = performance.now(); let end = false, shake = 0;
  const finish = () => { if (end) return; end = true; box.classList.add('out'); document.body.classList.remove('lock'); done(); setTimeout(() => box.remove(), 900); };
  $('.skip', box).addEventListener('click', finish); addEventListener('keydown', finish, { once: true });
  const io = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const eio = q => q < .5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
  const draw = now => {
    if (end) return; const t = (now - T0) / 1000;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    if (shake > .5) { ctx.setTransform(1, 0, 0, 1, (Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= .85; }
    const vort = io(t, .5, 2.2), settle = io(t, 2.05, 3.3);
    if (settle < 1) {
      const beat = t < 1.3 ? Math.max(0, Math.sin(t * 8.5)) ** 8 : 0;
      ctx.globalAlpha = 1 - settle; ctx.fillStyle = '#ff3e32'; ctx.beginPath(); ctx.arc(cx, cy, (2.5 + beat * 6) * dpr, 0, 7); ctx.fill();
      const ra = io(t, .25, 1.15); ctx.strokeStyle = '#34322e'; ctx.lineWidth = dpr; ctx.beginPath(); ctx.arc(cx, cy, ring * (1 + beat * .04), -Math.PI / 2, -Math.PI / 2 + ra * Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.font = font; ctx.textBaseline = 'top';
    if (t > .5) for (const p of parts) {
      const v = Math.min(1, vort * (1.18 - p.d * .3)); const rr = p.R * (1 - v) + ring * (.25 + p.d * .5) * v;
      const ang = p.a + v * p.spin * Math.PI * 2 + t * .7;
      const sx = cx + Math.cos(ang) * rr, sy = cy + Math.sin(ang) * rr * .85;
      const e = eio(Math.min(1, Math.max(0, settle * 1.3 - p.d * .3)));
      const X = sx + (p.tx - sx) * e, Y = sy + (p.ty - sy) * e;
      ctx.fillStyle = hero.pal[e >= 1 ? p.x.b : Math.max(1, Math.min(9, (1 + v * 6) | 0))];
      ctx.fillText(e >= 1 ? p.x.ch : HEXC[(Math.random() * 16) | 0], X, Y);
    }
    if (t > 3.32 && t < 3.72) {
      const n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) { const y = (ty0 + Math.random() * hero.rows * ch) | 0, h = Math.max(1, ch * (1 + Math.random() * 4) | 0), dx = ((Math.random() - .5) * 70 * dpr) | 0; const img = ctx.getImageData(0, y, W, h); ctx.fillStyle = '#000'; ctx.fillRect(0, y, W, h); ctx.putImageData(img, dx, y); ctx.fillStyle = 'rgba(255,62,50,.65)'; ctx.fillRect(0, y, W, Math.max(1, dpr)); }
      if (shake < 1) shake = 16 * dpr;
    }
    const cr = io(t, 3.5, 4.2);
    if (cr > 0) { const n = Math.floor(cr * hero.reds.length); for (let i = 0; i < n; i++) { const x = hero.reds[i]; const X = tx0 + x.c * cw, Y = ty0 + x.r * ch; ctx.fillStyle = '#000'; ctx.fillRect(X - 1, Y, cw + 2, ch); ctx.fillStyle = i > n - 5 ? '#fff' : '#ff3e32'; ctx.fillText('VOID'[i % 4], X, Y); } }
    if (t > 4.55) { finish(); return; }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

/* ---------- small motion helpers ---------- */
function splitWords() {
  for (const el of $$('[data-words]')) {
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map((w, i) => `<span class="w" style="--d:${i * 90}ms"><span style="transition-delay:${i * 90 + 260}ms">${esc(w)}</span></span>`).join(' ');
  }
}
function decrypt(el) {
  if (el.dataset.done) return; el.dataset.done = 1;
  const dot = el.querySelector('.dot'); const final = el.textContent.trim(); const chars = '0123456789abcdef#/\\<>=';
  let f = 0; const N = 22;
  const tick = () => { f++; const k = f / N; const out = [...final].map((c, i) => c === ' ' ? ' ' : (i / final.length < k ? c : chars[Math.random() * chars.length | 0])).join('');
    el.textContent = out; if (dot) el.prepend(dot); if (f < N) setTimeout(tick, 34); };
  tick();
}
function observe() {
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { const el = e.target; el.classList.add('in'); if (el.hasAttribute('data-decrypt')) decrypt(el); io.unobserve(el); } }, { rootMargin: '0px 0px -8% 0px', threshold: .12 });
  for (const el of $$('.rv,[data-words],[data-decrypt],.fissure')) if (!el.closest('.hero')) io.observe(el);
}
function heroIn() {
  const els = $$('.hero [data-words], .hero .rv, .hero [data-decrypt]');
  els.forEach((el, i) => setTimeout(() => { el.classList.add('in'); if (el.hasAttribute('data-decrypt')) decrypt(el); }, 120 + i * 110));
}
function countTo(el, to, ms = 900) {
  const from = +(el.dataset.v || 0); el.dataset.v = to;
  if (RM || !from) { el.textContent = fmt(to); return; }
  const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / ms); el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
}

/* ---------- background: sparse hash rain ---------- */
function rain() {
  const cv = $('#rain'); if (!cv || RM) return; const c = cv.getContext('2d'); let W, H, cols, drops, fs; const dpr = Math.min(devicePixelRatio || 1, 1.5);
  const size = () => { W = cv.width = innerWidth * dpr | 0; H = cv.height = innerHeight * dpr | 0; fs = 13 * dpr; cols = Math.ceil(W / (fs * 1.6)); drops = Array.from({ length: cols }, () => ({ y: Math.random() * -H, v: .4 + Math.random() * 1.1, on: Math.random() < .22 })); };
  size(); addEventListener('resize', size);
  let last = 0, boost = 0, ly = scrollY;
  addEventListener('scroll', () => { boost = Math.min(8, boost + Math.abs(scrollY - ly) / 60); ly = scrollY; }, { passive: true });
  const loop = now => { requestAnimationFrame(loop); if (!vis() || now - last < 42) return; last = now;
    c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(0, 0, W, H); c.font = `500 ${fs}px PM, monospace`; c.textBaseline = 'top';
    boost *= .92;
    for (let i = 0; i < cols; i++) { const d = drops[i]; if (!d.on) { if (Math.random() < .0015) d.on = true; continue; }
      d.y += (d.v + boost) * fs * .45; c.fillStyle = Math.random() < .012 ? '#ff3e32' : '#2a2926'; c.fillText(HEXC[Math.random() * 16 | 0], i * fs * 1.6, d.y);
      if (d.y > H + 20) { d.y = Math.random() * -200; d.on = Math.random() < .3; } }
  };
  requestAnimationFrame(loop);
}

/* ---------- chrome: nav, progress, active links ---------- */
function chrome() {
  const nav = $('#nav'), bar = $('#progress');
  const on = () => { nav.classList.toggle('solid', scrollY > 30); const h = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; };
  addEventListener('scroll', on, { passive: true }); on();
  const links = $$('.links a'); const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) links.forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach(s => io.observe(s));
  // project links only when they are set in config.js
  const L = $('#links'); const out = [];
  if (CFG.ca) out.push(`<button class="btn ghost" type="button" id="caBtn">CA ${esc(short(CFG.ca, 5))} · copy</button><a class="btn ghost" href="https://pump.fun/coin/${encodeURIComponent(CFG.ca)}" target="_blank" rel="noopener">Buy</a><a class="btn ghost" href="https://dexscreener.com/solana/${encodeURIComponent(CFG.ca)}" target="_blank" rel="noopener">Chart</a>`);
  if (CFG.x) out.push(`<a class="btn ghost" href="${esc(CFG.x)}" target="_blank" rel="noopener">X</a>`);
  L.innerHTML = out.join('');
  const cb = $('#caBtn'); if (cb) cb.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(CFG.ca); cb.textContent = 'copied'; setTimeout(() => cb.textContent = `CA ${short(CFG.ca, 5)} · copy`, 1400); });
}

/* ---------- band: the real sha256 chain from "void" ---------- */
async function band() {
  const el = $('#band'); let h = await sha(new TextEncoder().encode('void')); const items = [];
  for (let i = 0; i < 14; i++) { items.push(i % 4 === 3 ? `<span><b>VOID</b></span>` : `<span>${h}</span>`); h = await sha(new TextEncoder().encode(h)); }
  el.innerHTML = items.join('') + items.join('');
}

/* ---------- 01: new code at the same address ---------- */
async function swapDemo() {
  const codeEl = $('#swapCode'), tag = $('#swapTag'), hs = $('#swapHash'), fl = $('#swapFlash'), ad = $('#swapAddr');
  const seed = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('void:program')));
  const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; let addr = ''; for (const b of seed) addr += B58[b % 58]; ad.textContent = addr.slice(0, 6) + '…' + addr.slice(-4);
  const N = 288; const orig = new Uint8Array(N); let h = seed;
  for (let i = 0; i < N; i += 32) { orig.set(h.slice(0, Math.min(32, N - i)), i); h = new Uint8Array(await crypto.subtle.digest('SHA-256', h)); }
  let cur = orig.slice(); let changed = new Set();
  const render = async () => {
    codeEl.innerHTML = [...cur].map((b, i) => `<span${changed.has(i) ? ' class="ch"' : ''}>${b.toString(16).padStart(2, '0')}</span>`).join(' ');
    const hh = await sha(cur); hs.textContent = 'sha256 ' + hh.slice(0, 16) + '…';
    const bad = changed.size > 0; tag.textContent = bad ? 'NOT THE AUDITED CODE' : 'AUDITED CODE'; tag.className = 'tag ' + (bad ? 'bad' : 'ok');
  };
  await render();
  if (RM) return;
  const cycle = async () => {
    if (vis() && $('#swap').classList.contains('in')) {
      if (changed.size) { cur = orig.slice(); changed = new Set(); }
      else { const n = 3 + (Math.random() * 5 | 0); for (let k = 0; k < n; k++) { const i = Math.random() * N | 0; cur[i] = (cur[i] + 1 + Math.random() * 254) & 255; changed.add(i); } fl.classList.remove('go'); void fl.offsetWidth; fl.classList.add('go'); }
      await render();
    }
    setTimeout(cycle, changed.size ? 3600 : 2600);
  };
  setTimeout(cycle, 2400);
}

/* ---------- 02: flip a byte, watch the seal break ---------- */
async function lab() {
  const grid = $('#bytes'), out = $('#labHash'), seal = $('#labSeal'), diff = $('#labDiff');
  const orig = new Uint8Array(64); orig.set(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('void:a'))), 0); orig.set(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('void:b'))), 32);
  let cur = orig.slice(); const sealed = await sha(orig); let shown = sealed; let anim = 0;
  grid.innerHTML = [...cur].map((b, i) => `<button type="button" data-i="${i}" aria-label="byte ${i}">${b.toString(16).padStart(2, '0')}</button>`).join('');
  const paint = h => { out.innerHTML = [...h].map((c, i) => c === sealed[i] ? c : `<span class="x">${c}</span>`).join(''); };
  const update = async () => {
    const h = await sha(cur); const my = ++anim; const t0 = performance.now(); const from = shown;
    const step = now => { if (my !== anim) return; const k = Math.min(1, (now - t0) / 520); const s = [...h].map((c, i) => (from[i] === c || Math.random() < k) ? c : HEXC[Math.random() * 16 | 0]).join(''); paint(k >= 1 ? h : s); if (k < 1 && !RM) requestAnimationFrame(step); else { paint(h); shown = h; } };
    requestAnimationFrame(step);
    let n = 0; for (let i = 0; i < 64; i++) if (h[i] !== sealed[i]) n++;
    const broken = h !== sealed; seal.classList.toggle('broken', broken); $('b', seal).textContent = broken ? 'VOID' : 'SEALED';
    diff.textContent = broken ? `${n} of 64 hash characters changed` : '0 of 64 hash characters changed';
    $$('button', grid).forEach((b, i) => { b.textContent = cur[i].toString(16).padStart(2, '0'); b.classList.toggle('ch', cur[i] !== orig[i]); });
  };
  grid.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i; cur[i] = (cur[i] + 1) & 255; update(); });
  $('#labFlip').addEventListener('click', () => { const i = Math.random() * 64 | 0; cur[i] = cur[i] ^ (1 << (Math.random() * 8 | 0)); update(); });
  $('#labReset').addEventListener('click', () => { cur = orig.slice(); update(); });
  paint(sealed);
  let last = performance.now(); grid.addEventListener('pointerdown', () => last = performance.now()); $('#labFlip').addEventListener('click', () => last = performance.now());
  if (!RM) setInterval(() => { if (!vis() || !$('#lab').classList.contains('in') || performance.now() - last < 7000) return; if (cur.some((b, i) => b !== orig[i])) cur = orig.slice(); else { const i = Math.random() * 64 | 0; cur[i] = cur[i] ^ (1 << (Math.random() * 8 | 0)); } update(); }, 2600);
}

/* ---------- 03: the watch list ---------- */
let BOARD = null, FILTER = 'all';
async function board() {
  const rowsEl = $('#boardRows'), upd = $('#boardUpd');
  try {
    const b = await api('/api/board', 40000); const first = !BOARD; BOARD = b; upd.textContent = 'mainnet · slot ' + fmt(b.slot);
    renderBoard(first); stats(); buildKeys(); buildTimeline();
    const lr = b.programs.filter(p => p.lastDeployTime).sort((x, y) => y.lastDeployTime - x.lastDeployTime)[0];
    const hl = $('#hudLast'); if (hl && lr) hl.textContent = 'LAST REWRITE · ' + lr.name.toUpperCase() + ' · ' + ago(lr.lastDeployTime).toUpperCase();
  } catch (e) { upd.textContent = 'the chain did not answer: ' + e.message; if (!BOARD) rowsEl.innerHTML = `<div class="row err"><span>${esc(e.message)}</span></div>`; }
}
function renderBoard(enter) {
  if (!BOARD) return; const now = Date.now() / 1000; const rowsEl = $('#boardRows');
  let list = BOARD.programs.slice().sort((a, b) => (b.lastDeployTime || 0) - (a.lastDeployTime || 0));
  list = list.filter(p => FILTER === 'all' || (FILTER === 'up' && p.upgradeable) || (FILTER === 'frozen' && !p.upgradeable && !p.error) || (FILTER === 'recent' && p.lastDeployTime && now - p.lastDeployTime < 30 * 86400));
  const mine = seals.all();
  rowsEl.innerHTML = list.length ? list.map((p, i) => {
    if (p.error) return `<div class="row err${enter ? ' enter' : ''}" style="animation-delay:${i * 45}ms"><span class="nm"><b>${esc(p.name)}</b><small>${esc(short(p.program, 6))}</small></span><span>${esc(p.error)}</span><span></span><span class="sz"></span><span></span></div>`;
    const recent = p.lastDeployTime && now - p.lastDeployTime < 30 * 86400;
    const s = mine[p.program]; let yours;
    if (s) yours = (p.lastDeploySlot && s.slot && p.lastDeploySlot !== s.slot) ? `<span class="bad-t">VOID · redeployed</span>` : `<span class="ok-t">INTACT</span>`;
    else yours = `<button class="sealbtn" type="button" data-seal="${p.program}" data-name="${esc(p.name)}">Seal</button>`;
    const when = p.lastDeploySlot ? `<b>${ago(p.lastDeployTime)}</b><small>slot ${fmt(p.lastDeploySlot)}${p.lastDeployTimeEstimated ? ' · time estimated' : ''}</small>` : `<b>never</b><small>loader v2, code fixed at birth</small>`;
    const st = p.builtin ? `<span class="st"><i></i>Built in</span>` : p.upgradeable ? `<span class="st up"><i></i>Yes</span><span class="auth">key ${esc(short(p.authority, 5))}</span>` : `<span class="st"><i></i>No, frozen</span>`;
    return `<div class="row${recent ? ' recent' : ''}${enter ? ' enter' : ''}" style="animation-delay:${i * 45}ms"><span class="nm"><b>${esc(p.name)}</b><small>${esc(p.kind)} · ${esc(short(p.program, 6))}</small></span><span>${st}</span><span class="when">${when}</span><span class="sz">${kb(p.size)}</span><span class="yours">${yours}</span></div>`;
  }).join('') : `<div class="row err"><span>Nothing matches this filter right now.</span></div>`;
}
function stats() {
  if (!BOARD) return; const now = Date.now() / 1000; const ok = BOARD.programs.filter(p => !p.error);
  $('#stWatched').textContent = fmt(ok.length);
  const ch = ok.filter(p => p.lastDeployTime && now - p.lastDeployTime < 30 * 86400).length; const c = $('#stChanged'); c.textContent = fmt(ch); c.classList.toggle('red', ch > 0);
  $('#stFrozen').textContent = fmt(ok.filter(p => !p.upgradeable).length);
}
async function slotLoop() {
  const el = $('#stSlot');
  const go = async () => { if (vis()) { try { const s = await api('/api/slot', 8000); if (window.__lastSlot && s.slot > window.__lastSlot) ekgBeats(Math.min(40, s.slot - window.__lastSlot)); window.__lastSlot = s.slot; countTo(el, s.slot, 1200); const hs = $('#hudSlot'); if (hs) hs.textContent = 'SLOT ' + fmt(s.slot); } catch (e) { } } setTimeout(go, 5000); };
  go();
}

/* ---------- 04: check and seal ---------- */
const NAMES = {};
async function sealProgram(id, name, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'reading…'; }
  try { const p = await api('/api/seal?program=' + encodeURIComponent(id), 45000);
    if (!p.hash) throw new Error('This program has no code to hash.');
    seals.put(id, { hash: p.hash, slot: p.lastDeploySlot, authority: p.authority, name: name || NAMES[id] || '', sealedAt: Math.floor(Date.now() / 1000), size: p.size });
    renderMine(); renderBoard(false); return p;
  } catch (e) { if (btn) { btn.textContent = 'failed'; btn.title = e.message; } throw e; }
}
function verdictFor(p) {
  const s = seals.get(p.program); if (!s) return { cls: 'new', text: 'NOT SEALED YET', note: 'Seal it to be told if this code ever changes.' };
  if (p.hash && s.hash && p.hash !== s.hash) return { cls: 'bad', text: 'VOID', note: `The code changed since you sealed it on ${dstr(s.sealedAt)}.` };
  if (!p.hash && p.lastDeploySlot && s.slot && p.lastDeploySlot !== s.slot) return { cls: 'bad', text: 'VOID', note: 'The program was redeployed since you sealed it.' };
  return { cls: 'ok', text: 'SEAL INTACT', note: `Same code as when you sealed it on ${dstr(s.sealedAt)}.` };
}
function renderResult(p) {
  const r = $('#result'); const v = verdictFor(p); const s = seals.get(p.program);
  const name = NAMES[p.program] || (s && s.name) || 'Program';
  r.hidden = false; r.classList.toggle('void', v.cls === 'bad');
  r.innerHTML = `<div class="rh"><div><h3>${esc(name)}</h3><p>${esc(p.program)}</p></div><span class="verdict ${v.cls}">${v.text}</span></div>
  <p class="body" style="margin:14px 0 0;font-size:18px">${esc(v.note)}</p>
  <dl class="kv">
    <dt>Code hash</dt><dd class="hashv" id="rHash">${p.hash ? '' : '—'}</dd>
    ${s && s.hash && p.hash && s.hash !== p.hash ? `<dt>Your sealed hash</dt><dd class="hashv bad-t">${esc(s.hash)}</dd>` : ''}
    <dt>Can it change?</dt><dd>${p.builtin ? 'Built into the validator' : p.upgradeable ? `<span class="bad-t">Yes.</span> Upgrade key ${esc(p.authority)}` : 'No. Frozen, the code can never change again.'}</dd>
    <dt>Last deploy</dt><dd>${p.lastDeploySlot ? `${ago(p.lastDeployTime)} · ${dstr(p.lastDeployTime)}${p.lastDeployTimeEstimated ? ' (estimated)' : ''} · slot ${fmt(p.lastDeploySlot)}` : (p.builtin ? '—' : 'Deployed once, never upgradeable')}</dd>
    <dt>Loader</dt><dd>${esc(p.loader)}</dd>
    ${p.programData ? `<dt>Program data</dt><dd>${esc(p.programData)}</dd>` : ''}
    <dt>Code size</dt><dd>${kb(p.size)}</dd>
    <dt>Read at slot</dt><dd>${fmt(p.slot)}</dd>
  </dl>
  <div class="ract">${p.hash ? `<button class="btn sm" type="button" id="rSeal">${s ? 'Seal this version' : 'Seal it'}</button>` : ''}<button class="btn sm ghost" type="button" id="rAgain">Check again</button>${p.hash ? `<button class="btn sm ghost" type="button" id="rCopy">Copy hash</button>` : ''}<a class="btn sm ghost" href="https://solscan.io/account/${encodeURIComponent(p.program)}" target="_blank" rel="noopener">Solscan</a></div>`;
  if (p.hash) { const el = $('#rHash'); const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / 700); el.textContent = [...p.hash].map((c, i) => i / 64 < k ? c : HEXC[Math.random() * 16 | 0]).join(''); if (k < 1 && !RM) requestAnimationFrame(step); else el.textContent = p.hash; }; requestAnimationFrame(step); }
  const sb = $('#rSeal'); if (sb) sb.addEventListener('click', () => { seals.put(p.program, { hash: p.hash, slot: p.lastDeploySlot, authority: p.authority, name: NAMES[p.program] || (s && s.name) || '', sealedAt: Math.floor(Date.now() / 1000), size: p.size }); renderMine(); renderBoard(false); renderResult(p); });
  $('#rAgain').addEventListener('click', () => check(p.program));
  const cp = $('#rCopy'); if (cp) cp.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(p.hash); cp.textContent = 'copied'; setTimeout(() => cp.textContent = 'Copy hash', 1300); });
}
async function check(id) {
  id = (id || '').trim(); const r = $('#result'); if (!id) return;
  $('#checkIn').value = id; r.hidden = false; r.classList.remove('void');
  r.innerHTML = `<p class="load"><i></i>reading the program from Solana and hashing its code…</p>`;
  try { const p = await api('/api/seal?program=' + encodeURIComponent(id), 45000); renderResult(p); }
  catch (e) { r.innerHTML = `<p class="errbox">${esc(e.message)}</p>`; }
}
function renderMine() {
  const el = $('#mineRows'); const m = seals.all(); const ids = Object.keys(m);
  if (!ids.length) { el.innerHTML = `<p class="empty mono">None yet.</p>`; return; }
  el.innerHTML = ids.map(id => { const s = m[id]; const st = s.status === 'void' ? `<span class="bad-t">VOID</span>` : s.status === 'key' ? `<span class="bad-t">KEY CHANGED</span>` : `<span class="ok-t">INTACT</span>`;
    return `<div class="mrow"><div><b>${esc(s.name || short(id, 6))}</b><small>${esc(id)} · sealed ${dstr(s.sealedAt)} · ${esc(s.hash.slice(0, 16))}…</small></div>${st}<div><button type="button" data-open="${id}">Open</button><button type="button" data-del="${id}">Remove</button></div></div>`; }).join('');
}
async function watchMine() {
  const go = async () => {
    const m = seals.all(); const ids = Object.keys(m);
    if (vis() && ids.length) {
      for (const id of ids) { try { const p = await api('/api/seal?program=' + encodeURIComponent(id) + '&head=1', 15000); const s = seals.get(id); if (!s) continue;
        s.status = (p.lastDeploySlot && s.slot && p.lastDeploySlot !== s.slot) ? 'void' : (s.authority !== undefined && p.authority !== s.authority && p.upgradeable !== undefined && s.authority !== null && p.authority !== s.authority ? 'key' : 'ok');
        seals.put(id, s); } catch (e) { } }
      $('#mineUpd').textContent = 're-checked ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      renderMine(); renderBoard(false);
    }
    setTimeout(go, 45000);
  };
  setTimeout(go, 4000);
}
function checkUI() {
  $('#checkForm').addEventListener('submit', e => { e.preventDefault(); check($('#checkIn').value); });
  $$('.quick button').forEach(b => b.addEventListener('click', () => { NAMES[b.dataset.p] = NAMES[b.dataset.p] || b.textContent; check(b.dataset.p); }));
  $('#mineRows').addEventListener('click', e => { const o = e.target.closest('[data-open]'), d = e.target.closest('[data-del]');
    if (o) { check(o.dataset.open); $('#result').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' }); }
    if (d) { seals.del(d.dataset.del); renderMine(); renderBoard(false); } });
  $('#boardRows').addEventListener('click', async e => { const b = e.target.closest('[data-seal]'); if (!b) return; NAMES[b.dataset.seal] = b.dataset.name; try { await sealProgram(b.dataset.seal, b.dataset.name, b); } catch (err) { } });
  $('#filters').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; FILTER = c.dataset.f; $$('.chip').forEach(x => x.classList.toggle('on', x === c)); renderBoard(true); });
  const ids = { 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4': 'Jupiter v6', '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P': 'pump.fun', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA': 'SPL Token' }; Object.assign(NAMES, ids);
  renderMine(); watchMine();
}

/* ---------- 05: the open API, live ---------- */
function apiUI() {
  const out = $('#termOut'), url = $('#termUrl'); let ep = $('.ep.on').dataset.ep; let typing = 0;
  const show = () => { url.textContent = 'curl ' + location.origin + ep; };
  show();
  $$('.ep').forEach(b => b.addEventListener('click', () => { $$('.ep').forEach(x => x.classList.toggle('on', x === b)); ep = b.dataset.ep; show(); }));
  const color = s => esc(s).replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="k">$1</span>$2').replace(/:\s(&quot;.*?&quot;)/g, ': <span class="s">$1</span>').replace(/:\s(-?\d+(\.\d+)?|true|false|null)/g, ': <span class="n">$1</span>');
  $('#termRun').addEventListener('click', async () => {
    const my = ++typing; out.innerHTML = `<span class="s">$ curl ${esc(location.origin + ep)}</span>\n<span class="caret"></span>`; const t0 = performance.now();
    let text; try { const j = await api(ep, 45000); text = JSON.stringify(j.programs ? Object.assign({}, j, { programs: j.programs.slice(0, 3).concat(j.programs.length > 3 ? [`… ${j.programs.length - 3} more`] : []) }) : j, null, 2); }
    catch (e) { text = JSON.stringify({ error: e.message }, null, 2); }
    const ms = Math.round(performance.now() - t0); const head = `<span class="s">$ curl ${esc(location.origin + ep)}</span>\n<span class="s"># ${ms} ms</span>\n`;
    if (RM) { out.innerHTML = head + color(text); return; }
    let i = 0; const step = () => { if (my !== typing) return; i = Math.min(text.length, i + 18); out.innerHTML = head + color(text.slice(0, i)) + (i < text.length ? '<span class="caret"></span>' : ''); if (i < text.length) requestAnimationFrame(step); };
    step();
  });
}

/* ---------- hash trail behind the pointer ---------- */
function trail() {
  const cv = $('#trail'); if (!cv) return; if (RM || !matchMedia('(pointer:fine)').matches) { cv.remove(); return; }
  const c = cv.getContext('2d'); const dpr = Math.min(devicePixelRatio || 1, 2); let W, H;
  const size = () => { W = cv.width = innerWidth * dpr | 0; H = cv.height = innerHeight * dpr | 0; }; size(); addEventListener('resize', size);
  const P = []; let lx = -1, ly = -1, on = false;
  const loop = now => { c.clearRect(0, 0, W, H); c.font = `500 ${11 * dpr}px PM, monospace`; c.textBaseline = 'middle'; c.textAlign = 'center';
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i], a = 1 - (now - p.t) / 950; if (a <= 0) { P.splice(i, 1); continue; } c.globalAlpha = a * (p.red ? 1 : .5); c.fillStyle = p.red ? '#ff3e32' : '#e6e3dc'; c.fillText(p.ch, p.x, p.y + (1 - a) * 12 * dpr); }
    c.globalAlpha = 1; if (P.length) requestAnimationFrame(loop); else { on = false; c.clearRect(0, 0, W, H); } };
  addEventListener('pointermove', e => { const x = e.clientX * dpr, y = e.clientY * dpr; if (lx < 0) { lx = x; ly = y; return; } const d = Math.hypot(x - lx, y - ly), st = 15 * dpr; if (d < st) return;
    const n = Math.min(5, d / st | 0); for (let i = 1; i <= n; i++) P.push({ x: lx + (x - lx) * i / n, y: ly + (y - ly) * i / n, t: performance.now(), ch: HEXC[Math.random() * 16 | 0], red: Math.random() < .07 });
    lx = x; ly = y; if (P.length > 160) P.splice(0, P.length - 160); if (!on) { on = true; requestAnimationFrame(loop); } }, { passive: true });
}

/* ---------- HUD clock ---------- */
function hud() { const el = $('#hudClock'); if (!el) return; const tick = () => { el.textContent = new Date().toISOString().slice(11, 19) + ' UTC'; }; tick(); setInterval(tick, 1000); }

function scrambleTo(el, s, ms = 700) { const t0 = performance.now(); const step = now => { const k = Math.min(1, (now - t0) / ms); el.textContent = [...s].map((c, i) => i / s.length < k ? c : HEXC[Math.random() * 16 | 0]).join(''); if (k < 1 && !RM) requestAnimationFrame(step); else el.textContent = s; }; requestAnimationFrame(step); }

/* ---------- 02: anatomy, filled from a live read of Jupiter v6 ---------- */
function anatomy() {
  const el = $('#anat'); if (!el) return; let started = false;
  const io = new IntersectionObserver(async es => {
    if (!es[0].isIntersecting || started) return; started = true; io.disconnect();
    const nodes = $$('.an-node', el); let i = 0;
    if (!RM) setInterval(() => { if (!vis()) return; nodes.forEach((n, k) => n.classList.toggle('hot', k === i)); i = (i + 1) % (nodes.length + 2); }, 620);
    try {
      const p = await api('/api/seal?program=JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', 45000);
      $('#anProg').textContent = short(p.program, 5);
      $('#anPd').textContent = 'slot ' + fmt(p.lastDeploySlot) + ' · key ' + short(p.authority, 4);
      $('#anBytes').innerHTML = '<b>7f 45 4c 46</b> 02 01 01 00<br>elf header, then code'; // every sBPF program starts with this ELF header
      $('#anSize').textContent = kb(p.size) + ' of code';
      scrambleTo($('#anH'), p.hash || '—', 1100); $('#anSealT').textContent = 'SEALED';
    } catch (e) { $('#anH').textContent = 'chain busy'; }
  }, { threshold: .2 });
  io.observe(el);
}

/* ---------- 03: who holds the keys (live from the watch list) ---------- */
let KEYS = null;
function buildKeys() {
  if (!BOARD) return; const cv = $('#keysCv'), tip = $('#keysTip'); if (!cv) return;
  const ok = BOARD.programs.filter(p => !p.error); const groups = {}; const frozen = [];
  for (const p of ok) { if (p.upgradeable && p.authority) (groups[p.authority] = groups[p.authority] || []).push(p); else frozen.push(p); }
  const keys = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);
  const np = keys.reduce((s, k) => s + k[1].length, 0);
  $('#keysCap').textContent = `${keys.length} keys can rewrite ${np} programs`;
  if (KEYS) { KEYS.keys = keys; KEYS.frozen = frozen; KEYS.layout(); return; }
  const G = KEYS = { keys, frozen, on: false, hover: null, nodes: [] }; const ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1, narrow = false;
  G.layout = () => {
    const r = cv.getBoundingClientRect(); if (!r.width) return; dpr = Math.min(devicePixelRatio || 1, 2); W = cv.width = r.width * dpr | 0; H = cv.height = r.height * dpr | 0; narrow = r.width < 720;
    const n = G.keys.length; const ccx = W * (narrow ? .5 : .43), ccy = H * (narrow ? .42 : .5), RX = W * (narrow ? .3 : .29), RY = H * (narrow ? .28 : .32);
    G.nodes = G.keys.map(([k, ps], i) => { const a = -Math.PI / 2 + (i + .5) / n * Math.PI * 2; return { k, ps, x: ccx + Math.cos(a) * RX, y: ccy + Math.sin(a) * RY, r: (5 + ps.length * 2) * dpr, ph: i * 1.7 }; });
    G.center = { x: ccx, y: ccy, rx: RX, ry: RY }; G.fz = { x: narrow ? W * .5 : W * .87, y: narrow ? H * .9 : H * .5, ps: G.frozen };
  };
  G.layout(); addEventListener('resize', () => G.layout());
  const pick = e => {
    const r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr; let hit = null;
    for (const n of G.nodes) if (Math.hypot(x - n.x, y - n.y) < n.r + 34 * dpr) hit = n;
    G.hover = hit;
    if (hit) { tip.hidden = false; tip.innerHTML = `<b>KEY ${esc(short(hit.k, 6))}</b>can rewrite ${hit.ps.map(p => esc(p.name)).join(', ')}`; tip.style.left = Math.max(8, Math.min(r.width - 290, e.clientX - r.left + 16)) + 'px'; tip.style.top = (e.clientY - r.top + 16) + 'px'; }
    else tip.hidden = true;
  };
  cv.addEventListener('pointermove', pick); cv.addEventListener('pointerdown', pick);
  cv.addEventListener('pointerleave', () => { G.hover = null; tip.hidden = true; });
  const draw = now => {
    if (!G.on) return; requestAnimationFrame(draw); if (!vis() || !W) return; const t = now / 1000;
    ctx.clearRect(0, 0, W, H); ctx.textBaseline = 'middle';
    // the ring the keys sit on, and the void in the middle
    ctx.strokeStyle = '#161614'; ctx.lineWidth = dpr; ctx.setLineDash([3 * dpr, 6 * dpr]); ctx.beginPath(); ctx.ellipse(G.center.x, G.center.y, G.center.rx, G.center.ry, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    const vr = 18 * dpr * (1 + Math.sin(t * 1.3) * .06); ctx.fillStyle = '#000'; ctx.strokeStyle = '#2c2b28'; ctx.beginPath(); ctx.arc(G.center.x, G.center.y, vr, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `500 ${9.5 * dpr}px PM, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = '#3a3834'; ctx.fillText('VOID', G.center.x, G.center.y);
    for (const n of G.nodes) {
      const hot = G.hover === n, dim = G.hover && !hot; const orb = (narrow ? 38 : 50) * dpr + n.ps.length * 7 * dpr;
      ctx.strokeStyle = hot ? '#ff3e3233' : '#100f0e'; ctx.beginPath(); ctx.moveTo(G.center.x, G.center.y); ctx.lineTo(n.x, n.y); ctx.stroke();
      n.ps.forEach((p, j) => {
        const a = j / n.ps.length * Math.PI * 2 + t * .12 + n.ph; const px = n.x + Math.cos(a) * orb, py = n.y + Math.sin(a) * orb * .8;
        ctx.strokeStyle = hot ? '#ff3e3299' : dim ? '#141312' : '#2a2926'; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(n.x, n.y); ctx.lineTo(px, py); ctx.stroke();
        const f = (t * .45 + j * .23 + n.ph) % 1; ctx.fillStyle = dim ? '#3a1210' : '#ff3e32'; ctx.fillRect(n.x + (px - n.x) * f - 1.5 * dpr, n.y + (py - n.y) * f - 1.5 * dpr, 3 * dpr, 3 * dpr);
        ctx.fillStyle = dim ? '#3a3834' : '#f3f1ec'; ctx.fillRect(px - 3 * dpr, py - 3 * dpr, 6 * dpr, 6 * dpr);
        if (!narrow || hot) { ctx.font = `500 ${10.5 * dpr}px PM, monospace`; const right = Math.cos(a) >= 0; ctx.textAlign = right ? 'left' : 'right'; ctx.fillStyle = dim ? '#3a3834' : '#bdb8ae'; ctx.fillText(p.name, px + (right ? 10 : -10) * dpr, py); }
      });
      const br = n.r * (1 + Math.sin(t * 2.2 + n.ph) * .1);
      ctx.fillStyle = dim ? '#4a1612' : '#ff3e32'; ctx.beginPath(); ctx.arc(n.x, n.y, br, 0, 7); ctx.fill();
      ctx.strokeStyle = dim ? '#2a0f0d' : '#ff3e3244'; ctx.beginPath(); ctx.arc(n.x, n.y, br + 6 * dpr + Math.sin(t * 2.2 + n.ph) * 2 * dpr, 0, 7); ctx.stroke();
      if (!narrow || hot) { ctx.font = `500 ${9.5 * dpr}px PM, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = dim ? '#3a1210' : '#ff8a80'; ctx.fillText('KEY ' + short(n.k, 4), n.x, n.y + br + 14 * dpr); }
    }
    // frozen: no key, nothing can reach them
    const fz = G.fz; ctx.font = `500 ${9.5 * dpr}px PM, monospace`; ctx.textAlign = 'center'; ctx.fillStyle = '#6f6b64'; ctx.fillText('FROZEN · NO KEY', fz.x, fz.y - (narrow ? 34 : 70) * dpr);
    fz.ps.forEach((p, j) => {
      const cols = narrow ? fz.ps.length : 1; const px = narrow ? fz.x + (j - (fz.ps.length - 1) / 2) * 92 * dpr : fz.x, py = narrow ? fz.y : fz.y - 40 * dpr + j * 34 * dpr;
      ctx.strokeStyle = '#d9d4c9'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(px, py, 5 * dpr, 0, 7); ctx.stroke();
      ctx.fillStyle = '#8a867e'; ctx.textAlign = narrow ? 'center' : 'left'; ctx.fillText(p.name, narrow ? px : px + 12 * dpr, narrow ? py + 16 * dpr : py);
    });
  };
  new IntersectionObserver(es => es.forEach(e => { const was = G.on; G.on = e.isIntersecting; if (G.on && !was) { G.layout(); requestAnimationFrame(draw); } })).observe(cv);
}

/* ---------- 04: last rewritten, on a log time axis ---------- */
function buildTimeline() {
  if (!BOARD) return; const dots = $('#tlDots'), ticks = $('#tlTicks'); if (!dots) return;
  const now = Date.now() / 1000; const ok = BOARD.programs.filter(p => !p.error && p.lastDeployTime);
  if (!ok.length) return;
  const ages = ok.map(p => Math.max(3600, now - p.lastDeployTime));
  const minL = Math.log(3600), maxL = Math.log(Math.max(86400 * 400, ...ages) * 1.25);
  const X = a => 3 + (Math.log(Math.max(3600, a)) - minL) / (maxL - minL) * 92;
  ticks.innerHTML = [[3600, '1 h'], [86400, '1 d'], [604800, '1 w'], [2592000, '1 mo'], [15552000, '6 mo'], [31536000, '1 y'], [63072000, '2 y'], [94608000, '3 y']].filter(([a]) => Math.log(a) < maxL).map(([a, l]) => `<div class="tl-tick" style="left:${X(a)}%"><span>${l}</span></div>`).join('');
  const sorted = ok.map((p, i) => ({ p, x: X(ages[i]) })).sort((a, b) => a.x - b.x);
  const CW = Math.max(860, $('#tl').clientWidth); const AX = 190, LH = 36, LV = 4;
  const used = [[], []].map(() => Array.from({ length: LV }, () => [])); // [side][level] -> [[x0,x1]]
  const html = sorted.map((o, i) => {
    const px = o.x / 100 * CW, w = Math.max(84, o.p.name.length * 9.2) + 12, x0 = px - w / 2, x1 = px + w / 2;
    let best = null;
    for (let lev = 0; lev < LV && !best; lev++) for (const side of (i % 2 ? [1, 0] : [0, 1])) { if (!used[side][lev].some(([a, b]) => x0 < b && x1 > a)) { best = [side, lev]; break; } }
    if (!best) best = [i % 2, LV - 1];
    const [side, lev] = best; used[side][lev].push([x0, x1]);
    const up = side === 0, off = 28 + lev * LH, top = up ? AX - off - 32 : AX + off, cls = o.p.upgradeable ? 'up' : 'fr';
    return `<span class="tl-dot ${cls}" style="left:${o.x}%;transition-delay:${(.35 + i * .06).toFixed(2)}s;--h:${off - 8}px;--t:${up ? -(off - 2) : 8}px"></span><span class="tl-lab ${cls}" style="left:${o.x}%;top:${top}px;transition-delay:${(.6 + i * .06).toFixed(2)}s"><b>${esc(o.p.name)}</b>${ago(o.p.lastDeployTime)}</span>`;
  });
  dots.innerHTML = html.join('');
}

/* ---------- ekg: one blip per new slot the chain actually produced ---------- */
let EKGQ = [];
function ekgBeats(n) { const t0 = performance.now(); for (let i = 0; i < n; i++) EKGQ.push(t0 + i * (4800 / n)); }
function ekg() {
  const cv = $('#ekg'); if (!cv) return; const c = cv.getContext('2d'); let W, H, dpr; const pts = [];
  const size = () => { const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); W = cv.width = r.width * dpr | 0; H = cv.height = r.height * dpr | 0; pts.length = 0; for (let x = 0; x < W; x += 2 * dpr) pts.push(0); };
  size(); addEventListener('resize', size);
  let blip = -1, last = 0;
  const loop = now => { requestAnimationFrame(loop); if (!vis() || now - last < 16) return; last = now;
    if (EKGQ.length && now >= EKGQ[0]) { EKGQ.shift(); blip = 0; }
    let v = (Math.random() - .5) * .6;
    if (blip >= 0) { const shape = [0, -.15, .25, -1, 1, -.35, .15, 0]; v = shape[blip] * H * .36 + v; blip++; if (blip >= shape.length) blip = -1; }
    pts.push(v); pts.shift();
    c.clearRect(0, 0, W, H); const mid = H / 2;
    c.strokeStyle = '#141312'; c.lineWidth = dpr; c.beginPath(); c.moveTo(0, mid); c.lineTo(W, mid); c.stroke();
    const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, 'rgba(255,62,50,0)'); g.addColorStop(.75, 'rgba(255,62,50,.55)'); g.addColorStop(1, '#ff6b60');
    c.strokeStyle = g; c.lineWidth = 1.4 * dpr; c.beginPath(); pts.forEach((p, i) => { const x = i * 2 * dpr; i ? c.lineTo(x, mid + p) : c.moveTo(x, mid + p); }); c.stroke();
    c.fillStyle = '#ff3e32'; c.beginPath(); c.arc(W - 2 * dpr, mid + pts[pts.length - 1], 2.6 * dpr, 0, 7); c.fill();
  };
  requestAnimationFrame(loop);
}

/* ---------- spine: a crack grows down the page edge as you read ---------- */
function spine() {
  const sv = $('#spine'); if (!sv || RM || innerWidth < 1000) return;
  const bg = $('.bg', sv), fg = $('.fg', sv), dot = $('circle', sv);
  const build = () => { const H = innerHeight; let d = 'M11 0'; let y = 0; let x = 11; while (y < H) { y += 18 + Math.random() * 46; x = 4 + Math.random() * 14; d += ` L${x.toFixed(1)} ${Math.min(H, y).toFixed(1)}`; } bg.setAttribute('d', d); fg.setAttribute('d', d); sv.setAttribute('viewBox', `0 0 22 ${H}`); return fg.getTotalLength(); };
  let L = build(); addEventListener('resize', () => { L = build(); on(); });
  const on = () => { const h = document.documentElement.scrollHeight - innerHeight; const p = h > 0 ? scrollY / h : 0; fg.style.strokeDasharray = `${L} ${L}`; fg.style.strokeDashoffset = L * (1 - p); const pt = fg.getPointAtLength(L * p); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); };
  addEventListener('scroll', on, { passive: true }); on();
}

/* ---------- rift: VOID in hash glyphs, torn apart as you scroll ---------- */
async function rift() {
  const sec = $('#rift'), cv = $('#riftCv'); if (!sec || !cv) return; try { await document.fonts.load('800 200px NR'); } catch (e) { } const c = cv.getContext('2d'); let W, H, dpr, cells = [], crack = [], fs, cw, ch, on = false;
  const build = () => {
    const r = cv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, MOBILE ? 1.5 : 2); W = cv.width = r.width * dpr | 0; H = cv.height = r.height * dpr | 0;
    fs = (MOBILE ? 7 : 9.5) * dpr; cw = fs * .6; ch = fs * 1.15;
    const o = document.createElement('canvas'); o.width = W; o.height = H; const x = o.getContext('2d');
    const size = MOBILE ? Math.min(W * .3, H * .5) : Math.min(W * .27, H * .62); x.font = `800 ${size}px NR, serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText('VOID', W / 2, H / 2);
    const img = x.getImageData(0, 0, W, H).data; cells = [];
    // a jagged tear through the middle of the word
    crack = []; let yy = -10; while (yy < H + 20) { crack.push([W / 2 + (Math.random() - .5) * W * .05 + (yy / H - .5) * W * .04, yy]); yy += H * (.05 + Math.random() * .07); }
    const cx = y => { for (let i = 1; i < crack.length; i++) if (crack[i][1] >= y) { const [x0, y0] = crack[i - 1], [x1, y1] = crack[i]; return x0 + (x1 - x0) * (y - y0) / (y1 - y0); } return W / 2; };
    for (let y = 0; y < H; y += ch) for (let xx = 0; xx < W; xx += cw) { const a = img[((y + ch / 2 | 0) * W + (xx + cw / 2 | 0)) * 4 + 3]; if (a > 120) { const side = xx + cw / 2 < cx(y + ch / 2) ? -1 : 1; cells.push({ x: xx, y, side, b: .35 + .65 * (1 - y / H) * (.6 + Math.random() * .4), ch: HEXC[Math.random() * 16 | 0] }); } }
    sec.dataset.cx = 1; sec._cx = cx;
  };
  const draw = () => { if (!on) return; requestAnimationFrame(draw); if (!vis()) return;
    const r = sec.getBoundingClientRect(); const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    const e = p * p * (3 - 2 * p); const dx = e * W * .07, dy = e * H * .04;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.font = `500 ${fs}px PM, monospace`; c.textBaseline = 'top';
    for (let i = 0; i < 26; i++) { const q = cells[Math.random() * cells.length | 0]; if (q) q.ch = HEXC[Math.random() * 16 | 0]; }
    for (const q of cells) { const g = 242 * q.b | 0; c.fillStyle = `rgb(${g},${g * .985 | 0},${g * .955 | 0})`; c.fillText(q.ch, q.x + q.side * dx, q.y - q.side * dy * .5); }
    // the gap fills with red VOID as it opens
    if (e > .02) { c.fillStyle = '#ff3e32'; let k = 0; for (let y = 0; y < H; y += ch) { const x0 = sec._cx(y + ch / 2); const n = Math.floor((dx * 2) / cw * .6); for (let j = 0; j < n; j++) { if (Math.random() < .35) continue; c.fillText('VOID'[(k++ + (performance.now() / 160 | 0)) % 4], x0 - dx * .6 + j * cw, y); } } }
  };
  build(); addEventListener('resize', build);
  new IntersectionObserver(es => es.forEach(en => { const was = on; on = en.isIntersecting; if (on && !was) requestAnimationFrame(draw); })).observe(sec);
}

/* ---------- boot ---------- */
async function boot() {
  splitWords(); chrome(); rain(); trail(); observe(); band(); swapDemo(); lab(); checkUI(); apiUI(); anatomy(); hud(); ekg(); spine();
  board(); setInterval(() => vis() && board(), 60000); slotLoop();
  let data = null; try { data = await (await fetch('/assets/data/mask.json')).json(); } catch (e) { }
  if (document.fonts && document.fonts.load) { try { await document.fonts.load('500 12px PM'); } catch (e) { } }
  if (data) {
    const hero = new Mask($('#maskCv'), data, { fill: .94 }); hero.start();
    const end = new Mask($('#endCv'), data, { fill: .9, alpha: .55, cursor: false, flicker: 10 });
    new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? end.start() : end.stop())).observe($('#endCv'));
    intro(hero, () => { heroIn(); $('.hero-art').classList.add('scan'); });
    rift();
  } else { const b = $('#intro'); if (b) b.remove(); heroIn(); rift(); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
