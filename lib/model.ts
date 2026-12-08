// Token Launch Radar — valuation model.
//
// The snapshot carries no ranking and no implied value; this module derives both from the
// snapshot's own figures only. Method, in one line per protocol:
//
//   implied = TVL x category multiple x momentum x tenure x breadth x (1 - risk discount)
//
// The category multiple is not invented: it is the median market-cap / TVL ratio of the
// protocols in the same category whose token already trades in this snapshot, shrunk toward
// the global median when a category has few traded comps. Momentum reads the 7-day TVL
// change, tenure reads how long the protocol has run while recording no token, breadth
// counts its chains, and the risk discount prices volatility, youth and single-chain
// concentration. Live-token protocols are the comps, never board rows: the board is only
// protocols that record no token, with wrapped / staked / bridged products and exchange
// balance sheets set aside by the same exclusions the house watchlist rule uses.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface CompStat {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  multiple: number;
  comp_n: number;
  momentum: number;
  tenure: number;
  breadth: number;
  risk: number;
  risk_label: string;
  signal: number;
  tags: string[];
  farm_cost_usd: number;
  farm_weeks: number;
  pool_5pct_usd: number;
  eligible_wallets: number;
  reward_10k_usd: number;
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)\b/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const money = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: protocols and watchlist arrays are required');
  }
  return raw;
}

/** Median mcap/TVL of traded-token protocols, per category, shrunk to the global median. */
export function compMultiples(protocols: Protocol[]): { global: number; byCategory: Map<string, CompStat> } {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (!p.mcap_usd || p.mcap_usd <= 0 || p.tvl_usd < 5_000_000) continue;
    const r = clamp(p.mcap_usd / p.tvl_usd, 0.004, 1.5);
    all.push(r);
    const cat = p.category ?? 'Uncategorised';
    ratios.set(cat, [...(ratios.get(cat) ?? []), r]);
  }
  const global = median(all);
  const byCategory = new Map<string, CompStat>();
  for (const [category, xs] of ratios) {
    const med = median(xs);
    // Shrinkage: a category with 1-2 comps is mostly the global median — one mania print
    // must not price a whole category; with a dozen comps it largely stands alone.
    const w = xs.length / (xs.length + 10);
    byCategory.set(category, { category, n: xs.length, median: med, multiple: med * w + global * (1 - w) });
  }
  return { global, byCategory };
}

/** A protocol the radar may rank: records no token and is not a wrapper of one that trades. */
export function isCandidate(p: Protocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name) || VERSION_SUFFIX.test(p.name) || EXCHANGE_PREFIX.test(p.name)) return false;
  return p.tvl_usd >= 5_000_000;
}

function ageDays(p: Protocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const ms = Date.parse(asOf) - Date.parse(p.listed_at);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : null;
}

/** 0-100 risk: TVL volatility, youth, and single-chain concentration. */
function riskScore(p: Protocol, age: number | null): number {
  let r = 18;
  const ch = p.change_7d;
  if (ch === null) r += 14;
  else r += clamp(Math.abs(ch) * 1.15, 0, 34);
  if (age === null) r += 10;
  else if (age < 180) r += 22;
  else if (age < 365) r += 13;
  else if (age < 730) r += 6;
  if (p.chains.length <= 1) r += 12;
  else if (p.chains.length === 2) r += 5;
  if (p.tvl_usd < 25_000_000) r += 9;
  else if (p.tvl_usd < 50_000_000) r += 4;
  return Math.round(clamp(r, 4, 96));
}

const riskLabel = (r: number) => (r < 32 ? 'LOW' : r < 52 ? 'MED' : r < 70 ? 'HIGH' : 'SEVERE');

/** Category playbooks: [action, why] pairs, sized and timed in farmPlan below. */
const PLAYBOOKS: Record<string, string[]> = {
  Lending: [
    'Supply the deepest stablecoin market and keep utilisation exposure through two rate cycles',
    'Borrow against the supplied collateral at a conservative 40% LTV and redeposit the loan',
    'Add a second collateral type so the account shows breadth, not a single looping position',
    'Vote or delegate in any governance forum and keep the same wallet for every action',
  ],
  Dexs: [
    'Provide liquidity in the highest-volume pair and rebalance weekly to stay in range',
    'Route genuine swaps through the venue each week instead of one burst of wash-sized trades',
    'Hold the LP position through a full fee epoch so the snapshot sees seasoned liquidity',
    'Use limit orders and aggregator routes the venue ships, and keep the receipts in one wallet',
  ],
  Yield: [
    'Deposit into the flagship vault and let auto-compounding run untouched for the season',
    'Split across two strategies so one vault pause does not zero the account history',
    'Reinvest every claim back into the vault rather than withdrawing to a fresh wallet',
    'Bridge in through the protocol\u2019s own route once, so cross-chain activity is on record',
  ],
  RWA: [
    'Complete KYC early; allow-listed RWA vaults reward accounts that cleared compliance first',
    'Hold the tokenised T-bill or credit position through at least one full maturity roll',
    'Keep a stablecoin buffer in the same wallet to top up on new issuance windows',
    'Reinvest distributions instead of cashing out, compounding the holder record',
  ],
  'Risk Curators': [
    'Deposit into the curator\u2019s flagship vault on its home chain and stay through a rebalance',
    'Follow the curator into a second vault so the account reads as a client, not a tourist',
    'Keep deposits steady during drawdowns; curator points usually weight time, not timing',
    'Track the curator\u2019s risk reports and adjust only when allocations actually change',
  ],
  Derivatives: [
    'Trade real size with tight risk: maker orders where possible, never self-crossing flow',
    'Keep margin posted between sessions so open interest history is continuous',
    'Use the venue\u2019s vault or insurance pool as the passive leg beside active trading',
    'Spread activity across at least three separate weeks to avoid a one-day sybil pattern',
  ],
  CDP: [
    'Mint the stablecoin against blue-chip collateral at a safe 200% collateral ratio',
    'Put the minted stablecoin to work in the protocol\u2019s own savings or stability pool',
    'Keep the position open through a volatility spike without topping up from a new wallet',
    'Repay and re-mint once so the account shows a full credit cycle',
  ],
  Restaking: [
    'Restake through the native route and delegate to an operator with a clean slashing record',
    'Hold through at least one AVS reward epoch instead of hopping for teaser yields',
    'Add a second collateral asset so the account is not a single-asset restaker',
    'Claim and restake rewards in place, keeping the compounding trail in one wallet',
  ],
  'Basis Trading': [
    'Hold the delta-neutral position through a funding-rate flip, not just the easy weeks',
    'Size in tranches over several days so entry flow looks like allocation, not farming',
    'Keep the hedge leg on the venue the protocol itself uses and document both sides',
    'Withdraw only after a full epoch settles, then redeposit to show return behaviour',
  ],
  'Onchain Capital Allocator': [
    'Deposit into the allocator\u2019s main strategy and let it route capital for a full quarter',
    'Use its cross-chain deposits once so the account appears on more than one network',
    'Compound every distribution back in; allocators weight sticky capital over hot money',
    'Hold a second, smaller position in a newer strategy to show early-adopter behaviour',
  ],
};
const DEFAULT_PLAYBOOK = [
  'Use the protocol\u2019s core product with real size, weekly, from one long-lived wallet',
  'Hold the main position through a full market swing instead of rotating out at the first dip',
  'Try every shipped feature once — deposits, swaps, governance — so the account has breadth',
  'Keep activity spread across separate weeks; bursts read as sybil flow to any points system',
];

/** Concrete farm plan: sized deposit, gas budget, cadence, exit and claim discipline. */
export function farmPlan(p: Protocol, implied: number, risk: number): { steps: string[]; cost: number; weeks: number } {
  const chain = p.chains[0] ?? 'its home chain';
  const tier = p.tvl_usd >= 500_000_000 ? 3 : p.tvl_usd >= 100_000_000 ? 2 : p.tvl_usd >= 50_000_000 ? 1 : 0;
  const deposit = [2_500, 5_000, 10_000, 25_000][tier]!;
  const gas = chain === 'Ethereum' ? 140 : 35;
  const weeks = [8, 10, 12, 16][tier]!;
  const pool = implied * 0.05;
  const reward = rewardFor(implied, p.tvl_usd, deposit);
  const play = PLAYBOOKS[p.category ?? ''] ?? DEFAULT_PLAYBOOK;
  const steps = [
    `Fund one clean wallet on ${chain} with ${money(deposit)} plus about $${gas} for gas; never split the farm across fresh wallets, which points systems read as sybil flow.`,
    `${play[0]} — size it near ${money(deposit * 0.7)} so the position is visible against ${money(p.tvl_usd)} of TVL without dominating your risk budget.`,
    `${play[1]}. Budget roughly $${Math.round(gas * 0.6)} and one session a week for ${weeks} weeks; steady cadence beats a single large deposit.`,
    `${play[2]}. Keep total exposure under ${risk >= 52 ? '2%' : '4%'} of your portfolio — this board scores ${p.name} ${risk}/100 on risk, so size like it can go to zero.`,
    `${play[3]}. Screenshot balances monthly and save transaction hashes; if a claim opens, seasoned accounts with proof usually clear review fastest.`,
    `Scenario, not a promise: a 5% community pool on the ${money(implied)} implied value is ${money(pool)}, split across a modelled ${eligibleWallets(p.tvl_usd).toLocaleString('en-US')} eligible wallets; ${money(deposit)} held ${weeks} weeks models about ${money(reward)} after a dilution haircut. Exit if TVL halves or a token is announced with no holder snapshot.`,
  ];
  return { steps, cost: deposit + gas, weeks };
}

/** Modelled eligible wallets at a snapshot: bigger TVL draws a bigger farmer crowd. */
export function eligibleWallets(tvl: number): number {
  return Math.round(Math.min(25_000, 800 + tvl / 500_000));
}

/** Scenario reward: 5% pool over eligible wallets, sublinear in deposit (points favour
 *  many small real users over one whale), 0.6 haircut for dilution as farmers arrive. */
export function rewardFor(implied: number, tvl: number, deposit: number): number {
  return implied * 0.05 * 0.6 / eligibleWallets(tvl) * Math.pow(deposit / 10_000, 0.7);
}

export interface Radar {
  meta: Record<string, unknown>;
  rows: Row[];
  comps: CompStat[];
  categories: { category: string; rows: number; implied: number; tvl: number }[];
  live: { count: number; tvl: number; mcap: number };
}

const BOARD_SIZE = 180;

export function buildRadar(snap: Snapshot): Radar {
  const { global, byCategory } = compMultiples(snap.protocols);
  const watch = new Set(snap.watchlist);
  const live = snap.protocols.filter((p) => p.gecko_id !== null || p.symbol !== null);

  const scored = snap.protocols
    .filter((p) => watch.has(p.slug) || isCandidate(p))
    .map((p) => {
      const cat = p.category ?? 'Uncategorised';
      const comp = byCategory.get(cat);
      const multiple = comp ? comp.multiple : global;
      const ch = p.change_7d ?? 0;
      const momentum = clamp(1 + Math.tanh(ch / 18) * 0.22, 0.74, 1.24);
      const age = ageDays(p, snap.as_of);
      const tenure = age === null ? 0.94 : 0.82 + 0.34 * (1 - Math.exp(-age / 900));
      const breadth = 1 + Math.min(p.chains.length - 1, 6) * 0.018;
      const risk = riskScore(p, age);
      const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * tenure * breadth * (1 - risk / 420)));
      return { p, cat, comp, multiple, momentum, age, tenure, breadth, risk, implied };
    })
    .sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));

  // The watchlist is the floor: every watchlist slug is in, then the best early finds fill
  // the board to BOARD_SIZE. Early rows are the radar's actual discovery claim.
  const chosen = scored.filter((s) => watch.has(s.p.slug));
  for (const s of scored) {
    if (chosen.length >= BOARD_SIZE) break;
    if (!watch.has(s.p.slug)) chosen.push(s);
  }
  chosen.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || a.p.slug.localeCompare(b.p.slug));

  const rows: Row[] = chosen.map((s, i) => {
    const plan = farmPlan(s.p, s.implied, s.risk);
    const tags: string[] = [];
    if (watch.has(s.p.slug)) tags.push('WATCHLIST');
    else tags.push('EARLY FIND');
    if ((s.p.change_7d ?? 0) >= 5) tags.push('MOMENTUM');
    if ((s.p.change_7d ?? 0) <= -10) tags.push('COOLING');
    if (s.age !== null && s.age >= 730) tags.push('OVERDUE');
    if (s.p.chains.length >= 4) tags.push('MULTI-CHAIN');
    if (s.p.tvl_usd >= 1e9) tags.push('WHALE TVL');
    const signal = Math.round(clamp(
      34 + Math.log10(Math.max(s.implied, 1) / 1e6) * 13 + ((s.p.change_7d ?? 0) > 0 ? 7 : -4) - s.risk * 0.22,
      3, 99,
    ));
    return {
      slug: s.p.slug, name: s.p.name, rank: i + 1, implied_value_usd: s.implied,
      farm_steps: plan.steps, category: s.cat, chains: s.p.chains, tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d, listed_at: s.p.listed_at, age_days: s.age,
      watchlist: watch.has(s.p.slug), multiple: s.multiple, comp_n: s.comp?.n ?? 0,
      momentum: s.momentum, tenure: s.tenure, breadth: s.breadth, risk: s.risk,
      risk_label: riskLabel(s.risk), signal, tags, farm_cost_usd: plan.cost,
      farm_weeks: plan.weeks, pool_5pct_usd: Math.round(s.implied * 0.05),
      eligible_wallets: eligibleWallets(s.p.tvl_usd),
      reward_10k_usd: Math.round(rewardFor(s.implied, s.p.tvl_usd, 10_000)),
    };
  });

  const catAgg = new Map<string, { category: string; rows: number; implied: number; tvl: number }>();
  for (const r of rows) {
    const a = catAgg.get(r.category) ?? { category: r.category, rows: 0, implied: 0, tvl: 0 };
    a.rows += 1; a.implied += r.implied_value_usd; a.tvl += r.tvl_usd;
    catAgg.set(r.category, a);
  }

  return {
    meta: {
      as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd,
      protocols: snap.protocols.length, watchlist: snap.watchlist.length,
      board_rows: rows.length, global_multiple: global,
      total_implied: rows.reduce((a, r) => a + r.implied_value_usd, 0),
      total_tvl: rows.reduce((a, r) => a + r.tvl_usd, 0),
      watchlist_covered: rows.filter((r) => r.watchlist).length,
      early_rows: rows.filter((r) => !r.watchlist).length,
    },
    rows,
    comps: [...byCategory.values()].sort((a, b) => b.multiple - a.multiple),
    categories: [...catAgg.values()].sort((a, b) => b.implied - a.implied),
    live: {
      count: live.length,
      tvl: live.reduce((a, p) => a + p.tvl_usd, 0),
      mcap: live.reduce((a, p) => a + (p.mcap_usd ?? 0), 0),
    },
  };
}

/** Self-check against the gate's board rules; returns the first issue or null. */
export function boardIssue(rows: Row[], snap: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100-4000`;
  const slugs = new Set(snap.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Infinity;
  for (const [i, r] of rows.entries()) {
    if (!slugs.has(r.slug)) return `row ${r.slug} is not in the snapshot`;
    if (seen.has(r.slug)) return `row ${r.slug} repeats`;
    seen.add(r.slug);
    if (r.rank !== i + 1) return `ranks are not 1..N at ${r.slug}`;
    if (!(r.implied_value_usd > 0) || r.implied_value_usd > prev) return `implied value rises at ${r.slug}`;
    prev = r.implied_value_usd;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} farm_steps count`;
    for (const s of r.farm_steps) {
      const t = s.trim().length;
      if (t < 20 || t > 600) return `${r.slug} farm step is ${t} chars`;
    }
  }
  for (const slug of snap.watchlist) if (!seen.has(slug)) return `watchlist slug ${slug} missing`;
  return null;
}

export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
