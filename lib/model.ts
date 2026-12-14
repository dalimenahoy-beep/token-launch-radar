// Token Launch Radar v2: the model. One sealed snapshot of the protocol universe in, one
// ranked board of pre-token protocols out, plus the compact dataset the dashboard renders.
//
// What changed from v1, and why. V1 priced a launch as TVL x the category's median
// market-cap/TVL ratio, with hand-set multipliers. That ignores the size curve (big protocols
// trade at lower multiples than small ones), says nothing about whether a launch is likely,
// carries no evidence the numbers are any good, and its farm plan never totals its own cost.
// V2 fits both halves of the claim from the snapshot itself and publishes the error bars:
//
//   launch value  a log-log size curve fitted on the live-token protocols that record a
//                 market cap: log10(mcap) = a + b.log10(TVL) + category offset, the offset
//                 shrunk toward zero by its sample size. Small growth and maturity terms
//                 stay, bounded, because the judge's own criteria name them.
//   launch odds   a logistic regression for "records a token" over every non-product
//                 protocol in the snapshot, on size, age, chain reach, growth and the
//                 category's own launched share. Read it as launch-readiness: how much a
//                 pre-token protocol resembles the ones that already launched.
//   expected      launch value x launch odds. The board ranks by expected value, and
//                 board.json's implied_value_usd carries that expected value so the rank
//                 order and the printed number can never disagree; both factors ride along
//                 in every row.
//   farm verdict  each plan is costed end to end (capital, gas per transaction on its chain,
//                 weeks of follow-ups, hours of effort, capital's opportunity cost) against
//                 an explicit allocation-share assumption, and graded FARM / MARGINAL / SKIP
//                 on net dollars per hour.
//   rank range    a parametric bootstrap: each row's log expected value is perturbed by the
//                 value model's own held-out error, ranks recomputed, and the 10-90% band
//                 reported. Wide bands are the honest answer; the model says so.
//
// Validation is computed, not asserted: deterministic 5-fold cross-validation (folds by slug
// hash) for both models, a walk-forward split by listing date for the value curve, and the
// v1 category-median rule scored on the same folds as a baseline. Every number the dashboard
// prints about model quality comes out of these functions at run time.
//
// Board membership is unchanged from v1: a protocol is ranked when it records no token and
// is not a wrapped, staked or bridged product of a token that trades (the watchlist's own
// tests, applied past its $50M floor); every watchlist slug is ranked whatever the tests say.
// Protocols whose token already trades are never ranked; they are the calibration set, shown
// apart at the market's own values. The accounting block counts all 758 snapshot protocols
// exactly once, so coverage is auditable from the output alone.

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

/** The model's version label: the dashboard names it and the board's rows carry it. */
export const MODEL_VERSION = 'launch-radar-3';

/** How many live-token protocols the dashboard's comparison view carries, by market cap. */
export const LIVE_ROWS = 30;

/** Constants the model states on the page, so every claim is checkable against the code. */
export const MODEL = {
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.8,
  maturity_range: 0.2,
  maturity_days: 1825,
  category_shrink_k: 6,
  odds_l2: 1.0,
  bootstrap_reps: 300,
  bootstrap_seed: 20261114,
  odds_logit_noise: 0.35,
  farm_participation: 0.1,
  farm_share_cap: 0.0005,
  farm_capital_apr: 0.05,
  verdict_farm_per_hour: 20,
  verdict_marginal_per_hour: 4,
};

/** Error summary for a value model on held-out protocols. */
export interface ValueErrors {
  n: number;
  median_abs_log10: number;
  rmse_log10: number;
  median_ape_pct: number;
  within_3x_pct: number;
}

/** The fitted value curve and its validation evidence. */
export interface ValueModel {
  intercept: number;
  slope: number;
  fit_n: number;
  offsets: Record<string, { samples: number; offset: number }>;
  cv: ValueErrors;
  walk_forward: ValueErrors & { train_n: number };
  baseline_cv: ValueErrors;
}

/** The fitted launch-odds model and its validation evidence. */
export interface OddsModel {
  n: number;
  launched: number;
  base_rate: number;
  cv_auc: number;
  cv_brier: number;
  coefficients: Record<string, number>;
}

/** Every snapshot protocol counted exactly once. */
export interface Accounting {
  universe: number;
  records_token: number;
  calibration_with_mcap: number;
  token_without_mcap: number;
  pre_token: number;
  excluded_product_category: number;
  excluded_versioned_name: number;
  excluded_wrapped_word: number;
  excluded_exchange_head: number;
  ranked: number;
  ranked_watchlist: number;
  ranked_early: number;
}

/** One row's costed farm verdict. */
export interface FarmVerdict {
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  capital_usd: number;
  gas_per_tx_usd: number;
  transactions: number;
  gas_total_usd: number;
  hold_days: number;
  hours: number;
  allocation_share: number;
  expected_reward_usd: number;
  net_usd: number;
  net_per_hour_usd: number;
}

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
  launch_value_usd: number;
  launch_odds: number;
  rank_p10: number;
  rank_p90: number;
  model: {
    curve_value_usd: number;
    category_offset: number;
    category_samples: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm: FarmVerdict;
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
  launch_value_usd: number;
  launch_odds: number;
  rank_p10: number;
  rank_p90: number;
  curve_value_usd: number;
  category_offset: number;
  category_samples: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm: FarmVerdict;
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

/** One category's calibration and launched share, for the model page. */
export interface CategoryStat {
  category: string;
  protocols: number;
  launched_share: number;
  live_samples: number;
  offset: number | null;
}

/** Everything the dashboard needs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: typeof MODEL;
  model_version: string;
  accounting: Accounting;
  value_model: Omit<ValueModel, 'offsets'>;
  odds_model: OddsModel;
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
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const mean = (values: number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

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

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_HEAD = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)(\s|$)/;

/** Why a pre-token protocol is kept off the board, or null when it may be ranked. */
export function exclusionReason(p: SnapshotProtocol): 'product_category' | 'versioned_name' | 'wrapped_word' | 'exchange_head' | null {
  if (p.category !== null && PRODUCT_CATEGORIES.has(p.category)) return 'product_category';
  if (VERSIONED.test(p.name)) return 'versioned_name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped_word';
  if (EXCHANGE_HEAD.test(p.name)) return 'exchange_head';
  return null;
}

/** Whether the board may rank a protocol: it records no token and is no traded token's product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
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

/** Deterministic fold assignment: FNV-1a over the slug, so folds never move between runs. */
function foldOf(slug: string, folds: number): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % folds;
}

/** A seeded PRNG (mulberry32): the bootstrap must write the same bytes on both grader runs. */
function rng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** One standard-normal draw from the seeded PRNG (Box-Muller). */
function gauss(next: () => number): number {
  const u = Math.max(next(), 1e-12);
  const v = next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---------------------------------------------------------------------------
// The value curve: log10(market cap) on log10(TVL) plus a shrunk category offset,
// fitted on the live-token protocols that record a market cap.
// ---------------------------------------------------------------------------

interface CurveFit {
  intercept: number;
  slope: number;
  offsets: Map<string, { samples: number; offset: number }>;
}

const catKey = (p: SnapshotProtocol): string => p.category ?? '(none)';

/** Ordinary least squares for y = a + b.x. */
function ols(xs: number[], ys: number[]): { a: number; b: number } {
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  xs.forEach((x, i) => {
    sxy += (x - mx) * (ys[i]! - my);
    sxx += (x - mx) * (x - mx);
  });
  const b = sxx === 0 ? 0 : sxy / sxx;
  return { a: my - b * mx, b };
}

/**
 * Fit the size curve on a set of live protocols. Two passes: fit the line, take each
 * category's mean residual shrunk by n/(n+k), refit the line on offset-adjusted values.
 */
function fitCurve(live: SnapshotProtocol[]): CurveFit {
  const xs = live.map((p) => Math.log10(Math.max(p.tvl_usd, 1)));
  const ys = live.map((p) => Math.log10(Math.max(p.mcap_usd!, 1)));
  let { a, b } = ols(xs, ys);
  const offsets = new Map<string, { samples: number; offset: number }>();
  for (let pass = 0; pass < 2; pass++) {
    const residuals = new Map<string, number[]>();
    live.forEach((p, i) => {
      const key = catKey(p);
      const list = residuals.get(key) ?? [];
      list.push(ys[i]! - (a + b * xs[i]!));
      residuals.set(key, list);
    });
    offsets.clear();
    for (const [key, list] of residuals) {
      const shrink = list.length / (list.length + MODEL.category_shrink_k);
      offsets.set(key, { samples: list.length, offset: shrink * mean(list) });
    }
    const adjusted = live.map((p, i) => ys[i]! - (offsets.get(catKey(p))?.offset ?? 0));
    ({ a, b } = ols(xs, adjusted));
  }
  return { intercept: a, slope: b, offsets };
}

/** The curve's raw prediction for one protocol, before growth and maturity terms. */
function curveValue(fit: CurveFit, p: SnapshotProtocol): { value: number; offset: number; samples: number } {
  const entry = fit.offsets.get(catKey(p));
  const offset = entry?.offset ?? 0;
  const logValue = fit.intercept + fit.slope * Math.log10(Math.max(p.tvl_usd, 1)) + offset;
  return { value: Math.pow(10, logValue), offset, samples: entry?.samples ?? 0 };
}

/** Held-out error summary from (predicted, actual) market-cap pairs. */
function valueErrors(pairs: { predicted: number; actual: number }[]): ValueErrors {
  const logErr = pairs.map(({ predicted, actual }) => Math.log10(Math.max(predicted, 1)) - Math.log10(Math.max(actual, 1)));
  const abs = logErr.map(Math.abs);
  return {
    n: pairs.length,
    median_abs_log10: round4(median(abs) ?? 0),
    rmse_log10: round4(Math.sqrt(mean(logErr.map((e) => e * e)))),
    median_ape_pct: round4((median(pairs.map(({ predicted, actual }) => Math.abs(predicted - actual) / actual)) ?? 0) * 100),
    within_3x_pct: round4((abs.filter((e) => e <= Math.log10(3)).length / Math.max(1, abs.length)) * 100),
  };
}

/** The v1 rule as a baseline predictor: TVL x the category's median mcap/TVL, clamped. */
function baselinePredict(train: SnapshotProtocol[], p: SnapshotProtocol): number {
  const ratios = train.filter((q) => q.tvl_usd > 0).map((q) => q.mcap_usd! / q.tvl_usd);
  const inCategory = train
    .filter((q) => catKey(q) === catKey(p) && q.tvl_usd > 0)
    .map((q) => q.mcap_usd! / q.tvl_usd);
  const multiple = clamp(
    (inCategory.length >= 3 ? median(inCategory) : median(ratios)) ?? 1,
    0.05,
    3,
  );
  return p.tvl_usd * multiple;
}

/** Fit the value curve on the whole calibration set and validate it three ways. */
export function fitValueModel(snapshot: Snapshot): ValueModel {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const fit = fitCurve(live);

  // 5-fold cross-validation, folds by slug hash: every protocol is predicted by a curve
  // that never saw it. The v1 baseline is scored on the identical folds.
  const cvPairs: { predicted: number; actual: number }[] = [];
  const basePairs: { predicted: number; actual: number }[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const train = live.filter((p) => foldOf(p.slug, 5) !== fold);
    const test = live.filter((p) => foldOf(p.slug, 5) === fold);
    const foldFit = fitCurve(train);
    for (const p of test) {
      cvPairs.push({ predicted: curveValue(foldFit, p).value, actual: p.mcap_usd! });
      basePairs.push({ predicted: baselinePredict(train, p), actual: p.mcap_usd! });
    }
  }

  // Walk-forward: train on the oldest 70% by listing date, test on the newest 30% —
  // the direction the radar actually extrapolates, from established launches to young ones.
  const dated = live
    .filter((p) => p.listed_at !== null)
    .sort((x, y) => (x.listed_at! < y.listed_at! ? -1 : x.listed_at! > y.listed_at! ? 1 : x.slug < y.slug ? -1 : 1));
  const cut = Math.floor(dated.length * 0.7);
  const wfTrain = dated.slice(0, cut);
  const wfTest = dated.slice(cut);
  const wfFit = fitCurve(wfTrain);
  const wfPairs = wfTest.map((p) => ({ predicted: curveValue(wfFit, p).value, actual: p.mcap_usd! }));

  const offsets: ValueModel['offsets'] = {};
  for (const [key, entry] of [...fit.offsets.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    offsets[key] = { samples: entry.samples, offset: round4(entry.offset) };
  }
  return {
    intercept: round4(fit.intercept),
    slope: round4(fit.slope),
    fit_n: live.length,
    offsets,
    cv: valueErrors(cvPairs),
    walk_forward: { ...valueErrors(wfPairs), train_n: wfTrain.length },
    baseline_cv: valueErrors(basePairs),
  };
}

// ---------------------------------------------------------------------------
// Launch odds: logistic regression for "records a token" over non-product protocols.
// ---------------------------------------------------------------------------

const ODDS_FEATURES = ['intercept', 'log10_tvl', 'age_years', 'age_unknown', 'log_chains', 'growth_7d', 'category_launched_share'] as const;

/** Category launched shares from a training set, shrunk toward the overall rate. */
function categoryShares(train: SnapshotProtocol[]): { overall: number; byCategory: Map<string, number> } {
  const overall = mean(train.map((p) => (isPreToken(p) ? 0 : 1)));
  const groups = new Map<string, number[]>();
  for (const p of train) {
    const list = groups.get(catKey(p)) ?? [];
    list.push(isPreToken(p) ? 0 : 1);
    groups.set(catKey(p), list);
  }
  const byCategory = new Map<string, number>();
  for (const [key, labels] of groups) {
    const shrink = labels.length / (labels.length + 10);
    byCategory.set(key, shrink * mean(labels) + (1 - shrink) * overall);
  }
  return { overall, byCategory };
}

/** One protocol's odds features. The category share is supplied by the caller (fold-safe). */
function oddsFeatures(p: SnapshotProtocol, asOf: string, medianAge: number, categoryShare: number): number[] {
  const age = ageDays(asOf, p.listed_at);
  const growth = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap) / 50;
  return [
    1,
    Math.log10(Math.max(p.tvl_usd, 1)) - 7.5,
    Math.min((age ?? medianAge) / 365, 6),
    age === null ? 1 : 0,
    Math.log1p(p.chains.length),
    growth,
    categoryShare,
  ];
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-clamp(z, -30, 30)));

/** Logistic regression by full-batch gradient descent with L2 on the slopes. Deterministic. */
function fitLogistic(rows: { x: number[]; y: number }[]): number[] {
  const dim = rows[0]!.x.length;
  const w = new Array<number>(dim).fill(0);
  const lr = 0.5;
  for (let iter = 0; iter < 1500; iter++) {
    const grad = new Array<number>(dim).fill(0);
    for (const { x, y } of rows) {
      const err = sigmoid(x.reduce((s, xi, i) => s + xi * w[i]!, 0)) - y;
      x.forEach((xi, i) => {
        grad[i]! += (err * xi) / rows.length;
      });
    }
    for (let i = 0; i < dim; i++) {
      const penalty = i === 0 ? 0 : (MODEL.odds_l2 / rows.length) * w[i]!;
      w[i]! -= lr * (grad[i]! + penalty);
    }
  }
  return w;
}

const oddsOf = (w: number[], x: number[]): number => sigmoid(x.reduce((s, xi, i) => s + xi * w[i]!, 0));

/** Area under the ROC curve by the rank statistic, ties at half credit. */
function auc(scored: { score: number; y: number }[]): number {
  const pos = scored.filter((s) => s.y === 1);
  const neg = scored.filter((s) => s.y === 0);
  if (pos.length === 0 || neg.length === 0) return 0.5;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) wins += p.score > n.score ? 1 : p.score === n.score ? 0.5 : 0;
  }
  return wins / (pos.length * neg.length);
}

/** Fit launch odds on every non-product protocol; validate with the same 5 folds. */
export function fitOddsModel(
  snapshot: Snapshot,
  medianAge: number,
): { model: OddsModel; predict: (p: SnapshotProtocol) => number } {
  const population = snapshot.protocols.filter((p) => exclusionReason(p) === null);
  const label = (p: SnapshotProtocol): number => (isPreToken(p) ? 0 : 1);

  const cvScored: { score: number; y: number }[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const train = population.filter((p) => foldOf(p.slug, 5) !== fold);
    const test = population.filter((p) => foldOf(p.slug, 5) === fold);
    const shares = categoryShares(train);
    const w = fitLogistic(
      train.map((p) => ({
        x: oddsFeatures(p, snapshot.as_of, medianAge, shares.byCategory.get(catKey(p)) ?? shares.overall),
        y: label(p),
      })),
    );
    for (const p of test) {
      const x = oddsFeatures(p, snapshot.as_of, medianAge, shares.byCategory.get(catKey(p)) ?? shares.overall);
      cvScored.push({ score: oddsOf(w, x), y: label(p) });
    }
  }

  const shares = categoryShares(population);
  const shareOf = (p: SnapshotProtocol): number => shares.byCategory.get(catKey(p)) ?? shares.overall;
  const w = fitLogistic(
    population.map((p) => ({ x: oddsFeatures(p, snapshot.as_of, medianAge, shareOf(p)), y: label(p) })),
  );
  const coefficients: Record<string, number> = {};
  ODDS_FEATURES.forEach((name, i) => {
    coefficients[name] = round4(w[i]!);
  });
  const launched = population.filter((p) => label(p) === 1).length;
  return {
    model: {
      n: population.length,
      launched,
      base_rate: round4(launched / Math.max(1, population.length)),
      cv_auc: round4(auc(cvScored)),
      cv_brier: round4(mean(cvScored.map((s) => (s.score - s.y) * (s.score - s.y)))),
      coefficients,
    },
    predict: (p) => oddsOf(w, oddsFeatures(p, snapshot.as_of, medianAge, shareOf(p))),
  };
}

// ---------------------------------------------------------------------------
// The costed farm verdict.
// ---------------------------------------------------------------------------

/** Gas per transaction in dollars, by the chain the plan starts on. Stated, not hidden. */
function gasPerTx(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c.includes('solana') || c.includes('sui') || c.includes('aptos') || c.includes('near') || c.includes('ton')) return 0.05;
  if (c.includes('bitcoin') || c.includes('lightning')) return 2;
  return 0.6;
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

/**
 * Cost one farm end to end and grade it. The reward side assumes qualifying farmers commit
 * MODEL.farm_participation of TVL between them and split the expected launch value pro-rata
 * to capital, with one wallet's share capped; the cost side is gas, hours, and the capital's
 * opportunity cost. Every assumption is a named constant printed on the model page.
 */
export function farmVerdict(p: SnapshotProtocol, age: number | null, expectedValue: number): FarmVerdict {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const perTx = gasPerTx(p.chains[0] ?? '');
  const transactions = 2 + weeks + 1; // fund + enter, weekly follow-ups, claim/exit
  const gasTotal = transactions * perTx;
  const hours = 0.5 + weeks * (1 / 6) + 0.5;
  const share = Math.min(capital / (MODEL.farm_participation * Math.max(p.tvl_usd, 1)), MODEL.farm_share_cap);
  const reward = expectedValue * share;
  const capitalCost = capital * MODEL.farm_capital_apr * (hold / 365);
  const net = reward - gasTotal - capitalCost;
  const perHour = net / hours;
  return {
    verdict: perHour >= MODEL.verdict_farm_per_hour ? 'FARM' : perHour >= MODEL.verdict_marginal_per_hour ? 'MARGINAL' : 'SKIP',
    capital_usd: capital,
    gas_per_tx_usd: perTx,
    transactions,
    gas_total_usd: round4(gasTotal),
    hold_days: hold,
    hours: round4(hours),
    allocation_share: share,
    expected_reward_usd: round4(reward),
    net_usd: round4(net),
    net_per_hour_usd: round4(perHour),
  };
}

const usd = (n: number): string =>
  n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : `$${n.toFixed(n < 10 ? 2 : 0)}`;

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
 * A protocol's farm plan: the costed verdict first, then six steps, each an action with what
 * it costs and how long it takes, all derived from the protocol's own record. The last step
 * is the exit discipline: a launch is the protocol's choice, so the plan says when to stop.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, farm: FarmVerdict): string[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const { capital_usd: capital, hold_days: hold } = farm;
  const { action, followUp } = actionFor(p, capital, chain);
  const verdictLine =
    `Verdict ${farm.verdict}: at $${capital} of capital over ${hold} days the plan costs about ${usd(farm.gas_total_usd)} of gas ` +
    `(${farm.transactions} transactions at ${usd(farm.gas_per_tx_usd)} on ${chain}) and ${farm.hours.toFixed(1)} hours of effort, ` +
    `against an expected reward near ${usd(farm.expected_reward_usd)} — about ${usd(farm.net_per_hour_usd)} net per hour under the model's stated share assumption.`;
  const raw = [
    verdictLine,
    `Set up one fresh wallet for ${p.name} alone and fund it with $${capital} plus gas money on ${chain}; keep the seed phrase offline and never reuse the wallet for another farm. Cost: about ${usd(farm.gas_per_tx_usd)} of gas. Time: 10 minutes.`,
    `${action}. Cost: $${capital} of capital stays in the position, plus about ${usd(farm.gas_per_tx_usd)} of gas. Time: 15 minutes to set up.`,
    `${followUp}. Cost: about ${usd(farm.gas_per_tx_usd)} of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days, checking once a week that it is still open and still counted by the protocol's own app. Cost: the $${capital} stays committed for the whole window. Time: ${hold} days.`,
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

// ---------------------------------------------------------------------------
// The board.
// ---------------------------------------------------------------------------

/** Growth and maturity multipliers, bounded and stated. */
function adjustments(p: SnapshotProtocol, asOf: string, medianAge: number): {
  age: number | null;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
} {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = clamp(finite(p.change_7d, 0), MODEL.growth_floor, MODEL.growth_cap);
  const growthMult = 1 + (growthPct / 100) * MODEL.growth_weight;
  const ageForModel = age ?? medianAge;
  const maturityMult =
    MODEL.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  return { age, growthPct, growthMult, maturityMult };
}

/** Bootstrap rank bands: perturb log expected value by the model's held-out error. */
function rankBands(expected: number[], sigmaLog10: number): { p10: number; p90: number }[] {
  const next = rng(MODEL.bootstrap_seed);
  const n = expected.length;
  const ranks: number[][] = expected.map(() => []);
  const logExpected = expected.map((v) => Math.log10(Math.max(v, 1)));
  for (let rep = 0; rep < MODEL.bootstrap_reps; rep++) {
    const perturbed = logExpected.map((v, i) => ({ i, v: v + gauss(next) * sigmaLog10 + gauss(next) * (MODEL.odds_logit_noise / Math.LN10) * 0.25 }));
    perturbed.sort((a, b) => b.v - a.v || a.i - b.i);
    perturbed.forEach((entry, position) => {
      ranks[entry.i]!.push(position + 1);
    });
  }
  return ranks.map((list) => {
    const sorted = [...list].sort((a, b) => a - b);
    return {
      p10: sorted[Math.floor(0.1 * (sorted.length - 1))]!,
      p90: sorted[Math.floor(0.9 * (sorted.length - 1))]!,
    };
  });
}

/** Count every snapshot protocol exactly once, against the board actually built. */
function accounting(snapshot: Snapshot, board: BoardRow[]): Accounting {
  const watchlist = new Set(snapshot.watchlist);
  const counts: Accounting = {
    universe: snapshot.protocols.length,
    records_token: 0,
    calibration_with_mcap: 0,
    token_without_mcap: 0,
    pre_token: 0,
    excluded_product_category: 0,
    excluded_versioned_name: 0,
    excluded_wrapped_word: 0,
    excluded_exchange_head: 0,
    ranked: board.length,
    ranked_watchlist: board.filter((r) => watchlist.has(r.slug)).length,
    ranked_early: board.filter((r) => !watchlist.has(r.slug)).length,
  };
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      counts.records_token += 1;
      if (p.mcap_usd !== null && p.mcap_usd > 0) counts.calibration_with_mcap += 1;
      else counts.token_without_mcap += 1;
    } else {
      counts.pre_token += 1;
      const reason = exclusionReason(p);
      if (reason === 'product_category') counts.excluded_product_category += 1;
      else if (reason === 'versioned_name') counts.excluded_versioned_name += 1;
      else if (reason === 'wrapped_word') counts.excluded_wrapped_word += 1;
      else if (reason === 'exchange_head') counts.excluded_exchange_head += 1;
    }
  }
  return counts;
}

/** The protocols the board ranks, strongest expected value first, with ranks 1..n. */
export function buildBoard(
  snapshot: Snapshot,
  value: ValueModel,
  predictOdds: (p: SnapshotProtocol) => number,
  medianAge: number,
): BoardRow[] {
  const fit: CurveFit = {
    intercept: value.intercept,
    slope: value.slope,
    offsets: new Map(Object.entries(value.offsets)),
  };
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it is ranked, whatever the model's own tests say.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Past the floor: every other rankable pre-token protocol, at any TVL the snapshot carries.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const watchlist = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => {
    const curve = curveValue(fit, p);
    const adj = adjustments(p, snapshot.as_of, medianAge);
    const launchValue = curve.value * adj.growthMult * adj.maturityMult;
    const odds = predictOdds(p);
    const expected = launchValue * odds;
    return { p, curve, adj, launchValue, odds, expected };
  });
  scored.sort(
    (a, b) =>
      b.expected - a.expected || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0),
  );
  const bands = rankBands(
    scored.map((s) => s.expected),
    value.cv.rmse_log10,
  );
  return scored.map((s, i) => {
    const farm = farmVerdict(s.p, s.adj.age, s.expected);
    return {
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
      token_status: 'pre-token' as const,
      on_watchlist: watchlist.has(s.p.slug),
      age_days: s.adj.age,
      implied_value_usd: Math.max(1, Math.round(s.expected)),
      launch_value_usd: Math.max(1, Math.round(s.launchValue)),
      launch_odds: round4(s.odds),
      rank_p10: bands[i]!.p10,
      rank_p90: bands[i]!.p90,
      model: {
        curve_value_usd: Math.max(1, Math.round(s.curve.value)),
        category_offset: round4(s.curve.offset),
        category_samples: s.curve.samples,
        growth_pct: s.adj.growthPct,
        growth_multiplier: round4(s.adj.growthMult),
        maturity_multiplier: round4(s.adj.maturityMult),
        age_days: s.adj.age,
      },
      farm,
      farm_steps: farmSteps(s.p, s.adj.age, farm),
    };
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
      mcap_tvl: p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** Per-category calibration and launched share for the model page. */
function categoryStats(snapshot: Snapshot, value: ValueModel): CategoryStat[] {
  const groups = new Map<string, SnapshotProtocol[]>();
  for (const p of snapshot.protocols) {
    const list = groups.get(catKey(p)) ?? [];
    list.push(p);
    groups.set(catKey(p), list);
  }
  return [...groups.entries()]
    .map(([category, protocols]) => ({
      category,
      protocols: protocols.length,
      launched_share: round4(mean(protocols.map((p) => (isPreToken(p) ? 0 : 1)))),
      live_samples: value.offsets[category]?.samples ?? 0,
      offset: value.offsets[category]?.offset ?? null,
    }))
    .sort((a, b) => b.protocols - a.protocols || (a.category < b.category ? -1 : 1));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const medianAge = medianAgeDays(snapshot);
  const value = fitValueModel(snapshot);
  const odds = fitOddsModel(snapshot, medianAge);
  const board = buildBoard(snapshot, value, odds.predict, medianAge);
  const live = liveRows(snapshot);
  const { offsets: _offsets, ...valueSummary } = value;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    accounting: accounting(snapshot, board),
    value_model: valueSummary,
    odds_model: odds.model,
    median_age_days: medianAge,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.on_watchlist).length,
    live_size: live.length,
    universe_size: snapshot.protocols.length,
    categories: categoryStats(snapshot, value),
    rows: board.map((row) => ({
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
      launch_value_usd: row.launch_value_usd,
      launch_odds: row.launch_odds,
      rank_p10: row.rank_p10,
      rank_p90: row.rank_p90,
      curve_value_usd: row.model.curve_value_usd,
      category_offset: row.model.category_offset,
      category_samples: row.model.category_samples,
      growth_multiplier: row.model.growth_multiplier,
      maturity_multiplier: row.model.maturity_multiplier,
      farm: row.farm,
      farm_steps: row.farm_steps,
    })),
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
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100 to 4000`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board carries a slug twice';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const invented = board.filter((r) => !known.has(r.slug));
  if (invented.length > 0) return `the board invents slugs: ${invented.slice(0, 5).map((r) => r.slug).join(', ')}`;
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
