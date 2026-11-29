// Token Radar radar-8 — main.ts
// Reads a sealed DefiLlama snapshot, scores every watchlist-style pre-token
// protocol by expected value (comps-implied value x forward-2y token odds),
// and writes the board, the dashboard data, the dashboard, the screenshots
// and the dossier to MAKEFUN_OUTPUT_DIR.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
//
// Node 22 or later, standard library only. No network: the dashboard reads
// out/data.js, which this file writes from the same board. Run it twice and
// the output is byte-identical.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import { buildBoard, MODEL_VERSION, type Snapshot } from './lib/model.ts';

const here = dirname(fileURLToPath(import.meta.url));
// The dossier cap is 1.5 MiB TOTAL (text + base64 screenshots). The dashboard
// text is up to ~65 KB, so four screenshots share ~1.13 MB raw: keep each at or
// under ~250 KB (JPEG quality or quantized PNG), or drop to three screenshots
// (the kit's 300-350 KB guidance is written for three). buildDossier throws
// when the cap is exceeded, so an oversize set fails loudly here, not at submit.
const DOSSIER_MAX_BYTES = Math.floor(1.5 * 1024 * 1024);

function parseArgs(argv: string[]): { input: string } {
  let input = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && i + 1 < argv.length) input = argv[++i]!;
  }
  // The grader runs `node /bot/main.ts` with no arguments: the sealed
  // snapshot is mounted at /input (MAKEFUN_INPUT_DIR when set). --input
  // wins when given; a directory resolves to its snapshot.json.
  if (!input) input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const file = input.endsWith('.json') ? input : join(input, 'snapshot.json');
  if (!existsSync(file)) {
    process.stderr.write(`token radar: no snapshot at ${file}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
    process.exit(2);
  }
  return { input: file };
}

function main(): void {
  const { input } = parseArgs(process.argv.slice(2));
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? 'out';
  const snap: Snapshot = JSON.parse(readFileSync(input, 'utf8'));
  const { data, gate } = buildBoard(snap);

  const failed = gate.gate_checks.filter((c) => !c.ok);
  if (failed.length > 0) {
    for (const c of failed) console.error(`gate FAIL ${c.id}: ${c.detail}`);
    throw new Error(`${failed.length} gate check(s) failed; refusing to write an invalid board`);
  }

  mkdirSync(outDir, { recursive: true });
  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  cpSync(join(here, 'dashboard'), join(outDir, 'dashboard'), { recursive: true });
  // Screenshots are copied fresh every build: the output directory is
  // wiped first, so a missing source (or a missing shot) fails loudly
  // instead of silently packaging stale images with a fresh board.
  const shotsSrc = join(here, 'screenshots');
  if (!existsSync(shotsSrc)) throw new Error('main: build/screenshots/ is missing — regenerate the dossier screenshots before building');
  rmSync(join(outDir, 'screenshots'), { recursive: true, force: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  cpSync(shotsSrc, join(outDir, 'screenshots'), { recursive: true });
  for (const n of ['1-board.jpg', '2-detail.jpg', '3-filtered.jpg', '4-odds.jpg']) {
    if (!existsSync(join(outDir, 'screenshots', n))) throw new Error(`main: missing screenshot ${n} — regenerate the dossier screenshots before building`);
  }
  const shotBytes = readdirSync(join(outDir, 'screenshots'))
    .filter((n) => !n.startsWith('.'))
    .reduce((sum, n) => sum + statSync(join(outDir, 'screenshots', n)).size, 0);
  console.log(`screenshots: ${shotBytes.toLocaleString()} bytes raw (budget ~1,150,000 for four shots)`);
  // board.json is one line: the kit check reads it whole, and a
  // pretty-printed board is ~2x the bytes for the same rows.
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: data.rows })}\n`);
  writeFileSync(join(outDir, 'data.js'), `window.RADAR=${JSON.stringify(data)};\n`);
  const dossier = buildDossier(outDir, {
    text_max_bytes: 65536,
    screenshots: { max: 4, max_bytes: 512 * 1024 },
    dashboard: { max_files: 40, max_bytes: 1024 * 1024 },
  });
  if (dossier.length > DOSSIER_MAX_BYTES) {
    throw new Error(`dossier is ${dossier.length} bytes, over the ${DOSSIER_MAX_BYTES} cap`);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const v = data.fit.validation;
  console.log(`model ${MODEL_VERSION} — snapshot ${data.as_of}, ${data.coverage.pre_token_total} pre-token protocols`);
  console.log(
    `fit log10(mcap) = ${data.fit.intercept.toFixed(3)} + ${data.fit.slope.toFixed(3)} x log10(TVL), ` +
      `n_fit ${data.fit.n_fit}/${data.fit.n_clean}, R2 ${data.fit.r2.toFixed(2)} (all comps ${data.fit.r2_all.toFixed(2)})`,
  );
  console.log(
    `validation RMSE (dex) vs naive: 5-fold ${v.fivefold.rmse_log10.toFixed(4)} vs ${v.fivefold.naive_rmse_log10.toFixed(4)} (x${v.fivefold.vs_naive.toFixed(2)})` +
      (v.walk_forward
        ? ` | walk-forward ${v.walk_forward.rmse_log10.toFixed(4)} vs ${v.walk_forward.naive_rmse_log10.toFixed(4)} (x${v.walk_forward.vs_naive.toFixed(2)})`
        : ' | walk-forward n/a') +
      ` | holdout ${v.holdout.rmse_log10.toFixed(4)} vs ${v.holdout.naive_rmse_log10.toFixed(4)} (x${v.holdout.vs_naive.toFixed(2)})` +
      ` | LOO ${v.loo.rmse_log10.toFixed(4)} vs ${v.loo.naive_rmse_log10.toFixed(4)} (x${v.loo.vs_naive.toFixed(2)})`,
  );
  console.log(
    `odds logistic P(token) ~ [${data.odds.features.join(', ')}]: beta [${data.odds.beta.map((b) => b.toFixed(3)).join(', ')}], ` +
      `n ${data.odds.n}; forward-2y at 30d ${data.odds.table[0]!.forward_2y} -> 8y ${data.odds.table[data.odds.table.length - 1]!.forward_2y}; undated age ${data.odds.undated_age_days}d -> ${data.odds.undated_odds}`,
  );
  console.log(
    `board ${data.coverage.board} rows (${data.coverage.watchlist_in_board}/${data.coverage.watchlist} watchlist), ` +
      `live ${data.coverage.live_anchors} anchors; verdicts ${data.coverage.verdict_farm} farm / ${data.coverage.verdict_marginal} marginal / ${data.coverage.verdict_skip} skip`,
  );
  console.log(
    `lanes: ${data.coverage.board} board + ${data.coverage.styled_excluded} styled-out + ${data.coverage.cex_versioned_excluded} CEX/versioned + ${data.coverage.live_anchors} live + ${data.coverage.traded_no_positive_mcap} traded, no positive mcap + ${data.coverage.traded_mcap_positive_tvl_nonpositive} traded, mcap but no TVL = ${data.coverage.snapshot_total} protocols`,
  );
  console.log(
    `ledger: ${data.coverage.ledger_watchlist} watchlist + ${data.coverage.ledger_early} early + ${data.coverage.ledger_offlist} off-list + ${data.coverage.ledger_priced_comp} priced comps + ${data.coverage.ledger_recorded_no_cap} recorded, no usable cap + ${data.coverage.ledger_out_bridge} bridge + ${data.coverage.ledger_out_staking} staking + ${data.coverage.ledger_out_exchange} exchange + ${data.coverage.ledger_out_versioned} versioned + ${data.coverage.ledger_out_wrapped} wrapped + ${data.coverage.ledger_out_other} other = ${data.checks.ledger_total} protocols`,
  );
  console.log('term tests (two blind splits, walk-forward / holdout RMSE in dex, median miss LOO / WF):');
  for (const t of data.term_tests.rows) {
    console.log(
      `  ${t.term}: with ${t.with_rmse_walk_forward.toFixed(3)}/${t.with_rmse_holdout.toFixed(3)} vs without ${t.without_rmse_walk_forward.toFixed(3)}/${t.without_rmse_holdout.toFixed(3)}; median with x${t.with_med_loo.toFixed(2)}/x${t.with_med_walk_forward.toFixed(2)} vs without x${t.without_med_loo.toFixed(2)}/x${t.without_med_walk_forward.toFixed(2)} — ${t.verdict}`,
    );
  }
  console.log('odds ladder (LOO / walk-forward log-loss and Brier):');
  for (const t of data.odds_ladder.rows) {
    console.log(
      `  ${t.term}: LOO ${t.loo_logloss}/${t.loo_brier} vs naive ${t.loo_naive_logloss}/${t.loo_naive_brier}; WF ${t.wf_logloss}/${t.wf_brier} vs naive ${t.wf_naive_logloss}/${t.wf_naive_brier} — ${t.verdict}`,
    );
  }
  console.log(
    `range honesty: LOO P50 ${Math.round(data.range_honesty.loo_p50 * 100)}% / P80 ${Math.round(data.range_honesty.loo_p80 * 100)}% / within 3x ${Math.round(data.range_honesty.loo_within_3x * 100)}% (n=${data.range_honesty.n_loo}); WF P50 ${Math.round(data.range_honesty.wf_p50 * 100)}% / P80 ${Math.round(data.range_honesty.wf_p80 * 100)}% / within 3x ${Math.round(data.range_honesty.wf_within_3x * 100)}% (n=${data.range_honesty.n_wf})`,
  );
  console.log(
    `odds held out: LOO log-loss ${data.odds_test.loo.logloss} vs naive ${data.odds_test.loo.naive_logloss} (Brier ${data.odds_test.loo.brier} vs ${data.odds_test.loo.naive_brier}); WF log-loss ${data.odds_test.walk_forward.logloss} vs naive ${data.odds_test.walk_forward.naive_logloss} (Brier ${data.odds_test.walk_forward.brier} vs ${data.odds_test.walk_forward.naive_brier})`,
  );
  for (const co of data.odds_cohorts) {
    console.log(
      `  odds cohort ${co.label}: n=${co.n}, token rate ${co.token_rate === null ? 'n/a' : co.token_rate}${co.fitted ? `, forward-2y at 30d ${co.forward_30d}, 1y ${co.forward_1y}, 2y ${co.forward_2y}` : ', not fitted'}`,
    );
  }
  console.log(`effective model: growth weight ${data.model.growth_weight}, maturity ${data.model.maturity_floor}+${data.model.maturity_range}, chain step ${data.model.chain_step}, momentum ${data.model.momentum_strong}/${data.model.momentum_up}/${data.model.momentum_down}/${data.model.momentum_sharp}`);
  console.log('top 10 by expected value:');
  for (const t of data.top10) {
    console.log(`  ${t.rank}. ${t.name} — $${t.implied_value_usd.toLocaleString()} (odds ${t.odds_2y.toFixed(3)})`);
  }
  console.log(`gate checks: ${gate.gate_checks.filter((c) => c.ok).length}/${gate.gate_checks.length} pass`);
  for (const c of gate.gate_checks) console.log(`  ${c.ok ? 'PASS' : 'FAIL'} ${c.id}: ${c.detail}`);
  console.log(`dossier ${dossier.length} bytes written to ${join(outDir, 'dossier.json')}`);
}

main();
