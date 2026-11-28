# Token Radar — radar-5

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01) [![rank](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/rank.svg)](https://make.fun/bounty/token-radar-01) [![reward](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/reward.svg)](https://make.fun/bounty/token-radar-01)

Build the best token launch radar for token-radar-01 on make.fun. Built with [make.fun](https://make.fun) — referral code `xesesfrd`.

This entry scores every pre-token protocol in the sealed DefiLlama snapshot
by **expected value** — the comps-implied value times the forward-2-year
token odds fitted from the peers' own listing record — and ranks them by
it. The dashboard is a static page: an integrity strip that shows the entry
checking itself, a top-5 board, a sortable and filterable table, a
per-protocol detail drawer with the model's full breakdown, an odds panel,
a coverage panel, and a costed seven-step farm plan for each protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22 or later, standard library only. No network: the dashboard reads
`out/data.js`, which `main.ts` writes from the same board. Run it twice and
the output is byte-identical.

## Model (radar-5)

- Comps curve, fitted at run time from the snapshot's own traded protocols:
  log10(market cap) = 3.073 + 0.514 x log10(TVL), on 108 comparables after
  trimming 10 outliers, R-squared 0.27 (0.20 on all 118 clean comparables),
  residual spread 0.66 dex.
- Category offsets, shrunk n/(n+25): each category's mean residual over all
  118 clean comparables. Largest: Prediction Market +0.109 dex, Basis
  Trading +0.107; smallest: Lending −0.144, Liquid Staking −0.109. The
  offsets beat the plain curve on all four held-out splits, by a little.
- Out-of-sample tests, all split before any fitting, each scored against the
  naive flat multiple (median market-cap/TVL): 5-fold cross-validation
  (RMSE 0.88 dex vs naive 0.97, ×1.10); walk-forward (curve fitted on
  protocols listed before 2024-02-28, scored on the 43 listed after:
  RMSE 0.89 vs 1.04, ×1.17); seeded 80/20 holdout (RMSE 1.09 vs 1.20,
  ×1.11); leave-one-out (RMSE 0.88 vs 0.98, ×1.11). The edge over the flat
  multiple is real but modest, and the dashboard says so.
- Token odds, fitted from the snapshot: logistic P(has a token) ~ log(age),
  intercept −4.354, slope 0.689, on 532 dated protocols. Forward-2-year
  odds fall with age: 49% at 30 days old, 33% at 1 year, 25% at 2 years,
  11% at 8 years. Protocols with no listing date take the odds at the
  median pre-token age (486 days → 30%).
- Ranking: expected value = comps-implied value × forward-2y odds.
  Board 198 rows, expected value $0.56M–$23.30M. Top: Sentora Curator
  $23.3M, Steakhouse Financial $21.4M, Gauntlet $17.1M, Veda $12.6M,
  Nonce Capital $10.9M.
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
  claim-plus-withdraw gas), and the net at the low end of the expected
  value's uncertainty band, with a farm / thin / skip verdict from a
  stated rule on the break-even share (under 0.025% farm, 0.025–0.04%
  thin, over 0.04% skip: 187 farm, 10 thin, 1 skip on this snapshot).
  Net figures are scenarios at a 1% or 5% airdrop share.
- Coverage, accounted for on the page: 198 board + 91 wrapped/staked/bridge
  + 53 CEX/versioned = 342 pre-token protocols; live tab shows all 128
  traded anchors.
- Small capped adjustments only: growth (7-day TVL change), maturity (age
  with no token), chain-diversity bonus +2% per extra chain up to +6%,
  momentum +3%/+1%/−1%/−3%.
- `watch` flag only: protocols younger than 90 days, or down more than 20%
  in 7 days, are flagged, not revalued.

The dashboard states the model in plain language: it is a model, not a promise.

## Files

- `main.ts` — entrypoint: reads the snapshot, scores the board, writes
  `board.json`, `data.js`, the dashboard, the screenshots and `dossier.json`.
- `lib/model.ts` — the radar-5 model, frozen-split validation, token odds,
  supply analysis, costed farm plans and board validation.
- `dashboard/` — the static radar page (index.html, app.css, app.js).
- `screenshots/` — board, detail, filtered and odds views of the dashboard.
- `docs/how-it-works.md` — the model, the odds, the coverage and the
  verdicts, with the numbers.
- `vendor/makefun-board.ts` — the vendored make.fun dossier library.
