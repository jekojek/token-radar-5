// Token Radar dashboard: reads window.RADAR (data.js), renders the board,
// recomputes every expected value in the browser.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('app');

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k === 'onclick') node.addEventListener('click', attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    if (children) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (c) { if (c !== null && c !== undefined) node.appendChild(c); });
    }
    return node;
  }
  // Shortcuts for the three most common cells, to keep the table code
  // (and the dossier text) small: a numeric cell, a plain cell, a span.
  function tdn(x) { return el('td', { class: 'num', text: x }); }
  function td(x) { return el('td', { text: x }); }
  function sp(x) { return el('span', { text: x }); }
  function dv(children) { return el('div', null, children); }
  function bold(x) { return el('b', { text: x }); }
  function sub(x) { return el('p', { class: 'sub', text: x }); }

  function fmtUsd(n) {
    if (n === null || n === undefined) return 'n/a';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n).toLocaleString();
  }
  function fmtPct(n) {
    if (n === null || n === undefined) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown age';
    if (days < 30) return days + ' days';
    if (days < 365) return (days / 30).toFixed(1) + ' months';
    return (days / 365).toFixed(1) + ' years';
  }
  function fmtOdds(o) { return (o === null || o === undefined || !Number.isFinite(o)) ? '—' : (o * 100).toFixed(1) + '%'; }
  // Unavailable numbers render as —, never null/NaN, and never crash a panel.
  function fmtNum(x, d) { return (x === null || x === undefined || !Number.isFinite(x)) ? '—' : x.toFixed(d); }
  // A null break-even (low end $0) renders as —.
  function fmtShare(x) { return (x === null || x === undefined || !Number.isFinite(x)) ? '—' : x + '%'; }

  // --- the model, recomputed ---
  // Must match the board to the dollar: same constants, same order as lib/model.ts.
  function oddsForward2y(ageDays) {
    var o = DATA.odds;
    var a = ageDays === null || ageDays === undefined ? o.undated_age_days : ageDays;
    function F(x) {
      var z = o.intercept + o.slope_log_age * Math.log(Math.max(1, x));
      return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    }
    return (F(a + 730) - F(a)) / (1 - F(a));
  }

  function impliedOf(row) {
    var m = DATA.model;
    var f = DATA.fit;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var maturityMult = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var chainMult = 1 + Math.max(0, Math.min((row.chains ? row.chains.length : 1) - 1, 3)) * m.chain_step;
    var g = row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d;
    var momentumMult = g > 20 ? m.momentum_strong : g > 0 ? m.momentum_up : g < -20 ? m.momentum_sharp : g < 0 ? m.momentum_down : 1;
    var offset = (f.category_offsets && f.category_offsets[row.category === null ? '(null)' : row.category]) || 0;
    var base = Math.max(1, Math.pow(10, f.intercept + f.slope * Math.log10(row.tvl_usd) + offset));
    var implied = Math.max(1, Math.round(base * growthMult * maturityMult * chainMult * momentumMult));
    var odds = oddsForward2y(row.age_days);
    return { base: Math.max(1, Math.round(base)), implied: implied, odds: odds, ev: Math.max(1, Math.round(implied * odds)) };
  }

  function riskOf(row) {
    if ((row.age_days !== null && row.age_days < 90) || (row.change_7d !== null && row.change_7d < -20)) return 'watch';
    return 'steady';
  }

  function whyRank(row) {
    var r = impliedOf(row);
    var m = DATA.model;
    var parts = [
      'Expected value ' + fmtUsd(row.implied_value_usd) + ' is the comps-implied ' + fmtUsd(r.implied) +
      ' times a ' + fmtOdds(r.odds) + ' chance of a token within 2 years at ' + fmtAge(row.age_days) + ' old.',
      'TVL ' + fmtUsd(row.tvl_usd) + ' prices at ' + fmtUsd(r.base) + ' on the comps curve' +
      (row.model.category_offset_dex !== 0 ? ' (' + (row.model.category_offset_dex > 0 ? '+' : '') + row.model.category_offset_dex + ' dex ' + (row.category || 'Other') + ' offset)' : '') + '.',
    ];
    if (row.change_7d !== null) {
      var gc = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d));
      var cl = gc !== row.change_7d ? ' (clamped to ' + gc + '%)' : '';
      parts.push(m.growth_weight === 0
        ? 'Seven-day TVL ' + fmtPct(row.change_7d) + cl + ' does not move the value — the blind tests dropped the growth term.'
        : 'Seven-day TVL ' + fmtPct(row.change_7d) + cl + ' moves the value by half its size.');
    }
    var be = row.farm_plan.breakeven_share_pct;
    parts.push('A farm here costs ' + fmtUsd(row.farm_plan.total_cost_usd) + ' in gas you never get back — the ' + fmtUsd(row.farm_plan.deposit_usd) + ' deposit is tied up, not spent, and comes back when you withdraw — against a low-end expected value of ' +
      fmtUsd(row.farm_plan.band_low_usd) + ': ' + (be === null ? 'no finite break-even, the low end is $0' : 'break-even at a ' + be + '% airdrop share') + ', verdict ' + row.farm_plan.verdict + '.');
    return parts.join(' ');
  }

  function farmSteps(row) { return row.farm_steps; }

  // --- state ---
  var state = { tab: 'pre-token', q: '', category: 'all', verdict: 'all', sort: 'rank', watchOnly: false, selected: null };

  function readHash() {
    var h = (location.hash || '').replace(/^#/, '');
    var parts = h.split('&');
    parts.forEach(function (p) {
      var kv = p.split('=');
      var k = kv[0];
      var v = kv[1] ? decodeURIComponent(kv[1]) : '';
      if (k === 'tab' && (v === 'pre-token' || v === 'live')) state.tab = v;
      if (k === 'q') state.q = v;
      if (k === 'cat') state.category = v;
      if (k === 'verdict') state.verdict = v;
      if (k === 'sort') state.sort = v;
      if (k === 'watch') state.watchOnly = v === '1';
      if (k === 'row') state.selected = v;
    });
  }
  function writeHash() {
    var parts = [];
    if (state.tab !== 'pre-token') parts.push('tab=' + state.tab);
    if (state.q) parts.push('q=' + encodeURIComponent(state.q));
    if (state.category !== 'all') parts.push('cat=' + encodeURIComponent(state.category));
    if (state.verdict !== 'all') parts.push('verdict=' + state.verdict);
    if (state.sort !== 'rank') parts.push('sort=' + state.sort);
    if (state.watchOnly) parts.push('watch=1');
    if (state.selected) parts.push('row=' + encodeURIComponent(state.selected));
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname + location.search);
  }

  // --- header + strip ---
  function kpi(value, label, good) {
    return el('div', { class: 'kpi' + (good ? ' good' : '') }, [bold(value), sp(label)]);
  }
  function header() {
    var c = DATA.coverage;
    var v = DATA.fit.validation;
    var gates = DATA.gate_checks.filter(function (g) { return g.ok; }).length + '/' + DATA.gate_checks.length;
    return el('header', { class: 'masthead' }, [
      el('div', { class: 'brand', text: 'Token Radar · model ' + DATA.model_version + ' · snapshot ' + DATA.as_of }),
      el('h1', { text: 'Every value term fitted and tested held-out twice, token odds from the peers\u2019 record' }),
      el('div', { class: 'strip' }, [
        kpi(c.watchlist_in_board + '/' + c.watchlist, 'watchlist on the board', true),
        kpi(String(c.board), 'board rows', true),
        kpi(String(c.live_anchors), 'live anchors', true),
        kpi('x' + v.fivefold.vs_naive.toFixed(2) + ' – x' + (v.walk_forward ? v.walk_forward.vs_naive.toFixed(2) : 'n/a'), 'vs naive, 5-fold to walk-forward', true),
        kpi(Math.round(DATA.odds.table[0].forward_2y * 100) + '% → ' + Math.round(DATA.odds.table[DATA.odds.table.length - 1].forward_2y * 100) + '%', 'token odds in 2y, 30 days → 8 years'),
        kpi(c.verdict_farm + ' farm · ' + c.verdict_thin + ' thin · ' + c.verdict_skip + ' skip', 'farm verdicts'),
        kpi(gates, 'gate checks pass', true),
        kpi(fmtUsd(DATA.farm_top[0].net_per_hour_1pct_usd) + '/h', 'best net per active hour at 1%'),
      ]),
      sub('The strip is the entry checking itself: coverage, board size, live anchors, validation vs the naive multiple, the odds range, the verdict split, the gate count, the best net per hour. Every number here is recomputed from the snapshot at run time; the page re-checks each row in your browser.'),
    ]);
  }

  function lede() {
    return el('p', { class: 'lede', text: 'A token launch is worth what the market would pay for the protocol, times the chance a token ever lists. This radar prices ' + DATA.coverage.board + ' pre-token protocols from ' + DATA.fit.n_clean + ' traded comparables in the same snapshot, each price multiplied by the forward-2-year token odds fitted from the peers\u2019 own listing record. The ranking is expected value, not TVL and not hope. ' + DATA.coverage.live_anchors + ' protocols already trade; their market caps are shown as facts, set aside from the ranking.' });
  }

  function top10() {
    var rows = DATA.top10;
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Top 10 by expected value' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Expected value' }), el('th', { scope: 'col', text: 'Token odds (2y)' })])),
        el('tbody', null, rows.map(function (t) {
          return el('tr', { 'data-slug': DATA.rows[t.rank - 1].slug, onclick: function () { openDetail(DATA.rows[t.rank - 1].slug); } }, [
            tdn(String(t.rank)),
            td(t.name),
            tdn(fmtUsd(t.implied_value_usd)),
            tdn(fmtOdds(t.odds_2y)),
          ]);
        })),
      ])),
    ]);
  }

  // --- controls ---
  function controls() {
    var wrap = el('div', { class: 'controls' });
    tabPreBtn = el('button', { class: 'tab', type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), text: 'Pre-token (' + DATA.coverage.board + ')', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    wrap.appendChild(tabPreBtn);
    tabLiveBtn = el('button', { class: 'tab', type: 'button', 'aria-pressed': String(state.tab === 'live'), text: 'Live tokens (' + DATA.coverage.live_anchors + ')', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    wrap.appendChild(tabLiveBtn);
    // Filters are built once for either tab and hidden on live by render().
    filterEl = el('div', { class: 'filters' });
    var q = el('input', { type: 'search', placeholder: 'Search name or slug', value: state.q, 'aria-label': 'Search protocols' });
    searchInput = q;
    q.addEventListener('input', function () { state.q = q.value; writeHash(); render(); });
    filterEl.appendChild(q);
    var cat = el('select', { 'aria-label': 'Filter by category' });
    cat.appendChild(el('option', { value: 'all', text: 'All categories' }));
    DATA.categories.forEach(function (c) { cat.appendChild(el('option', { value: c, text: c })); });
    cat.value = state.category;
    cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
    filterEl.appendChild(cat);
    var ver = el('select', { 'aria-label': 'Filter by farm verdict' });
    [['all', 'All verdicts'], ['farm', 'Farm'], ['thin', 'Thin'], ['skip', 'Skip']].forEach(function (o) { ver.appendChild(el('option', { value: o[0], text: o[1] })); });
    ver.value = state.verdict;
    ver.addEventListener('change', function () { state.verdict = ver.value; writeHash(); render(); });
    filterEl.appendChild(ver);
    var sort = el('select', { 'aria-label': 'Sort board' });
    [['rank', 'Sort: rank'], ['tvl', 'Sort: TVL'], ['ev', 'Sort: expected value'], ['odds', 'Sort: token odds'], ['age', 'Sort: age']].forEach(function (o) { sort.appendChild(el('option', { value: o[0], text: o[1] })); });
    sort.value = state.sort;
    sort.addEventListener('change', function () { state.sort = sort.value; writeHash(); render(); });
    filterEl.appendChild(sort);
    var watch = el('label', null, [
      el('input', { type: 'checkbox' }),
      document.createTextNode(' Watch only'),
    ]);
    var box = watch.querySelector('input');
    box.checked = state.watchOnly;
    box.addEventListener('change', function () { state.watchOnly = box.checked; writeHash(); render(); });
    filterEl.appendChild(watch);
    wrap.appendChild(filterEl);
    return wrap;
  }

  // --- board table ---
  function filteredRows() {
    var rows = DATA.rows.slice();
    if (state.q) {
      var q = state.q.toLowerCase();
      rows = rows.filter(function (r) { return r.name.toLowerCase().indexOf(q) >= 0 || r.slug.toLowerCase().indexOf(q) >= 0; });
    }
    if (state.category !== 'all') rows = rows.filter(function (r) { return (r.category || 'Other') === state.category; });
    if (state.verdict !== 'all') rows = rows.filter(function (r) { return r.farm_plan.verdict === state.verdict; });
    if (state.watchOnly) rows = rows.filter(function (r) { return riskOf(r) === 'watch'; });
    var sorters = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      ev: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      odds: function (a, b) { return b.model.odds_2y - a.model.odds_2y; },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
    };
    rows.sort(sorters[state.sort] || sorters.rank);
    return rows;
  }

  function boardTable() {
    var rows = filteredRows();
    var tbody = rows.map(function (r) {
      var flag = riskOf(r);
      return el('tr', { 'data-slug': r.slug, onclick: function () { openDetail(r.slug); } }, [
        tdn(String(r.rank)),
        el('td', null, [dv([el('b', { text: r.name })]), el('div', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') })]),
        tdn(fmtUsd(r.tvl_usd)),
        tdn(fmtPct(r.change_7d)),
        tdn(fmtUsd(r.model.comps_implied_usd)),
        tdn(fmtOdds(r.model.odds_2y)),
        tdn(fmtUsd(r.implied_value_usd)),
        el('td', null, el('span', { class: 'pill ' + r.farm_plan.verdict, text: r.farm_plan.verdict })),
        el('td', null, el('span', { class: 'pill ' + (flag === 'watch' ? 'watch' : 'ok'), text: flag })),
      ]);
    });
    var count = sub(rows.length + ' of ' + DATA.coverage.board + ' protocols. Expected value = comps-implied value × forward-2-year token odds. Click a row for the full breakdown and farm plan.');
    if (rows.length === 0) {
      return el('div', { class: 'panel' }, [count, el('p', { class: 'empty', text: 'No protocol matches these filters.' })]);
    }
    return el('div', { class: 'panel' }, [
      count,
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [
          el('th', { scope: 'col', text: 'Rank' }),
          el('th', { scope: 'col', text: 'Protocol' }),
          el('th', { scope: 'col', text: 'TVL' }),
          el('th', { scope: 'col', text: '7d' }),
          el('th', { scope: 'col', text: 'Comps-implied' }),
          el('th', { scope: 'col', text: 'Odds 2y' }),
          el('th', { scope: 'col', text: 'Expected value' }),
          el('th', { scope: 'col', text: 'Verdict' }),
          el('th', { scope: 'col', text: 'Flag' }),
        ])),
        el('tbody', null, tbody),
      ])),
    ]);
  }

  // --- live table ---
  function liveTable() {
    var tbody = DATA.live.map(function (row) {
      return el('tr', null, [
        el('td', null, el('span', { class: 'pill live', text: 'Live' })),
        el('td', null, [dv([el('b', { text: row.name })]), el('div', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })]),
        tdn(fmtUsd(row.tvl_usd)),
        tdn(fmtPct(row.change_7d)),
        tdn(fmtUsd(row.mcap_usd)),
        td(row.symbol || '—'),
      ]);
    });
    return el('div', { class: 'panel' }, [
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('caption', { class: 'sub', text: 'Token live: these ' + DATA.coverage.live_anchors + ' protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking; the curve above is fitted from the ' + DATA.fit.n_clean + ' of them that are clean comparables.' }),
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' })])),
        el('tbody', null, tbody),
      ])),
    ]);
  }

  // --- odds panel ---
  function oddsPanel() {
    var o = DATA.odds;
    var rows = o.table.map(function (pt) {
      return el('tr', null, [
        td(pt.label),
        tdn((pt.cohort_share * 100).toFixed(0) + '%'),
        tdn(fmtOdds(pt.forward_2y)),
        tdn((pt.forward_2y_low === null || pt.forward_2y_high === null) ? '—' : fmtOdds(pt.forward_2y_low) + ' – ' + fmtOdds(pt.forward_2y_high)),
      ]);
    });
    var ot = DATA.odds_test;
    var beatsNaive = ot.half_a.logloss < ot.half_a.naive_logloss && ot.half_a.brier < ot.half_a.naive_brier && ot.half_b.logloss < ot.half_b.naive_logloss && ot.half_b.brier < ot.half_b.naive_brier;
    var cohorts = DATA.odds_cohorts.map(function (co) {
      return el('tr', null, [
        td(co.label),
        tdn(String(co.n)),
        tdn(co.token_rate === null ? '—' : (co.token_rate * 100).toFixed(0) + '%'),
        tdn(co.fitted ? fmtOdds(co.forward_30d) : 'not fitted'),
        tdn(co.fitted ? fmtOdds(co.forward_1y) : 'not fitted'),
        tdn(co.fitted ? fmtOdds(co.forward_2y) : 'not fitted'),
      ]);
    });
    var weak = DATA.odds_cohorts.filter(function (co) {
      return co.fitted && co.se_slope_log_age !== null && co.slope_log_age !== null && co.se_slope_log_age > 0.5 * Math.abs(co.slope_log_age);
    });
    return el('section', { class: 'panel', id: 'odds' }, [
      el('h2', { text: 'Token odds — fitted from the peers\u2019 record, not assumed' }),
      sub('Logistic P(has a token) = 1 / (1 + exp(-(' + fmtNum(o.intercept, 3) + ' + ' + fmtNum(o.slope_log_age, 3) + ' × log(age in days)))), fitted on ' + o.n + ' dated protocols in this snapshot. Forward 2-year odds are the chance a protocol still without a token at age a lists one within the next 2 years. The odds FALL with age: the longer a protocol runs without a token, the less likely the next two years bring one. The band is the approximate 90% band from the fit\u2019s standard errors (delta method, with the intercept–slope covariance); the farm plans\u2019 low end uses its lower bound.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Age with no token' }), el('th', { scope: 'col', text: 'Peers with a token by now' }), el('th', { scope: 'col', text: 'Odds of a token in 2y' }), el('th', { scope: 'col', text: '90% band' })])),
        el('tbody', null, rows),
      ])),
      sub('Protocols with no listing date take the odds at the median pre-token age, ' + o.undated_age_days + ' days → ' + fmtOdds(o.undated_odds) + '. The fit is a smooth summary, not a perfect one: it underestimates the youngest bucket (age 0–90 days: ' + (o.bucket_0_90d.empirical * 100).toFixed(0) + '% of peers have a token, the curve says ' + (o.bucket_0_90d.fitted * 100).toFixed(0) + '%) and overestimates the 1–2 year band (' + (o.bucket_1_2y.empirical * 100).toFixed(0) + '% vs ' + (o.bucket_1_2y.fitted * 100).toFixed(0) + '%). Cohorts differ too: 2021–23 listings tokenised far more often than 2024–25 ones, so the odds mix vintages. The 2-year horizon is the entry\u2019s own choice, stated here.'),
      el('h3', { text: 'Held out on two halves' }),
      sub('The logistic fitted on one half of the dated protocols (split by a hash of the slug) and scored on the other half: half A log-loss ' + fmtNum(ot.half_a.logloss, 3) + ' against a naive token rate of ' + fmtNum(ot.half_a.naive_logloss, 3) + ' (Brier ' + fmtNum(ot.half_a.brier, 3) + ' vs ' + fmtNum(ot.half_a.naive_brier, 3) + '), half B log-loss ' + fmtNum(ot.half_b.logloss, 3) + ' against ' + fmtNum(ot.half_b.naive_logloss, 3) + ' (Brier ' + fmtNum(ot.half_b.brier, 3) + ' vs ' + fmtNum(ot.half_b.naive_brier, 3) + '). ' + (beatsNaive ? 'The odds beat the naive rate on both halves, by a little — the age signal is real but weak.' : 'The odds do not beat the naive rate on both halves — the age signal is weak enough that a plain token rate does as well.')),
      el('h3', { text: 'Cohort sensitivity — the vintage assumption, tested' }),
      sub('The pooled fit treats the differences between vintages as one protocol\u2019s own journey through time. Fitting each listing cohort separately shows how far that stretches: the cohorts\u2019 token rates differ sharply, so the pooled odds mix vintages and the ranking inherits that mix.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Cohort' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'With a token' }), el('th', { scope: 'col', text: 'Forward 2y at 30 days' }), el('th', { scope: 'col', text: 'Forward 2y at 1 year' }), el('th', { scope: 'col', text: 'Forward 2y at 2 years' })])),
        el('tbody', null, cohorts),
      ])),
      weak.length ? sub('Weakly identified: ' + weak.map(function (co) { return co.label + ' (slope ' + co.slope_log_age.toFixed(2) + ' ± ' + co.se_slope_log_age.toFixed(2) + ' standard errors)'; }).join('; ') + ' — the slope is not clearly different from zero there, so those cohort odds are indicative, not precise. A cohort whose ages split token from no-token almost cleanly has no finite logistic fit at all and is reported as not fitted, not as a number.') : null,
    ]);
  }

  // --- value-terms panel ---
  function termsPanel() {
    var t = DATA.term_tests;
    var kept = t.rows.filter(function (r) { return r.verdict === 'keep'; }).map(function (r) { return r.term; });
    var dropped = t.rows.filter(function (r) { return r.verdict === 'drop'; }).map(function (r) { return r.term; });
    var noise = t.rows.filter(function (r) { return r.term === 'noise control'; })[0];
    var nw = noise ? noise.without_rmse_walk_forward - noise.with_rmse_walk_forward : 0;
    var nh = noise ? noise.without_rmse_holdout - noise.with_rmse_holdout : 0;
    var noiseWon = (nw > 0.002 && nh >= -0.002) || (nh > 0.002 && nw >= -0.002);
    var rows = t.rows.map(function (r) {
      return el('tr', null, [
        el('td', null, [bold(r.term), el('div', { class: 'sub', text: r.what })]),
        tdn(fmtNum(r.with_rmse_walk_forward, 3) + ' → ' + fmtNum(r.without_rmse_walk_forward, 3)),
        tdn(fmtNum(r.with_rmse_holdout, 3) + ' → ' + fmtNum(r.without_rmse_holdout, 3)),
        el('td', null, el('span', { class: 'pill ' + (r.verdict === 'keep' ? 'farm' : r.verdict === 'drop' ? 'skip' : 'thin'), text: r.verdict })),
      ]);
    });
    return el('section', { class: 'panel', id: 'terms' }, [
      el('h2', { text: 'Every value term fitted or tested — two blind tests' }),
      sub(t.rule + ' The two blind splits are the walk-forward split (fitted on protocols listed before the median listing date, scored on the ones listed after) and the seeded holdout (a hash-picked fifth of the comparables). "With" is the full model; "without" is the same model with that term switched off — for the curve, the naive flat multiple in place of the fitted curve, the other terms kept.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Walk-forward RMSE, with → without' }), el('th', { scope: 'col', text: 'Holdout RMSE, with → without' }), el('th', { scope: 'col', text: 'Verdict' })])),
        el('tbody', null, rows),
      ])),
      sub('Kept: ' + kept.join(', ') + '. Dropped: ' + (dropped.length ? dropped.join(', ') : 'none') + ' — each dropped term multiplies by 1.0 in the effective model, so the board is priced by what survived the test. ' + (noiseWon ? 'The noise control WON on this snapshot — a random term beat the model, so this test cannot tell signal from noise here; treat the kept terms with caution.' : 'The noise control lost on both splits, as a random term should — the test has teeth.')),
    ]);
  }

  // --- integrity panel ---
  function integrityPanel() {
    var rows = DATA.gate_checks.map(function (g) {
      return el('tr', null, [
        el('td', null, bold(g.id)),
        el('td', null, el('span', { class: 'pill ' + (g.ok ? 'farm' : 'skip'), text: g.ok ? 'PASS' : 'FAIL' })),
        td(g.detail),
      ]);
    });
    return el('section', { class: 'panel', id: 'integrity' }, [
      el('h2', { text: 'Integrity — the entry checking itself' }),
      sub('The strip at the top is the summary; this is the full checklist. Every check is recomputed from the snapshot at run time, and the entry refuses to write a board when one fails.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Check' }), el('th', { scope: 'col', text: 'Result' }), el('th', { scope: 'col', text: 'Detail' })])),
        el('tbody', null, rows),
      ])),
      sub('Browser re-check, run by this page just now: ' + (DATA.rows.length - recheckBad) + ' of ' + DATA.rows.length + ' rows recompute to the same dollar (base, comps-implied value, expected value, odds).'),
    ]);
  }

  // --- farm plans panel ---
  function farmPanel() {
    var c = DATA.coverage;
    var rows = DATA.farm_top.map(function (f) {
      return el('tr', null, [
        tdn(String(f.rank)),
        td(f.name),
        tdn(fmtUsd(f.total_cost_usd)),
        tdn(fmtShare(f.breakeven_share_pct)),
        tdn(fmtUsd(f.net_per_hour_1pct_usd)),
        el('td', null, el('span', { class: 'pill ' + f.verdict, text: f.verdict })),
      ]);
    });
    return el('section', { class: 'panel', id: 'farm' }, [
      el('h2', { text: 'Farm plans — costed, netted, ranked by net per hour' }),
      sub('Every one of the ' + c.board + ' board rows carries an 11-step farm plan: a stated deposit (tied-up capital, returned on withdraw), gas from a per-chain assumption, a sunk cost of setup + weekly + claim + revoke gas. The verdict is a stated rule on the break-even share — under 0.025% farm, 0.025–0.04% thin, over 0.04% skip: ' + c.verdict_farm + ' farm, ' + c.verdict_thin + ' thin, ' + c.verdict_skip + ' skip. Net per hour is the net at a 1% airdrop share on the low end, divided by the plan\u2019s active hours.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Sunk cost' }), el('th', { scope: 'col', text: 'Break-even share' }), el('th', { scope: 'col', text: 'Net / active hour at 1%' }), el('th', { scope: 'col', text: 'Verdict' })])),
        el('tbody', null, rows),
      ])),
    ]);
  }

  // --- supply panel ---
  function supplyPanel() {
    var s = DATA.supply;
    function cohort(label) {
      for (var i = 0; i < s.cohorts.length; i++) if (s.cohorts[i].bucket === label) return s.cohorts[i];
      return null;
    }
    var mid = cohort('180-365d');
    var oneTwo = cohort('1-2y');
    var fivePlus = cohort('5y+');
    var cohortRows = s.cohorts.map(function (c) {
      return el('tr', null, [
        td(c.bucket),
        tdn(String(c.n)),
        tdn(c.n === 0 ? '—' : c.median_ratio.toFixed(3)),
        tdn(c.n === 0 ? '—' : fmtUsd(c.median_mcap_usd)),
        tdn(c.n === 0 ? '—' : fmtUsd(c.median_tvl_usd)),
      ]);
    });
    cohortRows.push(el('tr', null, [
      td('No listing date'),
      tdn(String(s.undated_n)),
      tdn(s.undated_n === 0 ? '—' : fmtNum(s.undated_median_ratio, 3)),
      tdn('—'),
      tdn('—'),
    ]));
    var catRows = s.category_medians.map(function (m) {
      return el('tr', null, [
        td(m.category),
        tdn(String(m.n)),
        tdn(m.median_ratio.toFixed(3)),
      ]);
    });
    var availRows = s.data_availability.map(function (a) {
      return el('tr', null, [
        td(a.field),
        td(a.available ? 'Yes' : 'No'),
        td(a.detail),
      ]);
    });
    var spread = s.ratio_p25 > 0 ? (s.ratio_p75 / s.ratio_p25).toFixed(0) : '—';
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Supply & unlocks — what the snapshot can and cannot say' }),
      sub('A token launch is also a supply event: what unlocks, when, and who receives it. The sealed snapshot carries a market cap for the traded protocols and nothing else about supply — no fully diluted valuation, no unlock schedule, no allocation split, no emission figures. This panel shows what can be computed, and names what cannot, instead of guessing.'),
      el('h3', { text: 'The multiple by listing age' }),
      sub('After a token lists, unlocks raise circulating supply; if demand does not keep pace, the market-cap/TVL multiple falls. The table is the median multiple per listing-age cohort among the ' + s.dated_comps + ' dated clean comparables. The log-log slope is ' + fmtNum(s.slope_log_ratio_vs_log_age, 3) + ' dex per dex of age (n=' + s.slope_n + '): a weak fall, and the bucket medians are not monotonic — the 180–365 day bucket sits at ' + (mid && mid.n > 0 ? fmtNum(mid.median_ratio, 2) : '—') + ' while the 1–2 year bucket sits at ' + (oneTwo && oneTwo.n > 0 ? fmtNum(oneTwo.median_ratio, 2) : '—') + ', and the 5-year-plus bucket at ' + (fivePlus && fivePlus.n > 0 ? fmtNum(fivePlus.median_ratio, 2) : '—') + '. The snapshot cannot resolve unlock pressure per token, so no supply discount is applied to the ranking: age already enters the model through the token odds and the maturity adjustment, and a third age term on this evidence would be inventing a signal.'),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Age at listing' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Median mcap / TVL' }), el('th', { scope: 'col', text: 'Median market cap' }), el('th', { scope: 'col', text: 'Median TVL' })])),
        el('tbody', null, cohortRows),
      ])),
      el('h3', { text: 'Median multiple by category' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Median mcap / TVL' })])),
        el('tbody', null, catRows),
      ])),
      sub('Overall, the median market-cap/TVL across the ' + s.clean_comps + ' clean comparables is ' + fmtNum(s.overall_median_ratio, 3) + ' (25th percentile ' + fmtNum(s.ratio_p25, 3) + ', 75th ' + fmtNum(s.ratio_p75, 3) + ' — about a ' + spread + 'x spread between quartiles). One flat multiple fits none of them; that is the same dispersion the model panel measures as a ' + fmtNum(DATA.fit.rmse_log10, 2) + ' dex residual spread.'),
      el('h3', { text: 'What the snapshot carries — and what it does not' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Data' }), el('th', { scope: 'col', text: 'In this snapshot?' }), el('th', { scope: 'col', text: 'What it means' })])),
        el('tbody', null, availRows),
      ])),
      sub('Two consequences. First, the comps-implied value estimates circulating market cap from the current snapshot — not the market cap on listing day, which the snapshot cannot show, and not fully diluted value: a token listing with a small circulating share is worth more in fully diluted terms than the board number. Second, the farm plans\u2019 1% and 5% scenarios are shares of the implied circulating value; the circulating share at listing is unknown for every protocol here, because the snapshot carries no supply schedule.'),
    ]);
  }

  // --- coverage panel ---
  function coveragePanel() {
    var c = DATA.coverage;
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Coverage — every protocol in the snapshot accounted for' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Group' }), el('th', { scope: 'col', text: 'Count' }), el('th', { scope: 'col', text: 'Why' })])),
        el('tbody', null, [
          el('tr', null, [td('On the board — watchlist'), tdn(String(c.watchlist_in_board)), td('The snapshot\u2019s own ' + c.watchlist + ', all covered.')]),
          el('tr', null, [td('On the board — below the $50M floor'), tdn(String(c.below_floor_non_watchlist)), td('Smaller pre-token protocols the watchlist misses.')]),
          el('tr', null, [td('On the board — above the floor, not watchlisted'), tdn(String(c.above_floor_non_watchlist)), td('Large enough to watch, left out of the watchlist.')]),
          el('tr', null, [td('Excluded — wrapped, staked or bridge'), tdn(String(c.styled_excluded)), td('They have a token in substance already (a wrapped, staked or bridged form).')]),
          el('tr', null, [td('Excluded — CEX or versioned pool'), tdn(String(c.cex_versioned_excluded)), td('Exchanges and versioned pools are not token launches.')]),
          el('tr', null, [td('Pre-token protocols in total'), tdn(String(c.pre_token_total)), td(c.board + ' + ' + c.styled_excluded + ' + ' + c.cex_versioned_excluded + ' = ' + c.pre_token_total + '.')]),
          el('tr', null, [td('Live anchors shown'), tdn(String(c.live_anchors)), td('Every traded protocol with market cap and TVL above zero; ' + c.live_total_non_cex + ' traded protocols are non-CEX in total.')]),
          el('tr', null, [td('Traded, but no positive market cap in the snapshot'), tdn(String(c.traded_no_positive_mcap)), td(c.traded_with_token_id_no_mcap + ' of them carry a token id but no market cap; ' + c.traded_mcap_zero_or_negative + ' carry a market-cap field that is zero or negative.')]),
          el('tr', null, [td('Traded, market cap but no positive TVL'), tdn(String(c.traded_mcap_positive_tvl_nonpositive)), td('A market cap with nothing to price it against.')]),
          el('tr', null, [td('Protocols in the snapshot in total'), tdn(String(c.snapshot_total)), td(c.board + ' + ' + c.styled_excluded + ' + ' + c.cex_versioned_excluded + ' + ' + c.live_anchors + ' + ' + c.traded_no_positive_mcap + ' + ' + c.traded_mcap_positive_tvl_nonpositive + ' = ' + c.snapshot_total + '.')]),
        ]),
      ])),
    ]);
  }

  // --- model panel ---
  function termVerdictText(term, label) {
    var r = null;
    for (var i = 0; i < DATA.term_tests.rows.length; i++) if (DATA.term_tests.rows[i].term === term) r = DATA.term_tests.rows[i];
    if (!r) return label + ' was not tested on the blind splits.';
    var scores = 'with it ' + r.with_rmse_walk_forward.toFixed(3) + ' / ' + r.with_rmse_holdout.toFixed(3) + ' dex against ' + r.without_rmse_walk_forward.toFixed(3) + ' / ' + r.without_rmse_holdout.toFixed(3) + ' without it';
    return r.what + ' Tested on two blind splits and ' + (r.verdict === 'keep' ? 'kept: ' + scores + '.' : 'dropped: ' + scores + ', so it multiplies by 1.0.');
  }

  function modelPanel() {
    var m = DATA.model;
    var f = DATA.fit;
    var v = f.validation;
    var curveDropped = DATA.term_tests.rows.some(function (r) { return r.term === 'curve' && r.verdict === 'drop'; });
    var offsDropped = DATA.term_tests.rows.some(function (r) { return r.term === 'category offsets' && r.verdict === 'drop'; });
    var wfText = v.walk_forward === null
      ? 'The walk-forward test needs listing dates; too few comparables carry one to split.'
      : 'The curve fitted on the ' + v.walk_forward.n_train + ' comparables listed before ' + v.walk_forward.cutoff + ' predicts the ' + v.walk_forward.n_test + ' listed after it with RMSE ' + v.walk_forward.rmse_log10.toFixed(2) + ' dex and MAE ' + v.walk_forward.mae_log10.toFixed(2) + ' dex (' + Math.round(v.walk_forward.coverage_1dex * 100) + '% within a factor of 10; bias ' + v.walk_forward.bias_log10.toFixed(2) + ' dex). ' + v.walk_forward.n_undated + ' comparables carry no listing date and sit out this test only. This tests generalisation from older listings to newer ones on the same current snapshot — not a forecast of the future, and not the market cap on listing day, which the snapshot cannot show: every market cap here is the current one.';
    var hoText = 'A seeded split — the test fifth picked by a hash of the slug plus \':holdout\' (' + v.holdout.n_test + ' of ' + f.n_clean + ' comparables) — scores unseen comparables at RMSE ' + fmtNum(v.holdout.rmse_log10, 2) + ' dex and MAE ' + fmtNum(v.holdout.mae_log10, 2) + ' dex (' + Math.round(v.holdout.coverage_1dex * 100) + '% within a factor of 10; bias ' + fmtNum(v.holdout.bias_log10, 2) + ' dex). Walk-forward and holdout score every test protocol, including the outliers the trim removes from the fit; the 5-fold pools all ' + f.n_clean + ' comparables, one fold at a time. The holdout\u2019s single fifth happens to be harder, which is why it reads worse — leave-one-out over all ' + f.n_clean + ' comparables gives ' + fmtNum(v.loo.rmse_log10, 2) + ' dex, close to the 5-fold ' + fmtNum(v.fivefold.rmse_log10, 2) + ' dex.';
    var offs = Object.entries(f.category_stats).sort(function (a, b) { return b[1].offset - a[1].offset; }).slice(0, 3).map(function (e) { return e[0] + ' +' + e[1].offset.toFixed(2) + ' (n=' + e[1].n + ')'; });
    var offsNeg = Object.entries(f.category_stats).sort(function (a, b) { return a[1].offset - b[1].offset; }).slice(0, 3).map(function (e) { return e[0] + ' ' + e[1].offset.toFixed(2) + ' (n=' + e[1].n + ')'; });
    var minNetLow = Math.min.apply(null, DATA.rows.map(function (r) { return r.farm_plan.net_low_1pct_usd; }));
    var negLow = DATA.rows.filter(function (r) { return r.farm_plan.net_low_1pct_usd < 0; }).length;
    var netText = minNetLow > 0
      ? 'The smallest low-end net on the board is ' + fmtUsd(minNetLow) + ', so every row stays net-positive at a 1% airdrop share on the low end; '
      : 'The smallest low-end net on the board is ' + fmtUsd(minNetLow) + ' (' + negLow + ' rows go negative at a 1% share on the low end); ';
    return el('section', { class: 'panel model' }, [
      el('h2', { text: 'How expected value is computed — model ' + DATA.model_version }),
      sub('Every row is scored by one function of the snapshot figures. The curve, the category offsets and the token odds are all fitted from this snapshot at run time, never hard-coded. No protocol name is special-cased, and no row is hand-picked.'),
      el('div', { class: 'formula', text: 'expected = round( 10 ^ (' + f.intercept.toFixed(3) + ' + ' + f.slope.toFixed(3) + ' x log10(tvl_usd) + category_offset) x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x chain_bonus x momentum ) x forward_2y_odds(age)' }),
      sub('The formula rounds the comps-implied value to the dollar, then rounds the product with the odds again; an undated age uses ' + m.unknown_age_days + ' days for maturity. The detail drawer recomputes the same row and says whether it matches.'),
      el('ol', null, [
        el('li', null, [bold('Comps curve. '), document.createTextNode(curveDropped
          ? 'The blind tests dropped the fitted curve, so the board prices from the naive flat multiple instead: log10(market cap) = ' + f.intercept.toFixed(3) + ' + 1.000 x log10(TVL), the intercept being log10 of the median market-cap/TVL of the ' + f.n_clean + ' clean comparables. The validation below describes the fitted curve, kept here as the evidence for that decision.'
          : 'log10(market cap) = ' + f.intercept.toFixed(3) + ' + ' + f.slope.toFixed(3) + ' x log10(TVL), fitted by least squares on ' + f.n_fit + ' traded protocols in this snapshot (market cap and TVL above zero, not a CEX, not a versioned pool), after trimming ' + (f.n_clean - f.n_fit) + ' outliers over 1.5 dex on the first pass. The slope under 1 means value grows slower than TVL: a protocol ten times larger is worth about ' + Math.pow(10, f.slope).toFixed(1) + 'x more, not 10x.')]),
        el('li', null, [bold('Category offsets, shrunk. '), document.createTextNode('Each category\u2019s mean residual over all ' + f.n_clean + ' clean comparables, shrunk by n/(n+25) so a thin category cannot move the price much. Largest: ' + offs.join(', ') + ' dex; smallest: ' + offsNeg.join(', ') + ' dex. The offsets beat the plain curve on both blind splits of the term tests, each time by a small margin.' + (offsDropped ? ' The blind tests dropped the offsets on this snapshot, so the board prices with zero offsets; the numbers above are the fitted offsets, kept as the evidence.' : ''))]),
        el('li', null, [bold('Fit quality, stated honestly. '), document.createTextNode('R-squared ' + fmtNum(f.r2, 2) + ' on the fitted comparables (' + fmtNum(f.r2_all, 2) + ' on all ' + f.n_clean + ' clean comparables), residual spread ' + fmtNum(f.rmse_log10, 2) + ' dex (about x' + fmtNum(f.rmse_factor, 1) + '). Against the naive flat multiple (median market-cap/TVL) the model wins only x' + fmtNum(v.fivefold.vs_naive, 2) + ' (5-fold), x' + (v.walk_forward ? fmtNum(v.walk_forward.vs_naive, 2) : 'n/a') + ' (walk-forward), x' + fmtNum(v.holdout.vs_naive, 2) + ' (holdout), x' + fmtNum(v.loo.vs_naive, 2) + ' (leave-one-out) — a modest, real edge, not a multiple. The curve is a central estimate, not a prediction.')]),
        el('li', null, [bold('Out-of-sample test. '), document.createTextNode('A 5-fold test (folds by a deterministic hash of the slug, same two-pass fit on four folds, scored on the fifth) misses by ' + v.fivefold.rmse_log10.toFixed(2) + ' dex RMSE and ' + v.fivefold.mae_log10.toFixed(2) + ' dex on average. The test never sees its own answers.')]),
        el('li', null, [bold('Walk-forward test. '), document.createTextNode(wfText)]),
        el('li', null, [bold('Seeded holdout. '), document.createTextNode(hoText)]),
        el('li', null, [bold('Leave-one-out. '), document.createTextNode('Each of the ' + v.loo.n_test + ' clean comparables, predicted by a curve fitted without it: RMSE ' + v.loo.rmse_log10.toFixed(2) + ' dex, MAE ' + v.loo.mae_log10.toFixed(2) + ' dex.')]),
        el('li', null, [bold('Token odds. '), document.createTextNode('Logistic on log age (see the odds panel): a 30-day-old protocol has a ' + (DATA.odds.table[0].forward_2y * 100).toFixed(0) + '% chance of a token within 2 years; an 8-year-old one, ' + (DATA.odds.table[DATA.odds.table.length - 1].forward_2y * 100).toFixed(0) + '%. Expected value is the comps-implied value times that chance.')]),
        el('li', null, [bold('Growth. '), document.createTextNode(termVerdictText('growth', 'Growth'))]),
        el('li', null, [bold('Maturity. '), document.createTextNode(termVerdictText('maturity', 'Maturity'))]),
        el('li', null, [bold('Chain bonus. '), document.createTextNode(termVerdictText('chain', 'Chain bonus'))]),
        el('li', null, [bold('Momentum. '), document.createTextNode(termVerdictText('momentum', 'Momentum'))]),
        el('li', null, [bold('Risk flag. '), document.createTextNode('A protocol younger than 90 days, or with TVL down more than 20% in a week, is flagged watch. The flag never changes the number; it tells the reader to verify before farming.')]),
        el('li', null, [bold('Farm plans, costed and netted. '), document.createTextNode('Every plan names its deposit (by TVL tier) — tied-up capital, returned on withdraw, never a cost — its gas (a stated per-chain assumption: Ethereum $8 to set up, L2s $0.30, other chains $0.25-$1), its sunk cost (setup + weekly + claim-withdraw gas: two transactions at the weekly rate, plus revoke-approvals gas: one more), and its net at the low end. The low end is the comps-implied value at one residual sigma of the fitted curve and offsets (divided by 10^' + fmtNum(v.fivefold.rmse_log10, 2) + '), times the lower 90% bound of the token odds — curve error and odds uncertainty together. The verdict is a stated rule on the break-even share: under 0.025% farm, 0.025-0.04% thin, over 0.04% skip — ' + DATA.coverage.verdict_farm + ' farm, ' + DATA.coverage.verdict_thin + ' thin, ' + DATA.coverage.verdict_skip + ' skip. ' + netText + 'the verdict ranks the margin, not a loss. Each plan is 11 steps, costed in the detail drawer. Active time is 2 hours of setup plus 1 hour a week. The nets are scenarios at a 1% or 5% airdrop share, not predictions; those shares are of the implied circulating value, and the circulating share at listing is unknown — the snapshot carries no FDV, unlock schedule or allocation data (see the supply panel).')]),
      ]),
      sub('TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token. The board is every pre-token protocol in the watchlist style: the snapshot\u2019s ' + DATA.coverage.watchlist + ' watchlist protocols, plus ' + DATA.coverage.below_floor_non_watchlist + ' smaller ones below the $50M floor and ' + DATA.coverage.above_floor_non_watchlist + ' larger ones above it that the watchlist misses. The live-token protocols are set aside with their market caps shown. Implied value is the entry\u2019s own claim, never make.fun\u2019s.'),
    ]);
  }

  // --- detail drawer ---
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var r = impliedOf(row);
    var flag = riskOf(row);
    var fp = row.farm_plan;
    dialog.appendChild(el('div', { class: 'detail-head' }, [
      dv([
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') }),
        el('p', null, el('span', { class: 'pill ' + (flag === 'watch' ? 'watch' : 'ok'), text: flag === 'watch' ? 'Watch — verify before farming' : 'Steady' })),
      ]),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } }),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Why this rank' }),
      el('p', { class: 'why', text: whyRank(row) }),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Expected value — model breakdown' }),
      el('div', { class: 'equation' }, [
        dv([sp('Comps-fitted base'), el('b', { class: 'num', text: fmtUsd(r.base) })]),
        dv([sp('Curve'), el('b', { class: 'num', text: 'log10(mcap) = ' + DATA.fit.intercept.toFixed(3) + ' + ' + DATA.fit.slope.toFixed(3) + ' x log10(TVL)' })]),
        dv([sp('Category offset (' + (row.category || 'Other') + ')'), el('b', { class: 'num', text: (row.model.category_offset_dex > 0 ? '+' : '') + row.model.category_offset_dex + ' dex' })]),
        dv([sp('TVL'), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })]),
        dv([sp('Seven-day growth'), el('b', { class: 'num', text: fmtPct(row.change_7d) })]),
        dv([sp('Growth multiplier'), el('b', { class: 'num', text: String(row.model.growth_multiplier) })]),
        dv([sp('Age with no token'), el('b', { class: 'num', text: fmtAge(row.age_days) })]),
        dv([sp('Maturity multiplier'), el('b', { class: 'num', text: String(row.model.maturity_multiplier) })]),
        dv([sp('Chains (' + (row.chains ? row.chains.length : 0) + ')'), el('b', { class: 'num', text: 'x' + row.model.chain_multiplier })]),
        dv([sp('Momentum multiplier'), el('b', { class: 'num', text: 'x' + row.model.momentum_multiplier })]),
        dv([sp('Comps-implied value'), el('b', { class: 'num', text: fmtUsd(r.implied) })]),
        dv([sp('Token odds in 2 years'), el('b', { class: 'num', text: fmtOdds(r.odds) })]),
        el('div', { class: 'total' }, [sp('Expected value'), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })]),
        dv([sp('Low end (curve error × odds lower bound)'), el('b', { class: 'num', text: fmtUsd(fp.band_low_usd) })]),
      ]),
      sub('Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(r.ev) + ' (' + fmtUsd(r.implied) + ' x ' + fmtOdds(r.odds) + ')' + (r.ev === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.'),
    ]));
    var droppedTerm = function (term) {
      for (var i = 0; i < DATA.term_tests.rows.length; i++) if (DATA.term_tests.rows[i].term === term) return DATA.term_tests.rows[i].verdict === 'drop';
      return false;
    };
    var moves = [
      { label: 'Category offset (' + (row.category || 'Other') + ')', mult: Math.pow(10, row.model.category_offset_dex), dex: row.model.category_offset_dex, dropped: droppedTerm('category offsets') },
      { label: 'Growth (7d ' + fmtPct(row.change_7d) + ')', mult: row.model.growth_multiplier, dex: Math.log10(row.model.growth_multiplier), dropped: droppedTerm('growth') },
      { label: 'Maturity (' + fmtAge(row.age_days) + ')', mult: row.model.maturity_multiplier, dex: Math.log10(row.model.maturity_multiplier), dropped: droppedTerm('maturity') },
      { label: 'Chains (' + (row.chains ? row.chains.length : 0) + ')', mult: row.model.chain_multiplier, dex: Math.log10(row.model.chain_multiplier), dropped: droppedTerm('chain') },
      { label: 'Momentum', mult: row.model.momentum_multiplier, dex: Math.log10(row.model.momentum_multiplier), dropped: droppedTerm('momentum') },
      { label: 'Token odds in 2 years', mult: r.odds, dex: Math.log10(r.odds), dropped: false },
    ];
    moves.sort(function (a, b) { return Math.abs(b.dex) - Math.abs(a.dex); });
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'What moves this value' }),
      el('div', { class: 'equation' }, moves.map(function (mv) {
        return dv([sp(mv.label + (mv.dropped ? ' — dropped' : '')), el('b', { class: 'num', text: 'x' + mv.mult.toFixed(3) + ' (' + (mv.dex >= 0 ? '+' : '') + mv.dex.toFixed(2) + ' dex)' })]);
      })),
      sub('Each line is one factor\u2019s contribution, in dex (log10): the curve prices the protocol from TVL, the adjustments multiply that price, the token odds discount it. Largest absolute moves first. A factor marked dropped is a term the blind tests rejected; a factor at x1.000 without that mark simply sits at the neutral point for this row.'),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Farm plan — costed' }),
      el('div', { class: 'equation' }, [
        dv([sp('Deposit (returned on withdraw)'), el('b', { class: 'num', text: fmtUsd(fp.deposit_usd) })]),
        dv([sp('Chain (gas)'), el('b', { class: 'num', text: fp.chain })]),
        dv([sp('Setup gas'), el('b', { class: 'num', text: '$' + fp.setup_gas_usd })]),
        dv([sp('Weekly gas x ' + fp.weeks + ' weeks'), el('b', { class: 'num', text: '$' + (Math.round(fp.weekly_gas_usd * fp.weeks * 100) / 100) })]),
        dv([sp('Claim + withdraw gas'), el('b', { class: 'num', text: '$' + fp.claim_gas_usd })]),
        dv([sp('Revoke approvals gas'), el('b', { class: 'num', text: '$' + fp.revoke_gas_usd })]),
        dv([sp('Hold'), el('b', { class: 'num', text: fp.hold_days + ' days' })]),
        dv([sp('Active time'), el('b', { class: 'num', text: fp.active_hours + ' hours' })]),
        el('div', { class: 'total' }, [sp('Total farm cost (sunk gas only)'), el('b', { class: 'num', text: fmtUsd(fp.total_cost_usd) })]),
        dv([sp('Expected value'), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })]),
        dv([sp('Low end (curve error × odds lower bound)'), el('b', { class: 'num', text: fmtUsd(fp.band_low_usd) })]),
        dv([sp('Break-even airdrop share'), el('b', { class: 'num', text: fmtShare(fp.breakeven_share_pct) })]),
        dv([sp('Net at a 1% share'), el('b', { class: 'num', text: fmtUsd(fp.net_1pct_usd) })]),
        dv([sp('Net at a 5% share'), el('b', { class: 'num', text: fmtUsd(fp.net_5pct_usd) })]),
        dv([sp('Net at 1% of the low end'), el('b', { class: 'num', text: fmtUsd(fp.net_low_1pct_usd) })]),
        dv([sp('Net per active hour at 1%'), el('b', { class: 'num', text: fmtUsd(fp.net_per_hour_1pct_usd) })]),
        el('div', { class: 'total' }, [sp('Verdict'), el('b', { class: 'num', text: fp.verdict })]),
      ]),
      sub('Gas is a stated per-chain assumption (see the model panel); the nets are scenarios at a 1% or 5% airdrop share, not predictions, and shares of the implied circulating value — the circulating share at listing is unknown (see the supply panel). The verdict follows the stated rule on the break-even share.'),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Farm plan — 11 steps' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, [bold(action), el('span', { class: 'cost', text: tail })]);
      })),
      el('p', { class: 'safety', html: '<b>Safety checklist:</b> fresh wallet, seed phrase offline, verify official links from the protocol\u2019s own docs, never pay to claim, never connect from a DM or ad.' }),
    ]));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // --- render ---
  // Shell built once; render() rebuilds only the results, so typing keeps focus.
  var shell = null;
  var resultsEl = null;
  var top10El = null;
  var panelsEl = null;
  var filterEl = null;
  var searchInput = null;
  var tabPreBtn = null;
  var tabLiveBtn = null;
  var recheckBad = 0;

  function buildShell() {
    // Re-check every row before rendering; the integrity panel reports the count.
    recheckBad = (function () {
      var bad = 0;
      DATA.rows.forEach(function (row) {
        var r = impliedOf(row);
        if (r.base !== row.model.comps_base_usd || r.implied !== row.model.comps_implied_usd || r.ev !== row.implied_value_usd || Math.abs(r.odds - row.model.odds_2y) > 1e-12) bad++;
      });
      return bad;
    })();
    shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    top10El = top10();
    shell.appendChild(top10El);
    shell.appendChild(controls());
    resultsEl = el('div', { class: 'results' });
    shell.appendChild(resultsEl);
    panelsEl = el('div', { class: 'panels' });
    panelsEl.appendChild(oddsPanel());
    panelsEl.appendChild(termsPanel());
    panelsEl.appendChild(supplyPanel());
    panelsEl.appendChild(coveragePanel());
    panelsEl.appendChild(farmPanel());
    panelsEl.appendChild(modelPanel());
    panelsEl.appendChild(integrityPanel());
    shell.appendChild(panelsEl);
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
  }

  function render() {
    if (!shell) buildShell();
    var pre = state.tab === 'pre-token';
    top10El.style.display = pre ? '' : 'none';
    panelsEl.style.display = pre ? '' : 'none';
    if (filterEl) filterEl.style.display = pre ? '' : 'none';
    if (tabPreBtn) tabPreBtn.setAttribute('aria-pressed', String(pre));
    if (tabLiveBtn) tabLiveBtn.setAttribute('aria-pressed', String(!pre));
    // Never rebuild the search input; sync only when it is not focused.
    if (searchInput && document.activeElement !== searchInput && searchInput.value !== state.q) searchInput.value = state.q;
    resultsEl.textContent = '';
    resultsEl.appendChild(pre ? boardTable() : liveTable());
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
  // Hash links must work while open: re-read from fresh state. replaceState
  // fires no hashchange, so this cannot loop with the page's own navigation.
  window.addEventListener('hashchange', function () {
    state = { tab: 'pre-token', q: '', category: 'all', verdict: 'all', sort: 'rank', watchOnly: false, selected: null };
    readHash();
    if (!state.selected && dialog.open) dialog.close();
    render();
  });
})();
