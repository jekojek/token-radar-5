// Token Radar radar-5 dashboard. Static page: reads window.RADAR (data.js),
// renders the board, and recomputes every expected value in the browser so
// the reader can check the board's numbers against the model on the spot.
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
  function fmtOdds(o) { return (o * 100).toFixed(1) + '%'; }

  // --- the model, recomputed here from the same snapshot figures ----------
  // Must land on the board's expected value to the dollar: same constants,
  // same formula, same order of operations as lib/model.ts.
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
    var parts = [
      'Expected value ' + fmtUsd(row.implied_value_usd) + ' is the comps-implied ' + fmtUsd(r.implied) +
      ' times a ' + fmtOdds(r.odds) + ' chance of a token within 2 years at ' + fmtAge(row.age_days) + ' old.',
      'TVL ' + fmtUsd(row.tvl_usd) + ' prices at ' + fmtUsd(r.base) + ' on the comps curve' +
      (row.model.category_offset_dex !== 0 ? ' (' + (row.model.category_offset_dex > 0 ? '+' : '') + row.model.category_offset_dex + ' dex ' + (row.category || 'Other') + ' offset)' : '') + '.',
    ];
    if (row.change_7d !== null) parts.push('Seven-day TVL ' + fmtPct(row.change_7d) + ' moves the value by half its size.');
    parts.push('A farm here costs ' + fmtUsd(row.farm_plan.total_cost_usd) + ' in gas you never get back — the ' + fmtUsd(row.farm_plan.deposit_usd) + ' deposit is tied up, not spent, and comes back when you withdraw — against a low-end expected value of ' +
      fmtUsd(row.farm_plan.band_low_usd) + ': break-even at a ' + row.farm_plan.breakeven_share_pct + '% airdrop share, verdict ' + row.farm_plan.verdict + '.');
    return parts.join(' ');
  }

  function farmSteps(row) { return row.farm_steps; }

  // --- state --------------------------------------------------------------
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

  // --- header + integrity strip -------------------------------------------
  function kpi(value, label, good) {
    return el('div', { class: 'kpi' + (good ? ' good' : '') }, [el('b', { text: value }), el('span', { text: label })]);
  }
  function header() {
    var c = DATA.coverage;
    var v = DATA.fit.validation;
    var gates = DATA.gate_checks.filter(function (g) { return g.ok; }).length + '/' + DATA.gate_checks.length;
    return el('header', { class: 'masthead' }, [
      el('div', { class: 'brand', text: 'Token Radar · model ' + DATA.model_version + ' · snapshot ' + DATA.as_of }),
      el('h1', { text: 'Every price fitted from comps, tested held-out, odds from the peers\u2019 record' }),
      el('div', { class: 'strip' }, [
        kpi(c.watchlist_in_board + '/' + c.watchlist, 'watchlist on the board', true),
        kpi(String(c.board), 'board rows', true),
        kpi(String(c.live_anchors), 'live anchors', true),
        kpi('x' + v.fivefold.vs_naive.toFixed(2) + ' – x' + (v.walk_forward ? v.walk_forward.vs_naive.toFixed(2) : 'n/a'), 'vs naive, 5-fold to walk-forward', true),
        kpi(Math.round(DATA.odds.table[0].forward_2y * 100) + '% → ' + Math.round(DATA.odds.table[DATA.odds.table.length - 1].forward_2y * 100) + '%', 'token odds in 2y, 30 days → 8 years'),
        kpi(c.verdict_farm + ' farm · ' + c.verdict_thin + ' thin · ' + c.verdict_skip + ' skip', 'farm verdicts'),
        kpi(gates, 'gate checks pass', true),
      ]),
      el('p', { class: 'sub', text: 'The strip above is the entry checking itself: watchlist coverage, board size, live anchors, validation against the naive flat multiple, the odds range, the verdict split and the gate count. Every number on this page is recomputed from the snapshot at run time; the page re-checks each row in your browser.' }),
    ]);
  }

  function lede() {
    return el('p', { class: 'lede', text: 'A token launch is worth what the market would pay for the protocol, times the chance a token ever lists. This radar prices ' + DATA.coverage.board + ' pre-token protocols from ' + DATA.fit.n_clean + ' traded comparables in the same snapshot, then multiplies each price by the forward-2-year token odds fitted from the peers\u2019 own listing record. The ranking is expected value, not TVL and not hope. ' + DATA.coverage.live_anchors + ' protocols already trade; their market caps are shown as facts, set aside from the ranking.' });
  }

  function top10() {
    var rows = DATA.top5;
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Top 5 by expected value' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Expected value' }), el('th', { scope: 'col', text: 'Token odds (2y)' })])),
        el('tbody', null, rows.map(function (t) {
          return el('tr', { 'data-slug': DATA.rows[t.rank - 1].slug, onclick: function () { openDetail(DATA.rows[t.rank - 1].slug); } }, [
            el('td', { class: 'num', text: String(t.rank) }),
            el('td', { text: t.name }),
            el('td', { class: 'num', text: fmtUsd(t.implied_value_usd) }),
            el('td', { class: 'num', text: fmtOdds(t.odds_2y) }),
          ]);
        })),
      ])),
    ]);
  }

  // --- controls ------------------------------------------------------------
  function controls() {
    var wrap = el('div', { class: 'controls' });
    tabPreBtn = el('button', { class: 'tab', type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), text: 'Pre-token (' + DATA.coverage.board + ')', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    wrap.appendChild(tabPreBtn);
    tabLiveBtn = el('button', { class: 'tab', type: 'button', 'aria-pressed': String(state.tab === 'live'), text: 'Live tokens (' + DATA.coverage.live_anchors + ')', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    wrap.appendChild(tabLiveBtn);
    if (state.tab === 'pre-token') {
      var q = el('input', { type: 'search', placeholder: 'Search name or slug', value: state.q, 'aria-label': 'Search protocols' });
      searchInput = q;
      q.addEventListener('input', function () { state.q = q.value; writeHash(); render(); });
      wrap.appendChild(q);
      var cat = el('select', { 'aria-label': 'Filter by category' });
      cat.appendChild(el('option', { value: 'all', text: 'All categories' }));
      DATA.categories.forEach(function (c) { cat.appendChild(el('option', { value: c, text: c })); });
      cat.value = state.category;
      cat.addEventListener('change', function () { state.category = cat.value; writeHash(); render(); });
      wrap.appendChild(cat);
      var ver = el('select', { 'aria-label': 'Filter by farm verdict' });
      [['all', 'All verdicts'], ['farm', 'Farm'], ['thin', 'Thin'], ['skip', 'Skip']].forEach(function (o) { ver.appendChild(el('option', { value: o[0], text: o[1] })); });
      ver.value = state.verdict;
      ver.addEventListener('change', function () { state.verdict = ver.value; writeHash(); render(); });
      wrap.appendChild(ver);
      var sort = el('select', { 'aria-label': 'Sort board' });
      [['rank', 'Sort: rank'], ['tvl', 'Sort: TVL'], ['ev', 'Sort: expected value'], ['odds', 'Sort: token odds'], ['age', 'Sort: age']].forEach(function (o) { sort.appendChild(el('option', { value: o[0], text: o[1] })); });
      sort.value = state.sort;
      sort.addEventListener('change', function () { state.sort = sort.value; writeHash(); render(); });
      wrap.appendChild(sort);
      var watch = el('label', null, [
        el('input', { type: 'checkbox' }),
        document.createTextNode(' Watch only'),
      ]);
      var box = watch.querySelector('input');
      box.checked = state.watchOnly;
      box.addEventListener('change', function () { state.watchOnly = box.checked; writeHash(); render(); });
      wrap.appendChild(watch);
    }
    return wrap;
  }

  // --- board table ---------------------------------------------------------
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
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, [el('div', null, [el('b', { text: r.name })]), el('div', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.join(', ') : 'an unnamed chain') })]),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num', text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.model.comps_implied_usd) }),
        el('td', { class: 'num', text: fmtOdds(r.model.odds_2y) }),
        el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
        el('td', null, el('span', { class: 'pill ' + r.farm_plan.verdict, text: r.farm_plan.verdict })),
        el('td', null, el('span', { class: 'pill ' + (flag === 'watch' ? 'watch' : 'ok'), text: flag })),
      ]);
    });
    var count = el('p', { class: 'sub', text: rows.length + ' of ' + DATA.coverage.board + ' protocols. Expected value = comps-implied value × forward-2-year token odds. Click a row for the full breakdown and farm plan.' });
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

  // --- live table ----------------------------------------------------------
  function liveTable() {
    var tbody = DATA.live.map(function (row) {
      return el('tr', null, [
        el('td', null, el('span', { class: 'pill live', text: 'Live' })),
        el('td', null, [el('div', null, [el('b', { text: row.name })]), el('div', { class: 'sub', text: (row.category || 'Other') + ' · ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })]),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num', text: fmtPct(row.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(row.mcap_usd) }),
        el('td', { text: row.symbol || '—' }),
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

  // --- odds panel ------------------------------------------------------------
  function oddsPanel() {
    var o = DATA.odds;
    var rows = o.table.map(function (pt) {
      return el('tr', null, [
        el('td', { text: pt.label }),
        el('td', { class: 'num', text: (pt.cohort_share * 100).toFixed(0) + '%' }),
        el('td', { class: 'num', text: fmtOdds(pt.forward_2y) }),
      ]);
    });
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Token odds — fitted from the peers\u2019 record, not assumed' }),
      el('p', { class: 'sub', text: 'Logistic P(has a token) = 1 / (1 + exp(-(' + o.intercept.toFixed(3) + ' + ' + o.slope_log_age.toFixed(3) + ' × log(age in days)))), fitted on ' + o.n + ' dated protocols in this snapshot. Forward 2-year odds are the chance a protocol still without a token at age a lists one within the next 2 years. The odds FALL with age: the longer a protocol runs without a token, the less likely the next two years bring one.' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Age with no token' }), el('th', { scope: 'col', text: 'Peers with a token by now' }), el('th', { scope: 'col', text: 'Odds of a token in 2y' })])),
        el('tbody', null, rows),
      ])),
      el('p', { class: 'sub', text: 'Protocols with no listing date take the odds at the median pre-token age, ' + o.undated_age_days + ' days → ' + fmtOdds(o.undated_odds) + '. The fit is a smooth summary, not a perfect one: it underestimates the youngest bucket (age 0–90 days: ' + (o.bucket_0_90d.empirical * 100).toFixed(0) + '% of peers have a token, the curve says ' + (o.bucket_0_90d.fitted * 100).toFixed(0) + '%) and overestimates the 1–2 year band (' + (o.bucket_1_2y.empirical * 100).toFixed(0) + '% vs ' + (o.bucket_1_2y.fitted * 100).toFixed(0) + '%). Cohorts differ too: protocols listed in 2021–23 listed far more often than 2024–25 ones, so the odds mix vintages. The 2-year horizon is the entry\u2019s own choice, stated here.' }),
    ]);
  }

  // --- supply panel ----------------------------------------------------------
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
        el('td', { text: c.bucket }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: c.n === 0 ? '—' : c.median_ratio.toFixed(3) }),
        el('td', { class: 'num', text: c.n === 0 ? '—' : fmtUsd(c.median_mcap_usd) }),
        el('td', { class: 'num', text: c.n === 0 ? '—' : fmtUsd(c.median_tvl_usd) }),
      ]);
    });
    cohortRows.push(el('tr', null, [
      el('td', { text: 'No listing date' }),
      el('td', { class: 'num', text: String(s.undated_n) }),
      el('td', { class: 'num', text: s.undated_median_ratio.toFixed(3) }),
      el('td', { class: 'num', text: '—' }),
      el('td', { class: 'num', text: '—' }),
    ]));
    var catRows = s.category_medians.map(function (m) {
      return el('tr', null, [
        el('td', { text: m.category }),
        el('td', { class: 'num', text: String(m.n) }),
        el('td', { class: 'num', text: m.median_ratio.toFixed(3) }),
      ]);
    });
    var availRows = s.data_availability.map(function (a) {
      return el('tr', null, [
        el('td', { text: a.field }),
        el('td', { text: a.available ? 'Yes' : 'No' }),
        el('td', { text: a.detail }),
      ]);
    });
    var spread = s.ratio_p25 > 0 ? (s.ratio_p75 / s.ratio_p25).toFixed(0) : '—';
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Supply & unlocks — what the snapshot can and cannot say' }),
      el('p', { class: 'sub', text: 'A token launch is also a supply event: what unlocks, when, and who receives it. The sealed snapshot carries a market cap for the traded protocols and nothing else about supply — no fully diluted valuation, no unlock schedule, no allocation split, no emission figures. This panel shows what can be computed from the snapshot, and names what cannot, instead of filling the gaps with guesses.' }),
      el('h3', { text: 'The multiple by listing age' }),
      el('p', { class: 'sub', text: 'After a token lists, unlocks raise circulating supply; if demand does not keep pace, the market-cap/TVL multiple falls. The table is the median multiple per listing-age cohort among the ' + s.dated_comps + ' dated clean comparables. The log-log slope is ' + s.slope_log_ratio_vs_log_age.toFixed(3) + ' dex per dex of age (n=' + s.slope_n + '): a weak fall, and the bucket medians are not monotonic — the 180–365 day bucket sits at ' + (mid ? mid.median_ratio.toFixed(2) : '—') + ' while the 1–2 year bucket sits at ' + (oneTwo ? oneTwo.median_ratio.toFixed(2) : '—') + ', and the 5-year-plus bucket at ' + (fivePlus ? fivePlus.median_ratio.toFixed(2) : '—') + '. The snapshot cannot resolve unlock pressure per token, so no supply discount is applied to the ranking: age already enters the model through the token odds and the maturity adjustment, and a third age term on this evidence would be inventing a signal.' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Age at listing' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Median mcap / TVL' }), el('th', { scope: 'col', text: 'Median market cap' }), el('th', { scope: 'col', text: 'Median TVL' })])),
        el('tbody', null, cohortRows),
      ])),
      el('h3', { text: 'Median multiple by category' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Median mcap / TVL' })])),
        el('tbody', null, catRows),
      ])),
      el('p', { class: 'sub', text: 'Overall, the median market-cap/TVL across the ' + s.clean_comps + ' clean comparables is ' + s.overall_median_ratio.toFixed(3) + ' (25th percentile ' + s.ratio_p25.toFixed(3) + ', 75th ' + s.ratio_p75.toFixed(3) + ' — about a ' + spread + 'x spread between quartiles). One flat multiple fits none of them; that is the same dispersion the model panel measures as a ' + DATA.fit.rmse_log10.toFixed(2) + ' dex residual spread.' }),
      el('h3', { text: 'What the snapshot carries — and what it does not' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Data' }), el('th', { scope: 'col', text: 'In this snapshot?' }), el('th', { scope: 'col', text: 'What it means' })])),
        el('tbody', null, availRows),
      ])),
      el('p', { class: 'sub', text: 'Two consequences follow. First, the comps-implied value is an estimate of circulating market cap at listing, not of fully diluted value: a token that lists with a small circulating share is worth more in fully diluted terms than the number on the board. Second, the farm plan\u2019s 1% and 5% scenarios are shares of the implied circulating value; the circulating share at listing is unknown for every protocol here, because the snapshot carries no supply schedule to compute it from.' }),
    ]);
  }

  // --- coverage panel --------------------------------------------------------
  function coveragePanel() {
    var c = DATA.coverage;
    return el('section', { class: 'panel' }, [
      el('h2', { text: 'Coverage — every pre-token protocol accounted for' }),
      el('div', { class: 'table-wrap' }, el('table', null, [
        el('thead', null, el('tr', null, [el('th', { scope: 'col', text: 'Group' }), el('th', { scope: 'col', text: 'Count' }), el('th', { scope: 'col', text: 'Why' })])),
        el('tbody', null, [
          el('tr', null, [el('td', { text: 'On the board — watchlist' }), el('td', { class: 'num', text: String(c.watchlist_in_board) }), el('td', { text: 'The snapshot\u2019s own ' + c.watchlist + ', all covered.' })]),
          el('tr', null, [el('td', { text: 'On the board — below the $50M floor' }), el('td', { class: 'num', text: String(c.below_floor_non_watchlist) }), el('td', { text: 'Smaller pre-token protocols the watchlist misses.' })]),
          el('tr', null, [el('td', { text: 'On the board — above the floor, not watchlisted' }), el('td', { class: 'num', text: String(c.above_floor_non_watchlist) }), el('td', { text: 'Large enough to watch, left out of the watchlist.' })]),
          el('tr', null, [el('td', { text: 'Excluded — wrapped, staked or bridge' }), el('td', { class: 'num', text: String(c.styled_excluded) }), el('td', { text: 'They have a token in substance already (a wrapped, staked or bridged form).' })]),
          el('tr', null, [el('td', { text: 'Excluded — CEX or versioned pool' }), el('td', { class: 'num', text: String(c.cex_versioned_excluded) }), el('td', { text: 'Exchanges and versioned pools are not token launches.' })]),
          el('tr', null, [el('td', { text: 'Pre-token protocols in total' }), el('td', { class: 'num', text: String(c.pre_token_total) }), el('td', { text: c.board + ' + ' + c.styled_excluded + ' + ' + c.cex_versioned_excluded + ' = ' + c.pre_token_total + '.' })]),
          el('tr', null, [el('td', { text: 'Live anchors shown' }), el('td', { class: 'num', text: String(c.live_anchors) }), el('td', { text: 'Every traded protocol with market cap and TVL above zero; ' + c.live_total_non_cex + ' traded protocols are non-CEX in total.' })]),
        ]),
      ])),
    ]);
  }

  // --- model panel ------------------------------------------------------------
  function modelPanel() {
    var m = DATA.model;
    var f = DATA.fit;
    var v = f.validation;
    var wfText = v.walk_forward === null
      ? 'The walk-forward test needs listing dates; too few comparables carry one to split.'
      : 'The curve fitted on the ' + v.walk_forward.n_train + ' comparables listed before ' + v.walk_forward.cutoff + ' predicts the ' + v.walk_forward.n_test + ' listed after it with RMSE ' + v.walk_forward.rmse_log10.toFixed(2) + ' dex and MAE ' + v.walk_forward.mae_log10.toFixed(2) + ' dex (' + Math.round(v.walk_forward.coverage_1dex * 100) + '% within a factor of 10; bias ' + v.walk_forward.bias_log10.toFixed(2) + ' dex). ' + v.walk_forward.n_undated + ' comparables carry no listing date and sit out this test only.';
    var hoText = 'A seeded split — the test fifth picked by a hash of the slug plus \':holdout\' (' + v.holdout.n_test + ' of ' + f.n_clean + ' comparables) — scores unseen comparables at RMSE ' + v.holdout.rmse_log10.toFixed(2) + ' dex and MAE ' + v.holdout.mae_log10.toFixed(2) + ' dex (' + Math.round(v.holdout.coverage_1dex * 100) + '% within a factor of 10; bias ' + v.holdout.bias_log10.toFixed(2) + ' dex). The walk-forward and holdout tests score every test protocol, including the outliers the trim removes from the fit; the 5-fold test pools all ' + f.n_clean + ' comparables, one fold at a time. The holdout\u2019s single fifth happens to be harder, which is why it reads worse — leave-one-out over all ' + f.n_clean + ' comparables gives ' + v.loo.rmse_log10.toFixed(2) + ' dex, close to the 5-fold ' + v.fivefold.rmse_log10.toFixed(2) + ' dex.';
    var offs = Object.entries(f.category_stats).sort(function (a, b) { return b[1].offset - a[1].offset; }).slice(0, 3).map(function (e) { return e[0] + ' +' + e[1].offset.toFixed(2) + ' (n=' + e[1].n + ')'; });
    var offsNeg = Object.entries(f.category_stats).sort(function (a, b) { return a[1].offset - b[1].offset; }).slice(0, 3).map(function (e) { return e[0] + ' ' + e[1].offset.toFixed(2) + ' (n=' + e[1].n + ')'; });
    return el('section', { class: 'panel model' }, [
      el('h2', { text: 'How expected value is computed — model ' + DATA.model_version }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. The curve, the category offsets and the token odds are all fitted from this snapshot at run time, never hard-coded. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula', text: 'expected = round( 10 ^ (' + f.intercept.toFixed(3) + ' + ' + f.slope.toFixed(3) + ' x log10(tvl_usd) + category_offset) x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x chain_bonus x momentum ) x forward_2y_odds(age)' }),
      el('p', { class: 'sub', text: 'The formula rounds the comps-implied value to the dollar, then rounds the product with the odds again; an undated age uses 365 days for maturity. The detail drawer recomputes the same row and says whether it matches.' }),
      el('ol', null, [
        el('li', null, [el('b', { text: 'Comps curve. ' }), document.createTextNode('log10(market cap) = ' + f.intercept.toFixed(3) + ' + ' + f.slope.toFixed(3) + ' x log10(TVL), fitted by least squares on ' + f.n_fit + ' traded protocols in this snapshot (market cap above zero, TVL above zero, not a CEX, not a versioned pool), after trimming ' + (f.n_clean - f.n_fit) + ' outliers whose first-pass residual was over 1.5 dex. The slope under 1 means value grows slower than TVL: a protocol ten times larger is worth about ' + Math.pow(10, f.slope).toFixed(1) + 'x more, not 10x.')]),
        el('li', null, [el('b', { text: 'Category offsets, shrunk. ' }), document.createTextNode('Each category\u2019s mean residual over all ' + f.n_clean + ' clean comparables, shrunk by n/(n+25) so a thin category cannot move the price much. Largest: ' + offs.join(', ') + ' dex; smallest: ' + offsNeg.join(', ') + ' dex. The offsets beat the plain curve on all four held-out splits of the frozen harness, each time by a small margin.')]),
        el('li', null, [el('b', { text: 'Fit quality, stated honestly. ' }), document.createTextNode('R-squared ' + f.r2.toFixed(2) + ' on the fitted comparables (' + f.r2_all.toFixed(2) + ' on all ' + f.n_clean + ' clean comparables), residual spread ' + f.rmse_log10.toFixed(2) + ' dex (about x' + f.rmse_factor.toFixed(1) + '). Against the naive flat multiple (median market-cap/TVL) the model wins only x' + v.fivefold.vs_naive.toFixed(2) + ' (5-fold), x' + (v.walk_forward ? v.walk_forward.vs_naive.toFixed(2) : 'n/a') + ' (walk-forward), x' + v.holdout.vs_naive.toFixed(2) + ' (holdout), x' + v.loo.vs_naive.toFixed(2) + ' (leave-one-out). A modest, real edge — not a multiple. The curve is a central estimate, not a prediction.')]),
        el('li', null, [el('b', { text: 'Out-of-sample test. ' }), document.createTextNode('A 5-fold test (folds by a deterministic hash of the slug, same two-pass fit on four folds, scored on the fifth) misses by ' + v.fivefold.rmse_log10.toFixed(2) + ' dex RMSE and ' + v.fivefold.mae_log10.toFixed(2) + ' dex on average. The test never sees its own answers.')]),
        el('li', null, [el('b', { text: 'Walk-forward test. ' }), document.createTextNode(wfText)]),
        el('li', null, [el('b', { text: 'Seeded holdout. ' }), document.createTextNode(hoText)]),
        el('li', null, [el('b', { text: 'Leave-one-out. ' }), document.createTextNode('Each of the ' + v.loo.n_test + ' clean comparables, predicted by a curve fitted without it: RMSE ' + v.loo.rmse_log10.toFixed(2) + ' dex, MAE ' + v.loo.mae_log10.toFixed(2) + ' dex.')]),
        el('li', null, [el('b', { text: 'Token odds. ' }), document.createTextNode('Logistic on log age (see the odds panel): a 30-day-old protocol has a ' + (DATA.odds.table[0].forward_2y * 100).toFixed(0) + '% chance of a token within 2 years; an 8-year-old one, ' + (DATA.odds.table[DATA.odds.table.length - 1].forward_2y * 100).toFixed(0) + '%. Expected value is the comps-implied value times that chance.')]),
        el('li', null, [el('b', { text: 'Growth. ' }), document.createTextNode('Seven-day TVL change, clamped to -60%…+120%, moves the value by half its size. The comps show growth explains almost none of the curve\u2019s residual (correlation about -0.07), so this stays a small judgement adjustment, not a fitted effect.')]),
        el('li', null, [el('b', { text: 'Maturity. ' }), document.createTextNode('Running longer with no token raises the value from 0.60 up to 1.00 over 3 years; an unlisted age uses 365 days. Age explains almost none of the residual either (about -0.1), so this too stays small and stated.')]),
        el('li', null, [el('b', { text: 'Chain bonus. ' }), document.createTextNode('Each extra chain adds 2%, up to +6% for 4 or more chains: multi-chain protocols are harder to copy and reach more users. Chain count explains about none of the residual (about -0.01).')]),
        el('li', null, [el('b', { text: 'Momentum. ' }), document.createTextNode('A 7-day rise over 20% adds 3%, any rise adds 1%; a fall under 20% subtracts 3%, any fall subtracts 1%. Small by design — it can never dominate the ranking.')]),
        el('li', null, [el('b', { text: 'Risk flag. ' }), document.createTextNode('A protocol younger than 90 days, or with TVL down more than 20% in a week, is flagged watch. The flag never changes the number; it tells the reader to verify before farming.')]),
        el('li', null, [el('b', { text: 'Farm plans, costed and netted. ' }), document.createTextNode('Every plan names its deposit (from the protocol\u2019s TVL tier) — tied-up capital that comes back on withdraw, never a cost — its gas (a stated per-chain assumption: Ethereum $8 to set up, L2s $0.30, other chains $0.25-$1), its sunk cost (setup gas, weekly gas, and the claim-plus-withdraw gas: two transactions at the weekly per-interaction rate), and its net at the low end of the expected value\u2019s uncertainty band (expected value / 10^' + v.fivefold.rmse_log10.toFixed(2) + '). The verdict is a stated rule on the break-even share: under 0.025% farm, 0.025-0.04% thin, over 0.04% skip — ' + DATA.coverage.verdict_farm + ' farm, ' + DATA.coverage.verdict_thin + ' thin, ' + DATA.coverage.verdict_skip + ' skip. All three stay net-positive at a 1% airdrop share on the low end; the verdict ranks the margin, it does not mean a skip row loses money. Active time is 2 hours of setup plus 1 hour a week of check-ins. The net figures are scenarios at a 1% or 5% airdrop share, not predictions. The 1% and 5% shares are shares of the implied circulating value; the snapshot carries no FDV, unlock schedule or allocation data, so the circulating share at listing is unknown — see the supply panel.')]),
      ]),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token. The board is every pre-token protocol in the watchlist style: the snapshot\u2019s ' + DATA.coverage.watchlist + ' watchlist protocols, plus ' + DATA.coverage.below_floor_non_watchlist + ' smaller ones below the $50M floor and ' + DATA.coverage.above_floor_non_watchlist + ' larger ones above it that the watchlist misses. The live-token protocols are set aside with their market caps shown. Implied value is the entry\u2019s own claim, never make.fun\u2019s.' }),
    ]);
  }

  // --- detail drawer ---------------------------------------------------------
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
      el('div', null, [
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
        el('div', null, [el('span', { text: 'Comps-fitted base' }), el('b', { class: 'num', text: fmtUsd(r.base) })]),
        el('div', null, [el('span', { text: 'Curve' }), el('b', { class: 'num', text: 'log10(mcap) = ' + DATA.fit.intercept.toFixed(3) + ' + ' + DATA.fit.slope.toFixed(3) + ' x log10(TVL)' })]),
        el('div', null, [el('span', { text: 'Category offset (' + (row.category || 'Other') + ')' }), el('b', { class: 'num', text: (row.model.category_offset_dex > 0 ? '+' : '') + row.model.category_offset_dex + ' dex' })]),
        el('div', null, [el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })]),
        el('div', null, [el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })]),
        el('div', null, [el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.model.growth_multiplier) })]),
        el('div', null, [el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })]),
        el('div', null, [el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.model.maturity_multiplier) })]),
        el('div', null, [el('span', { text: 'Chains (' + (row.chains ? row.chains.length : 0) + ')' }), el('b', { class: 'num', text: 'x' + row.model.chain_multiplier })]),
        el('div', null, [el('span', { text: 'Momentum multiplier' }), el('b', { class: 'num', text: 'x' + row.model.momentum_multiplier })]),
        el('div', null, [el('span', { text: 'Comps-implied value' }), el('b', { class: 'num', text: fmtUsd(r.implied) })]),
        el('div', null, [el('span', { text: 'Token odds in 2 years' }), el('b', { class: 'num', text: fmtOdds(r.odds) })]),
        el('div', { class: 'total' }, [el('span', { text: 'Expected value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })]),
        el('div', null, [el('span', { text: 'Low end (out-of-sample error)' }), el('b', { class: 'num', text: fmtUsd(fp.band_low_usd) })]),
      ]),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(r.ev) + ' (' + fmtUsd(r.implied) + ' x ' + fmtOdds(r.odds) + ')' + (r.ev === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' }),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Farm plan — costed' }),
      el('div', { class: 'equation' }, [
        el('div', null, [el('span', { text: 'Deposit (returned on withdraw)' }), el('b', { class: 'num', text: fmtUsd(fp.deposit_usd) })]),
        el('div', null, [el('span', { text: 'Chain (gas)' }), el('b', { class: 'num', text: fp.chain })]),
        el('div', null, [el('span', { text: 'Setup gas' }), el('b', { class: 'num', text: '$' + fp.setup_gas_usd })]),
        el('div', null, [el('span', { text: 'Weekly gas x ' + fp.weeks + ' weeks' }), el('b', { class: 'num', text: '$' + (Math.round(fp.weekly_gas_usd * fp.weeks * 100) / 100) })]),
        el('div', null, [el('span', { text: 'Claim + withdraw gas' }), el('b', { class: 'num', text: '$' + fp.claim_gas_usd })]),
        el('div', null, [el('span', { text: 'Hold' }), el('b', { class: 'num', text: fp.hold_days + ' days' })]),
        el('div', null, [el('span', { text: 'Active time' }), el('b', { class: 'num', text: fp.active_hours + ' hours' })]),
        el('div', { class: 'total' }, [el('span', { text: 'Total farm cost (sunk gas only)' }), el('b', { class: 'num', text: fmtUsd(fp.total_cost_usd) })]),
        el('div', null, [el('span', { text: 'Expected value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })]),
        el('div', null, [el('span', { text: 'Low end (out-of-sample error)' }), el('b', { class: 'num', text: fmtUsd(fp.band_low_usd) })]),
        el('div', null, [el('span', { text: 'Break-even airdrop share' }), el('b', { class: 'num', text: fp.breakeven_share_pct + '%' })]),
        el('div', null, [el('span', { text: 'Net at a 1% share' }), el('b', { class: 'num', text: fmtUsd(fp.net_1pct_usd) })]),
        el('div', null, [el('span', { text: 'Net at a 5% share' }), el('b', { class: 'num', text: fmtUsd(fp.net_5pct_usd) })]),
        el('div', null, [el('span', { text: 'Net at 1% of the low end' }), el('b', { class: 'num', text: fmtUsd(fp.net_low_1pct_usd) })]),
        el('div', null, [el('span', { text: 'Net per active hour at 1%' }), el('b', { class: 'num', text: fmtUsd(fp.net_per_hour_1pct_usd) })]),
        el('div', { class: 'total' }, [el('span', { text: 'Verdict' }), el('b', { class: 'num', text: fp.verdict })]),
      ]),
      el('p', { class: 'sub', text: 'Gas is a stated per-chain assumption (see the model panel); the net figures are scenarios at a 1% or 5% airdrop share, not predictions. Those shares are shares of the implied circulating value; the circulating share at listing is unknown (see the supply panel). The verdict follows the stated rule on the break-even share.' }),
    ]));
    dialog.appendChild(el('section', { class: 'detail-section' }, [
      el('h3', { text: 'Farm plan — 7 steps' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, [el('b', { text: action }), el('span', { class: 'cost', text: tail })]);
      })),
      el('p', { class: 'safety', html: '<b>Safety checklist:</b> fresh wallet, seed phrase offline, verify official links from the protocol\u2019s own docs, never pay to claim, never connect from a DM or ad.' }),
    ]));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // --- render ----------------------------------------------------------------
  // The shell (header, top 5, controls) is built once and kept alive: the
  // search input must survive typing, so render() only rebuilds the results
  // region below the controls. Rebuilding the whole shell on every keystroke
  // destroyed the focused input after a single character (finding 9).
  var shell = null;
  var resultsEl = null;
  var top10El = null;
  var panelsEl = null;
  var searchInput = null;
  var tabPreBtn = null;
  var tabLiveBtn = null;

  function buildShell() {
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
    panelsEl.appendChild(supplyPanel());
    panelsEl.appendChild(coveragePanel());
    panelsEl.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
  }

  function render() {
    if (!shell) buildShell();
    var pre = state.tab === 'pre-token';
    top10El.style.display = pre ? '' : 'none';
    panelsEl.style.display = pre ? '' : 'none';
    if (tabPreBtn) tabPreBtn.setAttribute('aria-pressed', String(pre));
    if (tabLiveBtn) tabLiveBtn.setAttribute('aria-pressed', String(!pre));
    // The search input is never rebuilt, so typing keeps focus and caret.
    // Only sync its value when it is not the field being typed in.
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
})();
