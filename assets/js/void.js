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

/* ---------- intro: hash rain gathers into the mask, then it cracks ---------- */
function intro(data, done) {
  const box = $('#intro'), cv = $('#introCv');
  const forced = /[?&]intro/.test(location.search);
  let seen = false; try { seen = sessionStorage.getItem('void:intro') === '1'; } catch (e) { }
  if (RM || (seen && !forced)) { box.remove(); done(); return; }
  try { sessionStorage.setItem('void:intro', '1'); } catch (e) { }
  document.body.classList.add('lock');
  const ctx = cv.getContext('2d'); const dpr = Math.min(devicePixelRatio || 1, MOBILE ? 1.25 : 1.75);
  const W = cv.width = innerWidth * dpr | 0, H = cv.height = innerHeight * dpr | 0;
  const m = new Mask(document.createElement('canvas'), data, { cursor: false });
  const fill = MOBILE ? .78 : .82;
  const fs = Math.min((W * fill) / (m.cols * .6), (H * fill) / (m.rows * 1.18)); const cw = fs * .6, ch = fs * 1.18;
  const ox = (W - m.cols * cw) / 2, oy = (H - m.rows * ch) / 2;
  const step = MOBILE ? 2 : 1;
  const parts = m.cells.filter((x, i) => x.red || i % step === 0).map(x => ({ x, tx: ox + x.c * cw, ty: oy + x.r * ch, sx: Math.random() * W, sy: -Math.random() * H * .9 - 20, del: (x.r / m.rows) * .55 + Math.random() * .25 }));
  const pal = m.pal; const font = `500 ${fs.toFixed(2)}px PM, ui-monospace, monospace`;
  const T0 = performance.now(); let end = false;
  const ease = k => 1 - Math.pow(1 - k, 4);
  const finish = () => { if (end) return; end = true; box.classList.add('out'); document.body.classList.remove('lock'); done(); setTimeout(() => box.remove(), 800); };
  $('.skip', box).addEventListener('click', finish); addEventListener('keydown', finish, { once: true });
  const draw = (now) => {
    if (end) return;
    const t = (now - T0) / 1000;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.font = font; ctx.textBaseline = 'top';
    const fly = Math.min(1, Math.max(0, (t - .25) / 1.75));
    for (const p of parts) {
      if (p.x.red) continue;
      const k = Math.min(1, Math.max(0, (fly - p.del * .5) / .55)); const e = ease(k);
      const x = p.sx + (p.tx - p.sx) * e, y = p.sy + (p.ty - p.sy) * e + (1 - e) * (t * 260 * dpr % (H * 1.2));
      const lit = k >= 1 ? pal[p.x.b] : pal[Math.max(2, Math.min(9, (p.x.b * .6 + 3) | 0))];
      ctx.fillStyle = lit; ctx.fillText(k >= 1 ? p.x.ch : HEXC[Math.random() * 16 | 0], x, y);
    }
    // the crack opens top to bottom
    const crack = Math.max(0, (t - 2.05) / .75);
    if (crack > 0) {
      const n = Math.min(m.reds.length, Math.floor(crack * m.reds.length));
      for (let i = 0; i < n; i++) { const x = m.reds[i]; const X = ox + x.c * cw, Y = oy + x.r * ch; ctx.fillStyle = '#000'; ctx.fillRect(X - 1, Y, cw + 2, ch); ctx.fillStyle = i > n - 6 ? '#fff' : '#ff3e32'; ctx.fillText('VOID'[i % 4], X, Y); }
    }
    if (t > 3.35) { finish(); return; }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

/* ---------- small motion helpers ---------- */
function splitWords() {
  for (const el of $$('[data-words]')) {
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map((w, i) => `<span class="w"><span style="transition-delay:${i * 70}ms">${esc(w)}</span></span>`).join(' ');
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
  for (const el of $$('.rv,[data-words],[data-decrypt]')) if (!el.closest('.hero')) io.observe(el);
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
}

/* ---------- 03: the watch list ---------- */
let BOARD = null, FILTER = 'all';
async function board() {
  const rowsEl = $('#boardRows'), upd = $('#boardUpd');
  try {
    const b = await api('/api/board', 40000); const first = !BOARD; BOARD = b; upd.textContent = 'read from mainnet at slot ' + fmt(b.slot);
    renderBoard(first); stats();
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
  const go = async () => { if (vis()) { try { const s = await api('/api/slot', 8000); countTo(el, s.slot, 1200); } catch (e) { } } setTimeout(go, 5000); };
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
  if (!ids.length) { el.innerHTML = `<p class="empty mono">No seals yet. Check a program and press Seal.</p>`; return; }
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

/* ---------- boot ---------- */
async function boot() {
  splitWords(); chrome(); rain(); observe(); band(); swapDemo(); lab(); checkUI(); apiUI();
  board(); setInterval(() => vis() && board(), 60000); slotLoop();
  let data = null; try { data = await (await fetch('/assets/data/mask.json')).json(); } catch (e) { }
  const startHero = () => { heroIn(); if (data) { const m = new Mask($('#maskCv'), data, { fill: .94 }); m.start(); const end = new Mask($('#endCv'), data, { fill: .9, alpha: .55, cursor: false, flicker: 10 }); const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? end.start() : end.stop())); io.observe($('#endCv')); } };
  if (data) { if (document.fonts && document.fonts.load) { try { await document.fonts.load('500 12px PM'); } catch (e) { } } intro(data, startHero); }
  else { const b = $('#intro'); if (b) b.remove(); startHero(); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
