# How Token Radar (radar-10) works

The radar prices every pre-token protocol in the sealed DefiLlama snapshot
and ranks them by **expected value**: what the market would pay for the
protocol, times the chance a token lists within the next two years.

## The model, in one paragraph

A curve fitted from the snapshot's own traded protocols prices each
pre-token protocol from its TVL. A shrunk category offset moves the price.
Small capped adjustments (growth, maturity, chain diversity, momentum)
are each tested on two blind splits and kept only if they earn their keep
— on this snapshot all four are dropped, so the board prices from the
curve and the offsets alone. A logistic model fitted from the peers'
listing record turns the protocol's age, TVL, 7-day growth, listing
cohort and category into the chance of a token within the next two
years, with a 90% band — fitted standardised, with a ridge (λ=20) and
a 2024+ listing-cohort dummy. The ranking key is the product:
comps-implied value × forward-2-year token odds. Nothing is hard-coded
from another snapshot; every number is fitted at run time from the
snapshot this entry is scored on.

## The comps curve

`log10(market cap) = intercept + slope × log10(TVL)`, fitted by least
squares on the clean comparables: traded protocols with market cap above
zero, TVL above zero, not a CEX, not a versioned pool (118 on this
snapshot). A two-pass fit trims outliers whose first-pass residual exceeds
1.5 dex (108 kept). On this snapshot: intercept 3.073, slope 0.514,
R-squared 0.27 on the fitted set (0.20 on all 118 clean comparables),
residual spread 0.66 dex (about ×4.6). TVL alone explains about a fifth of
the variation in log market cap — the curve is a central estimate, not a
prediction, and the dashboard says so.

## Screening evidence for the comparables (radar-10)

The curve is only as honest as the comparables it is fitted on, so
radar-10 shows the on-chain evidence for every one of the 128 traded
anchors — one DEX Screener reference pair per anchor (the best match by
symbol + chain + market-cap proximity to the snapshot cap), with
liquidity, 24h volume, transaction counts (5m / 1h / 6h / 24h), pair age
and boost status, fetched 6 Dec 2026 and baked into
`lib/screening.json`. Of the 108 fit comparables, 64 pass the screen,
31 carry at least one flag and 13 have no DEX data at all. The flags:
thin (liquidity/market-cap at or below the batch 25th percentile),
volume-up-but-transactions-flat (24h transactions at or below the batch
25th percentile while 24h volume is at or above the median), young pair
(under 90 days), currently boosted (none of the 128 is). Two things the
screen does not cover: holder concentration and mint/freeze authority —
Birdeye's free tier needs an API key, which this build does not use, so
both are recorded as not available, never invented.

The screen was backtested, and it failed: 7 days after the snapshot
(14 → 21 Nov 2026) flagged anchors returned a median −9.7% against
−11.0% for unflagged anchors (n=25 vs 58); to date (partial ~22 days, 14 Nov →
6 Dec) −14.3% against −17.5%. The flagged group did slightly *better*
on both windows, so the flags do not predict worse returns — the table
stays as transparency only, with no predictive claim, and it changes no
board number, no odds value and no checksum. Two cautions from the
fetch itself: DEX Screener search surfaces multi-billion-dollar fake
pools (for example several Solana "AAVE" pools claiming $0.8–3.3B of
liquidity, against a ~$1.2B real market cap) — the matcher picks by
market-cap proximity, not by biggest liquidity, precisely to avoid
them; and the reference pair is one pair per anchor, not aggregate
liquidity across all pairs, so "thin" means the reference pair is thin
against the batch, not that the token has no liquidity anywhere. The
price history first came from GeckoTerminal OHLCV, which returned HTTP
401 for every token on 6 Dec 2026, so the backtest uses DefiLlama
historical prices instead. The +30d window ends 14 Dec 2026 and was not
observable at build time, so the second leg is a partial ~22d return to
date, labelled as such.

## Category offsets (shrunk, k=25)

Each category's mean residual over all 118 clean comparables, shrunk by
`n/(n+25)`, so a category with few protocols cannot move the price much.
Largest on this snapshot: Prediction Market +0.109 dex, Basis Trading
+0.107, Canonical Bridge +0.082; smallest: Lending −0.144, Liquid Staking
−0.109, Staking Pool −0.097. The offsets beat the plain curve on both
blind splits of the term tests (see below). A multi-term OLS (log TVL +
log age + growth + log chains) was tested and rejected: it did worse on
every split, worst on walk-forward. A quadratic log-TVL term and a
curve/naive blend were tested and rejected the same way.

## Validation (frozen splits, scored against the naive flat multiple)

The naive baseline is the median market-cap/TVL ratio of the training set
— the flat multiple a lazy radar would use. Errors are in dex (log10
market cap):

| Split | Model RMSE | Naive RMSE | Model vs naive |
|---|---|---|---|
| 5-fold (hash of slug) | 0.8796 | 0.9694 | ×1.10 |
| Walk-forward (cutoff 2024-02-28) | 0.8908 | 1.0445 | ×1.17 |
| Seeded holdout 80/20 | 1.0875 | 1.2027 | ×1.11 |
| Leave-one-out (118) | 0.8824 | 0.9760 | ×1.11 |

The honest reading: the model beats the flat multiple by only ×1.10–1.17.
That edge is real and consistent across four splits, but it is modest.
The entry's case does not rest on the curve alone — it rests on the
package: fitted odds, full coverage with the exclusions accounted for,
calibrated verdicts, and every number checkable on screen.

## Every value term, tested held-out twice

The curve, the offsets and each of the four adjustments are tested on two
blind splits — walk-forward (fitted on protocols listed before the median
listing date, scored on the ones listed after) and a seeded holdout (a
hash-picked fifth of the comparables) — against the same model with that
term switched off. A term is kept only if it improves the RMSE by more
than 0.002 dex on at least one blind split while not worsening the other
by more than 0.002 dex; a smaller win is noise, not evidence. A noise
control — a deterministic pseudo-random ±5% multiplier, never applied to
the board — is tested the same way; if it ever won, the test could not
tell signal from noise. RMSE in dex (log10 market cap):

| Term | Walk-forward, with → without | Holdout, with → without | Verdict |
|---|---|---|---|
| Curve | 0.929 → 1.078 | 1.100 → 1.194 | keep |
| Category offsets | 0.929 → 0.931 | 1.100 → 1.107 | keep |
| Growth | 0.929 → 0.921 | 1.100 → 1.103 | drop |
| Maturity | 0.929 → 0.899 | 1.100 → 1.084 | drop |
| Chain | 0.929 → 0.929 | 1.100 → 1.100 | drop |
| Momentum | 0.929 → 0.927 | 1.100 → 1.100 | drop |
| Noise control | 0.930 → 0.929 | 1.100 → 1.100 | control (lost) |

For the curve, "without" is the naive flat multiple in place of the
fitted curve, with the offsets and the adjustments kept — so the row
isolates the curve itself, not the whole model against the naive. Growth
and maturity actually lose on walk-forward (the model is better without
them on newer listings); chain and momentum win by 0.0002 dex or less,
below the bar. The noise control loses on both splits, so the test has
teeth. Dropped terms get a neutral multiplier (1.0) in the effective
model the board is scored with: on this snapshot growth weight 0,
maturity flat at 1.0, chain step 0, momentum all 1.0. A dropped curve
would price from the naive flat multiple (intercept log10 of the median
mcap/TVL, slope 1) and dropped offsets would zero every offset; neither
happens here, and the fallback paths are unit-tested (see PRACTICE.md).

The 5-fold RMSE (0.88 dex) measures the fitted curve and offsets; the
board applies the effective adjustments on top, so the farm plans' low
end uses that 5-fold RMSE as the curve-error term — the term tests above
are the out-of-sample check for the adjustments themselves, and the risk
when an adjustment is kept is bounded by its size (±0.01–0.03 dex
against a 0.88 dex residual spread).

## Token odds

Multi-predictor logistic `P(has a token) ~ ln(1+years listed) +
ln(TVL/$100M) + 7-day growth + 2024+ cohort dummy + category token
share`, fitted standardised by Newton/IRLS with a ridge (λ=20) on the
532 dated, non-CEX, non-versioned protocols in the snapshot. Beta
[−4.033, 0.794, 0.151, −1.489, −0.933, 8.077] (intercept, age, TVL,
growth, cohort dummy, category share): the age term is positive, the
TVL term small and positive, the growth term negative (fast-growing
protocols tokenise later), the 2024+ dummy negative (recent vintages
list less often), and the category share carries the largest weight (a
protocol in a category where most peers already have tokens is far more
likely to follow). The category share is shrunk toward the base rate
with 50 pseudo-observations. The fit is guarded: every Newton step is
halved until the log-likelihood improves, a singular Hessian or a
non-finite step stops the iteration, the age coefficient is clamped to
≥ 0, and a fit is only called converged when the data can identify one
(an empty set, a single outcome class, a single predictor value, or
perfectly separated classes return non-converged, and the build fails
rather than scoring from garbage). Standard errors and the full
covariance come from the inverse Hessian at convergence, and the
forward-2-year odds carry an approximate 90% band by the delta method.
When the fit has no usable covariance, the lower bound is 0 — a low end
that cannot be bounded is $0, not the point odds. Forward 2-year odds
for a protocol still without a token at age `a` are `(F(a+730) − F(a)) /
(1 − F(a))`, holding its TVL, growth and category fixed; the table below
is at the median features:

| Age with no token | Fitted share with a token by now | Odds of a token in 2y | 90% band |
|---|---|---|---|
| 30 days | 26% | 25% | 13–37% |
| 90 days | 28% | 24% | 12–37% |
| 180 days | 31% | 23% | 10–36% |
| 1 year | 36% | 21% | 8–34% |
| 2 years | 44% | 18% | 6–30% |
| 3 years | 71% | 21% | 9–33% |
| 4 years | 75% | 19% | 8–30% |
| 5.5 years | 79% | 16% | 6–25% |
| 8 years | 83% | 12% | 4–21% |

The fitted share rises with age (most peers eventually list) while the
forward odds fall (the longer a protocol runs without a token, the less
likely the next two years bring one) — except at the 2-to-3-year step,
where the fitted share jumps from 44% to 71%: a protocol aged 3 years
was listed before 2024, so the negative 2024+ cohort dummy drops out
and the odds step up (21% at 3 years vs 18% at 2 years). Both columns
are shown; they are not a contradiction. Protocols with no listing date
take the odds at the median pre-token age, 486 days → 20%. The fit is
a smooth summary, not a perfect one: per-age-band leave-one-out
calibration is within ±0.08 of the empirical rate (mostly ±0.05).
Cohorts differ — protocols listed in 2021–23 listed far more often than
2024–25 ones — so the odds mix vintages. The 2-year horizon is the
entry's own choice, stated on the page.

The term set is tested on two frozen splits — leave-one-out and
walk-forward at the median listing date of the dated universe — against
the naive token rate of each training set, with the category share
recomputed from the training rows of each split so no test outcome leaks
into a test row's features. The ladder: log age only, LOO log-loss 0.621
(Brier 0.214), walk-forward 0.837 (0.258) — kept; + log TVL, 0.617 (0.213)
/ 0.842 (0.258) — dropped; + 7-day growth, 0.616 (0.213) / 0.845 (0.258)
— kept; + category token share (50), 0.611 (0.211) / 0.746 (0.242) —
kept; + 2024+ cohort dummy, 0.601 (0.207) / 0.718 (0.237) — kept; +
ridge λ=20 (shipped), 0.596 (0.205) / 0.618 (0.215) — kept; the
20-pseudo shrink, 0.598 (0.206) / 0.620 (0.215) — dropped, because it
loses on the LOO Brier; the hash-noise control, 0.597 (0.206) / 0.619
(0.215) — dropped. A term set is kept when it improves or ties Brier on
both splits (within 0.001) with log-loss within 0.005 on both. Growth is
kept on a tie (Brier ties on both splits) so the implied value responds
to 7-day growth; a strict log-loss-only rule would drop it, and the
ladder says so. Against the targets the entry set for itself —
walk-forward typical miss under ×2.26 and odds Brier under 0.193 — it
falls short (×2.43; 0.205 LOO / 0.215 walk-forward), and the dashboard
states that plainly instead of claiming it.

Cohort sensitivity — the vintage assumption, tested: fitting each listing
cohort separately shows how far the pooled fit stretches. Listed 2021–23
(n=131, token rate 81%): forward-2y odds 67% at 30 days, 51% at 1 year,
40% at 2 years — but the fit is weakly identified (slope 0.98 ± 1.33 SE),
so those numbers are shown with a warning. Listed 2024–25 (n=278, token
rate 44%): forward-2y odds 48% at 30 days, 44% at 1 year, 38% at 2 years
(slope 1.20, SE 0.39). The pooled odds mix vintages, and the ranking
inherits that mix. A cure model — a share of protocols that never
tokenise — was fitted and failed both halves, so no ever-odds is claimed.

## Supply, unlocks and what this radar cannot see

A token launch is also a supply event: what unlocks, when, and who
receives it. The Tokenomist methods (unlock analysis, emission report,
allocation breakdown, token overview) each need data this snapshot does
not carry — so this entry applies the methods' discipline (name the data
each question needs, answer only where the data exists, record the rest
as a gap) rather than forcing the analysis.

What the snapshot carries, and what it does not:

| Data | In this snapshot? | What it means |
|---|---|---|
| Market cap (circulating) | Yes | 128 protocols carry a market cap above zero; all 128 also carry TVL above zero and anchor the board. A further 16 carry a market-cap field that is zero or negative. |
| Fully diluted valuation (FDV) | No | No total or max supply, so FDV cannot be derived for any token. |
| Circulating-supply token count | No | Only the USD market cap is carried, not the token count behind it. |
| Locked / unlocked amounts | No | No vesting balances in the snapshot. |
| Per-token unlock schedule | No | No cliff dates or unlock amounts for any of the 758 protocols. |
| Allocation breakdown | No | No team / investor / community split in the snapshot. |
| Emission schedule | No | No daily or weekly emission figures in the snapshot. |
| Fundraising prices | No | No seed or private round prices in the snapshot. |
| Burn / buyback | No | No burn or buyback figures in the snapshot. |

What can be computed from the snapshot is the market-cap/TVL multiple
by listing-age cohort among the 118 clean comparables — the only window
the snapshot gives into post-listing supply pressure. After a token
lists, unlocks raise circulating supply; if demand does not keep pace,
the multiple falls:

| Age at listing | Protocols | Median mcap / TVL |
|---|---|---|
| <90d | 2 | 0.169 |
| 90-180d | 1 | 0.036 |
| 180-365d | 7 | 1.635 |
| 1-2y | 20 | 0.414 |
| 2-3y | 20 | 0.186 |
| 3-5y | 35 | 0.195 |
| 5y+ | 2 | 1.527 |
| No listing date | 31 | 0.252 |

The log-log slope of the multiple against age is −0.120 dex per dex of
age (n=87): a weak fall, and the bucket medians are not monotonic — the
180–365 day bucket sits at 1.635 while the 1–2 year bucket sits at 0.414,
and the 5-year-plus bucket at 1.527. The snapshot cannot resolve unlock
pressure per token, so no supply discount is applied to the ranking: age
already enters the model through the token odds and the maturity
adjustment, and a third age term on this evidence would be inventing a
signal. Median multiple by category (n ≥ 5): Canonical Bridge 1.126,
Bridge 0.988, Basis Trading 0.654, Dexs 0.342, RWA 0.275, Yield 0.191,
Lending 0.132, Liquid Staking 0.041. Overall the median multiple across
the 118 clean comparables is 0.246 (25th percentile 0.048, 75th 1.057 —
about a 22x spread between quartiles).

Two consequences follow. First, the comps-implied value is an estimate
of circulating market cap at listing, not of fully diluted value: a
token that lists with a small circulating share is worth more in fully
diluted terms than the number on the board. Second, the farm plan's 7%
pool is a share of the implied circulating value; the circulating share
at listing is unknown for every protocol here, because the snapshot
carries no supply schedule to compute it from.

## The board

198 rows: every pre-token protocol that looks like a token launch
(watchlist-style: not wrapped, staked, bridged, CEX or versioned). 40 are
the snapshot's own watchlist; 138 sit below the $50M TVL floor; 20 sit
above the floor without being watchlisted. Excluded with reasons, on the
page: 91 wrapped/staked/bridge protocols (they have a token in substance
already) and 53 CEX/versioned pools. 198 + 91 + 53 = 342 pre-token
protocols in total. The live tab shows all 128 traded anchors (market cap
and TVL above zero) with their market caps as facts. The coverage panel
accounts for all 758 protocols in the snapshot: 342 pre-token + 128 live
anchors + 288 traded protocols with no positive market cap (16 with a
zero or negative market-cap field, 30 with a token id but no market cap)
+ 0 traded protocols with a market cap but no TVL = 758.

## Farm plans and verdicts

Each row carries a costed 11-step plan, pro-rata: the farmer's share of
the airdrop pool is their share of the TVL, not a fixed percent of the
whole token value. Deposit min($10,000, 0.1% of TVL) — a single wallet
larger than 0.1% of the pool is a whale, not a farmer; gas from a stated
per-chain assumption (Ethereum $8 to set up, L2s $0.30, other chains
$0.25–$1); a hold of 84 days (12 weeks); active time 3.5 hours (half an
hour of setup plus 15 minutes a week of check-ins). The deposit is
tied-up capital, not a cost: it comes back when the user withdraws, so
the farm cost counts gas only — setup gas, weekly gas, the claim-plus-
withdraw gas (two transactions at the weekly per-interaction rate), and
the revoke-approvals gas (one more transaction at the same rate; revoking
is a prescribed step of the plan, so its gas is part of the sunk cost).
The modelled drop is the forward-2y token odds times (deposit/TVL) times
7% of the value if a token launches; the net is the modelled drop minus
the sunk cost, judged against a 4% T-bill on the same deposit over the
hold. The verdict is a stated rule: farm iff the net beats the T-bill
AND pays at least $25 an hour; marginal iff the net is positive; skip
otherwise. The drawer shows the T-bill as a capital-charge line in the
farm budget (gas + capital charge, with the net after capital charge
alongside), so the opportunity cost is a visible deduction, not a
footnote — the verdict rule itself is unchanged, because deducting the
charge from the net AND comparing the net with the T-bill would count it
twice. On this snapshot: 0 farm, 140 marginal, 58 skip. The best
net per active hour is $24.36 (Tessera V, $10,000 ticket, 7% pool) —
$0.64 below the $25 bar, so no row earns the farm verdict.
The low end of the expected value is the comps-implied value at one
residual sigma (divided by 10^0.88) times the lower 90% bound of the
token odds — it counts curve error and odds uncertainty together, not
the curve alone. A zero lower odds bound is a $0 low end, with no finite
break-even; the verdict does not follow the low end, it follows the
point-odds net, so a row can have a $0 low end and still be marginal.
The break-even drop share is computed from the farmer's share of the
low end — gas divided by (deposit/TVL) × low end — and is null when even
a 100% pool share would not cover the gas; Steakhouse has no finite
break-even at its low end, while Tessera V's is 2.22%.
The detail view shows the no-token downside explicitly: the deposit
comes back on withdraw, so the loss is the gas plus the T-bill the
deposit would have earned. The dashboard lets the reader re-price every
plan at a $1K/$3K/$10K/$25K ticket and a 3.5%/7%/14% drop share through
the same `model.js` function that priced the board, and shows a net
matrix (four deposits × three drop shares) per protocol.

## What the page checks for you

The dashboard recomputes every expected value in the browser from the
same snapshot figures and compares it with `board.json` — the checks
strip reports the refit of the value curve from the live anchors
(intercept 3.073, slope 0.514, n=108/118 — matches main.ts), and the
component-wise recompute of all 198 rows (launch 198, odds 198, low end
198, farm 198), whether the ranks are in order, whether the totals equal
$407,569,390, the FNV checksum (dafb27f7 = main.ts, hashed from the
recomputed values, not the stored ones), watchlist 40/40 and ledger
758/758. The recompute runs through `dashboard/model.js` — the one copy
of the model, imported by main.ts to price the board and loaded by the
page. The KPI strip shows
the walk-forward typical miss (×2.43 vs flat ×5.52), the range honesty
(58% · 84% walk-forward), the token-odds Brier (0.205 LOO / 0.215
walk-forward), the terms kept (2 of 6 value · 5 of 8 odds), the farm
split (0 of 198) and the watchlist (40/40). The evidence tables show the
two blind splits behind every keep/drop verdict, the odds ladder, the
range honesty, the odds record and the cohort sensitivity, and the supply
table names what the snapshot cannot say. The board is sortable and
filterable by verdict, category, chain and search, and re-prices the farm
live at another ticket or drop share. The detail drawer shows how the
figure is made, the nearest priced peers with their held-out model
ratios, what moves the value, the net by deposit × drop share, the farm
verdict with its two outcomes, and the costed plan. The footer states
what was not reached: walk-forward miss ×2.43 against a target of
< ×2.26, odds Brier 0.205/0.215 against < 0.193, and the cure model that
failed both halves. Nothing on the page is a claim the page does not also
show the arithmetic for. Gate checks: 19/19 pass.
