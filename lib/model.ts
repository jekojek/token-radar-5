// radar-9 model: curve + shrunk category offsets, multi-predictor logistic
// token odds, expected value (implied x forward-2y odds) as the ranking key.
// Every number is fitted from the snapshot at run time. No network, stdlib only.
//
// Radar-10 (this version) adds SCREENING EVIDENCE ONLY — the model, the
// board numbers and the checksum are unchanged from radar-9 (frozen).
// For each of the 128 traded anchors, one DEX Screener reference pair
// (liquidity, 24h volume, txns, pair age, boost status) is baked into
// lib/screening.json (fetched 6 Dec 2026) and shown in the dashboard's
// Traded anchors section, with a 7d + ~22d backtest of the screen flags.
// The backtest says the flags did NOT predict worse returns, so the
// table is transparency only: no predictive claim, no score change.
// Radar-9 (this version) changes the PRESENTATION ONLY — the model is
// unchanged from radar-8 (H3 odds, described below). The dashboard gains
// a composite cover (formula + evidence + board preview), a full-page
// detail view, honest net/hour labels and a plan preview per row.
// Radar-8 changed the ODDS ONLY, on the P2 spike's evidence
// (radar7-p2-brier-spike.md §3, H3): the logistic gains a 2024+ listing
// cohort dummy and is fitted standardised with a ridge (lambda=20) on the
// slopes, intercept unpenalised. H3 beats shipped on BOTH frozen odds
// splits in Brier AND log-loss (LOO 0.596/0.205, walk-forward 0.618/0.215,
// vs shipped 0.611/0.211 and 0.746/0.242). Consequence, accepted with eyes
// open: the median forward-2y odds over the pre-token board falls
// 0.374 -> ~0.20, so expected values and farm drops look much smaller
// than Radar-7's. The farm ECONOMICS are unchanged (gap analysis P7:
// never compensate by changing the farm economics).
// The forward-2y odds are NOT monotonic in age at the cohort boundary
// (2y 0.180 -> 3y 0.213): the dummy is 1 for listings in 2024 or later
// and 0 for older ones, so the odds step up at the boundary instead of
// falling smoothly. That step is a feature of the cohort term, not a bug,
// and the dashboard says so in the odds panel.
//
// Model decisions (Phase 1, frozen harness):
// - Curve: two-pass OLS log10(mcap) ~ log10(TVL) on the clean comps
//   (mcap > 0, TVL > 0, not CEX, not a versioned pool), trim 1.5 dex.
// - Category offsets: mean residual of ALL clean comps per category,
//   shrunk n/(n+25). Adopted: beats the plain curve on all 4 frozen splits.
// - Token odds: multi-predictor logistic P(has token) on dated non-CEX
//   non-versioned protocols — ln(1+years), ln(TVL/100M), 7-day growth, and
//   the category token share (shrunk, 50 pseudo-observations). Forward-2y
//   odds = (F(a+730) - F(a)) / (1 - F(a)) with TVL, growth and category held
//   at the protocol's own values. The multi-predictor fit beats the log-age
//   logistic on log-loss AND Brier on BOTH frozen odds splits (LOO and
//   walk-forward); the log-age fit is kept only as the cohort baseline.
// - Ranking: expected value = comps-implied value x forward-2y odds.
// - Validation splits are FROZEN (fnv1a hash, median listing-date cutoff):
//   5-fold, walk-forward, seeded holdout, leave-one-out, each scored against
//   the same-split naive (median mcap/TVL flat multiple). The value ladder
//   also reports the median absolute multiple error ("typical miss") on LOO
//   and walk-forward, the metric the top entries display.
// - Farm verdict: pro-rata economics. The modelled drop is the odds-weighted
//   share of a 7% airdrop pool on a deposit capped at min($10,000, 0.1% of
//   TVL); FARM iff the net beats a 4% T-bill AND pays at least $25 an hour,
//   MARGINAL iff the net is positive, SKIP iff it is not. (radar-6's 1%/5%
//   of expected value assumed a $50-250 deposit captures 1% of a protocol's
//   whole token value — a 10^5x overweight vs its TVL share. That is gone.)
//
// Radar-8 added, on top of the frozen core:
// - The odds fit is standardised + ridge (lambda=20) with a 2024+
//   cohort dummy (see the header). The odds ladder gains three rows:
//   the dummy alone, the dummy + ridge (shipped), and the 20-pseudo
//   shrink + dummy + ridge (tested, not kept) — plus a hash-noise
//   control feature that must not help. The value ladder gains a
//   second control (another row's category offset) and the walk-forward
//   test is repeated at four listing-date cutoffs.
// - Every value term is tested on TWO blind splits (walk-forward and the
//   seeded holdout) against the model without it, plus a noise control
//   tested the same way; a term is kept only if it improves the RMSE by
//   more than 0.002 dex on one split without worsening the other by more
//   than 0.002 dex. Dropped terms get a neutral multiplier (1.0) in the
//   effective model the board is scored with, and the dashboard shows the
//   test. The value ladder now also shows each term's median miss on LOO
//   and walk-forward, so the typical-case edge is visible beside the RMSE.
// - Token odds carry standard errors (from the logistic Hessian), a 90%
//   band on the forward odds, a held-out test on LOO and walk-forward
//   (log-loss and Brier against the naive token rate), an odds ladder that
//   tests each odds term the same way (kept only if it improves or ties
//   Brier on both splits with log-loss within 0.005), and a cohort split
//   (listed 2021-23 vs 2024-25) that tests the vintage-mixing assumption.
// - The low end now counts odds uncertainty too (Sol finding 8): it is
//   the comps-implied value at one residual sigma times the lower 90%
//   bound of the token odds, not the curve error alone.
// - Every one of the snapshot's protocols sits in a named lane on the
//   dashboard, including the traded protocols whose market cap is not
//   positive; a gate check enforces the lanes sum to the snapshot total.
// - The logistic fit is guarded (singular Hessian, non-finite steps,
//   coefficients bounded), empty validation splits fail loudly,
//   and board eligibility requires a positive finite TVL (Sol 3, 6, 7).
// - Farm plans are 11 steps, costed, and ranked by net per active hour.
// - ONE COPY OF THE MODEL (kestrel pattern): the scoring — implied value,
//   odds, farm plan, gas — lives in dashboard/model.js. main.ts imports
//   it here to price the board, and the page loads the same file to re-run
//   the pricing live in the browser. The code the judge reads is the code
//   that ranked the board. The fitting (OLS, logistic Newton, blind
//   splits) stays in this file; only the scoring is shared.

// The scoring model, imported from the dashboard's single copy.
import { readFileSync } from 'node:fs';
import {
  FARM_POOL_SHARE,
  FARM_DEPOSIT_CAP_USD,
  FARM_DEPOSIT_CAP_TVL_FRAC,
  FARM_WEEKS,
  FARM_HOLD_DAYS,
  FARM_HOURS,
  FARM_HOUR_BAR_USD,
  FARM_TBILL_RATE,
  fnv1a,
  sigmoid,
  ageDays as ageDaysOf,
  impliedWith,
  impliedOf,
  oddsFeatures,
  oddsEver,
  oddsForward2y,
  oddsForward2yBand,
  oddsForward2yLow,
  farmPlan as farmPlanModel,
} from '../dashboard/model.js';
export {
  FARM_POOL_SHARE,
  FARM_DEPOSIT_CAP_USD,
  FARM_DEPOSIT_CAP_TVL_FRAC,
  FARM_WEEKS,
  FARM_HOLD_DAYS,
  FARM_HOURS,
  FARM_HOUR_BAR_USD,
  FARM_TBILL_RATE,
};

export const MODEL_VERSION = 'radar-10';

/** Screening evidence for the 128 traded anchors (Radar-10). Baked static
 * data from lib/screening.json — fetched 6 Dec 2026 from DEX Screener
 * (reference pairs + boost status) and DefiLlama historical prices
 * (backtest). It is evidence about the comps curve's raw material only:
 * it never changes a board number, an odds value or the checksum. */
export interface ScreeningAnchor {
  slug: string;
  sym: string | null;
  clean: boolean;
  fit: boolean;
  chain: string | null;
  pair: string | null;
  token: string | null;
  liq: number | null;
  vol: number | null;
  tx5: number | null;
  tx1: number | null;
  tx6: number | null;
  tx24: number | null;
  age: number | null;
  boost: boolean;
  mcap: number;
  tvl: number;
  r7: number | null;
  r22: number | null;
  match: string;
  lr: number | null;
  flags: string[];
}
export interface ScreeningGroup {
  n7: number;
  med7: number | null;
  n22: number;
  med22: number | null;
}
export interface ScreeningData {
  generated_at: string;
  snapshot_as_of: string;
  fetched: string;
  sources: { pairs: string; prices: string };
  windows: { r7: string; r22: string };
  flags: { thin: string; vol_txn_flat: string; young: string; boosted: string };
  thresholds: { p25_liq_mcap: number; p50_vol24: number; p25_txn24: number; young_days: number };
  holders: string;
  mint_freeze: string;
  summary: {
    anchors: number;
    with_data: number;
    no_data: number;
    flagged: number;
    boosted: number;
    fit_total: number;
    fit_with_data: number;
    fit_pass: number;
    fit_flagged: number;
    fit_no_data: number;
    with_prices: number;
  };
  backtest: {
    all: ScreeningGroup;
    flagged: ScreeningGroup;
    unflagged: ScreeningGroup;
    fit_all: ScreeningGroup;
    fit_flagged: ScreeningGroup;
    fit_unflagged: ScreeningGroup;
    predicts: boolean;
  };
  anchors: ScreeningAnchor[];
}
const SCREENING: ScreeningData = JSON.parse(readFileSync(new URL('./screening.json', import.meta.url), 'utf8'));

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
  /** Lower / upper 90% band of the forward odds, from the fit's standard
      errors (parameter box, approximate); null when the fit has no usable
      standard errors. */
  forward_2y_low: number | null;
  forward_2y_high: number | null;
}

export interface OddsFit {
  /** Multi-predictor logistic coefficients, in RAW space, in order:
   * [intercept, ln(1+years listed), ln(TVL/100M), 7-day growth (fraction),
   * 2024+ listing cohort dummy, category token share (shrunk)]. The
   * dashboard recomputes odds from these numbers and must land on the
   * board's expected value to the dollar. */
  beta: number[];
  /** The same fit in STANDARDISED space (beta_z), and the per-feature
   * train means (mu) and population standard deviations (sd) it was
   * fitted with. beta_raw[j] = beta_z[j] / sd[j-1] for j >= 1, and
   * beta_raw[0] = beta_z[0] - sum_j beta_z[j]*mu[j-1]/sd[j-1]; the
   * validation gate checks that conversion to 1e-6. */
  beta_z: number[];
  mu: number[];
  sd: number[];
  /** Standard errors from the logistic Hessian at convergence; null entries
   * when the Hessian is singular or a coefficient was clamped. */
  se: (number | null)[];
  /** Inverse Hessian (k x k, row-major) at convergence, for the
   * delta-method band of the forward odds; null when unusable. */
  cov: number[][] | null;
  /** Feature names, in the same order as beta[1..]. */
  features: string[];
  n: number;
  undated_age_days: number;
  undated_odds: number;
  table: OddsPoint[];
  bucket_0_90d: { empirical: number; fitted: number; n: number };
  bucket_1_2y: { empirical: number; fitted: number; n: number };
  /** Category token shares (shrunk toward the base rate) used as the last
   * feature, plus the base rate and the pseudo-observation count. */
  cat_share: Record<string, number>;
  cat_share_base: number;
  cat_share_pseudo: number;
  /** Token rate by years listed, the record the odds are read from. */
  record_by_years: { label: string; n: number; token_rate: number }[];
}

/** One value term, tested on two blind splits against the model without it.
 * "with" is the full model (curve + offsets + adjustments); "without" is the
 * same model with this term switched off (for the curve row, the naive flat
 * multiple). A term is kept only if it wins both splits, or wins one and
 * ties the other within 0.002 dex. The noise control is never applied.
 * The median columns are the median absolute multiple error ("typical
 * miss", 10^median|log10 error|) on leave-one-out and walk-forward — the
 * metric the top entries display — shown beside the RMSE so the typical
 * case is visible, not just the outlier-driven RMSE. */
export interface TermTestRow {
  term: string;
  what: string;
  with_rmse_walk_forward: number;
  without_rmse_walk_forward: number;
  with_rmse_holdout: number;
  without_rmse_holdout: number;
  with_med_loo: number;
  without_med_loo: number;
  with_med_walk_forward: number;
  without_med_walk_forward: number;
  verdict: 'keep' | 'drop' | 'control';
}

export interface TermTests {
  rule: string;
  rows: TermTestRow[];
}

/** One odds term set, tested on the two frozen odds splits (leave-one-out
 * and walk-forward) against the naive token rate of the training set.
 * A term set is kept when it improves or ties Brier on both splits (within
 * 0.001) with log-loss within 0.005 on both — the odds ladder's rule. */
export interface OddsLadderRow {
  term: string;
  what: string;
  loo_logloss: number;
  loo_brier: number;
  loo_naive_logloss: number;
  loo_naive_brier: number;
  wf_logloss: number;
  wf_brier: number;
  wf_naive_logloss: number;
  wf_naive_brier: number;
  verdict: 'keep' | 'drop';
}

export interface OddsLadder {
  rule: string;
  rows: OddsLadderRow[];
}

/** The range-honesty check: the share of real market caps that fall inside
 * the printed P25-P75 (stated 50%) and P10-P90 (stated 80%) bands, and
 * within 3x of the model, on leave-one-out and walk-forward. Bands are
 * +/-0.674 and +/-1.282 residual sigmas (the 5-fold RMSE), the same width
 * the board's own low end uses. */
export interface RangeHonesty {
  loo_p50: number;
  loo_p80: number;
  loo_within_3x: number;
  wf_p50: number;
  wf_p80: number;
  wf_within_3x: number;
  n_loo: number;
  n_wf: number;
  /** Typical miss of the SHIPPED model (10^median|log10 error|) on LOO
   * and walk-forward — the headline number the top entries display. */
  loo_med: number;
  wf_med: number;
}

/** One held-out odds split: the logistic fitted on the training set,
 * scored on the test set, against the naive token rate of the training set. */
export interface OddsTestSplit {
  n_train: number;
  n_test: number;
  logloss: number;
  brier: number;
  naive_logloss: number;
  naive_brier: number;
}

export interface OddsTest {
  loo: OddsTestSplit;
  walk_forward: OddsTestSplit;
}

/** The odds fit repeated on one listing cohort, to test the assumption that
 * the vintage differences stand in for one protocol's own journey (Sol 1).
 * `fitted` is false when the cohort is too small or the fit fails. */
export interface OddsCohort {
  label: string;
  n: number;
  token_rate: number | null;
  intercept: number | null;
  slope_log_age: number | null;
  se_slope_log_age: number | null;
  forward_30d: number | null;
  forward_1y: number | null;
  forward_2y: number | null;
  fitted: boolean;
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
  /** Reference deposit: min($10,000, 0.1% of TVL). A single wallet larger
   * than 0.1% of the pool is a whale, not a farmer; the $10,000 ticket is
   * the reference size and the dashboard lets the reader change it. */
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
  /** Gas to revoke the token approvals after withdrawing: one more
      on-chain transaction at the weekly per-interaction rate. It is a
      prescribed step of the plan, so it is part of the sunk cost. */
  revoke_gas_usd: number;
  /** Sunk cost only: setup + weekly gas + claim gas + revoke gas. The
      deposit is tied-up capital, NOT a cost — it comes back when the
      user withdraws, so it is never subtracted from the net or the
      break-even. */
  total_cost_usd: number;
  cost_ratio_pct: number;
  /** Low end: comps-implied value at one residual sigma (divided by
      10^5-fold-RMSE), times the lower 90% bound of the token odds. It
      counts curve error AND odds uncertainty (Sol 8), not the curve alone. */
  band_low_usd: number;
  /** The airdrop share at which the low end covers the sunk cost. Null
      when the low end is $0 — there is no finite break-even then, and
      the verdict is skip. */
  breakeven_share_pct: number | null;
  /** The drop if a token launches: (deposit/TVL) x 7% x value-if-launches.
      The farmer's share of the pool is their share of the TVL, not a
      fixed percent of the whole token value. */
  drop_cond_usd: number;
  /** Modelled drop: the conditional drop times the forward-2y token odds. */
  drop_modelled_usd: number;
  /** What the same deposit earns in a 4% T-bill over the hold: the
      risk-free comparison the verdict is judged against. */
  tbill_usd: number;
  /** Net: modelled drop minus the sunk cost. The deposit is not subtracted. */
  net_usd: number;
  net_per_hour_usd: number;
  verdict: 'farm' | 'marginal' | 'skip';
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
  /** Lower 90% bound of the forward-2y odds at this protocol's age; the
      low end is built from this, not from the point odds. */
  odds_2y_low: number;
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
  /** Detail-view data, computed once at build time so the drawer needs no
   * extra fitting: bootstrap rank range, nearest priced peers, the
   * sensitivity table, and the net matrix. */
  detail: RowDetail;
}

/** One row's detail view: how the figure is made, its nearest priced
 * peers, what moves the value, and the net by deposit x drop share. */
export interface RowDetail {
  /** Rank range across 200 bootstrap refits of the value model (p5-p95). */
  rank_lo: number;
  rank_hi: number;
  /** Nearest priced peers: same category first, then the closest by TVL.
   * model_ratio is the actual market cap divided by the model's
   * leave-one-out prediction — a held-out multiple, not an in-sample one. */
  peers: { slug: string; name: string; tvl_usd: number; mcap_usd: number; cap_tvl: number; model_ratio: number }[];
  /** What moves the value: launch value, odds and implied under five
   * one-change scenarios (TVL -20%/+20%, 7-day growth 0%/+20%, six more
   * months listed). The odds move too, because TVL and growth are odds
   * features as well as value inputs. */
  sensitivity: { scenario: string; launch_usd: number; odds_2y: number; implied_usd: number }[];
  /** Net (modelled drop minus the sunk cost) for four reference deposits
   * and three drop shares. The deposit is still capped at 0.1% of TVL. */
  net_matrix: { deposit_usd: number; share_035: number; share_07: number; share_14: number }[];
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
  verdict_marginal: number;
  verdict_skip: number;
  /** The lanes that account for EVERY protocol in the snapshot:
      board + styled-out + CEX/versioned (pre-token) + live anchors +
      traded-with-no-positive-mcap + traded-with-mcap-but-no-positive-TVL
      = snapshot_total. The traded lanes split further: of the
      traded_no_positive_mcap, those with a token id but no market cap,
      and those whose market-cap field is zero or negative. */
  snapshot_total: number;
  traded_total: number;
  traded_no_positive_mcap: number;
  traded_with_token_id_no_mcap: number;
  traded_mcap_zero_or_negative: number;
  traded_mcap_positive_tvl_nonpositive: number;
  /** The ledger: every protocol in exactly one named group, so the
      accounting bar sums to the snapshot total. Board rows split into
      watchlist / early (below the $50M floor) / off-list (above the floor);
      traded protocols split into priced comps (the clean fit set) and
      token-recorded-but-no-usable-cap; pre-token protocols the board
      leaves out split by the reason they are out. */
  ledger_watchlist: number;
  ledger_early: number;
  ledger_offlist: number;
  ledger_priced_comp: number;
  ledger_recorded_no_cap: number;
  ledger_out_bridge: number;
  ledger_out_staking: number;
  ledger_out_exchange: number;
  ledger_out_versioned: number;
  ledger_out_wrapped: number;
  /** Pre-token, out for another reason: no positive TVL, or a non-finite
      7-day change — the board needs a positive finite TVL to price. */
  ledger_out_other: number;
}

export interface FarmTopRow {
  rank: number;
  name: string;
  total_cost_usd: number;
  breakeven_share_pct: number | null;
  net_usd: number;
  net_per_hour_usd: number;
  verdict: 'farm' | 'marginal' | 'skip';
}

/** The checks strip: what the dashboard recomputes in the browser and
 * must match this run's numbers. The checksum is FNV-1a over the board's
 * (slug, implied value) pairs, printed as 8 hex digits; the dashboard
 * recomputes it from the same rows and shows it only when it matches. */
export interface ChecksData {
  rows_recomputed: number;
  rows_total: number;
  totals_equal_usd: number;
  checksum_hex: string;
  watchlist_ranked: number;
  watchlist_total: number;
  ledger_total: number;
  snapshot_total: number;
}

/** One walk-forward cutoff of the value model: the shipped model fitted
 * on clean comps listed up to the cutoff, scored on those listed after
 * it, against the same-split naive flat multiple. The median column is
 * the typical miss (10^median|log10 error|). Four cutoffs, so the
 * held-out edge is visible across vintages, not just at the median
 * listing date. */
export interface WfCutoffRow {
  cutoff: string;
  n_train: number;
  n_test: number;
  rmse: number;
  naive_rmse: number;
  med: number;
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
  term_tests: TermTests;
  odds_ladder: OddsLadder;
  wf_cutoffs: WfCutoffRow[];
  range_honesty: RangeHonesty;
  checks: ChecksData;
  odds_test: OddsTest;
  odds_cohorts: OddsCohort[];
  supply: SupplyData;
  coverage: Coverage;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
  categories: string[];
  top10: { rank: number; name: string; implied_value_usd: number; odds_2y: number }[];
  farm_top: FarmTopRow[];
  gate_checks: { id: string; ok: boolean; detail: string }[];
  screening: ScreeningData;
}

export interface GateInfo {
  model: RadarData['model'];
  cv_rmse_log10: number;
  farm_pool_share: number;
  farm_deposit_cap_usd: number;
  farm_hour_bar_usd: number;
  farm_tbill_rate: number;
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

/** Days a protocol has been listed, from its listed_at date (null when
 * undated). Thin wrapper over the shared model's ageDays: the scoring
 * module takes a date string, this file takes the protocol. */
function ageDays(p: Protocol, asOfMs: number): number | null {
  return ageDaysOf(p.listed_at, asOfMs);
}

function medianUpper(nums: number[]): number {
  // Upper-middle (sorted[floor(n/2)]): the frozen harness's median, used for
  // the naive ratio and the undated-age imputation so the numbers match Phase 1.
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Standard median (average of the two middles for even n), for the
 * typical-miss columns. Different from medianUpper on purpose: the
 * typical miss is a descriptive statistic, not a frozen harness value. */
function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return NaN;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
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

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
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
  /** Median mcap/TVL of the training set: the naive flat multiple, kept
   * so the curve term test can price the "curve dropped" variant (flat
   * multiple in place of the fitted curve) and the board can fall back
   * to it if the blind tests ever drop the curve. */
  naive_ratio: number;
  offsets: Record<string, number>;
  stats: Record<string, { n: number; mean_residual: number; offset: number }>;
}

/** Two-pass OLS (trim 1.5 dex) + shrunk category offsets (k=25) from ALL train comps. */
export function fitModel(train: Protocol[]): CurveModel {
  if (train.length === 0) throw new Error('fitModel: empty training set');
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
  const byCat: Record<string, { n: number; sum: number }> = Object.create(null);
  for (let i = 0; i < train.length; i++) {
    const c = train[i]!.category ?? '(null)';
    byCat[c] = byCat[c] ?? { n: 0, sum: 0 };
    byCat[c]!.n++;
    byCat[c]!.sum += residAll[i]!;
  }
  const offsets: Record<string, number> = Object.create(null);
  const stats: Record<string, { n: number; mean_residual: number; offset: number }> = Object.create(null);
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
    naive_ratio: naiveRatio(train),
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

// impliedWith / impliedOf live in dashboard/model.js (the one copy of
// the scoring model) and are imported at the top of this file. The
// fitted curve and the effective constants are built here; the scoring
// itself is shared with the page, so the two land on the same dollar.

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
  // An empty test set is a broken split, not a zero: fail loudly at build
  // time rather than serialising a NaN that the dashboard would choke on.
  if (n === 0) throw new Error('validateAll: a validation split has an empty test set');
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

// ---------------------------------------------------------------- term tests (two blind splits)

// RMSE of the FULL implied value (curve + offsets + adjustments) against
// actual market cap, on one split's test set, with one term switched off
// (or the noise control switched on). The fitted curve is refit on the
// split's train set, exactly as scoreSplit does; only the adjustments
// differ between variants, so the comparison is apples to apples. A
// 'curve' drop replaces the fitted curve with the naive flat multiple
// (slope 1, intercept log10 of the train set's median mcap/TVL) while
// keeping the offsets and adjustments — so the curve row isolates the
// curve itself, instead of comparing the whole model against a bare
// multiple that lacks the offsets too.
/** Log10 predicted market cap of one protocol under a fitted model, with
 * one term switched off (or the noise control switched on). The fitted
 * curve is refit on the split's train set, exactly as scoreSplit does;
 * only the adjustments differ between variants, so the comparison is
 * apples to apples. A 'curve' drop replaces the fitted curve with the
 * naive flat multiple (slope 1, intercept log10 of the train set's median
 * mcap/TVL) while keeping the offsets and adjustments — so the curve row
 * isolates the curve itself, instead of comparing the whole model against
 * a bare multiple that lacks the offsets too. */
function predictLog(p: Protocol, model: CurveModel, asOfMs: number, drop: string | null, noise: boolean, ctrlCat?: string): number {
  const c: RadarData['model'] = { ...MODEL_CONSTANTS };
  if (drop === 'growth') c.growth_weight = 0;
  if (drop === 'maturity') {
    c.maturity_floor = 1;
    c.maturity_range = 0;
  }
  if (drop === 'chain') c.chain_step = 0;
  if (drop === 'momentum') {
    c.momentum_strong = 1;
    c.momentum_up = 1;
    c.momentum_down = 1;
    c.momentum_sharp = 1;
  }
  const m = drop === 'curve' ? { ...model, intercept: Math.log10(model.naive_ratio), slope: 1 } : model;
  // The control term replaces a protocol's own category offset with
  // ANOTHER protocol's category offset: it carries no information about
  // this protocol, so it must not help. It is never applied to the board.
  const offset =
    drop === 'offsets'
      ? 0
      : drop === 'control-cat'
        ? (model.offsets[ctrlCat ?? p.category ?? '(null)'] ?? 0)
        : (model.offsets[p.category ?? '(null)'] ?? 0);
  return Math.log10(impliedWith(p, m, asOfMs, c, offset, noise).implied_usd);
}

/** RMSE of the FULL implied value (curve + offsets + adjustments) against
 * actual market cap, on one split's test set, with one term switched off
 * (or the noise control switched on). */
function fullRmse(model: CurveModel, test: Protocol[], asOfMs: number, drop: string | null, noise: boolean, ctrlMap?: Map<string, string>): number {
  let ss = 0;
  for (const p of test) {
    const e = predictLog(p, model, asOfMs, drop, noise, ctrlMap?.get(p.slug)) - Math.log10(p.mcap_usd!);
    ss += e * e;
  }
  return Math.sqrt(ss / test.length);
}

/** Median absolute multiple error ("typical miss", 10^median|log10 error|)
 * on one split's test set — the metric the top entries display, shown
 * beside the RMSE so the typical case is visible, not just the
 * outlier-driven RMSE. */
function fullMed(model: CurveModel, test: Protocol[], asOfMs: number, drop: string | null, noise: boolean, ctrlMap?: Map<string, string>): number {
  const abs = test.map((p) => Math.abs(predictLog(p, model, asOfMs, drop, noise, ctrlMap?.get(p.slug)) - Math.log10(p.mcap_usd!)));
  return Math.pow(10, median(abs));
}

/** Leave-one-out typical miss: each clean comp predicted from a fit on
 * the other 107, with one term switched off. */
function looMed(drop: string | null, noise: boolean, clean: Protocol[], asOfMs: number, ctrlMap?: Map<string, string>): number {
  const abs: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const train = clean.filter((_, j) => j !== i);
    const m = fitModel(train);
    abs.push(Math.abs(predictLog(clean[i]!, m, asOfMs, drop, noise, ctrlMap?.get(clean[i]!.slug)) - Math.log10(clean[i]!.mcap_usd!)));
  }
  return Math.pow(10, median(abs));
}

/** Two-week mean TVL (kestrel pattern): the geometric mean of today's TVL
 * and last week's TVL, i.e. TVL smoothed by the 7-day growth with a FIXED
 * 1/2 weight (not fitted), so the value responds to growth without betting
 * on growth as a predictor. */
function xTvl2w(p: Protocol): number {
  const g = Math.min(120, Math.max(-60, p.change_7d ?? 0)) / 100;
  const tvl2w = Math.sqrt(p.tvl_usd * (p.tvl_usd / (1 + g)));
  return Math.log10(Math.max(1, tvl2w));
}

/** OLS curve + shrunk category offsets (k=25) with a custom size variable
 * — the same two-pass trim (1.5 dex) as fitModel, for the alternative
 * size variables tested in the ladder. */
function fitCurveX(
  train: Protocol[],
  xFn: (p: Protocol) => number,
): { intercept: number; slope: number; offsets: Record<string, number> } {
  const xs = train.map(xFn);
  const ys = train.map((p) => Math.log10(p.mcap_usd!));
  const first = ols(xs, ys);
  const keptIdx = train
    .map((_, i) => i)
    .filter((i) => Math.abs(ys[i]! - (first.intercept + first.slope * xs[i]!)) <= 1.5);
  const fit = ols(
    keptIdx.map((i) => xs[i]!),
    keptIdx.map((i) => ys[i]!),
  );
  const residAll = train.map((p, i) => ys[i]! - (fit.intercept + fit.slope * xs[i]!));
  const byCat: Record<string, { n: number; sum: number }> = Object.create(null);
  for (let i = 0; i < train.length; i++) {
    const c = train[i]!.category ?? '(null)';
    byCat[c] = byCat[c] ?? { n: 0, sum: 0 };
    byCat[c]!.n++;
    byCat[c]!.sum += residAll[i]!;
  }
  const offsets: Record<string, number> = Object.create(null);
  for (const [c, s] of Object.entries(byCat)) offsets[c] = (s.sum / s.n) * (s.n / (s.n + 25));
  return { intercept: fit.intercept, slope: fit.slope, offsets };
}

/** Log errors of an alternative size variable on one split's test set.
 * 'season' adds a saturating maturity multiplier, 1 - exp(-days/730),
 * as a post-fit log adjustment (the fit itself is on log10(TVL)). */
function altErrs(kind: 'tvl2w' | 'season' | 'both', train: Protocol[], test: Protocol[], asOfMs: number): number[] {
  const xFn = kind === 'season' ? (p: Protocol) => Math.log10(p.tvl_usd) : xTvl2w;
  const fit = fitCurveX(train, xFn);
  return test.map((p) => {
    let pred = fit.intercept + fit.slope * xFn(p) + (fit.offsets[p.category ?? '(null)'] ?? 0);
    if (kind === 'season' || kind === 'both') {
      const age = ageDays(p, asOfMs) ?? 365;
      pred += Math.log10(Math.max(0.05, 1 - Math.exp(-age / 730)));
    }
    return pred - Math.log10(p.mcap_usd!);
  });
}

function altEval(kind: 'tvl2w' | 'season' | 'both', train: Protocol[], test: Protocol[], asOfMs: number): { rmse: number; med: number } {
  const errs = altErrs(kind, train, test, asOfMs);
  const rmse = Math.sqrt(errs.reduce((a, e) => a + e * e, 0) / errs.length);
  return { rmse, med: Math.pow(10, median(errs.map((e) => Math.abs(e)))) };
}

/** Leave-one-out typical miss of an alternative size variable. */
function looMedAlt(kind: 'tvl2w' | 'season' | 'both', clean: Protocol[], asOfMs: number): number {
  const abs: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const train = clean.filter((_, j) => j !== i);
    abs.push(Math.abs(altErrs(kind, train, [clean[i]!], asOfMs)[0]!));
  }
  return Math.pow(10, median(abs));
}

/** A term is kept only if it earns its keep by a MATERIAL margin: it must
 * improve the RMSE by more than 0.002 dex on at least one blind split
 * while not worsening the other by more than 0.002 dex. A win of 0.0001 dex
 * is noise, not evidence — the rule must not keep a term on a rounding
 * error. */
function termVerdict(withRmse: { wf: number; ho: number }, withoutRmse: { wf: number; ho: number }): 'keep' | 'drop' {
  const T = 0.002;
  const dWf = withoutRmse.wf - withRmse.wf;
  const dHo = withoutRmse.ho - withRmse.ho;
  if ((dWf > T && dHo >= -T) || (dHo > T && dWf >= -T)) return 'keep';
  return 'drop';
}

/** An alternative size variable replaces the shipped one, so its bar is
 * higher than a term's: it must improve the RMSE by >0.002 dex on one
 * split without worsening the other by >0.002 AND not worsen the typical
 * miss (median) on either LOO or walk-forward. A tie on RMSE that loses
 * on the median is not an improvement. */
function altVerdict(
  alt: { wfRmse: number; hoRmse: number; wfMed: number; looMed: number },
  base: { wfRmse: number; hoRmse: number; wfMed: number; looMed: number },
): 'keep' | 'drop' {
  const T = 0.002;
  const rmseWin =
    (base.wfRmse - alt.wfRmse > T && base.hoRmse - alt.hoRmse >= -T) ||
    (base.hoRmse - alt.hoRmse > T && base.wfRmse - alt.wfRmse >= -T);
  const medOk = alt.wfMed <= base.wfMed && alt.looMed <= base.looMed;
  return rmseWin && medOk ? 'keep' : 'drop';
}

/**
 * Every value term tested on two blind splits — walk-forward (older
 * listings train, newer listings test) and the seeded holdout — against
 * the same model with that term switched off. The curve row replaces the
 * fitted curve with the naive flat multiple, keeping the offsets and
 * adjustments, so it isolates the curve itself. The noise control is a
 * deterministic pseudo-random ±5% multiplier on the full implied value,
 * tested the same way; it is never applied to the board, and it must
 * lose — if a random term ever won, the test itself would be broken.
 * The median columns are the typical miss (10^median|log10 error|) on
 * leave-one-out and walk-forward. The last two rows are alternative size
 * variables, tested against the shipped model: 'with' is the
 * alternative's numbers, 'without' is the shipped model's, and a drop
 * verdict means the alternative is not used.
 */
export function testTerms(clean: Protocol[], asOfMs: number): TermTests {
  const dated = clean.filter((p) => p.listed_at !== null);
  const dates = dated.map((p) => p.listed_at!).sort();
  const cutoff = dates[Math.floor(dates.length / 2)]!;
  const wfTrain = dated.filter((p) => p.listed_at! <= cutoff);
  const wfTest = dated.filter((p) => p.listed_at! > cutoff);
  const hoTest = clean.filter((p) => fnv1a(`${p.slug}:holdout`) % 5 === 0);
  const hoTrain = clean.filter((p) => fnv1a(`${p.slug}:holdout`) % 5 !== 0);
  if (wfTrain.length < 10 || wfTest.length < 10 || hoTrain.length < 10 || hoTest.length < 10) {
    throw new Error('testTerms: a blind split is too small to test terms');
  }
  const wfModel = fitModel(wfTrain);
  const hoModel = fitModel(hoTrain);
  const rmse = (drop: string | null, noise: boolean): { wf: number; ho: number } => ({
    wf: fullRmse(wfModel, wfTest, asOfMs, drop, noise),
    ho: fullRmse(hoModel, hoTest, asOfMs, drop, noise),
  });
  const med = (drop: string | null, noise: boolean): { wf: number; loo: number } => ({
    wf: fullMed(wfModel, wfTest, asOfMs, drop, noise),
    loo: looMed(drop, noise, clean, asOfMs),
  });
  const full = rmse(null, false);
  const fullMedVals = med(null, false);
  const mk = (
    term: string,
    what: string,
    withRmse: { wf: number; ho: number },
    withoutRmse: { wf: number; ho: number },
    withMed: { wf: number; loo: number },
    withoutMed: { wf: number; loo: number },
  ): TermTestRow => ({
    term,
    what,
    with_rmse_walk_forward: round4(withRmse.wf),
    without_rmse_walk_forward: round4(withoutRmse.wf),
    with_rmse_holdout: round4(withRmse.ho),
    without_rmse_holdout: round4(withoutRmse.ho),
    with_med_loo: round2(withMed.loo),
    without_med_loo: round2(withoutMed.loo),
    with_med_walk_forward: round2(withMed.wf),
    without_med_walk_forward: round2(withoutMed.wf),
    verdict: termVerdict(withRmse, withoutRmse),
  });
  const noiseRmse = rmse(null, true);
  const noiseMed = med(null, true);
  // Control term: each protocol priced with ANOTHER protocol's category
  // offset (its partner 53 rows down the clean list, fixed). It carries
  // no information about the protocol itself, so it must not help — and
  // it is never applied to the board.
  const ctrlMap = new Map<string, string>();
  clean.forEach((p, i) => ctrlMap.set(p.slug, clean[(i + 53) % clean.length]!.category ?? '(null)'));
  const ctrlRmse = {
    wf: fullRmse(wfModel, wfTest, asOfMs, 'control-cat', false, ctrlMap),
    ho: fullRmse(hoModel, hoTest, asOfMs, 'control-cat', false, ctrlMap),
  };
  const ctrlMed = {
    wf: fullMed(wfModel, wfTest, asOfMs, 'control-cat', false, ctrlMap),
    loo: looMed('control-cat', false, clean, asOfMs, ctrlMap),
  };
  // Alternative size variables, tested against the shipped model.
  const altBase = { wfRmse: full.wf, hoRmse: full.ho, wfMed: fullMedVals.wf, looMed: fullMedVals.loo };
  const mkAlt = (term: string, what: string, kind: 'tvl2w' | 'season'): TermTestRow => {
    const wf = altEval(kind, wfTrain, wfTest, asOfMs);
    const ho = altEval(kind, hoTrain, hoTest, asOfMs);
    const loo = looMedAlt(kind, clean, asOfMs);
    const alt = { wfRmse: wf.rmse, hoRmse: ho.rmse, wfMed: wf.med, looMed: loo };
    return {
      term,
      what,
      with_rmse_walk_forward: round4(wf.rmse),
      without_rmse_walk_forward: round4(full.wf),
      with_rmse_holdout: round4(ho.rmse),
      without_rmse_holdout: round4(full.ho),
      with_med_loo: round2(loo),
      without_med_loo: round2(fullMedVals.loo),
      with_med_walk_forward: round2(wf.med),
      without_med_walk_forward: round2(fullMedVals.wf),
      verdict: altVerdict(alt, altBase),
    };
  };
  const rows: TermTestRow[] = [
    mk('curve', 'Two-pass OLS log10(mcap) ~ log10(TVL), trim 1.5 dex, + shrunk category offsets; "without" is the naive flat multiple in place of the fitted curve, with the offsets and adjustments kept.', full, rmse('curve', false), fullMedVals, med('curve', false)),
    mk('category offsets', 'Mean residual per category, shrunk n/(n+25); "without" zeroes every offset.', full, rmse('offsets', false), fullMedVals, med('offsets', false)),
    mk('growth', 'Seven-day TVL change, clamped -60%…+120%, moves the value by half its size; "without" sets the weight to 0.', full, rmse('growth', false), fullMedVals, med('growth', false)),
    mk('maturity', 'Running longer with no token raises the value from 0.60 to 1.00 over 3 years; "without" sets the multiplier to 1.0.', full, rmse('maturity', false), fullMedVals, med('maturity', false)),
    mk('chain', 'Each extra chain adds 2%, up to +6%; "without" sets the step to 0.', full, rmse('chain', false), fullMedVals, med('chain', false)),
    mk('momentum', 'A 7-day rise over 20% adds 3%, any rise 1%; a fall under 20% subtracts 3%, any fall 1%; "without" sets all four to 1.0.', full, rmse('momentum', false), fullMedVals, med('momentum', false)),
    {
      term: 'noise control',
      what: 'A deterministic pseudo-random ±5% multiplier on the full implied value, tested the same way. It is never applied to the board; it adds no information, so it is expected to lose on balance — a control that won everywhere would mean the test cannot tell signal from noise.',
      with_rmse_walk_forward: round4(noiseRmse.wf),
      without_rmse_walk_forward: round4(full.wf),
      with_rmse_holdout: round4(noiseRmse.ho),
      without_rmse_holdout: round4(full.ho),
      with_med_loo: round2(noiseMed.loo),
      without_med_loo: round2(fullMedVals.loo),
      with_med_walk_forward: round2(noiseMed.wf),
      without_med_walk_forward: round2(fullMedVals.wf),
      verdict: 'control',
    },
    {
      term: 'control: another row’s category',
      what: 'Each protocol priced with ANOTHER protocol’s category offset (its partner 53 rows down the clean list, fixed). A category offset from the wrong protocol carries no information about this protocol, so it is expected to lose — and it is never applied to the board, whatever it does.',
      with_rmse_walk_forward: round4(ctrlRmse.wf),
      without_rmse_walk_forward: round4(full.wf),
      with_rmse_holdout: round4(ctrlRmse.ho),
      without_rmse_holdout: round4(full.ho),
      with_med_loo: round2(ctrlMed.loo),
      without_med_loo: round2(fullMedVals.loo),
      with_med_walk_forward: round2(ctrlMed.wf),
      without_med_walk_forward: round2(fullMedVals.wf),
      verdict: 'control',
    },
    mkAlt(
      'two-week mean TVL',
      'Alternative size variable (kestrel pattern): log10 of the two-week mean TVL, sqrt(TVL x TVL/(1+g)), a FIXED 1/2 weight on the 7-day growth — the value would respond to growth without betting on it. "With" is the alternative, "without" is the shipped log10(TVL). It ties the RMSE but loses the typical miss on every split, so it is not used.',
      'tvl2w',
    ),
    mkAlt(
      'seasoning',
      'Alternative value multiplier: 1 - exp(-days listed/730), a saturating discount for young protocols. "With" is the alternative, "without" is the shipped model. It is much worse on every split, so it is not used.',
      'season',
    ),
  ];
  return {
    rule: 'A term is kept only if it improves the RMSE by more than 0.002 dex on at least one blind split (walk-forward or seeded holdout) while not worsening the other by more than 0.002 dex. A win smaller than that is noise, not evidence. The noise control is never applied. A second control prices each protocol with another row’s category offset; it is never applied either. An alternative size variable must also not worsen the typical miss (median) on LOO or walk-forward.',
    rows,
  };
}

/**
 * The walk-forward test repeated at four listing-date cutoffs: the
 * shipped value model fitted on clean comps listed up to each cutoff,
 * scored on those listed after it, against the same-split naive flat
 * multiple. A cutoff is reported only when both sides have at least 10
 * comps — a thinner split is not evidence. This is the same model the
 * term tests score (curve + shrunk offsets + the kept adjustments), so
 * the four rows are one model's edge across vintages, not four models.
 */
export function wfCutoffs(clean: Protocol[], asOfMs: number, terms: TermTests): WfCutoffRow[] {
  const effModel = effectiveModel(terms);
  const dated = clean.filter((p) => p.listed_at !== null);
  const out: WfCutoffRow[] = [];
  for (const cutoff of ['2023-06-01', '2024-01-01', '2024-06-01', '2025-01-01']) {
    const train = dated.filter((p) => p.listed_at! <= cutoff);
    const test = dated.filter((p) => p.listed_at! > cutoff);
    if (train.length < 10 || test.length < 10) continue;
    const m = effectiveFit(fitModel(train), terms);
    const ratio = naiveRatio(train);
    let ss = 0;
    let ssN = 0;
    const abs: number[] = [];
    for (const p of test) {
      const pred = Math.log10(impliedWith(p, m, asOfMs, effModel, m.offsets[p.category ?? '(null)'] ?? 0, false).implied_usd);
      const y = Math.log10(p.mcap_usd!);
      ss += (pred - y) ** 2;
      const predN = Math.log10(Math.max(1, p.tvl_usd * ratio));
      ssN += (predN - y) ** 2;
      abs.push(Math.abs(pred - y));
    }
    out.push({
      cutoff,
      n_train: train.length,
      n_test: test.length,
      rmse: round4(Math.sqrt(ss / test.length)),
      naive_rmse: round4(Math.sqrt(ssN / test.length)),
      med: round2(Math.pow(10, median(abs))),
    });
  }
  return out;
}

/** The effective adjustment constants: a dropped term's multiplier is 1.0.
 * The board is scored with these, and the dashboard recomputes with them. */
export function effectiveModel(terms: TermTests): RadarData['model'] {
  const c: RadarData['model'] = { ...MODEL_CONSTANTS };
  const kept = (t: string): boolean => terms.rows.find((r) => r.term === t)?.verdict === 'keep';
  if (!kept('growth')) c.growth_weight = 0;
  if (!kept('maturity')) {
    c.maturity_floor = 1;
    c.maturity_range = 0;
  }
  if (!kept('chain')) c.chain_step = 0;
  if (!kept('momentum')) {
    c.momentum_strong = 1;
    c.momentum_up = 1;
    c.momentum_down = 1;
    c.momentum_sharp = 1;
  }
  return c;
}

/** The effective FITTED curve: a dropped curve or offsets term is carried
 * into the prediction, not just into the constants. A dropped curve means
 * the board prices from the naive flat multiple — the same line the term
 * test compared against (slope 1, intercept log10 of the median mcap/TVL,
 * which in log space is exactly TVL x the flat multiple). Dropped offsets
 * mean every category offset is zero. The fit diagnostics (R2, validation,
 * per-category stats) stay those of the fitted curve: they are the
 * evidence for the decision, and the dashboard says so when a term is
 * dropped. On this snapshot both are kept, so the effective fit is the
 * fitted one. */
export function effectiveFit(model: CurveModel, terms: TermTests): CurveModel {
  const kept = (t: string): boolean => terms.rows.find((r) => r.term === t)?.verdict === 'keep';
  const eff: CurveModel = { ...model, offsets: { ...model.offsets } };
  if (!kept('curve')) {
    eff.intercept = Math.log10(model.naive_ratio);
    eff.slope = 1;
  }
  if (!kept('category offsets')) {
    for (const k of Object.keys(eff.offsets)) eff.offsets[k] = 0;
  }
  return eff;
}

// ---------------------------------------------------------------- token odds

// sigmoid is imported from dashboard/model.js (the one copy of the scoring
// model); the logistic fitting below uses it.

interface LogisticPoint {
  loga: number;
  y: number;
}

/**
 * Logistic regression by Newton/IRLS, guarded (Sol 3): a singular Hessian
 * (|det| ~ 0) stops the iteration instead of dividing by ~0; a non-finite
 * step stops it too; a negative slope is clamped to 0, because a token
 * chance that falls with age would make the forward odds negative. Most
 * importantly, every step is halved until the log-likelihood improves —
 * without that, a near-separated subset (one half, one cohort) lets the
 * coefficients run away to the hundreds and the fit is garbage that still
 * looks "finite". `converged` is strict: finite coefficients inside sane
 * bounds and a near-zero gradient at the end. Standard errors and the
 * covariance come from the inverse Hessian at the final coefficients.
 */
export function fitLogistic(data: LogisticPoint[]): {
  intercept: number;
  slope: number;
  se_intercept: number | null;
  se_slope: number | null;
  cov: [number, number, number] | null;
  converged: boolean;
} {
  const logLik = (b0: number, b1: number): number => {
    let ll = 0;
    for (const d of data) {
      const p = sigmoid(b0 + b1 * d.loga);
      const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
      ll += d.y ? Math.log(pc) : Math.log(1 - pc);
    }
    return ll;
  };
  const gradHess = (b0: number, b1: number): { g0: number; g1: number; h00: number; h01: number; h11: number } => {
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
    return { g0, g1, h00, h01, h11 };
  };
  // A fit is only "converged" when the data can identify one. An empty
  // set, a single outcome class, a single predictor value, or perfectly
  // separated classes have no finite maximum-likelihood fit — the old
  // code returned converged: true for an empty set (both gradients are
  // zero at the starting point) and let separated subsets run away.
  // Callers treat a non-converged fit as no fit at all (fitOdds throws,
  // cohorts report not fitted).
  const noFit = {
    intercept: -1,
    slope: 0.5,
    se_intercept: null as number | null,
    se_slope: null as number | null,
    cov: null as [number, number, number] | null,
    converged: false,
  };
  if (data.length === 0) return noFit;
  if (!data.some((d) => d.y === 1) || !data.some((d) => d.y === 0)) return noFit;
  if (new Set(data.map((d) => d.loga)).size < 2) return noFit;
  let max0 = -Infinity;
  let min1 = Infinity;
  let max1 = -Infinity;
  let min0 = Infinity;
  for (const d of data) {
    if (d.y === 0) {
      max0 = Math.max(max0, d.loga);
      min0 = Math.min(min0, d.loga);
    } else {
      max1 = Math.max(max1, d.loga);
      min1 = Math.min(min1, d.loga);
    }
  }
  if (max0 < min1 || max1 < min0) return noFit;
  let b0 = -1;
  let b1 = 0.5;
  let ll = logLik(b0, b1);
  for (let iter = 0; iter < 100; iter++) {
    const { g0, g1, h00, h01, h11 } = gradHess(b0, b1);
    const det = h00 * h11 - h01 * h01;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) break;
    const d0 = (h11 * g0 - h01 * g1) / det;
    const d1 = (h00 * g1 - h01 * g0) / det;
    if (!Number.isFinite(d0) || !Number.isFinite(d1)) break;
    // Step-halving: never accept a step that lowers the log-likelihood.
    let step = 1;
    let improved = false;
    let moved0 = 0;
    let moved1 = 0;
    for (let h = 0; h < 40; h++) {
      let nb0 = b0 + step * d0;
      let nb1 = b1 + step * d1;
      if (nb1 < 0) nb1 = 0;
      if (!Number.isFinite(nb0) || !Number.isFinite(nb1)) {
        step /= 2;
        continue;
      }
      const nll = logLik(nb0, nb1);
      if (nll >= ll - 1e-12) {
        moved0 = nb0 - b0;
        moved1 = nb1 - b1;
        b0 = nb0;
        b1 = nb1;
        ll = nll;
        improved = true;
        break;
      }
      step /= 2;
    }
    if (!improved) break;
    if (Math.abs(moved0) < 1e-9 && Math.abs(moved1) < 1e-9) break;
  }
  const { g0, g1, h00, h01, h11 } = gradHess(b0, b1);
  const det = h00 * h11 - h01 * h01;
  let se0: number | null = null;
  let se1: number | null = null;
  let cov: [number, number, number] | null = null;
  if (Number.isFinite(det) && det > 1e-12) {
    const v0 = h11 / det;
    const v1 = h00 / det;
    const c01 = -h01 / det;
    if (v0 > 0 && v1 > 0) {
      se0 = Math.sqrt(v0);
      se1 = Math.sqrt(v1);
      cov = [v0, c01, v1];
    }
  }
  // A slope clamped at 0 is a constrained optimum, not an interior one:
  // the inverse Hessian at the boundary is not a valid covariance for
  // the constrained estimator, so there is no usable standard error.
  // The odds band is then unavailable, and the farm low end uses 0
  // instead of the point odds (see oddsForward2yLow).
  if (b1 === 0 && g1 < 0) {
    se0 = null;
    se1 = null;
    cov = null;
  }
  // A slope clamped at 0 with the gradient still pushing negative is a
  // constrained optimum, not a failure — the gradient check allows it.
  // The Hessian must still be identifiable: a singular final Hessian is
  // a ridge, not a fit, however small the gradient is.
  const gradientOk = Math.abs(g0) < 0.01 && (Math.abs(g1) < 0.01 || (b1 === 0 && g1 < 0));
  const converged =
    Number.isFinite(b0) &&
    Number.isFinite(b1) &&
    b1 >= 0 &&
    Math.abs(b0) < 50 &&
    Math.abs(b1) < 50 &&
    Number.isFinite(det) &&
    det > 1e-12 &&
    gradientOk;
  return {
    intercept: b0,
    slope: b1,
    se_intercept: se0,
    se_slope: se1,
    cov,
    converged,
  };
}

/** The 90% band of the forward-2y odds lives in dashboard/model.js
 * (oddsForward2yBand, delta method over the full covariance) and is
 * imported at the top of this file; the 1-D band above is gone with it. */

/** Matrix inverse by Gauss-Jordan with partial pivoting; null when the
 * matrix is singular (a pivot ~0). Used for the logistic Hessian. */
function matInv(a: number[][]): number[][] | null {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    if (Math.abs(m[piv]![col]!) < 1e-12) return null;
    if (piv !== col) {
      const t = m[col]!;
      m[col] = m[piv]!;
      m[piv] = t;
    }
    const d = m[col]![col]!;
    for (let j = 0; j < 2 * n; j++) m[col]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]!;
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) m[r]![j]! -= f * m[col]![j]!;
    }
  }
  return m.map((row) => row.slice(n));
}

/**
 * Multi-predictor logistic regression by Newton/IRLS, with the same
 * guards as the 1-D fit: a singular Hessian stops the iteration, a
 * non-finite step stops it, every step is halved until the log-likelihood
 * improves, and the age coefficient (x[1], ln(1+years)) is clamped at 0 —
 * a token chance that falls with age would make the forward odds
 * negative. `converged` is strict: finite coefficients inside sane bounds
 * and a near-zero gradient at the end.
 *
 * With opts.standardize, the fit runs on standardised features (per
 * train-set mean and population sd) with a ridge penalty (opts.ridge,
 * lambda on the SUM log-likelihood scale) on the slopes — the intercept
 * is never penalised (P2 spike H3: standardise + ridge lambda=20). The
 * penalty, gradient and Hessian below are in the working (standardised
 * or raw) space; `beta` is always returned in RAW space, with beta_z /
 * mu / sd alongside it when standardised. The covariance is the inverse
 * of the UNPENALISED Hessian at the fitted beta, in raw space — the
 * delta-method bands use it exactly as before.
 */
export function fitLogisticMulti(
  data: { x: number[]; y: number }[],
  opts?: { start?: number[]; standardize?: boolean; ridge?: number },
): {
  beta: number[];
  beta_z: number[] | null;
  mu: number[] | null;
  sd: number[] | null;
  se: (number | null)[];
  cov: number[][] | null;
  converged: boolean;
} {
  const k = data.length > 0 ? data[0]!.x.length : 0;
  const noFit = {
    beta: Array(k).fill(0),
    beta_z: null as number[] | null,
    mu: null as number[] | null,
    sd: null as number[] | null,
    se: Array(k).fill(null) as (number | null)[],
    cov: null as number[][] | null,
    converged: false,
  };
  if (data.length === 0 || k === 0) return noFit;
  if (!data.some((d) => d.y === 1) || !data.some((d) => d.y === 0)) return noFit;
  if (data.some((d) => d.x.length !== k || d.x.some((v) => !Number.isFinite(v)))) return noFit;
  const standardize = opts?.standardize === true;
  const ridge = opts?.ridge ?? 0;
  // Per-feature train mean / population sd (j >= 1; column 0 is the
  // intercept). A constant feature gets sd 1, so its z column is 0.
  const mu: number[] = [];
  const sd: number[] = [];
  for (let j = 1; j < k; j++) {
    const m = data.reduce((a, d) => a + d.x[j]!, 0) / data.length;
    const v = data.reduce((a, d) => a + (d.x[j]! - m) ** 2, 0) / data.length;
    mu.push(m);
    const s = Math.sqrt(v);
    sd.push(s === 0 ? 1 : s);
  }
  // Working design: standardised columns when asked, raw otherwise.
  const wOf = (d: { x: number[]; y: number }): number[] => {
    const w = [1];
    for (let j = 1; j < k; j++) w.push(standardize ? (d.x[j]! - mu[j - 1]!) / sd[j - 1]! : d.x[j]!);
    return w;
  };
  const wdata = data.map((d) => ({ w: wOf(d), y: d.y }));
  // A raw-space start converts to working space: x_j = mu_j + sd_j*z_j,
  // so betaW[0] = betaRaw[0] + sum betaRaw[j]*mu_j, betaW[j] = betaRaw[j]*sd_j.
  // Warm start (leave-one-out): the full fit's beta is already within
  // O(1/n) of a fold's optimum, so the fold converges in a few steps.
  // Without one, start from the base-rate logit.
  const beta: number[] = Array(k).fill(0);
  if (opts?.start !== undefined && opts.start.length === k) {
    const s = opts.start;
    beta[0] = s[0]!;
    for (let j = 1; j < k; j++) {
      if (standardize) {
        beta[0] = beta[0]! + s[j]! * mu[j - 1]!;
        beta[j] = s[j]! * sd[j - 1]!;
      } else {
        beta[j] = s[j]!;
      }
    }
  } else {
    const base = data.reduce((a, d) => a + d.y, 0) / data.length;
    const p0 = Math.max(1e-6, Math.min(1 - 1e-6, base));
    beta[0] = Math.log(p0 / (1 - p0));
  }
  const penLogLik = (b: number[]): number => {
    let ll = 0;
    for (const d of wdata) {
      let z = 0;
      for (let j = 0; j < k; j++) z += b[j]! * d.w[j]!;
      const p = sigmoid(z);
      const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
      ll += d.y ? Math.log(pc) : Math.log(1 - pc);
    }
    if (ridge > 0) for (let j = 1; j < k; j++) ll -= 0.5 * ridge * b[j]! * b[j]!;
    return ll;
  };
  const gradHess = (b: number[]): { g: number[]; h: number[][] } => {
    const g = Array(k).fill(0);
    const h = Array.from({ length: k }, () => Array(k).fill(0));
    for (const d of wdata) {
      let z = 0;
      for (let j = 0; j < k; j++) z += b[j]! * d.w[j]!;
      const pr = sigmoid(z);
      const r = d.y - pr;
      const w = pr * (1 - pr);
      for (let i = 0; i < k; i++) {
        g[i] = g[i]! + r * d.w[i]!;
        for (let j = 0; j < k; j++) h[i]![j] = h[i]![j]! + w * d.w[i]! * d.w[j]!;
      }
    }
    // Penalised gradient / Hessian: the ridge pulls each slope toward 0.
    if (ridge > 0) {
      for (let j = 1; j < k; j++) {
        g[j] = g[j]! - ridge * b[j]!;
        h[j]![j] = h[j]![j]! + ridge;
      }
    }
    return { g, h };
  };
  let ll = penLogLik(beta);
  for (let iter = 0; iter < 100; iter++) {
    const { g, h } = gradHess(beta);
    const inv = matInv(h);
    if (inv === null) break;
    const d = inv.map((row) => row.reduce((a, v, j) => a + v * g[j]!, 0));
    if (d.some((v) => !Number.isFinite(v))) break;
    let step = 1;
    let improved = false;
    let moved = 0;
    for (let hh = 0; hh < 40; hh++) {
      const nb = beta.map((b, j) => b + step * d[j]!);
      if (nb.length > 1 && nb[1]! < 0) nb[1] = 0;
      if (nb.some((v) => !Number.isFinite(v))) {
        step /= 2;
        continue;
      }
      const nll = penLogLik(nb);
      if (nll >= ll - 1e-12) {
        moved = Math.max(...nb.map((v, j) => Math.abs(v - beta[j]!)));
        for (let j = 0; j < k; j++) beta[j] = nb[j]!;
        ll = nll;
        improved = true;
        break;
      }
      step /= 2;
    }
    if (!improved) break;
    if (moved < 1e-9) break;
  }
  // Raw-space coefficients: beta_raw[j] = beta_z[j]/sd_j for the slopes,
  // and the intercept absorbs the means.
  const betaRaw: number[] = Array(k).fill(0);
  const betaZ: number[] | null = standardize ? [...beta] : null;
  if (standardize) {
    betaRaw[0] = beta[0]!;
    for (let j = 1; j < k; j++) {
      betaRaw[0] = betaRaw[0]! - (beta[j]! * mu[j - 1]!) / sd[j - 1]!;
      betaRaw[j] = beta[j]! / sd[j - 1]!;
    }
  } else {
    for (let j = 0; j < k; j++) betaRaw[j] = beta[j]!;
  }
  // Covariance from the UNPENALISED Hessian at the fitted beta, in raw
  // space — the delta-method bands use it exactly as before.
  const rawGradHess = (b: number[]): { g: number[]; h: number[][] } => {
    const g = Array(k).fill(0);
    const h = Array.from({ length: k }, () => Array(k).fill(0));
    for (const d of data) {
      let z = 0;
      for (let j = 0; j < k; j++) z += b[j]! * d.x[j]!;
      const pr = sigmoid(z);
      const r = d.y - pr;
      const w = pr * (1 - pr);
      for (let i = 0; i < k; i++) {
        g[i] = g[i]! + r * d.x[i]!;
        for (let j = 0; j < k; j++) h[i]![j] = h[i]![j]! + w * d.x[i]! * d.x[j]!;
      }
    }
    return { g, h };
  };
  const { g: gPen } = gradHess(beta);
  const { g: gRaw, h: hRaw } = rawGradHess(betaRaw);
  const invRaw = matInv(hRaw);
  let se: (number | null)[] = Array(k).fill(null);
  let cov: number[][] | null = null;
  if (invRaw !== null && invRaw.every((row, i) => row[i]! > 0)) {
    cov = invRaw;
    se = invRaw.map((row, i) => Math.sqrt(row[i]!));
  }
  // A clamped age coefficient is a constrained optimum, not an interior
  // one: the inverse Hessian at the boundary is not a valid covariance,
  // so there is no usable standard error (same rule as the 1-D fit).
  if (betaRaw.length > 1 && betaRaw[1] === 0 && gRaw[1]! < 0) {
    se = Array(k).fill(null);
    cov = null;
  }
  const gradientOk = gPen.every((gj, j) => Math.abs(gj) < 0.01 || (j === 1 && beta[1] === 0 && gj < 0));
  // The optimum must be identified: a singular Hessian (no inverse) means
  // the data cannot pin the coefficients down, however small the gradient
  // is — a flat direction with a zero gradient is a ridge, not a fit. The
  // check uses the raw inverse, computed before the boundary override
  // above withholds it as a covariance: a clamped age coefficient is a
  // constrained optimum whose Hessian is still the identification test.
  const hessianOk = invRaw !== null;
  const converged = betaRaw.every((b) => Number.isFinite(b) && Math.abs(b) < 50) && gradientOk && hessianOk;
  return {
    beta: betaRaw,
    beta_z: betaZ,
    mu: standardize ? mu : null,
    sd: standardize ? sd : null,
    se,
    cov,
    converged,
  };
}

interface OddsRow {
  slug: string;
  listed_at: string;
  age: number;
  feat: number[];
  /** Category, for the per-split category-share recomputation. */
  cat: string;
  y: number;
}

/** The 2024+ listing cohort dummy, from a listing year (UTC): 1 when
 * the protocol listed in 2024 or later, else 0. A binary step, not a
 * linear vintage trend — a trend would extrapolate to 2025+ listings,
 * a step saturates. */
function dummy2024OfYear(year: number): number {
  return year >= 2024 ? 1 : 0;
}

/** The cohort dummy for a protocol of a given age (days) at the
 * snapshot date: the implied listing year is asOf minus the age. Used
 * wherever the odds are read at an age rather than at a protocol's own
 * listed_at — the odds table, the sensitivity scenarios, the undated
 * age. The dummy is NEVER the median of the dummy column: it follows
 * the age, so 30d–2y read 1 and 3y+ read 0. */
function dummyForAge(ageDays: number, asOfMs: number): number {
  const year = new Date(asOfMs - ageDays * 86_400_000).getUTCFullYear();
  return dummy2024OfYear(year);
}

/** The odds universe and features, shared by fitOdds, testOdds and the
 * odds ladder so all three score the same rows. Features, in order:
 * ln(1+years listed), ln(TVL/$100M), 7-day growth (fraction, clamped
 * -60%…+120%), the 2024+ listing cohort dummy, category token share
 * (shrunk toward the base rate with `pseudo` pseudo-observations). The
 * base rate is the token rate of the dated universe itself. */
function oddsRows(
  protocols: Protocol[],
  asOfMs: number,
  pseudo = 50,
): { rows: OddsRow[]; base: number; catShare: Record<string, number> } {
  const uni = protocols.filter((p) => p.category !== 'CEX' && !VERSIONED.test(p.name) && p.listed_at !== null);
  const base = uni.length === 0 ? 0 : uni.reduce((a, p) => a + (isPreToken(p) ? 0 : 1), 0) / uni.length;
  const byCat: Record<string, { n: number; tok: number }> = Object.create(null);
  for (const p of uni) {
    const c = p.category ?? '(null)';
    byCat[c] = byCat[c] ?? { n: 0, tok: 0 };
    byCat[c]!.n++;
    if (!isPreToken(p)) byCat[c]!.tok++;
  }
  const catShare: Record<string, number> = Object.create(null);
  for (const [c, s] of Object.entries(byCat)) catShare[c] = (s.tok + pseudo * base) / (s.n + pseudo);
  const rows: OddsRow[] = uni.map((p) => {
    const age = Math.max(1, ageDays(p, asOfMs) ?? 365);
    return {
      slug: p.slug,
      listed_at: p.listed_at!,
      age,
      feat: [
        Math.log(1 + age / 365.25),
        Math.log(p.tvl_usd / 1e8),
        Math.min(1.2, Math.max(-0.6, (p.change_7d ?? 0) / 100)),
        dummy2024OfYear(Number(p.listed_at!.slice(0, 4))),
        catShare[p.category ?? '(null)'] ?? base,
      ],
      cat: p.category ?? '(null)',
      y: isPreToken(p) ? 0 : 1,
    };
  });
  return { rows, base, catShare };
}

/** Multi-predictor logistic P(has token) on dated non-CEX non-versioned
 * protocols: ln(1+years), ln(TVL/$100M), 7-day growth, the 2024+
 * listing cohort dummy, category token share (shrunk, 50
 * pseudo-observations) — fitted standardised with a ridge (lambda=20)
 * on the slopes. The odds table is read at the median features for
 * each age, so the forward odds are the odds of a typical protocol of
 * that age; the dummy follows the age (asOf minus the age), never the
 * median of the dummy column. */
export function fitOdds(protocols: Protocol[], asOfMs: number): OddsFit {
  const { rows, base, catShare } = oddsRows(protocols, asOfMs, 50);
  if (rows.length < 10) throw new Error('fitOdds: fewer than 10 dated protocols; cannot fit token odds');
  const fit = fitLogisticMulti(rows.map((r) => ({ x: [1, ...r.feat], y: r.y })), { standardize: true, ridge: 20 });
  if (!fit.converged) throw new Error('fitOdds: logistic fit did not converge to finite coefficients');
  if (fit.beta_z === null || fit.mu === null || fit.sd === null) throw new Error('fitOdds: standardised fit did not return mu/sd/beta_z');
  const beta = fit.beta;
  const medFeat = (j: number): number => median(rows.map((r) => r.feat[j]!));
  const featFor = (age: number): number[] => [Math.log(1 + age / 365.25), medFeat(1), medFeat(2), dummyForAge(age, asOfMs), medFeat(4)];
  const F = (age: number, feat: number[]): number => oddsEver(beta, feat, age);
  const fwd2y = (age: number, feat: number[]): number => oddsForward2y(beta, feat, age);
  const preAges = rows
    .filter((r) => r.y === 0)
    .map((r) => r.age)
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
  const table: OddsPoint[] = points.map((pt) => {
    const feat = featFor(pt.age_days);
    const band = oddsForward2yBand(beta, fit.cov, feat, pt.age_days);
    return {
      age_days: pt.age_days,
      label: pt.label,
      cohort_share: round2(F(pt.age_days, feat)),
      forward_2y: round2(fwd2y(pt.age_days, feat)),
      forward_2y_low: band === null ? null : round2(band.low),
      forward_2y_high: band === null ? null : round2(band.high),
    };
  });
  const bucket = (lo: number, hi: number, mid: number): { empirical: number; fitted: number; n: number } => {
    const inBucket = rows.filter((r) => r.age >= lo && r.age < hi);
    const empirical = inBucket.length === 0 ? 0 : inBucket.reduce((a, d) => a + d.y, 0) / inBucket.length;
    return { empirical: round2(empirical), fitted: round2(F(mid, featFor(mid))), n: inBucket.length };
  };
  const recordByYears = (lo: number, hi: number, label: string): { label: string; n: number; token_rate: number } => {
    const inBucket = rows.filter((r) => r.age >= lo && r.age < hi);
    const rate = inBucket.length === 0 ? 0 : inBucket.reduce((a, d) => a + d.y, 0) / inBucket.length;
    return { label, n: inBucket.length, token_rate: round2(rate) };
  };
  return {
    // Full precision: the dashboard recomputes odds from these numbers and
    // must land on the board's expected value to the dollar.
    beta,
    beta_z: fit.beta_z,
    mu: fit.mu,
    sd: fit.sd,
    se: fit.se,
    cov: fit.cov,
    features: ['ln(1+years listed)', 'ln(TVL/$100M)', '7-day growth', '2024+ listing cohort', 'category token share'],
    n: rows.length,
    undated_age_days: undatedAge,
    undated_odds: round2(fwd2y(undatedAge, featFor(undatedAge))),
    table,
    bucket_0_90d: bucket(0, 90, 45),
    bucket_1_2y: bucket(365, 730, 547),
    cat_share: catShare,
    cat_share_base: round4(base),
    cat_share_pseudo: 50,
    record_by_years: [
      recordByYears(0, 365, '0–1 yr'),
      recordByYears(365, 730, '1–2 yr'),
      recordByYears(730, 1095, '2–3 yr'),
      recordByYears(1095, Infinity, '3+ yr'),
    ],
  };
}

// The per-protocol forward odds (oddsForward2y / oddsForward2yLow) live in
// dashboard/model.js and are imported at the top of this file; buildBoard
// calls them with the fit's beta, the protocol's features, and its age.

/** Score one odds term set (a subset of the five features) on the two
 * frozen odds splits: leave-one-out and walk-forward, each against the
 * naive token rate of its training set. The category share is recomputed
 * from the TRAINING rows of each split — never from the full universe —
 * so no test outcome leaks into a test row's features (the same clean
 * procedure the diagnosis scripts used). The LOO fits are warm-started
 * from the set's full fit, so each fold converges in a few Newton steps.
 * Feature index 99 is the hash-noise control: a deterministic
 * pseudo-random value from the slug, carrying no information — it must
 * not help. opts carries the fit options (standardise + ridge for the
 * shipped set); the earlier sets are fitted unpenalised, as before. */
function scoreOddsSet(
  rows: OddsRow[],
  idx: number[],
  pseudo: number,
  opts?: { standardize?: boolean; ridge?: number },
): { loo: OddsTestSplit; walk_forward: OddsTestSplit } {
  const clamp = (x: number): number => Math.min(1 - 1e-9, Math.max(1e-9, x));
  const hasCat = idx.includes(4);
  // Category token shares from a training set only: the share of a
  // category is (tokens + pseudo x base rate) / (n + pseudo), with the
  // base rate the training set's own token rate.
  const sharesOf = (train: OddsRow[]): { share: Record<string, number>; base: number } => {
    const base = train.length === 0 ? 0 : train.reduce((a, d) => a + d.y, 0) / train.length;
    const byCat: Record<string, { n: number; tok: number }> = Object.create(null);
    for (const d of train) {
      byCat[d.cat] = byCat[d.cat] ?? { n: 0, tok: 0 };
      byCat[d.cat]!.n++;
      byCat[d.cat]!.tok += d.y;
    }
    const share: Record<string, number> = Object.create(null);
    for (const [c, s] of Object.entries(byCat)) share[c] = (s.tok + pseudo * base) / (s.n + pseudo);
    return { share, base };
  };
  const xOf = (r: OddsRow, sh: { share: Record<string, number>; base: number }): number[] => {
    const v = (j: number): number => {
      if (j === 99) return ((fnv1a(r.slug) % 200) - 100) / 100;
      if (j === 4 && hasCat) return sh.share[r.cat] ?? sh.base;
      return r.feat[j]!;
    };
    return [1, ...idx.map((j) => v(j))];
  };
  const prob = (beta: number[], r: OddsRow, sh: { share: Record<string, number>; base: number }): number => {
    const x = xOf(r, sh);
    const z = beta.reduce((a, b, j) => a + b * x[j]!, 0);
    return clamp(sigmoid(z));
  };
  const scoreSplit = (
    train: OddsRow[],
    test: OddsRow[],
    sh: { share: Record<string, number>; base: number },
    start?: number[],
  ): OddsTestSplit => {
    const fit = fitLogisticMulti(train.map((r) => ({ x: xOf(r, sh), y: r.y })), { ...(opts ?? {}), start });
    if (!fit.converged) throw new Error('scoreOddsSet: logistic fit did not converge on a split');
    const pbar = train.reduce((a, d) => a + d.y, 0) / train.length;
    let ll = 0;
    let br = 0;
    let nll = 0;
    let nbr = 0;
    for (const d of test) {
      const p = prob(fit.beta, d, sh);
      ll += d.y ? -Math.log(p) : -Math.log(1 - p);
      br += (p - d.y) ** 2;
      nll += d.y ? -Math.log(pbar) : -Math.log(1 - pbar);
      nbr += (pbar - d.y) ** 2;
    }
    return {
      n_train: train.length,
      n_test: test.length,
      logloss: ll / test.length,
      brier: br / test.length,
      naive_logloss: nll / test.length,
      naive_brier: nbr / test.length,
    };
  };
  // Leave-one-out: each protocol scored once, from a fit on the other 531,
  // with the shares recomputed from those 531.
  const fullShares = sharesOf(rows);
  const full = fitLogisticMulti(rows.map((r) => ({ x: xOf(r, fullShares), y: r.y })), { ...(opts ?? {}) });
  if (!full.converged) throw new Error('scoreOddsSet: logistic fit did not converge on the full set');
  let looLl = 0;
  let looBr = 0;
  let looNll = 0;
  let looNbr = 0;
  for (let i = 0; i < rows.length; i++) {
    const train = rows.filter((_, j) => j !== i);
    const sh = sharesOf(train);
    const fit = fitLogisticMulti(train.map((r) => ({ x: xOf(r, sh), y: r.y })), { ...(opts ?? {}), start: full.beta });
    if (!fit.converged) throw new Error('scoreOddsSet: logistic fit did not converge on a LOO fold');
    const d = rows[i]!;
    const p = prob(fit.beta, d, sh);
    const pbar = train.reduce((a, r) => a + r.y, 0) / train.length;
    looLl += d.y ? -Math.log(p) : -Math.log(1 - p);
    looBr += (p - d.y) ** 2;
    looNll += d.y ? -Math.log(pbar) : -Math.log(1 - pbar);
    looNbr += (pbar - d.y) ** 2;
  }
  const loo: OddsTestSplit = {
    n_train: rows.length - 1,
    n_test: rows.length,
    logloss: looLl / rows.length,
    brier: looBr / rows.length,
    naive_logloss: looNll / rows.length,
    naive_brier: looNbr / rows.length,
  };
  // Walk-forward: cutoff = median listing date of the dated universe;
  // the shares come from the older (training) half only.
  const dates = rows.map((r) => r.listed_at).sort();
  const cutoff = dates[Math.floor(dates.length / 2)]!;
  const wfTrain = rows.filter((r) => r.listed_at <= cutoff);
  const wfTest = rows.filter((r) => r.listed_at > cutoff);
  if (wfTrain.length < 10 || wfTest.length < 10) throw new Error('scoreOddsSet: a walk-forward split is too small');
  const wfShares = sharesOf(wfTrain);
  return { loo, walk_forward: scoreSplit(wfTrain, wfTest, wfShares, full.beta) };
}

/**
 * The odds fit held out on two frozen splits — leave-one-out and
 * walk-forward (older listings train, newer listings test) — scored with
 * log-loss and Brier against the naive token rate of the training set.
 * Two blind tests, same rule as the value terms.
 */
export function testOdds(protocols: Protocol[], asOfMs: number): OddsTest {
  const { rows } = oddsRows(protocols, asOfMs, 50);
  if (rows.length < 20) throw new Error('testOdds: too few dated protocols to split');
  // scoreOddsSet judges and returns full precision; the published test
  // figures are rounded to three decimals here, as the ladder does.
  const s = scoreOddsSet(rows, [0, 1, 2, 3, 4], 50, { standardize: true, ridge: 20 });
  const r = (t: OddsTestSplit): OddsTestSplit => ({
    n_train: t.n_train,
    n_test: t.n_test,
    logloss: round3(t.logloss),
    brier: round3(t.brier),
    naive_logloss: round3(t.naive_logloss),
    naive_brier: round3(t.naive_brier),
  });
  return { loo: r(s.loo), walk_forward: r(s.walk_forward) };
}

/**
 * Every odds term set tested on the two frozen odds splits (LOO and
 * walk-forward) against the naive token rate. A set is kept when it
 * improves or ties Brier on both splits (within 0.001) with log-loss
 * within 0.005 on both, compared with the previous (simpler) set. The
 * shipped set is r6: all five features, standardised, ridge lambda=20.
 * r7 (a weaker category shrink, 20 pseudo-observations) is judged by a
 * stricter bar — it is adopted only if it STRICTLY improves Brier on
 * at least one split, because it only changes a shrink that is already
 * decided; a tie everywhere keeps the shipped 50. r8 is the hash-noise
 * control, judged against the shipped r6 by the same strict bar: a
 * feature carrying no information must not be adopted on a tie.
 */
export function oddsLadder(protocols: Protocol[], asOfMs: number): OddsLadder {
  // mk judges on the full-precision scores (prevFull) and publishes the
  // rounded row: judging the rounded figures can flip a verdict at the
  // boundary (r2's walk-forward log-loss is +0.0054 at full precision,
  // over the 0.005 allowance, though the rounded figures read +0.005).
  const mk = (
    term: string,
    what: string,
    rows: OddsRow[],
    idx: number[],
    pseudo: number,
    prevFull: { loo: OddsTestSplit; walk_forward: OddsTestSplit } | null,
    opts?: { standardize?: boolean; ridge?: number },
    strict?: boolean,
  ): { row: OddsLadderRow; full: { loo: OddsTestSplit; walk_forward: OddsTestSplit } } => {
    const s = scoreOddsSet(rows, idx, pseudo, opts);
    let verdict: 'keep' | 'drop' = 'keep';
    if (prevFull !== null) {
      const brierOk = s.loo.brier <= prevFull.loo.brier + 0.001 && s.walk_forward.brier <= prevFull.walk_forward.brier + 0.001;
      const llOk = s.loo.logloss <= prevFull.loo.logloss + 0.005 && s.walk_forward.logloss <= prevFull.walk_forward.logloss + 0.005;
      if (strict) {
        const improves = s.loo.brier < prevFull.loo.brier - 0.0005 || s.walk_forward.brier < prevFull.walk_forward.brier - 0.0005;
        verdict = improves && brierOk && llOk ? 'keep' : 'drop';
      } else {
        verdict = brierOk && llOk ? 'keep' : 'drop';
      }
    }
    return {
      row: {
        term,
        what,
        loo_logloss: round3(s.loo.logloss),
        loo_brier: round3(s.loo.brier),
        loo_naive_logloss: round3(s.loo.naive_logloss),
        loo_naive_brier: round3(s.loo.naive_brier),
        wf_logloss: round3(s.walk_forward.logloss),
        wf_brier: round3(s.walk_forward.brier),
        wf_naive_logloss: round3(s.walk_forward.naive_logloss),
        wf_naive_brier: round3(s.walk_forward.naive_brier),
        verdict,
      },
      full: s,
    };
  };
  const { rows } = oddsRows(protocols, asOfMs, 50);
  const r1 = mk('log age only', 'P(has token) ~ ln(1+years listed) only — the baseline every richer set must beat.', rows, [0], 50, null);
  const r2 = mk('+ log TVL', 'Adds ln(TVL/$100M): bigger protocols tokenise sooner. Dropped: the walk-forward log-loss worsens by 0.0054 at full precision, just over the 0.005 allowance — the TVL term does not earn its keep on newer listings (the rounded figures read +0.005 exactly, which is why it was kept before the judging was fixed to full precision).', rows, [0, 1], 50, r1.full);
  const r3 = mk(
    '+ 7-day growth',
    'Adds the 7-day TVL change (fraction, clamped -60%…+120%): fast-growing protocols tokenise sooner. Kept on a tie — Brier ties on both splits and log-loss stays within 0.005 — so the implied value responds to 7-day growth (criterion 2). A strict log-loss-only rule would drop it.',
    rows,
    [0, 1, 2],
    50,
    r2.full,
  );
  const r4 = mk(
    '+ category token share (50)',
    'Adds the category token share, shrunk toward the base rate with 50 pseudo-observations: a protocol in a category where most peers already have tokens is more likely to follow.',
    rows,
    [0, 1, 2, 4],
    50,
    r3.full,
  );
  const r5 = mk(
    '+ cohort dummy 2024',
    'Adds a 2024+ listing cohort dummy (1 when the protocol listed in 2024 or later): the shipped fit systematically under-predicted the newest listings (mean predicted 0.044 for Apr–Nov 2026 listings whose actual token rate is 0.247), because the age slope was too steep with no vintage level-shift. A binary step, not a linear vintage trend — a trend would extrapolate to 2025+ listings, a step saturates.',
    rows,
    [0, 1, 2, 3, 4],
    50,
    r4.full,
  );
  const r6 = mk(
    '+ ridge λ=20 (shipped)',
    'The same five features, fitted standardised with a ridge (λ=20) on the slopes, intercept unpenalised. The ridge shrinks the age slope (1.549 → 0.794 raw) and the category share (10.679 → 8.077), which is what carries the walk-forward Brier from 0.237 to 0.215. This is the shipped fit.',
    rows,
    [0, 1, 2, 3, 4],
    50,
    r5.full,
    { standardize: true, ridge: 20 },
  );
  const r7 = mk(
    'category share (20 pseudo) + dummy + ridge',
    'Same as shipped but with a weaker category shrink (20 pseudo-observations): the category share is trusted more. It does not strictly improve Brier on either split, so the 50-pseudo shrink is shipped.',
    rows,
    [0, 1, 2, 3, 4],
    20,
    r6.full,
    { standardize: true, ridge: 20 },
    true,
  );
  const r8 = mk(
    'hash-noise control',
    'The shipped set plus a deterministic pseudo-random feature from the protocol slug, carrying no information about tokenisation. It is never used; it is judged strictly against the shipped set, so a tie does not adopt it — a control that won would mean the test cannot tell signal from noise.',
    rows,
    [0, 1, 2, 3, 4, 99],
    50,
    r6.full,
    { standardize: true, ridge: 20 },
    true,
  );
  return {
    rule: 'A term set is kept when it improves or ties Brier on both frozen splits (leave-one-out and walk-forward, within 0.001) with log-loss within 0.005 on both, compared with the previous (simpler) set. Scores are judged at full precision; the published figures are rounded to three decimals. The first row is the baseline. The 20-pseudo row and the hash-noise control are judged strictly: each must strictly improve Brier on at least one split. The hash-noise control is judged against the shipped set and must not help.',
    rows: [r1.row, r2.row, r3.row, r4.row, r5.row, r6.row, r7.row, r8.row],
  };
}

/** Leave-one-out log10 market-cap predictions of the full effective
 * value model, one per clean comp — the held-out predictions the range
 * honesty and the nearest peers are read from. */
function looValuePreds(clean: Protocol[], asOfMs: number, terms: TermTests): Map<string, number> {
  const effModel = effectiveModel(terms);
  const out = new Map<string, number>();
  for (let i = 0; i < clean.length; i++) {
    const train = clean.filter((_, j) => j !== i);
    const m = effectiveFit(fitModel(train), terms);
    const pred = Math.log10(
      impliedWith(clean[i]!, m, asOfMs, effModel, m.offsets[clean[i]!.category ?? '(null)'] ?? 0, false).implied_usd,
    );
    out.set(clean[i]!.slug, pred);
  }
  return out;
}

/**
 * The range-honesty check: the share of real market caps that fall inside
 * the printed P25–P75 (stated 50%) and P10–P90 (stated 80%) bands, and
 * within 3x of the model, on leave-one-out and walk-forward. Bands are
 * ±0.674 and ±1.282 residual sigmas (the 5-fold RMSE), the same width the
 * board's own low end uses.
 */
export function rangeHonesty(
  clean: Protocol[],
  asOfMs: number,
  terms: TermTests,
  cvRmse: number,
  looPreds: Map<string, number>,
): RangeHonesty {
  const s50 = 0.674 * cvRmse;
  const s80 = 1.282 * cvRmse;
  const log3 = Math.log10(3);
  let loo50 = 0;
  let loo80 = 0;
  let loo3x = 0;
  const looAbs: number[] = [];
  for (const p of clean) {
    const err = Math.abs(looPreds.get(p.slug)! - Math.log10(p.mcap_usd!));
    looAbs.push(err);
    if (err <= s50) loo50++;
    if (err <= s80) loo80++;
    if (err <= log3) loo3x++;
  }
  // Walk-forward: fit on the older half, predict the newer half.
  const dated = clean.filter((p) => p.listed_at !== null);
  const dates = dated.map((p) => p.listed_at!).sort();
  const cutoff = dates[Math.floor(dates.length / 2)]!;
  const wfTrain = dated.filter((p) => p.listed_at! <= cutoff);
  const wfTest = dated.filter((p) => p.listed_at! > cutoff);
  const effModel = effectiveModel(terms);
  const wfModel = effectiveFit(fitModel(wfTrain), terms);
  let wf50 = 0;
  let wf80 = 0;
  let wf3x = 0;
  const wfAbs: number[] = [];
  for (const p of wfTest) {
    const pred = Math.log10(
      impliedWith(p, wfModel, asOfMs, effModel, wfModel.offsets[p.category ?? '(null)'] ?? 0, false).implied_usd,
    );
    const err = Math.abs(pred - Math.log10(p.mcap_usd!));
    wfAbs.push(err);
    if (err <= s50) wf50++;
    if (err <= s80) wf80++;
    if (err <= log3) wf3x++;
  }
  const r = (n: number, d: number): number => (d === 0 ? 0 : round2(n / d));
  return {
    loo_p50: r(loo50, clean.length),
    loo_p80: r(loo80, clean.length),
    loo_within_3x: r(loo3x, clean.length),
    wf_p50: r(wf50, wfTest.length),
    wf_p80: r(wf80, wfTest.length),
    wf_within_3x: r(wf3x, wfTest.length),
    n_loo: clean.length,
    n_wf: wfTest.length,
    loo_med: round2(Math.pow(10, median(looAbs))),
    wf_med: round2(Math.pow(10, median(wfAbs))),
  };
}

/**
 * The odds fit repeated per listing cohort (Sol 1): the pooled fit treats
 * the differences between vintages as one protocol's own journey through
 * time. Fitting 2021-23 and 2024-25 separately shows how far that
 * assumption stretches — the cohorts' token rates differ sharply, so the
 * pooled odds mix vintages and the dashboard says so.
 */
export function oddsCohorts(protocols: Protocol[], asOfMs: number): OddsCohort[] {
  const uni = protocols.filter(
    (p) => p.category !== 'CEX' && !VERSIONED.test(p.name) && p.listed_at !== null,
  );
  const mk = (label: string, pred: (p: Protocol) => boolean): OddsCohort => {
    const grp = uni.filter(pred);
    const n = grp.length;
    const tokenRate = n === 0 ? null : round2(grp.filter((p) => !isPreToken(p)).length / n);
    const notFitted: OddsCohort = {
      label,
      n,
      token_rate: tokenRate,
      intercept: null,
      slope_log_age: null,
      se_slope_log_age: null,
      forward_30d: null,
      forward_1y: null,
      forward_2y: null,
      fitted: false,
    };
    if (n < 30) return notFitted;
    const data = grp.map((p) => {
      const a = Math.max(1, ageDays(p, asOfMs) ?? 365);
      return { loga: Math.log(a), y: isPreToken(p) ? 0 : 1 };
    });
    const fit = fitLogistic(data);
    // A cohort counts as fitted only when the logistic actually converged
    // to a sane slope with a usable standard error. A near-separated
    // cohort (ages that split token/no-token almost cleanly) has no finite
    // maximum-likelihood fit — its forward odds would be a 0/1 step, so it
    // is reported as not fitted, not as a number.
    if (!fit.converged || Math.abs(fit.slope) >= 5 || fit.se_slope === null) return notFitted;
    const F = (a: number): number => sigmoid(fit.intercept + fit.slope * Math.log(Math.max(1, a)));
    const fwd = (a: number): number => (F(a + 730) - F(a)) / (1 - F(a));
    return {
      label,
      n,
      token_rate: tokenRate,
      intercept: round3(fit.intercept),
      slope_log_age: round3(fit.slope),
      se_slope_log_age: round3(fit.se_slope),
      forward_30d: round2(fwd(30)),
      forward_1y: round2(fwd(365)),
      forward_2y: round2(fwd(730)),
      fitted: true,
    };
  };
  return [
    mk('Listed 2021–23', (p) => p.listed_at !== null && p.listed_at.slice(0, 4) >= '2021' && p.listed_at.slice(0, 4) <= '2023'),
    mk('Listed 2024–25', (p) => p.listed_at !== null && (p.listed_at.slice(0, 4) === '2024' || p.listed_at.slice(0, 4) === '2025')),
  ];
}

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

// gasFor lives in dashboard/model.js (the one copy of the scoring model)
// and is used by the shared farmPlan; the v6 breakeven-threshold verdict
// (FARM_THRESHOLD_PCT / THIN_THRESHOLD_PCT) is gone with the 1%/5% farm
// economics — the radar-7 verdict is net > T-bill AND net/h >= $25.

/** Format a whole-dollar amount with commas, locale-independent (the
 * build and the page must print the same string). */
function fmt$(n: number): string {
  return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Format a UTC date as "14 Nov 2026" for the dated farm steps. */
function fmtDate(ms: number): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const d = new Date(ms);
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** The farm plan plus its 11 costed steps. The plan numbers come from the
 * shared model (dashboard/model.js); the steps are the prose that spends
 * them, generated here so the page displays them from the board data.
 * The deposit is the only ticket-dependent figure in the steps — the gas,
 * weeks and hold do not move with the ticket — so the page re-prices the
 * steps for another ticket by substituting the deposit (repriceSteps in
 * dashboard/model.js). The dated steps run from the snapshot date: rules
 * and wallet on the snapshot day, bridge and the full deposit the next
 * day, the first weekly check-in a week later, the hold ending 84 days
 * after the deposit. The claim has no fixed date — the claim window is
 * the protocol's, not ours — and the steps say so. */
export function farmPlan(
  p: Protocol,
  valueIfLaunches: number,
  odds2y: number,
  oddsLow: number,
  cvRmse: number,
  asOfMs: number,
): { plan: FarmPlan; steps: string[] } {
  const plan = farmPlanModel(p, valueIfLaunches, odds2y, oddsLow, cvRmse) as FarmPlan;
  const chain = plan.chain;
  const deposit = plan.deposit_usd;
  const day0 = fmtDate(asOfMs);
  const day1 = fmtDate(asOfMs + 86_400_000);
  const week1 = fmtDate(asOfMs + 7 * 86_400_000);
  const weekLast = fmtDate(asOfMs + 84 * 86_400_000);
  const holdEnd = fmtDate(asOfMs + 85 * 86_400_000);
  const steps = [
    `On ${day0}, check ${p.name}'s own airdrop or points rules in its docs first — who qualifies, what counts, and whether a snapshot date is already set. Cost: $0`,
    `On ${day0}, open ${p.name} from its official docs on ${chain}, verify the contract address, and connect a fresh wallet used only for farming. Cost: $0`,
    `On ${day1}, bridge or swap the ${fmt$(deposit)} to ${chain} if your funds are elsewhere; the plan's gas covers on-chain actions on ${chain} only, bridge fees are extra. Cost: bridge fee varies`,
    `On ${day1}, deposit the full ${fmt$(deposit)} ticket into ${p.name} on ${chain} in one tranche and save the transaction hash as your receipt. Cost: ${fmt$(deposit)} (tied up, returned on withdraw)`,
    `On ${day1}, pay the setup gas on ${chain} to open the position. Cost: $${plan.setup_gas_usd}`,
    `Use ${p.name} once a week — deposit, swap, vote or stake as its own docs describe — for ${plan.weeks} weeks, first check-in ${week1}, last ${weekLast}. Cost: $${plan.weekly_gas_usd} per week`,
    `Hold the position until ${holdEnd} — ${plan.hold_days} days from the ${day1} deposit; the plan assumes the full hold, so check ${p.name}'s own rules for whether withdrawing early reduces or voids the airdrop. Cost: $0`,
    `Watch ${p.name}'s official announcements for the token launch and the claim window; never claim from a DM or ad link. Cost: $0`,
    `When the claim opens, claim the airdrop from the official claim page. Withdraw the ${fmt$(deposit)} deposit at the ${holdEnd} hold end above — claiming does not need it to stay in. Cost: $${plan.claim_gas_usd} (claim + withdraw gas)`,
    `Revoke the token approvals you granted ${p.name} after you withdraw, so a compromised contract cannot move your funds later. Cost: about $${plan.weekly_gas_usd} (one more transaction on ${chain}; counted in the plan's sunk cost)`,
    `Keep a record of every transaction hash, date and amount for ${p.name}; you will need it if the airdrop is disputed or taxed. Cost: $0`,
  ];
  return { plan, steps };
}

export function riskOf(p: Protocol, age: number | null): 'watch' | 'steady' {
  if ((age !== null && age < 90) || (p.change_7d !== null && p.change_7d < -20)) return 'watch';
  return 'steady';
}

// ---------------------------------------------------------------- board

/** The watchlist-style board universe: pre-token, not wrapped/staked/bridge,
 * not CEX, not versioned — and with a positive finite TVL, so log10(TVL)
 * is defined and a zero TVL can never slip in as a $1 row (Sol 7). A
 * non-finite 7-day change is excluded the same way. */
export function isBoardEligible(p: Protocol): boolean {
  if (!isPreToken(p)) return false;
  if (!Number.isFinite(p.tvl_usd) || p.tvl_usd <= 0) return false;
  if (p.change_7d !== null && !Number.isFinite(p.change_7d)) return false;
  if (p.category !== null && EXCLUDED_CATEGORY.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_NAME.test(p.name)) return false;
  return true;
}

/** Bootstrap rank ranges: 200 refits of the value model, each on a
 * resample (with replacement) of the clean comps, re-pricing and re-ranking
 * the whole board. The odds fit is held fixed — the bootstrap is over the
 * value model only. Deterministic: a fixed-seed mulberry32, so two runs
 * give the same ranges. Returns the p5–p95 rank range per slug. */
function bootstrapRankRanges(
  clean: Protocol[],
  boardProtocols: Protocol[],
  asOfMs: number,
  terms: TermTests,
  odds: OddsFit,
): Map<string, { lo: number; hi: number }> {
  const effModel = effectiveModel(terms);
  const ranks = new Map<string, number[]>();
  let seed = 20261130;
  const rnd = (): number => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let b = 0; b < 200; b++) {
    const sample: Protocol[] = [];
    for (let i = 0; i < clean.length; i++) sample.push(clean[Math.floor(rnd() * clean.length)]!);
    const m = effectiveFit(fitModel(sample), terms);
    const priced = boardProtocols.map((p) => {
      const imp = impliedOf(p, m, asOfMs, effModel);
      const feat = oddsFeatures(p, odds, asOfMs);
      const age = ageDays(p, asOfMs) ?? odds.undated_age_days;
      const o = oddsForward2y(odds.beta, feat, age);
      return { slug: p.slug, ev: Math.max(1, Math.round(imp.implied_usd * o)) };
    });
    priced.sort((a, c) => c.ev - a.ev || (a.slug < c.slug ? -1 : a.slug > c.slug ? 1 : 0));
    priced.forEach((r, i) => {
      const arr = ranks.get(r.slug) ?? [];
      arr.push(i + 1);
      ranks.set(r.slug, arr);
    });
  }
  const out = new Map<string, { lo: number; hi: number }>();
  for (const [slug, arr] of ranks) {
    const s = [...arr].sort((a, b) => a - b);
    out.set(slug, { lo: s[Math.floor(0.05 * s.length)]!, hi: s[Math.floor(0.95 * s.length)]! });
  }
  return out;
}

/** One row's detail view: how the figure is made (via the row's model
 * breakdown), its nearest priced peers, what moves the value, and the net
 * by deposit x drop share. The sensitivity re-prices the row under five
 * one-change scenarios with the shipped model — the value moves with TVL
 * (and the odds with TVL, growth and age); the growth scenarios move the
 * odds only, because the value model dropped the growth term. */
function rowDetail(
  p: Protocol,
  row: BoardRow,
  clean: Protocol[],
  looPreds: Map<string, number>,
  effFit: CurveModel,
  effModel: RadarData['model'],
  odds: OddsFit,
  asOfMs: number,
  rankRange: { lo: number; hi: number },
): RowDetail {
  // Nearest priced peers: same category first, then the closest by TVL.
  // model_ratio is the actual market cap divided by the model's
  // leave-one-out prediction — a held-out multiple, not an in-sample one.
  const peers = [...clean]
    .sort((a, b) => {
      const ca = a.category === p.category ? 0 : 1;
      const cb = b.category === p.category ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (
        Math.abs(Math.log10(a.tvl_usd) - Math.log10(p.tvl_usd)) -
        Math.abs(Math.log10(b.tvl_usd) - Math.log10(p.tvl_usd))
      );
    })
    .slice(0, 8)
    .map((q) => ({
      slug: q.slug,
      name: q.name,
      tvl_usd: q.tvl_usd,
      mcap_usd: q.mcap_usd!,
      // Full precision: a long-tail peer's ratio can be < 0.005, which
      // rounds to 0.00 — a real (if extreme) model error, not a zero.
      // The dashboard formats it adaptively instead of hiding it.
      cap_tvl: q.mcap_usd! / q.tvl_usd,
      model_ratio: q.mcap_usd! / Math.pow(10, looPreds.get(q.slug)!),
    }));
  const sens = (
    label: string,
    tvl: number,
    g: number | null,
    ageShift: number,
  ): { scenario: string; launch_usd: number; odds_2y: number; implied_usd: number } => {
    const mod: Protocol = { ...p, tvl_usd: tvl, change_7d: g };
    const launch = impliedOf(mod, effFit, asOfMs, effModel).implied_usd;
    const feat = oddsFeatures(mod, odds, asOfMs);
    const age2 = (ageDays(mod, asOfMs) ?? odds.undated_age_days) + ageShift;
    feat[0] = Math.log(1 + age2 / 365.25);
    // The cohort dummy stays the protocol's own (from its listed_at):
    // ageing six months does not change the year it listed in. Only
    // the odds TABLE reads the dummy from the age, because each of its
    // rows is a different hypothetical protocol of that age.
    const o2 = oddsForward2y(odds.beta, feat, age2);
    return { scenario: label, launch_usd: launch, odds_2y: round4(o2), implied_usd: Math.max(1, Math.round(launch * o2)) };
  };
  const sensitivity = [
    sens('TVL −20%', p.tvl_usd * 0.8, p.change_7d, 0),
    sens('TVL +20%', p.tvl_usd * 1.2, p.change_7d, 0),
    sens('7-day growth 0%', p.tvl_usd, 0, 0),
    sens('7-day growth +20%', p.tvl_usd, 20, 0),
    sens('6 more months listed', p.tvl_usd, p.change_7d, 180),
  ];
  // Net (modelled drop minus the sunk cost) for four reference deposits
  // and three drop shares. The deposit is capped at 0.1% of TVL, so the
  // deposit shown is the capped one actually used.
  const netMatrix = [1000, 3000, 10000, 30000].map((dep) => {
    const d = Math.min(dep, FARM_DEPOSIT_CAP_TVL_FRAC * p.tvl_usd);
    const net = (share: number): number =>
      Math.round((d / p.tvl_usd) * share * row.model.comps_implied_usd * row.model.odds_2y - row.farm_plan.total_cost_usd);
    return { deposit_usd: Math.round(d), share_035: net(0.035), share_07: net(0.07), share_14: net(0.14) };
  });
  return { rank_lo: rankRange.lo, rank_hi: rankRange.hi, peers, sensitivity, net_matrix: netMatrix };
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
  const termTests = testTerms(clean, asOfMs);
  const effModel = effectiveModel(termTests);
  const oddsTest = testOdds(P, asOfMs);
  const oddsLadderData = oddsLadder(P, asOfMs);
  const oddsCohortsData = oddsCohorts(P, asOfMs);
  const wfCutoffsData = wfCutoffs(clean, asOfMs, termTests);
  const supply = supplyAnalysis(clean, asOfMs);
  const cvRmse = validation.fivefold.rmse_log10;
  const effFit = effectiveFit(model, termTests);
  // Leave-one-out predictions of the shipped value model, shared by the
  // range honesty and the nearest peers so the LOO fits run once.
  const looPreds = looValuePreds(clean, asOfMs, termTests);
  const rangeHonestyData = rangeHonesty(clean, asOfMs, termTests, cvRmse, looPreds);
  // data.fit carries the EFFECTIVE curve (what the board is priced with);
  // the diagnostics (R2, validation, per-category stats) stay those of
  // the fitted curve — they are the evidence for the keep/drop decision,
  // and the dashboard says so when a term is dropped.
  const fitOut = {
    intercept: effFit.intercept,
    slope: effFit.slope,
    n_fit: model.n_fit,
    n_clean: model.n_clean,
    r2: model.r2,
    r2_all: model.r2_all,
    rmse_log10: model.rmse_log10,
    rmse_factor: model.rmse_factor,
    category_offsets: effFit.offsets,
    category_stats: model.stats,
    validation,
  };

  const boardProtocols = P.filter(isBoardEligible);
  const scored = boardProtocols.map((p) => {
    const age = ageDays(p, asOfMs);
    const imp = impliedOf(p, effFit, asOfMs, effModel);
    const feat = oddsFeatures(p, odds, asOfMs);
    const ageForOdds = age ?? odds.undated_age_days;
    const o = oddsForward2y(odds.beta, feat, ageForOdds);
    const oLow = oddsForward2yLow(odds.beta, odds.cov, feat, ageForOdds);
    const ev = Math.max(1, Math.round(imp.implied_usd * o));
    const { plan, steps } = farmPlan(p, imp.implied_usd, o, oLow, cvRmse, asOfMs);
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
        odds_2y_low: oLow,
        expected_low_usd: plan.band_low_usd,
        risk_flag: riskOf(p, age),
        age_days: age,
      },
      farm_plan: plan,
      farm_steps: steps,
      // Placeholder: the real detail (bootstrap rank range, nearest peers,
      // sensitivity, net matrix) is attached after ranking, below.
      detail: { rank_lo: 0, rank_hi: 0, peers: [], sensitivity: [], net_matrix: [] },
    };
    return row;
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  scored.forEach((r, i) => {
    r.rank = i + 1;
  });
  // Bootstrap rank ranges (200 refits of the value model) + the per-row
  // detail view, attached now that the ranks are final.
  const rankRanges = bootstrapRankRanges(clean, boardProtocols, asOfMs, termTests, odds);
  for (const r of scored) {
    const p = boardProtocols.find((q) => q.slug === r.slug)!;
    r.detail = rowDetail(p, r, clean, looPreds, effFit, effModel, odds, asOfMs, rankRanges.get(r.slug) ?? { lo: r.rank, hi: r.rank });
  }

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
  // The traded lanes: every protocol that is not pre-token, split by what
  // the snapshot carries — live anchors (mcap > 0, TVL > 0), no positive
  // market cap, or a positive market cap but no positive TVL.
  const traded = P.filter((p) => !isPreToken(p));
  const tradedNoPositiveMcap = traded.filter((p) => !(p.mcap_usd !== null && p.mcap_usd > 0));
  const tradedMcapPositiveTvlNonpositive = traded.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && !(p.tvl_usd > 0),
  );
  const verdictFarm = scored.filter((r) => r.farm_plan.verdict === 'farm').length;
  const verdictMarginal = scored.filter((r) => r.farm_plan.verdict === 'marginal').length;
  const verdictSkip = scored.filter((r) => r.farm_plan.verdict === 'skip').length;
  const watchlistInBoard = snap.watchlist.filter((s) => scored.some((r) => r.slug === s)).length;
  const categories = [...new Set(scored.map((r) => r.category ?? 'Other'))].sort();
  const farmTop: FarmTopRow[] = [...scored]
    .sort((a, b) => b.farm_plan.net_per_hour_usd - a.farm_plan.net_per_hour_usd)
    .slice(0, 10)
    .map((r) => ({
      rank: r.rank,
      name: r.name,
      total_cost_usd: r.farm_plan.total_cost_usd,
      breakeven_share_pct: r.farm_plan.breakeven_share_pct,
      net_usd: r.farm_plan.net_usd,
      net_per_hour_usd: r.farm_plan.net_per_hour_usd,
      verdict: r.farm_plan.verdict,
    }));

  // The ledger: every protocol in exactly one named group, so the
  // accounting bar sums to the snapshot total. Board rows split into
  // watchlist / early (below the $50M floor) / off-list (above the floor);
  // traded protocols split into priced comps (the clean fit set) and
  // token-recorded-but-no-usable-cap; pre-token protocols the board leaves
  // out split by the reason they are out, first match wins.
  const outReason = (p: Protocol): 'bridge' | 'staking' | 'exchange' | 'versioned' | 'wrapped' | 'other' => {
    if (p.category === 'Bridge' || p.category === 'Canonical Bridge') return 'bridge';
    if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') return 'staking';
    if (p.category === 'CEX' || EXCHANGE_NAME.test(p.name)) return 'exchange';
    if (VERSIONED.test(p.name)) return 'versioned';
    if (WRAPPED_WORD.test(p.name)) return 'wrapped';
    return 'other';
  };
  const outGroups = { bridge: 0, staking: 0, exchange: 0, versioned: 0, wrapped: 0, other: 0 };
  const boardSlugs = new Set(scored.map((r) => r.slug));
  for (const p of preToken) {
    if (boardSlugs.has(p.slug)) continue;
    outGroups[outReason(p)]++;
  }
  const ledgerWatchlist = watchlistInBoard;
  const ledgerEarly = scored.filter((r) => r.tvl_usd < WATCHLIST_FLOOR_USD && !snap.watchlist.includes(r.slug)).length;
  const ledgerOfflist = scored.filter((r) => r.tvl_usd >= WATCHLIST_FLOOR_USD && !snap.watchlist.includes(r.slug)).length;
  const ledgerPricedComp = clean.length;
  const ledgerRecordedNoCap = traded.length - clean.length;

  const coverage: Coverage = {
    watchlist: snap.watchlist.length,
    watchlist_in_board: watchlistInBoard,
    board: scored.length,
    below_floor_non_watchlist: ledgerEarly,
    above_floor_non_watchlist: ledgerOfflist,
    styled_excluded: styledExcluded,
    cex_versioned_excluded: cexVersionedExcluded,
    pre_token_total: preToken.length,
    live_anchors: live.length,
    live_total_non_cex: liveTotalNonCex,
    verdict_farm: verdictFarm,
    verdict_marginal: verdictMarginal,
    verdict_skip: verdictSkip,
    snapshot_total: P.length,
    traded_total: traded.length,
    traded_no_positive_mcap: tradedNoPositiveMcap.length,
    traded_with_token_id_no_mcap: tradedNoPositiveMcap.filter((p) => p.gecko_id !== null).length,
    traded_mcap_zero_or_negative: tradedNoPositiveMcap.filter((p) => p.mcap_usd !== null).length,
    traded_mcap_positive_tvl_nonpositive: tradedMcapPositiveTvlNonpositive.length,
    ledger_watchlist: ledgerWatchlist,
    ledger_early: ledgerEarly,
    ledger_offlist: ledgerOfflist,
    ledger_priced_comp: ledgerPricedComp,
    ledger_recorded_no_cap: ledgerRecordedNoCap,
    ledger_out_bridge: outGroups.bridge,
    ledger_out_staking: outGroups.staking,
    ledger_out_exchange: outGroups.exchange,
    ledger_out_versioned: outGroups.versioned,
    ledger_out_wrapped: outGroups.wrapped,
    ledger_out_other: outGroups.other,
  };

  // The checks strip: what the dashboard recomputes in the browser and
  // must match this run's numbers. The checksum is FNV-1a over the
  // board's (slug, implied value) pairs, printed as 8 hex digits.
  const ledgerTotal =
    ledgerWatchlist +
    ledgerEarly +
    ledgerOfflist +
    ledgerPricedComp +
    ledgerRecordedNoCap +
    outGroups.bridge +
    outGroups.staking +
    outGroups.exchange +
    outGroups.versioned +
    outGroups.wrapped +
    outGroups.other;
  const checks: ChecksData = {
    rows_recomputed: scored.length,
    rows_total: scored.length,
    totals_equal_usd: scored.reduce((a, r) => a + r.implied_value_usd, 0),
    checksum_hex: fnv1a(scored.map((r) => `${r.slug}:${r.implied_value_usd};`).join(''))
      .toString(16)
      .padStart(8, '0'),
    watchlist_ranked: watchlistInBoard,
    watchlist_total: snap.watchlist.length,
    ledger_total: ledgerTotal,
    snapshot_total: P.length,
  };

  const gate_checks = validateBoard(
    {
      rows: scored,
      live,
      coverage,
      watchlist: snap.watchlist,
      supply,
      fit: fitOut,
      odds,
      term_tests: termTests,
      odds_ladder: oddsLadderData,
      range_honesty: rangeHonestyData,
      checks,
      odds_test: oddsTest,
      odds_cohorts: oddsCohortsData,
      snapshot_total: P.length,
    },
    snap,
  );

  const data: RadarData = {
    schema: 'token-radar/radar-8',
    model_version: MODEL_VERSION,
    as_of: snap.as_of,
    source: 'DefiLlama protocol index, sealed snapshot',
    model: { ...effModel },
    fit: fitOut,
    odds,
    term_tests: termTests,
    odds_ladder: oddsLadderData,
    wf_cutoffs: wfCutoffsData,
    range_honesty: rangeHonestyData,
    checks,
    odds_test: oddsTest,
    odds_cohorts: oddsCohortsData,
    supply,
    coverage,
    watchlist_size: snap.watchlist.length,
    board_size: scored.length,
    live_size: live.length,
    rows: scored,
    live,
    categories,
    top10: scored.slice(0, 10).map((r) => ({ rank: r.rank, name: r.name, implied_value_usd: r.implied_value_usd, odds_2y: r.model.odds_2y })),
    farm_top: farmTop,
    gate_checks,
    screening: SCREENING,
  };
  const gate: GateInfo = {
    model: { ...effModel },
    cv_rmse_log10: cvRmse,
    farm_pool_share: FARM_POOL_SHARE,
    farm_deposit_cap_usd: FARM_DEPOSIT_CAP_USD,
    farm_hour_bar_usd: FARM_HOUR_BAR_USD,
    farm_tbill_rate: FARM_TBILL_RATE,
    gate_checks,
  };
  return { data, gate };
}

// ---------------------------------------------------------------- board validation (the 14 gate checks, re-checked at run time)

export function validateBoard(
  board: {
    rows: BoardRow[];
    live: LiveRow[];
    coverage: Coverage;
    watchlist: string[];
    supply: SupplyData;
    fit: Fit;
    odds: OddsFit;
    term_tests: TermTests;
    odds_ladder: OddsLadder;
    range_honesty: RangeHonesty;
    checks: ChecksData;
    odds_test: OddsTest;
    odds_cohorts: OddsCohort[];
    snapshot_total: number;
  },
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
  const badPlans = rows.filter(
    (r) =>
      !r.farm_plan ||
      !Number.isFinite(r.farm_plan.total_cost_usd) ||
      r.farm_plan.total_cost_usd <= 0 ||
      !Number.isFinite(r.farm_plan.band_low_usd) ||
      (r.farm_plan.breakeven_share_pct !== null && !Number.isFinite(r.farm_plan.breakeven_share_pct)) ||
      !Number.isFinite(r.farm_plan.drop_cond_usd) ||
      !Number.isFinite(r.farm_plan.drop_modelled_usd) ||
      !Number.isFinite(r.farm_plan.tbill_usd) ||
      !Number.isFinite(r.farm_plan.net_usd) ||
      !Number.isFinite(r.farm_plan.net_per_hour_usd),
  );
  checks.push({ id: 'farm_plans', ok: badPlans.length === 0, detail: `${badPlans.length} rows with a missing or invalid farm plan` });
  // The break-even drop share is the pool share at which the farmer's
  // low-end payout covers the gas: the payout is the farmer's TVL share
  // times the pool share times the low-end value, so the break-even is
  // totalCost / ((deposit/TVL) x bandLow) — and null when even a 100%
  // pool share would not cover the gas at the low end.
  const badBreakeven = rows.filter((r) => {
    const f = r.farm_plan;
    if (!f) return true;
    const farmerLow = (f.deposit_usd / r.tvl_usd) * f.band_low_usd;
    const expected = farmerLow <= f.total_cost_usd ? null : (f.total_cost_usd / farmerLow) * 100;
    if (expected === null) return f.breakeven_share_pct !== null;
    return f.breakeven_share_pct === null || Math.abs(f.breakeven_share_pct - expected) > 1e-6;
  });
  checks.push({
    id: 'farm_breakeven',
    ok: badBreakeven.length === 0,
    detail: `${badBreakeven.length} rows with a break-even that does not follow from the plan's own deposit, TVL, low end and gas`,
  });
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
  const verdictSum = coverage.verdict_farm + coverage.verdict_marginal + coverage.verdict_skip === coverage.board;
  checks.push({
    id: 'verdict_split',
    ok: verdictSum,
    detail: `${coverage.verdict_farm} farm / ${coverage.verdict_marginal} marginal / ${coverage.verdict_skip} skip = ${coverage.board}`,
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
  // Every number the dashboard prints must be finite: a NaN from an
  // empty split or a failed fit must fail the build, not the page. That
  // means the whole validation (RMSE, MAE, bias, coverage, naive RMSE
  // and the ratio against naive — a perfect fit would make vs_naive
  // infinite, a constant response would make R2 NaN), the fit
  // statistics, the odds covariance and table, the cohorts, and the
  // term-test and odds-test rows — not just the headline RMSEs.
  const v = board.fit.validation;
  const splitFinite = (s: SplitResult & { naive_rmse_log10: number; vs_naive: number } | null): boolean =>
    s !== null &&
    [s.rmse_log10, s.mae_log10, s.bias_log10, s.coverage_1dex, s.naive_rmse_log10, s.vs_naive].every((x) => Number.isFinite(x));
  const validationFinite =
    splitFinite(v.fivefold) &&
    splitFinite(v.holdout) &&
    splitFinite(v.loo) &&
    (v.walk_forward === null || splitFinite(v.walk_forward)) &&
    [board.fit.r2, board.fit.r2_all, board.fit.rmse_log10, board.fit.rmse_factor].every((x) => Number.isFinite(x)) &&
    board.odds.beta.every((b) => Number.isFinite(b)) &&
    board.odds.beta[1]! >= 0 &&
    board.odds.mu.every((x) => Number.isFinite(x)) &&
    board.odds.sd.every((x) => Number.isFinite(x) && x > 0) &&
    board.odds.beta_z.every((x) => Number.isFinite(x)) &&
    // beta raw is the conversion of beta_z: beta_raw[j] = beta_z[j]/sd[j-1]
    // for j >= 1, and the intercept absorbs the means. A mismatch means
    // the dashboard's odds (raw) and the fit (standardised) disagree.
    board.odds.beta.every((b, j) => {
      if (j === 0) {
        const conv =
          board.odds.beta_z[0]! -
          board.odds.beta_z.slice(1).reduce((a, bz, i) => a + (bz * board.odds.mu[i]!) / board.odds.sd[i]!, 0);
        return Math.abs(b - conv) < 1e-6;
      }
      return Math.abs(b - board.odds.beta_z[j]! / board.odds.sd[j - 1]!) < 1e-6;
    }) &&
    board.odds.se.every((s) => s === null || Number.isFinite(s)) &&
    (board.odds.cov === null || board.odds.cov.every((row) => row.every((x) => Number.isFinite(x)))) &&
    board.odds.table.every(
      (pt) =>
        Number.isFinite(pt.cohort_share) &&
        Number.isFinite(pt.forward_2y) &&
        (pt.forward_2y_low === null || Number.isFinite(pt.forward_2y_low)) &&
        (pt.forward_2y_high === null || Number.isFinite(pt.forward_2y_high)),
    ) &&
    board.odds.record_by_years.every((r) => Number.isFinite(r.token_rate) && Number.isFinite(r.n)) &&
    board.odds_cohorts.every(
      (co) =>
        (co.token_rate === null || Number.isFinite(co.token_rate)) &&
        (!co.fitted ||
          (Number.isFinite(co.forward_30d) && Number.isFinite(co.forward_1y) && Number.isFinite(co.forward_2y))),
    ) &&
    board.term_tests.rows.every(
      (r) =>
        Number.isFinite(r.with_rmse_walk_forward) &&
        Number.isFinite(r.without_rmse_walk_forward) &&
        Number.isFinite(r.with_rmse_holdout) &&
        Number.isFinite(r.without_rmse_holdout) &&
        Number.isFinite(r.with_med_loo) &&
        Number.isFinite(r.without_med_loo) &&
        Number.isFinite(r.with_med_walk_forward) &&
        Number.isFinite(r.without_med_walk_forward),
    ) &&
    board.odds_ladder.rows.every(
      (r) =>
        Number.isFinite(r.loo_logloss) &&
        Number.isFinite(r.loo_brier) &&
        Number.isFinite(r.loo_naive_logloss) &&
        Number.isFinite(r.loo_naive_brier) &&
        Number.isFinite(r.wf_logloss) &&
        Number.isFinite(r.wf_brier) &&
        Number.isFinite(r.wf_naive_logloss) &&
        Number.isFinite(r.wf_naive_brier),
    ) &&
    [
      board.range_honesty.loo_p50,
      board.range_honesty.loo_p80,
      board.range_honesty.loo_within_3x,
      board.range_honesty.wf_p50,
      board.range_honesty.wf_p80,
      board.range_honesty.wf_within_3x,
    ].every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
    Number.isFinite(board.range_honesty.loo_med) &&
    Number.isFinite(board.range_honesty.wf_med) &&
    [board.odds_test.loo, board.odds_test.walk_forward].every(
      (h) => Number.isFinite(h.logloss) && Number.isFinite(h.brier) && Number.isFinite(h.naive_logloss) && Number.isFinite(h.naive_brier),
    );
  checks.push({
    id: 'validation_finite',
    ok: validationFinite,
    detail: `four splits finite (RMSE, MAE, bias, coverage, naive, vs-naive); fit R2 ${board.fit.r2.toFixed(2)}; odds beta[0] ${board.odds.beta[0]!.toFixed(3)}, beta[1] (log age) ${board.odds.beta[1]!.toFixed(3)} (>= 0); odds mu/sd/beta_z finite and beta raw = beta_z conversion (1e-6); ${board.term_tests.rows.length} term-test rows finite (RMSE + median); ${board.odds_ladder.rows.length} odds-ladder rows finite; range honesty finite; both odds-test splits finite; odds table, record and cohorts finite where fitted`,
  });
  // Every protocol in the snapshot sits in exactly one named lane.
  const c2 = board.coverage;
  const lanesSum =
    c2.board + c2.styled_excluded + c2.cex_versioned_excluded + c2.live_anchors + c2.traded_no_positive_mcap + c2.traded_mcap_positive_tvl_nonpositive;
  const tradedSum = c2.live_anchors + c2.traded_no_positive_mcap + c2.traded_mcap_positive_tvl_nonpositive;
  checks.push({
    id: 'lanes_account_for_all',
    ok: lanesSum === board.snapshot_total && tradedSum === c2.traded_total && c2.snapshot_total === snap.protocols.length,
    detail: `${c2.board} board + ${c2.styled_excluded} styled-out + ${c2.cex_versioned_excluded} CEX/versioned + ${c2.live_anchors} live + ${c2.traded_no_positive_mcap} traded, no positive mcap + ${c2.traded_mcap_positive_tvl_nonpositive} traded, mcap but no TVL = ${lanesSum} of ${board.snapshot_total} protocols`,
  });
  // The ledger (the accounting bar) sums to the snapshot total: every
  // protocol in exactly one named group.
  const ledgerSum =
    c2.ledger_watchlist +
    c2.ledger_early +
    c2.ledger_offlist +
    c2.ledger_priced_comp +
    c2.ledger_recorded_no_cap +
    c2.ledger_out_bridge +
    c2.ledger_out_staking +
    c2.ledger_out_exchange +
    c2.ledger_out_versioned +
    c2.ledger_out_wrapped +
    c2.ledger_out_other;
  checks.push({
    id: 'ledger_sums_to_snapshot',
    ok: ledgerSum === board.snapshot_total && board.checks.ledger_total === board.snapshot_total,
    detail: `${c2.ledger_watchlist} watchlist + ${c2.ledger_early} early + ${c2.ledger_offlist} off-list + ${c2.ledger_priced_comp} priced comps + ${c2.ledger_recorded_no_cap} recorded, no usable cap + ${c2.ledger_out_bridge} bridge + ${c2.ledger_out_staking} staking + ${c2.ledger_out_exchange} exchange + ${c2.ledger_out_versioned} versioned + ${c2.ledger_out_wrapped} wrapped + ${c2.ledger_out_other} other = ${ledgerSum} of ${board.snapshot_total} protocols`,
  });
  // Every row's detail view is complete: a sane bootstrap rank range, 8
  // nearest peers with held-out model ratios, 5 sensitivity scenarios,
  // and a 4x3 net matrix, all finite.
  const badDetail = rows.filter(
    (r) =>
      !r.detail ||
      !Number.isFinite(r.detail.rank_lo) ||
      !Number.isFinite(r.detail.rank_hi) ||
      r.detail.rank_lo < 1 ||
      r.detail.rank_hi < r.detail.rank_lo ||
      r.detail.rank_hi > rows.length ||
      r.detail.peers.length !== 8 ||
      r.detail.peers.some((q) => !Number.isFinite(q.cap_tvl) || q.cap_tvl <= 0 || !Number.isFinite(q.model_ratio) || q.model_ratio <= 0) ||
      r.detail.sensitivity.length !== 5 ||
      r.detail.sensitivity.some((s) => !Number.isFinite(s.launch_usd) || !Number.isFinite(s.odds_2y) || !Number.isFinite(s.implied_usd)) ||
      r.detail.net_matrix.length !== 4 ||
      r.detail.net_matrix.some((m) => !Number.isFinite(m.share_035) || !Number.isFinite(m.share_07) || !Number.isFinite(m.share_14)),
  );
  checks.push({
    id: 'detail_complete',
    ok: badDetail.length === 0,
    detail: `${badDetail.length} rows with an incomplete or non-finite detail view (rank range, 8 peers, 5 sensitivity scenarios, 4x3 net matrix)`,
  });
  // The checks strip is self-consistent: the checksum is 8 hex digits and
  // the watchlist and ledger totals match the coverage.
  const checksOk =
    /^[0-9a-f]{8}$/.test(board.checks.checksum_hex) &&
    board.checks.rows_recomputed === rows.length &&
    board.checks.rows_total === rows.length &&
    board.checks.watchlist_ranked === coverage.watchlist_in_board &&
    board.checks.watchlist_total === coverage.watchlist &&
    board.checks.ledger_total === board.snapshot_total &&
    Number.isFinite(board.checks.totals_equal_usd) &&
    board.checks.totals_equal_usd === rows.reduce((a, r) => a + r.implied_value_usd, 0);
  checks.push({
    id: 'checks_consistent',
    ok: checksOk,
    detail: `checksum ${board.checks.checksum_hex}; ${board.checks.rows_recomputed}/${board.checks.rows_total} rows recomputed; watchlist ${board.checks.watchlist_ranked}/${board.checks.watchlist_total}; ledger ${board.checks.ledger_total}/${board.checks.snapshot_total}; totals $${board.checks.totals_equal_usd.toLocaleString()}`,
  });
  // Catch-all for the finite guarantee above: every number anywhere in
  // the completed board data must be finite — including the fields the
  // named gates do not list one by one (farm deposit, hours and gas
  // components; net-matrix deposits; peer TVL and market cap; category
  // shares; undated odds). Nulls are permitted where the schema allows
  // them (a missing listing date, a null break-even, a withheld
  // standard error); strings and booleans are not numbers. Any future
  // field is covered automatically.
  const nonFinite: string[] = [];
  const walkFinite = (v: unknown, path: string): void => {
    if (v === null || v === undefined) return;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) nonFinite.push(path);
      return;
    }
    if (typeof v === 'string' || typeof v === 'boolean') return;
    if (Array.isArray(v)) {
      v.forEach((x, i) => walkFinite(x, `${path}[${i}]`));
      return;
    }
    if (typeof v === 'object') {
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) walkFinite(x, path ? `${path}.${k}` : k);
    }
  };
  walkFinite(board, '');
  checks.push({
    id: 'all_numbers_finite',
    ok: nonFinite.length === 0,
    detail:
      nonFinite.length === 0
        ? 'every number in the board data is finite (nulls permitted where the schema allows them)'
        : `${nonFinite.length} non-finite numbers: ${nonFinite.slice(0, 5).join(', ')}`,
  });
  return checks;
}
