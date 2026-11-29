# Token Radar — radar-6

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01) [![rank](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/rank.svg)](https://make.fun/bounty/token-radar-01) [![reward](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/reward.svg)](https://make.fun/bounty/token-radar-01)

Build the best token launch radar for token-radar-01 on make.fun. Built with [make.fun](https://make.fun) — referral code `xesesfrd`.

This entry scores every pre-token protocol in the sealed DefiLlama snapshot
by **expected value** — the comps-implied value times the forward-2-year
token odds fitted from the peers' own listing record — and ranks them by
it. The dashboard is a static page: an integrity strip that shows the entry
checking itself, a top-10 board, a sortable and filterable table, a
per-protocol detail drawer with the model's full breakdown, a value-terms
panel (every term fitted and tested held-out twice), an odds panel with a
90% band and a held-out test, a coverage panel that accounts for all 758
protocols in the snapshot, an integrity panel with all 14 gate checks, and
a costed eleven-step farm plan for each protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22 or later, standard library only. No network: the dashboard reads
`out/data.js`, which `main.ts` writes from the same board. Run it twice and
the output is byte-identical.

## Model (radar-6)

- Comps curve, fitted at run time from the snapshot's own traded protocols:
  log10(market cap) = 3.073 + 0.514 x log10(TVL), on 108 comparables after
  trimming 10 outliers, R-squared 0.27 (0.20 on all 118 clean comparables),
  residual spread 0.66 dex.
- Every value term is tested on TWO blind splits — walk-forward (fitted on
  protocols listed before 2024-02-28, scored on the 43 listed after) and a
  seeded holdout (a hash-picked fifth of the comparables) — against the
  model without it, plus a noise control (a deterministic pseudo-random
  ±5% multiplier, never applied). A term is kept only if it improves the
  RMSE by more than 0.002 dex on one split without worsening the other by
  more than 0.002 dex; anything smaller is noise. On this snapshot:
  curve keep (0.929 → 1.078 walk-forward, 1.100 → 1.194 holdout — the
  "without" is the naive flat multiple in place of the fitted curve, the
  other terms kept); category offsets keep (0.929 → 0.931, 1.100 → 1.107);
  growth, maturity, chain and momentum drop (each loses on at least one
  split, or wins by less than the 0.002 dex bar); the noise control loses
  on both splits (0.930 → 0.929, 1.100 → 1.100), so the test has teeth.
  Dropped terms get a neutral multiplier (1.0) in the effective model the
  board is scored with — on this snapshot the board prices from the curve
  and the offsets only, and the dashboard shows the test.
- Category offsets, shrunk n/(n+25): each category's mean residual over all
  118 clean comparables. Largest: Prediction Market +0.109 dex, Basis
  Trading +0.107; smallest: Lending −0.144, Liquid Staking −0.109. The
  offsets beat the plain curve on both blind splits of the term tests.
- Out-of-sample tests, all split before any fitting, each scored against the
  naive flat multiple (median market-cap/TVL): 5-fold cross-validation
  (RMSE 0.88 dex vs naive 0.97, ×1.10); walk-forward (curve fitted on
  protocols listed before 2024-02-28, scored on the 43 listed after:
  RMSE 0.89 vs 1.04, ×1.17); seeded 80/20 holdout (RMSE 1.09 vs 1.20,
  ×1.11); leave-one-out (RMSE 0.88 vs 0.98, ×1.11). The edge over the flat
  multiple is real but modest, and the dashboard says so.
- Token odds, fitted from the snapshot: logistic P(has a token) ~ log(age),
  intercept −4.354, slope 0.689, on 532 dated protocols, with standard
  errors from the Hessian and a 90% band by the delta method.
  Forward-2-year odds fall with age: 49% at 30 days old (band 44–55%),
  33% at 1 year (25–40%), 25% at 2 years, 11% at 8 years (8–15%).
  Protocols with no listing date take the odds at the median pre-token
  age (486 days → 30%). Held out on two halves, the logistic beats the
  naive token rate on both (half A log-loss 0.679 vs 0.696, Brier 0.232 vs
  0.251; half B 0.632 vs 0.695, 0.219 vs 0.251) — modestly. Cohorts
  differ: 2021–23 listings tokenised at 81% (n=131) vs 2024–25 at 44%
  (n=278); the pooled odds mix vintages, and the dashboard says so.
- Ranking: expected value = comps-implied value × forward-2y odds.
  Board 198 rows, expected value $0.65M–$28.73M. Top: Sentora Curator
  $28.7M, Steakhouse Financial $25.9M, Gauntlet $19.4M, Nonce Capital
  $18.4M, Veda $15.1M, Bittensor dTAO $15.0M, USDD $12.4M, RockawayX
  $10.7M, R25 $8.9M, Theo Network thUSD $8.9M.
- Supply & unlocks, as far as the snapshot can speak: the market-cap/TVL
  multiple by listing-age cohort (log-log slope −0.120 dex per dex of
  age, n=87) and the median multiple by category, plus an honest table of
  what the snapshot does not carry — no FDV, no unlock schedule, no
  allocation split, no emission figures. The cohort medians are not
  monotonic, so no supply discount is applied to the ranking; the
  comps-implied value is an estimate of circulating market cap at listing,
  and the farm plan's 1% and 5% shares are shares of that implied
  circulating value, with the circulating share at listing unknown.
- Farm plans, costed and netted: deposit from the protocol's TVL tier
  (tied-up capital, returned on withdraw — never counted as a cost), gas
  from its first chain's stated assumption, sunk cost (setup + weekly +
  claim-plus-withdraw gas + revoke-approvals gas — the revoke is a
  prescribed step of the plan, so its gas is counted), and the net at the
  low end of the expected value's uncertainty band. The low end is the
  comps-implied value at one residual sigma (divided by 10^0.88) times
  the lower 90% bound of the token odds — curve error and odds
  uncertainty together. The verdict is a stated rule on the break-even
  share (under 0.025% farm, 0.025–0.04% thin, over 0.04% skip: 183 farm,
  15 thin, 0 skip on this snapshot). Every row stays net-positive at a 1%
  airdrop share on the low end (smallest low-end net $600); the best net
  per active hour at 1% is $4,182.57 (Sentora Curator). Net figures are
  scenarios at a 1% or 5% airdrop share. Each plan is 11 steps.
- Coverage, accounted for on the page: all 758 protocols in the snapshot
  — 198 board + 91 wrapped/staked/bridge + 53 CEX/versioned = 342
  pre-token protocols, plus 128 live anchors and 288 traded protocols
  with no positive market cap (16 with a zero or negative market-cap
  field, 30 with a token id but no market cap). The live tab shows all
  128 traded anchors.
- Small capped adjustments only: growth (7-day TVL change), maturity (age
  with no token), chain-diversity bonus +2% per extra chain up to +6%,
  momentum +3%/+1%/−1%/−3% — but on this snapshot the blind tests
  dropped all four, so every one of them is a neutral ×1.0 in the
  effective model and the board prices from the curve and the offsets
  alone. A dropped curve would price from the naive flat multiple and
  dropped offsets would zero every offset; neither happens here.
- `watch` flag only: protocols younger than 90 days, or down more than 20%
  in 7 days, are flagged, not revalued.

The dashboard states the model in plain language: it is a model, not a promise.

## Files

- `main.ts` — entrypoint: reads the snapshot, scores the board, writes
  `board.json`, `data.js`, the dashboard, the screenshots and `dossier.json`.
- `lib/model.ts` — the radar-6 model, frozen-split validation, term tests,
  token odds with band and held-out test, supply analysis, costed farm
  plans and board validation (14 gate checks).
- `dashboard/` — the static radar page (index.html, app.css, app.js).
- `screenshots/` — board, detail, terms and odds views of the dashboard.
- `docs/how-it-works.md` — the model, the odds, the coverage and the
  verdicts, with the numbers.
- `vendor/makefun-board.ts` — the vendored make.fun dossier library.
