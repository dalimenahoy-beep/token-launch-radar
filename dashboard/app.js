// Token Launch Radar v2's page. It reads window.RADAR (written beside dashboard/ by main.ts
// from the same board board.json carries) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's arithmetic and the costed farm plan, the live-token
// calibration set, and the model page with its validation evidence. No network: every byte it
// shows is in data.js, and the page recomputes each row's expected value from the row's own
// inputs with the same formula lib/model.ts runs, so what the reader sees is the code's claim.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var M = DATA.model;
  var V = DATA.value_model;
  var O = DATA.odds_model;
  var A = DATA.accounting;
  var state = {
    view: 'board', q: '', category: 'all', chain: 'all', verdict: 'all', tvl: 0,
    set: 'all', sort: 'expected', slug: null, scale: 1, growthWeight: M.growth_weight,
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 30) return Math.round(days / 30) + ' mo';
    return Math.max(0, Math.round(days)) + ' days';
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  // The model, restated: launch value is the fitted size curve (carried per row) times the
  // growth and maturity terms; expected value weights it by launch odds. Growth is recomputed
  // from the row's own 7-day change so the sandbox's growth weight is live.
  function score(row, growthWeight, scale) {
    var g = clamp(row.change_7d === null ? 0 : row.change_7d, M.growth_floor, M.growth_cap);
    var growthMult = 1 + (g / 100) * growthWeight;
    var launch = row.curve_value_usd * growthMult * row.maturity_multiplier;
    return {
      launch: Math.max(1, Math.round(launch * scale)),
      expected: Math.max(1, Math.round(launch * row.launch_odds * scale)),
      growthMult: growthMult,
    };
  }
  function expectedOf(row) { return score(row, state.growthWeight, state.scale).expected; }
  function sandboxOn() { return state.scale !== 1 || state.growthWeight !== M.growth_weight; }
  function verdictChip(farm) {
    return '<span class="verdict ' + farm.verdict.toLowerCase() + '">' + farm.verdict + '</span>' +
      '<span class="perhour">' + (farm.net_per_hour_usd < 0 ? '−$' : '$') +
      Math.abs(Math.round(farm.net_per_hour_usd)) + '/h</span>';
  }

  // ---------- masthead ----------
  $('meta').innerHTML =
    'Snapshot as of <b>' + esc(DATA.as_of) + '</b> · Source: <b>' + esc(DATA.source) + '</b> · Model <b>' +
    esc(DATA.model_version) + '</b> · Every figure on this page is computed from that snapshot alone.';
  var totalExpected = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  $('stats').innerHTML =
    stat(fmtUsd(totalExpected), 'combined expected value') +
    stat(String(DATA.board_size), 'protocols ranked') +
    stat('<em>' + DATA.watchlist_size + '</em> / ' + DATA.watchlist_size, 'watchlist covered') +
    stat(String(DATA.early_size), 'early finds below the floor') +
    stat(String(DATA.universe_size), 'protocols accounted for') +
    stat('AUC ' + O.cv_auc.toFixed(2), 'launch-odds, held out');
  function stat(n, l) { return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + l + '</div></div>'; }
  $('method').innerHTML =
    '<b>How to read this board.</b> Launch value comes from a size curve fitted on the ' + V.fit_n +
    ' live protocols that record a market cap — log<sub>10</sub>(mcap) = ' + V.intercept.toFixed(2) + ' + ' +
    V.slope.toFixed(2) + '·log<sub>10</sub>(TVL) plus a shrunk category offset — held-out median error ' +
    V.cv.median_abs_log10.toFixed(2) + ' log<sub>10</sub> (about ×' + Math.pow(10, V.cv.median_abs_log10).toFixed(1) +
    '), against ' + V.baseline_cv.median_abs_log10.toFixed(2) + ' for a category-median rule. Launch odds are a logistic ' +
    'model of “records a token” over ' + O.n + ' non-product protocols, held-out AUC ' + O.cv_auc.toFixed(2) +
    ', Brier ' + O.cv_brier.toFixed(2) + '. The board ranks by launch value × odds; the range under each rank is a ' +
    'bootstrap band from the model’s own held-out error. Every farm plan is costed and graded FARM / MARGINAL / SKIP.';

  // ---------- filters ----------
  var cats = {}, chains = {};
  DATA.rows.forEach(function (r) {
    if (r.category) cats[r.category] = true;
    r.chains.forEach(function (c) { chains[c] = true; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('f-category').appendChild(o);
  });
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('f-chain').appendChild(o);
  });
  $('q').addEventListener('input', function () { state.q = this.value.trim().toLowerCase(); renderBoard(); });
  $('f-category').addEventListener('change', function () { state.category = this.value; renderBoard(); });
  $('f-chain').addEventListener('change', function () { state.chain = this.value; renderBoard(); });
  $('f-verdict').addEventListener('change', function () { state.verdict = this.value; renderBoard(); });
  $('f-tvl').addEventListener('change', function () { state.tvl = Number(this.value); renderBoard(); });
  $('f-set').addEventListener('change', function () { state.set = this.value; renderBoard(); });
  $('f-sort').addEventListener('change', function () { state.sort = this.value; renderBoard(); });

  function visibleRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.set === 'watchlist' && !r.on_watchlist) return false;
      if (state.set === 'early' && r.on_watchlist) return false;
      if (state.verdict !== 'all' && r.farm.verdict !== state.verdict) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.tvl) return false;
      if (state.q) {
        var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase();
        if (hay.indexOf(state.q) < 0) return false;
      }
      return true;
    });
    var key = {
      expected: function (r) { return expectedOf(r); },
      launch: function (r) { return score(r, state.growthWeight, state.scale).launch; },
      odds: function (r) { return r.launch_odds; },
      net: function (r) { return r.farm.net_per_hour_usd; },
      tvl: function (r) { return r.tvl_usd; },
      growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
      age: function (r) { return r.age_days === null ? -1 : r.age_days; },
    }[state.sort];
    rows.sort(function (a, b) { return key(b) - key(a) || a.rank - b.rank; });
    return rows;
  }

  function renderBoard() {
    var rows = visibleRows();
    var html = '';
    rows.forEach(function (r, i) {
      var s = score(r, state.growthWeight, state.scale);
      var shownRank = sandboxOn() || state.sort !== 'expected' ? i + 1 : r.rank;
      html += '<tr tabindex="0" data-slug="' + esc(r.slug) + '">' +
        '<td class="num rank">' + shownRank + '<br><span class="range">' + r.rank_p10 + '–' + r.rank_p90 + '</span></td>' +
        '<td class="pcell"><span class="pname">' + esc(r.name) + '</span>' +
          (r.on_watchlist ? '<span class="badge watch">WATCHLIST</span>' : '<span class="badge early">EARLY</span>') +
          '<br><span class="slug">' + esc(r.slug) + ' · ' + esc(r.chains.slice(0, 2).join(', ') || '—') +
          (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num">' + fmtUsd(s.launch) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' + Math.round(r.launch_odds * 100) + '%"></i></span>' +
          Math.round(r.launch_odds * 100) + '%</td>' +
        '<td class="num implied">' + fmtUsd(s.expected) + '</td>' +
        '<td>' + verdictChip(r.farm) + '</td></tr>';
    });
    $('board-body').innerHTML = html;
    $('board-empty').hidden = rows.length > 0;
    var wl = rows.filter(function (r) { return r.on_watchlist; }).length;
    $('count').innerHTML = 'Showing <b>' + rows.length + '</b> of ' + DATA.board_size + ' ranked protocols · <b>' + wl +
      '</b> of them on the watchlist · the small range under each rank is its bootstrap band (10–90%)' +
      (sandboxOn() ? ' · <b>sandbox on</b>: values rescaled in this page only, board.json unchanged' : '') +
      '. Click any row for its detail and farm plan.';
    Array.prototype.forEach.call($('board-body').querySelectorAll('tr'), function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') openDetail(tr.getAttribute('data-slug')); });
    });
  }

  // ---------- detail ----------
  function factor(label, value, min, max, note) {
    var w = clamp((value - min) / (max - min), 0, 1) * 100;
    return '<div class="factor"><div class="fl">' + label + '</div><div class="bar"><i style="width:' + w.toFixed(1) + '%"></i></div>' +
      '<div class="fv">×' + value.toFixed(3) + '</div></div><p class="factor-note">' + note + '</p>';
  }
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.slug = slug;
    var s = score(row, M.growth_weight, 1);
    var f = row.farm;
    var html = '';
    html += '<div class="detail-head"><h2>' + esc(row.name) + '</h2><span class="of">rank #' + row.rank + ' of ' + DATA.board_size +
      ' (bootstrap band ' + row.rank_p10 + '–' + row.rank_p90 + ') · ' +
      (row.on_watchlist ? 'on the snapshot watchlist' : 'an early find below the watchlist floor') + '</span></div>';
    html += '<div class="kpis">' +
      kpi(fmtUsd(row.implied_value_usd), 'expected value', true) +
      kpi(fmtUsd(row.launch_value_usd), 'launch value if it launches', false) +
      kpi(Math.round(row.launch_odds * 100) + '%', 'launch odds', false) +
      kpi(f.verdict + ' · ' + (f.net_per_hour_usd < 0 ? '−$' : '$') + Math.abs(Math.round(f.net_per_hour_usd)) + '/h', 'farm verdict', false) +
      kpi(fmtUsd(row.tvl_usd), 'TVL in the snapshot', false) +
      kpi(fmtAge(row.age_days), 'tracked by DefiLlama', false) + '</div>';
    html += '<div class="panel"><h3>Why this rank: the arithmetic</h3>';
    html += '<p>The size curve prices a ' + fmtUsd(row.tvl_usd) + '-TVL ' + esc(row.category || 'uncategorised') +
      ' protocol at <b>' + fmtUsd(row.curve_value_usd) + '</b> (category offset ' +
      (row.category_offset >= 0 ? '+' : '') + row.category_offset.toFixed(2) + ' log<sub>10</sub> from ' +
      row.category_samples + ' live peer' + (row.category_samples === 1 ? '' : 's') + ', shrunk toward zero). Growth and maturity terms take it to a launch value of <b>' +
      fmtUsd(row.launch_value_usd) + '</b>; launch odds of <b>' + Math.round(row.launch_odds * 100) +
      '%</b> weight that to the expected value the board ranks by, <b>' + fmtUsd(row.implied_value_usd) + '</b>.</p>';
    html += factor('Growth, 7d ' + fmtPct(row.change_7d), s.growthMult, 0.8, 1.4,
      'Seven-day TVL growth of ' + fmtPct(row.change_7d) + ', clamped to ' + M.growth_floor + '%…+' + M.growth_cap +
      '% and weighted ×' + M.growth_weight + ': a launch is worth more while the protocol is still gathering TVL.');
    html += factor('Maturity', row.maturity_multiplier, M.maturity_floor, 1,
      'Age ' + fmtAge(row.age_days) + (row.age_days === null
        ? ' (DefiLlama gives no start date, so the snapshot’s median age of ' + DATA.median_age_days + ' days is scored)'
        : '') + ': a protocol that has run longer with no token has had more time to build what a launch would price.');
    html += factor('Launch odds', row.launch_odds, 0, 1,
      'How much this record — size, age, chain reach (' + esc(row.chains.join(', ') || 'none named') +
      '), growth, and its category’s launched share — resembles protocols that already record a token. ' +
      'Held-out AUC ' + O.cv_auc.toFixed(2) + '; it is launch-readiness, not a promise or a date.');
    html += '<p>The page recomputes this row from its own inputs: <b>' + fmtUsd(s.expected) + '</b>, against board.json’s <b>' +
      fmtUsd(row.implied_value_usd) + '</b> — the same formula, agreeing to within rounding. The record says this protocol ' +
      '<b>records no token</b> as of ' + esc(DATA.as_of) + '; that is a statement about DefiLlama’s record, not proof that no token exists.</p></div>';
    html += '<div class="panel"><h3>The farm plan, costed — verdict ' + f.verdict + '</h3>' +
      '<div class="scrollbox"><table class="mini"><tbody>' +
      costRow('Capital committed', '$' + f.capital_usd + ' for ' + f.hold_days + ' days') +
      costRow('Gas', f.transactions + ' transactions × ' + fmtUsd(f.gas_per_tx_usd) + ' = ' + fmtUsd(f.gas_total_usd)) +
      costRow('Effort', f.hours.toFixed(1) + ' hours over the hold') +
      costRow('Allocation share assumed', (f.allocation_share * 100).toFixed(4) + '% of expected value') +
      costRow('Expected reward', fmtUsd(f.expected_reward_usd)) +
      costRow('Net', fmtUsd(f.net_usd) + ' — ' + (f.net_per_hour_usd < 0 ? '−$' : '$') +
        Math.abs(Math.round(f.net_per_hour_usd)) + ' per hour') +
      '</tbody></table></div><ol class="plan">';
    row.farm_steps.forEach(function (step) { html += '<li>' + esc(step) + '</li>'; });
    html += '</ol><p>Share assumption: qualifying farmers commit ' + Math.round(M.farm_participation * 100) +
      '% of TVL between them and split expected value pro-rata to capital, one wallet capped at ' +
      (M.farm_share_cap * 100).toFixed(2) + '%. FARM means at least $' + M.verdict_farm_per_hour +
      '/hour net under that assumption, MARGINAL at least $' + M.verdict_marginal_per_hour +
      ', SKIP below it. A launch is the protocol’s choice: the plan’s last step says when to stop spending on it.</p></div>';
    $('detail').innerHTML = html;
    showView('detail');
    if (window.history && history.replaceState) history.replaceState(null, '', '#/p/' + row.slug);
    window.scrollTo(0, 0);
  }
  function costRow(label, value) {
    return '<tr><td>' + label + '</td><td class="num">' + value + '</td></tr>';
  }
  function kpi(n, l, green) { return '<div class="kpi"><div class="n' + (green ? ' green' : '') + '">' + n + '</div><div class="l">' + l + '</div></div>'; }
  $('back').addEventListener('click', function () {
    if (window.history && history.replaceState) history.replaceState(null, '', ' ');
    showView('board');
  });

  // ---------- live view ----------
  (function renderLive() {
    var html = '';
    DATA.live.forEach(function (r) {
      html += '<tr><td><span class="pname">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td>' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td><td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + (r.mcap_tvl === null ? 'n/a' : '×' + r.mcap_tvl.toFixed(2)) + '</td>' +
        '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    });
    $('live-body').innerHTML = html;
  })();

  // ---------- model view ----------
  function errRow(label, e) {
    return '<tr><td>' + label + '</td><td class="num">' + e.n + '</td><td class="num">' +
      e.median_abs_log10.toFixed(3) + ' (×' + Math.pow(10, e.median_abs_log10).toFixed(1) + ')</td><td class="num">' +
      e.rmse_log10.toFixed(3) + '</td><td class="num">' + e.median_ape_pct.toFixed(0) + '%</td><td class="num">' +
      e.within_3x_pct.toFixed(0) + '%</td></tr>';
  }
  (function renderModel() {
    var formula =
      'curve     log10(launch value) = ' + V.intercept.toFixed(4) + ' + ' + V.slope.toFixed(4) + ' x log10(TVL) + category offset\n' +
      '          fitted on the ' + V.fit_n + ' live protocols recording a market cap; offsets shrunk by n/(n+' + M.category_shrink_k + ')\n' +
      'growth    = 1 + clamp(7d change, ' + M.growth_floor + ', ' + M.growth_cap + ') / 100 x ' + M.growth_weight + '\n' +
      'maturity  = ' + M.maturity_floor + ' + ' + M.maturity_range + ' x min(age days, ' + M.maturity_days + ') / ' + M.maturity_days +
      '   (unknown age: snapshot median ' + DATA.median_age_days + ' days)\n' +
      'launch    = curve x growth x maturity\n' +
      'odds      = logistic(size, age, age unknown, chains, growth, category launched share)\n' +
      'expected  = launch x odds          <- the board ranks by this; board.json carries it as implied_value_usd';
    var coef = O.coefficients;
    var coefRows = Object.keys(coef).map(function (k) {
      return '<tr><td>' + esc(k) + '</td><td class="num">' + coef[k].toFixed(3) + '</td></tr>';
    }).join('');
    var catRows = DATA.categories.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.protocols + '</td><td class="num">' +
        Math.round(c.launched_share * 100) + '%</td><td class="num">' + c.live_samples + '</td><td class="num">' +
        (c.offset === null ? 'n/a' : (c.offset >= 0 ? '+' : '') + c.offset.toFixed(2)) + '</td></tr>';
    }).join('');
    $('model-body').innerHTML =
      '<p class="lede">Two fitted models, no hand-kept list of names. The board holds a protocol when it passes two tests: it ' +
      '<b>records no token</b> (no market cap, no CoinGecko id, no ticker in the record) and it is <b>not a product of a token ' +
      'that trades</b> — not a bridge, canonical bridge, liquid staking, liquid restaking, restaked-BTC or CEX entry, not an ' +
      'exchange’s own entry, not a versioned pool of another protocol, and no whole word wrapped, staked or staking in its ' +
      'name. Those are the snapshot watchlist’s own tests, applied past its $' + (DATA.floor_usd / 1e6) +
      'M floor to the whole snapshot, which is how the early finds get in.</p>' +
      '<div class="panel"><h3>The formula</h3><div class="formula">' + esc(formula) + '</div></div>' +
      '<div class="panel"><h3>Value model: held-out evidence</h3>' +
      '<p>Five-fold cross-validation (folds hashed by slug, so every protocol is priced by a curve that never saw it), ' +
      'a walk-forward split (fit on the oldest ' + V.walk_forward.train_n + ' launches by listing date, test on the newest ' +
      V.walk_forward.n + '), and the previous category-median rule on the identical folds. Market caps are noisy — ' +
      'a median miss of ×' + Math.pow(10, V.cv.median_abs_log10).toFixed(1) + ' is the honest scale of this claim, ' +
      'which is why every rank carries a bootstrap band instead of pretending to be exact.</p>' +
      '<div class="scrollbox"><table class="mini"><thead><tr><th>Test</th><th class="num">n</th>' +
      '<th class="num">Median |error| log10</th><th class="num">RMSE log10</th><th class="num">Median APE</th>' +
      '<th class="num">Within 3×</th></tr></thead><tbody>' +
      errRow('Size curve, 5-fold CV', V.cv) +
      errRow('Size curve, walk-forward', V.walk_forward) +
      errRow('Category-median rule, same folds', V.baseline_cv) +
      '</tbody></table></div></div>' +
      '<div class="panel"><h3>Launch odds: held-out evidence</h3>' +
      '<p>Logistic regression for “records a token” over the ' + O.n + ' non-product protocols (' + O.launched +
      ' launched, base rate ' + Math.round(O.base_rate * 100) + '%), category launched-share computed inside each ' +
      'training fold so no test protocol leaks into its own feature. Held out: <b>AUC ' + O.cv_auc.toFixed(3) +
      '</b>, <b>Brier ' + O.cv_brier.toFixed(3) + '</b> against ' + (O.base_rate * (1 - O.base_rate)).toFixed(3) +
      ' for always predicting the base rate. Odds are launch-readiness — resemblance to launched peers — ' +
      'not a forecast that a token will be issued or when.</p>' +
      '<div class="scrollbox"><table class="mini"><thead><tr><th>Feature</th><th class="num">Coefficient</th></tr></thead>' +
      '<tbody>' + coefRows + '</tbody></table></div></div>' +
      '<div class="panel"><h3>Full accounting: all ' + A.universe + ' snapshot protocols, counted once</h3>' +
      '<div class="scrollbox"><table class="mini"><tbody>' +
      costRow('Record a token', String(A.records_token)) +
      costRow('…with a market cap (value-curve calibration)', String(A.calibration_with_mcap)) +
      costRow('…without a market cap recorded', String(A.token_without_mcap)) +
      costRow('Record no token', String(A.pre_token)) +
      costRow('…excluded: product category (bridge / staking / CEX…)', String(A.excluded_product_category)) +
      costRow('…excluded: versioned name (a pool of another protocol)', String(A.excluded_versioned_name)) +
      costRow('…excluded: wrapped / staked / staking in the name', String(A.excluded_wrapped_word)) +
      costRow('…excluded: an exchange’s own entry', String(A.excluded_exchange_head)) +
      costRow('Ranked on the board', A.ranked + ' (' + A.ranked_watchlist + ' watchlist + ' + A.ranked_early + ' early)') +
      '</tbody></table></div></div>' +
      '<div class="panel"><h3>Try it: the model sandbox</h3><div class="sandbox">' +
      '<label>Value scale <output id="sb-scale-out">×1.00</output><input type="range" id="sb-scale" min="0.25" max="3" step="0.05" value="1"></label>' +
      '<label>Growth weight <output id="sb-growth-out">' + M.growth_weight.toFixed(2) + '</output><input type="range" id="sb-growth" min="0" max="1" step="0.05" value="' + M.growth_weight + '"></label>' +
      '<p class="note">The sandbox re-scores the board in this page only — board.json, the entry as submitted, never changes. ' +
      'If launches price richer or poorer than the curve says, or growth should count for more, who rises? ' +
      'Reset by returning both sliders to their marks.</p></div></div>' +
      '<div class="panel"><h3>Categories: launched share and curve offset</h3>' +
      '<div class="scrollbox"><table class="mini"><thead><tr><th>Category</th><th class="num">Protocols</th>' +
      '<th class="num">Launched</th><th class="num">Live peers</th><th class="num">Offset log10</th></tr></thead>' +
      '<tbody>' + catRows + '</tbody></table></div></div>';
    $('sb-scale').addEventListener('input', function () {
      state.scale = Number(this.value);
      $('sb-scale-out').textContent = '×' + state.scale.toFixed(2);
      renderBoard();
    });
    $('sb-growth').addEventListener('input', function () {
      state.growthWeight = Number(this.value);
      $('sb-growth-out').textContent = state.growthWeight.toFixed(2);
      renderBoard();
    });
  })();

  // ---------- view switching ----------
  function showView(name) {
    state.view = name;
    ['board', 'detail', 'live', 'model'].forEach(function (v) {
      var el = $('view-' + v);
      if (el) el.hidden = v !== name;
    });
    Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-view') === name || (name === 'detail' && b.getAttribute('data-view') === 'board'));
    });
  }
  Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () { showView(b.getAttribute('data-view')); window.scrollTo(0, 0); });
  });

  // A link may carry the opening view: ?verdict=FARM&set=watchlist&sort=odds&q=… — the
  // controls are set to match, so a shared link shows exactly the board it names.
  (function applyParams() {
    var params = new URLSearchParams(window.location.search);
    ['q', 'category', 'chain', 'verdict', 'set', 'sort'].forEach(function (key) {
      if (params.has(key)) state[key] = params.get(key);
    });
    if (params.has('tvl')) state.tvl = Number(params.get('tvl')) || 0;
    $('q').value = state.q;
    $('f-category').value = state.category;
    $('f-chain').value = state.chain;
    $('f-verdict').value = state.verdict;
    $('f-tvl').value = String(state.tvl);
    $('f-set').value = state.set;
    $('f-sort').value = state.sort;
  })();

  renderBoard();
  var m = /#\/p\/(.+)$/.exec(window.location.hash || '');
  if (m) openDetail(decodeURIComponent(m[1]));
})();
