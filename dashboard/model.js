// model.js — the ONE copy of the scoring model. main.ts imports it to
// price the board; the page loads it to re-run the same pricing live.
// Plain ESM, no imports/DOM/Node APIs. Money is USD; logs are base 10
// unless the name says ln. The fitting lives in lib/model.ts; this file
// is only the scoring: given a fit, price a protocol.
export const FARM_POOL_SHARE = 0.07;
export const FARM_DEPOSIT_CAP_USD = 10000;
export const FARM_DEPOSIT_CAP_TVL_FRAC = 0.001;
export const FARM_WEEKS = 12;
export const FARM_HOLD_DAYS = 84;
export const FARM_HOURS = 3.5;
export const FARM_HOUR_BAR_USD = 25;
export const FARM_TBILL_RATE = 0.04;

export function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
export const sigmoid = (z) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
export function ageDays(listedAt, asOfMs) {
  if (!listedAt) return null;
  const b = Date.parse(listedAt + 'T00:00:00Z');
  return Number.isFinite(b) ? Math.max(0, Math.floor((asOfMs - b) / 86400000)) : null;
}
const r2 = (n) => Math.round(n * 100) / 100;
const r6 = (n) => Math.round(n * 1e6) / 1e6;

/** Comps-implied value (pre-odds) under a fitted curve. `offset` is the
 * category offset in dex (0 when the offsets term is off for a term
 * test); `noise` is a deterministic ±5% factor, for the noise control
 * only — never in the board. */
export function impliedWith(p, model, asOfMs, c, offset, noise) {
  const age = ageDays(p.listed_at, asOfMs);
  const g = Math.min(c.growth_cap, Math.max(c.growth_floor, p.change_7d ?? 0));
  const growthMult = 1 + (g / 100) * c.growth_weight;
  const a = age ?? 365;
  const matMult =
    c.maturity_floor +
    (Math.min(Math.max(a, 0), c.maturity_days) / c.maturity_days) * c.maturity_range;
  const chainMult = 1 + Math.max(0, Math.min((p.chains?.length ?? 1) - 1, 3)) * c.chain_step;
  const g7 = p.change_7d ?? 0;
  const momMult =
    g7 > 20 ? c.momentum_strong : g7 > 0 ? c.momentum_up : g7 < -20 ? c.momentum_sharp : g7 < 0 ? c.momentum_down : 1;
  // Math.pow (not **) so the browser recompute lands on the same double.
  const base = Math.max(1, Math.pow(10, model.intercept + model.slope * Math.log10(p.tvl_usd) + offset));
  let implied = Math.max(1, Math.round(base * growthMult * matMult * chainMult * momMult));
  if (noise) implied = Math.max(1, Math.round(implied * (1 + 0.05 * ((fnv1a(p.slug) % 200 - 100) / 100))));
  return {
    comps_base_usd: Math.max(1, Math.round(base)),
    implied_usd: implied,
    growth_multiplier: r2(growthMult),
    maturity_multiplier: r2(matMult),
    chain_multiplier: r2(chainMult),
    momentum_multiplier: momMult,
    category_offset_dex: r2(offset),
  };
}

/** Comps-implied value under a fitted model, with its own category
 * offset. The board passes the effective constants; a dropped term's
 * multiplier is 1.0. */
export function impliedOf(p, model, asOfMs, constants) {
  return impliedWith(p, model, asOfMs, constants, model.offsets[p.category ?? '(null)'] ?? 0, false);
}

/** Odds features, in the order of the fit's beta[1..]: ln(1+years),
 * ln(TVL/$100M), 7-day growth (fraction, clamped -60%…+120%), category
 * token share (shrunk toward the base rate). Undated protocols take the
 * median listed age of the pre-token board. */
export function oddsFeatures(p, odds, asOfMs) {
  const age = ageDays(p.listed_at, asOfMs) ?? odds.undated_age_days;
  return [
    Math.log(1 + age / 365.25),
    Math.log(p.tvl_usd / 1e8),
    Math.min(1.2, Math.max(-0.6, (p.change_7d ?? 0) / 100)),
    odds.cat_share[p.category ?? '(null)'] ?? odds.cat_share_base,
  ];
}

/** P(has a token by age `a`), TVL, growth and category held fixed at
 * the protocol's own features — only the age moves. */
export function oddsEver(beta, feat, a) {
  return sigmoid(
    beta[0] + beta[1] * Math.log(1 + a / 365.25) + beta[2] * feat[1] + beta[3] * feat[2] + beta[4] * feat[3],
  );
}

/** Forward-2y token odds: the chance a token arrives in the next two
 * years, given it has not arrived by age `a`. */
export function oddsForward2y(beta, feat, a) {
  const fa = oddsEver(beta, feat, a);
  return (oddsEver(beta, feat, a + 730) - fa) / (1 - fa);
}

/** 90% band of the forward-2y odds, by the delta method (the forward
 * odds' gradient over beta, times the fit's covariance). Null when the
 * fit has no usable covariance. */
export function oddsForward2yBand(beta, cov, feat, a) {
  if (!cov) return null;
  const f0 = oddsForward2y(beta, feat, a);
  const h = 1e-5;
  const g = [];
  for (let i = 0; i < beta.length; i++) {
    const bp = beta.slice();
    bp[i] += h;
    const bm = beta.slice();
    bm[i] -= h;
    g.push((oddsForward2y(bp, feat, a) - oddsForward2y(bm, feat, a)) / (2 * h));
  }
  let v = 0;
  for (let i = 0; i < beta.length; i++) for (let j = 0; j < beta.length; j++) v += g[i] * g[j] * cov[i][j];
  if (!Number.isFinite(v) || v < 0) return null;
  const se = Math.sqrt(v);
  return { low: Math.max(0, f0 - 1.645 * se), high: Math.min(1, f0 + 1.645 * se) };
}

/** Lower 90% bound of the forward-2y odds. Null covariance → 0: a low
 * end that cannot be bounded is $0, not the point odds. */
export function oddsForward2yLow(beta, cov, feat, a) {
  const band = oddsForward2yBand(beta, cov, feat, a);
  return band === null ? 0 : band.low;
}

/** On-chain gas in USD per interaction, by the protocol's first chain. */
export function gasFor(chain) {
  const c = (chain ?? '').toLowerCase();
  if (c.includes('ethereum')) return { setup: 8, weekly: 4 };
  if (c.includes('bitcoin')) return { setup: 2, weekly: 1 };
  if (
    ['arbitrum', 'optimism', 'base', 'polygon', 'zksync', 'linea', 'scroll', 'blast', 'mantle', 'mode', 'ink', 'unichain', 'soneium', 'world chain', 'starknet', 'opbnb', 'plasma', 'monad', 'tempo'].some(
      (k) => c.includes(k),
    )
  )
    return { setup: 0.3, weekly: 0.15 };
  if (
    ['binance', 'avalanche', 'fantom', 'celo', 'xdai', 'gnosis', 'cronos', 'kava', 'moonbeam', 'moonriver', 'harmony', 'metis', 'sonic', 'berachain', 'hyperliquid'].some(
      (k) => c.includes(k),
    )
  )
    return { setup: 0.5, weekly: 0.25 };
  if (['solana', 'sui', 'aptos', 'near', 'tron', 'ton', 'injective', 'sei'].some((k) => c.includes(k)))
    return { setup: 0.25, weekly: 0.1 };
  return { setup: 1, weekly: 0.5 };
}

/** The farm plan, pro-rata: the farmer's share of the pool is their
 * share of the TVL. Deposit = min($10,000, 0.1% of TVL); pool = 7% of
 * the launch value; modelled drop = odds x (deposit/TVL) x 7% x value;
 * the sunk cost is gas only — the deposit comes back on withdraw. FARM
 * iff net beats a 4% T-bill AND pays ≥ $25/h; MARGINAL iff net > 0;
 * SKIP otherwise. Cap and pool share are parameters so the page can
 * re-price at another ticket or drop share; the defaults are the
 * reference plan. The 11 steps are generated in lib/model.ts from the
 * same numbers (repriceSteps below re-prices their deposit). */
export function farmPlan(p, valueIfLaunches, odds2y, oddsLow, cvRmse, depositCapUsd = FARM_DEPOSIT_CAP_USD, poolShare = FARM_POOL_SHARE) {
  const deposit = Math.round(Math.min(depositCapUsd, FARM_DEPOSIT_CAP_TVL_FRAC * p.tvl_usd));
  const gas = gasFor(p.chains[0]);
  const totalGas = r2(gas.setup + gas.weekly * FARM_WEEKS);
  const claimGas = r2(2 * gas.weekly);
  const revokeGas = r2(gas.weekly);
  const totalCost = r2(totalGas + claimGas + revokeGas);
  // Low end: the comps-implied value at one residual sigma (divided by
  // 10^5-fold-RMSE), times the lower 90% bound of the token odds. It
  // counts curve error AND odds uncertainty, not the curve alone.
  const bandLow = Math.round((valueIfLaunches / Math.pow(10, cvRmse)) * oddsLow);
  // Break-even drop share (low end): the pool share at which the
  // farmer's low-end payout exactly covers the gas. The payout is the
  // farmer's TVL share times the pool share times the low-end value —
  // omitting the TVL share understates it by TVL/deposit (five orders of
  // magnitude on a large protocol). Null when even a 100% pool share
  // would not cover the gas at the low end (which includes bandLow 0).
  const farmerLowAtFullPool = (deposit / p.tvl_usd) * bandLow;
  const breakeven = farmerLowAtFullPool <= totalCost ? null : r6((totalCost / farmerLowAtFullPool) * 100);
  const dropCond = Math.round((deposit / p.tvl_usd) * poolShare * valueIfLaunches);
  const dropModelled = Math.round(dropCond * odds2y);
  const tbill = Math.round((deposit * FARM_TBILL_RATE * FARM_HOLD_DAYS) / 365);
  const net = r2(dropModelled - totalCost);
  const netPerHour = r2(net / FARM_HOURS);
  const ev = Math.max(1, Math.round(valueIfLaunches * odds2y));
  const verdict = net > tbill && netPerHour >= FARM_HOUR_BAR_USD ? 'farm' : net > 0 ? 'marginal' : 'skip';
  const chain = p.chains[0] ?? 'an unnamed chain';
  return {
    deposit_usd: deposit,
    chain,
    setup_gas_usd: gas.setup,
    weekly_gas_usd: gas.weekly,
    weeks: FARM_WEEKS,
    hold_days: FARM_HOLD_DAYS,
    active_hours: FARM_HOURS,
    total_gas_usd: totalGas,
    claim_gas_usd: claimGas,
    revoke_gas_usd: revokeGas,
    total_cost_usd: totalCost,
    cost_ratio_pct: r2((totalCost / ev) * 100),
    band_low_usd: bandLow,
    breakeven_share_pct: breakeven,
    drop_cond_usd: dropCond,
    drop_modelled_usd: dropModelled,
    tbill_usd: tbill,
    net_usd: net,
    net_per_hour_usd: netPerHour,
    verdict,
  };
}

/** A whole-dollar amount with commas, locale-independent. */
export function fmtUsd(n) {
  return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Re-price the stored farm steps for a new deposit. The deposit is the
 * only ticket-dependent figure in the steps — gas, weeks and hold do not
 * move with the ticket — so substituting the current deposit for the
 * reference one gives the current plan's steps. */
export function repriceSteps(storedSteps, refDeposit, curDeposit) {
  if (curDeposit === refDeposit) return storedSteps;
  const ref = fmtUsd(refDeposit);
  const cur = fmtUsd(curDeposit);
  return storedSteps.map((s) => s.split(ref).join(cur));
}

/** Refit the value curve (two-pass OLS, trim 1.5 dex) from the live
 * rows, for the browser's integrity check. Same trim, same naive ratio
 * (upper-middle mcap/TVL). */
export function refitCurve(live) {
  const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  const rows = live.filter(
    (p) => p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX' && !VERSIONED.test(p.name),
  );
  const xs = rows.map((p) => Math.log10(p.tvl_usd));
  const ys = rows.map((p) => Math.log10(p.mcap_usd));
  const ols = (a, b) => {
    const n = a.length;
    const mx = a.reduce((s, v) => s + v, 0) / n;
    const my = b.reduce((s, v) => s + v, 0) / n;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < n; i++) {
      sxx += (a[i] - mx) ** 2;
      sxy += (a[i] - mx) * (b[i] - my);
    }
    const slope = sxx === 0 ? 0 : sxy / sxx;
    return { intercept: my - slope * mx, slope };
  };
  const first = ols(xs, ys);
  const kept = rows
    .map((_, i) => i)
    .filter((i) => Math.abs(ys[i] - (first.intercept + first.slope * xs[i])) <= 1.5);
  const fit = ols(
    kept.map((i) => xs[i]),
    kept.map((i) => ys[i]),
  );
  const ratios = rows.map((p) => p.mcap_usd / p.tvl_usd).sort((a, b) => a - b);
  return {
    intercept: fit.intercept,
    slope: fit.slope,
    n_fit: kept.length,
    n_clean: rows.length,
    naive_ratio: ratios[Math.floor(ratios.length / 2)],
  };
}
