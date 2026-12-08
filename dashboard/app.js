// Token Launch Radar dashboard. Static page, no network: every figure comes from
// window.RADAR (data.js, written by main.ts from the sealed snapshot).
// Views: board (ranked table + market rail), detail (one protocol: value waterfall,
// farm plan, scenarios, peers), method (the model, its comps, its limits).
// Deep links for screenshots and sharing: ?view=detail&slug=…  ?cat=RWA&tier=early&q=…

const R = window.RADAR;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B'
  : n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M'
  : n >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K' : '$' + Math.round(n);
const pct = (x) => x === null || x === undefined ? '—' : (x > 0 ? '+' : '') + x.toFixed(1) + '%';
const age = (d) => d === null ? 'unknown' : d >= 730 ? (d / 365).toFixed(1) + ' yrs'
  : d >= 60 ? Math.round(d / 30.4) + ' mo' : d + ' days';

const params = new URLSearchParams(location.search);
const state = {
  view: params.get('view') || 'board',
  slug: params.get('slug') || (R.rows[0] && R.rows[0].slug),
  q: params.get('q') || '',
  cat: params.get('cat') || 'All',
  tier: params.get('tier') || 'all',
  sort: params.get('sort') || 'rank',
  shown: Number(params.get('shown') || 18),
};

const bySlug = new Map(R.rows.map((r) => [r.slug, r]));
const cats = ['All', ...R.categories.map((c) => c.category)];

function tagHtml(r) {
  return r.tags.slice(0, 3).map((t) =>
    `<span class="tag ${t.split(' ')[0]}">${esc(t)}</span>`).join('');
}

function momBar(ch) {
  if (ch === null) return '';
  const w = Math.min(Math.abs(ch), 30) / 30 * 50;
  const left = ch >= 0 ? 50 : 50 - w;
  const col = ch >= 0 ? 'var(--green)' : 'var(--red)';
  return `<span class="mombar" title="7d TVL ${pct(ch)}"><i style="left:${left}%;width:${w}%;background:${col}"></i></span>`;
}

function header() {
  const m = R.meta;
  const nav = [['board', 'Board'], ['detail', 'Detail'], ['method', 'Method']]
    .map(([v, label]) => `<button data-view="${v}" class="${state.view === v ? 'on' : ''}">${label}</button>`).join('');
  return `<header class="top">
    <div class="logo">
      <svg class="radar" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="21" fill="none" stroke="#1c2a42" stroke-width="2"/>
        <circle cx="24" cy="24" r="14" fill="none" stroke="#26395a" stroke-width="1.5"/>
        <circle cx="24" cy="24" r="7" fill="none" stroke="#26395a" stroke-width="1.5"/>
        <path d="M24 24 L24 3 A21 21 0 0 1 42 33 Z" fill="rgba(53,224,200,.20)"/>
        <line x1="24" y1="24" x2="42" y2="33" stroke="#35e0c8" stroke-width="2"/>
        <circle cx="33" cy="15" r="3" fill="#ffb454"/><circle cx="16" cy="31" r="2.4" fill="#35e0c8"/>
        <circle cx="24" cy="24" r="2.4" fill="#e8eef7"/>
      </svg>
      <h1>TOKEN <span>RADAR</span><small>PRE-TOKEN PROTOCOLS · IMPLIED VALUE · FARM PLANS</small></h1>
    </div>
    <nav>${nav}</nav>
    <div class="snap">SNAPSHOT <b>${esc(m.as_of)}</b> · SEALED<br>${esc(String(m.source).split(',')[0])} · ${m.protocols} PROTOCOLS</div>
  </header>`;
}

function statStrip() {
  const m = R.meta;
  const top = R.rows[0];
  const cells = [
    ['BOARD', m.board_rows + ' rows', `${m.watchlist_covered}/${m.watchlist} watchlist + ${m.early_rows} early finds`, ''],
    ['TOTAL IMPLIED VALUE', money(m.total_implied), 'if every token launched today', 'cy'],
    ['BOARD TVL', money(m.total_tvl), 'capital parked pre-token', ''],
    ['#1 ON THE BOARD', esc(top.name), money(top.implied_value_usd) + ' implied · ' + money(top.tvl_usd) + ' TVL', 'am'],
    ['GLOBAL COMP MULTIPLE', m.global_multiple.toFixed(3) + '×', 'median mcap/TVL, traded peers', 'vi'],
    ['LIVE TOKENS SET ASIDE', R.live.count, money(R.live.mcap) + ' mcap used only as comps', 'gr'],
  ];
  return `<section class="stats">${cells.map(([l, v, s, c]) =>
    `<div class="stat"><label>${l}</label><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`).join('')}</section>`;
}

function filteredRows() {
  let rows = R.rows.filter((r) =>
    (state.cat === 'All' || r.category === state.cat) &&
    (state.tier === 'all' || (state.tier === 'watchlist') === r.watchlist) &&
    (state.q === '' || (r.name + ' ' + r.slug + ' ' + r.category + ' ' + r.chains.join(' '))
      .toLowerCase().includes(state.q.toLowerCase())));
  const key = {
    rank: (a, b) => a.rank - b.rank,
    implied: (a, b) => b.implied_value_usd - a.implied_value_usd,
    tvl: (a, b) => b.tvl_usd - a.tvl_usd,
    momentum: (a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999),
    signal: (a, b) => b.signal - a.signal,
    risk: (a, b) => a.risk - b.risk,
    reward: (a, b) => b.reward_10k_usd - a.reward_10k_usd,
  }[state.sort];
  return rows.sort(key);
}

function controls(count) {
  const chips = cats.slice(0, 9).map((c) =>
    `<button class="chip ${state.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  const tiers = [['all', 'All tiers'], ['watchlist', 'Watchlist'], ['early', 'Early finds']]
    .map(([t, l]) => `<button class="chip ${state.tier === t ? 'on' : ''}" data-tier="${t}">${l}</button>`).join('');
  const sorts = [['rank', 'Rank'], ['implied', 'Implied value'], ['tvl', 'TVL'], ['momentum', '7d momentum'],
    ['signal', 'Signal'], ['risk', 'Lowest risk'], ['reward', 'Reward / $10K']]
    .map(([s, l]) => `<option value="${s}" ${state.sort === s ? 'selected' : ''}>Sort: ${l}</option>`).join('');
  return `<div class="controls">
    <input type="search" id="q" placeholder="Search protocol, category, chain…" value="${esc(state.q)}">
    ${tiers}<select id="sort">${sorts}</select>
    <span class="count">${count} of ${R.rows.length} protocols</span>
  </div>
  <div class="controls" style="margin-top:-4px">${chips}</div>`;
}

function boardTable(rows) {
  const head = `<tr><th data-sort="rank">#</th><th>PROTOCOL</th><th data-sort="tvl">TVL</th>
    <th data-sort="momentum">7D TVL</th><th data-sort="implied">IMPLIED VALUE</th><th>MULT.</th>
    <th data-sort="signal">SIGNAL</th><th data-sort="risk">RISK</th><th data-sort="reward">FARM → EST.</th></tr>`;
  const body = rows.slice(0, state.shown).map((r) => `<tr class="row ${r.slug === state.slug ? 'sel' : ''}" data-slug="${esc(r.slug)}">
    <td class="rank ${r.rank <= 3 ? 'top' : ''}">${r.rank}</td>
    <td class="proto"><span class="nm">${esc(r.name)}</span>${tagHtml(r)}
      <div class="sub">${esc(r.category)} · ${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ' +' + (r.chains.length - 3) : ''} · ${age(r.age_days)} no token</div></td>
    <td>${money(r.tvl_usd)}</td>
    <td class="${r.change_7d === null ? 'flat' : r.change_7d >= 0 ? 'up' : 'dn'}">${pct(r.change_7d)}${momBar(r.change_7d)}</td>
    <td class="imp">${money(r.implied_value_usd)}</td>
    <td>${r.multiple.toFixed(2)}×</td>
    <td><span class="sig"><span class="sigbar"><i style="width:${r.signal}%"></i></span>${r.signal}</span></td>
    <td><span class="badge ${r.risk_label}">${r.risk_label} ${r.risk}</span></td>
    <td>${money(r.farm_cost_usd).replace('.0K','K')} → <span class="up">${money(r.reward_10k_usd)}</span></td>
  </tr>`).join('');
  const more = rows.length > state.shown
    ? `<button class="more" id="more">Show ${Math.min(30, rows.length - state.shown)} more of ${rows.length} — click any row for its farm plan</button>` : '';
  return `<div class="card"><h2>RANKED BOARD — IMPLIED VALUE IF THE TOKEN LAUNCHED TODAY <span>click a row → detail + farm plan</span></h2>
    <table class="board"><thead>${head}</thead><tbody>${body || '<tr><td colspan="9" style="text-align:left;color:var(--dim)">No protocol matches this filter.</td></tr>'}</tbody></table>${more}</div>`;
}

function rail() {
  const m = R.meta;
  const maxCat = Math.max(...R.categories.map((c) => c.implied));
  const catBars = R.categories.slice(0, 8).map((c) => `<div class="catbar">
    <span class="cn">${esc(c.category)}</span>
    <span class="bar"><i style="width:${(c.implied / maxCat * 100).toFixed(1)}%"></i></span>
    <span class="amt">${money(c.implied)}</span></div>`).join('');
  const movers = [...R.rows].filter((r) => r.change_7d !== null && r.tvl_usd >= 20e6 && Math.abs(r.change_7d) <= 250)
    .sort((a, b) => b.change_7d - a.change_7d).slice(0, 4);
  const fallers = [...R.rows].filter((r) => r.change_7d !== null && r.tvl_usd >= 20e6)
    .sort((a, b) => a.change_7d - b.change_7d).slice(0, 2);
  const moverHtml = [...movers, ...fallers].map((r) => `<div class="mover" data-slug="${esc(r.slug)}">
    <div><div class="mn">#${r.rank} ${esc(r.name)}</div><div class="ms">${esc(r.category)} · ${money(r.tvl_usd)} TVL</div></div>
    <div class="mv ${r.change_7d >= 0 ? 'up' : 'dn'}">${pct(r.change_7d)}</div></div>`).join('');
  const wShare = m.watchlist_covered / m.board_rows;
  const circ = 2 * Math.PI * 30;
  return `<aside class="rail">
    <div class="card"><h2>IMPLIED VALUE BY CATEGORY</h2><div class="pad">${catBars}
      <p class="note" style="margin-top:8px">Category multiples come from traded peers in the same snapshot — see Method.</p></div></div>
    <div class="card"><h2>7-DAY TVL MOVERS</h2><div class="pad">${moverHtml}</div></div>
    <div class="card"><h2>BOARD COVERAGE</h2><div class="pad donutrow">
      <svg width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r="30" fill="none" stroke="#26395a" stroke-width="10"/>
        <circle cx="38" cy="38" r="30" fill="none" stroke="#35e0c8" stroke-width="10"
          stroke-dasharray="${(circ * wShare).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 38 38)" stroke-linecap="round"/>
        <text x="38" y="43" text-anchor="middle" fill="#e8eef7" font-size="15" font-weight="800" font-family="monospace">${m.board_rows}</text>
      </svg>
      <div class="leg">
        <div><span class="dot" style="background:#35e0c8"></span>${m.watchlist_covered} watchlist — every one covered</div>
        <div><span class="dot" style="background:#26395a"></span>${m.early_rows} early finds the watchlist leaves out</div>
        <div><span class="dot" style="background:#ffb454"></span>${R.live.count} live tokens excluded, used as comps</div>
      </div></div></div>
    <div class="card"><h2>THE MODEL IN ONE LINE</h2><div class="pad formula">
      implied = <b>TVL</b> × <b>category multiple</b><br>
      &nbsp;&nbsp;× momentum(7d) × tenure(no token)<br>
      &nbsp;&nbsp;× breadth(chains) × (1 − risk/420)<br>
      <span style="color:var(--faint)">multiple = median mcap/TVL of traded peers</span>
    </div></div>
  </aside>`;
}

function boardView() {
  const rows = filteredRows();
  const filtered = state.cat !== 'All' || state.tier !== 'all' || state.q !== '';
  const banner = filtered ? `<div class="banner"><span>◉</span><div>
    Filtered view: <b>${state.cat !== 'All' ? esc(state.cat) : 'all categories'}</b> ·
    <b>${state.tier === 'all' ? 'all tiers' : state.tier}</b>${state.q ? ` · “${esc(state.q)}”` : ''} —
    ${rows.length} protocols, ${money(rows.reduce((a, r) => a + r.implied_value_usd, 0))} combined implied value,
    median risk ${rows.length ? [...rows].sort((a, b) => a.risk - b.risk)[rows.length >> 1].risk : '—'}/100.
    Sorted by ${esc(state.sort)}.</div></div>` : '';
  return statStrip() + controls(rows.length) + banner +
    `<div class="grid">${boardTable(rows)}${rail()}</div>`;
}

function waterfall(r) {
  const steps = [
    ['TVL today', 'capital already parked', r.tvl_usd, '#5aa9ff'],
    [`× ${r.multiple.toFixed(3)} category multiple`, r.comp_n ? `median of ${r.comp_n} traded peer${r.comp_n === 1 ? '' : 's'}, shrunk to global` : 'global median (no traded peers)', r.tvl_usd * r.multiple, '#35e0c8'],
    [`× ${r.momentum.toFixed(2)} momentum`, `7d TVL ${pct(r.change_7d)}`, r.tvl_usd * r.multiple * r.momentum, '#4ade80'],
    [`× ${r.tenure.toFixed(2)} tenure`, `${age(r.age_days)} running, records no token`, r.tvl_usd * r.multiple * r.momentum * r.tenure, '#a78bfa'],
    [`× ${r.breadth.toFixed(2)} breadth · risk −${(r.risk / 4.2).toFixed(0)}%`, `${r.chains.length} chain${r.chains.length > 1 ? 's' : ''} · risk ${r.risk}/100`, r.implied_value_usd, '#ffb454'],
  ];
  const max = Math.max(...steps.map((s) => s[2]));
  return steps.map(([lab, sub, val, col]) => `<div class="wf">
    <div class="lab">${esc(lab)}<small>${esc(sub)}</small></div>
    <div class="bar"><i style="width:${Math.max(2, val / max * 100).toFixed(1)}%;background:${col}"></i></div>
    <div class="amt">${money(val)}</div></div>`).join('');
}

function detailView() {
  const r = bySlug.get(state.slug) || R.rows[0];
  const peers = R.rows.filter((x) => x.category === r.category && x.slug !== r.slug).slice(0, 5);
  const scen = [1000, 10000, 50000].map((dep) => {
    const est = r.pool_5pct_usd * 0.6 / r.eligible_wallets * Math.pow(dep / 10000, 0.7);
    return `<tr><td>${money(dep)} for ${r.farm_weeks} weeks</td><td>${(dep / r.tvl_usd * 100).toFixed(3)}%</td>
      <td class="up">${money(est)}</td><td>${(est / dep).toFixed(2)}×</td></tr>`;
  }).join('');
  const when = ['WEEK 0 · SETUP', 'WEEKS 1–2 · CORE POSITION', 'WEEKLY · CADENCE', 'ONGOING · RISK BUDGET', 'MONTHLY · PROOF', 'EXIT / CLAIM'];
  const steps = r.farm_steps.map((s, i) => `<div class="step"><div class="no">${i + 1}</div>
    <div><div class="when">${when[i] || 'STEP ' + (i + 1)}</div><p>${esc(s)}</p></div></div>`).join('');
  const kpis = [
    ['RANK', '#' + r.rank + ' / ' + R.rows.length, r.watchlist ? 'house watchlist' : 'early find, off-watchlist', 'am'],
    ['TVL', money(r.tvl_usd), pct(r.change_7d) + ' in 7 days', r.change_7d >= 0 ? 'gr' : ''],
    ['CATEGORY MULTIPLE', r.multiple.toFixed(3) + '×', r.comp_n + (r.comp_n === 1 ? ' traded peer' : ' traded peers'), 'vi'],
    ['SIGNAL', r.signal + ' / 100', 'value + momentum − risk', 'cy'],
    ['RISK', r.risk_label + ' ' + r.risk, 'volatility · youth · chains', ''],
    ['FARM PLAN', money(r.farm_cost_usd), r.farm_weeks + ' weeks, one wallet', 'gr'],
  ].map(([l, v, s, c]) => `<div class="stat"><label>${l}</label><div class="v ${c}">${v}</div><div class="s">${s}</div></div>`).join('');
  return `<button class="back" id="back">← Back to board</button>
  <div class="dhead"><div>
    <h2>${esc(r.name)}${tagHtml(r)}</h2>
    <div class="meta">${esc(r.category)} · ${esc(r.chains.join(' · '))} · tracked since ${esc(r.listed_at || 'unknown')}
      (${age(r.age_days)}) · records no token in the snapshot</div>
  </div><div class="big"><label>IMPLIED TOKEN VALUE</label><div class="v">${money(r.implied_value_usd)}</div>
    <div class="meta">5% community pool ≈ ${money(r.pool_5pct_usd)}</div></div></div>
  <section class="kpis">${kpis}</section>
  <div class="dgrid">
    <div class="rail">
      <div class="card"><h2>HOW THE NUMBER IS BUILT — VALUE WATERFALL</h2><div class="pad">${waterfall(r)}
        <p class="note" style="margin-top:9px">Every factor is read from the sealed snapshot: TVL, the traded peers'
        median mcap/TVL, 7-day growth, time running with no token recorded, chain breadth, and a risk discount.
        No hardcoded names, no outside data.</p></div></div>
      <div class="card"><h2>FARM PLAN — ${r.farm_weeks} WEEKS, ${money(r.farm_cost_usd)} ALL-IN</h2><div class="pad">${steps}</div></div>
    </div>
    <div class="rail">
      <div class="card"><h2>AIRDROP SCENARIOS <span>5% pool, dilution-haircut</span></h2>
        <table class="scen"><thead><tr><th>POSITION</th><th>TVL SHARE</th><th>EST. REWARD</th><th>RETURN</th></tr></thead>
        <tbody>${scen}</tbody></table>
        <div class="pad"><p class="note">Scenario arithmetic, not a promise: a 5% pool (${money(r.pool_5pct_usd)})
        split across a modelled ${r.eligible_wallets.toLocaleString('en-US')} eligible wallets, sublinear in
        deposit, × 0.6 dilution haircut. Treat as sizing guidance.</p></div></div>
      <div class="card"><h2>RISK READ</h2><div class="pad">
        <p class="note"><b>${r.risk_label} (${r.risk}/100).</b>
        ${r.change_7d !== null && Math.abs(r.change_7d) >= 10 ? `TVL moved ${pct(r.change_7d)} in a week — capital here is jumpy. ` : 'TVL is comparatively steady week to week. '}
        ${r.age_days !== null && r.age_days < 365 ? 'The protocol is young; a token, if any, is likely far off. ' : 'It has run long enough that a launch is a real option, not a fantasy. '}
        ${r.chains.length <= 1 ? 'Single-chain: one bridge or sequencer failure hits the whole position.' : `Spread over ${r.chains.length} chains, which cushions single-network failure.`}
        Farming is spending time and gas for an option that may expire worthless — size accordingly.</p></div></div>
      <div class="card"><h2>CATEGORY PEERS ON THE BOARD</h2>
        <table><tbody>${peers.map((p) => `<tr class="peer" data-slug="${esc(p.slug)}">
          <td class="rank">#${p.rank}</td><td class="proto"><span class="nm">${esc(p.name)}</span>
          <div class="sub">${money(p.tvl_usd)} TVL · ${pct(p.change_7d)} 7d</div></td>
          <td class="imp">${money(p.implied_value_usd)}</td>
          <td><span class="badge ${p.risk_label}">${p.risk_label}</span></td></tr>`).join('')
          || '<tr><td style="text-align:left;color:var(--dim)">Only board member in its category.</td></tr>'}</tbody></table></div>
    </div>
  </div>`;
}

function methodView() {
  const compRows = R.comps.slice(0, 14).map((c) => `<tr>
    <td class="proto"><span class="nm">${esc(c.category)}</span></td><td>${c.n}</td>
    <td>${c.median.toFixed(3)}×</td><td class="imp">${c.multiple.toFixed(3)}×</td></tr>`).join('');
  return `<div class="dhead"><div><h2>Method</h2>
    <div class="meta">How the radar turns one sealed snapshot into a ranking — and where it can be wrong.</div></div>
    <div class="big"><label>GLOBAL MULTIPLE</label><div class="v">${R.meta.global_multiple.toFixed(3)}×</div>
    <div class="meta">median mcap/TVL of ${R.live.count} live-token protocols</div></div></div>
  <div class="mgrid">
    <div class="card method"><h2>THE MODEL</h2><div class="pad">
      <p><span class="k">implied = TVL × category multiple × momentum × tenure × breadth × (1 − risk/420)</span></p>
      <p><b>Category multiple.</b> Protocols whose token already trades are the only honest price evidence in the
      snapshot. For each category we take the median market-cap / TVL of its traded members (ratios clipped to
      0.004–1.5× so one mania print cannot poison a category), then shrink it toward the global median
      ${R.meta.global_multiple.toFixed(3)}× with weight n/(n+10): a category with one or two comps mostly inherits the
      global figure, one with a dozen largely stands on its own.</p>
      <p><b>Momentum</b> maps the 7-day TVL change through a tanh curve, bounded to 0.74–1.24×: growth is
      evidence, a one-week spike is not proof. <b>Tenure</b> rewards time run while recording no token
      (0.82× for a newborn, saturating near 1.16×) — the longer a real protocol goes tokenless, the more
      a launch is overdue rather than imaginary. <b>Breadth</b> adds 1.8% per extra chain, capped at six.</p>
      <p><b>Risk</b> (0–100) prices TVL volatility, youth, single-chain concentration and small size, then
      discounts value by risk/420 — a SEVERE protocol gives back up to ~23% before it is ranked.</p>
      <p><b>Who is on the board.</b> All ${R.meta.watchlist} house-watchlist protocols, plus the strongest
      pre-token protocols the watchlist leaves out (below the ${money(R.meta.floor_usd)} floor, or house-excluded) — ${R.meta.board_rows} rows in all.
      Wrapped, staked and bridged products, exchange balance sheets and versioned re-deploys are excluded by
      the same rules the watchlist uses; live-token protocols never appear as rows, only as comps.</p>
    </div></div>
    <div class="rail">
      <div class="card"><h2>CATEGORY MULTIPLES — TRADED PEERS ONLY</h2>
        <table><thead><tr><th style="text-align:left">CATEGORY</th><th>COMPS</th><th>MEDIAN</th><th>USED</th></tr></thead>
        <tbody>${compRows}</tbody></table></div>
      <div class="card method"><h2>LIMITS, STATED PLAINLY</h2><div class="pad">
        <p>“Records no token” is a statement about the snapshot, not the world: a protocol here may already
        have a token DefiLlama does not carry. The board estimates what a token <b>would</b> be worth if the
        record stayed as it is — it does not predict whether or when one is issued.</p>
        <p>TVL is a stock, not revenue: two protocols with equal TVL can have wildly different fee income, and
        the snapshot carries no fees, users or points data. Farm rewards assume a 5% community pool split
        across a modelled eligible-wallet count (800 + TVL/$500K, capped at 25,000), sublinear in deposit,
        with a 0.6 dilution haircut — a sizing scenario, never a quote.</p>
      </div></div>
    </div>
  </div>`;
}

function footer() {
  return `<footer><div>Token Launch Radar · built from the sealed DefiLlama snapshot of ${esc(R.meta.as_of)} ·
    implied values are this board's own claim, not a prediction of any launch.</div>
    <div>${R.rows.length} rows · ${R.meta.watchlist_covered}/${R.meta.watchlist} watchlist · no network, no tracking</div></footer>`;
}

function render() {
  const view = state.view === 'detail' ? detailView()
    : state.view === 'method' ? methodView() : boardView();
  $('#app').innerHTML = `<div class="wrap">${header()}${view}${footer()}</div>`;
  $('#app').removeAttribute('aria-busy');
  bind();
}

function go(view, slug) {
  state.view = view;
  if (slug) state.slug = slug;
  window.scrollTo(0, 0);
  render();
}

function bind() {
  document.querySelectorAll('[data-view]').forEach((b) =>
    b.addEventListener('click', () => go(b.dataset.view)));
  document.querySelectorAll('tr.row, .mover, tr.peer').forEach((el) =>
    el.addEventListener('click', () => go('detail', el.dataset.slug)));
  const back = $('#back');
  if (back) back.addEventListener('click', () => go('board'));
  const q = $('#q');
  if (q) q.addEventListener('input', () => {
    state.q = q.value; state.shown = 18;
    const pos = q.selectionStart; render();
    const nq = $('#q'); nq.focus(); nq.setSelectionRange(pos, pos);
  });
  document.querySelectorAll('[data-cat]').forEach((b) =>
    b.addEventListener('click', () => { state.cat = b.dataset.cat; state.shown = 18; render(); }));
  document.querySelectorAll('[data-tier]').forEach((b) =>
    b.addEventListener('click', () => { state.tier = b.dataset.tier; state.shown = 18; render(); }));
  const sort = $('#sort');
  if (sort) sort.addEventListener('change', () => { state.sort = sort.value; render(); });
  document.querySelectorAll('th[data-sort]').forEach((th) =>
    th.addEventListener('click', () => { state.sort = th.dataset.sort; render(); }));
  const more = $('#more');
  if (more) more.addEventListener('click', () => { state.shown += 30; render(); });
}

render();
