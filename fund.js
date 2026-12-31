/* Alpha Strike Fund (simulated). Every figure on the page is worked out from the holdings and trades below. */
(() => {
  // company, short name, sector, government-owned, shares, average buying price, value on 29 December 2026
  const HELD = [['Kalyan Jewellers', 'Kalyan', 'Jewellery', 0, 2595, 384.10, 1878131.25], ['BHEL', 'BHEL', 'Capital goods', 1, 4191, 262.50, 1819732.20], ['Aurobindo Pharma', 'Aurobindo', 'Pharma', 0, 844, 1184.60, 1638035.20],
    ['HAL', 'HAL', 'Defence', 1, 284, 4226.10, 1540700.00], ['J&K Bank', 'J&K Bank', 'Banks', 1, 9732, 102.75, 1296691.68], ['Bank of Baroda', 'Bank of Baroda', 'Banks', 1, 4101, 292.55, 1178627.40],
    ['Jindal Saw', 'Jindal Saw', 'Metals', 0, 4320, 185.19, 951739.20], ['ONGC', 'ONGC', 'Oil and gas', 1, 2946, 270.25, 628971.00], ['Angel One', 'Angel One', 'Broking', 0, 1398, 214.49, 526976.10], ['Vedanta', 'Vedanta', 'Metals', 0, 1412, 705.95, 307533.60]];
  // day, side, company, shares, price
  const F = '16 Feb 2026', M = '9 Mar 2026';
  const TRADES = [[M, 'B', 'Angel One', 1398, 214.49], [M, 'B', 'Vedanta', 1412, 705.95], [M, 'S', 'Sterling & Wilson Renewable', 3465, 173.15], [M, 'B', 'Kalyan Jewellers', 2595, 384.10], [M, 'B', 'ONGC', 2946, 270.25],
    [M, 'S', 'Avanti Feeds', 741, 1157.80], [M, 'S', 'Gokaldas Exports', 1210, 590.00], [M, 'S', 'Deepak Nitrite', 616, 1501.50], [F, 'B', 'J&K Bank', 9732, 102.75], [F, 'B', 'Aurobindo Pharma', 844, 1184.60],
    [F, 'B', 'Sterling & Wilson Renewable', 3465, 202.02], [F, 'B', 'Jindal Saw', 4320, 185.19], [F, 'B', 'Avanti Feeds', 741, 1349.25], [F, 'B', 'Gokaldas Exports', 1210, 826.25], [F, 'B', 'Deepak Nitrite', 616, 1622.80],
    [F, 'B', 'BHEL', 4191, 262.50], [F, 'B', 'HAL', 284, 4226.10], [F, 'B', 'Bank of Baroda', 4101, 292.55]];
  const $ = (id) => document.getElementById(id), esc = (s) => s.replace(/&/g, '&amp;');
  const n0 = (x) => Math.round(Math.abs(x)).toLocaleString('en-IN'), rs = (x) => (x < 0 ? '−₹' : '₹') + n0(x), sg = (x, f) => (x < 0 ? '−' : '+') + f(Math.abs(x));
  const px = (x) => '₹' + x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), p1 = (x) => (x * 100).toFixed(1), lakh = (x) => (x < 0 ? '−₹' : '₹') + (Math.abs(x) / 1e5).toFixed(2) + ' lakh';
  const held = HELD.map(([name, short, sector, gov, qty, avg, value]) => ({ name, short, sector, gov, qty, avg, value, now: value / qty, cost: qty * avg, gain: value - qty * avg, ret: value / (qty * avg) - 1 }));
  const total = held.reduce((a, h) => a + h.value, 0); held.forEach((h) => { h.weight = h.value / total; });
  const put = TRADES.filter((t) => t[0] === F).reduce((a, t) => a + t[3] * t[4], 0); // the first day's buying is the money that went in
  const sold = TRADES.filter((t) => t[1] === 'S').map(([, , c, q, p]) => { const b = TRADES.find((t) => t[1] === 'B' && t[2] === c)[4]; return { c, r: q * (p - b), ret: p / b - 1 }; });
  const open = held.reduce((a, h) => a + h.gain, 0), closed = sold.reduce((a, x) => a + x.r, 0), all = open + closed;

  $('kp').innerHTML = [['Worth on 29 December', '₹' + ((put + all) / 1e7).toFixed(2) + ' crore', 'from ₹' + (put / 1e7).toFixed(2) + ' crore put in'], ['Total gain', lakh(all), 'after the losses I took'], ['Still held', '+' + lakh(open), held.filter((h) => h.gain > 0).length + ' of ' + held.length + ' shares in profit'], ['Sold', lakh(closed), sold.length + ' shares, all at a loss']]
    .map(([t, b, s]) => `<div><dt>${t}</dt><dd><b class="fig">${b}</b><span>${s}</span></dd></div>`).join('');

  // return, built up holding by holding
  const steps = [...held].sort((a, b) => b.gain - a.gain).map((h) => ({ n: h.name, v: h.gain / put })); steps.splice(steps.findIndex((s) => s.v < closed / put), 0, { n: 'Four sold in March', v: closed / put });
  let run = 0, hi = 0; steps.forEach((s) => { s.a = run; run += s.v; s.b = run; hi = Math.max(hi, s.a, s.b); });
  const X = (v) => (v / hi) * 100;
  $('wf').innerHTML = steps.map((s) => `<div class="${s.v < 0 ? 'neg' : ''}"><span class="n">${esc(s.n)}</span><span class="t" style="--z:0%"><i style="left:${X(Math.min(s.a, s.b)).toFixed(2)}%;width:${Math.max(.4, X(Math.abs(s.v))).toFixed(2)}%"></i></span><b>${sg(s.v, p1)}</b></div>`).join('')
    + `<div class="tot"><span class="n">Alpha Strike Fund</span><span class="t" style="--z:0%"><i style="left:0;width:${X(run).toFixed(2)}%"></i></span><b>${sg(run, p1)}%</b></div>`;

  // holdings, sortable
  const COLS = [['name', 'Company'], ['avg', 'Bought at', 'o'], ['now', 'Price on 29 December', 'o'], ['cost', 'Cost', 'o'], ['value', 'Value', 'o'], ['gain', 'Gain'], ['ret', 'Return'], ['weight', 'Share of fund', 'w']];
  let by = 'gain', down = true;
  function paint() {
    const rows = [...held].sort((a, b) => (typeof a[by] === 'string' ? a[by].localeCompare(b[by]) : a[by] - b[by]) * (down ? -1 : 1));
    $('hold').innerHTML = `<thead><tr>${COLS.map(([k, t, c]) => `<th scope="col" class="${c || ''}" ${k === by ? `aria-sort="${down ? 'descending' : 'ascending'}"` : ''}><button type="button" data-k="${k}">${t}</button></th>`).join('')}</tr></thead><tbody>${rows.map((h) => `<tr><th scope="row">${esc(h.name)}<small>${h.sector}</small><small class="ph1">₹${(h.cost / 1e5).toFixed(2)} to ₹${(h.value / 1e5).toFixed(2)} lakh<br>${p1(h.weight)}% of the fund</small></th><td class="o">${px(h.avg)}</td><td class="o">${px(h.now)}</td><td class="o">${rs(h.cost)}</td><td class="o">${rs(h.value)}</td><td class="${h.gain < 0 ? 'dn' : ''}">${sg(h.gain, (x) => '₹' + n0(x))}</td><td class="${h.gain < 0 ? 'dn' : ''}">${sg(h.ret, p1)}%</td><td class="w">${p1(h.weight)}%<i class="wbar" style="--v:${(h.weight / .16 * 100).toFixed(0)}%"></i></td></tr>`).join('')}</tbody><tfoot><tr><th scope="row">Ten holdings</th><td class="o"></td><td class="o"></td><td class="o">${rs(total - open)}</td><td class="o">${rs(total)}</td><td>${sg(open, (x) => '₹' + n0(x))}</td><td>${sg(open / (total - open), p1)}%</td><td class="w">100%<i class="wbar" style="visibility:hidden"></i></td></tr></tfoot>`;
  }
  $('hold').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; if (k === by) down = !down; else { by = k; down = k !== 'name'; } paint(); $('hold').querySelector(`[data-k=${k}]`).focus(); });
  paint();

  // sectors, and who controls the companies
  const sum = (f) => held.reduce((m, h) => { const k = f(h); m[k] = (m[k] || 0) + h.weight; return m; }, {});
  const bar = ([n, w], c = '') => `<li class="${c}"><span>${esc(n)}</span><b>${p1(w)}%</b><i style="--v:${(w * 100).toFixed(1)}%"></i></li>`;
  $('sect').innerHTML = Object.entries(sum((h) => h.sector)).sort((a, b) => b[1] - a[1]).map((x) => bar(x)).join('');
  const g = sum((h) => (h.gov ? 'Government-owned, 5 companies' : 'Private, 5 companies')); $('gov').innerHTML = Object.entries(g).sort((a, b) => b[1] - a[1]).map((x) => bar(x, /Gov/.test(x[0]) ? 'gov' : '')).join('');

  // trades
  const buys = Object.fromEntries(held.map((h) => [h.name, h.ret])), sells = Object.fromEntries(sold.map((x) => [x.c, x.ret]));
  function trades(f) {
    $('trd').innerHTML = `<thead><tr><th scope="col">Company</th><th scope="col">Side</th><th scope="col">Date</th><th scope="col" class="o">Shares</th><th scope="col" class="o">Price</th><th scope="col" class="o">Amount</th><th scope="col">Result</th></tr></thead><tbody>${TRADES.filter((t) => !f || t[1] === f).map(([d, s, c, q, p]) => { const r = s === 'S' ? sells[c] : c in buys ? buys[c] : null; return `<tr><th scope="row">${esc(c)}</th><td><span class="side ${s === 'B' ? 'b' : 'x'}">${s === 'B' ? 'Bought' : 'Sold'}</span></td><td>${d}</td><td class="o">${n0(q)}</td><td class="o">${px(p)}</td><td class="o">₹${n0(q * p)}</td><td class="${r !== null && r < 0 ? 'dn' : ''}">${r === null ? '<span class="s">sold in March</span>' : sg(r, p1) + '%'}</td></tr>`; }).join('')}</tbody>`;
  }
  $('tfil').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('tfil').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); trades(b.dataset.f); });
  trades('');
  // the same holdings at the latest prices in prices.json; hidden until that file holds a newer price than the table above
  const SEED = '2026-12-29';
  const day = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  function latest(prices) {
    const rows = held.map((h) => { const p = prices[h.name], ok = p && p.price > 0 && /^\d{4}-\d\d-\d\d$/.test(p.date); const now = ok ? p.price : h.now; return { ...h, now, date: ok ? p.date : SEED, value: h.qty * now, gain: h.qty * now - h.cost, ret: now / h.avg - 1 }; });
    const value = rows.reduce((a, h) => a + h.value, 0), gain = value - rows.reduce((a, h) => a + h.cost, 0), dates = rows.map((h) => h.date).sort();
    const when = 'BSE prices of ' + (dates[0] === dates.at(-1) ? day(dates[0]) : day(dates[0]) + ' to ' + day(dates.at(-1)));
    $('lkp').innerHTML = [['Worth now', '₹' + ((put + gain + closed) / 1e7).toFixed(2) + ' crore'], ['Total gain', lakh(gain + closed)], ['Still held', (gain < 0 ? '' : '+') + lakh(gain)], ['Since 16 February', sg((gain + closed) / put, p1) + '%']]
      .map(([t, b]) => `<div><dt>${t}</dt><dd><b class="fig">${b}</b><span>Simulated. ${when}</span></dd></div>`).join('');
    $('lhold').innerHTML = `<thead><tr><th scope="col">Company</th><th scope="col">Price</th><th scope="col" class="o">Value</th><th scope="col" class="o">Gain</th><th scope="col">Return</th></tr></thead><tbody>${rows.sort((a, b) => b.gain - a.gain).map((h) => `<tr><th scope="row">${esc(h.short)}</th><td>${px(h.now)}<small style="display:block;font-size:13px;line-height:1.3;color:var(--soft)">${day(h.date)}</small></td><td class="o">${rs(h.value)}</td><td class="o ${h.gain < 0 ? 'dn' : ''}">${sg(h.gain, (x) => '₹' + n0(x))}</td><td class="${h.gain < 0 ? 'dn' : ''}">${sg(h.ret, p1)}%</td></tr>`).join('')}</tbody>`;
  }
  fetch('prices.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((p) => { if (p && held.some((h) => p[h.name] && p[h.name].date > SEED)) { document.getElementById('latest').hidden = false; latest(p); } }).catch(() => {});
})();
