# How Token Radar (radar-5) works

The radar prices every pre-token protocol in the sealed DefiLlama snapshot
and ranks them by **expected value**: what the market would pay for the
protocol, times the chance a token ever lists.

## The model, in one paragraph

A curve fitted from the snapshot's own traded protocols prices each
pre-token protocol from its TVL. Small capped adjustments (growth,
maturity, chain diversity, momentum) and a shrunk category offset move the
price. A logistic model fitted from the peers' listing record turns the
protocol's age into the chance of a token within the next two years. The
ranking key is the product: comps-implied value × forward-2-year token
odds. Nothing is hard-coded from another snapshot; every number is fitted
at run time from the snapshot this entry is scored on.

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
−0.109, Staking Pool −0.097. The offsets beat the plain curve on all four
held-out splits of the frozen harness (5-fold, walk-forward, holdout,
leave-one-out), each time by a small margin. A multi-term OLS (log TVL +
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

## Token odds

Logistic `P(has a token) ~ log(age in days)`, fitted by Newton/IRLS on the
532 dated, non-CEX, non-versioned protocols in the snapshot. Intercept
−4.3538, slope on log age 0.6892. Forward 2-year odds for a protocol still
without a token at age `a` are `(F(a+730) − F(a)) / (1 − F(a))`:

| Age with no token | Peers with a token by now | Odds of a token in 2y |
|---|---|---|
| 30 days | 12% | 49% |
| 90 days | 22% | 44% |
| 180 days | 32% | 39% |
| 1 year | 43% | 33% |
| 2 years | 55% | 25% |
| 3 years | 62% | 21% |
| 4 years | 66% | 18% |
| 5.5 years | 71% | 14% |
| 8 years | 76% | 11% |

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
and TVL above zero) with their market caps as facts.

## Farm plans and verdicts

Each row carries a costed 7-step plan: a deposit from its TVL tier ($50 /
$100 / $150 / $250), gas from a stated per-chain assumption (Ethereum $8
to set up, L2s $0.30, other chains $0.25–$1), a hold of 30–60 days, and
active time of 2 hours of setup plus 1 hour a week of check-ins. The
deposit is tied-up capital, not a cost: it comes back when the user
withdraws, so the farm cost counts gas only — setup gas, weekly gas, and
the claim-plus-withdraw gas (two transactions at the weekly
per-interaction rate). The low end of the expected value is the expected
value divided by 10^0.88 (the 5-fold RMSE). The verdict is a stated rule
on the break-even share — farm cost / low end: under 0.025% farm,
0.025–0.04% thin, over 0.04% skip. On this snapshot: 187 farm, 10 thin,
1 skip. All three stay net-positive at a 1% airdrop share on the low end
(the smallest low-end net on the board is $739); the verdict ranks the
margin, it does not mean a skip row loses money.

## What the page checks for you

The dashboard recomputes every expected value in the browser from the
same snapshot figures and compares it with `board.json` — the detail
drawer says whether they match. The cover strip shows the entry checking
itself: watchlist 40/40, board 198, live anchors 128, validation vs
naive, the odds range, the verdict split and the gate count. The model
panel states the fit, the four held-out tests, the odds table with its
misfit, and the verdict rule. Nothing on the page is a claim the page
does not also show the arithmetic for.
