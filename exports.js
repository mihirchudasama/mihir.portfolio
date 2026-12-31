/* Equity Research Desk: shared report content and the Excel workbook (built in the browser).
 *
 * buildExcel(result, {ExcelJS, JSZip, company, files, valuation}) -> ArrayBuffer   (ExcelJS 4.4)
 * report.js adds buildPdf; deck.js adds buildPptx.
 *
 * Every formula is written with the value the app computed as its cached result, so viewers that
 * do not recalculate (previews, Protected View) still show the right numbers.
 * Valuation is a model on stated assumptions. Nothing here is a buy or sell recommendation.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const isNum = ER.isNum;

  // ---------------------------------------------------------------- palette and formats
  // the website's colours: ink for words, blue for what matters, yellow for the figure to look at; S1-S3 are the chart series
  const C = { INK: "0C1A3A", BLUE: "1F5BE0", SKY: "DFE9FF", MIST: "F3F6FB", SUN: "FFD35C", CORAL: "FF8562", S1: "1F5BE0", S2: "A9C3FA", S3: "0C1A3A", LINE2: "6594F4", GREY: "53607C", LIGHT: "93A0B8", RULE: "DFE5EF",
    OK: "0B6B45", WARN: "8A5300", BAD: "B3300F" };
  const SERIES = [C.S1, C.S2, C.S3];
  /** Shade for a value grid: the higher the value against the middle one, the deeper the blue. */
  const shade = (v, mid) => { const t = mid > 0 ? v / mid - 1 : 0; return t > 0.3 ? "BDD0FB" : t > 0.1 ? "DFE9FF" : t > 0.03 ? "EBF1FF" : t > -0.03 ? "F3F6FB" : "FFFFFF"; };
  const nIN0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const nIN1 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nIN2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fin = (v) => isNum(v);
  // ₹ crore amounts: whole crore for large companies, decimals for small ones (set per company by setScale)
  let CR_DP = 0;
  function setScale(result) {
    const P = result && result.panels && result.panels[result.basis];
    const vals = P && P.rows.revenue_from_operations ? Object.values(P.rows.revenue_from_operations).filter(fin).map(Math.abs) : [];
    const rev = vals.length ? Math.max(...vals) : 0;
    CR_DP = !rev || rev >= 1000 ? 0 : rev >= 100 ? 1 : 2;
    return CR_DP;
  }
  const crFmt = (v, dp = CR_DP) => { const r = +(+v).toFixed(dp); return (r === 0 ? 0 : r).toLocaleString("en-IN", { minimumFractionDigits: dp, maximumFractionDigits: dp }); };
  const nCr = { format: (v) => (fin(v) ? crFmt(v) : "–") };
  const neg = (v) => +(+v).toFixed(CR_DP) < 0;
  const cr = (v) => (fin(v) ? (neg(v) ? `(${crFmt(-v)})` : crFmt(v)) : "–");
  const num = (v) => (fin(v) ? (neg(v) ? `−${crFmt(-v)}` : crFmt(v)) : "–");
  const rsCr = (v) => (fin(v) ? `${neg(v) ? "−" : ""}₹${crFmt(Math.abs(v))} cr` : "–");
  const rs = (v) => (fin(v) ? `${v < 0 ? "−" : ""}₹${nIN0.format(Math.abs(v))}` : "–");
  const pc = (v, d = 1) => (fin(v) ? `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const xx = (v, d = 1) => (fin(v) ? `${v.toFixed(d)}x` : "–");
  const signPct = (v, d = 1) => (fin(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const signPp = (v, d = 1) => (fin(v) ? `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)} pp` : "–");
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const today = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const F = { cr, num, rs, pc, xx, signPct, signPp, cap1, nIN0, nIN1, nIN2, nCr, rsCr, today, crDp: () => CR_DP };

  const STATEMENT_ROWS = {
    "Income statement": [
      ["Revenue from operations", "revenue_from_operations"], ["Other income", "other_income"], ["Total income", "total_income"],
      ["Freight, handling & servicing", "freight_handling_servicing"], ["Employee benefits", "employee_benefits_expense"],
      ["Finance costs", "finance_costs"], ["Depreciation & amortisation", "depreciation_amortisation"], ["Other expenses", "other_expenses"],
      ["Total expenses", "total_expenses"], ["Profit before exceptional items & tax", "profit_before_exceptional_and_tax"],
      ["Exceptional items (as printed)", "exceptional_items"], ["Profit before tax", "profit_before_tax"], ["Current tax", "current_tax"],
      ["Total tax expense", "tax_expense"], ["Profit for the year", "profit_after_tax"], ["Total comprehensive income", "total_comprehensive_income"],
      ["Profit attributable to owners", "profit_owners"], ["EPS basic & diluted (₹, not scaled)", "eps_basic_diluted"], ["Shares used for EPS (number)", "shares_basic_nos"],
    ],
    "Balance sheet": [
      ["Property, plant & equipment", "ppe"], ["Capital work-in-progress", "cwip"], ["Right-of-use assets", "right_of_use_assets"],
      ["Other intangible assets", "other_intangible_assets"], ["Deferred tax assets", "deferred_tax_assets"], ["Inventories", "inventories"],
      ["Current investments", "current_investments"], ["Trade receivables", "trade_receivables"], ["Cash & cash equivalents", "cash_and_equivalents"],
      ["Other bank balances", "other_bank_balances"], ["Total assets", "total_assets"], ["Equity share capital", "equity_share_capital"],
      ["Other equity", "other_equity"], ["Non-controlling interest", "non_controlling_interest"], ["Borrowings, non-current", "borrowings_non_current"],
      ["Lease liabilities, non-current", "lease_liabilities_non_current"], ["Borrowings, current", "borrowings_current"],
      ["Lease liabilities, current", "lease_liabilities_current"], ["Trade payables, MSME", "trade_payables_msme"],
      ["Trade payables, others", "trade_payables_others"], ["Trade payables (single line)", "trade_payables_total"],
      ["Total equity & liabilities", "total_equity_and_liabilities"],
    ],
    "Cash flow (outflows negative, as printed)": [
      ["Profit before tax (cash flow)", "cf_profit_before_tax"], ["Cash generated from operations", "cash_generated_from_operations"],
      ["Taxes paid", "taxes_paid"], ["Net cash from operating activities", "cash_from_operations"], ["Capex (PP&E and intangibles)", "capex"],
      ["Proceeds from sale of PP&E", "proceeds_from_ppe_sale"], ["Net cash from investing activities", "cash_from_investing"],
      ["Lease principal paid", "lease_principal_paid"], ["Lease interest paid", "lease_interest_paid"], ["Interest paid", "interest_paid"],
      ["Dividends paid", "dividends_paid"], ["Net cash from financing activities", "cash_from_financing"], ["Net change in cash", "cash_net_change"],
      ["Opening cash", "cash_opening"], ["Closing cash", "cash_closing"],
    ],
  };

  // ---------------------------------------------------------------- shared content
  function context(result) {
    setScale(result);
    const basis = result.basis, P = result.panels[basis], R = result.ratios[basis], Y = P.years;
    return { basis, P, R, years: Y, y0: Y[0], y1: Y[Y.length - 1], yp: Y[Y.length - 2] };
  }
  const gv = (c, k, y) => (c.P.rows[k] && isNum(c.P.rows[k][y]) ? c.P.rows[k][y] : NaN);
  const rv = (c, k, y) => (c.R[k] && isNum(c.R[k][y]) ? c.R[k][y] : NaN);

  function kpis(c) {
    const { y1, yp } = c;
    return [
      [`Revenue ${y1}`, `₹${nCr.format(gv(c, "revenue_from_operations", y1))} cr`, isNum(rv(c, "Revenue growth", y1)) || !yp ? `${signPct(rv(c, "Revenue growth", y1))} vs ${yp}` : `${ER.missingYears([yp, y1]).join(", ")} missing`],
      ["EBITDA margin", pc(rv(c, "EBITDA margin", y1)), `${signPp(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp))} vs ${yp}`],
      ["Return on equity", pc(rv(c, "ROE", y1)), `${signPp(rv(c, "ROE", y1) - rv(c, "ROE", yp))} vs ${yp}`],
      ["Net debt / EBITDA", xx(rv(c, "Net debt incl. leases / EBITDA", y1), 2), `incl. leases; ${xx(rv(c, "Net debt incl. leases / EBITDA", yp), 2)} in ${yp}`],
    ];
  }

  function observations(c) {
    const { y0, y1, years } = c;
    const n = ER.yearNo(y1) - ER.yearNo(y0);
    const r0 = gv(c, "revenue_from_operations", y0), r1 = gv(c, "revenue_from_operations", y1);
    const cagr = r0 > 0 && n ? (r1 / r0) ** (1 / n) - 1 : NaN;
    const g = years.map((y) => [y, rv(c, "Revenue growth", y)]).filter(([, v]) => isNum(v));
    const gmin = g.reduce((a, b) => (b[1] < a[1] ? b : a), g[0]), gmax = g.reduce((a, b) => (b[1] > a[1] ? b : a), g[0]);
    const em = years.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const peak = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const roe = years.map((y) => [y, rv(c, "ROE", y)]).filter(([, v]) => isNum(v));
    const roce = years.map((y) => [y, rv(c, "ROCE (pre-tax)", y)]).filter(([, v]) => isNum(v));
    const cc = years.map((y) => rv(c, "CFO / EBITDA", y)).filter(isNum);
    const nd = rv(c, "Net debt excl. leases", y1);
    return {
      cagr, gmin, gmax, peak,
      growth: [
        `Revenue ${r1 >= r0 ? "rose" : "fell"} from ₹${nCr.format(r0)} cr in ${y0} to ₹${nCr.format(r1)} cr in ${y1}${n > 1 ? `, a ${pc(cagr)} compound annual rate` : ` (${signPct(r1 / r0 - 1)})`}.`,
        g.length > 1 ? `Annual growth ranged from ${pc(gmin[1])} (${gmin[0]}) to ${pc(gmax[1])} (${gmax[0]}).` : "",
      ].filter(Boolean),
      margins: [
        em.length ? `EBITDA margin peaked at ${pc(peak[1])} in ${peak[0]} and was ${pc(rv(c, "EBITDA margin", y1))} in ${y1}.` : "",
        `PAT margin moved from ${pc(rv(c, "PAT margin", y0))} in ${y0} to ${pc(rv(c, "PAT margin", y1))} in ${y1}.`,
      ].filter(Boolean),
      returns: roe.length && roce.length ? [`ROE moved from ${pc(roe[0][1])} in ${roe[0][0]} to ${pc(roe[roe.length - 1][1])} in ${y1}; pre-tax ROCE from ${pc(roce[0][1])} to ${pc(roce[roce.length - 1][1])}.`] : [],
      cash: [
        cc.length ? `Operating cash flow was ${xx(rv(c, "CFO / EBITDA", y1), 2)} EBITDA in ${y1} (range ${xx(Math.min(...cc), 2)}–${xx(Math.max(...cc), 2)}).` : "",
        `Free cash flow after lease payments was ${num(rv(c, "FCF after leases", y1)).replace(/^(−?)/, "$1₹")} cr in ${y1}; capex was ${pc(rv(c, "Capex / revenue", y1))} of revenue.`,
      ].filter(Boolean),
      balance: [
        (gv(c, "d_lease_liabilities", y1) > 0
          ? (isNum(nd) && nd < 0 ? `Excluding leases the company had net cash of ₹${nCr.format(-nd)} cr in ${y1}` : `Net debt excluding leases was ₹${nCr.format(nd)} cr in ${y1}`) +
            `; lease liabilities were ₹${nCr.format(gv(c, "d_lease_liabilities", y1))} cr.`
          : (isNum(nd) && nd < 0 ? `The company had net cash of ₹${nCr.format(-nd)} cr in ${y1}` : `Net debt was ₹${nCr.format(nd)} cr in ${y1}`) + " and no lease liabilities."),
        `Receivable days were ${rv(c, "Receivable days", y1).toFixed(0)} in ${y1} versus ${rv(c, "Receivable days", y0).toFixed(0)} in ${y0}.`,
      ],
    };
  }

  /** Findings as checks: lines that differ between two files count once per statement and year. */
  function checkList(result) {
    const seen = new Set();
    return result.findings.filter((x) => {
      if (x.rule !== "source_conflict") return true;
      const k = `${x.basis}|${x.fy}|${(x.detail && x.detail.stmt) || ""}`;
      return !seen.has(k) && !!seen.add(k);
    });
  }

  function quality(result) {
    const f = checkList(result), pending = result.items.filter((i) => i.status === "Pending");
    const qs = result.quality || [];
    const count = (s) => qs.filter((q) => q.status === s).length;
    return {
      checks: f.length, passed: f.filter((x) => x.severity === "info").length, errors: f.filter((x) => x.severity === "error").length,
      warnings: f.filter((x) => x.severity === "warning").length,
      values: result.obs.length, pages: new Set(result.sources.map((s) => `${s.docIdx}:${s.page}`)).size, pending,
      status: pending.length ? `PAUSED: ${pending.length} review item(s) pending` : "APPROVED",
      pass: count("pass"), watch: count("watch"), flag: count("flag"), na: count("na"), total: qs.length,
      flagged: qs.filter((q) => q.status === "flag"), watched: qs.filter((q) => q.status === "watch"),
    };
  }

  /** The valuation the exports show: setup (inputs) plus the engine's results. */
  function valuationPack(result, setup) {
    const s = setup || result.valuation;
    if (!s || !s.facts) return null;
    const res = ER.runValuation(s);
    result.noDcf = res.unsuitable; // banks, insurers and holding companies: the files carry the reason instead of a value
    if (res.unsuitable) return null;
    return { s, f: s.facts, mk: s.market, res, keys: Object.keys(s.scen) };
  }

  /** What the share price implies. "above": no growth tried reaches the price. "below": even shrinking, the shares are worth more than the price. */
  function implied(r) {
    const g = r.impliedGrowthStatus, m = r.impliedMarginStatus, p = rs(r.price);
    return {
      growth: isNum(r.impliedGrowth) ? pc(r.impliedGrowth) : { above: "Over 60%", below: "Under −10%" }[g] || "–",
      margin: isNum(r.impliedMargin) ? pc(r.impliedMargin) : { above: "Over 80%", below: "Under −20%" }[m] || "–",
      head: isNum(r.impliedGrowth) ? `${p} needs ${pc(r.impliedGrowth)} revenue growth a year for five years`
        : g === "below" ? `${p} is below the model, even if revenue falls 10% a year` : `${p} is beyond reach on growth alone`,
      line: g === "below" ? `At ${p} the price is lower than the base case, even if revenue falls 10% a year for five years.`
        : g === "above" ? `At ${p} the price is higher than the base case can reach, even with revenue growing 60% a year for five years.` : "",
    };
  }

  const ppTxt = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pp`;
  /** How each default assumption was set (for notes in the workbook, report and deck). */
  function howSet(vp) {
    const f = vp.f, V = ER.RULES.VALUATION.scenarios, mk = vp.mk;
    return {
      prob: "Scenario weights; they should add up to 100%.",
      g1: `Base: median yearly revenue growth (${pc(f.gMedian)})${f.histWeight < 1 ? ", blended with long-run nominal GDP because the record is short" : ""}. Worst ${ppTxt(V.worst.growth_shift)}, best ${ppTxt(V.best.growth_shift)}.`,
      gT: `Kept below long-run nominal GDP (${pc(mk.nominal_gdp)}) and at least 2 pp below WACC. Years 6–10 fade to it.`,
      mT: `Today ${pc(f.m0)}. Worst: 5-year low less 1 pp. Base: 5-year median (${pc(f.mMid)}). Best: 5-year upper quartile (${pc(f.mHigh)}).`,
      dep: "3-year average of (depreciation − lease principal repaid) / revenue: depreciation on owned assets.",
      s2c: `${f.s2cRead ? `Revenue / (equity + borrowings − cash). Base and best: 5-year median (₹${f.s2cMid.toFixed(2)}). Worst: 5-year low (₹${f.s2cLow.toFixed(2)}). Capped at ₹${ER.RULES.VALUATION.capital_cap}.` : "Capital was not read, so a neutral default is used."} Growth in years 1–5 is paid for at this rate.`,
      nwc: `(Receivables + inventory − payables) / revenue, latest year. Worst ${ppTxt(V.worst.nwc_shift)}.`,
      waccShift: "Added to the WACC worked out from the market inputs.",
      ronicSpread: isNum(f.roic) ? `Return on capital today is ${pc(f.roic)} (3-year average). After year 10, new investment keeps none of the excess over WACC (worst), half (base) or all of it (best), capped at ${(ER.RULES.VALUATION.ronic_cap * 100).toFixed(0)} pp.` : "Return on new investment above WACC after year 10. 0 means growth adds no value.",
    };
  }

  /** Four to six plain sentences: the summary the report and deck open with. */
  function takeaways(result, c, vp) {
    const obs = observations(c), q = quality(result), out = [];
    out.push(ER.yearNo(c.y1) - ER.yearNo(c.y0) > 1
      ? `Revenue ${obs.cagr >= 0 ? "grew" : "fell"} ${pc(Math.abs(obs.cagr))} a year from ${c.y0} to ${c.y1}${isNum(rv(c, "Revenue growth", c.y1)) ? `; ${signPct(rv(c, "Revenue growth", c.y1))} in ${c.y1}` : ""}.`
      : `Revenue ${obs.cagr >= 0 ? "grew" : "fell"} ${pc(Math.abs(obs.cagr))} in ${c.y1}, to ₹${nCr.format(gv(c, "revenue_from_operations", c.y1))} cr.`);
    if (vp) {
      const mh = vp.f.marginHist.filter(([, m]) => isNum(m)), pk = mh.reduce((a, b) => (b[1] > a[1] ? b : a), mh[0]);
      const prev = mh.length > 1 ? mh[mh.length - 2] : null;
      out.push(pk && pk[0] !== c.y1 ? `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}, down from a ${pc(pk[1])} peak in ${pk[0]}.`
        : mh.length > 2 ? `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}, the highest in the period.`
        : prev ? `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}, up from ${pc(prev[1])} in ${prev[0]}.`
        : `Cash EBITDA margin after lease payments was ${pc(vp.f.m0)} in ${c.y1}.`);
    }
    const pb = (result.quality || []).find((x) => x.id === "profit_backed");
    if (pb && pb.value !== "–") out.push(`Operating cash flow after lease payments was ${pb.value} reported profit over ${c.years.length} years.`);
    out.push(obs.balance[0]);
    if (vp && isNum(vp.res.weighted)) {
      const r = vp.res;
      out.push(`DCF value is ${rs(r.low)}–${rs(r.high)} a share across the three cases; probability-weighted ${rs(r.weighted)}.`);
      const notes = vp.s.notes || [];
      if (notes.length) out.push(`Check this first: ${notes[0]}${notes.length > 1 ? ` ${notes.length - 1} more note${notes.length > 2 ? "s" : ""} with the valuation.` : ""}`);
      if (r.price) out.push(isNum(r.impliedGrowth)
        ? `At ${rs(r.price)} the price needs about ${pc(r.impliedGrowth)} revenue growth a year for five years; the base case assumes ${pc(vp.s.scen.base.g1)}.`
        : implied(r).line || `At ${rs(r.price)} the price is outside what the base case can reach by changing growth alone.`);
    } else if (result.noDcf) out.push(result.noDcf);
    if (q.flag) out.push(`${q.flag} quality flag${q.flag > 1 ? "s" : ""}: ${q.flagged.map((x) => x.title.toLowerCase()).join(", ")}.`);
    return out;
  }

  // ---------------------------------------------------------------- Excel helpers
  const XL = {
    font: (o = {}) => ({ name: "Arial", size: o.size || 10, color: { argb: "FF" + (o.color || C.INK) }, bold: !!o.bold, italic: !!o.italic }),
    fill: (hex) => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + hex } }),
    NUM: '#,##0;(#,##0);"-"', NUM2: '#,##0.00;(#,##0.00);"-"', PCT: '0.0%;(0.0%);"-"', PCT2: '0.00%;(0.00%);"-"', PCT0: '0%;(0%);"-"',
    DAYS: '0;(0);"-"', MULT: '0.0"x";(0.0"x");"-"', MULT2: '0.00"x";(0.00"x");"-"', RS: '"₹"#,##0;("₹"#,##0);"-"', RS2: '"₹"#,##0.00;("₹"#,##0.00);"-"', SH: "#,##0.0000",
    BLUE: C.BLUE, GREENLINK: C.OK, YELLOW: "FFF1C9", HEAD: C.SKY, BAND: "EEF3FC",
  };
  const colL = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const okRes = (v) => (typeof v === "number" ? isFinite(v) : typeof v === "string" && v !== "");

  /** Write a value or formula ({f, r}) with a style. */
  function put(ws, r, c, v, o = {}) {
    const cell = ws.getCell(r, c);
    if (v && typeof v === "object" && "f" in v) cell.value = okRes(v.r) ? { formula: v.f, result: v.r } : { formula: v.f };
    else cell.value = v === undefined || (typeof v === "number" && !isFinite(v)) ? null : v;
    cell.font = XL.font(o);
    if (o.fmt) cell.numFmt = o.fmt;
    if (o.fill) cell.fill = XL.fill(o.fill);
    const words = c > 1 && typeof v === "string"; // text beside a column of figures starts a little to the right of them
    if (o.wrap || o.align || words) cell.alignment = { wrapText: !!o.wrap, vertical: o.wrap ? "top" : "middle", horizontal: o.align || (words ? "left" : undefined), indent: words && !o.align ? 1 : undefined };
    if (o.note) cell.note = o.note;
    return cell;
  }
  function header(ws, row, values, o = {}) {
    values.forEach((v, i) => {
      const c = ws.getCell(row, i + 1);
      c.value = v;
      const figures = /^(FY\d|Worst|Base|Best|Weighted|Value|P\/E|EV\/|As printed|Page)/.test(String(v)); // a heading sits over its column: figures right, words left
      c.font = XL.font({ bold: true, color: o.fill ? "FFFFFF" : C.INK });
      c.fill = XL.fill(o.fill || XL.HEAD);
      c.alignment = { horizontal: i && figures ? "right" : "left", vertical: "middle", wrapText: true, indent: i && !figures ? 1 : undefined };
    });
  }
  function title(ws, text, sub) {
    put(ws, 1, 1, text, { bold: true, size: 14 });
    if (sub) put(ws, 2, 1, sub, { color: C.GREY, size: 9 });
  }
  function widths(ws, list) { list.forEach((w, i) => (ws.getColumn(i + 1).width = w)); }
  function printSetup(ws, landscape = true) { ws.pageSetup = { orientation: landscape ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; }

  // Derived rows: Excel template + the same arithmetic in JS (blank cells count as 0, as in Excel).
  const DERIVED = [
    ["Total equity", "d_total_equity", "{equity_share_capital}+{other_equity}+{non_controlling_interest}", XL.NUM2, (z, y) => z("equity_share_capital", y) + z("other_equity", y) + z("non_controlling_interest", y)],
    ["Borrowings (total)", "d_borrowings", "{borrowings_current}+{borrowings_non_current}", XL.NUM2, (z, y) => z("borrowings_current", y) + z("borrowings_non_current", y)],
    ["Lease liabilities (total)", "d_lease_liabilities", "{lease_liabilities_current}+{lease_liabilities_non_current}", XL.NUM2, (z, y) => z("lease_liabilities_current", y) + z("lease_liabilities_non_current", y)],
    ["Cash + liquid investments", "d_cash_liquid", "{cash_and_equivalents}+{current_investments}+{other_bank_balances}", XL.NUM2, (z, y) => z("cash_and_equivalents", y) + z("current_investments", y) + z("other_bank_balances", y)],
    ["Trade payables (total)", "d_trade_payables", "IF({trade_payables_msme}+{trade_payables_others}<>0,{trade_payables_msme}+{trade_payables_others},{trade_payables_total})", XL.NUM2,
      (z, y) => z("trade_payables_msme", y) + z("trade_payables_others", y) || z("trade_payables_total", y)],
    ["EBITDA (Ind AS 116; recurring exceptional items included)", "d_ebitda", "{total_income}-{total_expenses}+{finance_costs}+{depreciation_amortisation}-{other_income}+{d_exc_rec}", XL.NUM2,
      (z, y) => z("total_income", y) - z("total_expenses", y) + z("finance_costs", y) + z("depreciation_amortisation", y) - z("other_income", y) + z("d_exc_rec", y)],
    ["Cash EBITDA after lease payments", "d_cash_ebitda", "{d_ebitda}+{lease_principal_paid}+{lease_interest_paid}", XL.NUM2, (z, y) => z("d_ebitda", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y)],
    ["EBIT", "d_ebit", "{d_ebitda}-{depreciation_amortisation}", XL.NUM2, (z, y) => z("d_ebitda", y) - z("depreciation_amortisation", y)],
    ["Effective tax rate", "d_etr", 'IFERROR({tax_expense}/{profit_before_tax},"")', XL.PCT, (z, y) => z("tax_expense", y) / z("profit_before_tax", y)],
    ["FCF before leases (CFO + capex)", "d_fcf_pre", "{cash_from_operations}+{capex}", XL.NUM2, (z, y) => z("cash_from_operations", y) + z("capex", y)],
    ["FCF after lease payments", "d_fcf_post", "{d_fcf_pre}+{lease_principal_paid}+{lease_interest_paid}", XL.NUM2, (z, y) => z("d_fcf_pre", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y)],
    ["Shares (crore): the count used for EPS, else profit / EPS", "d_shares", 'IFERROR(IF({shares_basic_nos}>0,{shares_basic_nos}/10000000,{profit_after_tax}/{eps_basic_diluted}),"")', XL.SH,
      (z, y) => (z("shares_basic_nos", y) > 0 ? z("shares_basic_nos", y) / 1e7 : z("profit_after_tax", y) / z("eps_basic_diluted", y))],
  ];
  const RATIOS_XL = [
    ["Revenue growth", "{revenue_from_operations}/{revenue_from_operations@p}-1", XL.PCT, (z, y, p) => z("revenue_from_operations", y) / z("revenue_from_operations", p) - 1],
    ["EBITDA margin (Ind AS 116)", "{d_ebitda}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_ebitda", y) / z("revenue_from_operations", y)],
    ["Cash EBITDA margin (after lease payments)", "{d_cash_ebitda}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_cash_ebitda", y) / z("revenue_from_operations", y)],
    ["EBIT margin", "{d_ebit}/{revenue_from_operations}", XL.PCT, (z, y) => z("d_ebit", y) / z("revenue_from_operations", y)],
    ["PAT margin", "{profit_after_tax}/{revenue_from_operations}", XL.PCT, (z, y) => z("profit_after_tax", y) / z("revenue_from_operations", y)],
    ["Effective tax rate", "{tax_expense}/{profit_before_tax}", XL.PCT, (z, y) => z("tax_expense", y) / z("profit_before_tax", y)],
    ["ROE", "{profit_after_tax}/AVERAGE({d_total_equity},{d_total_equity@p})", XL.PCT, (z, y, p) => z("profit_after_tax", y) / ((z("d_total_equity", y) + z("d_total_equity", p)) / 2)],
    ["ROCE (pre-tax)", "{d_ebit}/AVERAGE({d_total_equity}+{d_borrowings}+{d_lease_liabilities},{d_total_equity@p}+{d_borrowings@p}+{d_lease_liabilities@p})", XL.PCT,
      (z, y, p) => z("d_ebit", y) / ((z("d_total_equity", y) + z("d_borrowings", y) + z("d_lease_liabilities", y) + z("d_total_equity", p) + z("d_borrowings", p) + z("d_lease_liabilities", p)) / 2)],
    ["Receivable days", "{trade_receivables}/{revenue_from_operations}*365", XL.DAYS, (z, y) => (z("trade_receivables", y) / z("revenue_from_operations", y)) * 365],
    ["Capex / revenue", "-{capex}/{revenue_from_operations}", XL.PCT, (z, y) => -z("capex", y) / z("revenue_from_operations", y)],
    ["CFO / EBITDA", "{cash_from_operations}/{d_ebitda}", XL.MULT2, (z, y) => z("cash_from_operations", y) / z("d_ebitda", y)],
    ["FCF after leases", "{d_fcf_post}", XL.NUM, (z, y) => z("d_fcf_post", y)],
    ["Net debt excl. leases", "{d_borrowings}-{d_cash_liquid}", XL.NUM, (z, y) => z("d_borrowings", y) - z("d_cash_liquid", y)],
    ["Net debt incl. leases", "{d_borrowings}-{d_cash_liquid}+{d_lease_liabilities}", XL.NUM, (z, y) => z("d_borrowings", y) - z("d_cash_liquid", y) + z("d_lease_liabilities", y)],
    ["Net debt incl. leases / EBITDA", "({d_borrowings}-{d_cash_liquid}+{d_lease_liabilities})/{d_ebitda}", XL.MULT2, (z, y) => (z("d_borrowings", y) - z("d_cash_liquid", y) + z("d_lease_liabilities", y)) / z("d_ebitda", y)],
    ["Interest cover", "{d_ebit}/{finance_costs}", XL.MULT, (z, y) => z("d_ebit", y) / z("finance_costs", y)],
    ["Dividend payout", "-{dividends_paid}/{profit_after_tax}", XL.PCT, (z, y) => -z("dividends_paid", y) / z("profit_after_tax", y)],
  ];

  function fillTemplate(tpl, rows, col, firstCol, sheet = "", gap = false) {
    if (gap && tpl.includes("@p")) return null; // the year before was not supplied
    const re = /\{([a-z_0-9]+)(@p)?\}/g;
    let m, out = tpl;
    const reps = [];
    while ((m = re.exec(tpl))) {
      const c = m[2] ? col - 1 : col;
      if (c < firstCol) return null;
      reps.push([m[0], m[1] in rows ? `${sheet}${colL(c)}${rows[m[1]]}` : "0"]);
    }
    for (const [a, b] of reps) out = out.split(a).join(b);
    return out;
  }

  // ---------------------------------------------------------------- sheet: Financials
  function financialsSheet(wb, result) {
    const basis = result.basis, P = result.panels[basis], Y = P.years, first = 2;
    const ws = wb.addWorksheet("Financials");
    title(ws, `Financial statements, ${basis} (₹ crore)`, "Blue = read from the annual reports (hover a cell for the page and printed line). Black = formula. Blank = not reported or nil.");
    widths(ws, [52, ...Y.map(() => 13)]);
    header(ws, 4, ["Line item", ...Y]);
    const src = new Map(result.sources.filter((s) => s.basis === basis).map((s) => [`${s.metric}|${s.fy}`, s]));
    const rows = {}, D = {};
    const z = (k, y) => (k.startsWith("d_") ? (D[k] && isNum(D[k][y]) ? D[k][y] : 0) : P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    let r = 5;
    const band = (t) => { for (let c = 1; c <= Y.length + 1; c++) ws.getCell(r, c).fill = XL.fill(XL.BAND); put(ws, r, 1, t, { bold: true, fill: XL.BAND }); r++; };
    for (const [sec, list] of Object.entries(STATEMENT_ROWS)) {
      band(sec);
      for (const [label, key] of list) {
        if (!P.rows[key]) continue;
        put(ws, r, 1, label);
        Y.forEach((fy, j) => {
          const v = P.rows[key][fy];
          if (!isNum(v)) return;
          const s = src.get(`${key}|${fy}`);
          put(ws, r, first + j, v, { color: XL.BLUE, fmt: key === "eps_basic_diluted" ? "0.00" : key === "shares_basic_nos" ? "#,##0" : XL.NUM2,
            note: s ? `${s.doc}, page ${s.page} (${s.kind === "own report" ? `${fy} report` : "comparative in next year's report"}${s.ocr ? "; read from a scan" : ""}). As printed: ${nIN2.format(s.value)} ${s.unit === "unit" ? "rupees" : s.unit}\n${String(s.excerpt).slice(0, 150)}` : undefined });
        });
        rows[key] = r++;
      }
      r++;
    }
    band("Derived (formulas)");
    rows.d_exc_rec = r;
    D.d_exc_rec = {};
    put(ws, r, 1, "Exceptional items treated as recurring (from decisions)");
    Y.forEach((fy, j) => {
      const v = (P.rows.d_exceptional_in_ebitda || {})[fy];
      D.d_exc_rec[fy] = isNum(v) ? v : 0;
      put(ws, r, first + j, isNum(v) ? v : 0, { color: XL.BLUE, fmt: XL.NUM2, note: isNum(v) ? "Exceptional item the decisions treated as recurring; counted as an operating cost in EBITDA." : undefined });
    });
    r++;
    const sf = result.valuation && result.valuation.facts && result.valuation.facts.sharesFrom;
    const viaTci = sf === "comprehensive income / EPS" || sf === "owners' profit / EPS", pkey = sf === "owners' profit / EPS" ? "profit_owners" : "total_comprehensive_income";
    for (let [label, key, tpl, fmt, fn] of DERIVED) {
      if (key === "d_shares" && viaTci) {
        label = `Shares (crore): the count used for EPS, else ${pkey === "profit_owners" ? "owners' profit" : "comprehensive income"} / EPS`;
        tpl = `IFERROR(IF({shares_basic_nos}>0,{shares_basic_nos}/10000000,{${pkey}}/{eps_basic_diluted}),"")`;
        fn = (z, y) => (z("shares_basic_nos", y) > 0 ? z("shares_basic_nos", y) / 1e7 : z(pkey, y) / z("eps_basic_diluted", y));
      }
      rows[key] = r;
      D[key] = {};
      put(ws, r, 1, label);
      Y.forEach((fy, j) => {
        const v = fn(z, fy);
        if (isFinite(v)) D[key][fy] = v;
        put(ws, r, first + j, { f: fillTemplate(tpl, rows, first + j, first), r: isFinite(v) ? v : undefined }, { fmt });
      });
      r++;
    }
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 4 }];
    printSetup(ws);
    const last = colL(first + Y.length - 1);
    return { name: "Financials", rows, years: Y, first, last, z, ref: (k) => (k in rows ? `Financials!$${last}$${rows[k]}` : "0"), val: (k) => z(k, Y[Y.length - 1]) };
  }

  // ---------------------------------------------------------------- sheet: Ratios
  function ratiosSheet(wb, st) {
    const ws = wb.addWorksheet("Ratios"), Y = st.years, first = 2;
    title(ws, "Ratios (live formulas linked to the Financials sheet)", "Green = calculated from the Financials sheet. Definitions in the last column.");
    widths(ws, [40, ...Y.map(() => 12), 80]);
    header(ws, 4, ["Ratio", ...Y, "Definition"]);
    const defs = Object.fromEntries(ER.RATIO_DEFS.map(([n, , d]) => [n, d]));
    defs["EBITDA margin (Ind AS 116)"] = defs["EBITDA margin"];
    defs["Cash EBITDA margin (after lease payments)"] = "(EBITDA − lease principal − lease interest paid) / revenue: the margin after paying for leased premises and aircraft.";
    const rows = {};
    RATIOS_XL.forEach(([name, tpl, fmt, fn], i) => {
      const r = 5 + i;
      rows[name] = r;
      put(ws, r, 1, name);
      Y.forEach((fy, j) => {
        const f = fillTemplate(tpl, st.rows, first + j, st.first, "Financials!", !ER.yearBefore(Y, fy));
        if (f === null) return;
        const v = fn(st.z, fy, Y[j - 1]);
        put(ws, r, first + j, { f: `IFERROR(${f},"")`, r: isFinite(v) ? v : undefined }, { color: XL.GREENLINK, fmt });
      });
      put(ws, r, first + Y.length, defs[name] || "", { size: 9, wrap: true });
    });
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 4 }];
    printSetup(ws);
    return { rows, first };
  }

  // ---------------------------------------------------------------- sheet: Market
  function marketSheet(wb, st, vp) {
    const ws = wb.addWorksheet("Market");
    const { s, f, mk, res } = vp, M = ER.RULES.MARKET, price = res.price;
    title(ws, "Market inputs, cost of capital and multiples", `Yellow = yours to fill (today's share price, peers). Blue = reference input (${M.as_of}): check it against today's figures. Black = formula.`);
    widths(ws, [52, 16, 16, 16, 60]);
    const R = {};
    let r = 4;
    header(ws, r++, ["Input", "Value", "Status", "", "Source"]);
    const inp = (key, label, value, fmt, status, source, o = {}) => {
      R[key] = r;
      put(ws, r, 1, label);
      put(ws, r, 2, value, { color: XL.BLUE, fmt, fill: o.yellow ? XL.YELLOW : undefined });
      put(ws, r, 3, status, { color: C.GREY, size: 9 });
      put(ws, r, 5, source, { color: C.GREY, size: 9 });
      r++;
    };
    inp("price", "Share price (₹)", price, XL.RS2, "Your input", "Type today's closing price (NSE or BSE). Everything below updates.", { yellow: true });
    const pd = ER.dateOf(mk.price_date);
    inp("date", "Price date", isNum(pd) ? new Date(pd) : null, "d mmm yyyy", "Your input", "The value is carried from the year end to this day.", { yellow: true });
    ws.getCell(R.date, 2).alignment = { horizontal: "right" };
    const w52 = isNum(mk.low52) && isNum(mk.high52) ? [Math.min(mk.low52, mk.high52), Math.max(mk.low52, mk.high52)] : [mk.low52, mk.high52];
    inp("low", "52-week low (₹)", isNum(w52[0]) ? w52[0] : null, XL.RS2, "Your input", "Optional: shown on the valuation range.", { yellow: true });
    inp("high", "52-week high (₹)", isNum(w52[1]) ? w52[1] : null, XL.RS2, "Your input", "", { yellow: true });
    R.shares = r;
    put(ws, r, 1, `Shares outstanding (crore), ${st.years[st.years.length - 1]}`);
    put(ws, r, 2, { f: `Financials!$${st.last}$${st.rows.d_shares}`, r: f.shares }, { color: XL.GREENLINK, fmt: XL.SH });
    put(ws, r, 3, "Reported", { color: C.GREY, size: 9 });
    put(ws, r, 5, f.sharesFrom === "count" ? "Number of shares used for EPS (Financials sheet)."
      : f.sharesFrom === "comprehensive income / EPS" ? "Total comprehensive income / EPS: the printed EPS was worked out on it (see Sources and checks)."
      : f.sharesFrom === "owners' profit / EPS" ? "Profit attributable to owners / EPS (Financials sheet)."
      : "Profit for the year / EPS (Financials sheet).", { color: C.GREY, size: 9 });
    r++;
    for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) {
      inp(k, M[k].label, mk[k], k === "beta" ? "0.00" : XL.PCT2, mk[k] === M[k].value ? M[k].status : "Your input", `${M[k].source}${M[k].url ? ` · ${M[k].url}` : ""}`);
    }
    r++;
    header(ws, r++, ["Cost of capital", "Value", "", "", "How"]);
    const B = (k) => `$B$${R[k]}`;
    const calc = (key, label, f, v, fmt, how) => { R[key] = r; put(ws, r, 1, label); put(ws, r, 2, { f, r: v }, { fmt }); put(ws, r, 5, how, { color: C.GREY, size: 9 }); r++; };
    const P = `N(${B("price")})>0`;
    calc("ke", "Cost of equity", `${B("rf")}+${B("beta")}*${B("erp")}`, res.cc.ke, XL.PCT2, "Risk-free rate + beta × equity risk premium (CAPM).");
    calc("kd", "Cost of debt, before tax", `${B("rf")}+${B("credit_spread")}`, res.cc.kd, XL.PCT2, "Risk-free rate + credit spread.");
    calc("kdat", "Cost of debt, after tax", `B${r - 1}*(1-${B("tax")})`, res.cc.kdAT, XL.PCT2, "Interest is tax-deductible.");
    calc("debt", "Borrowings (₹ cr, excluding leases)", st.ref("d_borrowings"), f.borrowings, XL.NUM, "Leases are paid inside the cash flows, so they are not in WACC debt.");
    calc("mve", "Market value of equity (₹ cr)", `IF(${P},${B("price")}*${B("shares")},"")`, price ? price * f.shares : undefined, XL.NUM, "Share price × shares.");
    calc("wd", "Debt weight", `IF(${P},B${R.debt}/(B${R.debt}+B${R.mve}),${B("debt_weight")})`, res.cc.wD, XL.PCT2, "Market weights once a price is entered; otherwise the default above.");
    calc("wacc", "WACC", `(1-B${R.wd})*B${R.ke}+B${R.wd}*B${R.kdat}`, res.cc.wacc, XL.PCT2, "Feeds the DCF sheet.");
    ws.getCell(R.wacc, 1).font = XL.font({ bold: true });
    ws.getCell(R.wacc, 2).font = XL.font({ bold: true });
    r++;
    header(ws, r++, ["Market multiples at the share price", "Value", "", "", "How"]);
    const m = res.market || {};
    calc("mcap", "Market capitalisation (₹ cr)", `IF(${P},${B("price")}*${B("shares")},"")`, m.mcap, XL.NUM, "");
    calc("evx", "Enterprise value excl. leases (₹ cr)", `IF(${P},B${R.mcap}-${st.ref("d_cash_liquid")}+${st.ref("d_borrowings")}+${st.ref("non_controlling_interest")},"")`, m.evEx, XL.NUM, "Market cap − cash and liquid investments + borrowings + minority interest.");
    calc("evi", "Enterprise value incl. leases (₹ cr)", `IF(${P},B${R.evx}+${st.ref("d_lease_liabilities")},"")`, m.evInc, XL.NUM, "Adds lease liabilities: pairs with EBITDA after Ind AS 116.");
    const EPSF = f.epsFrom === "profit / shares" ? `(${st.ref(f.epsProfit || "profit_after_tax")}/${B("shares")})` : st.ref("eps_basic_diluted");
    calc("pe", `Price / earnings (${f.year} ${f.epsFrom === "profit / shares" ? "profit per share" : "EPS"})`, `IF(AND(${P},${EPSF}>0),${B("price")}/${EPSF},"")`, m.pe, XL.MULT,
      f.epsFrom === "profit / shares" ? `Profit / shares: the printed EPS (₹${isNum(f.epsReported) ? f.epsReported.toFixed(2) : "–"}) does not tie to profit. Market sites use the last four quarters.`
        : "Annual EPS from the latest report. Market sites such as Google use the last four quarters.");
    calc("eve", "EV / EBITDA (Ind AS 116)", `IF(AND(${P},${st.ref("d_ebitda")}>0),B${R.evi}/${st.ref("d_ebitda")},"")`, m.evEbitdaPost, XL.MULT, "EV incl. leases / EBITDA before lease payments.");
    calc("evc", "EV / cash EBITDA (after lease payments)", `IF(AND(${P},${st.ref("d_cash_ebitda")}>0),B${R.evx}/${st.ref("d_cash_ebitda")},"")`, m.evEbitdaPre, XL.MULT, "EV excl. leases / EBITDA after lease payments.");
    calc("pb", "Price / book", `IF(${P},B${R.mcap}/${st.ref("d_total_equity")},"")`, m.pb, XL.MULT2, "");
    calc("fcfy", "Free cash flow yield (after leases)", `IF(${P},${st.ref("d_fcf_post")}/B${R.mcap},"")`, m.fcfYield, XL.PCT, "");
    calc("dy", "Dividend yield", `IF(${P},-${st.ref("dividends_paid")}/B${R.mcap},"")`, m.divYield, XL.PCT, "Dividends paid in the latest year / market cap.");
    r++;
    header(ws, r++, ["Peers (type names and multiples)", "P/E", "EV/EBITDA", "", "Note"]);
    const peers = (s.peers || []).slice(0, 8);
    R.peer0 = r;
    for (let i = 0; i < 8; i++) {
      const p = peers[i] || {};
      put(ws, r, 1, p.name || null, { fill: XL.YELLOW, color: XL.BLUE });
      put(ws, r, 2, isNum(p.pe) ? p.pe : null, { fill: XL.YELLOW, color: XL.BLUE, fmt: XL.MULT });
      put(ws, r, 3, isNum(p.ev_ebitda) ? p.ev_ebitda : null, { fill: XL.YELLOW, color: XL.BLUE, fmt: XL.MULT });
      if (i === 0) put(ws, r, 5, "EV/EBITDA as reported after Ind AS 116 (EV including leases). Use the same year for every peer. Negative multiples are ignored.", { color: C.GREY, size: 9 });
      r++;
    }
    const endP = R.peer0 + 7;
    const st2 = (key, label, fn, vPE, vEV, fmt) => {
      R[key] = r; put(ws, r, 1, label);
      put(ws, r, 2, { f: `IFERROR(${fn("B")},"")`, r: vPE }, { fmt });
      put(ws, r, 3, { f: `IFERROR(${fn("C")},"")`, r: vEV }, { fmt });
      r++;
    };
    const pe = res.peers.pe, ev = res.peers.ev;
    // median and quartiles of the positive multiples only: a loss-making peer's multiple says nothing
    const qPos = (c, q) => { const a = `${c}$${R.peer0}:${c}$${endP}`, n = `COUNTIF(${a},">0")`, h = `(${n}-1)*${q}`, at = (k) => `LARGE(${a},${n}-${k})`; return `${at(`INT(${h})`)}+(${h}-INT(${h}))*(${at(`MIN(${n}-1,INT(${h})+1)`)}-${at(`INT(${h})`)})`; };
    st2("med", "Median", (c) => qPos(c, 0.5), pe.n ? pe.med : undefined, ev.n ? ev.med : undefined, XL.MULT);
    st2("q1", "Lower quartile", (c) => qPos(c, 0.25), pe.n ? pe.q1 : undefined, ev.n ? ev.q1 : undefined, XL.MULT);
    st2("q3", "Upper quartile", (c) => qPos(c, 0.75), pe.n ? pe.q3 : undefined, ev.n ? ev.q3 : undefined, XL.MULT);
    R.impl = r;
    put(ws, r, 1, "Value per share at the median multiple (₹)");
    put(ws, r, 2, { f: `IFERROR(B${R.med}*${EPSF},"")`, r: pe.n ? pe.mid : undefined }, { fmt: XL.RS });
    put(ws, r, 3, { f: `IFERROR((C${R.med}*${st.ref("d_ebitda")}-${st.ref("d_lease_liabilities")}-${st.ref("d_borrowings")}+${st.ref("d_cash_liquid")}-${st.ref("non_controlling_interest")})/${B("shares")},"")`, r: ev.n ? ev.mid : undefined }, { fmt: XL.RS });
    put(ws, r, 5, "P/E × EPS; EV/EBITDA × EBITDA less leases and debt, plus cash, per share.", { color: C.GREY, size: 9 });
    r += 2;
    header(ws, r++, ["What today's price implies (reverse DCF, base case)", "Value", "", "", "How"]);
    R.ig = r;
    put(ws, r, 1, "Revenue growth needed in years 1–5");
    put(ws, r, 2, price && isNum(res.impliedGrowth) ? res.impliedGrowth : price && res.impliedGrowthStatus ? implied(res).growth : null, { fmt: XL.PCT });
    put(ws, r, 5, price ? "Worked out by the app at the price above. To redo here: Data > What-If Analysis > Goal Seek, set DCF base value per share to the price by changing DCF C6." : "Enter a price in the app to work this out.", { color: C.GREY, size: 9 });
    r++;
    R.im = r;
    put(ws, r, 1, "Or: cash EBITDA margin needed by year 5");
    put(ws, r, 2, price && isNum(res.impliedMargin) ? res.impliedMargin : price && res.impliedMarginStatus ? implied(res).margin : null, { fmt: XL.PCT });
    put(ws, r, 5, "Holding base-case growth; Goal Seek on DCF C8 instead.", { color: C.GREY, size: 9 });
    printSetup(ws);
    return { R, B: (k) => `Market!$B$${R[k]}` };
  }

  // ---------------------------------------------------------------- sheet: DCF
  function dcfSheet(wb, st, ms, vp) {
    const ws = wb.addWorksheet("DCF");
    const { s, f, res } = vp, V = ER.RULES.VALUATION, N = V.horizon_years, FD = V.fade_from_year, MN = V.margin_years;
    const keys = ["worst", "base", "best"].filter((k) => s.scen[k]), how = howSet(vp);
    const SC = Object.fromEntries(keys.map((k, i) => [k, colL(2 + i)]));
    title(ws, "Discounted cash flow: worst, base and best cases (₹ crore)",
      "Cash flows are after lease payments (the pre-Ind AS 116 view), so lease liabilities are not deducted again. Blue = assumption you can change. Black = formula.");
    widths(ws, [50]);
    for (let c = 2; c <= N + 1; c++) ws.getColumn(c).width = 12;
    const A = { prob: 5, g1: 6, gT: 7, mT: 8, dep: 9, s2c: 10, nwc: 11, wshift: 12, wacc: 13, spread: 14, ronic: 15, tax: 16 };
    header(ws, 4, ["Assumptions", ...keys.map((k) => s.scen[k].label), "How the default was set", ...Array(N - keys.length - 1).fill("")]);
    ws.getCell(4, 2 + keys.length).alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    const rowIn = (key, label, prop, fmt, note) => {
      put(ws, A[key], 1, label);
      keys.forEach((k) => put(ws, A[key], colN(k), s.scen[k][prop], { color: XL.BLUE, fmt }));
      put(ws, A[key], 2 + keys.length, note, { color: C.GREY, size: 9 });
    };
    const colN = (k) => 2 + keys.indexOf(k);
    rowIn("prob", "Probability", "prob", XL.PCT0, how.prob);
    rowIn("g1", `Revenue growth, years 1–${FD}`, "g1", XL.PCT, how.g1);
    rowIn("gT", `Terminal growth (after year ${N})`, "gT", XL.PCT, how.gT);
    rowIn("mT", `Cash EBITDA margin reached by year ${MN}`, "mT", XL.PCT, how.mT);
    rowIn("dep", "Depreciation on owned assets, % of revenue", "dep", XL.PCT2, how.dep);
    rowIn("s2c", "New sales per ₹1 of new capital (₹)", "s2c", "0.00", how.s2c);
    rowIn("nwc", "Working capital, % of the change in revenue", "nwc", XL.PCT2, how.nwc);
    rowIn("wshift", "WACC adjustment", "waccShift", XL.PCT2, how.waccShift);
    put(ws, A.wacc, 1, "WACC", { bold: true });
    keys.forEach((k) => put(ws, A.wacc, colN(k), { f: `${ms.B("wacc")}+${SC[k]}${A.wshift}`, r: res.scen[k].inputs.wacc }, { fmt: XL.PCT2, bold: true }));
    put(ws, A.wacc, 2 + keys.length, "From the Market sheet, plus the adjustment.", { color: C.GREY, size: 9 });
    rowIn("spread", "Return on new capital above WACC", "ronicSpread", XL.PCT2, how.ronicSpread);
    // the default follows the discount rate, as in the app; a figure the person typed stays a plain input
    const auto = (k) => isNum(f.roic) && !s.scen[k].spreadSet && !!V.scenarios[k];
    const spreadF = (k, w) => `ROUND(MIN(${V.ronic_cap},${V.scenarios[k].ronic_share}*MAX(0,$B$26-${w})),4)`;
    keys.filter(auto).forEach((k) => put(ws, A.spread, colN(k), { f: spreadF(k, `${SC[k]}${A.wacc}`), r: s.scen[k].ronicSpread }, { fmt: XL.PCT2 }));
    put(ws, A.ronic, 1, "Return on new capital (terminal period)");
    keys.forEach((k) => put(ws, A.ronic, colN(k), { f: `MAX(${SC[k]}${A.wacc}+${SC[k]}${A.spread},${SC[k]}${A.gT}+0.01)`, r: res.scen[k].inputs.ronic }, { fmt: XL.PCT2 }));
    put(ws, A.ronic, 2 + keys.length, "At least terminal growth + 1 pp.", { color: C.GREY, size: 9 });
    put(ws, A.tax, 1, "Tax rate");
    keys.forEach((k) => put(ws, A.tax, colN(k), { f: ms.B("tax"), r: vp.mk.tax }, { fmt: XL.PCT2, color: XL.GREENLINK }));
    // starting point
    const S = { rev: 19, m0: 20, nc: 21, nci: 22, sh: 23, mid: 24, price: 25, roic: 26, ye: 27, pd: 28, ke: 29, carry: 30 };
    header(ws, 18, ["Starting point", "Value", "", "", "Source", ...Array(N - 5).fill("")]);
    ws.getCell(18, 5).alignment = { horizontal: "left" };
    const sp = (key, label, v, fmt, note, o = {}) => { put(ws, S[key], 1, label); put(ws, S[key], 2, v, { fmt, ...o }); put(ws, S[key], 5, note, { color: C.GREY, size: 9 }); };
    const y1 = st.years[st.years.length - 1];
    sp("rev", `Revenue, ${y1}`, { f: st.ref("revenue_from_operations"), r: f.rev }, XL.NUM, "Financials sheet.", { color: XL.GREENLINK });
    sp("m0", `Cash EBITDA margin, ${y1}`, { f: `${st.ref("d_cash_ebitda")}/${st.ref("revenue_from_operations")}`, r: f.m0 }, XL.PCT, "EBITDA less lease principal and interest paid, over revenue.", { color: XL.GREENLINK });
    sp("nc", "Net cash excluding leases", { f: `${st.ref("d_cash_liquid")}-${st.ref("d_borrowings")}`, r: f.netCash }, XL.NUM, "Cash and liquid investments − borrowings.", { color: XL.GREENLINK });
    sp("nci", "Non-controlling interest", { f: st.ref("non_controlling_interest"), r: f.nci }, XL.NUM, "Deducted from equity value.", { color: XL.GREENLINK });
    sp("sh", "Shares outstanding (crore)", { f: ms.B("shares"), r: f.shares }, XL.SH, "Market sheet.", { color: XL.GREENLINK });
    sp("mid", "Mid-year discounting (1 = on, 0 = off)", s.midYear ? 1 : 0, "0", "Cash arrives through the year, not on its last day.", { color: XL.BLUE });
    sp("price", "Share price (₹)", { f: `IF(N(${ms.B("price")})>0,${ms.B("price")},"")`, r: res.price || undefined }, XL.RS2, "Market sheet.", { color: XL.GREENLINK });
    if (isNum(f.roic)) sp("roic", "Return on capital today", f.roic, XL.PCT2, "3-year average, after tax and lease costs. Sets the return on new capital.", { color: XL.BLUE });

    const cy = res.carry || { factor: 1 };
    sp("ye", "Year end the forecast starts from", isNum(cy.start) ? new Date(cy.start) : null, "d mmm yyyy", "The last annual accounts.", { color: XL.BLUE });
    sp("pd", "Price date", { f: `IF(AND(N(${ms.B("price")})>0,N(${ms.B("date")})>0),${ms.B("date")},"")`, r: isNum(cy.end) ? (cy.end - Date.UTC(1899, 11, 30)) / 864e5 : "" }, "d mmm yyyy", "Market sheet.", { color: XL.GREENLINK });
    sp("ke", "Cost of equity", { f: ms.B("ke"), r: res.cc.ke }, XL.PCT2, "Market sheet.", { color: XL.GREENLINK });
    sp("carry", "Carry forward to the price date (×)", { f: `IF(AND(N($B$${S.pd})>0,N($B$${S.ye})>0),(1+$B$${S.ke})^(MAX(0,$B$${S.pd}-$B$${S.ye})/365),1)`, r: cy.factor }, "0.0000", "(1 + cost of equity) ^ (days / 365), so value and price are on the same day. Dividends paid since are not taken off.");

    const blocks = {};
    keys.forEach((k, bi) => {
      const R0 = 32 + bi * 28, sc = s.scen[k], d = res.scen[k], X = (a) => `$${SC[k]}$${A[a]}`;
      const L = { hdr: R0, yr: R0 + 1, g: R0 + 2, rev: R0 + 3, m: R0 + 4, e: R0 + 5, d: R0 + 6, ebit: R0 + 7, tax: R0 + 8, nopat: R0 + 9, cap: R0 + 10,
        nwc: R0 + 11, fcff: R0 + 12, df: R0 + 13, pv: R0 + 14, sum: R0 + 16, tv: R0 + 17, pvtv: R0 + 18, ev: R0 + 19, nc: R0 + 20, eq: R0 + 21,
        pse: R0 + 22, ps: R0 + 23, tvs: R0 + 24, exit: R0 + 25, up: R0 + 26 };
      blocks[k] = L;
      const rows = d.rows || [];
      header(ws, L.hdr, [`${sc.label} case (${pc(sc.prob, 0)} weight)`, ...rows.map((x) => x.year)], { fill: k === "base" ? C.BLUE : C.INK });
      const label = (key, t, o) => put(ws, L[key], 1, t, o);
      label("yr", "Year"); label("g", "Revenue growth"); label("rev", "Revenue"); label("m", "Cash EBITDA margin"); label("e", "Cash EBITDA (after lease payments)");
      label("d", "Depreciation, owned assets"); label("ebit", "EBIT (after lease costs)"); label("tax", "Tax on EBIT"); label("nopat", "NOPAT");
      label("cap", "Capex: upkeep plus growth, steady level from year 6"); label("nwc", "Increase in working capital"); label("fcff", "Free cash flow to the firm", { bold: true });
      label("df", "Discount factor"); label("pv", "Present value");
      for (let t = 1; t <= N; t++) {
        const c = 1 + t, Lc = colL(c), Pc = colL(c - 1), row = rows[t - 1] || {};
        put(ws, L.yr, c, t, { fmt: "0" });
        put(ws, L.g, c, { f: `IF(${Lc}${L.yr}<=${FD},${X("g1")},${X("g1")}+(${X("gT")}-${X("g1")})*(${Lc}${L.yr}-${FD})/${N - FD})`, r: row.g }, { fmt: XL.PCT });
        put(ws, L.rev, c, { f: t === 1 ? `$B$${S.rev}*(1+${Lc}${L.g})` : `${Pc}${L.rev}*(1+${Lc}${L.g})`, r: row.rev }, { fmt: XL.NUM });
        put(ws, L.m, c, { f: `$B$${S.m0}+(${X("mT")}-$B$${S.m0})*MIN(${Lc}${L.yr},${MN})/${MN}`, r: row.m }, { fmt: XL.PCT });
        put(ws, L.e, c, { f: `${Lc}${L.rev}*${Lc}${L.m}`, r: row.ebitda }, { fmt: XL.NUM });
        put(ws, L.d, c, { f: `${Lc}${L.rev}*${X("dep")}`, r: row.dep }, { fmt: XL.NUM });
        put(ws, L.ebit, c, { f: `${Lc}${L.e}-${Lc}${L.d}`, r: row.ebit }, { fmt: XL.NUM });
        put(ws, L.tax, c, { f: `MAX(0,${Lc}${L.ebit})*${X("tax")}`, r: row.tax }, { fmt: XL.NUM });
        put(ws, L.nopat, c, { f: `${Lc}${L.ebit}-${Lc}${L.tax}`, r: row.nopat }, { fmt: XL.NUM });
        const capT = `MAX(0,${X("dep")}+${X("gT")}/${X("ronic")}*MAX(0,${X("mT")}-${X("dep")})*(1-${X("tax")})-${X("nwc")}*${X("gT")}/(1+${X("gT")}))`;
        put(ws, L.cap, c, { f: t <= FD ? `${Lc}${L.d}+MAX(0,(${Lc}${L.rev}-${t === 1 ? `$B$${S.rev}` : `${Pc}${L.rev}`})/${X("s2c")}-${Lc}${L.nwc})` : `${Lc}${L.rev}*($${colL(1 + FD)}${L.cap}/$${colL(1 + FD)}${L.rev}+(${capT}-$${colL(1 + FD)}${L.cap}/$${colL(1 + FD)}${L.rev})*(${Lc}${L.yr}-${FD})/${N - FD})`, r: row.capex }, { fmt: XL.NUM });
        put(ws, L.nwc, c, { f: t === 1 ? `(${Lc}${L.rev}-$B$${S.rev})*${X("nwc")}` : `(${Lc}${L.rev}-${Pc}${L.rev})*${X("nwc")}`, r: row.dnwc }, { fmt: XL.NUM });
        put(ws, L.fcff, c, { f: `${Lc}${L.nopat}+${Lc}${L.d}-${Lc}${L.cap}-${Lc}${L.nwc}`, r: row.fcff }, { fmt: XL.NUM, bold: true });
        put(ws, L.df, c, { f: `1/(1+${X("wacc")})^${Lc}${L.yr}`, r: row.df }, { fmt: "0.0000" });
        put(ws, L.pv, c, { f: `${Lc}${L.fcff}*${Lc}${L.df}`, r: row.pv }, { fmt: XL.NUM });
      }
      const LN = colL(1 + N);
      const out = (key, t, f, v, fmt, o = {}) => { put(ws, L[key], 1, t, o); put(ws, L[key], 2, { f, r: v }, { fmt, ...o }); };
      out("sum", "Sum of present values, years 1–" + N, `SUM(B${L.pv}:${LN}${L.pv})`, d.sumPV, XL.NUM);
      out("tv", `Terminal value at year ${N}, charged for reinvestment`, `${LN}${L.nopat}*(1+${X("gT")})*IF(${LN}${L.nopat}>0,1-${X("gT")}/${X("ronic")},1)/(${X("wacc")}-${X("gT")})`, d.tv, XL.NUM);
      out("pvtv", "Present value of terminal value", `B${L.tv}*${LN}${L.df}`, d.pvTV, XL.NUM);
      out("ev", "Enterprise value (with mid-year adjustment)", `(B${L.sum}+B${L.pvtv})*IF($B$${S.mid}=1,(1+${X("wacc")})^0.5,1)`, d.ev, XL.NUM);
      out("nc", "Add net cash, less non-controlling interest", `$B$${S.nc}-$B$${S.nci}`, f.netCash - f.nci, XL.NUM);
      out("eq", "Equity value (not below zero: limited liability)", `MAX(0,B${L.ev}+B${L.nc})`, d.equity, XL.NUM);
      out("pse", `Value per share at the year end${cy.from ? `, ${cy.from}` : ""} (₹)`, `B${L.eq}/$B$${S.sh}`, d.perShareYearEnd, XL.RS);
      out("ps", "Value per share, carried to the price date (₹)", `B${L.pse}*$B$${S.carry}`, d.perShare, XL.RS, { bold: true });
      out("tvs", "Share of value from the terminal value", `IF(B${L.sum}+B${L.pvtv}>0,B${L.pvtv}/(B${L.sum}+B${L.pvtv}),"")`, d.tvShare, XL.PCT);
      out("exit", "Implied exit multiple: terminal value / year-10 cash EBITDA", `IF(AND(B${L.tv}>0,${LN}${L.e}>0),B${L.tv}/${LN}${L.e},"")`, d.exitMultiple, XL.MULT);
      out("up", "Upside / (downside) vs share price", `IF(N($B$${S.price})>0,B${L.ps}/$B$${S.price}-1,"")`, d.upside, XL.PCT);
    });
    // summary and sensitivity
    const SR = 32 + keys.length * 28;
    header(ws, SR, ["Value per share (₹)", ...keys.map((k) => s.scen[k].label), "Weighted"]);
    const wcol = colL(2 + keys.length), kc = keys.map((k) => SC[k]);
    put(ws, SR + 1, 1, "Value per share", { bold: true });
    keys.forEach((k) => put(ws, SR + 1, colN(k), { f: `B${blocks[k].ps}`, r: res.scen[k].perShare }, { fmt: XL.RS, bold: true }));
    put(ws, SR + 1, 2 + keys.length, { f: `IF(OR(MIN(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob})<0,SUM(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob})<=0),"",SUMPRODUCT(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob},${kc[0]}${SR + 1}:${kc[kc.length - 1]}${SR + 1})/SUM(${kc[0]}${A.prob}:${kc[kc.length - 1]}${A.prob}))`, r: res.weighted }, { fmt: XL.RS, bold: true });
    put(ws, SR + 2, 1, "Upside / (downside) vs share price");
    [...keys.map((k) => [colN(k), res.scen[k].upside]), [2 + keys.length, res.weightedUpside]].forEach(([c, v]) =>
      put(ws, SR + 2, c, { f: `IF(AND(N($B$${S.price})>0,ISNUMBER(${colL(c)}${SR + 1})),${colL(c)}${SR + 1}/$B$${S.price}-1,"")`, r: v }, { fmt: XL.PCT }));
    const sens = res.sensWG, B = blocks.base;
    let sensRow = null;
    if (sens && B) {
      const T = SR + 4;
      sensRow = T;
      put(ws, T, 1, "Base case value per share (₹): WACC down the side, terminal growth across the top", { bold: true });
      put(ws, T + 1, 1, "WACC \\ terminal growth", { bold: true, color: C.GREY });
      const dG = [-0.01, -0.005, 0, 0.005, 0.01], dW = [-0.02, -0.01, 0, 0.01, 0.02];
      const BC = SC.base;
      dG.forEach((dg, j) => put(ws, T + 1, 2 + j, { f: `$${BC}$${A.gT}${dg ? (dg > 0 ? "+" : "-") + Math.abs(dg) : ""}`, r: sens.cols[j] }, { fmt: XL.PCT, bold: true, fill: XL.BAND }));
      // Terminal growth also sets the pace of years 6–10, so each growth column has its own revenue and profit rows.
      const X = (a) => `$${BC}$${A[a]}`, LN = colL(1 + N), row = (n) => `$B$${n}:$${LN}$${n}`;
      const W = T + 10, at = (j) => ({ head: W + 1 + j * 4, rev: W + 2 + j * 4, nopat: W + 3 + j * 4, pre: W + 4 + j * 4 });
      put(ws, W, 1, "Workings for the table above", { bold: true });
      dG.forEach((_, j) => {
        const h = at(j), g = `$${colL(2 + j)}$${T + 1}`;
        put(ws, h.head, 1, { f: `"Terminal growth "&TEXT(${g},"0.00%")`, r: `Terminal growth ${(sens.cols[j] * 100).toFixed(2)}%` }, { color: C.GREY });
        put(ws, h.rev, 1, "Revenue");
        put(ws, h.nopat, 1, "NOPAT");
        put(ws, h.pre, 1, "Cash flow before capex");
        let prev = f.rev;
        const b = res.scen.base.inputs;
        for (let t = 1; t <= N; t++) {
          const c = 1 + t, Lc = colL(c), before = t === 1 ? `$B$${S.rev}` : `${colL(c - 1)}${h.rev}`, x = res.scen.base.rows[t - 1];
          const gr = t <= FD ? b.g1 : b.g1 + ((sens.cols[j] - b.g1) * (t - FD)) / (N - FD);
          const rev = prev * (1 + gr), ebit = rev * (x.m - b.dep), nopat = ebit - Math.max(0, ebit) * vp.mk.tax;
          put(ws, h.rev, c, { f: `${before}*(1+IF(${Lc}$${B.yr}<=${FD},${X("g1")},${X("g1")}+(${g}-${X("g1")})*(${Lc}$${B.yr}-${FD})/${N - FD}))`, r: rev }, { fmt: XL.NUM });
          put(ws, h.nopat, c, { f: `${Lc}${h.rev}*(${Lc}$${B.m}-${X("dep")})-MAX(0,${Lc}${h.rev}*(${Lc}$${B.m}-${X("dep")}))*${X("tax")}`, r: nopat }, { fmt: XL.NUM });
          put(ws, h.pre, c, { f: `${Lc}${h.nopat}+${Lc}${h.rev}*${X("dep")}-(${Lc}${h.rev}-${before})*${X("nwc")}`, r: nopat + rev * b.dep - (rev - prev) * b.nwc }, { fmt: XL.NUM });
          prev = rev;
        }
      });
      dW.forEach((dw, i) => {
        const r = T + 2 + i;
        put(ws, r, 1, { f: `$${BC}$${A.wacc}${dw ? (dw > 0 ? "+" : "-") + Math.abs(dw) : ""}`, r: sens.rows[i] }, { fmt: XL.PCT2, bold: true, fill: XL.BAND });
        dG.forEach((_, j) => {
          const g = `${colL(2 + j)}$${T + 1}`, w = `$A${r}`, h = at(j), ronic = `MAX(${w}+${auto("base") ? spreadF("base", w) : X("spread")},${g}+0.01)`;
          const capT = `MAX(0,${X("dep")}+${g}/${ronic}*MAX(0,${X("mT")}-${X("dep")})*(1-${X("tax")})-${X("nwc")}*${g}/(1+${g}))`;
          // years 1-5 do not depend on either rate, so their capex is the base case's own; later years move to this cell's steady level
          const c5 = `$${colL(1 + FD)}$${B.cap}/$${colL(1 + FD)}$${B.rev}`;
          const flows = `(${row(h.pre)}-(${row(B.yr)}<=${FD})*${row(B.cap)}-(${row(B.yr)}>${FD})*${row(h.rev)}*(${c5}+(${capT}-${c5})*(${row(B.yr)}-${FD})/${N - FD}))`;
          const f = `IF(${w}>${g},MAX(0,(SUMPRODUCT(${flows}/(1+${w})^${row(B.yr)})+$${LN}$${h.nopat}*(1+${g})*IF($${LN}$${h.nopat}>0,1-${g}/${ronic},1)/(${w}-${g})/(1+${w})^${N})*IF($B$${S.mid}=1,(1+${w})^0.5,1)+$B$${S.nc}-$B$${S.nci})/$B$${S.sh}*$B$${S.carry},"")`;
          put(ws, r, 2 + j, { f, r: sens.grid[i][j] }, { fmt: XL.RS, fill: i === 2 && j === 2 ? C.BLUE : undefined, color: i === 2 && j === 2 ? "FFFFFF" : undefined, bold: i === 2 && j === 2 });
        });
      });
      put(ws, T + 8, 1, "Each cell re-runs the base case at that WACC and terminal growth.", { color: C.GREY, size: 9 });
    }
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: 0 }];
    printSetup(ws);
    return { A, S, SC, blocks, SR, wcol, sensRow };
  }

  // ---------------------------------------------------------------- sheet: Sources and checks
  function sourcesSheet(wb, result, vp) {
    const ws = wb.addWorksheet("Sources and checks");
    title(ws, "Sources and checks", "Decisions the rules made, checks that did not pass, where market inputs came from, and the page behind every figure.");
    widths(ws, [10, 34, 60, 22, 16, 14, 9, 14, 70]);
    let r = 4;
    put(ws, r++, 1, "Decisions", { bold: true, size: 12 });
    header(ws, r++, ["#", "Item", "Detail", "Decision", "Status", "Why"]);
    const d0 = r;
    result.items.forEach((it, i) => {
      put(ws, r, 1, i + 1);
      put(ws, r, 2, it.item, { wrap: true });
      put(ws, r, 3, it.detail, { wrap: true, size: 9 });
      put(ws, r, 4, it.decision || "", { wrap: true });
      const c = put(ws, r, 5, it.status, { fill: it.status === "Pending" ? XL.YELLOW : undefined, bold: it.status === "Pending" });
      c.dataValidation = { type: "list", allowBlank: false, formulae: ['"Pending,Auto-approved,Approved,Rejected"'] };
      put(ws, r, 6, it.note || "", { wrap: true, size: 9 });
      ws.mergeCells(r, 6, r, 9);
      r++;
    });
    if (!result.items.length) put(ws, r++, 2, "Nothing needed a decision.", { color: C.GREY });
    const d1 = Math.max(d0, r - 1);
    r++;
    const fails = result.findings.filter((x) => x.severity !== "info");
    const qc = quality(result);
    put(ws, r++, 1, `Checks: ${qc.checks} run, ${qc.passed} passed${fails.length ? "; the notes below list each line" : ""}`, { bold: true, size: 12 });
    if (fails.length) {
      header(ws, r++, ["Year", "Basis", "Check", "Result", "Message"]);
      for (const x of fails) {
        put(ws, r, 1, x.fy); put(ws, r, 2, x.basis); put(ws, r, 3, x.rule); put(ws, r, 4, x.severity === "error" ? "Failed" : "Note", { color: x.severity === "error" ? C.BAD : C.WARN, bold: true });
        put(ws, r, 5, x.message, { wrap: true, size: 9 }); ws.mergeCells(r, 5, r, 9); r++;
      }
    } else put(ws, r++, 2, "Every balance-sheet, cash-flow and profit tie-out passed.", { color: C.OK });
    r++;
    if (vp) {
      const M = ER.RULES.MARKET;
      put(ws, r++, 1, `Market inputs (reference date: ${M.as_of})`, { bold: true, size: 12 });
      header(ws, r++, ["", "Input", "Source", "Value", "Status"]);
      for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) {
        put(ws, r, 2, M[k].label, { wrap: true });
        put(ws, r, 3, `${M[k].source}${M[k].url ? `\n${M[k].url}` : ""}`, { wrap: true, size: 9 });
        put(ws, r, 4, vp.mk[k], { fmt: k === "beta" ? "0.00" : XL.PCT2 });
        put(ws, r, 5, vp.mk[k] === M[k].value ? M[k].status : "Your input");
        r++;
      }
      put(ws, r, 2, "Share price");
      put(ws, r, 3, vp.res.price ? `Entered by you${vp.mk.price_date ? ` (${vp.mk.price_date})` : ""}` : "Not entered", { size: 9 });
      put(ws, r, 4, vp.res.price || null, { fmt: XL.RS2 });
      put(ws, r, 5, vp.res.price ? "Your input" : "Missing");
      r += 2;
    }
    const basis = result.basis;
    const srcs = result.sources.filter((s) => s.basis === basis).sort((a, b) => (a.stmt + a.metric + a.fy).localeCompare(b.stmt + b.metric + b.fy));
    put(ws, r++, 1, `Where each figure came from (${basis})`, { bold: true, size: 12 });
    header(ws, r++, ["Year", "Line item", "Printed label", "File", "Page", "As printed", "Unit", "Report", "Printed line"]);
    const label = Object.fromEntries(Object.values(STATEMENT_ROWS).flat().map(([l, k]) => [k, l]));
    for (const s of srcs) {
      put(ws, r, 1, s.fy); put(ws, r, 2, label[s.metric] || s.metric); put(ws, r, 3, s.label, { size: 9 }); put(ws, r, 4, s.doc, { size: 9 });
      put(ws, r, 5, s.page); put(ws, r, 6, s.value, { fmt: "#,##0.00" }); put(ws, r, 7, s.unit, { size: 9 });
      put(ws, r, 8, `${s.kind === "own report" ? "Own year" : "Comparative"}${s.ocr ? " · scan" : ""}`, { size: 9 }); put(ws, r, 9, String(s.excerpt).slice(0, 160), { size: 9 });
      r++;
    }
    printSetup(ws);
    return { pendingRange: `'Sources and checks'!$E$${d0}:$E$${d1}` };
  }

  // ---------------------------------------------------------------- sheet: Summary
  function summarySheet(ws, result, st, rt, ms, dc, src, vp, company, files = []) {
    const c = context(result), q = quality(result), Y = st.years, first = st.first;
    widths(ws, [44, ...Y.map(() => 13), 4]);
    put(ws, 1, 1, company, { bold: true, size: 18 });
    put(ws, 2, 1, `${cap1(result.basis)} statements, ₹ crore. Prepared ${today()}${files.length ? ` from ${files.join(", ")}` : ""}.`, { color: C.GREY, size: 9 });
    let r = 4;
    if (vp && dc) {
      const keys = Object.keys(dc.blocks), res = vp.res;
      header(ws, r++, ["Valuation, ₹ per share", ...keys.map((k) => vp.s.scen[k].label), "Weighted"]);
      put(ws, r, 1, "Value per share", { bold: true });
      keys.forEach((k, i) => put(ws, r, 2 + i, { f: `DCF!${dc.SC[k]}${dc.SR + 1}`, r: res.scen[k].perShare }, { fmt: XL.RS, bold: true, color: XL.GREENLINK }));
      put(ws, r, 2 + keys.length, { f: `DCF!${dc.wcol}${dc.SR + 1}`, r: res.weighted }, { fmt: XL.RS, bold: true, color: XL.GREENLINK, fill: C.SUN });
      const vr = r++;
      put(ws, r, 1, "Probability");
      keys.forEach((k, i) => put(ws, r, 2 + i, { f: `DCF!${dc.SC[k]}${dc.A.prob}`, r: vp.s.scen[k].prob }, { fmt: XL.PCT0, color: XL.GREENLINK }));
      put(ws, r, 2 + keys.length, { f: `SUM(B${r}:${colL(1 + keys.length)}${r})`, r: keys.reduce((a, k) => a + vp.s.scen[k].prob, 0) }, { fmt: XL.PCT0 });
      r++;
      put(ws, r, 1, "Upside / (downside) vs share price");
      [...keys.map((k) => res.scen[k].upside), res.weightedUpside].forEach((v, i) =>
        put(ws, r, 2 + i, { f: `IF(AND(N(${ms.B("price")})>0,ISNUMBER(${colL(2 + i)}${vr})),${colL(2 + i)}${vr}/${ms.B("price")}-1,"")`, r: v }, { fmt: XL.PCT }));
      r++;
      put(ws, r, 1, "Share price (₹)");
      put(ws, r, 2, { f: `IF(N(${ms.B("price")})>0,${ms.B("price")},"Enter it on the Market sheet")`, r: res.price || "Enter it on the Market sheet" }, { fmt: XL.RS2, color: XL.GREENLINK });
      r++;
      put(ws, r, 1, "WACC (base case)");
      put(ws, r, 2, { f: `DCF!$${dc.SC.base || "C"}$${dc.A.wacc}`, r: res.scen.base ? res.scen.base.inputs.wacc : undefined }, { fmt: XL.PCT2, color: XL.GREENLINK });
      r++;
      if (dc.blocks.base) {
        put(ws, r, 1, "Share of base value from terminal value");
        put(ws, r, 2, { f: `DCF!$B$${dc.blocks.base.tvs}`, r: res.scen.base.tvShare }, { fmt: XL.PCT, color: XL.GREENLINK });
        r++;
      }
      r++;
      for (const w of res.warnings) { put(ws, r, 1, `Check: ${w}`, { color: C.WARN, bold: true, size: 9 }); r++; }
      if (res.warnings.length) r++;
    } else if (result.noDcf) { put(ws, r, 1, result.noDcf, { bold: true }); r += 2; }
    header(ws, r++, ["Key figures (₹ crore)", ...Y]);
    const lines = [
      ["Revenue", (j) => ({ f: `Financials!${colL(first + j)}${st.rows.revenue_from_operations}`, r: st.z("revenue_from_operations", Y[j]) }), XL.NUM],
      ["Revenue growth", "Revenue growth", XL.PCT], ["EBITDA margin (Ind AS 116)", "EBITDA margin (Ind AS 116)", XL.PCT],
      ["Cash EBITDA margin (after lease payments)", "Cash EBITDA margin (after lease payments)", XL.PCT],
      ["Profit for the year", (j) => ({ f: `Financials!${colL(first + j)}${st.rows.profit_after_tax}`, r: st.z("profit_after_tax", Y[j]) }), XL.NUM],
      ["ROE", "ROE", XL.PCT], ["ROCE (pre-tax)", "ROCE (pre-tax)", XL.PCT], ["FCF after leases", "FCF after leases", XL.NUM],
      ["Net debt incl. leases (negative = net cash)", "Net debt incl. leases", XL.NUM],
    ];
    const ratioFn = Object.fromEntries(RATIOS_XL.map(([n, tpl, , fn]) => [n, [tpl, fn]]));
    for (const [label, how, fmt] of lines) {
      put(ws, r, 1, label);
      Y.forEach((fy, j) => {
        if (typeof how === "function") { put(ws, r, 2 + j, how(j), { fmt, color: XL.GREENLINK }); return; }
        const [tpl, fn] = ratioFn[how];
        if (tpl.includes("@p") && !ER.yearBefore(Y, fy)) return;
        const v = fn(st.z, fy, Y[j - 1]);
        put(ws, r, 2 + j, { f: `Ratios!${colL(rt.first + j)}${rt.rows[how]}`, r: isFinite(v) ? v : undefined }, { fmt, color: XL.GREENLINK });
      });
      r++;
    }
    r++;
    header(ws, r, ["Quality checks", "Result", "Value", "", "What it measures", ...Array(Math.max(0, Y.length - 4)).fill("")]);
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 2).alignment = { horizontal: "center", vertical: "middle" };
    for (const col of [3, 5]) ws.getCell(r, col).alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    r++;
    const tint = { pass: C.SKY, watch: "FFE08A", flag: "FFC3AF", na: "E9EEF6" };
    for (const x of result.quality || []) {
      put(ws, r, 1, x.title);
      put(ws, r, 2, { pass: "Pass", watch: "Watch", flag: "Flag", na: "n/a" }[x.status], { bold: true, fill: tint[x.status], align: "center" });
      put(ws, r, 3, x.value);
      ws.mergeCells(r, 3, r, 4);
      put(ws, r, 5, x.detail, { size: 9, color: C.GREY });
      r++;
    }
    r++;
    put(ws, r, 1, "Review items pending");
    put(ws, r, 2, { f: `COUNTIF(${src.pendingRange},"Pending")`, r: q.pending.length }, { fmt: "0" });
    r++;
    put(ws, r, 1, "Validation checks");
    put(ws, r, 2, `${q.checks} run; ${q.passed} passed; ${q.errors} failed${q.warnings ? `; ${q.warnings} flagged for a look` : ""}`);
    r += 2;
    put(ws, r++, 1, "Notes", { bold: true });
    for (const t of [
      `Figures are read from ${result.obs.length.toLocaleString("en-IN")} printed values; every one links to its page on the Sources and checks sheet.`,
      `Market inputs are reference values (${ER.RULES.MARKET.as_of}) plus the share price you enter. Check them before relying on the valuation.`,
      ...(vp && vp.res.carry && vp.res.carry.days ? [`The value starts from the accounts of ${vp.res.carry.from} and is carried ${vp.res.carry.days} days to the price date, ${vp.res.carry.to}, at the cost of equity. Dividends paid since are not taken off.`] : []),
      "The DCF is a model on stated assumptions, shown as a range of cases. It is not a recommendation to buy or sell.",
    ]) put(ws, r++, 1, t, { color: C.GREY, size: 9 });
    ws.views = [{ state: "frozen", xSplit: 0, ySplit: 3 }];
    printSetup(ws, false);
  }

  async function buildExcel(result, { ExcelJS, JSZip, company, files = [], valuation }) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Equity Research Desk";
    wb.calcProperties.fullCalcOnLoad = true;
    const summary = wb.addWorksheet("Summary", { properties: { tabColor: { argb: "FF" + C.BLUE } } });
    const st = financialsSheet(wb, result);
    const rt = ratiosSheet(wb, st);
    const vp = valuationPack(result, valuation);
    let dc = null, ms = null;
    if (vp) {
      ms = marketSheet(wb, st, vp); // the DCF links to the market sheet, so it is built first, then the tabs are reordered
      dc = dcfSheet(wb, st, ms, vp);
    }
    const src = sourcesSheet(wb, result, vp);
    summarySheet(summary, result, st, rt, ms, dc, src, vp, company, files);
    // the website's look: large plain titles, a blue opening on the first sheet, hairlines in place of the grid
    for (const ws of wb.worksheets) {
      const n = Math.max(6, ws.columnCount), open = ws === summary;
      ws.eachRow((row, k) => {
        if (k < 4 || !row.hasValues) return;
        for (let col = 1; col <= n; col++) ws.getCell(k, col).border = { bottom: { style: "thin", color: { argb: "FFE6EBF4" } } };
      });
      if (open) for (let k = 1; k <= n; k++) for (const row of [1, 2]) ws.getCell(row, k).fill = XL.fill(C.BLUE);
      ws.getCell(1, 1).font = XL.font({ size: open ? 26 : 20, bold: true, color: open ? "FFFFFF" : C.INK });
      ws.getCell(2, 1).font = XL.font({ size: 10, color: open ? "FFFFFF" : C.GREY });
      for (const row of [1, 2]) ws.getCell(row, 1).alignment = { vertical: "middle", horizontal: "left", indent: open ? 1 : undefined };
      ws.getRow(1).height = open ? 50 : 36; ws.getRow(2).height = open ? 26 : 20;
      ws.properties.tabColor = { argb: "FF" + (open ? C.BLUE : ws.name === "DCF" ? C.SUN : C.S2) };
      ws.views = (ws.views && ws.views.length ? ws.views : [{}]).map((v) => ({ ...v, showGridLines: false }));
    }
    const order = ["Summary", "Financials", "Ratios", "DCF", "Market", "Sources and checks"];
    wb.worksheets.forEach((w) => { const i = order.indexOf(w.name); w.orderNo = i >= 0 ? i : 99; });
    const raw = await wb.xlsx.writeBuffer();
    const Z = JSZip || root.JSZip;
    return Z ? repackZip(raw, Z, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") : raw;
  }

  /** Re-zip without directory entries (some viewers refuse such files); for decks also write the theme. */
  async function repackZip(buf, Z, mimeType = "application/vnd.openxmlformats-officedocument.presentationml.presentation", theme = null, fixChart = null) {
    const src = await Z.loadAsync(buf), out = new Z();
    const names = Object.keys(src.files).filter((n) => !src.files[n].dir), num = (n) => +(/(\d+)\.xml$/.exec(n) || [])[1];
    const charts = names.filter((n) => /^ppt\/charts\/chart\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b)); // in the order they were added
    for (const n of names) {
      if (theme && n.endsWith(".xml") && (n === "ppt/theme/theme1.xml" || n.startsWith("ppt/charts/"))) {
        let xml = await src.files[n].async("string");
        if (n === "ppt/theme/theme1.xml") xml = themeXml(xml, theme);
        xml = xml.split('<c:crossesAt val="autoZero"/>').join('<c:crosses val="autoZero"/>');
        if (fixChart && charts.includes(n)) xml = fixChart(xml, charts.indexOf(n));
        out.file(n, xml, { createFolders: false });
      } else out.file(n, await src.files[n].async("uint8array"), { createFolders: false });
    }
    return out.generateAsync({ type: "arraybuffer", compression: "DEFLATE", mimeType });
  }
  const SLOTS = ["dk1", "lt1", "dk2", "lt2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  function themeXml(xml, theme) {
    const name = String(theme.name).replace(/[&<>"]/g, "");
    const scheme = `<a:clrScheme name="${name}">` + SLOTS.map((k) => `<a:${k}><a:srgbClr val="${theme.colors[k]}"/></a:${k}>`).join("") + "</a:clrScheme>";
    let out = xml.replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, () => scheme);
    if (theme.font) out = out.replace(/(<a:(majorFont|minorFont)>\s*<a:latin typeface=")[^"]*"/g, (_, h, k) => `${h}${k === "majorFont" ? theme.head || theme.font : theme.font}"`);
    return out;
  }

  /** "Revenue up 13.3% a year since FY2021" / "Revenue down 12.5% in FY2026" */
  function growthPhrase(c) {
    const o = observations(c), up = !(o.cagr < 0), n = ER.yearNo(c.y1) - ER.yearNo(c.y0);
    return n > 1 ? `Revenue ${up ? "up" : "down"} ${pc(Math.abs(o.cagr))} a year since ${c.y0}` : `Revenue ${up ? "up" : "down"} ${pc(Math.abs(o.cagr))} in ${c.y1}`;
  }

  const ERX = { setScale, growthPhrase, buildExcel, repackZip, context, kpis, observations, quality, valuationPack, implied, howSet, takeaways, STATEMENT_ROWS, SERIES, shade, C, F, gv, rv };
  root.ERX = ERX;
  if (typeof module !== "undefined" && module.exports) module.exports = ERX;
})(typeof window !== "undefined" ? window : globalThis);
