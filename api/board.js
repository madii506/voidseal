// GET /api/board : the watch list. Header reads only (deploy slot, authority, size); hashes come from /api/seal.
const L = require('./_lib');
const LIST = [
  ['Jupiter v6', 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', 'swap router'],
  ['Raydium AMM v4', '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8', 'amm'],
  ['Raydium CLMM', 'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK', 'amm'],
  ['Raydium CPMM', 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C', 'amm'],
  ['Orca Whirlpools', 'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc', 'amm'],
  ['Meteora DLMM', 'LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo', 'amm'],
  ['pump.fun', '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', 'launchpad'],
  ['PumpSwap', 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', 'amm'],
  ['Drift v2', 'dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH', 'perps'],
  ['Kamino Lend', 'KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD', 'lending'],
  ['marginfi v2', 'MFv2hWf31Z9kbCa1snEPYctwafyhdvnV7FZnsebVacA', 'lending'],
  ['Marinade', 'MarBmsSgKXdrN1egZf5sqe1TMai9K1rChYNDJgjq7aD', 'staking'],
  ['Squads v4', 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf', 'multisig'],
  ['Token Metadata', 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s', 'nft'],
  ['Token-2022', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', 'token'],
  ['SPL Token', 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'token'],
];
module.exports = L.wrap(async () => {
  const rows = await L.pool(LIST, 4, async ([name, id, kind]) => {
    try {
      const p = await L.readProgram(id, true);
      if (p.lastDeploySlot) { const t = await L.slotTime(p.lastDeploySlot, p.slot); p.lastDeployTime = t.time; p.lastDeployTimeEstimated = t.estimated; }
      return Object.assign({ name, kind }, p, { hash: undefined });
    } catch (e) { return { name, kind, program: id, error: e.status ? e.message : 'read failed' }; }
  });
  const slot = Math.max(0, ...rows.map(r => r.slot || 0));
  return { body: { slot, at: Math.floor(Date.now() / 1000), programs: rows }, cache: 's-maxage=30, stale-while-revalidate=300' };
});
