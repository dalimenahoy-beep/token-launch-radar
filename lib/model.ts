// Token Launch Radar: the model. One sealed snapshot of the protocol universe in, one ranked
// board of pre-token protocols out, plus the compact dataset the dashboard renders.
//
// What the board is. A protocol belongs on the ranked board when DefiLlama's record (as the
// snapshot carries it) shows no token for it yet AND it is not a wrapped, staked or bridged
// product of a token that already trades. The snapshot's watchlist is the floor: every one of
// its 40 slugs is on the board. Past the floor, the board ranks every other protocol that
// passes the same two tests, at any TVL the snapshot carries: the early finds are the point
// of a radar, so the board does not stop at the house's $50M line. Protocols whose token
// already trades are never ranked here; the dashboard shows them apart, at the market's own
// values, as the yardstick the model is calibrated against.
//
// How an implied value is derived (the model's claim, stated on the page, never make.fun's):
//
//   multiple   = the median market-cap / TVL ratio of the live-token protocols in the same
//                DefiLlama category, when at least MIN_CATEGORY_SAMPLES of them trade; else
//                the median ratio across every live-token protocol in the snapshot. Clamped
//                to [MULTIPLE_MIN, MULTIPLE_MAX] so one thin category cannot dominate.
//   base       = tvl_usd x multiple
//   growth     = 1 + clamp(change_7d, GROWTH_FLOOR, GROWTH_CAP) / 100 x GROWTH_WEIGHT
//                (a protocol DefiLlama reports no 7-day change for is scored at 0%)
//   maturity   = MATURITY_FLOOR + MATURITY_RANGE x min(age_days, MATURITY_DAYS) / MATURITY_DAYS
//                (age is days from listed_at to the snapshot's as_of; an unlisted age is
//                scored at the snapshot's own median known age, never a made-up constant)
//   reach      = 1 + REACH_PER_CHAIN x min(chains - 1, REACH_MAX_EXTRA): a protocol already
//                live on more chains has more places a launch can be distributed
//   depth      = DEPTH_FLOOR + (1 - DEPTH_FLOOR) x min(log10(tvl / SNAPSHOT_MIN_TVL) /
//                log10(DEPTH_SPAN), 1): the smallest protocols in the snapshot get a haircut,
//                because a thin TVL is the easiest figure to move before a snapshot is taken
//   implied    = max(1, round(base x growth x maturity x reach x depth))
//
// No protocol name is ever special-cased: the same function scores every row, and every input
// is one of the snapshot's own ten fields. The dashboard restates the formula and recomputes
// each row's number in the page, so a reader can check the board against the code.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, restated on the dashboard so the claim is checkable. */
export interface ModelConstants {
  multiple_min: number;
  multiple_max: number;
  min_category_samples: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  reach_per_chain: number;
  reach_max_extra: number;
  depth_floor: number;
  depth_span: number;
}

export const MODEL: ModelConstants = {
  multiple_min: 0.05,
  multiple_max: 3,
  min_category_samples: 3,
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1825,
  reach_per_chain: 0.04,
  reach_max_extra: 6,
  depth_floor: 0.75,
  depth_span: 40,
};

/** The model's version label: the dashboard names it and the board's rows carry it. */
export const MODEL_VERSION = 'launch-radar-2';

/** How many live-token protocols the dashboard's comparison view carries, by market cap. */
export const LIVE_ROWS = 30;

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    multiple_basis: 'category' | 'global';
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    reach_multiplier: number;
    depth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  multiple: number;
  multiple_basis: 'category' | 'global';
  growth_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
  depth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the page shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** One category's calibration: how many live protocols trade in it and their median ratio. */
export interface CategoryStat {
  category: string;
  live_samples: number;
  median_multiple: number | null;
}

/** Everything the dashboard needs: the board, the live set, the calibration and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  median_age_days: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  universe_size: number;
  categories: CategoryStat[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Round to 4 decimal places, for the multipliers a row carries. */
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list, or null for an empty one. */
function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A whole day count from `listedAt` to `asOf`, clamped at zero; null when either is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all in the snapshot. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The categories the house's own watchlist rule treats as products of a token that trades. */
const PRODUCT_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole word wrapped, staked or staking in the name, in any case. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** An exchange's name at the head of the protocol's name. */
const EXCHANGE_HEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)(\s|$)/;

/**
 * Whether a protocol is a wrapped, staked or bridged product of a token that already trades,
 * or an exchange's own entry: the same tests the snapshot's watchlist was built with, applied
 * to every protocol the board considers, so the early rows are held to the floor's standard.
 */
export function isProductOfTradedToken(p: SnapshotProtocol): boolean {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return true;
  if (VERSIONED.test(p.name)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  if (EXCHANGE_HEAD.test(p.name)) return true;
  return false;
}

/** Whether the board may rank a protocol: it records no token and is no traded token's product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !isProductOfTradedToken(p);
}

/** The calibration the model runs on: a median multiple per category, and the global median. */
export interface Calibration {
  global_multiple: number;
  by_category: Map<string, { samples: number; multiple: number | null }>;
  stats: CategoryStat[];
}

/**
 * The live-token protocols are the yardstick: for each category, the median of mcap / TVL over
 * the protocols in it whose token trades. A category with no trading protocol gets no entry.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const clampMultiple = (n: number): number => Math.min(model.multiple_max, Math.max(model.multiple_min, n));
  const all: number[] = [];
  const perCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (isPreToken(p) || p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const key = p.category ?? '(none)';
    const list = perCategory.get(key) ?? [];
    list.push(ratio);
    perCategory.set(key, list);
  }
  const globalMedian = median(all) ?? 1;
  const byCategory = new Map<string, { samples: number; multiple: number | null }>();
  const stats: CategoryStat[] = [];
  for (const [category, ratios] of perCategory) {
    const med = median(ratios);
    byCategory.set(category, { samples: ratios.length, multiple: med === null ? null : clampMultiple(med) });
    stats.push({ category, live_samples: ratios.length, median_multiple: med === null ? null : round4(clampMultiple(med)) });
  }
  stats.sort((a, b) => b.live_samples - a.live_samples || (a.category < b.category ? -1 : 1));
  return { global_multiple: clampMultiple(globalMedian), by_category: byCategory, stats };
}

/** The multiple one protocol is scored with, and whether its own category or the field set it. */
function multipleFor(p: SnapshotProtocol, calibration: Calibration, model: ModelConstants): { multiple: number; basis: 'category' | 'global' } {
  const entry = calibration.by_category.get(p.category ?? '(none)');
  if (entry !== undefined && entry.multiple !== null && entry.samples >= model.min_category_samples) {
    return { multiple: entry.multiple, basis: 'category' };
  }
  return { multiple: calibration.global_multiple, basis: 'global' };
}

/** The snapshot's median known age in days: the age an unlisted protocol is scored at. */
export function medianAgeDays(snapshot: Snapshot): number {
  const ages: number[] = [];
  for (const p of snapshot.protocols) {
    const age = ageDays(snapshot.as_of, p.listed_at);
    if (age !== null) ages.push(age);
  }
  return Math.round(median(ages) ?? 0);
}

/** One protocol's full scoring under the model: every multiplier and the implied value. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: Calibration,
  medianAge: number,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; basis: 'category' | 'global'; growthPct: number; growthMult: number; maturityMult: number; reachMult: number; depthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, basis } = multipleFor(protocol, calibration, model);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(protocol.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? medianAge;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const reachMult = 1 + model.reach_per_chain * Math.min(Math.max(protocol.chains.length - 1, 0), model.reach_max_extra);
  const depthRatio = Math.log10(Math.max(protocol.tvl_usd, 1) / 5_000_000) / Math.log10(model.depth_span);
  const depthMult = model.depth_floor + (1 - model.depth_floor) * Math.min(Math.max(depthRatio, 0), 1);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * reachMult * depthMult));
  return { implied, multiple, basis, growthPct, growthMult, maturityMult, reachMult, depthMult, age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const calibration = calibrate(snapshot, model);
  const medianAge = medianAgeDays(snapshot);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever the model's own tests say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Past the floor: every other rankable pre-token protocol in the snapshot, at any TVL. The
  // radar exists to find launches early, so coverage stops at the snapshot's own $5M edge.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const watchlist = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, calibration, medianAge, model) }));
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    on_watchlist: watchlist.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      multiple: round4(s.multiple),
      multiple_basis: s.basis,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      reach_multiplier: round4(s.reachMult),
      depth_multiplier: round4(s.depthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age),
  }));
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, scaled to the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 30;
  return 21;
}

/** The category family's core action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): { action: string; followUp: string } {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      action: `Supply $${capital} of USDC to ${name} on ${chain}, then borrow no more than 40% against it so the health factor stays above 1.8`,
      followUp: `Repay and re-borrow a small amount once a week so the account shows borrowing activity, not just a parked deposit`,
    };
  }
  if (c.includes('dex') || c.includes('liquidity')) {
    return {
      action: `Add $${capital} of liquidity to ${name}'s deepest USDC pair on ${chain}, in range if the pool is concentrated`,
      followUp: `Claim and re-deposit the trading fees once a week, and rebalance if the position drifts out of range`,
    };
  }
  if (c.includes('deriv') || c.includes('perpetual') || c.includes('options')) {
    return {
      action: `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, delta-neutral against a spot holding`,
      followUp: `Trade a small amount each week rather than one large trade, so the volume is spread across several snapshots`,
    };
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield') || c.includes('farm') || c.includes('basis')) {
    return {
      action: `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the same wallet`,
      followUp: `Move a small part of the position between two of its vaults once a month, so the wallet is an active allocator, not a parked one`,
    };
  }
  if (c.includes('rwa')) {
    return {
      action: `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} through its own app and hold the asset`,
      followUp: `Hold through at least one full yield distribution so the wallet appears in a payout snapshot`,
    };
  }
  if (c.includes('chain')) {
    return {
      action: `Bridge $${capital} of USDC to ${name} and make it the wallet's main chain for the season`,
      followUp: `Use two or three of the chain's native apps each week, since chain launches reward broad activity, not one contract`,
    };
  }
  if (c.includes('launchpad')) {
    return {
      action: `Stake or hold $${capital} in ${name} on ${chain} at the tier that qualifies for launch allocations`,
      followUp: `Take part in one launch or sale, however small, so the wallet is recorded as a participant and not only a staker`,
    };
  }
  if (c.includes('prediction')) {
    return {
      action: `Fund $${capital} on ${name} and place small positions in three different markets`,
      followUp: `Settle or roll each position before it expires, and keep a steady weekly cadence of trades`,
    };
  }
  if (c.includes('insurance')) {
    return {
      action: `Buy $${capital} of cover from ${name} on ${chain} for a position you actually hold elsewhere`,
      followUp: `Renew the cover once before it lapses, so the wallet shows two separate policy periods`,
    };
  }
  if (c.includes('index')) {
    return {
      action: `Mint $${capital} of ${name}'s index token on ${chain} and hold it in the farming wallet`,
      followUp: `Add a small amount to the position once a month so the balance grows across snapshots`,
    };
  }
  return {
    action: `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open`,
    followUp: `Repeat one small qualifying action each week, such as a deposit, a swap or a vote, from the same wallet`,
  };
}

/**
 * A protocol's farm plan: six steps, each an action with what it costs and how long it takes.
 * Every step is derived from the protocol's own record (category, chains, TVL, age); no plan
 * is written by hand for a named protocol. The last step is the exit discipline: a launch is
 * the protocol's choice, so the plan says when to stop spending on it.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 250 ? 10 : capital >= 100 ? 6 : 3;
  const { action, followUp } = actionFor(p, capital, chain);
  const raw = [
    `Set up one fresh wallet for ${p.name} alone and fund it with $${capital + gas} on ${chain}; keep the seed phrase offline and never reuse the wallet for another farm. Cost: about $${gas} of gas to fund and make the first transaction. Time: 10 minutes.`,
    `${action}. Cost: $${capital} of capital stays in the position, plus about $${gas} of gas. Time: 15 minutes to set up.`,
    `${followUp}. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days, checking once a week that the position is still open and still counted by the protocol's own app. Cost: the $${capital} stays committed for the whole window. Time: ${hold} days.`,
    `Each week, open ${p.name}'s own points, rewards or governance page from the link in its app and screenshot your standing; claim only from that page, and never pay a fee to claim. Cost: nothing to check. Time: 10 minutes a week.`,
    `Keep a farm log with the wallet, every date, amount and transaction hash; if ${p.name} announces a token, follow only its own channels, and if nothing is announced within 6 months, withdraw and redeploy the capital. Cost: nothing but the log. Time: 5 minutes a week.`,
  ];
  return raw.map((s) => {
    const t = s.trim();
    if (t.length > 600) return `${t.slice(0, 596)}...`;
    if (t.length < 20) return `${t} Hold the position and re-check weekly.`;
    return t;
  });
}

/** The live-token protocols, by market cap, for the dashboard's comparison view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    on_watchlist: row.on_watchlist,
    implied_value_usd: row.implied_value_usd,
    multiple: row.model.multiple,
    multiple_basis: row.model.multiple_basis,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    reach_multiplier: row.model.reach_multiplier,
    depth_multiplier: row.model.depth_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot, model);
  const early = board.filter((r) => !r.on_watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: round4(calibration.global_multiple),
    median_age_days: medianAgeDays(snapshot),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    universe_size: snapshot.protocols.length,
    categories: calibration.stats,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, farm steps, values. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board carries a slug twice';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
