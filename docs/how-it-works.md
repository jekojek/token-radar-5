# How Token Radar (radar-6) works

The radar prices every pre-token protocol in the sealed DefiLlama snapshot
and ranks them by **expected value**: what the market would pay for the
protocol, times the chance a token ever lists.

## The model, in one paragraph

A curve fitted from the snapshot's own traded protocols prices each
pre-token protocol from its TVL. A shrunk category offset moves the price.
Small capped adjustments (growth, maturity, chain diversity, momentum)
are each tested on two blind splits and kept only if they earn their keep
— on this snapshot all four are dropped, so the board prices from the
curve and the offsets alone. A logistic model fitted from the peers'
listing record turns the protocol's age into the chance of a token within
the next two years, with a 90% band. The ranking key is the product:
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

Logistic `P(has a token) ~ log(age in days)`, fitted by Newton/IRLS on the
532 dated, non-CEX, non-versioned protocols in the snapshot. Intercept
−4.3538, slope on log age 0.6892. The fit is guarded: every Newton step is
halved until the log-likelihood improves, a singular Hessian or a
non-finite step stops the iteration, a negative slope is clamped to 0, and
a fit is only called converged when the data can identify one (an empty
set, a single outcome class, a single predictor value, or perfectly
separated classes return non-converged, and the build fails rather than
scoring from garbage). Standard errors and the intercept–slope covariance
come from the inverse Hessian at convergence, and the forward-2-year odds
carry an approximate 90% band by the delta method. When the fit has no
usable covariance, the lower bound is 0 — a low end that cannot be
bounded is $0, not the point odds. Forward 2-year odds for a protocol
still without a token at age `a` are `(F(a+730) − F(a)) / (1 − F(a))`:

| Age with no token | Peers with a token by now | Odds of a token in 2y | 90% band |
|---|---|---|---|
| 30 days | 12% | 49% | 44–55% |
| 90 days | 22% | 44% | 38–51% |
| 180 days | 32% | 39% | 32–46% |
| 1 year | 43% | 33% | 25–40% |
| 2 years | 55% | 25% | 19–32% |
| 3 years | 62% | 21% | 15–26% |
| 4 years | 66% | 18% | 13–23% |
| 5.5 years | 71% | 14% | 10–19% |
| 8 years | 76% | 11% | 8–15% |

The cohort share rises with age (most peers eventually list) while the
forward odds fall (the longer a protocol runs without a token, the less
likely the next two years bring one). Both are shown; they are not a
contradiction. Protocols with no listing date take the odds at the median
pre-token age, 486 days → 30%. The fit is a smooth summary, not a perfect
one: it underestimates the 0–90 day bucket (29% of peers have a token, the
curve says 15%) and overestimates the 1–2 year band (36% vs 50%).
Cohorts differ — protocols listed in 2021–23 listed far more often than
2024–25 ones — so the odds mix vintages. The 2-year horizon is the
entry's own choice, stated on the page.

Held out on two halves (split by a hash of the slug, the logistic fitted
on one half and scored on the other, against the naive token rate of the
training half), the odds beat the naive rate on both halves, modestly:
half A (n_train 254, n_test 278) log-loss 0.679 vs 0.696, Brier 0.232 vs
0.251; half B (n_train 278, n_test 254) log-loss 0.632 vs 0.695, Brier
0.219 vs 0.251. The age signal is real but weak, and the page says so.

Cohort sensitivity — the vintage assumption, tested: fitting each listing
cohort separately shows how far the pooled fit stretches. Listed 2021–23
(n=131, token rate 81%): forward-2y odds 67% at 30 days, 51% at 1 year,
40% at 2 years — but the fit is weakly identified (slope 0.98 ± 1.33 SE),
so those numbers are shown with a warning. Listed 2024–25 (n=278, token
rate 44%): forward-2y odds 48% at 30 days, 44% at 1 year, 38% at 2 years
(slope 1.20, SE 0.39). The pooled odds mix vintages, and the ranking
inherits that mix.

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
diluted terms than the number on the board. Second, the farm plan's 1%
and 5% scenarios are shares of the implied circulating value; the
circulating share at listing is unknown for every protocol here, because
the snapshot carries no supply schedule to compute it from.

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

Each row carries a costed 11-step plan: a deposit from its TVL tier ($50 /
$100 / $150 / $250), gas from a stated per-chain assumption (Ethereum $8
to set up, L2s $0.30, other chains $0.25–$1), a hold of 30–60 days, and
active time of 2 hours of setup plus 1 hour a week of check-ins. The
deposit is tied-up capital, not a cost: it comes back when the user
withdraws, so the farm cost counts gas only — setup gas, weekly gas, the
claim-plus-withdraw gas (two transactions at the weekly
per-interaction rate), and the revoke-approvals gas (one more transaction
at the same rate; revoking is a prescribed step of the plan, so its gas
is part of the sunk cost). The low end of the expected value is the
comps-implied value at one residual sigma (divided by 10^0.88) times the
lower 90% bound of the token odds — it counts curve error and odds
uncertainty together, not the curve alone. A zero lower odds bound is a
$0 low end, with no finite break-even and a skip verdict. The verdict is
a stated rule on the break-even share — farm cost / low end: under
0.025% farm, 0.025–0.04% thin, over 0.04% skip. On this snapshot: 183
farm, 15 thin, 0 skip. All rows stay net-positive at a 1% airdrop share
on the low end (the smallest low-end net on the board is $600); the
verdict ranks the margin, it does not mean a skip row loses money. The
best net per active hour at 1% is $4,182.57 (Sentora Curator, $40 sunk
cost, break-even 0.001364%).

## What the page checks for you

The dashboard recomputes every expected value in the browser from the
same snapshot figures and compares it with `board.json` — the integrity
panel reports how many of the 198 rows recompute to the same dollar (base,
comps-implied value, expected value, odds). The cover strip shows the
entry checking itself: watchlist 40/40, board 198, live anchors 128,
validation vs naive, the odds range, the verdict split, the gate count
(14/14 pass) and the best net per active hour. The terms panel shows the
two blind splits behind every keep/drop verdict, the odds panel shows the
band, the held-out test and the cohort sensitivity, and the farm panel
shows the top 10 by net per hour. The model panel states the fit, the
four held-out tests, the odds table with its misfit, and the verdict
rule. Nothing on the page is a claim the page does not also show the
arithmetic for.
