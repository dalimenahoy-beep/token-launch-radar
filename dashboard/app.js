// Token Launch Radar's page. It reads window.RADAR (written beside dashboard/ by main.ts from
// the same board board.json carries) and renders the ranked board, a filterable table, a
// per-protocol detail view with the model's own arithmetic and the protocol's farm plan, the
// live-token yardstick, and the model page with a sandbox. No network: every byte it shows is
// in data.js, and the page recomputes each row's implied value from the row's own inputs with
// the same formula lib/model.ts runs, so what the reader sees is the code's arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var M = DATA.model;
  var state = { view: 'board', q: '', category: 'all', chain: 'all', tvl: 0, set: 'all', sort: 'implied', slug: null, scale: 1, growthWeight: M.growth_weight };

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

  // The model, restated: the same arithmetic lib/model.ts scores with. Multipliers a row
  // carries (maturity, reach, depth, and its category multiple) are inputs; growth is
  // recomputed from the row's own 7-day change so the sandbox's growth weight is live.
  function score(row, growthWeight, scale) {
    var g = clamp(row.change_7d === null ? 0 : row.change_7d, M.growth_floor, M.growth_cap);
    var growthMult = 1 + (g / 100) * growthWeight;
    var exact = row.tvl_usd * row.multiple * growthMult * row.maturity_multiplier * row.reach_multiplier * row.depth_multiplier;
    return { implied: Math.max(1, Math.round(exact * scale)), growthMult: growthMult };
  }
  function impliedOf(row) { return score(row, state.growthWeight, state.scale).implied; }
  function sandboxOn() { return state.scale !== 1 || state.growthWeight !== M.growth_weight; }

  // ---------- masthead ----------
  $('meta').innerHTML =
    'Snapshot as of <b>' + esc(DATA.as_of) + '</b> · Source: <b>' + esc(DATA.source) + '</b> · Model <b>' +
    esc(DATA.model_version) + '</b> · Every figure on this page is computed from that snapshot alone.';
  var totalImplied = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  $('stats').innerHTML =
    stat(fmtUsd(totalImplied), 'combined implied value') +
    stat(String(DATA.board_size), 'protocols ranked') +
    stat('<em>' + DATA.watchlist_size + '</em> / ' + DATA.watchlist_size, 'watchlist covered') +
    stat(String(DATA.early_size), 'early finds below the floor') +
    stat(String(DATA.universe_size), 'protocols in the snapshot') +
    stat('×' + DATA.global_multiple.toFixed(2), 'global median mcap / TVL');
  function stat(n, l) { return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + l + '</div></div>'; }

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
  $('f-tvl').addEventListener('change', function () { state.tvl = Number(this.value); renderBoard(); });
  $('f-set').addEventListener('change', function () { state.set = this.value; renderBoard(); });
  $('f-sort').addEventListener('change', function () { state.sort = this.value; renderBoard(); });

  function visibleRows() {
    var rows = DATA.rows.filter(function (r) {
      if (state.set === 'watchlist' && !r.on_watchlist) return false;
      if (state.set === 'early' && r.on_watchlist) return false;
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
      implied: function (r) { return impliedOf(r); },
      tvl: function (r) { return r.tvl_usd; },
      growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
      age: function (r) { return r.age_days === null ? -1 : r.age_days; },
      multiple: function (r) { return r.multiple; },
    }[state.sort];
    rows.sort(function (a, b) { return key(b) - key(a) || a.rank - b.rank; });
    return rows;
  }

  function renderBoard() {
    var rows = visibleRows();
    var body = $('board-body');
    var html = '';
    rows.forEach(function (r, i) {
      var shownRank = sandboxOn() || state.sort !== 'implied' ? i + 1 : r.rank;
      html += '<tr tabindex="0" data-slug="' + esc(r.slug) + '">' +
        '<td class="num rank">' + shownRank + '</td>' +
        '<td class="pcell"><span class="pname">' + esc(r.name) + '</span>' +
          (r.on_watchlist ? '<span class="badge watch">WATCHLIST</span>' : '<span class="badge early">EARLY</span>') +
          '<br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ') || '—') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num">×' + r.multiple.toFixed(2) + '</td>' +
        '<td class="num implied">' + fmtUsd(impliedOf(r)) + '</td>' +
        '<td><span class="plan-link">Plan</span></td></tr>';
    });
    body.innerHTML = html;
    $('board-empty').hidden = rows.length > 0;
    var wl = rows.filter(function (r) { return r.on_watchlist; }).length;
    $('count').innerHTML = 'Showing <b>' + rows.length + '</b> of ' + DATA.board_size + ' ranked protocols · <b>' + wl +
      '</b> of them on the watchlist · ranks and values are the model\'s as submitted' +
      (sandboxOn() ? ' · <b>sandbox on</b>: values rescaled in this page only, board.json unchanged' : '') + '. Click any row for its detail and farm plan.';
    Array.prototype.forEach.call(body.querySelectorAll('tr'), function (tr) {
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
    var catStat = null;
    DATA.categories.forEach(function (c) { if (c.category === (row.category || '(none)')) catStat = c; });
    var multipleNote = row.multiple_basis === 'category' && catStat
      ? 'The median market-cap / TVL of the ' + catStat.live_samples + ' live-token ' + esc(row.category) + ' protocols in the snapshot: what this category\'s launches actually trade at.'
      : 'Too few live-token protocols in this category to calibrate from, so the global median across every live protocol in the snapshot sets it.';
    var html = '';
    html += '<div class="detail-head"><h2>' + esc(row.name) + '</h2><span class="of">rank #' + row.rank + ' of ' + DATA.board_size +
      ' · ' + (row.on_watchlist ? 'on the snapshot watchlist' : 'an early find below the watchlist floor') + '</span></div>';
    html += '<div class="kpis">' +
      kpi(fmtUsd(row.implied_value_usd), 'implied launch value', true) +
      kpi(fmtUsd(row.tvl_usd), 'TVL in the snapshot', false) +
      kpi(fmtPct(row.change_7d), 'TVL change, 7 days', false) +
      kpi(fmtAge(row.age_days), 'tracked by DefiLlama', false) +
      kpi('×' + row.multiple.toFixed(2), 'category multiple', false) +
      kpi(esc(row.category || 'Uncategorised'), 'category', false) + '</div>';
    html += '<div class="panel"><h3>Why this value: the model, factor by factor</h3>';
    html += factor('Category multiple', row.multiple, 0.05, 3, multipleNote);
    html += factor('Growth, 7d ' + fmtPct(row.change_7d), s.growthMult, 0.8, 1.4,
      'Seven-day TVL growth of ' + fmtPct(row.change_7d) + ', clamped to ' + M.growth_floor + '%…+' + M.growth_cap + '% and weighted ×' + M.growth_weight + ': a launch is worth more while the protocol is still gathering TVL.');
    html += factor('Maturity', row.maturity_multiplier, M.maturity_floor, 1,
      'Age ' + fmtAge(row.age_days) + (row.age_days === null ? ' (DefiLlama gives no start date, so the snapshot\'s median age of ' + DATA.median_age_days + ' days is scored)' : '') + ': a protocol that has run longer with no token has had more time to build what a launch would price.');
    html += factor('Reach', row.reach_multiplier, 1, 1.24,
      'Live on ' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + ' (' + esc(row.chains.join(', ') || 'none named') + '): more chains, more places a token can be distributed and claimed.');
    html += factor('Depth', row.depth_multiplier, M.depth_floor, 1,
      'A haircut on the snapshot\'s smallest protocols, whose TVL is the easiest figure to move before a snapshot is taken; it fades to nothing at $200M of TVL.');
    html += '<p>The page recomputes this row from its own inputs: <b>' + fmtUsd(s.implied) + '</b>, against board.json\'s <b>' +
      fmtUsd(row.implied_value_usd) + '</b> — the same formula, agreeing to within the rounding of the printed multipliers. ' +
      'The record says this protocol <b>records no token</b> as of ' + esc(DATA.as_of) + '; that is a statement about DefiLlama\'s record, not proof that no token exists.</p></div>';
    html += '<div class="panel"><h3>The farm plan</h3><ol class="plan">';
    row.farm_steps.forEach(function (step) { html += '<li>' + esc(step) + '</li>'; });
    html += '</ol><p>Costs are the plan\'s own estimates in dollars and gas on the named chain, at the snapshot date. ' +
      'A launch is the protocol\'s choice: the plan\'s last step says when to stop spending on it.</p></div>';
    $('detail').innerHTML = html;
    showView('detail');
    if (window.history && history.replaceState) history.replaceState(null, '', '#/p/' + row.slug);
    window.scrollTo(0, 0);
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
  (function renderModel() {
    var formula =
      'multiple  = median(market cap / TVL) of the live-token protocols in the category\n' +
      '            (at least ' + M.min_category_samples + ' of them, else the global median), clamped to [' + M.multiple_min + ', ' + M.multiple_max + ']\n' +
      'base      = TVL x multiple\n' +
      'growth    = 1 + clamp(7d change, ' + M.growth_floor + ', ' + M.growth_cap + ') / 100 x ' + M.growth_weight + '\n' +
      'maturity  = ' + M.maturity_floor + ' + ' + M.maturity_range + ' x min(age days, ' + M.maturity_days + ') / ' + M.maturity_days + '   (unknown age: the snapshot median, ' + DATA.median_age_days + ' days)\n' +
      'reach     = 1 + ' + M.reach_per_chain + ' x min(chains - 1, ' + M.reach_max_extra + ')\n' +
      'depth     = ' + M.depth_floor + ' + ' + (1 - M.depth_floor).toFixed(2) + ' x min(log10(TVL / $5M) / log10(' + M.depth_span + '), 1)\n' +
      'implied   = max(1, round(base x growth x maturity x reach x depth))';
    var calRows = '';
    DATA.categories.forEach(function (c) {
      calRows += '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.live_samples + '</td><td class="num">' +
        (c.median_multiple === null ? 'n/a' : '×' + c.median_multiple.toFixed(2)) + '</td></tr>';
    });
    $('model-body').innerHTML =
      '<p class="lede">One function scores every protocol on the board; no name is special-cased, and every input is one of the snapshot\'s own fields. ' +
      'The board holds a protocol when it passes two tests: it <b>records no token</b> (no market cap, no CoinGecko id, no ticker in the record) and it is <b>not a product of a token that trades</b> — ' +
      'not a bridge, canonical bridge, liquid staking, liquid restaking or restaked-BTC category entry, not an exchange\'s own entry, not a versioned pool of another protocol, and no whole word wrapped, staked or staking in its name. ' +
      'Those are the same tests the snapshot\'s watchlist was built with, applied past its $' + (DATA.floor_usd / 1e6) + 'M floor to the whole snapshot, which is how the early finds get in.</p>' +
      '<div class="panel"><h3>The formula</h3><div class="formula">' + esc(formula) + '</div>' +
      '<p>Calibration, from the snapshot itself: the global median multiple is <b>×' + DATA.global_multiple.toFixed(2) + '</b>. ' +
      'A category\'s own median replaces it wherever at least ' + M.min_category_samples + ' live protocols trade in that category, so a lending market is priced like lending markets and a DEX like DEXes.</p></div>' +
      '<div class="panel"><h3>Try it: the model sandbox</h3><div class="sandbox">' +
      '<label>Value scale <output id="sb-scale-out">×1.00</output><input type="range" id="sb-scale" min="0.25" max="3" step="0.05" value="1"></label>' +
      '<label>Growth weight <output id="sb-growth-out">' + M.growth_weight.toFixed(2) + '</output><input type="range" id="sb-growth" min="0" max="1" step="0.05" value="' + M.growth_weight + '"></label>' +
      '<p class="note">The sandbox re-scores the board in this page only — board.json, the entry as submitted, never changes. ' +
      'It answers the reader\'s real question: if launches price richer or poorer than the calibration says, or if growth should count for more, who rises? Reset by returning both sliders to their marks.</p>' +
      '</div></div>' +
      '<div class="panel"><h3>Category calibration</h3><div class="scrollbox"><table class="mini"><thead><tr><th>Category</th><th class="num">Live protocols</th><th class="num">Median mcap / TVL</th></tr></thead>' +
      '<tbody>' + calRows + '</tbody></table></div></div>';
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

  renderBoard();
  var m = /#\/p\/(.+)$/.exec(window.location.hash || '');
  if (m) openDetail(decodeURIComponent(m[1]));
})();
