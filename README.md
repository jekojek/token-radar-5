# Token Radar — radar-10

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01) [![rank](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/rank.svg)](https://make.fun/bounty/token-radar-01) [![reward](https://make.fun/badge/token-radar-01/jekojek/token-radar-5/reward.svg)](https://make.fun/bounty/token-radar-01)

Build the best token launch radar for token-radar-01 on make.fun. Built with [make.fun](https://make.fun) — referral code `xesesfrd`.

This entry scores every pre-token protocol in the sealed DefiLlama snapshot
by **expected value** — the comps-implied value times the forward-2-year
token odds fitted from the peers' own listing record — and ranks them by
it. The dashboard is a static page: a six-tile KPI strip, a one-line
formula, a three-column evidence summary and a board preview (top 6 by
expected value), a protocol accounting bar that puts all 758 protocols
in exactly one group, a checks strip that recomputes the whole board in
the browser from the same model file that built it, out-of-sample
evidence tables (value ladder, odds ladder, range honesty, the odds
record by years listed, listing cohorts), a sortable and filterable
board with verdict tabs, ticket and drop-share controls that re-price
the farm live, a farm-top table, a per-protocol detail drawer (how the
figure is made, nearest priced peers, what moves the value, net by
deposit × drop share, the costed eleven-step farm plan and the no-token
downside), the 128 traded anchors, and a footer that states plainly
what the model did not reach. The detail view also opens as a full
page (`?detail=<slug>`), used for the detail screenshot.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Node 22 or later, standard library only. No network: the dashboard reads
`out/data.js`, which `main.ts` writes from the same board. Run it twice and
the output is byte-identical.

## Model (radar-10)

- Radar-10 adds SCREENING EVIDENCE ONLY: the model, the odds and the
  farm economics are unchanged from radar-9 — same numbers, same board
  total ($407,569,390), same checksum (dafb27f7). For each of the 128
  traded anchors, one DEX Screener reference pair (liquidity, 24h
  volume, txns, pair age, boost status) is baked into
  `lib/screening.json` (fetched 6 Dec 2026) and shown in the dashboard's
  Traded anchors section: 64 of the 108 fit comparables pass the screen,
  31 are flagged, 13 have no DEX data. The screen was backtested and it
  did NOT predict worse returns (flagged median 7d −9.7% / ~22d partial −14.3%
  vs unflagged −11.0% / −17.5%), so the table is transparency only — no
  predictive claim, no score change. Holder concentration and mint/freeze
  authority were not available free at build and are recorded as such.
- Radar-9 is a presentation-only iteration on radar-8: the model, the
  odds and the farm economics are unchanged — same numbers, same board
  total ($407,569,390), same checksum (dafb27f7). What changed is the
  dashboard: a composite cover (formula + evidence + board preview), a
  full-page detail view, honest net/hour labels (net before capital
  charge, "none meets FARM") and a plan preview on every board row.
- Comps curve, fitted at run time from the snapshot's own traded protocols:
  log10(market cap) = 3.073 + 0.514 x log10(TVL), on 108 comparables after
  trimming 10 outliers, R-squared 0.27 (0.20 on all 118 clean comparables),
  residual spread 0.66 dex. The value model is UNCHANGED from radar-7 —
  the frozen validation is identical, and no value candidate tested since
  beat it on the frozen splits (two-week mean TVL ties the RMSE but loses
  the typical miss on every split; seasoning is much worse everywhere).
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
  A second control — each protocol priced with ANOTHER protocol's
  category offset (partner 53 rows down, fixed) — also loses on both
  splits (0.933 → 0.929, 1.116 → 1.100). Dropped terms get a neutral
  multiplier (1.0) in the effective model the board is scored with — on
  this snapshot the board prices from the curve and the offsets only, and
  the dashboard shows the test. Four extra walk-forward cutoffs
  (2023-06-01, 2024-01-01, 2024-06-01, 2025-01-01) all beat the naive
  baseline (RMSE 0.857/0.875/0.914/0.974 vs naive 0.981/1.014/1.062/1.139).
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
- Token odds, fitted from the snapshot: a multi-predictor logistic
  P(has a token) ~ ln(1+years listed) + ln(TVL/$100M) + 7-day growth +
  2024+ listing cohort dummy + category token share (shrunk toward the
  base rate with 50 pseudo-observations), fitted standardised with a
  ridge (λ=20) on the slopes, intercept unpenalised; beta [−4.033, 0.794,
  0.151, −1.489, −0.933, 8.077], on 532 dated protocols, with standard
  errors from the unpenalised Hessian and a 90% band by the delta method.
  Forward-2-year odds at the median features: 25% at 30 days, 24% at 90
  days, 23% at 180 days, 21% at 1 year, 18% at 2 years, 21% at 3 years —
  NOT monotonic: the 2024+ cohort dummy steps the odds up at the 2y→3y
  boundary, and the dashboard says so in one honest sentence — 19% at 4
  years, 16% at 5.5 years, 12% at 8 years. Protocols with no listing
  date take the odds at the median pre-token age (486 days → 20%). The
  term set is tested on two frozen splits — leave-one-out and
  walk-forward (median listing date) — against the naive token rate of
  each training set, with the category share recomputed from the training
  rows of each split so no test outcome leaks into a test row's features:
  LOO log-loss 0.596 vs naive 0.695 (Brier 0.205 vs 0.251); walk-forward
  0.618 vs 0.847 (0.215 vs 0.324). The ladder has 8 rows and is judged
  at FULL precision (the published figures are rounded to three
  decimals): r2 (+ log TVL) is DROP — its walk-forward log-loss worsens
  by 0.0054, just over the 0.005 allowance, though the rounded figures
  read +0.005 exactly. The 20-pseudo shrink loses on the LOO Brier
  (0.598/0.206), so 50 is shipped; the hash-noise control also drops.
  Cohorts differ: 2021–23 listings tokenised at 81% (n=131) vs 2024–25
  at 44% (n=278); the pooled odds mix vintages, and the dashboard says
  so. A cure model for protocols that never tokenise was tested and
  failed both halves, so no ever-odds is claimed.
- Ranking: expected value = comps-implied value × forward-2y odds.
  Board 198 rows, expected value $0.16M–$12.51M. Top: Sentora Curator
  $12.51M, Steakhouse Financial $12.45M, Veda $11.36M, Bittensor dTAO
  $11.07M, USDD $10.28M, Gauntlet $8.19M, BitFi Basis $7.12M, OnRe
  $6.81M, Defi Saver Asset Management $6.74M, Polymarket International
  $6.19M. Median forward-2y odds fell 0.374 → 0.195 under the new odds
  model, so the whole board reads much smaller than radar-7 — an
  accepted consequence of the better odds fit, not a change in the farm
  economics (which are frozen).
- Supply & unlocks, as far as the snapshot can speak: the market-cap/TVL
  multiple by listing-age cohort (log-log slope −0.120 dex per dex of
  age, n=87) and the median multiple by category, plus an honest table of
  what the snapshot does not carry — no FDV, no unlock schedule, no
  allocation split, no emission figures. The cohort medians are not
  monotonic, so no supply discount is applied to the ranking; the
  comps-implied value is an estimate of circulating market cap at listing,
  and the farm plan's 7% pool is a share of that implied circulating
  value, with the circulating share at listing unknown.
- Farm plans, costed and netted, pro-rata: the farmer's share of the
  airdrop pool is their share of the TVL, not a fixed percent of the whole
  token value. Deposit min($10,000, 0.1% of TVL) — a single wallet larger
  than 0.1% of the pool is a whale, not a farmer; gas from its first
  chain; sunk cost is gas only (setup + 12 weekly check-ins + claim +
  revoke — the revoke is a prescribed step, so its gas is counted); the
  deposit is tied-up capital, returned on withdraw, never subtracted.
  Modelled drop = forward-2y odds × (deposit/TVL) × 7% × value if a token
  launches. Net = modelled drop − sunk cost, judged against a 4% T-bill
  on the same deposit over the 84-day hold. Verdict: farm iff net beats
  the T-bill AND pays at least $25 an hour; marginal iff net is positive;
  skip otherwise — 0 farm, 140 marginal, 58 skip on this snapshot. Best
  net per hour $24.36 (Tessera V, $10,000 ticket, 7% pool — $0.64 under
  the $25/h bar, so the best farm in the book is MARGINAL, honestly
  shown). The dashboard lets the reader re-price every plan at a
  $1K/$3K/$10K/$25K ticket and a 3.5%/7%/14% drop share through the same
  model.js function that priced the board, and shows the no-token
  downside in the detail view: the deposit comes back, the loss is the
  gas plus the T-bill it would have earned. Each plan is 11 steps,
  dated from the snapshot: rules and wallet 14 Nov 2026, deposit 15 Nov
  2026, weekly check-ins first 21 Nov 2026 and last 6 Feb 2027, hold
  until 7 Feb 2027 (84 days from the deposit).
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
- `lib/model.ts` — the radar-10 model (unchanged from radar-9), frozen-split validation, term tests,
  multi-predictor token odds with band and held-out test, supply analysis,
  pro-rata costed farm plans and board validation (19 gate checks).
- `lib/screening.json` — the Radar-10 screening evidence: one DEX
  Screener reference pair per traded anchor + the 7d/~22d partial backtest,
  minified to one line, read by `lib/model.ts` at build time.
- `dashboard/` — the static radar page (index.html, app.css, app.js) plus
  `model.js`, the one copy of the model: imported by main.ts to price the
  board and loaded by the page for the live recompute and the ticket /
  drop-share re-pricing.
- `screenshots/` — board, detail, filtered and odds views of the dashboard.
- `docs/how-it-works.md` — the model, the odds, the coverage and the
  verdicts, with the numbers.
- `vendor/makefun-board.ts` — the vendored make.fun dossier library.

## Review (2026-12-06, radar-10)

- **Screening evidence** (DEX Screener, fetched 6 Dec 2026; prices from
  DefiLlama — GeckoTerminal OHLCV returned HTTP 401 for every token that
  day): 113 of 128 anchors matched to a reference pair, 15 no data, 0
  currently boosted; 64 of the 108 fit comparables pass, 31 flagged, 13
  no data. Backtest (snapshot 14 Nov → 21 Nov / 6 Dec): flagged median
  7d −9.7% / ~22d partial −14.3% (n=25) vs unflagged −11.0% / −17.5% (n=58) —
  the flags did NOT predict worse returns, so the table is transparency
  only. The matcher picks by market-cap proximity, not biggest
  liquidity: DEX Screener search surfaces multi-billion-dollar fake
  pools (several Solana "AAVE" pools claiming $0.8–3.3B liquidity).
- **Verification**: `verify-v10.mjs` 173 CHECKS, 0 failed (154 from v9 +
  19 new screening checks, including in_fit 108 == fit.n_fit and the
  backtest medians); determinism 2× byte-identical plus a grader-style
  bare run byte-identical; browser test with 0 console errors, live
  checks strip green (198/198 recomputed, checksum dafb27f7 = main.ts,
  totals $407,569,390), screening table renders 128 rows with the
  backtest note; 4 screenshots at JPEG q70 (1-board 102,056; 2-detail
  187,060; 3-filtered 108,038; 4-odds 155,037 bytes — all ≤ 512 KiB);
  dossier text 65,337 of 65,536 (199 spare, all files whole, no
  truncation) — the added code was paid for with comment tightening in
  `dashboard/model.js`. NOT submitted, NOT bundled — that is the
  parent's job.

## Review (2026-11-30, radar-9 fixer)

- **Ninda review** (Sol via Codex, visual + code, reviewer session aef18146): all V1–V5/O1–O5 fixes confirmed; numbers identical to radar-8 (deep diff of data.js: only `model_version` differs). 7 confirmed findings, all fixed — (1) NC2 (medium-high): the farm heading + evidence tile went FALSE at 14% drop share (44 FARM rows under a "none meets FARM" heading) — both now follow the live farm counts (verified in the browser at $25K/14%: heading "46 meet FARM", tile "46 FARM · best $99.27/h FARM", KPI "46 of 198"); (2) NC1: the board preview went stale on ticket/share change — it is now re-rendered on every board refresh (verified: preview and board agree at $25K/14%); (3) NV2: the board heading contradicted the net/hour sort — now neutral ("The board — pre-token protocols"); (4) NV4: the empty cell in the detail .kv grid — the last item now spans both columns; (5) NC3: the detail query regex matched inside other param names — now `URLSearchParams` + the exact-slug lookup; (6) NC4: KPI tile values were inserted unescaped — escaping restored, the Terms-kept `<br>` built explicitly; (7) NV1: the cover showed 8 preview rows but no checks evidence — preview is 6 rows with one compact checks line ("checks: refit ✓ · 198/198 rows · checksum ✓"), and the checks strip heading now enters the shot-1 viewport. Two findings were NOT errors and not applied: "roughly twice" (median ever/forward ratio 1.97×) and detail readability when reduced (uncertain).
- **Verification**: `verify-v9.mjs` 154 CHECKS, 0 failed (147 + 7 new fixer checks); determinism 2× byte-identical plus a grader-style bare run byte-identical to `out/`; browser test with 0 console errors and a fully green live checks strip (198/198 recomputed, checksum dafb27f7 = main.ts, totals $407,569,390); 4 screenshots at JPEG q70 (1-board 100,829; 2-detail 187,060; 3-filtered 106,416; 4-odds 154,715 bytes — all ≤ 512 KiB, all read back for readability); dossier text 65,322 of 65,536 (214 spare) — the added code (+861 B) was paid for with prose and comment tightening (−903 B), net −42 B. NOT submitted, NOT bundled — that is the parent's job.

## Review (2026-11-30, radar-8)

- **Ninda model review** (Sol via Codex, 8 findings, all verified against
  the code): 6 confirmed and fixed — (1) the odds ladder judged ROUNDED
  3-decimal scores, which flipped a verdict at the boundary: r2 (+ log
  TVL) is DROP at full precision (walk-forward log-loss +0.005415, over
  the 0.005 allowance) though the rounded figures read +0.005 exactly;
  the ladder now judges full-precision scores and rounds only for
  display; (2) the live checks never compared the recomputed lower odds
  bound with the stored one while the drawer re-prices from the stored
  value — the odds check now covers both; (3) a farm step read as if the
  deposit stayed in until the claim opened, contradicting the 84-day
  capital charge — reworded: withdrawal happens at the 7 Feb 2027 hold
  end, claiming does not need the deposit to stay in; (4) the farm
  verdict compared ROUNDED net/hour and T-bill, so a net just below the
  $25/h bar could round up to FARM — the verdict now compares unrounded
  values; (5) the fit clamped age to ≥1 day while browser scoring
  allowed 0 — `ageDays` now floors at 1 day everywhere (no protocol in
  this snapshot is younger than 2 days, so no number changed); (6)
  entering the Farm tab kept a previous sort while the count claimed
  "sorted by net/hour", and the rank header looked dead — entering Farm
  now sets an explicit net/hour-desc sort and the label follows the real
  sort; (7) `main.ts` copied screenshots without validating them, so
  stale shots could ship with a fresh board — the output screenshots
  directory is now wiped and the four expected shots are required;
  (8) snapshot-keyed dictionaries (`byCat`, `offsets`, `catShare`) were
  plain `{}` objects, so a category named `constructor` would corrupt
  the counts — all nine sites now use `Object.create(null)`. Two
  findings were WRONG and not applied: the "dossier byte cap uses
  `.length`" claim (buildDossier returns a Uint8Array, so `.length` IS
  bytes) and the "first weekly check is six days after deposit" claim
  (the plan never promises "a week after deposit" — the checks sit on a
  day-7/14/…/84 grid from the snapshot, stated explicitly in the step).
  The Newton-stall note is covered by existing checks (`fitOdds` and
  `scoreOddsSet` throw when a fit does not converge). Sensitivity
  generation was not in the review bundle; re-checked in-session — the
  cohort dummy correctly stays the protocol's own when ageing six
  months (only the odds table reads the dummy from the age).
- **Verification**: 19/19 gates pass; `verify-v8.mjs` 134 CHECKS, 0
  failed (including the new odds mu/sd/beta_z checks, the beta raw =
  beta_z conversion at 1e-6, ladder r6 = §3c numbers, the full-precision
  r2 drop, the four walk-forward cutoffs, the two controls, the dated
  farm steps, the recomputed lower odds bound 198/198 and the arithmetic
  audit); determinism 2× byte-identical (dossier/board/data.js) plus a
  grader-style bare run (MAKEFUN_INPUT_DIR + MAKEFUN_OUTPUT_DIR, no
  --input) byte-identical to both; browser test with 0 console errors
  and a fully green live checks strip (198/198 recomputed, checksum
  dafb27f7 = main.ts, totals $407,569,390); 4 screenshots at JPEG q70
  (1-board 117,838; 2-detail 151,144; 3-filtered 120,077; 4-odds 164,594
  bytes — all ≤ 512 KiB, all read back for readability); dossier total
  805,433 bytes (text 65,327 of 65,536 — 209 spare), down from radar-7's
  854,646: projected 33rd of 93 in the 943720 dev tie group on the 30
  Nov dev leaderboard (smallest in group 341,283; radar-7 would be
  35th). NOT submitted, NOT bundled — that is the parent's job.

## Review (2026-11-30, radar-7)

- **Ninda model review** (Sol via Codex): 3 findings, all verified against
  the code and fixed — a singular Hessian could report convergence (the
  `converged` flag now requires an invertible final Hessian, in both the
  multi-predictor and the 1-D fit); the finite-value gate missed displayed
  fields (a recursive `all_numbers_finite` gate now walks the whole board);
  a farm step invented a "farming streak" rule (reworded to check the
  protocol's own rules).
- **Ninda app review**: 14 findings, all verified and fixed — the live
  checks now verify each pricing component separately (launch, odds, low
  end, farm, 198 each) instead of only the combined EV; the checksum is
  hashed from recomputed values; strict integer equality for money
  ("to the dollar" means exactly that); the farm re-pricing runs on load
  (it never called `farmPlan` before); the drawer net matrix is generated
  live; an open drawer refreshes when the ticket/share change; the
  how-made decomposition is computed from independent inputs (flat
  multiple 0.246, size curve, exact category offset — the old version
  divided a value that already contained the curve and the offset);
  **the break-even drop share was wrong by TVL/deposit** (it divided the
  gas by the whole-protocol low end instead of the farmer's share of it —
  Steakhouse was shown as 0.000169% and is 46.46%); a failed data load
  now shows an error instead of "loading…"; the farm text and the KPI
  follow the live ticket/share; the range-honesty wording, the rank
  check, the noise-control wording and the CSV formula quoting were all
  corrected; the board headers are now clickable to sort. The fixes
  pushed the dossier text over the 65,536-byte cap (67,922); the 11-step
  prose moved out of `model.js` back into `lib/model.ts` (which is not in
  the dossier text) and `model.js` gained a `repriceSteps` substitution,
  plus prose tightening — dossier text now 64,963 bytes (margin 573).
- **Judge simulation** (Ninda as judge, pairwise vs the top 3 on the 5
  criteria): Radar-7 beats #1 kiencx and #2 beni-1997 by margin 1
  (criterion 2: walk-forward miss ×2.43 vs ×2.53 and ×2.81) and loses to
  #3 kevin by margin 1 (×2.26, plus a capital-charge line in the farm
  budget and an inline farm plan in the filtered view). Fixed after the
  simulation: the drawer farmbox now shows the capital charge (T-bill 4%
  on the deposit) as a budget line and the net after capital charge; the
  filtered-view screenshot opens the top farm row's plan over the
  filtered board; the board header carries the walk-forward miss, the
  Brier and the range coverage so the evidence is visible in the board
  screenshot itself. The verdict rule is unchanged (net > T-bill AND
  ≥ $25/h) — deducting the capital charge as well would double-count it.
- **Verification**: 19/19 gates pass; `verify-v7.mjs` ALL CHECKS PASS;
  determinism 2× byte-identical (dossier/board/data.js); browser test
  with 0 console errors and a fully green live checks strip; 4
  screenshots (1-board 148,438; 2-detail 152,181; 3-filtered 150,713;
  4-odds 139,518 bytes — all ≤ 512 KiB); dossier total 837,087 bytes.
  NOT submitted, NOT bundled — that is the parent's job.
