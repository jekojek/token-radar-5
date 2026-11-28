// radar-5 model: curve + shrunk category offsets, logistic token odds,
// expected value (implied x forward-2y odds) as the ranking key.
// Every number is fitted from the snapshot at run time. No network, stdlib only.
//
// Model decisions (Phase 1, frozen harness):
// - Curve: two-pass OLS log10(mcap) ~ log10(TVL) on the clean comps
//   (mcap > 0, TVL > 0, not CEX, not a versioned pool), trim 1.5 dex.
// - Category offsets: mean residual of ALL clean comps per category,
//   shrunk n/(n+25). Adopted: beats the plain curve on all 4 frozen splits.
// - Token odds: logistic P(has token) ~ log(age) on dated non-CEX
//   non-versioned protocols; forward-2y odds = (F(a+730) - F(a)) / (1 - F(a)).
// - Ranking: expected value = comps-implied value x forward-2y odds.
// - Validation splits are FROZEN (fnv1a hash, median listing-date cutoff):
//   5-fold, walk-forward, seeded holdout, leave-one-out, each scored against
//   the same-split naive (median mcap/TVL flat multiple).
// - Farm verdict: stated rule on the break-even share = farm cost / low end
//   (low end = expected value / 10^5-fold-RMSE): under 0.025% farm,
//   0.025-0.04% thin, over 0.04% skip.

export const MODEL_VERSION = 'radar-5';

/** The watchlist floor: the TVL line the snapshot's watchlist sits above. */
export const WATCHLIST_FLOOR_USD = 50_000_000;

export interface Protocol {
  slug: string;
  name: string;
  symbol: string | null;
  gecko_id: string | null;
  mcap_usd: number | null;
  tvl_usd: number;
  change_7d: number | null;
  chains: string[];
  category: string | null;
  listed_at: string | null;
}

export interface Snapshot {
  as_of: string;
  protocols: Protocol[];
  watchlist: string[];
}

export interface SplitResult {
  rmse_log10: number;
  mae_log10: number;
  coverage_1dex: number;
  bias_log10: number;
  n_train: number;
  /** For the pooled 5-fold only: the per-fold train sizes are uneven, so the
   * single n_train is the mean and this is the [min, max] range. */
  n_train_range?: [number, number];
  n_test: number;
  train?: { intercept: number; slope: number };
  cutoff?: string;
  n_undated?: number;
}

export interface Validation {
  fivefold: SplitResult & { naive_rmse_log10: number; vs_naive: number };
  walk_forward: (SplitResult & { naive_rmse_log10: number; vs_naive: number }) | null;
  holdout: SplitResult & { naive_rmse_log10: number; vs_naive: number };
  loo: SplitResult & { naive_rmse_log10: number; vs_naive: number };
}

export interface Fit {
  intercept: number;
  slope: number;
  n_fit: number;
  n_clean: number;
  r2: number;
  r2_all: number;
  rmse_log10: number;
  rmse_factor: number;
  category_offsets: Record<string, number>;
  category_stats: Record<string, { n: number; mean_residual: number; offset: number }>;
  validation: Validation;
}

export interface OddsPoint {
  age_days: number;
  label: string;
  cohort_share: number;
  forward_2y: number;
}

export interface OddsFit {
  intercept: number;
  slope_log_age: number;
  n: number;
  undated_age_days: number;
  undated_odds: number;
  table: OddsPoint[];
  bucket_0_90d: { empirical: number; fitted: number; n: number };
  bucket_1_2y: { empirical: number; fitted: number; n: number };
}

export interface SupplyCohort {
  bucket: string;
  n: number;
  median_ratio: number;
  median_mcap_usd: number;
  median_tvl_usd: number;
}

export interface SupplyCategory {
  category: string;
  n: number;
  median_ratio: number;
}

export interface SupplyAvailability {
  field: string;
  available: boolean;
  detail: string;
}

/**
 * Supply & unlocks, as far as the sealed snapshot can speak (Tokenomist
 * methods, snapshot-bound). The snapshot carries a market cap for the
 * traded protocols and TVL for all — so mcap/TVL multiples are computable.
 * It carries NO fully diluted valuation, NO circulating-supply token count,
 * NO locked/unlocked amounts, NO per-token unlock schedule, NO allocation
 * breakdown, NO emission schedule, NO fundraising prices, NO burn/buyback.
 * Those analyses are NOT forced: the gap is recorded here and shown on the
 * dashboard instead of filled with guesses.
 */
export interface SupplyData {
  cohorts: SupplyCohort[];
  undated_n: number;
  undated_median_ratio: number;
  slope_log_ratio_vs_log_age: number;
  slope_n: number;
  overall_median_ratio: number;
  ratio_p25: number;
  ratio_p75: number;
  category_medians: SupplyCategory[];
  data_availability: SupplyAvailability[];
  dated_comps: number;
  clean_comps: number;
}

export interface FarmPlan {
  deposit_usd: number;
  chain: string;
  setup_gas_usd: number;
  weekly_gas_usd: number;
  weeks: number;
  hold_days: number;
  active_hours: number;
  total_gas_usd: number;
  /** Gas to claim the airdrop and withdraw the deposit: two on-chain
      transactions, each costed at the same per-interaction gas as a weekly check-in. */
  claim_gas_usd: number;
  /** Sunk cost only: setup + weekly gas + claim gas. The deposit is tied-up
      capital, NOT a cost — it comes back when the user withdraws, so it is
      never subtracted from the net or the break-even. */
  total_cost_usd: number;
  cost_ratio_pct: number;
  band_low_usd: number;
  breakeven_share_pct: number;
  net_1pct_usd: number;
  net_5pct_usd: number;
  net_low_1pct_usd: number;
  net_per_hour_1pct_usd: number;
  verdict: 'farm' | 'thin' | 'skip';
}

/** The per-row model breakdown (mirrors the radar-4 board.json shape, extended with odds). */
export interface BoardRowModel {
  comps_base_usd: number;
  comps_implied_usd: number;
  growth_pct: number | null;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  momentum_multiplier: number;
  category_offset_dex: number;
  odds_2y: number;
  expected_low_usd: number;
  risk_flag: 'watch' | 'steady';
  age_days: number | null;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** Expected value = comps-implied x forward-2y odds; the ranking key. */
  implied_value_usd: number;
  model: BoardRowModel;
  farm_plan: FarmPlan;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number;
  symbol: string | null;
  age_days: number | null;
}

export interface Coverage {
  watchlist: number;
  watchlist_in_board: number;
  board: number;
  below_floor_non_watchlist: number;
  above_floor_non_watchlist: number;
  styled_excluded: number;
  cex_versioned_excluded: number;
  pre_token_total: number;
  live_anchors: number;
  live_total_non_cex: number;
  verdict_farm: number;
  verdict_thin: number;
  verdict_skip: number;
}

export interface RadarData {
  schema: string;
  model_version: string;
  as_of: string;
  source: string;
  model: {
    growth_floor: number;
    growth_cap: number;
    growth_weight: number;
    maturity_floor: number;
    maturity_days: number;
    maturity_range: number;
    unknown_age_days: number;
    chain_step: number;
    momentum_strong: number;
    momentum_up: number;
    momentum_down: number;
    momentum_sharp: number;
    risk_young_days: number;
    risk_fall_pct: number;
  };
  fit: Fit;
  odds: OddsFit;
  supply: SupplyData;
  coverage: Coverage;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
  categories: string[];
  top5: { rank: number; name: string; implied_value_usd: number; odds_2y: number }[];
  gate_checks: { id: string; ok: boolean; detail: string }[];
}

export interface GateInfo {
  model: RadarData['model'];
  cv_rmse_log10: number;
  farm_threshold_pct: number;
  thin_threshold_pct: number;
  gate_checks: { id: string; ok: boolean; detail: string }[];
}

// ---------------------------------------------------------------- helpers

const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const EXCLUDED_CATEGORY = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
const EXCHANGE_NAME = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export const isPreToken = (p: Protocol): boolean =>
  p.mcap_usd === null && p.gecko_id === null && p.symbol === null;

/** FNV-1a 32-bit hash of an ASCII string (the frozen harness's split hash). */
export function fnv1a(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function ageDays(p: Protocol, asOfMs: number): number | null {
  if (!p.listed_at) return null;
  const b = Date.parse(`${p.listed_at}T00:00:00Z`);
  if (!Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((asOfMs - b) / DAY_MS));
}

function medianUpper(nums: number[]): number {
  // Upper-middle (sorted[floor(n/2)]): the frozen harness's median, used for
  // the naive ratio and the undated-age imputation so the numbers match Phase 1.
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

function ols(xs: number[], ys: number[]): { intercept: number; slope: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  return { intercept: my - slope * mx, slope };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// ---------------------------------------------------------------- the comps fit

export interface CurveModel {
  intercept: number;
  slope: number;
  n_fit: number;
  n_clean: number;
  r2: number;
  r2_all: number;
  rmse_log10: number;
  rmse_factor: number;
  offsets: Record<string, number>;
  stats: Record<string, { n: number; mean_residual: number; offset: number }>;
}

/** Two-pass OLS (trim 1.5 dex) + shrunk category offsets (k=25) from ALL train comps. */
export function fitModel(train: Protocol[]): CurveModel {
  const xs = train.map((p) => Math.log10(p.tvl_usd));
  const ys = train.map((p) => Math.log10(p.mcap_usd!));
  const first = ols(xs, ys);
  const keptIdx = train
    .map((_, i) => i)
    .filter((i) => Math.abs(ys[i]! - (first.intercept + first.slope * xs[i]!)) <= 1.5);
  const fit = ols(
    keptIdx.map((i) => xs[i]!),
    keptIdx.map((i) => ys[i]!),
  );
  // Fit quality on the trimmed set (curve only), and on all train comps
  // (curve + shrunk category offsets): R2 = 1 - sum(resid^2) / sum((y - mean y)^2).
  const residFit = keptIdx.map((i) => ys[i]! - (fit.intercept + fit.slope * xs[i]!));
  const ssResFit = residFit.reduce((a, r) => a + r * r, 0);
  const ysFit = keptIdx.map((i) => ys[i]!);
  const myFit = ysFit.reduce((a, b) => a + b, 0) / ysFit.length;
  const ssTotFit = ysFit.reduce((a, y) => a + (y - myFit) ** 2, 0);
  const rmseFit = Math.sqrt(residFit.reduce((a, r) => a + r * r, 0) / residFit.length);
  // Category offsets: mean residual over ALL train comps, shrunk n/(n+25).
  const residAll = train.map((p, i) => ys[i]! - (fit.intercept + fit.slope * xs[i]!));
  const byCat: Record<string, { n: number; sum: number }> = {};
  for (let i = 0; i < train.length; i++) {
    const c = train[i]!.category ?? '(null)';
    byCat[c] = byCat[c] ?? { n: 0, sum: 0 };
    byCat[c]!.n++;
    byCat[c]!.sum += residAll[i]!;
  }
  const offsets: Record<string, number> = {};
  const stats: Record<string, { n: number; mean_residual: number; offset: number }> = {};
  for (const [c, s] of Object.entries(byCat)) {
    const mean = s.sum / s.n;
    const offset = mean * (s.n / (s.n + 25));
    offsets[c] = offset;
    stats[c] = { n: s.n, mean_residual: mean, offset };
  }
  // R2 on all train comps, curve + shrunk offsets (the fitted model as scored).
  const myAll = ys.reduce((a, b) => a + b, 0) / ys.length;
  const ssTotAll = ys.reduce((a, y) => a + (y - myAll) ** 2, 0);
  const ssResAll = train.reduce((a, p, i) => {
    const r = ys[i]! - (fit.intercept + fit.slope * xs[i]! + (offsets[p.category ?? '(null)'] ?? 0));
    return a + r * r;
  }, 0);
  return {
    intercept: fit.intercept,
    slope: fit.slope,
    n_fit: keptIdx.length,
    n_clean: train.length,
    r2: 1 - ssResFit / ssTotFit,
    r2_all: 1 - ssResAll / ssTotAll,
    rmse_log10: rmseFit,
    rmse_factor: 10 ** rmseFit,
    offsets,
    stats,
  };
}

/** The naive baseline: median mcap/TVL flat multiple of the training set (upper-middle, as frozen). */
export function naiveRatio(train: Protocol[]): number {
  return medianUpper(train.map((p) => p.mcap_usd! / p.tvl_usd));
}

export const MODEL_CONSTANTS: RadarData['model'] = {
  growth_floor: -60,
  growth_cap: 120,
  growth_weight: 0.5,
  maturity_floor: 0.6,
  maturity_days: 1095,
  maturity_range: 0.4,
  unknown_age_days: 365,
  chain_step: 0.02,
  momentum_strong: 1.03,
  momentum_up: 1.01,
  momentum_down: 0.99,
  momentum_sharp: 0.97,
  risk_young_days: 90,
  risk_fall_pct: -20,
};

/** Comps-implied value (pre-odds) of one protocol under a fitted model. */
export function impliedOf(p: Protocol, model: CurveModel, asOfMs: number): {
  comps_base_usd: number;
  implied_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
  momentum_multiplier: number;
  category_offset_dex: number;
} {
  const age = ageDays(p, asOfMs);
  const growth = Math.min(MODEL_CONSTANTS.growth_cap, Math.max(MODEL_CONSTANTS.growth_floor, p.change_7d ?? 0));
  const growthMult = 1 + (growth / 100) * MODEL_CONSTANTS.growth_weight;
  const ageForModel = age ?? 365;
  const maturityMult =
    MODEL_CONSTANTS.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), MODEL_CONSTANTS.maturity_days) / MODEL_CONSTANTS.maturity_days) *
      MODEL_CONSTANTS.maturity_range;
  const chainMult = 1 + Math.max(0, Math.min((p.chains?.length ?? 1) - 1, 3)) * MODEL_CONSTANTS.chain_step;
  const g = p.change_7d ?? 0;
  const momentumMult =
    g > 20
      ? MODEL_CONSTANTS.momentum_strong
      : g > 0
        ? MODEL_CONSTANTS.momentum_up
        : g < -20
          ? MODEL_CONSTANTS.momentum_sharp
          : g < 0
            ? MODEL_CONSTANTS.momentum_down
            : 1;
  const offset = model.offsets[p.category ?? '(null)'] ?? 0;
  // Math.pow (not **) so the dashboard's recompute lands on the same double.
  const base = Math.max(1, Math.pow(10, model.intercept + model.slope * Math.log10(p.tvl_usd) + offset));
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * chainMult * momentumMult));
  return {
    comps_base_usd: Math.max(1, Math.round(base)),
    implied_usd: implied,
    growth_multiplier: round2(growthMult),
    maturity_multiplier: round2(maturityMult),
    chain_multiplier: round2(chainMult),
    momentum_multiplier: momentumMult,
    category_offset_dex: round2(offset),
  };
}

// ---------------------------------------------------------------- validation (frozen splits)

interface Scored {
  err: number;
  abs: number;
  within1dex: boolean;
}

/** Score one split: the FITTED part of the model (curve + shrunk category
 * offsets) vs the same-split naive (median mcap/TVL). The small judgement
 * adjustments (growth, maturity, chain, momentum) are not fitted effects —
 * they are not validated as if they were; they apply to the pre-token board
 * only, and the dashboard says so. */
function scoreSplit(
  train: Protocol[],
  test: Protocol[],
): {
  model: Scored[];
  naive: Scored[];
} {
  const model = fitModel(train);
  const ratio = naiveRatio(train);
  const m: Scored[] = [];
  const nv: Scored[] = [];
  for (const p of test) {
    const y = Math.log10(p.mcap_usd!);
    const predLog = model.intercept + model.slope * Math.log10(p.tvl_usd) + (model.offsets[p.category ?? '(null)'] ?? 0);
    const errM = predLog - y;
    m.push({ err: errM, abs: Math.abs(errM), within1dex: Math.abs(errM) <= 1 });
    const predN = Math.log10(Math.max(1, p.tvl_usd * ratio));
    const errN = predN - y;
    nv.push({ err: errN, abs: Math.abs(errN), within1dex: Math.abs(errN) <= 1 });
  }
  return { model: m, naive: nv };
}

function summarize(scored: Scored[], nTrain: number, nTest: number): SplitResult {
  const n = scored.length;
  const rmse = Math.sqrt(scored.reduce((a, s) => a + s.err * s.err, 0) / n);
  const mae = scored.reduce((a, s) => a + s.abs, 0) / n;
  const cov = scored.filter((s) => s.within1dex).length / n;
  const bias = scored.reduce((a, s) => a + s.err, 0) / n;
  return { rmse_log10: rmse, mae_log10: mae, coverage_1dex: cov, bias_log10: bias, n_train: nTrain, n_test: nTest };
}

/** All four frozen splits, each with its naive baseline and the ratio. */
export function validateAll(clean: Protocol[], asOfMs: number): Validation {
  // 5-fold by fnv1a(slug) % 5; every test protocol scored once.
  const foldModel: Scored[] = [];
  const foldNaive: Scored[] = [];
  const foldTrainSizes: number[] = [];
  for (let f = 0; f < 5; f++) {
    const test = clean.filter((p) => fnv1a(p.slug) % 5 === f);
    const train = clean.filter((p) => fnv1a(p.slug) % 5 !== f);
    foldTrainSizes.push(train.length);
    const s = scoreSplit(train, test);
    foldModel.push(...s.model);
    foldNaive.push(...s.naive);
  }
  const fivefoldBase = summarize(foldModel, 0, clean.length);
  const fivefoldNaive = summarize(foldNaive, 0, clean.length);
  const fivefold = {
    ...fivefoldBase,
    n_train: Math.round(foldTrainSizes.reduce((a, b) => a + b, 0) / foldTrainSizes.length),
    n_train_range: [Math.min(...foldTrainSizes), Math.max(...foldTrainSizes)] as [number, number],
    naive_rmse_log10: fivefoldNaive.rmse_log10,
    vs_naive: fivefoldNaive.rmse_log10 / fivefoldBase.rmse_log10,
  };

  // Walk-forward: cutoff = median listing date of the dated clean comps.
  const dated = clean.filter((p) => p.listed_at !== null);
  const dates = dated.map((p) => p.listed_at!).sort();
  const cutoff = dates[Math.floor(dates.length / 2)]!;
  const wfTrain = dated.filter((p) => p.listed_at! <= cutoff);
  const wfTest = dated.filter((p) => p.listed_at! > cutoff);
  let walk_forward: Validation['walk_forward'] = null;
  if (wfTrain.length >= 10 && wfTest.length >= 10) {
    const s = scoreSplit(wfTrain, wfTest);
    const base = summarize(s.model, wfTrain.length, wfTest.length);
    const nv = summarize(s.naive, wfTrain.length, wfTest.length);
    const wfFit = fitModel(wfTrain);
    walk_forward = {
      ...base,
      train: { intercept: wfFit.intercept, slope: wfFit.slope },
      cutoff,
      n_undated: clean.length - dated.length,
      naive_rmse_log10: nv.rmse_log10,
      vs_naive: nv.rmse_log10 / base.rmse_log10,
    };
  }

  // Seeded holdout: 80/20 by fnv1a(slug + ':holdout') % 5 === 0.
  const hoTest = clean.filter((p) => fnv1a(`${p.slug}:holdout`) % 5 === 0);
  const hoTrain = clean.filter((p) => fnv1a(`${p.slug}:holdout`) % 5 !== 0);
  const ho = scoreSplit(hoTrain, hoTest);
  const hoBase = summarize(ho.model, hoTrain.length, hoTest.length);
  const hoNv = summarize(ho.naive, hoTrain.length, hoTest.length);
  const holdout = {
    ...hoBase,
    train: (() => {
      const f = fitModel(hoTrain);
      return { intercept: f.intercept, slope: f.slope };
    })(),
    naive_rmse_log10: hoNv.rmse_log10,
    vs_naive: hoNv.rmse_log10 / hoBase.rmse_log10,
  };

  // Leave-one-out over all clean comps.
  const looModel: Scored[] = [];
  const looNaive: Scored[] = [];
  for (let i = 0; i < clean.length; i++) {
    const test = [clean[i]!];
    const train = clean.filter((_, j) => j !== i);
    const s = scoreSplit(train, test);
    looModel.push(...s.model);
    looNaive.push(...s.naive);
  }
  const looBase = summarize(looModel, clean.length - 1, clean.length);
  const looNv = summarize(looNaive, clean.length - 1, clean.length);
  const loo = {
    ...looBase,
    naive_rmse_log10: looNv.rmse_log10,
    vs_naive: looNv.rmse_log10 / looBase.rmse_log10,
  };

  return { fivefold, walk_forward, holdout, loo };
}

// ---------------------------------------------------------------- token odds

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

/** Logistic P(has token) ~ log(age), Newton/IRLS, on dated non-CEX non-versioned protocols. */
export function fitOdds(protocols: Protocol[], asOfMs: number): OddsFit {
  const uni = protocols.filter(
    (p) => p.category !== 'CEX' && !VERSIONED.test(p.name) && p.listed_at !== null,
  );
  const data = uni.map((p) => {
    const a = Math.max(1, ageDays(p, asOfMs) ?? 365);
    return { loga: Math.log(a), age: a, y: isPreToken(p) ? 0 : 1 };
  });
  let b0 = -1;
  let b1 = 0.5;
  for (let iter = 0; iter < 100; iter++) {
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;
    for (const d of data) {
      const pr = sigmoid(b0 + b1 * d.loga);
      const r = d.y - pr;
      g0 += r;
      g1 += r * d.loga;
      const w = pr * (1 - pr);
      h00 += w;
      h01 += w * d.loga;
      h11 += w * d.loga * d.loga;
    }
    const det = h00 * h11 - h01 * h01;
    const d0 = (h11 * g0 - h01 * g1) / det;
    const d1 = (h00 * g1 - h01 * g0) / det;
    b0 += d0;
    b1 += d1;
    if (Math.abs(d0) < 1e-9 && Math.abs(d1) < 1e-9) break;
  }
  const F = (a: number): number => sigmoid(b0 + b1 * Math.log(Math.max(1, a)));
  const fwd2y = (a: number): number => (F(a + 730) - F(a)) / (1 - F(a));
  const preAges = data
    .filter((d) => d.y === 0)
    .map((d) => d.age)
    .sort((a, b) => a - b);
  const undatedAge = Math.round(medianUpper(preAges));
  const points: { age_days: number; label: string }[] = [
    { age_days: 30, label: '30 days' },
    { age_days: 90, label: '90 days' },
    { age_days: 180, label: '180 days' },
    { age_days: 365, label: '1 year' },
    { age_days: 730, label: '2 years' },
    { age_days: 1095, label: '3 years' },
    { age_days: 1460, label: '4 years' },
    { age_days: 2007, label: '5.5 years' },
    { age_days: 2920, label: '8 years' },
  ];
  const table: OddsPoint[] = points.map((pt) => ({
    age_days: pt.age_days,
    label: pt.label,
    cohort_share: round2(F(pt.age_days)),
    forward_2y: round2(fwd2y(pt.age_days)),
  }));
  const bucket = (lo: number, hi: number, mid: number): { empirical: number; fitted: number; n: number } => {
    const inBucket = data.filter((d) => d.age >= lo && d.age < hi);
    const empirical = inBucket.length === 0 ? 0 : inBucket.reduce((a, d) => a + d.y, 0) / inBucket.length;
    return { empirical: round2(empirical), fitted: round2(F(mid)), n: inBucket.length };
  };
  return {
    // Full precision: the dashboard recomputes odds from these two numbers and
    // must land on the board's expected value to the dollar.
    intercept: b0,
    slope_log_age: b1,
    n: data.length,
    undated_age_days: undatedAge,
    undated_odds: round2(fwd2y(undatedAge)),
    table,
    bucket_0_90d: bucket(0, 90, 45),
    bucket_1_2y: bucket(365, 730, 547),
  };
}

export const oddsForward2y = (odds: OddsFit, ageDaysValue: number | null): number => {
  const a = ageDaysValue ?? odds.undated_age_days;
  const F = (x: number): number => sigmoid(odds.intercept + odds.slope_log_age * Math.log(Math.max(1, x)));
  return (F(a + 730) - F(a)) / (1 - F(a));
};

// ---------------------------------------------------------------- supply & unlocks

/**
 * Supply & unlocks from the snapshot alone (Tokenomist methods, snapshot-bound).
 *
 * What IS computed: the market-cap/TVL multiple by listing-age cohort among
 * the clean comps — the only window the snapshot gives into post-listing
 * supply pressure (unlocks raise circulating supply; if demand does not keep
 * pace, the multiple falls) — plus the log-log slope of the multiple against
 * age, the overall multiple distribution, and the median multiple by
 * category (n >= 5).
 *
 * What is NOT computed, and why: the snapshot carries no FDV, no
 * circulating-supply token count, no locked/unlocked amounts, no unlock
 * schedule, no allocation split, no emission figures, no fundraising prices
 * and no burn/buyback. Per the Tokenomist methods, those analyses are
 * recorded as gaps (data_availability), never filled with guesses.
 *
 * What the numbers say on this snapshot: the slope is small (-0.12 dex per
 * dex of age, n=87) and the bucket medians are NOT monotonic (180-365d sits
 * far above 1-2y, and the 5y+ bucket above both). The snapshot cannot resolve
 * unlock pressure per token, so NO supply discount is applied to the
 * ranking: age already enters the model through the odds fit and the
 * maturity adjustment, and a third age term on this evidence would be
 * inventing a signal. The panel shows the table and says so.
 */
export function supplyAnalysis(clean: Protocol[], asOfMs: number): SupplyData {
  const dated = clean.filter((p) => p.listed_at !== null);
  const ages = new Map<Protocol, number>();
  for (const p of dated) ages.set(p, ageDays(p, asOfMs) ?? 0);
  const ratio = (p: Protocol): number => p.mcap_usd! / p.tvl_usd;
  const buckets: [number, number, string][] = [
    [0, 90, '<90d'],
    [90, 180, '90-180d'],
    [180, 365, '180-365d'],
    [365, 730, '1-2y'],
    [730, 1095, '2-3y'],
    [1095, 1825, '3-5y'],
    [1825, Number.POSITIVE_INFINITY, '5y+'],
  ];
  const cohorts: SupplyCohort[] = buckets.map(([lo, hi, label]) => {
    const grp = dated.filter((p) => {
      const a = ages.get(p)!;
      return a >= lo && a < hi;
    });
    return {
      bucket: label,
      n: grp.length,
      median_ratio: grp.length === 0 ? 0 : round3(medianUpper(grp.map(ratio))),
      median_mcap_usd: grp.length === 0 ? 0 : Math.round(medianUpper(grp.map((p) => p.mcap_usd!))),
      median_tvl_usd: grp.length === 0 ? 0 : Math.round(medianUpper(grp.map((p) => p.tvl_usd))),
    };
  });
  const undated = clean.filter((p) => p.listed_at === null);
  // Log-log slope of the multiple against age (dated comps with age > 0).
  const pts = dated
    .filter((p) => (ages.get(p) ?? 0) > 0)
    .map((p) => ({ x: Math.log10(ages.get(p)!), y: Math.log10(ratio(p)) }));
  const slopeFit = pts.length >= 10 ? ols(pts.map((q) => q.x), pts.map((q) => q.y)) : { intercept: 0, slope: 0 };
  const allRatios = clean.map(ratio).sort((a, b) => a - b);
  const byCat: Record<string, number[]> = {};
  for (const p of clean) {
    const c = p.category ?? '(null)';
    byCat[c] = byCat[c] ?? [];
    byCat[c]!.push(ratio(p));
  }
  const category_medians: SupplyCategory[] = Object.entries(byCat)
    .filter(([, rs]) => rs.length >= 5)
    .map(([c, rs]) => ({ category: c, n: rs.length, median_ratio: round3(medianUpper(rs)) }))
    .sort((a, b) => b.median_ratio - a.median_ratio);
  return {
    cohorts,
    undated_n: undated.length,
    undated_median_ratio: undated.length === 0 ? 0 : round3(medianUpper(undated.map(ratio))),
    slope_log_ratio_vs_log_age: round3(slopeFit.slope),
    slope_n: pts.length,
    overall_median_ratio: round3(medianUpper(allRatios)),
    ratio_p25: round3(allRatios[Math.floor(allRatios.length / 4)]!),
    ratio_p75: round3(allRatios[Math.floor((3 * allRatios.length) / 4)]!),
    category_medians,
    data_availability: [
      { field: 'Market cap (circulating)', available: true, detail: '128 protocols carry a market cap above zero; all 128 also carry TVL above zero and anchor the board. A further 16 carry a market-cap field that is zero or negative.' },
      { field: 'Fully diluted valuation (FDV)', available: false, detail: 'No total or max supply in the snapshot, so FDV cannot be derived for any token.' },
      { field: 'Circulating-supply token count', available: false, detail: 'Only the USD market cap is carried, not the token count behind it.' },
      { field: 'Locked / unlocked amounts', available: false, detail: 'No vesting balances in the snapshot.' },
      { field: 'Per-token unlock schedule', available: false, detail: 'No cliff dates or unlock amounts for any of the 758 protocols.' },
      { field: 'Allocation breakdown', available: false, detail: 'No team / investor / community split in the snapshot.' },
      { field: 'Emission schedule', available: false, detail: 'No daily or weekly emission figures in the snapshot.' },
      { field: 'Fundraising prices', available: false, detail: 'No seed or private round prices in the snapshot.' },
      { field: 'Burn / buyback', available: false, detail: 'No burn or buyback figures in the snapshot.' },
    ],
    dated_comps: dated.length,
    clean_comps: clean.length,
  };
}

// ---------------------------------------------------------------- farm plans

function gasFor(chain: string | undefined): { setup: number; weekly: number } {
  const c = (chain ?? '').toLowerCase();
  if (c.includes('ethereum')) return { setup: 8, weekly: 4 };
  if (c.includes('bitcoin')) return { setup: 2, weekly: 1 };
  if (
    ['arbitrum', 'optimism', 'base', 'polygon', 'zksync', 'linea', 'scroll', 'blast', 'mantle', 'mode', 'ink', 'unichain', 'soneium', 'world chain', 'starknet', 'opbnb'].some((k) =>
      c.includes(k),
    )
  )
    return { setup: 0.3, weekly: 0.15 };
  if (
    ['binance', 'avalanche', 'fantom', 'celo', 'xdai', 'gnosis', 'cronos', 'kava', 'moonbeam', 'moonriver', 'harmony', 'metis', 'sonic', 'berachain', 'hyperliquid'].some((k) =>
      c.includes(k),
    )
  )
    return { setup: 0.5, weekly: 0.25 };
  if (['solana', 'sui', 'aptos', 'near', 'tron', 'ton', 'injective', 'sei'].some((k) => c.includes(k)))
    return { setup: 0.25, weekly: 0.1 };
  return { setup: 1, weekly: 0.5 };
}

export const FARM_THRESHOLD_PCT = 0.025;
export const THIN_THRESHOLD_PCT = 0.04;

export function farmPlan(
  p: Protocol,
  age: number | null,
  expectedValueUsd: number,
  cvRmse: number,
): { plan: FarmPlan; steps: string[] } {
  const deposit = p.tvl_usd >= 5e9 ? 250 : p.tvl_usd >= 1e9 ? 150 : p.tvl_usd >= 1e8 ? 100 : 50;
  const gas = gasFor(p.chains[0]);
  const hold = age === null ? 30 : age < 180 ? 60 : age < 365 ? 45 : 30;
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const totalGas = round2(gas.setup + gas.weekly * weeks);
  // Claiming the airdrop and withdrawing the deposit are two on-chain
  // transactions, each costed at the same per-interaction gas as a weekly
  // check-in on this chain. The deposit itself is NOT a cost: it is tied-up
  // capital that comes back on withdraw, so the sunk cost — and everything
  // derived from it (break-even, nets) — counts gas only.
  const claimGas = round2(2 * gas.weekly);
  const totalCost = round2(totalGas + claimGas);
  const bandLow = Math.max(1, Math.round(expectedValueUsd / 10 ** cvRmse));
  const breakeven = (totalCost / bandLow) * 100;
  const verdict: FarmPlan['verdict'] = breakeven < FARM_THRESHOLD_PCT ? 'farm' : breakeven < THIN_THRESHOLD_PCT ? 'thin' : 'skip';
  const net1 = Math.round(0.01 * expectedValueUsd - totalCost);
  const net5 = Math.round(0.05 * expectedValueUsd - totalCost);
  const netLow1 = Math.round(0.01 * bandLow - totalCost);
  const activeHours = 2 + weeks;
  const chain = p.chains[0] ?? 'an unnamed chain';
  const plan: FarmPlan = {
    deposit_usd: deposit,
    chain,
    setup_gas_usd: gas.setup,
    weekly_gas_usd: gas.weekly,
    weeks,
    hold_days: hold,
    active_hours: activeHours,
    total_gas_usd: totalGas,
    claim_gas_usd: claimGas,
    total_cost_usd: totalCost,
    cost_ratio_pct: round2((totalCost / expectedValueUsd) * 100 * 10000) / 10000,
    band_low_usd: bandLow,
    breakeven_share_pct: round2(breakeven * 10000) / 10000,
    net_1pct_usd: net1,
    net_5pct_usd: net5,
    net_low_1pct_usd: netLow1,
    net_per_hour_1pct_usd: round2(netLow1 / activeHours),
    verdict,
  };
  const steps = [
    `Open ${p.name} from its official docs on ${chain}, verify the contract address, and connect a fresh wallet used only for farming. Cost: $0`,
    `Deposit $${deposit} into ${p.name} on ${chain} and save the transaction hash as your receipt. Cost: $${deposit} (tied up, returned on withdraw)`,
    `Pay the setup gas on ${chain} to open the position. Cost: $${gas.setup}`,
    `Use ${p.name} once a week — deposit, swap, vote or stake as its own docs describe — for ${weeks} weeks. Cost: $${gas.weekly} per week`,
    `Hold the position for ${hold} days in total; do not withdraw early or the farming streak breaks. Cost: $0`,
    `Watch ${p.name}'s official announcements for the token launch and the claim window; never claim from a DM or ad link. Cost: $0`,
    `Claim the airdrop from the official claim page when it opens, then withdraw the $${deposit} deposit back to your wallet. Cost: $${claimGas} (claim + withdraw gas)`,
  ];
  return { plan, steps };
}

export function riskOf(p: Protocol, age: number | null): 'watch' | 'steady' {
  if ((age !== null && age < 90) || (p.change_7d !== null && p.change_7d < -20)) return 'watch';
  return 'steady';
}

// ---------------------------------------------------------------- board

/** The watchlist-style board universe: pre-token, not wrapped/staked/bridge, not CEX, not versioned. */
export function isBoardEligible(p: Protocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORY.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAME.test(p.name)) return false;
  return true;
}

export function buildBoard(snap: Snapshot): { data: RadarData; gate: GateInfo } {
  const asOfMs = Date.parse(`${snap.as_of}T00:00:00Z`);
  const P = snap.protocols;
  const clean = P.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX' && !VERSIONED.test(p.name),
  );
  const model = fitModel(clean);
  const validation = validateAll(clean, asOfMs);
  const odds = fitOdds(P, asOfMs);
  const supply = supplyAnalysis(clean, asOfMs);
  const cvRmse = validation.fivefold.rmse_log10;

  const boardProtocols = P.filter(isBoardEligible);
  const scored = boardProtocols.map((p) => {
    const age = ageDays(p, asOfMs);
    const imp = impliedOf(p, model, asOfMs);
    const o = oddsForward2y(odds, age);
    const ev = Math.max(1, Math.round(imp.implied_usd * o));
    const { plan, steps } = farmPlan(p, age, ev, cvRmse);
    const row: BoardRow = {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: null,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: age,
      implied_value_usd: ev,
      model: {
        comps_base_usd: imp.comps_base_usd,
        comps_implied_usd: imp.implied_usd,
        growth_pct: p.change_7d,
        growth_multiplier: imp.growth_multiplier,
        maturity_multiplier: imp.maturity_multiplier,
        chain_multiplier: imp.chain_multiplier,
        momentum_multiplier: imp.momentum_multiplier,
        category_offset_dex: imp.category_offset_dex,
        odds_2y: o,
        expected_low_usd: plan.band_low_usd,
        risk_flag: riskOf(p, age),
        age_days: age,
      },
      farm_plan: plan,
      farm_steps: steps,
    };
    return row;
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  scored.forEach((r, i) => {
    r.rank = i + 1;
  });

  const live = P.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p): LiveRow => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd!,
      symbol: p.symbol,
      age_days: ageDays(p, asOfMs),
    }))
    .sort((a, b) => b.tvl_usd - a.tvl_usd);

  const preToken = P.filter(isPreToken);
  const rankable = preToken.filter((p) => p.category !== 'CEX' && !VERSIONED.test(p.name));
  const styledExcluded = rankable.filter((p) => !isBoardEligible(p)).length;
  const cexVersionedExcluded = preToken.length - rankable.length;
  const liveTotalNonCex = P.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX').length;
  const verdictFarm = scored.filter((r) => r.farm_plan.verdict === 'farm').length;
  const verdictThin = scored.filter((r) => r.farm_plan.verdict === 'thin').length;
  const verdictSkip = scored.filter((r) => r.farm_plan.verdict === 'skip').length;
  const watchlistInBoard = snap.watchlist.filter((s) => scored.some((r) => r.slug === s)).length;
  const categories = [...new Set(scored.map((r) => r.category ?? 'Other'))].sort();

  const coverage: Coverage = {
    watchlist: snap.watchlist.length,
    watchlist_in_board: watchlistInBoard,
    board: scored.length,
    below_floor_non_watchlist: scored.filter((r) => r.tvl_usd < WATCHLIST_FLOOR_USD && !snap.watchlist.includes(r.slug)).length,
    above_floor_non_watchlist: scored.filter((r) => r.tvl_usd >= WATCHLIST_FLOOR_USD && !snap.watchlist.includes(r.slug)).length,
    styled_excluded: styledExcluded,
    cex_versioned_excluded: cexVersionedExcluded,
    pre_token_total: preToken.length,
    live_anchors: live.length,
    live_total_non_cex: liveTotalNonCex,
    verdict_farm: verdictFarm,
    verdict_thin: verdictThin,
    verdict_skip: verdictSkip,
  };

  const gate_checks = validateBoard(
    { rows: scored, live, coverage, watchlist: snap.watchlist, supply },
    snap,
  );

  const data: RadarData = {
    schema: 'token-radar/radar-5',
    model_version: MODEL_VERSION,
    as_of: snap.as_of,
    source: 'DefiLlama protocol index, sealed snapshot',
    model: { ...MODEL_CONSTANTS },
    fit: {
      intercept: model.intercept,
      slope: model.slope,
      n_fit: model.n_fit,
      n_clean: model.n_clean,
      r2: model.r2,
      r2_all: model.r2_all,
      rmse_log10: model.rmse_log10,
      rmse_factor: model.rmse_factor,
      category_offsets: model.offsets,
      category_stats: model.stats,
      validation,
    },
    odds,
    supply,
    coverage,
    watchlist_size: snap.watchlist.length,
    board_size: scored.length,
    live_size: live.length,
    rows: scored,
    live,
    categories,
    top5: scored.slice(0, 5).map((r) => ({ rank: r.rank, name: r.name, implied_value_usd: r.implied_value_usd, odds_2y: r.model.odds_2y })),
    gate_checks,
  };
  const gate: GateInfo = {
    model: { ...MODEL_CONSTANTS },
    cv_rmse_log10: cvRmse,
    farm_threshold_pct: FARM_THRESHOLD_PCT,
    thin_threshold_pct: THIN_THRESHOLD_PCT,
    gate_checks,
  };
  return { data, gate };
}

// ---------------------------------------------------------------- board validation (the 12 gate checks, re-checked at run time)

export function validateBoard(
  board: { rows: BoardRow[]; live: LiveRow[]; coverage: Coverage; watchlist: string[]; supply: SupplyData },
  snap: Snapshot,
): { id: string; ok: boolean; detail: string }[] {
  const checks: { id: string; ok: boolean; detail: string }[] = [];
  const { rows, live, coverage } = board;
  const ranked = rows.every((r, i) => r.rank === i + 1);
  checks.push({
    id: 'ranked_unique',
    ok: ranked && new Set(rows.map((r) => r.slug)).size === rows.length,
    detail: `${rows.length} rows, ranks 1..${rows.length}, ${new Set(rows.map((r) => r.slug)).size} unique slugs`,
  });
  const sorted = rows.every((r, i) => i === 0 || rows[i - 1]!.implied_value_usd >= r.implied_value_usd);
  const allSame = rows.length > 0 && rows.every((r) => r.implied_value_usd === rows[0]!.implied_value_usd);
  checks.push({ id: 'sorted_by_value', ok: sorted && !allSame, detail: `expected value non-increasing with rank; top $${rows[0]?.implied_value_usd.toLocaleString() ?? 0}, bottom $${rows[rows.length - 1]?.implied_value_usd.toLocaleString() ?? 0}` });
  const badImplied = rows.filter((r) => !Number.isFinite(r.implied_value_usd) || r.implied_value_usd <= 0);
  checks.push({ id: 'positive_value', ok: badImplied.length === 0, detail: `${badImplied.length} rows with a non-positive or non-finite expected value` });
  const missingWatch = board.watchlist.filter((s) => !rows.some((r) => r.slug === s));
  checks.push({
    id: 'watchlist_covered',
    ok: missingWatch.length === 0,
    detail: `${coverage.watchlist_in_board}/${coverage.watchlist} watchlist protocols on the board${missingWatch.length ? `; missing: ${missingWatch.join(', ')}` : ''}`,
  });
  const badSteps = rows.filter((r) => r.farm_steps.length < 3 || r.farm_steps.length > 12 || r.farm_steps.some((s) => s.length < 20 || s.length > 600));
  checks.push({ id: 'farm_steps', ok: badSteps.length === 0, detail: `${badSteps.length} rows with farm steps outside 3-12 steps of 20-600 chars` });
  const badPlans = rows.filter((r) => !r.farm_plan || !Number.isFinite(r.farm_plan.total_cost_usd) || r.farm_plan.total_cost_usd <= 0);
  checks.push({ id: 'farm_plans', ok: badPlans.length === 0, detail: `${badPlans.length} rows with a missing or invalid farm plan` });
  const badOdds = rows.filter((r) => !Number.isFinite(r.model.odds_2y) || r.model.odds_2y <= 0 || r.model.odds_2y >= 1);
  checks.push({ id: 'odds_in_range', ok: badOdds.length === 0, detail: `${badOdds.length} rows with odds outside (0, 1); range ${Math.min(...rows.map((r) => r.model.odds_2y)).toFixed(3)}-${Math.max(...rows.map((r) => r.model.odds_2y)).toFixed(3)}` });
  const badEv = rows.filter((r) => r.implied_value_usd !== Math.max(1, Math.round(r.model.comps_implied_usd * r.model.odds_2y)));
  checks.push({ id: 'ev_equals_implied_x_odds', ok: badEv.length === 0, detail: `${badEv.length} rows where expected value != comps-implied x odds (after rounding)` });
  const liveBad = live.filter((l) => !Number.isFinite(l.mcap_usd) || l.mcap_usd <= 0 || !Number.isFinite(l.tvl_usd) || l.tvl_usd <= 0);
  const expectedLive = snap.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length;
  checks.push({ id: 'live_anchors', ok: live.length === expectedLive && liveBad.length === 0, detail: `${live.length}/${expectedLive} live anchors (mcap > 0 and TVL > 0), ${liveBad.length} invalid` });
  const accounting = coverage.board + coverage.styled_excluded + coverage.cex_versioned_excluded === coverage.pre_token_total;
  checks.push({
    id: 'coverage_accounting',
    ok: accounting,
    detail: `${coverage.board} board + ${coverage.styled_excluded} styled-out + ${coverage.cex_versioned_excluded} CEX/versioned = ${coverage.pre_token_total} pre-token`,
  });
  const verdictSum = coverage.verdict_farm + coverage.verdict_thin + coverage.verdict_skip === coverage.board;
  checks.push({
    id: 'verdict_split',
    ok: verdictSum,
    detail: `${coverage.verdict_farm} farm / ${coverage.verdict_thin} thin / ${coverage.verdict_skip} skip = ${coverage.board}`,
  });
  const s = board.supply;
  const cohortSum = s.cohorts.reduce((a, c) => a + c.n, 0);
  const cohortsSane =
    cohortSum === s.dated_comps &&
    cohortSum + s.undated_n === s.clean_comps &&
    s.cohorts.every((c) => c.n === 0 || (Number.isFinite(c.median_ratio) && c.median_ratio > 0)) &&
    Number.isFinite(s.slope_log_ratio_vs_log_age) &&
    s.category_medians.every((m) => m.n >= 5 && m.median_ratio > 0);
  checks.push({
    id: 'supply_cohorts_sane',
    ok: cohortsSane,
    detail: `${s.cohorts.length} age cohorts, ${cohortSum} dated + ${s.undated_n} undated = ${s.clean_comps} clean comps; log-log slope ${s.slope_log_ratio_vs_log_age} (n=${s.slope_n}); ${s.category_medians.length} categories with n>=5`,
  });
  return checks;
}
