/* Keeps the live parts of the page up to date. In index.html, data-b-… names the value or action each part uses. */
class Live {
  state = {};
  setState(change) { this.state = { ...this.state, ...(typeof change === 'function' ? change(this.state) : change) }; this.paint(); }
  paint() {}
}

class Portfolio extends Live {
  // The valuation engine from Equity Research Desk (Version 5): same formulas, without the parts this page doesn't show.
  E = (() => {
    const isNum = (v) => typeof v === 'number' && isFinite(v);
    const V = { horizon_years: 10, fade_from_year: 5, margin_years: 5 };
    function costOfCapital(mk, f) {
      const ke = mk.rf + mk.beta * mk.erp, kd = mk.rf + mk.credit_spread, kdAT = kd * (1 - mk.tax);
      let wD = mk.debt_weight, weights = 'target';
      if (isNum(mk.price) && mk.price > 0 && isNum(f.shares)) {
        const E = mk.price * f.shares, D = Math.max(0, f.borrowings);
        wD = D / (D + E); weights = 'market';
      }
      return { ke, kd, kdAT, wD, wE: 1 - wD, wacc: (1 - wD) * ke + wD * kdAT, weights };
    }
    function dcfRun(s, f, tax, midYear = true) {
      const N = V.horizon_years, F = V.fade_from_year, Mn = V.margin_years;
      const out = { ok: true, errors: [], warnings: [], rows: [] };
      if (!(s.wacc > s.gT)) out.errors.push('Discount rate must be above terminal growth.');
      if (!(s.ronic > s.gT)) out.errors.push('Return on new capital must be above terminal growth.');
      if (!isNum(f.shares) || f.shares <= 0) out.errors.push('Share count unavailable (needs EPS).');
      if (out.errors.length) { out.ok = false; return out; }
      let prev = f.rev, sumPV = 0, last = null, c5 = 0;
      // from year 6 capex moves to the steady level the terminal value assumes
      const capT = Math.max(0, s.dep + (s.gT / s.ronic) * Math.max(0, s.mT - s.dep) * (1 - tax) - (s.nwc * s.gT) / (1 + s.gT));
      for (let t = 1; t <= N; t++) {
        const g = t <= F ? s.g1 : s.g1 + ((s.gT - s.g1) * (t - F)) / (N - F);
        const rev = prev * (1 + g), m = f.m0 + ((s.mT - f.m0) * Math.min(t, Mn)) / Mn;
        const ebitda = rev * m, dep = rev * s.dep, ebit = ebitda - dep, tx = Math.max(0, ebit) * tax, nopat = ebit - tx;
        // years 1 to 5: upkeep plus the capital that new sales need, less the part already in working capital
        const dnwc = (rev - prev) * s.nwc, capex = t <= F ? dep + Math.max(0, (rev - prev) / s.s2c - dnwc) : rev * (c5 + ((capT - c5) * (t - F)) / (N - F));
        if (t === F) c5 = capex / rev;
        const fcff = nopat + dep - capex - dnwc;
        const df = 1 / (1 + s.wacc) ** t, pv = fcff * df;
        sumPV += pv;
        last = { t, g, rev, m, ebitda, dep, ebit, tax: tx, nopat, capex, dnwc, fcff, df, pv };
        out.rows.push(last);
        prev = rev;
      }
      const tv = (last.nopat * (1 + s.gT) * (last.nopat > 0 ? 1 - s.gT / s.ronic : 1)) / (s.wacc - s.gT), pvTV = tv * last.df;
      const adj = midYear ? (1 + s.wacc) ** 0.5 : 1;
      const ev = (sumPV + pvTV) * adj, equityRaw = ev + f.netCash - f.nci, equity = Math.max(0, equityRaw);
      if (equityRaw < 0) out.warnings.push(f.netCash < 0 ? 'Debt is larger than the value of the business in this case, so equity is shown as zero.' : 'The business loses more than the company\'s net cash can cover in this case, so equity is shown as zero.');
      Object.assign(out, { capT, sumPV, tv, pvTV, ev, equityRaw, equity, perShare: equity / f.shares, tvShare: pvTV / (sumPV + pvTV), exitMultiple: tv / last.ebitda, adj });
      if (out.tvShare > 0.85) out.warnings.push('Terminal value is over 85% of value.');
      return out;
    }
    function runValuation(setup) {
      const f = setup.facts, mk = setup.market, cc = costOfCapital(mk, f), price = isNum(mk.price) && mk.price > 0 ? mk.price : null;
      const res = { cc, scen: {}, warnings: [], price };
      const resolve = (k) => { const s = setup.scen[k], wacc = cc.wacc + s.waccShift; return { ...s, wacc, ronic: Math.max(wacc + s.ronicSpread, s.gT + 0.01) }; };
      for (const k of Object.keys(setup.scen)) {
        const s = resolve(k), r = dcfRun(s, f, mk.tax, setup.midYear);
        r.inputs = s;
        if (s.gT > mk.nominal_gdp) r.warnings.push('Terminal growth is above long-run nominal GDP.');
        if (s.gT >= mk.rf) r.warnings.push('Terminal growth is at or above the risk-free rate.');
        res.scen[k] = r;
      }
      const ok = Object.values(res.scen).every((r) => r.ok);
      const probs = Object.values(setup.scen).reduce((a, s) => a + s.prob, 0);
      if (ok) res.weighted = Object.entries(res.scen).reduce((a, [k, r]) => a + r.perShare * setup.scen[k].prob, 0) / (probs || 1);
      if (ok && res.scen.best.perShare < res.scen.worst.perShare)
        res.warnings.push('Faster growth lowers the value here: margins are too thin to pay for the capital that growth needs.');
      const base = res.scen.base;
      if (base && base.ok) {
        const b = base.inputs;
        // every cell is a full run of the model, so it equals what typing the same inputs gives
        const val = (w, g) => {
          const r = dcfRun({ ...b, wacc: w, gT: g, ronic: Math.max(w + b.ronicSpread, g + 0.01) }, f, mk.tax, setup.midYear);
          return r.ok ? r.perShare : NaN;
        };
        const dW = [-0.02, -0.01, 0, 0.01, 0.02], dG = [-0.01, -0.005, 0, 0.005, 0.01];
        res.sensWG = { rows: dW.map((d) => b.wacc + d), cols: dG.map((d) => b.gT + d), grid: dW.map((dw) => dG.map((dg) => (b.wacc + dw > b.gT + dg ? val(b.wacc + dw, b.gT + dg) : NaN))) };
        if (price) {
          const solve = (fn, lo, hi) => {
            let flo = fn(lo), fhi = fn(hi);
            if (!isNum(flo) || !isNum(fhi) || flo * fhi > 0) return NaN;
            for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2, fm = fn(mid); if (fm * flo <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } }
            return (lo + hi) / 2;
          };
          res.impliedGrowth = solve((g1) => { const r = dcfRun({ ...b, g1 }, f, mk.tax, setup.midYear); return r.ok ? r.perShare - price : NaN; }, -0.1, 0.6);
        }
      }
      return res;
    }
    return { isNum, costOfCapital, dcfRun, runValuation };
  })();
  // What the visitor can set. Per case: growth, margin compared with today's, discount rate, terminal growth. Then the company, then a share price.
  D0 = { dc: 'base', dn: { worst: [6, -3, 12.1, 4], base: [10, 0, 11.1, 5], best: [14, 3, 10.6, 5.5] },
    df: ['1,000', '15', '4', '2.5', '5', '150', '50', '10'], dv: [1000, 15, 4, 2.5, 5, 150, 50, 10], dp: '180', dco: false, dho: false };
  DF = [['Revenue', 0.01, 5e6, 'above 0'], ['EBITDA margin', -20, 70, 'from −20 to 70'], ['Depreciation', 0, 30, 'from 0 to 30'], ['New sales per ₹1 of capital', 0.1, 20, 'from 0.1 to 20'],
    ['Working capital', -50, 100, 'from −50 to 100'], ['Cash', 0, 5e6, 'of 0 or more'], ['Debt', 0, 5e6, 'of 0 or more'], ['Shares', 0.001, 1e5, 'above 0']];
  DK = ['worst', 'base', 'best'];
  dNum(t) { const x = String(t).replace(/[,\s₹%]/g, '').replace('−', '-'); return /^-?(\d+\.?\d*|\.\d+)$/.test(x) ? +x : NaN; }
  dOk(i, n) { return n >= this.DF[i][1] && n <= this.DF[i][2]; }
  dIn(v, d) { return v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−'); }
  dDec(v) { const a = Math.abs(v); return a >= 100 || a === 0 ? 0 : a >= 10 ? 1 : 2; }
  dRs(v, d = this.dDec(v)) { return Number.isFinite(v) ? '₹' + this.dIn(v, d) : '–'; }
  dP(v) { return Number.isFinite(v) ? v.toLocaleString('en-IN', { maximumFractionDigits: 1 }).replace('-', '−') + '%' : '–'; }
  dPc(v) { return Number.isFinite(v) ? this.dIn(v * 100, 1) + '%' : '–'; }
  dMargin(s, k) { return Math.min(50, Math.max(0, s.dv[1] + s.dn[k][1])); }
  dSlide(j, x) {
    const s = this.state, row = s.dn[s.dc].slice(); row[j] = j === 1 ? x - s.dv[1] : x;
    this.setState({ dn: { ...s.dn, [s.dc]: row } });
  }
  dType(i, t) {
    const s = this.state, df = s.df.slice(), dv = s.dv.slice(), n = this.dNum(t); df[i] = t;
    if (this.dOk(i, n)) dv[i] = n;
    this.setState({ df, dv });
  }
  // the tool's settings and case rules: 25/50/25 weights; the worst case gets fewer sales from its capital and earns only its cost of capital on new money
  dSetup(s) {
    const [rev, m0, dep, s2c, nwc, cash, debt, shares] = s.dv, p = this.dNum(s.dp);
    const facts = { rev, m0: m0 / 100, shares, netCash: cash - debt, nci: 0, borrowings: debt };
    const market = { rf: 0.065, erp: 0.0517, beta: 1, credit_spread: 0.015, tax: 0.2517, debt_weight: 0.1, nominal_gdp: 0.1, price: p > 0 ? p : null };
    const w0 = this.E.costOfCapital(market, facts).wacc, scen = {};
    const rule = { worst: [0.25, 0.9, 0.01, 0], base: [0.5, 1, 0, 0.03], best: [0.25, 1, 0, 0.06] };
    for (const k of this.DK) {
      const n = s.dn[k], r = rule[k];
      scen[k] = { prob: r[0], g1: n[0] / 100, mT: this.dMargin(s, k) / 100, gT: n[3] / 100, dep: dep / 100, s2c: s2c * r[1], nwc: nwc / 100 + r[2], ronicSpread: r[3], waccShift: n[2] / 100 - w0 };
    }
    return { facts, market, scen, midYear: true };
  }
  dcfVals(v) {
    const s = this.state, set = this.dSetup(s), res = this.E.runValuation(set), k = s.dc, r = res.scen[k], f = set.facts;
    const one = k === 'base' ? res : this.E.runValuation({ ...set, scen: { ...set.scen, base: set.scen[k] } }); // the table and the price test follow the chosen case
    const top = Math.max(...this.DK.map((c) => res.scen[c].perShare), 1e-9), dd = top > 1e-6 ? this.dDec(top) : 0; // one rounding for all share values
    this.DK.forEach((c, i) => {
      v['xk' + i] = () => this.setState({ dc: c }); v['xp' + i] = c === k ? 'true' : 'false';
      v['xv' + i] = this.dRs(res.scen[c].perShare, dd); v['xvn' + i] = v['xv' + i].slice(1); v['xl' + i] = Math.max(0, (res.scen[c].perShare / top) * 100).toFixed(2) + '%';
    });
    const size = (t) => t.replace(/[.,]/g, '').length + t.replace(/[^.,]/g, '').length * 0.45, fit = (n, max) => Math.min(1, max / n).toFixed(3) + 'em'; // long values shrink to fit
    v.xw = this.dRs(res.weighted, dd); v.xwn = v.xw.slice(1); v.xz = fit(Math.max(...this.DK.map((c, i) => size(v['xv' + i]))), 4.3); v.xzw = fit(size(v.xw), 4.3);
    v.xn = { worst: 'Worst case', base: 'Base case', best: 'Best case' }[k]; const low = v.xn.toLowerCase(); v.xnl = low;
    // sliders
    [s.dn[k][0], this.dMargin(s, k), s.dn[k][2], s.dn[k][3]].forEach((x, j) => {
      v['xs' + j] = +x.toFixed(2); v['xt' + j] = this.dPc(x / 100); v['xc' + j] = (e) => this.dSlide(j, +e.target.value);
    });
    const D = this.D0, touched = JSON.stringify([s.dn, s.dv, s.df, s.dp]) !== JSON.stringify([D.dn, D.dv, D.df, D.dp]);
    v.xr = () => this.setState({ dn: D.dn, dv: D.dv, df: D.df, dp: D.dp }); v.xrv = touched ? 'visible' : 'hidden';
    // the company
    const own = JSON.stringify(s.dv) !== JSON.stringify(D.dv), net = f.netCash;
    v.xco = (own ? 'Your company: ₹' : 'A made-up company: ₹') + this.dIn(f.rev, f.rev < 100 && f.rev % 1 ? 1 : 0) + ' crore of revenue, ' + this.dP(s.dv[1]) + ' EBITDA margin.';
    v.xcob = (own ? 'It is now valuing your company' : 'It starts with a made-up company') + v.xco.slice(v.xco.indexOf(':'));
    v.xo = () => this.setState({ dco: !s.dco }); v.xoe = s.dco ? 'true' : 'false'; v.xod = s.dco ? 'grid' : 'none'; v.xom = s.dco ? 'block' : 'none'; v.xot = s.dco ? 'rotate(45deg)' : 'rotate(0deg)';
    let bad = -1;
    s.df.forEach((t, i) => { v['xf' + i] = t; v['xh' + i] = (e) => this.dType(i, e.target.value); if (bad < 0 && !this.dOk(i, this.dNum(t))) bad = i; });
    v.xfm = bad < 0 ? 'Blue figures are inputs, as in any model.' : this.DF[bad][0] + ' needs a number ' + this.DF[bad][3] + '. Still using ' + s.dv[bad].toLocaleString('en-IN').replace('-', '−') + '.';
    v.xfc = bad < 0 ? '#4b5568' : '#9a3412'; v.xfcb = bad < 0 ? '#2e0b04' : '#9a3412';
    // cash flow by year, on one scale for all three cases so they can be compared
    const cash = r.rows.map((x) => x.fcff), now = r.rows.map((x) => x.pv * r.adj), all = this.DK.flatMap((c) => res.scen[c].rows.map((x) => x.fcff));
    const step = (x) => { if (!(x > 0)) return 0; const p = 10 ** Math.floor(Math.log10(x)); return [1, 1.1, 1.2, 1.35, 1.5, 1.7, 1.9, 2.15, 2.4, 2.7, 3, 3.4, 3.8, 4.3, 4.8, 5.4, 6, 6.7, 7.5, 8.5, 10].find((m) => m * p >= x * 0.999) * p; };
    const hi = step(Math.max(0, ...all)), lo = -step(Math.max(0, ...all.map((x) => -x))), span = hi - lo || 1, pct = (x) => (x * 100 / span).toFixed(2) + '%';
    const d = this.dDec(Math.max(...cash.map(Math.abs))); let wide = 0;
    for (let i = 0; i < 10; i++) {
      v['xa' + i] = pct(hi - Math.max(cash[i], 0)); v['xb' + i] = pct(Math.abs(cash[i])); v['xd' + i] = pct(hi - Math.max(now[i], 0)); v['xe' + i] = pct(Math.abs(now[i]));
      v['xy' + i] = this.dIn(cash[i], d); v['xj' + i] = this.dIn(now[i], d); wide = Math.max(wide, v['xy' + i].length);
    }
    v.x0 = pct(hi); v.xwd = wide > 7 ? 'xl' : wide > 5 ? 'lg' : wide > 3 ? 'md' : 'sm';
    v.xcap = cash[9] > 0 ? '₹' + v.xy9 + ' crore in year 10 is worth ₹' + v.xj9 + ' crore today.' : 'In this case the business is still using cash in year 10.';
    // value of the business to value of a share; the parts are rounded so the sum on screen adds up
    const u = Math.max(Math.abs(r.ev), Math.abs(r.ev + net)) >= 100 ? 0 : 1, R = (x) => Math.round(x * 10 ** u) / 10 ** u;
    const ev = R(r.ev), ten = R(r.sumPV * r.adj), late = R(ev - ten), nc = R(net), eq = R(ev + nc);
    [[1, ten], [4, eq]].forEach(([n, x]) => { v['xn' + n] = x < 0 ? '−' : ''; v['xa' + n + 'n'] = this.dIn(Math.abs(x), u); });
    v.xq1 = this.dIn(ten, u); v.xq2 = this.dIn(Math.abs(late), u); v.xo2 = late < 0 ? '−' : '+'; v.xq3 = this.dIn(Math.abs(nc), u); v.xo3 = nc < 0 ? '−' : '+'; v.xl3 = nc < 0 ? 'Net debt' : 'Net cash'; v.xl3l = v.xl3.toLowerCase();
    v.xq4 = this.dIn(eq, u); v.xq5 = f.shares.toLocaleString('en-IN', { maximumFractionDigits: 3 }); v.xq6 = this.dRs(r.perShare, dd); v.xq6n = v.xq6.slice(1);
    v.xzq = fit([1, 2, 3, 4, 5, 6].reduce((a, n) => a + size(v['xq' + n]), 0), 34);
    const ebitda = f.rev * f.m0, share = Math.round(r.tvShare * 100);
    v.xnote = r.ev <= 0 ? 'On these inputs the business uses more cash than it ever makes, so it is worth nothing.'
      : 'The business is worth ₹' + this.dIn(ev, u) + ' crore' + (ebitda > 0 ? ', ' + (r.ev / ebitda).toFixed(1) + ' times today’s EBITDA. ' : '. ')
        + (r.sumPV <= 0 ? 'All of it comes after year 10.' : r.pvTV <= 0 ? 'None of it comes after year 10.' : share + '% of it comes after year 10.');
    v.xwarn = [r.equityRaw < 0 ? (r.ev > 0 ? 'Debt is larger than the business is worth. ' : '') + 'A share cannot be worth less than ₹0.' : '', ...r.warnings.filter((w) => !/Debt/.test(w)), ...res.warnings].join(' ').trim(); v.xwd2 = v.xwarn ? 'block' : 'none';
    // discount rate against terminal growth
    const g = one.sensWG, mid = r.perShare, gd = Math.min(dd, this.dDec(mid));
    for (let i = 0; i < 5; i++) {
      v['xgr' + i] = this.dPc(g.rows[i]); v['xgc' + i] = this.dPc(g.cols[i]);
      for (let j = 0; j < 5; j++) {
        const x = g.grid[i][j], n = i * 5 + j, t = mid > 0 ? x / mid - 1 : 0, c = i === 2 && j === 2;
        v['xu' + n] = Number.isFinite(x) ? this.dIn(x, gd) : '–';
        v['xub' + n] = c ? '#2f5a8f' : !Number.isFinite(x) ? '#ffffff' : t > 0.3 ? '#b9cbe0' : t > 0.1 ? '#dce6f1' : t > 0.03 ? '#eaf0f7' : t > -0.03 ? '#f5f7fa' : '#ffffff';
        v['xuc' + n] = c ? '#ffffff' : '#111827';
      }
    }
    const far = Math.max(...g.grid.flat().map((x) => (Number.isFinite(x) ? size(this.dIn(x, gd)) : 0))); v.xgl = far > 7 ? 'tg3' : far > 5.4 ? 'tg2' : 'tg1';
    // from a share price back to the growth it needs
    const p = set.market.price, b = one.scen.base.inputs, at = (g1) => this.E.dcfRun({ ...b, g1 }, f, set.market.tax, true).perShare;
    v.xpr = s.dp; v.xpc = (e) => this.setState({ dp: e.target.value });
    let ig = one.impliedGrowth, how = 'some';
    if (p && !Number.isFinite(ig)) { // no answer between the two ends: look along the whole range before saying so
      const gap = Array.from({ length: 71 }, (_, i) => at(i / 100 - 0.1) - p), n = gap.findIndex((x, i) => i > 0 && x * gap[i - 1] <= 0);
      if (n > 0) {
        let a = (n - 1) / 100 - 0.1, z = n / 100 - 0.1;
        for (let i = 0; i < 50; i++) { const m = (a + z) / 2; if ((at(m) - p) * gap[n - 1] > 0) a = m; else z = m; }
        ig = (a + z) / 2;
      } else how = gap[0] > 0 ? 'any' : gap[70] > gap[69] && gap[70] > gap[0] ? 'over' : 'none';
    }
    const rs = this.dRs(p || 0), tail = ' The ' + low + ' has ' + this.dP(s.dn[k][0]) + '.', grow = how === 'over' ? 'over 60%' : this.dPc(ig);
    v.xig = !p ? '–' : { some: this.dPc(ig), over: 'Over 60%', none: 'None', any: 'Any' }[how];
    v.xit = !p ? 'Type a share price above 0 to see the growth it needs.'
      : (how === 'none' ? 'of the growth rates from −10% to 60% a year gets one share to ' + rs + '.' : how === 'any' ? 'growth from −10% to 60% a year makes one share worth more than ' + rs + '.' : 'growth a year for five years is what ' + rs + ' a share needs.') + tail;
    v.xiz = p && (how === 'some' || how === 'over') ? 'block' : 'none'; v.xizi = v.xiz.replace('block', 'inline');
    v.xis = !p ? ' a share, how fast must it grow? Type a price above 0.'
      : (how === 'none' ? ', no growth rate up to 60% gets it there.' : how === 'any' ? ', any growth from −10% up is worth more.' : ', it needs ' + grow + ' growth a year.') + tail;
    v.xpw = Math.max(1.1, [...s.dp].reduce((a, c) => a + ('.,'.includes(c) ? 0.27 : c === '1' ? 0.385 : 0.585), 0.09)).toFixed(2) + 'em';
    v.xfb = bad < 0 ? 'Every figure is an input. Change one and the answer moves.' : v.xfm;
    // how it works
    v.xm = () => this.setState({ dho: !s.dho }); v.xme = s.dho ? 'true' : 'false'; v.xmd = s.dho ? 'grid' : 'none'; v.xmt = s.dho ? 'rotate(45deg)' : 'rotate(0deg)';
  }
  state = { open: [0, 5, 10], tab: 0, bps: 100, shot: 0, fig: 5, page: -1, unit: 0, amc: 0, ...this.D0 };
  // return, companies, share of the ten biggest, share in banks, shares we both own, their total weight, ten biggest
  AM = [['Parag Parikh','Parag Parikh Flexi Cap Fund','2.9%',56,53.25,'23%',[3,7],'0.05%',[['HDFC Bank',8.59],['ICICI Bank',6.00],['ITC',5.83],['Power Grid',5.40],['Bajaj Holdings',5.19],['Coal India',4.97],['Kotak Bank',4.90],['Mahindra',4.36],['HCL Tech',4.14],['DLF',3.87]]],
    ['HDFC','HDFC Flexi Cap Fund','5.9%',88,45.23,'30%',[],'',[['ICICI Bank',9.64],['HDFC Bank',6.71],['Axis Bank',5.51],['State Bank',4.06],['Kotak Bank',3.61],['Eternal',3.60],['SBI Life',3.14],['IndiGo',3.03],['L&T',2.98],['Bharti Airtel',2.95]]],
    ['SBI','SBI Flexicap Fund','2.9%',55,38.80,'24%',[1,2,3,9],'4.3%',[['ICICI Bank',8.31],['HDFC Bank',6.54],['Bharti Airtel',3.80],['L&T',3.51],['Reliance',2.95],['MCX',2.88],['Coforge',2.82],['Bajaj Finance',2.71],['JSW Infra',2.65],['Eicher Motors',2.63]]],
    ['ICICI Pru','ICICI Prudential Flexi Cap Fund','9.6%',78,43.77,'18%',[],'',[['TVS Motor',9.67],['ICICI Bank',7.43],['Mahindra',4.30],['Maruti Suzuki',4.08],['HDFC Bank',3.39],['Eternal',3.38],['DMart',3.24],['Axis Bank',3.07],['Bharti Airtel',2.75],['Lenskart',2.46]]],
    ['Kotak','Kotak Flexi Cap Fund','0.5%',56,43.43,'25%',[],'',[['ICICI Bank',6.30],['HDFC Bank',5.87],['Bharat Electronics',4.85],['State Bank',4.71],['Eternal',4.54],['Jindal Steel',3.70],['L&T',3.57],['Solar Industries',3.41],['Axis Bank',3.31],['Bharti Airtel',3.17]]],
    ['Nippon','Nippon India Flexi Cap Fund','3.4%',82,37.80,'24%',[1,3,9],'3.9%',[['ICICI Bank',8.25],['HDFC Bank',7.64],['Axis Bank',4.06],['Reliance',3.62],['L&T',2.70],['Mahindra',2.57],['Eternal',2.41],['Motherson',2.21],['State Bank',2.21],['Bharti Airtel',2.13]]]];
  MINE = ['Kalyan Jewellers','BHEL','Aurobindo Pharma','HAL (Hindustan Aeronautics)','J&K Bank','Bank of Baroda','Jindal Saw','ONGC','Angel One','Vedanta'];
  RET = [['+17.8%','₹1.18 crore'],['+9.6%','₹1.10 crore'],['+5.9%','₹1.06 crore'],['+3.4%','₹1.03 crore'],['+2.9%','₹1.03 crore'],['+2.9%','₹1.03 crore'],['+0.5%','₹1.01 crore'],['−1.6%','₹98.4 lakh']];
  raceRef = (el) => { this.raceEl = el; };
  PAGES = ['What geopolitical risk costs, my published paper.', 'An equity report written by my Research Desk.', 'Financing a 10-acre polyhouse, a project finance model.', 'Nine companies on one portal.', 'Alpha Strike Fund, a simulated portfolio.', 'Cash Trapped in Transit, a study of listed logistics companies.', 'Companies worth buying, 17+ screened.', 'What one share is worth, a DCF model.'];
  fanRef = (el) => { this.fanEl = el; };
  threadRef = (el) => { this.path = el; };
  componentDidMount() {
    const f = this.fanEl; if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (f) { let q = false, x = 0; this.move = (e) => { x = e.clientX; if (q) return; q = true; requestAnimationFrame(() => { q = false; const r = f.getBoundingClientRect(); f.style.setProperty('--m', (((x - r.left) / r.width) * 2 - 1).toFixed(3)); }); }; f.addEventListener('pointermove', this.move); }
    // the yellow line draws itself the first time it comes into view
    const rc = this.raceEl; if (rc && typeof IntersectionObserver !== 'undefined') { this.ro = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { rc.setAttribute('data-go', 'true'); this.ro.disconnect(); } }, { threshold: .25 }); this.ro.observe(rc); }
    const p = this.path; if (p && p.getTotalLength && typeof IntersectionObserver !== 'undefined') {
      p.setAttribute('pathLength', '1');
      this.io = new IntersectionObserver((e) => { if (!e.some((x) => x.isIntersecting)) return; this.io.disconnect(); if (p.animate) p.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 1500, easing: 'cubic-bezier(.5,0,.2,1)' }); }, { threshold: .6 }); this.io.observe(p);
    }
  }
  componentWillUnmount() { if (this.fanEl && this.move) this.fanEl.removeEventListener('pointermove', this.move); this.io && this.io.disconnect(); this.ro && this.ro.disconnect(); }
  CAPS = ['Six years of results, read straight from the PDFs.', 'Three cases, every assumption open to change, and the value of one share.', 'An 8-page report, an Excel model with 905 live formulas and a 14-slide deck.'];
  // line, year, ₹ crore, ₹ crore in full, page, own report?, printed line before / the figure / after
  FIGS = [["Revenue","FY2021","3,288","3,288.13","1,839",0,"Revenue from Operations 27 4,41,049","3,28,813",""],
    ["Revenue","FY2022","4,410","4,410.49","1,839",1,"Revenue from Operations 27","4,41,049","3,28,813"],
    ["Revenue","FY2023","5,172","5,172.22","1,493",1,"Revenue from Operations 27","5,17,222","4,41,049"],
    ["Revenue","FY2024","5,268","5,267.83","1,119",1,"Revenue from Operations 27","5,26,783","5,17,222"],
    ["Revenue","FY2025","5,720","5,720.18","725",1,"Revenue from Operations 27","5,72,018","5,26,783"],
    ["Revenue","FY2026","6,141","6,140.88","335",1,"Revenue from Operations 27","6,14,088","5,72,018"],
    ["Profit for the year","FY2021","102","101.81","1,839",0,"PROFIT FOR THE YEAR 38,221","10,181",""],
    ["Profit for the year","FY2022","382","382.21","1,839",1,"PROFIT FOR THE YEAR","38,221","10,181"],
    ["Profit for the year","FY2023","371","370.53","1,493",1,"PROFIT FOR THE YEAR","37,053","38,221"],
    ["Profit for the year","FY2024","301","301.01","1,119",1,"PROFIT FOR THE YEAR","30,101","37,053"],
    ["Profit for the year","FY2025","252","252.42","725",1,"PROFIT FOR THE YEAR","25,242","30,101"],
    ["Profit for the year","FY2026","247","247.39","335",1,"PROFIT FOR THE YEAR","24,739","25,242"],
    ["Cash from operations","FY2021","750","750.18","1,840",0,"Net cash generated from Operating activities 85,979","75,018",""],
    ["Cash from operations","FY2022","860","859.79","1,840",1,"Net cash generated from Operating activities","85,979","75,018"],
    ["Cash from operations","FY2023","717","716.74","1,494",1,"Net cash generated from Operating activities","71,674","85,979"],
    ["Cash from operations","FY2024","847","846.73","1,120",1,"Net cash generated from Operating activities","84,673","71,674"],
    ["Cash from operations","FY2025","735","735.12","726",1,"Net cash generated from Operating activities","73,512","84,673"],
    ["Cash from operations","FY2026","810","810.25","336",1,"Net cash generated from Operating activities","81,025","73,512"],
    ["Trade receivables","FY2021","518","517.92","1,838",0,"Trade Receivables 10 58,001","51,792",""],
    ["Trade receivables","FY2022","580","580.01","1,838",1,"Trade Receivables 10","58,001","51,792"],
    ["Trade receivables","FY2023","637","636.66","1,492",1,"Trade Receivables 10","63,666","58,001"],
    ["Trade receivables","FY2024","670","670.43","1,118",1,"Trade Receivables 10","67,043","63,666"],
    ["Trade receivables","FY2025","786","786.09","724",1,"Trade Receivables 10","78,609","67,043"],
    ["Trade receivables","FY2026","918","918.25","334",1,"Trade Receivables 10","91,825","78,609"],
    ["Total assets","FY2021","2,897","2,897.43","1,838",0,"TOTAL 2,82,876","2,89,743",""],
    ["Total assets","FY2022","2,829","2,828.76","1,838",1,"TOTAL","2,82,876","2,89,743"],
    ["Total assets","FY2023","3,223","3,223.04","1,492",1,"TOTAL","3,22,304","2,82,876"],
    ["Total assets","FY2024","3,461","3,460.90","1,118",1,"TOTAL","3,46,090","3,22,304"],
    ["Total assets","FY2025","3,663","3,662.76","724",1,"TOTAL","3,66,276","3,46,090"],
    ["Total assets","FY2026","4,127","4,126.85","334",1,"TOTAL","4,12,685","3,66,276"]];
  QS = [
    ['How wide could the outcome be?', 'A Monte Carlo simulation runs the project many times over, so the answer is a range and not one hopeful number.'],
    ['What does the subsidy change?', 'The National Horticulture Board (NHB) subsidy is modelled as its own part of the funding.'],
    ['How does the loan get paid back?', 'A loan amortisation schedule splits every payment into interest and principal.'],
    ['Does the cash cover the loan?', 'DSCR, the debt service coverage ratio, compares the project’s cash with its loan payments.'],
    ['Which proposal is stronger?', 'The model compares 2 consultant proposals for the same 10-acre project.'],
  ];
  toggle(i) {
    const col = Math.min(2, Math.floor(i / 5)), o = this.state.open.slice();
    o[col] = o[col] === i ? -1 : i; this.setState({ open: o });
  }
  renderVals() {
    const s = this.state, v = { };
    for (let i = 0; i < 16; i++) {
      const on = s.open[Math.min(2, Math.floor(i / 5))] === i;
      v['r' + i] = () => this.toggle(i); v['d' + i] = on ? 'block' : 'none'; v['e' + i] = on ? 'true' : 'false';
      v['b' + i] = on ? '#e9eef7' : 'transparent'; v['t' + i] = on ? 'rotate(45deg)' : 'rotate(0deg)';
    }
    for (let i = 0; i < 5; i++) {
      const on = s.tab === i;
      v['q' + i] = () => this.setState({ tab: i }); v['qp' + i] = on ? 'true' : 'false';
      v['qb' + i] = on ? '#ffffff' : '#d5deed'; v['qw' + i] = on ? '700' : '500';
    }
    for (let i = 0; i < 3; i++) {
      const on = s.shot === i;
      v['s' + i] = () => this.setState({ shot: i }); v['sp' + i] = on ? 'true' : 'false'; v['sv' + i] = on ? 'visible' : 'hidden';
      v['sb' + i] = on ? '#ffffff' : '#234672'; v['sc' + i] = on ? '#0b1d36' : '#ffffff'; v['sw' + i] = on ? '700' : '500';
    }
    v.shotCap = this.CAPS[s.shot];
    this.FIGS.forEach((f, i) => {
      const on = s.fig === i;
      v['f' + i] = () => this.setState({ fig: i }); v['fp' + i] = on ? 'true' : 'false';
      v['fb' + i] = on ? '#ecc766' : 'transparent'; v['fc' + i] = '#0f1f38';
    });
    const F = this.FIGS[s.fig];
    v.fName = F[0] + ', ' + F[1]; v.fVal = '₹' + F[3] + ' crore'; v.fPre = F[6]; v.fNum = F[7]; v.fPost = F[8];
    v.fWhere = 'Page ' + F[4] + ' of 1,898, in the ' + (F[5] ? F[1] + ' report' : 'FY' + (+F[1].slice(2) + 1) + ' report’s prior-year column') + '. Printed in ₹ lakh.';
    // one figure, followed from page to chart
    const mt = Math.floor(s.fig / 6), row = this.FIGS.slice(mt * 6, mt * 6 + 6), num = (f) => +f[3].replace(/,/g, ''), hi = Math.max(...row.map(num));
    v.fShort = '₹' + F[3]; v.td = 'M200 150 H 652 C 688 150, 668 300, 704 300 H ' + (742 + (s.fig % 6) * 47);
    row.forEach((f, y) => { const h = (num(f) / hi) * 88; v['yh' + y] = h.toFixed(1) + '%'; v['yb' + y] = 'calc(' + h.toFixed(1) + '% + 5px)'; v['yv' + y] = f[2]; v['yp' + y] = s.fig === mt * 6 + y ? 'true' : 'false'; v['yk' + y] = () => this.setState({ fig: mt * 6 + y }); });
    for (let m = 0; m < 5; m++) { v['mp' + m] = m === mt ? 'true' : 'false'; v['mk' + m] = () => this.setState({ fig: m * 6 + (s.fig % 6) }); }
    // the fund against the index and real funds
    v.race = this.raceRef; this.RET.forEach((x, i) => { v['rv' + i] = x[s.unit]; }); for (let i = 0; i < 2; i++) { v['um' + i] = s.unit === i ? 'true' : 'false'; v['uk' + i] = () => this.setState({ unit: i }); }
    const A = this.AM[s.amc], sum = A[8].reduce((a, x) => a + x[1], 0);
    for (let i = 0; i < 6; i++) { v['am' + i] = s.amc === i ? 'true' : 'false'; v['ak' + i] = () => this.setState({ amc: i }); }
    A[8].forEach(([n, w], i) => { v['tn' + i] = n; v['tw' + i] = w; v['tp' + i] = w.toFixed(1) + '%'; });
    v.asn = A[0]; v.afn = A[1]; v.trw = (100 - sum).toFixed(2); v.trn = (A[3] - 10) + ' more companies, plus cash and other assets'; v.trp = (100 - sum).toFixed(1) + '%';
    v.c0 = A[2]; v.c1 = A[3]; v.c2 = Math.round(A[4]) + '%'; v.c3 = A[5];
    this.MINE.forEach((n, i) => { v['mb' + i] = A[6].includes(i) ? '#ecc766' : '#dce6f1'; });
    const nm = A[6].map((i) => this.MINE[i]), list = nm.length > 1 ? nm.slice(0, -1).join(', ') + ' and ' + nm[nm.length - 1] : nm[0];
    v.both = nm.length ? 'We both own ' + list + ', in yellow. They are ' + A[7] + ' of its money.' : 'We have no shares in common. I took a completely different route.';
    // pull a page out of the fan
    v.fan = this.fanRef; v.thread = this.threadRef; v.pgo = s.page >= 0 ? 'true' : 'false'; v.pgd = s.page >= 0 ? 'block' : 'none'; v.pgn = this.PAGES[s.page] || '';
    for (let i = 0; i < 8; i++) { v['pg' + i] = s.page === i ? 'true' : 'false'; v['po' + i] = () => this.setState({ page: s.page === i ? -1 : i }); }
    v.qHead = this.QS[s.tab][0]; v.qText = this.QS[s.tab][1];
    const val = 7 / (7 + s.bps / 100);
    v.bps = s.bps; v.drop = ((1 - val) * 100).toFixed(1) + '%'; v.setBps = (e) => this.setState({ bps: +e.target.value });
    v.mx = (s.bps * 3).toFixed(1); v.my = (20 + (1 - val) * 1200).toFixed(1);
    this.dcfVals(v);
    // the guided DCF: what each step holds, and what to make of it
    {
      const k = s.dc || 'base', set = this.dSetup(s), r = this.E.runValuation(set).scen[k], i = r.inputs, f = set.facts, n0 = (x) => this.dIn(x, Math.abs(x) < 100 ? 1 : 0), pc = (x) => this.dPc(x);
      const [g, , w, t] = s.dn[k], y5 = r.ok ? r.rows[4] : null, need = r.ok ? r.rows.slice(0, 5).reduce((a, x) => a + x.capex - x.dep + x.dnwc, 0) : 0, name = { worst: 'Worst', base: 'Base', best: 'Best' }[k];
      v.g0 = '₹' + n0(f.rev) + ' crore of revenue, ' + this.dP(s.dv[1]) + ' EBITDA margin'; v.g1 = name + ' case: ' + pc(g / 100) + ' growth, margin to ' + pc(i.mT);
      v.g2 = name + ' case: ' + pc(w / 100) + ' a year'; v.g3 = name + ' case: ' + pc(t / 100) + ' growth for good';
      v.xfw = /needs a number/.test(v.xfm) ? 'watch' : '';
      v.n1 = !y5 ? 'These inputs do not work together yet.' : 'Revenue goes from ₹' + n0(f.rev) + ' crore to ₹' + n0(y5.rev) + ' crore by year 5. ' + (need > 0 ? 'Growing that much takes ₹' + n0(need) + ' crore of new capital.' : 'It needs no new capital to get there.') + (g > 10 ? ' That is faster than India’s economy, about 10% a year before inflation is taken out, so have a reason for it.' : '');
      v.n1w = g > 10 || !y5 ? 'watch' : '';
      const gap = w - t; v.n2 = 'At ' + pc(w / 100) + ', ₹100 arriving in ten years is worth ₹' + (100 / (1 + w / 100) ** 10).toFixed(0) + ' today.' + (gap < 5 ? ' It is only ' + gap.toFixed(1) + ' points above growth after year ten, so small changes will swing the value a lot.' : ''); v.n2w = gap < 5 ? 'watch' : '';
      const sh = r.ok && r.ev > 0 ? r.tvShare : NaN; v.n3 = !(sh >= 0) ? 'On these inputs the business makes no cash to value.' : Math.round(sh * 100) + '% of the value comes after year ten.' + (sh > 0.75 ? ' That is a lot to rest on one assumption.' : ' The rest comes from years you can check.'); v.n3w = !(sh >= 0) || sh > 0.75 ? 'watch' : '';
    }
    // the small DCF card at the top moves the base case
    const hb = this.E.runValuation(this.dSetup(s)).scen.base.perShare;
    v.xhv = this.dRs(hb); v.xhg = this.dPc(s.dn.base[0] / 100); v.xhs = s.dn.base[0]; v.xhc = (e) => this.setState({ dc: 'base', dn: { ...s.dn, base: [+e.target.value, ...s.dn.base.slice(1)] } });
    return v;
  }
}

{
  const page = new Portfolio(), jobs = [];
  let v = page.renderVals();
  for (const el of document.querySelectorAll('[data-live]')) for (const a of [...el.attributes]) {
    if (!a.name.startsWith('data-b-')) continue;
    const name = a.name.slice(7), key = a.value;
    if (name === 'ref') v[key](el);
    else if (name.startsWith('on')) el.addEventListener(name === 'onchange' ? 'input' : name.slice(2), (e) => v[key](e));
    else if (name === 'text') jobs.push(() => { const t = String(v[key]); if (el.textContent !== t) el.textContent = t; });
    else if (name === 'value') jobs.push(() => { if (el.value !== String(v[key])) el.value = v[key]; });
    else if (name === 'hidden') jobs.push(() => { el.hidden = !!v[key]; });
    else jobs.push(() => {
      const t = key.includes('{') ? key.replace(/\{(\w+)\}/g, (_, k) => v[k]) : String(v[key]);
      if (el.getAttribute(name) !== t) el.setAttribute(name, t);
    });
  }
  page.paint = () => { v = page.renderVals(); jobs.forEach((job) => job()); };
  page.paint();
  page.componentDidMount();
}

/* the header menu, and the steps of the guided DCF */
{
  document.documentElement.classList.add('js');
  const mb = document.querySelector('.mb'), menu = document.getElementById('menu');
  const open = (on) => { mb.setAttribute('aria-expanded', on); mb.setAttribute('aria-label', on ? 'Close menu' : 'Menu'); menu.dataset.open = on; document.body.classList.toggle('lock', on); };
  if (mb) {
    const head = document.querySelector('.nav'), wide = matchMedia('(min-width:1121px)');
    mb.addEventListener('click', () => { const on = mb.getAttribute('aria-expanded') !== 'true'; head.style.setProperty('--up0', Math.max(0, head.getBoundingClientRect().top) + 'px'); open(on); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mb.getAttribute('aria-expanded') === 'true') { open(false); mb.focus(); } });
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
    head.addEventListener('focusout', (e) => { if (menu.dataset.open === 'true' && e.relatedTarget && !head.contains(e.relatedTarget)) open(false); });
    wide.addEventListener('change', () => open(false));
  }
  const steps = [...document.querySelectorAll('.stp')];
  const show = (i, go) => {
    steps.forEach((x, j) => { x.dataset.on = i === j; x.querySelector('h2 button').setAttribute('aria-expanded', i === j); });
    if (go && steps[i]) { const b = steps[i].querySelector('h2 button'), bar = document.querySelector('.ans').getBoundingClientRect().bottom; b.focus({ preventScroll: true }); if (b.getBoundingClientRect().top < bar) scrollBy(0, b.getBoundingClientRect().top - bar - 8); }
  };
  steps.forEach((x, i) => x.querySelector('h2 button').addEventListener('click', () => show(x.dataset.on === 'true' ? -1 : i)));
  document.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', () => show(+b.dataset.next, true)));
}

/* report pages, opened large */
{
  const box = document.getElementById('view'), list = [...document.querySelectorAll('#pgs button')];
  if (box && list.length) {
    let at = 0;
    const put = (i) => { at = (i + list.length) % list.length; const m = list[at].querySelector('img'); document.getElementById('vimg').src = m.src; document.getElementById('vimg').alt = list[at].textContent.trim(); document.getElementById('vcap').textContent = list[at].textContent.trim(); box.scrollTop = 0; };
    list.forEach((b, i) => b.addEventListener('click', () => { put(i); box.showModal(); }));
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b ? b.dataset.d === '0' : e.target === box) { box.close(); return; } if (b) put(at + +b.dataset.d); });
    box.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') put(at + 1); if (e.key === 'ArrowLeft') put(at - 1); });
    box.addEventListener('close', () => list[at].focus());
  }
}

/* on a phone the detail folds away; on a wide screen it is open, apart from the notes on each project card */
{
  const phone = matchMedia('(max-width:640px)'), folds = [...document.querySelectorAll('.fold')];
  const set = () => folds.forEach((d) => { const more = d.classList.contains('asx'); d.open = (!phone.matches && !more) || 'keep' in d.dataset; d.firstElementChild.tabIndex = phone.matches || more ? 0 : -1; });
  if (folds.length) { set(); phone.addEventListener('change', set); }
}

