// PRETOKEN — the valuation engine.
//
// One sealed DefiLlama snapshot in, one auditable board out. The central
// refusal of this model is the flat multiple: "TVL x 0.25" pretends a risk
// curator stewarding other people's vaults, a permissioned RWA issuer and a
// perps exchange all convert a dollar of TVL into token value at the same
// rate. The snapshot itself disproves that — it carries well over a hundred protocols whose
// token already trades, with both TVL and market cap. So the multiple is
// *measured* from those live peers, category by category, then shrunk toward
// the global median when a category has few peers, and every adjustment after
// that is a named, printed factor a reader can dispute:
//
//   implied = TVL
//           x peer multiple   (median mcap/TVL of live tokens in the category,
//                              log-space, winsorised, shrunk by n/(n+6))
//           x capture         (how much of that TVL the protocol itself can
//                              plausibly monetise: curated AUM is not owned TVL)
//           x momentum        (7-day TVL change, winsorised to +/-35% and
//                              damped, so one incentive spike cannot buy rank)
//           x survival        (age since DefiLlama listed it; a protocol that
//                              kept its TVL for two years is a different asset
//                              from one listed last month)
//           x reach           (chains served, +1.5% each, capped)
//           x evidence        (1.00 for the house watchlist; 0.88 below the
//                              floor, where the snapshot cannot rule out an
//                              unrecorded parent protocol)
//
// The bear/bull band re-runs the same arithmetic at the peer set's 25th and
// 75th percentile multiples. It is a dispersion band, not a confidence
// interval, and the dashboard says so. A separate 0-100 "signal" scores how
// much a protocol *looks like* a future launch (age sweet spot, size,
// momentum, reach, category token propensity); it never touches the dollar
// figure, because "likely" and "valuable" are different questions and
// blending them hides both.
//
// Nothing here predicts an airdrop. DefiLlama recording no token is evidence,
// not proof, and every farm plan starts by verifying that on the protocol's
// own site.

export interface P {
  slug: string; name: string; category: string | null; chains: string[];
  tvl_usd: number; change_7d: number | null; mcap_usd: number | null;
  listed_at: string | null; gecko_id: string | null; symbol: string | null;
}
export interface Snapshot {
  as_of: string; source: string; floor_usd: number;
  protocols: P[]; watchlist: string[];
}

export const VERSION = 'pretoken-2.1';

/** Categories that are a wrapper, a bridge or an exchange, never a launch. */
const WRAPPER = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge',
  'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

export const recordsNoToken = (p: P): boolean =>
  p.gecko_id === null && p.symbol === null && p.mcap_usd === null;

/** Why a no-token protocol is still not a launch candidate, or null. */
export function exclusion(p: P): string | null {
  if (!recordsNoToken(p)) return 'token already trades';
  if (p.category !== null && WRAPPER.has(p.category)) return `${p.category} — a wrapper or bridge, not a launch`;
  if (VERSIONED.test(p.name)) return 'versioned pool of another protocol';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped/staked product in the name';
  if (EXCHANGE.test(p.name)) return 'exchange product';
  return null;
}

/**
 * Economic capture: the share of reported TVL a category can plausibly turn
 * into its own fee base. A curator earns basis points on vaults that belong
 * to Morpho or Euler depositors and the same dollars are counted twice in
 * this snapshot; an RWA issuer's TVL is mostly the underlying T-bills; a
 * perps venue or lender owns its flow. Stated, not hidden — the method page
 * prints this table and the sensitivity slider moves it.
 */
export const CAPTURE: Record<string, number> = {
  'Risk Curators': 0.32, 'Onchain Capital Allocator': 0.52, 'RWA': 0.58,
  'Stablecoin Wrapper': 0.45, 'Anchor BTC': 0.5, 'Decentralized BTC': 0.55,
  'Staking Pool': 0.55, 'CeDeFi': 0.6, 'Payments': 0.7, 'Chain': 0.8,
  'Yield Aggregator': 0.7, 'Liquidity Manager': 0.65, 'CDP Manager': 0.6,
  'Governance Incentives': 0.6, 'Crypto Card Issuer': 0.65, 'Farm': 0.7,
};
const captureOf = (c: string | null): number => (c !== null && CAPTURE[c]) || 1;

/** How often a category historically ends up needing a token at all. */
const PROPENSITY: Record<string, number> = {
  'Derivatives': 92, 'Dexs': 88, 'Lending': 85, 'Prediction Market': 90,
  'Basis Trading': 84, 'Yield': 78, 'CDP': 76, 'Restaking': 82,
  'Collateral Markets': 84, 'Chain': 80, 'Onchain Capital Allocator': 66,
  'Risk Curators': 48, 'RWA': 42, 'Payments': 35, 'Insurance': 62,
  'CeDeFi': 40, 'Stablecoin Wrapper': 45, 'Staking Pool': 55,
};

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const r4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const quantile = (sorted: number[], q: number): number => {
  if (sorted.length === 0) return 0;
  const at = q * (sorted.length - 1), lo = Math.floor(at);
  return sorted[lo]! + (sorted[Math.min(lo + 1, sorted.length - 1)]! - sorted[lo]!) * (at - lo);
};

export function ageDays(asOf: string, listed: string | null): number | null {
  if (listed === null) return null;
  const d = (Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listed}T00:00:00Z`)) / 86400000;
  return Number.isFinite(d) ? Math.max(0, Math.floor(d)) : null;
}

export interface Peers { n: number; median: number; p25: number; p75: number; shrunk: number; names: string[] }

/**
 * Measure mcap/TVL from the snapshot's live tokens. Log space because
 * multiples are log-normal and one 40x outlier should not reprice a sector;
 * winsorised to [0.005, 6] for the same reason. A category with two peers is
 * mostly the global median wearing a costume, so shrink by n/(n+6).
 */
export function peerTable(s: Snapshot): { global: Peers; byCat: Map<string, Peers>; live: P[] } {
  const live = s.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX');
  const mult = (p: P): number => clamp(p.mcap_usd! / p.tvl_usd, 0.005, 6);
  const logs = (ps: P[]): number[] => ps.map((p) => Math.log(mult(p))).sort((a, b) => a - b);
  const g = logs(live);
  const gMed = Math.exp(quantile(g, 0.5));
  const make = (ps: P[]): Peers => {
    const l = logs(ps), med = Math.exp(quantile(l, 0.5)), w = ps.length / (ps.length + 6);
    return {
      n: ps.length, median: r4(med), p25: r4(Math.exp(quantile(l, 0.25))),
      p75: r4(Math.exp(quantile(l, 0.75))),
      shrunk: r4(Math.exp(w * Math.log(med) + (1 - w) * Math.log(gMed))),
      names: [...ps].sort((a, b) => b.mcap_usd! - a.mcap_usd!).slice(0, 5)
        .map((p) => `${p.name} ${mult(p).toFixed(2)}x`),
    };
  };
  const byCat = new Map<string, Peers>();
  for (const c of new Set(live.map((p) => p.category ?? '—'))) {
    const ps = live.filter((p) => (p.category ?? '—') === c);
    if (ps.length >= 2) byCat.set(c, make(ps));
  }
  return { global: { ...make(live), shrunk: r4(gMed) }, byCat, live };
}

export interface Factors {
  peer_multiple: number; peer_n: number; capture: number; momentum: number;
  survival: number; reach: number; evidence: number; growth_used_pct: number;
}

export function value(p: P, s: Snapshot, peers: Peers, verified: boolean, multiple = peers.shrunk): { usd: number; f: Factors; age: number | null } {
  const age = ageDays(s.as_of, p.listed_at);
  // Winsorise hard: this snapshot contains a +4,448% week. That is an
  // incentive programme switching on, not forty-four times the business.
  const g = p.change_7d === null ? 0 : clamp(p.change_7d, -35, 35);
  const f: Factors = {
    peer_multiple: multiple, peer_n: peers.n, capture: captureOf(p.category),
    momentum: r4(p.change_7d === null ? 0.97 : Math.exp(0.62 * Math.log1p(g / 100))),
    survival: r4(age === null ? 0.82 : 0.72 + 0.28 * (1 - Math.exp(-age / 540))),
    reach: r4(1 + Math.min(Math.max(p.chains.length - 1, 0), 9) * 0.015),
    evidence: verified ? 1 : 0.88, growth_used_pct: g,
  };
  const usd = Math.max(1, Math.round(p.tvl_usd * f.peer_multiple * f.capture *
    f.momentum * f.survival * f.reach * f.evidence));
  return { usd, f, age };
}

/** 0-100: does this look like something that will need a token? Not dollars. */
export function signal(p: P, age: number | null, verified: boolean): number {
  const size = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8, 0, 1 ) * 18;
  // Launches cluster after product-market fit and before the team gives up
  // on one: a bell around 18 months, not "older is better".
  const a = age ?? 365;
  const sweet = Math.exp(-((Math.log(Math.max(a, 20)) - Math.log(540)) ** 2) / 1.6) * 22;
  const mom = p.change_7d === null ? 6 : clamp(8 + clamp(p.change_7d, -35, 35) * 0.23, 0, 16);
  const reach = Math.min(p.chains.length, 10) * 0.8;
  const prop = ((p.category !== null && PROPENSITY[p.category]) || 68) * 0.28;
  return Math.round(clamp(size + sweet + mom + reach + prop + (verified ? 5 : 0), 1, 99));
}

/** Honest flags, derived from the record — the part aggregators leave out. */
export function flags(p: P, age: number | null, verified: boolean, peers: Peers): string[] {
  const out: string[] = [];
  if (!verified) out.push('Below the house floor: the snapshot cannot rule out an unrecorded parent protocol or token. Verify before depositing.');
  if (p.category === 'Risk Curators') out.push('Curated AUM, not owned TVL — these dollars also sit in the lending protocol underneath, and the curator earns basis points on them.');
  if (p.category === 'RWA') out.push('RWA issuance is often permissioned: expect KYC, jurisdiction limits and a team that may never want a retail token.');
  if (p.category === 'Chain' || p.category === 'Payments') out.push('Infrastructure with no recorded token can stay that way for years; usage may never convert into a claim.');
  if (age !== null && age < 120) out.push(`Listed only ${age} days before the snapshot — TVL this young is usually rented with incentives.`);
  if (age !== null && age > 1400) out.push('Running for years without a token: survival is real, but so is the possibility the team has decided against one.');
  if (age === null) out.push('DefiLlama records no listing date, so age is assumed, not measured.');
  if (p.change_7d !== null && p.change_7d < -12) out.push(`TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in the snapshot week — find out why before you farm the dip.`);
  if (p.change_7d !== null && Math.abs(p.change_7d) > 60) out.push(`A ${p.change_7d.toFixed(0)}% week is an incentive switch or a data change; the model winsorises it to 35%.`);
  if (p.chains.length === 1) out.push(`Single-chain (${p.chains[0]}): chain risk and protocol risk are the same position.`);
  if (peers.n < 4) out.push(`Only ${peers.n} live peers in this category, so the multiple is mostly the global median. Treat the band as wide.`);
  return out;
}

// ---------------------------------------------------------------- farm plans
const CHEAP = new Set(['Solana', 'Base', 'Arbitrum', 'Polygon', 'Optimism', 'Binance', 'Avalanche', 'Sui', 'Aptos', 'Stellar', 'Tron', 'Ink', 'Monad', 'Plasma', 'Hyperliquid L1', 'Berachain', 'Sonic', 'Flare', 'Sei', 'Linea', 'Mantle', 'Scroll', 'Unichain', 'Katana', 'Mezo', 'Citrea', 'Pharos', 'TAC', 'Hemi', 'BOB', 'Corn', 'Arc', 'Tempo', 'Fluent', 'Rayls', 'XRPL EVM', 'Etherlink', 'Plume Mainnet', 'Robinhood Chain', 'World Chain', 'BSquared', 'Babylon Genesis', 'CORE', 'Algorand', 'Noble', 'Bittensor', 'Starknet', 'zkSync Era', 'Sophon', 'Ripple', 'Morph', 'Stable', 'Citrea']);
export const gasOf = (chain: string): string => chain === 'Ethereum' ? '$4-18' : chain === 'Bitcoin' ? '$2-9' : CHEAP.has(chain) ? 'under $0.60' : '$0.50-3';
export const capitalOf = (p: P): number => p.tvl_usd >= 1e9 ? 400 : p.tvl_usd >= 2.5e8 ? 250 : p.tvl_usd >= 5e7 ? 150 : p.tvl_usd >= 1.5e7 ? 100 : 60;

/** The one action that actually registers, by what the protocol is. */
function coreAction(p: P, cap: number, chain: string): [string, string] {
  const c = p.category ?? '', n = p.name;
  if (c === 'Risk Curators') return [`Deposit $${cap} of USDC into a ${n}-curated vault on ${chain} — pick the vault from the curator's own page, not a search result, and note the vault address: your claim, if any, is on the curator, not the lender underneath.`, 'rebalance or top up the same vault'];
  if (c === 'Onchain Capital Allocator' || c === 'Yield Aggregator' || c === 'Farm') return [`Deposit $${cap} of USDC into ${n}'s flagship vault on ${chain} and keep the share token in the depositing wallet; moving shares to a cold wallet is how people lose points they already earned.`, 'add a small top-up or claim and restake yield'];
  if (c.includes('Lending') || c === 'Collateral Markets') return [`Supply $${cap} of a major asset on ${n} (${chain}), then borrow about 25% of it back in stablecoins and repay within the week — two-sided use is what separates a user from parked capital, and 25% keeps you far from liquidation.`, 'borrow and repay a small amount'];
  if (c === 'Derivatives' || c.includes('Perp')) return [`Deposit $${cap} USDC margin on ${n} and trade real, small, hedged size: volume and distinct trading days are the usual criteria, and a single oversized leveraged bet is how farming budgets die.`, 'place a few small maker orders on different days'];
  if (c === 'Dexs' || c === 'Liquidity Manager') return [`Swap on ${n} (${chain}) first, then LP $${cap} in its deepest stable or blue-chip pair; exotic pairs pay more points and take the principal with them.`, 'swap once and check the LP range still holds'];
  if (c === 'RWA') return [`Check eligibility before funding anything: ${n} may require KYC and exclude your jurisdiction. If you qualify, mint or buy $${cap} of its yield asset on ${chain} and hold it in the verified wallet.`, 'claim or compound the yield distribution'];
  if (c === 'Basis Trading' || c.includes('Stablecoin') || c === 'CDP' || c === 'CDP Manager') return [`Mint $${cap} of ${n}'s dollar on ${chain} through the protocol itself rather than buying it on a DEX, then stake or LP part of it — minters and holders are usually scored differently.`, 'mint or stake a small additional amount'];
  if (c === 'Prediction Market') return [`Fund $${cap} on ${n} and take small positions in several unrelated markets you actually have a view on; wash-trading your own orders is the fastest way to be filtered out.`, 'trade one new market'];
  if (c === 'Restaking' || c === 'Staking Pool' || c.includes('BTC')) return [`Stake or restake $${cap} through ${n} on ${chain} and read the unbonding period before you sign — that lockup, not the points rate, is the real price of this farm.`, 'delegate or restake rewards'];
  if (c === 'Chain' || c === 'Payments') return [`Bridge $${cap} to ${chain} through the official route and use ${n} for what it is for — several distinct apps, on several distinct days. One bridge transaction is the most common wasted farm in crypto.`, 'use a different app on the network'];
  if (c === 'Insurance') return [`Buy $${cap} of cover, or underwrite a pool, on ${n} (${chain}); read what the policy actually pays on, because here the product is the risk.`, 'renew or adjust the position'];
  if (c === 'Yield' || c === 'Leveraged Farming' || c === 'Indexes') return [`Deposit $${cap} into ${n}'s main strategy on ${chain} at the lowest leverage offered, and write down the exit condition before you enter.`, 'harvest and redeposit, or trim if the rate collapsed'];
  return [`Deposit $${cap} of USDC into ${n} on ${chain} through its official app and keep the receipt token in the same wallet.`, 'make one genuine additional transaction'];
}

/**
 * Seven steps, every one priced and timed. Step 1 is verification and step 7
 * is an exit rule, because a plan with no way out is not a plan. One wallet,
 * genuine use: sybil clusters are the first thing every allocation filters.
 */
export function farmSteps(p: P, age: number | null, verified: boolean): string[] {
  const chain = p.chains.find((c) => c !== 'Ethereum') ?? p.chains[0] ?? 'its main chain';
  const cap = capitalOf(p), gas = gasOf(chain);
  const [core, weekly] = coreAction(p, cap, chain);
  const hold = age === null ? 45 : age < 180 ? 75 : age < 700 ? 60 : 45;
  const share = (cap / p.tvl_usd * 1e6);
  return [
    `Verify first, fund second: open ${p.name}'s official site from its DefiLlama listing, confirm it still records no token${verified ? '' : ', no parent protocol and no points programme that already closed'}, and check for a points, season or testnet page. Cost: nothing. Time: 15 minutes.`,
    `Use one dedicated wallet you control, seed phrase offline, and farm as one genuine user — clusters of linked wallets are the first thing allocations filter, and they take the honest wallet down with them. Cost: ${gas} of gas to fund it on ${chain}. Time: 10 minutes.`,
    `${core} Cost: $${cap} of capital (about ${share < 0.1 ? share.toFixed(3) : share.toFixed(2)} parts per million of its TVL) plus ${gas} of gas. Time: 20 minutes.`,
    `Come back on different days: ${weekly} once a week, and vary the day. Distinct active days and distinct actions are what most criteria actually count. Cost: ${gas} a week. Time: 10 minutes a week.`,
    `Hold through at least ${hold} days and one full points season if one is running, without chasing every rate change; snapshot dates are rarely announced in advance. Cost: the $${cap} stays at protocol risk, so size it as money you can lose. Time: ${hold} days.`,
    `Keep a log — wallet, dates, amounts, transaction hashes, vault or pool addresses — and re-check the official channels monthly. Claim only from a link the protocol itself publishes; a claim never asks for your seed phrase or a payment. Cost: nothing. Time: 5 minutes a month.`,
    `Exit rule, decided now: unwind if TVL halves from the snapshot level, the team goes quiet for 60 days, an audit or exploit lands, or ${hold + 60} days pass with no token, points or communication. Cost: ${gas} to withdraw. Time: 15 minutes.`,
  ].map((s) => s.length > 600 ? `${s.slice(0, 596)}...` : s);
}

// ---------------------------------------------------------------- the board
export function buildAll(s: Snapshot) {
  const { global, byCat, live } = peerTable(s);
  const bySlug = new Map(s.protocols.map((p) => [p.slug, p]));
  const watch = new Set(s.watchlist);
  // The watchlist whole, plus every strict no-token protocol below the floor.
  // Above-floor protocols the house left out stay out: the snapshot has no
  // parentProtocol field, so their absence is itself the evidence.
  const chosen = new Map<string, P>();
  for (const slug of s.watchlist) { const p = bySlug.get(slug); if (p) chosen.set(slug, p); }
  for (const p of s.protocols) if (p.tvl_usd < s.floor_usd && exclusion(p) === null) chosen.set(p.slug, p);
  const leftOut = s.protocols.filter((p) => p.tvl_usd >= s.floor_usd && !watch.has(p.slug) && exclusion(p) === null);

  const scored = [...chosen.values()].map((p) => {
    const verified = watch.has(p.slug);
    const peers = (p.category !== null && byCat.get(p.category)) || { ...global, n: 0 };
    const base = value(p, s, peers, verified);
    const w = peers.n === 0 ? 1 : peers.n / (peers.n + 6); // fallback peers ARE the global set
    const shrink = (m: number): number => Math.exp(w * Math.log(Math.max(m, 1e-6)) + (1 - w) * Math.log(global.shrunk));
    return {
      p, verified, peers, age: base.age, f: base.f, usd: base.usd,
      // A two-peer category must not print a narrow band: thin sets borrow
      // the global dispersion instead of pretending to be precise.
      bear: value(p, s, peers, verified, r4(peers.n >= 4 ? shrink(peers.p25) : peers.shrunk * global.p25 / global.median)).usd,
      bull: value(p, s, peers, verified, r4(peers.n >= 4 ? shrink(peers.p75) : peers.shrunk * global.p75 / global.median)).usd,
      sig: signal(p, base.age, verified),
    };
  }).sort((a, b) => b.usd - a.usd || (a.p.slug < b.p.slug ? -1 : 1));

  const rows = scored.map((x, i) => ({
    rank: i + 1, slug: x.p.slug, name: x.p.name, category: x.p.category,
    chains: x.p.chains, tvl_usd: x.p.tvl_usd, change_7d: x.p.change_7d,
    mcap_usd: x.p.mcap_usd, listed_at: x.p.listed_at, gecko_id: x.p.gecko_id,
    symbol: x.p.symbol, token_status: 'records-no-token', tier: x.verified ? 'watchlist' : 'early',
    age_days: x.age, implied_value_usd: x.usd, bear_usd: Math.min(x.bear, x.usd),
    bull_usd: Math.max(x.bull, x.usd), signal: x.sig, capital_usd: capitalOf(x.p),
    factors: x.f, peers: { n: x.peers.n, median: x.peers.median, p25: x.peers.p25, p75: x.peers.p75, names: x.peers.names },
    flags: flags(x.p, x.age, x.verified, x.peers),
    farm_steps: farmSteps(x.p, x.age, x.verified),
  }));

  const excluded: Record<string, number> = {};
  for (const p of s.protocols) { const e = exclusion(p); if (e) excluded[e] = (excluded[e] ?? 0) + 1; }
  return {
    rows,
    data: {
      as_of: s.as_of, source: s.source, floor_usd: s.floor_usd, version: VERSION,
      scanned: s.protocols.length, watchlist: s.watchlist.length,
      left_out_above_floor: leftOut.map((p) => p.name), excluded,
      global: { n: global.n, median: global.median, p25: global.p25, p75: global.p75 },
      capture: CAPTURE,
      peer_rows: [...byCat.entries()].map(([c, v]) => ({ c, ...v })).sort((a, b) => b.n - a.n),
      rows,
      live: [...live].sort((a, b) => b.mcap_usd! - a.mcap_usd!).slice(0, 40).map((p) => ({
        slug: p.slug, name: p.name, category: p.category, chains: p.chains,
        tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d,
        symbol: p.symbol, multiple: r4(p.mcap_usd! / p.tvl_usd),
      })),
    },
  };
}

export function parseSnapshot(text: string): Snapshot {
  const o = JSON.parse(text) as Snapshot;
  if (!Array.isArray(o.protocols) || !Array.isArray(o.watchlist) || typeof o.as_of !== 'string')
    throw new Error('snapshot.json is not the sealed snapshot shape');
  return o;
}

/** The gate's rules, checked before a byte is written rather than after. */
export function boardIssue(rows: ReturnType<typeof buildAll>['rows'], s: Snapshot): string | null {
  if (rows.length < 100) return `only ${rows.length} rows`;
  const slugs = new Set(rows.map((r) => r.slug));
  const missing = s.watchlist.filter((x) => !slugs.has(x));
  if (missing.length) return `watchlist missing: ${missing.join(', ')}`;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1}`;
    if (i && r.implied_value_usd > rows[i - 1]!.implied_value_usd) return `value rises at ${r.slug}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `value ${r.slug}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `steps ${r.slug}`;
    for (const st of r.farm_steps) if (st.trim().length < 20 || st.trim().length > 600) return `step length ${r.slug}: ${st.length}`;
  }
  return null;
}
