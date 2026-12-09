// VOID shared helpers: Solana RPC with fallback, program reading, code hashing.
const crypto = require('crypto');

const RPCS = [process.env.RPC_URL, 'https://solana-rpc.publicnode.com', 'https://api.mainnet-beta.solana.com'].filter(Boolean);
const UPGRADEABLE = 'BPFLoaderUpgradeab1e11111111111111111111111';
const LOADER2 = 'BPFLoader2111111111111111111111111111111111';
const LOADER1 = 'BPFLoader1111111111111111111111111111111111';
const LOADER4 = 'LoaderV411111111111111111111111111111111111';
const NATIVE = 'NativeLoader1111111111111111111111111111111';
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function b58enc(buf) {
  const bytes = [...buf]; let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const digits = [];
  for (const b of bytes) {
    let carry = b;
    for (let j = 0; j < digits.length; j++) { carry += digits[j] << 8; digits[j] = carry % 58; carry = (carry / 58) | 0; }
    while (carry) { digits.push(carry % 58); carry = (carry / 58) | 0; }
  }
  return '1'.repeat(zeros) + digits.reverse().map(d => B58[d]).join('');
}
function isAddr(s) {
  if (typeof s !== 'string' || s.length < 32 || s.length > 44) return false;
  for (const c of s) if (!B58.includes(c)) return false;
  return true;
}
function httpErr(status, msg) { const e = new Error(msg); e.status = status; return e; }

async function rpc(method, params, timeoutMs = 15000) {
  let last;
  for (const url of RPCS) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: ctl.signal });
      if (!r.ok) { last = new Error('rpc ' + r.status); continue; }
      const j = await r.json();
      if (j.error) { last = new Error(j.error.message || 'rpc error'); last.rpc = true; if (/rate|limit|busy|unavailable|timeout/i.test(last.message)) continue; throw last; }
      return j.result;
    } catch (e) { last = e; if (e.rpc) throw e; }
    finally { clearTimeout(t); }
  }
  throw last || new Error('rpc failed');
}

// sha256 of the executable bytes with trailing zero padding removed (the same convention as solana-verify)
function codeHash(buf) {
  let end = buf.length;
  while (end > 0 && buf[end - 1] === 0) end--;
  return crypto.createHash('sha256').update(buf.subarray(0, end)).digest('hex');
}

function loaderName(owner) {
  return owner === UPGRADEABLE ? 'upgradeable' : owner === LOADER2 ? 'loader v2 (immutable)' : owner === LOADER1 ? 'loader v1 (immutable)' : owner === LOADER4 ? 'loader v4' : owner === NATIVE ? 'native' : owner;
}

// head = true reads only the 45-byte header of the program data (deploy slot + authority), no hash
async function readProgram(id, head) {
  if (!isAddr(id)) throw httpErr(400, 'That is not a Solana address.');
  const acc = await rpc('getAccountInfo', [id, { encoding: 'base64', commitment: 'confirmed' }]);
  const v = acc && acc.value; const now = acc && acc.context ? acc.context.slot : null;
  if (!v) throw httpErr(404, 'No account lives at this address.');
  const owner = v.owner;
  const out = { program: id, loader: loaderName(owner), slot: now, upgradeable: false, authority: null, programData: null, lastDeploySlot: null, size: null, hash: null };
  const data = Buffer.from(v.data[0], 'base64');
  if (owner === UPGRADEABLE) {
    const tag = data.length >= 4 ? data.readUInt32LE(0) : -1;
    if (tag !== 2) throw httpErr(422, tag === 3 ? 'This is a program data account. Paste the program address instead.' : 'This account is not a program.');
    out.programData = b58enc(data.subarray(4, 36));
    const opts = head ? { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 0, length: 45 } } : { encoding: 'base64', commitment: 'confirmed' };
    const pd = await rpc('getAccountInfo', [out.programData, opts], head ? 15000 : 25000);
    if (!pd || !pd.value) { out.closed = true; return out; }
    const d = Buffer.from(pd.value.data[0], 'base64');
    out.lastDeploySlot = Number(d.readBigUInt64LE(4));
    out.authority = d[12] === 1 ? b58enc(d.subarray(13, 45)) : null;
    out.upgradeable = !!out.authority;
    out.size = typeof pd.value.space === 'number' ? pd.value.space : (head ? null : d.length);
    if (!head) { out.hash = codeHash(d.subarray(45)); out.size = d.length; }
  } else if (owner === LOADER2 || owner === LOADER1) {
    if (!v.executable) throw httpErr(422, 'This account is not a program.');
    out.size = data.length; out.hash = codeHash(data);
  } else if (owner === LOADER4) {
    out.lastDeploySlot = Number(data.readBigUInt64LE(0));
    const status = Number(data.readBigUInt64LE(40));
    out.authority = status === 2 ? null : b58enc(data.subarray(8, 40)); out.upgradeable = status !== 2;
    out.size = data.length; out.hash = codeHash(data.subarray(48));
  } else if (owner === NATIVE) {
    out.builtin = true;
  } else {
    throw httpErr(422, 'This account is not a program.');
  }
  return out;
}

// unix time of a slot; falls back to an estimate from the current slot (~0.4 s per slot), flagged as estimated
async function slotTime(slot, nowSlot) {
  for (const url of RPCS) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBlockTime', params: [slot] }), signal: ctl.signal });
      if (r.ok) { const j = await r.json(); if (typeof j.result === 'number') return { time: j.result, estimated: false }; }
    } catch (e) { } finally { clearTimeout(t); }
  }
  if (nowSlot) return { time: Math.round(Date.now() / 1000 - (nowSlot - slot) * 0.4), estimated: true };
  return { time: null, estimated: true };
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

function wrap(fn) {
  return async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    if (req.method !== 'GET') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'GET only' })); }
    try {
      const r = await fn(req);
      res.setHeader('Cache-Control', r.cache || 'no-store');
      res.statusCode = 200; res.end(JSON.stringify(r.body));
    } catch (e) {
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = e.status || 502;
      res.end(JSON.stringify({ error: e.status ? e.message : 'Solana RPC did not answer. Try again in a moment.' }));
    }
  };
}

module.exports = { rpc, readProgram, slotTime, pool, wrap, isAddr, codeHash, b58enc, httpErr };
