'use strict';
/* PRETOKEN — the page. No framework, no fetch, no storage of anything but
   the reader's own pins. Every number rendered here was computed by main.ts
   from the sealed snapshot and arrives in data.js; the only arithmetic this
   file does is the scenario calculator, whose assumptions the reader sets
   and which is labelled as theirs, not ours.
   Views: board (ranked, filtered, sortable), detail (valuation bridge, flags,
   priced plan, calculator), live (the peers the multiples came from),
   method (formula, peer table, capture table, what was excluded and why). */

const D = window.RADAR, app = document.getElementById('app');
const qs = new URLSearchParams(location.search);
const S = {
  view: qs.get('view') || 'board', slug: qs.get('slug'), q: qs.get('q') || '',
  cat: qs.get('cat') || '', chain: qs.get('chain') || '', tier: qs.get('tier') || '',
  sort: qs.get('sort') || 'rank', dir: 1, min: +(qs.get('min') || 0),
  sig: +(qs.get('signal') || 0), shown: 25, pins: new Set(),
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => n >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? '$' + (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + 'M'
  : n >= 1e3 ? '$' + Math.round(n / 1e3) + 'k' : '$' + Math.round(n);
const full = (n) => '$' + Math.round(n).toLocaleString('en-US');
const pct = (n) => n === null ? '<span class="band">not reported</span>'
  : `<span class="${n >= 0 ? 'up' : 'down'}">${n >= 0 ? '▲' : '▼'} ${Math.abs(n) > 999 ? Math.round(n).toLocaleString() : Math.abs(n).toFixed(1)}%</span>`;
const age = (d) => d === null ? 'age unknown' : d < 60 ? d + ' days old' : d < 730 ? Math.round(d / 30.4) + ' months old' : (d / 365).toFixed(1) + ' years old';
const bySlug = new Map(D.rows.map((r) => [r.slug, r]));
const uniq = (xs) => [...new Set(xs)].sort();
const CATS = uniq(D.rows.map((r) => r.category).filter(Boolean));
const CHAINS = uniq(D.rows.flatMap((r) => r.chains));
const maxVal = Math.max(...D.rows.map((r) => r.implied_value_usd));

/** The reader's current question, applied to the whole board. */
function filtered() {
  const q = S.q.toLowerCase();
  const rows = D.rows.filter((r) =>
    (!q || (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) &&
    (!S.cat || r.category === S.cat) && (!S.chain || r.chains.includes(S.chain)) &&
    (!S.tier || r.tier === S.tier) && r.tvl_usd >= S.min * 1e6 && r.signal >= S.sig);
  const key = { rank: (r) => r.rank, value: (r) => -r.implied_value_usd, tvl: (r) => -r.tvl_usd,
    signal: (r) => -r.signal, mom: (r) => -(r.change_7d ?? -999), age: (r) => -(r.age_days ?? -1),
    upside: (r) => -(r.bull_usd / r.implied_value_usd), cheap: (r) => r.capital_usd * 1e6 - r.signal }[S.sort] || ((r) => r.rank);
  return rows.sort((a, b) => (key(a) - key(b)) * S.dir || a.rank - b.rank);
}
const activeFilters = () => [['q', S.q && `“${S.q}”`], ['cat', S.cat], ['chain', S.chain],
  ['tier', S.tier === 'early' ? 'early, below the floor' : S.tier && 'house watchlist'],
  ['min', S.min && `TVL ≥ $${S.min}M`], ['sig', S.sig && `signal ≥ ${S.sig}`]].filter(([, v]) => v);

function masthead(slim) {
  const top = D.rows[0], early = D.rows.filter((r) => r.tier === 'early');
  const best = [...D.rows].sort((a, b) => b.signal - a.signal)[0];
  if (slim) return `<div class="top"><span><b style="font:700 22px var(--serif);letter-spacing:-.02em;color:var(--ink)">PRE<span style="color:var(--red)">TOKEN</span></b></span>
    <span>Sealed snapshot ${esc(D.as_of)} · ${D.rows.length} ranked · ${D.watchlist}/${D.watchlist} watchlist · no airdrop promised</span></div>`;
  return `<div class="top"><span>Sealed DefiLlama snapshot · <b>${esc(D.as_of)}</b></span>
    <span>Model ${esc(D.version)} · offline · no airdrop promised</span></div>
  <header class="mast"><div><h1>PRE<i>TOKEN</i></h1>
    <p class="stand">The protocols that still record <b>no token</b>, valued with multiples
    <b>measured from the ${D.global.n} tokens that already trade</b> in the same snapshot —
    not a flat guess — each with a priced farm plan and an exit rule.</p></div>
    <aside class="verdict"><div class="k">Highest implied launch value</div>
      <div class="n" data-go="${esc(top.slug)}" style="cursor:pointer">${esc(top.name)}</div>
      <span class="v">${usd(top.implied_value_usd)}</span> <span class="band">${usd(top.bear_usd)} – ${usd(top.bull_usd)}</span>
      <p>${usd(top.tvl_usd)} TVL × ${top.factors.peer_multiple}x measured peer multiple, after capture,
      momentum, survival and reach. Strongest launch signal: <b data-go="${esc(best.slug)}" style="cursor:pointer">${esc(best.name)}</b> at ${best.signal}/100.</p>
    </aside></header>
  <div class="kpis">${[
    [D.scanned, 'protocols scanned'], [D.watchlist + '<small> / ' + D.watchlist + '</small>', 'house watchlist covered'],
    [early.length, 'early, below the $50M floor'], [D.global.median + '<small>x</small>', 'median live mcap / TVL'],
    [usd(D.rows.reduce((a, r) => a + r.implied_value_usd, 0)), 'implied value, whole board'],
    ['$' + Math.min(...D.rows.map((r) => r.capital_usd)) + '–' + Math.max(...D.rows.map((r) => r.capital_usd)), 'capital per farm plan'],
  ].map(([v, k]) => `<div class="kpi"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('')}</div>`;
}

const nav = () => `<nav>${[['board', 'The board'], ['early', 'Early signals'], ['live', 'Live peers'], ['method', 'Method & receipts']]
  .map(([v, t]) => `<button class="tab" data-view="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${t}</button>`).join('')}
  <span class="sp"></span><button class="ghost" id="csv">↓ CSV of this view</button>
  <button class="ghost" id="print">Print</button></nav>`;

function filterBar(rows) {
  const opt = (xs, cur, all) => `<option value="">${all}</option>` + xs.map((x) => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
  return `<div class="filters" role="search">
    <label>Search<input type="search" id="q" value="${esc(S.q)}" placeholder="Veda, perps, Solana…"></label>
    <label>Category<select id="cat">${opt(CATS, S.cat, 'All categories')}</select></label>
    <label>Chain<select id="chain">${opt(CHAINS, S.chain, 'All chains')}</select></label>
    <label>Evidence<div class="seg" id="tier">${[['', 'All'], ['watchlist', 'Watchlist'], ['early', 'Early']]
      .map(([v, t]) => `<button data-tier="${v}" aria-pressed="${S.tier === v}">${t}</button>`).join('')}</div></label>
    <label>Min TVL · $${S.min}M<input type="range" id="min" min="0" max="500" step="10" value="${S.min}"></label>
    <label>Min signal · ${S.sig}<input type="range" id="sig" min="0" max="90" step="5" value="${S.sig}"></label>
    <label>Sort by<select id="sort">${[['rank', 'Implied value'], ['signal', 'Launch signal'], ['tvl', 'TVL'],
      ['mom', '7-day momentum'], ['age', 'Longest without a token'], ['upside', 'Widest bull case'], ['cheap', 'Cheapest to farm']]
      .map(([v, t]) => `<option value="${v}" ${S.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="count"><b>${rows.length}</b> of ${D.rows.length}<br>${usd(rows.reduce((a, r) => a + r.implied_value_usd, 0))} implied</div></div>
  ${activeFilters().length ? `<div class="chips">${activeFilters().map(([k, v]) =>
    `<button class="chip" data-clear="${k}">${esc(v)}<span>✕</span></button>`).join('')}
    <button class="ghost" id="clearall">Clear all</button></div>` : ''}`;
}

const rowHtml = (r) => `<tr data-go="${esc(r.slug)}" tabindex="0">
  <td class="rk">${r.rank}</td>
  <td class="l"><span class="name">${esc(r.name)}</span><span class="tag ${r.tier}">${r.tier === 'early' ? 'early' : 'watchlist'}</span>
    <div class="sub">${esc(r.category || 'Uncategorised')} · ${esc(r.chains.slice(0, 3).join(' · '))}${r.chains.length > 3 ? ' +' + (r.chains.length - 3) : ''} · ${age(r.age_days)}</div></td>
  <td>${usd(r.tvl_usd)}<div class="band">${pct(r.change_7d)} 7d</div></td>
  <td class="hide">${r.factors.peer_multiple}x<div class="band">${r.peers.n ? r.peers.n + ' peers' : 'global peers'} · capture ${r.factors.capture}</div></td>
  <td><span class="val">${usd(r.implied_value_usd)}</span><div class="bar"><i style="width:${Math.max(2, Math.sqrt(r.implied_value_usd / maxVal) * 100)}%"></i></div>
    <div class="band">${usd(r.bear_usd)} – ${usd(r.bull_usd)}</div></td>
  <td><span class="sig" style="--p:${r.signal}" title="Launch signal, not dollars"><b>${r.signal}</b></span></td>
  <td class="hide">$${r.capital_usd}<div class="band">7 steps</div></td>
  <td><button class="pin" data-pin="${esc(r.slug)}" aria-pressed="${S.pins.has(r.slug)}" title="Pin to compare">＋</button></td></tr>`;

/** Age against size, log-log: the launch window is visible, not asserted. */
function radar(rows) {
  const W = 300, H = 212, x = (d) => 34 + (Math.log10(Math.max(d ?? 365, 15)) - 1.15) / 2.3 * (W - 46);
  const y = (t) => H - 26 - (Math.log10(t) - 6.6) / 2.9 * (H - 44);
  return `<section class="radar"><h3>The launch window <span>●</span></h3>
  <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Scatter of protocol age against TVL">
    ${[1e7, 1e8, 1e9].map((t) => `<line x1="34" x2="${W - 6}" y1="${y(t)}" y2="${y(t)}" stroke="#3a362a"/>
      <text x="0" y="${y(t) + 3}" fill="#a99f83" font-size="9" font-family="monospace">${usd(t)}</text>`).join('')}
    <rect x="${x(180)}" y="8" width="${x(1100) - x(180)}" height="${H - 34}" fill="#e4572e" opacity=".13"/>
    <text x="${x(200)}" y="20" fill="#ff8a5c" font-size="9" font-family="monospace">TYPICAL LAUNCH AGE</text>
    ${rows.map((r) => `<circle data-go="${esc(r.slug)}" cx="${x(r.age_days).toFixed(1)}" cy="${y(r.tvl_usd).toFixed(1)}"
      r="${(2.4 + r.signal / 26).toFixed(1)}" fill="${r.tier === 'early' ? '#e9b44c' : '#ff6a35'}" opacity=".82">
      <title>${esc(r.name)} — ${usd(r.tvl_usd)} TVL, ${age(r.age_days)}, signal ${r.signal}</title></circle>`).join('')}
    ${[[60, '2mo'], [365, '1y'], [1460, '4y']].map(([d, t]) => `<text x="${x(d) - 8}" y="${H - 8}" fill="#a99f83" font-size="9" font-family="monospace">${t}</text>`).join('')}
  </svg><p>Age since DefiLlama listed it, against TVL, both log. Vermilion is the house watchlist,
  amber is early; size is launch signal. Click any point.</p></section>`;
}

function rail(rows) {
  const lead = (title, xs, f) => `<section><h3>${title}</h3>${xs.map((r) => `<div class="lead" data-go="${esc(r.slug)}">
    <div><div class="ln">${esc(r.name)}</div><div class="m">${esc(r.category || '')} · ${usd(r.tvl_usd)} · #${r.rank}</div></div>
    <div class="s">${f(r)}</div></div>`).join('')}</section>`;
  return `<aside class="rail">${radar(rows.length ? rows : D.rows)}
  ${lead('Strongest launch signal', [...D.rows].sort((a, b) => b.signal - a.signal).slice(0, 5), (r) => r.signal)}
  ${lead('Early and already large', D.rows.filter((r) => r.tier === 'early').slice(0, 5), (r) => usd(r.implied_value_usd))}
  <section><h3>Read this before farming</h3><div class="note"><b>Implied value is not an airdrop.</b>
    It is what a token might be worth <i>if</i> one launches and the record holds. Most of this board
    will never pay you. The signal column, the flags on every detail page and the exit rule in every
    plan exist because the honest version of this dashboard says so.</div></section></aside>`;
}

function boardView() {
  const rows = filtered(), th = (k, t, cls = '') => `<th class="${cls}" data-sort="${k}">${t}${S.sort === k ? ' <span class="ar">' + (S.dir > 0 ? '↓' : '↑') + '</span>' : ''}</th>`;
  return filterBar(rows) + `<div class="grid"><main>
  ${rows.length ? `<table><thead><tr><th class="l">#</th><th class="l">Protocol · evidence</th>
    ${th('tvl', 'TVL')}${th('value', 'Peer multiple', 'hide')}${th('rank', 'Implied launch value')}
    ${th('signal', 'Signal')}${th('cheap', 'Farm', 'hide')}<th></th></tr></thead>
    <tbody>${rows.slice(0, S.shown).map(rowHtml).join('')}</tbody></table>
    ${rows.length > S.shown ? `<button class="more" id="more">Show ${Math.min(40, rows.length - S.shown)} more of ${rows.length}</button>` : ''}`
    : `<p class="empty">Nothing in the snapshot answers that question.<br><button class="ghost" id="clearall">Clear the filters</button></p>`}
  </main>${rail(rows)}</div>`;
}

/** The arithmetic, line by line, with the running total a reader can check. */
function bridge(r) {
  const f = r.factors; let run = r.tvl_usd;
  const lines = [
    ['TVL in the sealed snapshot', esc(D.as_of) + ', DefiLlama, truncated whole dollars', null],
    [`Peer multiple — ${esc(r.category || 'global')}`, `median market cap ÷ TVL of ${r.peers.n} live peers (${esc(r.peers.names.slice(0, 3).join(', '))}), log-space, shrunk toward the ${D.global.median}x global median`, f.peer_multiple],
    ['Economic capture', f.capture < 1 ? 'reported TVL is not all this protocol’s fee base — see the capture table in Method' : 'this category owns its flow, so no haircut', f.capture],
    ['Momentum', r.change_7d === null ? 'no 7-day change reported, so a small uncertainty discount' : `${r.change_7d.toFixed(1)}% in the snapshot week, winsorised to ${f.growth_used_pct}% and damped`, f.momentum],
    ['Survival', r.age_days === null ? 'no listing date recorded' : `${r.age_days} days listed without a token`, f.survival],
    ['Reach', `${r.chains.length} chain${r.chains.length === 1 ? '' : 's'}: ${esc(r.chains.join(', '))}`, f.reach],
    ['Evidence', r.tier === 'watchlist' ? 'on the house watchlist: no parent, no wrapper, no token recorded' : 'below the floor, where an unrecorded parent cannot be ruled out', f.evidence],
  ];
  return `<div class="bridge">${lines.map(([t, s, m]) => { if (m !== null) run *= m;
    return `<div><div><b>${t}</b><small>${s}</small></div><span class="f">${m === null ? '' : '× ' + m}</span><span class="run">${usd(run)}</span></div>`; }).join('')}
    <div class="tot"><div>Implied launch value</div><span></span><span class="run" style="color:var(--red)">${full(r.implied_value_usd)}</span></div></div>
  <p style="font-size:12.5px;color:var(--ink2)">Band ${usd(r.bear_usd)}–${usd(r.bull_usd)} re-runs this exact
  arithmetic at the peer set’s 25th and 75th percentile multiples — or, under four peers, the global dispersion, so a thin category cannot print a narrow band.
  Dispersion among peers, not a confidence interval — a token can launch outside it or never.</p>`;
}

function detail(r) {
  const pos = Math.round((Math.log(r.implied_value_usd) - Math.log(r.bear_usd)) /
    Math.max(.01, Math.log(r.bull_usd) - Math.log(r.bear_usd)) * 100);
  const near = D.rows.filter((x) => x.category === r.category && x.slug !== r.slug).slice(0, 5);
  return `<button class="back" id="back">← The board</button>
  <div class="dhead"><div><div class="eyebrow">#${r.rank} of ${D.rows.length} · ${esc(r.category || 'Uncategorised')} ·
    ${r.tier === 'early' ? 'early, below the $50M floor' : 'house watchlist'} · signal ${r.signal}/100</div>
    <h2>${esc(r.name)}</h2>
    <p class="lede">${usd(r.tvl_usd)} of TVL on ${esc(r.chains.slice(0, 4).join(', '))}${r.chains.length > 4 ? ' and ' + (r.chains.length - 4) + ' more' : ''},
    ${age(r.age_days)}, ${r.change_7d === null ? 'no 7-day change reported' : (r.change_7d >= 0 ? 'up ' : 'down ') + Math.abs(r.change_7d).toFixed(1) + '% in the snapshot week'},
    and DefiLlama records no token, no ticker and no market cap. That is evidence, not proof.</p></div>
    <div class="big"><div class="k">Implied launch value</div><div class="v">${usd(r.implied_value_usd)}</div>
    <div class="bandbar"><i style="left:${pos}%"></i></div>
    <div class="bandlab"><span>bear ${usd(r.bear_usd)}</span><span>peers p25–p75</span><span>bull ${usd(r.bull_usd)}</span></div>
    <div class="bandlab" style="margin-top:10px"><span>TVL ${usd(r.tvl_usd)}</span><span>${(r.implied_value_usd / r.tvl_usd).toFixed(3)}x TVL</span><span>farm $${r.capital_usd}</span></div></div></div>
  <div class="dgrid"><main>
    <h3 class="sec">How to farm it <span>7 steps · priced · timed</span></h3>
    <ol class="plan">${r.farm_steps.map((s) => { const [a, b] = s.split(/ Cost: /);
      return `<li><div>${esc(a)}<span class="meta">COST ${esc(b || '')}</span></div></li>`; }).join('')}</ol>
    ${near.length ? `<h3 class="sec" style="margin-top:30px">Same category, also pre-token</h3>
    <table><tbody>${near.map(rowHtml).join('')}</tbody></table>` : ''}
  </main><aside>
    <h3 class="sec">The valuation, line by line</h3>${bridge(r)}
    <h3 class="sec" style="margin-top:26px">What could make this worth zero</h3>
    ${r.flags.map((f) => `<p class="flag">${esc(f)}</p>`).join('') || '<p class="flag">No structural flag in the snapshot record. That is not the same as safe.</p>'}
    <div class="calc" style="margin-top:24px"><h3>Your scenario, your assumptions</h3>
      <label>Capital you farm with <b id="c-capv"></b></label><input type="range" id="c-cap" min="25" max="5000" step="25" value="${r.capital_usd}">
      <label>Supply to users, if any <b id="c-supv"></b></label><input type="range" id="c-sup" min="1" max="25" value="7">
      <label>Capital competing with you <b id="c-othv"></b></label><input type="range" id="c-oth" min="2" max="100" value="25">
      <div style="margin-top:16px"><div class="k" style="font:10.5px var(--mono);letter-spacing:.14em">ILLUSTRATIVE SHARE, BASE CASE</div>
      <div class="out" id="c-out"></div></div><div id="c-rows"></div>
      <p>Arithmetic on numbers you just chose: implied value × user supply × your share of competing
      capital. Allocations are never pro-rata, criteria are never published in advance, and the most
      likely single outcome for any row on this board is $0. Use it to size a position, not to expect one.</p>
    </div></aside></div>`;
}

function liveView() {
  return `<div class="prose"><h2>The peers the multiples came from</h2>
  <p>${D.global.n} protocols in this snapshot already have a token, a TVL and a market cap.
  Their median market cap is <b>${D.global.median}x TVL</b> (25th percentile ${D.global.p25}x, 75th ${D.global.p75}x) —
  and the spread is the whole argument against a flat multiple. These are kept off the board entirely:
  a token that trades is not a launch to farm, it is evidence about price.</p></div>
  <div class="cols"><main><h3 class="sec">Largest live tokens in the snapshot</h3><table>
  <thead><tr><th class="l">Protocol</th><th>TVL</th><th>Market cap</th><th>mcap/TVL</th></tr></thead><tbody>
  ${D.live.slice(0, 22).map((p) => `<tr style="cursor:default"><td class="l"><span class="name">${esc(p.name)}</span>
    <div class="sub">${esc(p.symbol || '')} · ${esc(p.category || '')}</div></td><td>${usd(p.tvl_usd)}</td>
    <td>${usd(p.mcap_usd)}</td><td><b>${p.multiple}x</b><div class="bar teal"><i style="width:${Math.min(100, p.multiple * 34)}%"></i></div></td></tr>`).join('')}
  </tbody></table></main><aside><h3 class="sec">Measured multiple by category</h3><table>
  <thead><tr><th class="l">Category</th><th>n</th><th>p25</th><th>median</th><th>used</th></tr></thead><tbody>
  ${D.peer_rows.map((p) => `<tr style="cursor:default"><td class="l">${esc(p.c)}</td><td>${p.n}</td><td>${p.p25}x</td>
    <td>${p.median}x</td><td><b>${p.shrunk}x</b></td></tr>`).join('')}</tbody></table>
  <p style="font-size:12.5px;color:var(--ink2)">“Used” is the median shrunk toward the global ${D.global.median}x by
  n/(n+6): two peers are an anecdote, fifteen are a market. Categories with fewer than two live peers
  take the global median and say so on their detail page.</p></aside></div>`;
}

function methodView() {
  return `<div class="prose"><h2>Method, and where it can be wrong</h2>
  <p>The snapshot is one DefiLlama fetch, ${esc(D.as_of)}, ${D.scanned} protocols at or above $5M TVL,
  ten fields each. No fees, no users, no funding rounds, no points programmes. Everything below is
  derived from those ten fields and nothing else — which is a limitation to state, not to dress up.</p></div>
  <div class="formula">implied = TVL
  × <b>peer multiple</b>   median mcap/TVL of live tokens in the category, log-space,
                     winsorised [0.005, 6], shrunk to the global median by n/(n+6)
  × <b>capture</b>         how much reported TVL is this protocol's own fee base
  × <b>momentum</b>        7-day TVL change winsorised to ±35%, damped by 0.62 in logs
  × <b>survival</b>        0.72 + 0.28(1 − e^(−age/540d)); unknown age 0.82
  × <b>reach</b>           +1.5% per extra chain, capped at nine
  × <b>evidence</b>        1.00 house watchlist · 0.88 below the floor

signal (0–100, never dollars) = size 18 + launch-age bell 22 + momentum 16
                              + reach 8 + category token propensity 28 + evidence 5</div>
  <div class="cols"><main>
  <h3 class="sec">Decisions a reader should argue with</h3>
  ${[['Curators are haircut to 0.32', 'Steakhouse and Gauntlet report billions that also sit in Morpho and Euler. Counting both, at a lender’s multiple, would put an advisory business at the top of a launch board. The capture table is the most opinionated thing here, so it is printed in full.'],
     ['A +4,448% week is treated as +35%', 'One protocol in this snapshot grew forty-four-fold in seven days. That is an incentive switch or a data change. Winsorising is why no row can buy rank with a single week.'],
     ['Above-floor absences stay absent', D.left_out_above_floor.length + ' protocols clear $50M, record no token and are still not on the house watchlist (' + esc(D.left_out_above_floor.slice(0, 6).join(', ')) + '…). The snapshot has no parentProtocol field, so their absence is the evidence. They are named here rather than ranked on a guess.'],
     ['Old is not simply good', 'Survival raises value; the signal’s age term is a bell around eighteen months, because a five-year-old protocol with no token has often decided against one. Two numbers, two questions.'],
     ['TVL is the only size we have', 'Fees would be better and are not in the snapshot. A high-TVL, zero-revenue protocol is overvalued here, and a perps venue with modest TVL and enormous volume is undervalued. The flags say which rows to distrust most.']]
    .map(([t, s]) => `<p class="flag"><b>${t}.</b> ${s}</p>`).join('')}
  </main><aside>
  <h3 class="sec">What was excluded, and why</h3><table><tbody>
  ${Object.entries(D.excluded).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
    `<tr style="cursor:default"><td class="l">${esc(k)}</td><td><b>${v}</b></td></tr>`).join('')}
  <tr style="cursor:default"><td class="l"><b>Ranked on the board</b></td><td><b>${D.rows.length}</b></td></tr></tbody></table>
  <h3 class="sec" style="margin-top:26px">Economic capture by category</h3><table><tbody>
  ${Object.entries(D.capture).sort((a, b) => a[1] - b[1]).map(([k, v]) =>
    `<tr style="cursor:default"><td class="l">${esc(k)}</td><td>× ${v}</td></tr>`).join('')}
  <tr style="cursor:default"><td class="l">Everything else</td><td>× 1</td></tr></tbody></table>
  <p style="font-size:12.5px;color:var(--ink2)">Source, verbatim from the snapshot: ${esc(D.source)}.
  Re-running main.ts on a newer snapshot re-measures the peers, re-screens the universe and re-ranks
  the board with no code change — that is how it finds launches that do not exist yet, early.</p>
  </aside></div>`;
}

function compareTray() {
  if (!S.pins.size) return '';
  const xs = [...S.pins].map((s) => bySlug.get(s)).filter(Boolean);
  return `<div class="tray"><b>COMPARE</b>${xs.map((r) => `<span>${esc(r.name)}<br>
    <b style="color:#ff8a5c">${usd(r.implied_value_usd)}</b> · sig ${r.signal} · ${usd(r.tvl_usd)} TVL · $${r.capital_usd}</span>`).join('')}
    <button id="unpin">Clear</button></div>`;
}

function render() {
  const r = S.slug && bySlug.get(S.slug);
  if (S.view === 'early' && !r) { S.tier = 'early'; S.sort = S.sort === 'rank' ? 'signal' : S.sort; }
  app.innerHTML = `<div class="wrap">${masthead(!!r)}${r ? detail(r) : nav() +
    (S.view === 'live' ? liveView() : S.view === 'method' ? methodView() : boardView())}
  <footer><span>PRETOKEN ${esc(D.version)} · sealed snapshot ${esc(D.as_of)} · ${D.rows.length} ranked,
  ${D.watchlist} watchlist covered, ${D.global.n} live peers measured</span>
  <span>Not financial advice. Implied value is this model’s claim, not DefiLlama’s and not make.fun’s.
  Most rows will never pay. Verify on the protocol’s own site, use one wallet, keep the exit rule.</span></footer>
  </div>${compareTray()}`;
  app.setAttribute('aria-busy', 'false');
  wire(r);
}

function go(slug) { S.slug = slug; history.replaceState(null, '', slug ? '?slug=' + encodeURIComponent(slug) : location.pathname); render(); scrollTo(0, 0); }

function wire(r) {
  app.querySelectorAll('[data-go]').forEach((e) => {
    e.addEventListener('click', (ev) => { if (!ev.target.closest('[data-pin]')) go(e.dataset.go); });
    e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go(e.dataset.go); });
  });
  app.querySelectorAll('[data-pin]').forEach((e) => e.addEventListener('click', (ev) => {
    ev.stopPropagation(); const s = e.dataset.pin;
    S.pins.has(s) ? S.pins.delete(s) : S.pins.size < 3 && S.pins.add(s); render();
  }));
  app.querySelectorAll('[data-view]').forEach((e) => e.addEventListener('click', () => {
    S.view = e.dataset.view; S.slug = null; S.shown = 25;
    if (S.view === 'board') { S.tier = ''; S.sort = 'rank'; } render();
  }));
  app.querySelectorAll('[data-sort]').forEach((e) => e.addEventListener('click', () => {
    S.dir = S.sort === e.dataset.sort ? -S.dir : 1; S.sort = e.dataset.sort; render();
  }));
  const on = (id, ev, f) => { const e = document.getElementById(id); if (e) e.addEventListener(ev, f); };
  on('back', 'click', () => go(null));
  on('more', 'click', () => { S.shown += 40; render(); });
  on('unpin', 'click', () => { S.pins.clear(); render(); });
  on('print', 'click', () => print());
  on('q', 'input', (e) => { S.q = e.target.value; S.shown = 25; const p = e.target.selectionStart; render();
    const n = document.getElementById('q'); n.focus(); n.setSelectionRange(p, p); });
  [['cat', 'cat'], ['chain', 'chain'], ['sort', 'sort']].forEach(([id, k]) =>
    on(id, 'change', (e) => { S[k] = e.target.value; S.dir = 1; S.shown = 25; render(); }));
  [['min', 'min'], ['sig', 'sig']].forEach(([id, k]) =>
    on(id, 'change', (e) => { S[k] = +e.target.value; S.shown = 25; render(); }));
  app.querySelectorAll('[data-tier]').forEach((e) => e.addEventListener('click', () => { S.tier = e.dataset.tier; S.shown = 25; render(); }));
  const clear = () => { Object.assign(S, { q: '', cat: '', chain: '', tier: '', min: 0, sig: 0, shown: 25 }); render(); };
  app.querySelectorAll('#clearall').forEach((e) => e.addEventListener('click', clear));
  app.querySelectorAll('[data-clear]').forEach((e) => e.addEventListener('click', () => {
    const k = e.dataset.clear; S[k] = (k === 'min' || k === 'sig') ? 0 : ''; render();
  }));
  on('csv', 'click', () => {
    const head = 'rank,name,category,tier,tvl_usd,change_7d,implied_value_usd,bear_usd,bull_usd,signal,capital_usd,chains';
    const body = filtered().map((x) => [x.rank, JSON.stringify(x.name), JSON.stringify(x.category || ''), x.tier,
      x.tvl_usd, x.change_7d ?? '', x.implied_value_usd, x.bear_usd, x.bull_usd, x.signal, x.capital_usd,
      JSON.stringify(x.chains.join(';'))].join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([head + '\n' + body], { type: 'text/csv' }));
    a.download = 'pretoken-board.csv'; a.click(); URL.revokeObjectURL(a.href);
  });
  if (r) { // the calculator: the reader's assumptions, labelled as theirs
    const calc = () => {
      const cap = +document.getElementById('c-cap').value, sup = +document.getElementById('c-sup').value,
        oth = +document.getElementById('c-oth').value;
      document.getElementById('c-capv').textContent = full(cap);
      document.getElementById('c-supv').textContent = sup + '%';
      document.getElementById('c-othv').textContent = oth + '% of TVL';
      const share = cap / (r.tvl_usd * oth / 100 + cap);
      const at = (v) => v * sup / 100 * share;
      document.getElementById('c-out').textContent = full(at(r.implied_value_usd));
      document.getElementById('c-rows').innerHTML =
        [['Bear case', full(at(r.bear_usd))], ['Bull case', full(at(r.bull_usd))],
         ['Your share of competing capital', (share * 1e6).toFixed(1) + ' ppm'],
         ['Capital at protocol risk', full(cap)], ['Most likely single outcome', '$0']]
        .map(([k, v]) => `<div class="row"><span>${k}</span><b>${v}</b></div>`).join('');
    };
    ['c-cap', 'c-sup', 'c-oth'].forEach((id) => on(id, 'input', calc)); calc();
  }
}
render();
