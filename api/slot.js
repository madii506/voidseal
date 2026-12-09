// GET /api/slot : the current confirmed slot on Solana mainnet
const L = require('./_lib');
module.exports = L.wrap(async () => {
  const slot = await L.rpc('getSlot', [{ commitment: 'confirmed' }], 6000);
  return { body: { slot, at: Date.now() }, cache: 's-maxage=1, stale-while-revalidate=4' };
});
