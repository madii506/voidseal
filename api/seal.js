// GET /api/seal?program=<address>[&head=1]
// Reads a program on Solana mainnet and returns its seal: sha256 of the code, last deploy slot and time, upgrade authority.
const L = require('./_lib');
module.exports = L.wrap(async (req) => {
  const id = String((req.query && req.query.program) || '').trim();
  const head = req.query && req.query.head === '1';
  const p = await L.readProgram(id, head);
  if (p.lastDeploySlot) { const t = await L.slotTime(p.lastDeploySlot, p.slot); p.lastDeployTime = t.time; p.lastDeployTimeEstimated = t.estimated; }
  p.checkedAt = Math.floor(Date.now() / 1000);
  return { body: p, cache: head ? 's-maxage=5, stale-while-revalidate=30' : 's-maxage=20, stale-while-revalidate=120' };
});
