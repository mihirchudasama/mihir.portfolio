/* Equity Research Desk: PowerPoint deck (PptxGenJS 3.12). Needs engine.js and exports.js.
 * buildPptx(result, {PptxGenJS, JSZip, company, files, valuation, outputType}) -> ArrayBuffer (or Buffer in Node)
 * 16:9, fourteen slides, native charts and tables so everything stays editable.
 * The look is the page's: a navy band with the message in it, a folder tab for each section, one ruled sheet below.
 * There is one slide layout per section, so a slide added in PowerPoint gets the right tab by itself.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const ERX = root.ERX || (typeof require !== "undefined" ? require("./exports.js") : null);
  const isNum = ER.isNum, { C, F } = ERX;
  const { pc, rs, xx, signPct, cap1, nIN0, nCr, today } = F;

  // Cambria and Arial ship with Office on Windows and Mac; Cambria sets close to the page's serif and its figures stand level
  const THEME = { name: "Equity Research Desk", font: "Arial", head: "Cambria",
    colors: { dk1: C.INK, lt1: "FFFFFF", dk2: C.NAVY, lt2: C.TINT, accent1: C.S1, accent2: C.S2, accent3: C.S3, accent4: C.LIFT, accent5: C.ONRULE, accent6: "B4C6E6", hlink: C.S3, folHlink: C.ONRULE } };
  // theme colours, so a change of theme in PowerPoint recolours the whole deck
  const INK = "tx1", WHITE = "bg1", NAVY = "tx2", TINT = "bg2", S1 = "accent1", S2 = "accent2", S3 = "accent3", LIFT = "accent4", ONRULE = "accent5";
  const GREY = C.GREY, RULE = C.RULE, PALE = C.PALE, HEAD = "+mj-lt", BODY = "+mn-lt";

  const W = 13.333, X0 = 0.6, WIDE = 12.133, XR = X0 + WIDE, BAND = 1.98, TOP = 2.34, H = 4.5, BOTTOM = TOP + H;
  // the largest size, in points, at which a text of this length stays on one line of w inches
  const fit = (t, w, max, min = 12, em = 0.54) => Math.max(min, Math.min(max, Math.floor((w * 72) / (em * Math.max(1, String(t).length)))));
  // Arial's letter widths, in thousandths of the type size: enough to see where a line of text will break
  const AW = {};
  for (const [w, chars] of [[222, "ijl'|"], [278, " !,./:;ftI[]"], [333, "-()r"], [500, "cksvxyzJ"], [584, "+−=<>~×"], [611, "FTZ"], [667, "ABEKPSVXY&"], [722, "CDHNRUw"], [778, "GOQ"], [833, "mM"], [889, "%"], [944, "W"]]) for (const ch of chars) AW[ch] = w;
  const inches = (t, size) => Array.from(t).reduce((a, ch) => a + (AW[ch] || 556), 0) * size / 72000;
  /** How full the last line is when a text wraps at this width: 1 for one line, less for a stray word. */
  const lastLine = (t, size, w) => {
    let line = "", n = 1;
    for (const word of t.split(/(?<=[ -])/)) { if (line && inches((line + word).trimEnd(), size) > w) { n++; line = word; } else line += word; }
    return n === 1 ? 1 : inches(line, size) / w / (n > 2 ? 2 : 1);
  };
  const tight = (size) => -Math.round(size * 0.18) / 10;
  const short = (t, n) => (String(t).length > n ? String(t).slice(0, n - 1).replace(/[\s,.;]+$/, "") + "…" : String(t));

  async function buildPptx(result, { PptxGenJS, JSZip, company, files = [], valuation, outputType = "arraybuffer" }) {
    const pres = new PptxGenJS();
    pres.layout = "LAYOUT_WIDE";
    pres.author = "Equity Research Desk";
    pres.company = "Equity Research Desk";
    pres.title = `${company}: equity research summary`;
    pres.theme = { headFontFace: THEME.head, bodyFontFace: THEME.font };
    const c = ERX.context(result), q = ERX.quality(result), obs = ERX.observations(c), vp = ERX.valuationPack(result, valuation);
    const Y = c.years, y1 = c.y1, cats = Y.map((y) => y.replace("FY20", "FY"));
    const gv = (k, y) => ERX.gv(c, k, y), rv = (k, y) => ERX.rv(c, k, y);
    const z0 = (v) => (isNum(v) ? v : 0);
    const cashMargin = (y) => (z0(gv("d_ebitda", y)) + z0(gv("lease_principal_paid", y)) + z0(gv("lease_interest_paid", y))) / gv("revenue_from_operations", y);
    const r = vp ? vp.res : null;
    const weighted = r && isNum(r.weighted);

    // ---------------- layouts
    const SECTIONS = ["Summary", "Financials", ...(vp ? ["Valuation", "Appendix"] : [])];
    const plain = { margin: 0, isTextBox: true };
    pres.defineSlideMaster({
      title: "Title", background: { color: NAVY },
      objects: [
        { text: { text: "Equity Research Desk", options: { ...plain, x: X0, y: 0.5, w: 6, h: 0.35, fontSize: 14, bold: true, color: WHITE, valign: "middle" } } },
        { placeholder: { options: { name: "title", type: "title", x: X0, y: 1.08, w: WIDE, h: 1.1, fontSize: 60, charSpacing: tight(60), color: WHITE, valign: "middle", align: "left", margin: 0 }, text: "" } },
      ],
    });
    for (const active of SECTIONS) {
      let tx = X0;
      const tabs = SECTIONS.map((name) => {
        const on = name === active, x = tx;
        tx += 1.34 + 0.07;
        return { text: { text: name, options: { shape: "round2SameRect", x, y: BAND - 0.43, w: 1.34, h: 0.43, fill: { color: on ? WHITE : LIFT }, line: { color: on ? WHITE : LIFT, width: 0 },
          fontSize: 12.5, bold: on, color: on ? NAVY : WHITE, align: "center", valign: "middle", margin: 0, objectName: `Tab ${name}` } } };
      });
      pres.defineSlideMaster({
        title: active, background: { color: WHITE },
        objects: [
          { rect: { x: 0, y: 0, w: W, h: BAND, fill: { color: NAVY }, line: { color: NAVY, width: 0 }, objectName: "Band" } },
          { text: { text: short(company, 70), options: { ...plain, x: X0, y: 0.31, w: 8.4, h: 0.32, fontSize: 15, fontFace: HEAD, color: WHITE, valign: "middle" } } },
          { text: { text: "Equity Research Desk", options: { ...plain, x: XR - 3.4, y: 0.31, w: 3.4, h: 0.32, fontSize: 11, color: PALE, align: "right", valign: "middle" } } },
          ...tabs,
          { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.68, w: WIDE, h: 0.76, fontSize: 30, charSpacing: tight(30), color: WHITE, valign: "middle", align: "left", margin: 0 }, text: "" } },
          { text: { text: "₹ crore unless stated. Model output on stated assumptions, not investment advice.", options: { ...plain, x: X0, y: 7.04, w: 9, h: 0.26, fontSize: 10, color: GREY, valign: "middle" } } },
        ],
        slideNumber: { x: XR - 0.6, y: 7.04, w: 0.6, h: 0.26, margin: 0, valign: "middle", fontSize: 10, color: GREY, align: "right" },
      });
    }
    let sectionNow = "";
    const slide = (section, title, notes) => {
      if (section !== sectionNow) { pres.addSection({ title: section }); sectionNow = section; }
      const s = pres.addSlide({ masterName: section, sectionTitle: section });
      const size = title.length <= 60 ? 30 : title.length <= 70 ? 26 : 22;
      s.addText(size === 30 ? title : [{ text: title, options: { fontSize: size } }], { placeholder: "title" });
      if (notes) s.addNotes(notes);
      return s;
    };

    // ---------------- parts
    const tx = (s, text, o) => s.addText(text, { margin: 0, isTextBox: true, color: INK, fontSize: 14, valign: "top", ...o });
    const big = (s, text, o) => tx(s, text, { fontFace: HEAD, color: NAVY, valign: "middle", charSpacing: tight(o.fontSize || 14), ...o });
    const box = (s, x, y, w, h, color, name) => s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color }, line: { color, width: 0 }, objectName: name || "Fill" });
    const rule = (s, x, y, w, h, color = RULE, width = 0.75) => s.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width }, objectName: "Rule" });
    /** A ruled sheet: hairlines inside, one navy frame around. cols and rows are positions of the inner lines. */
    const sheet = (s, x, y, w, h, cols = [], rows = [], name = "Sheet") => {
      cols.forEach((v) => rule(s, Array.isArray(v) ? v[0] : v, Array.isArray(v) ? v[1] : y, 0, Array.isArray(v) ? v[2] : h));
      rows.forEach((v) => rule(s, Array.isArray(v) ? v[0] : x, Array.isArray(v) ? v[1] : v, Array.isArray(v) ? v[2] : w, 0));
      s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, line: { color: NAVY, width: 1.75 }, objectName: name });
    };
    const heading = (s, text, x, y, w) => tx(s, text, { x, y, w, h: 0.32, fontSize: 15, bold: true, valign: "middle" });
    /** Series key in the page's style: a square, the name, the latest figure. */
    const key = (s, x, y, items) => items.forEach(([name, color, value]) => {
      box(s, x, y + 0.075, 0.15, 0.15, color, `Key ${name}`);
      const w = (name.length + (value ? value.length * 1.15 + 1 : 0)) * 0.087 + 0.12;
      tx(s, value ? [{ text: `${name} `, options: { color: GREY } }, { text: value, options: { bold: true, color: INK } }] : name, { x: x + 0.23, y, w, h: 0.3, fontSize: 12, color: GREY, valign: "middle" });
      x += w + 0.45;
    });
    /** One figure in a cell; on = the navy cell of the sheet. */
    const stat = (s, x, y, w, h, value, label, note, { on = false, tone, size = 40 } = {}) => {
      if (on) box(s, x, y, w, h, NAVY, `Cell ${label}`);
      const pad = 0.26, sz = fit(value, w - 2 * pad, size, 16), vh = (sz * 1.25) / 72, lh = 0.3, nh = note ? 0.28 : 0, y0 = y + Math.max(0.08, (h - vh - lh - nh) / 2);
      tx(s, label, { x: x + pad, y: y0, w: w - pad - 0.1, h: lh, fontSize: 13, bold: true, color: on ? WHITE : INK, valign: "middle" });
      big(s, value, { x: x + pad, y: y0 + lh, w: w - pad - 0.05, h: vh, fontSize: sz, color: on ? WHITE : NAVY });
      if (note) tx(s, note, { x: x + pad, y: y0 + lh + vh, w: w - pad - 0.1, h: nh, fontSize: 12, bold: !!tone, color: on ? WHITE : tone === "good" ? C.OK : tone === "bad" ? C.BAD : GREY, valign: "middle" });
    };
    const none = () => ({ type: "none" }), hair = (color = RULE, pt = 0.75) => ({ type: "solid", pt, color });
    /** Table cell with a hairline below; fresh options each time because PptxGenJS changes them. */
    const cell = (text, o = {}) => ({ text, options: { fontSize: 13, color: INK, valign: "middle", margin: [0.03, 0.14, 0.03, 0.14], border: [none(), none(), hair(), none()], ...o } });
    const headCell = (text, o = {}) => cell(text, { bold: true, color: WHITE, fill: { color: NAVY }, border: [none(), none(), none(), none()], ...o });

    // ---------------- charts
    const AX = () => ({ catAxisLabelColor: GREY, valAxisLabelColor: GREY, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, catAxisLabelFontFace: BODY, valAxisLabelFontFace: BODY, catAxisLabelPos: "low",
      valGridLine: { color: RULE, size: 0.75 }, catGridLine: { style: "none" }, catAxisLineShow: true, catAxisLineColor: C.LIGHT, valAxisLineShow: false, showLegend: false, showTitle: false,
      dataLabelFontFace: BODY, dataLabelFontSize: 12, dataLabelColor: INK, plotArea: { fill: { color: "FFFFFF" } } });
    const NUMF = ["#,##0", "#,##0.0", "#,##0.00"][F.crDp()] || "#,##0";
    // a percent axis needs decimals when the values span only a few points
    const pctFmt = (series) => { const v = series.flatMap((x) => x.values).filter(isNum); const span = v.length ? Math.max(...v, 0) - Math.min(...v, 0) : 1; return span < 0.04 ? "0.0%" : "0%"; };
    // bars start at zero; the axis carries decimals only when the amounts are small
    const axisFmt = (series) => { const v = series.flatMap((x) => x.values).filter(isNum).map(Math.abs); const mx = v.length ? Math.max(...v) : 0; return mx >= 20 ? "#,##0" : mx >= 2 ? "#,##0.0" : "#,##0.00"; };
    const unit = (series) => {
      const v = series.flatMap((x) => x.values).filter(isNum), span = v.length ? Math.max(...v, 0) - Math.min(...v, 0) : 0;
      if (!(span > 0)) return {};
      const raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw));
      return { valAxisMajorUnit: +([1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)).toPrecision(6) };
    };
    const floor0 = (series) => (series.flatMap((x) => x.values).filter(isNum).every((v) => v >= 0) ? { valAxisMinVal: 0 } : {});
    const head = (series) => { const v = series.flatMap((x) => x.values).filter(isNum); return v.length && v.every((x) => x >= 0) && Math.max(...v) > 0 ? { valAxisMaxVal: +(Math.max(...v) * 1.12).toPrecision(4) } : {}; };
    const COLORS = [S1, S2, S3];
    // bars that carry their own figures need no scale beside them
    const bar = (s, series, { labels = series.length === 1, ...o }) => s.addChart(pres.charts.BAR, series, { barDir: "col", ...AX(), barGapWidthPct: series.length === 1 ? 55 : 60, barOverlapPct: series.length > 1 ? -6 : 0,
      showValue: labels, dataLabelPosition: "outEnd", dataLabelFormatCode: NUMF, valAxisLabelFormatCode: axisFmt(series), ...floor0(series), ...(labels ? { valAxisHidden: true, valGridLine: { style: "none" }, ...head(series) } : unit(series)),
      chartColors: COLORS.slice(0, series.length), ...o });
    const line = (s, series, o) => s.addChart(pres.charts.LINE, series, { ...AX(), lineSize: 2.75, lineDataSymbol: "circle", lineDataSymbolSize: 8, valAxisLabelFormatCode: pctFmt(series), ...unit(series), ...floor0(series), chartColors: COLORS.slice(0, series.length), ...o });
    const ser = (name, f) => ({ name, labels: cats, values: Y.map((y) => { const v = f(y); return isNum(v) ? v : null; }) });
    const crNow = (k) => { const v = gv(k, y1); return isNum(v) ? F.num(v) : "–"; };

    // ================================================================ 1. title
    pres.addSection({ title: "Summary" }); sectionNow = "Summary";
    const s1 = pres.addSlide({ masterName: "Title", sectionTitle: "Summary" });
    const one = fit(company, WIDE, 60, 20, 0.55), nameSize = one >= 38 ? one : company.length <= 90 ? 34 : 26; // long names run to two lines
    s1.addText(nameSize === 60 ? company : [{ text: company, options: { fontSize: nameSize } }], { placeholder: "title" });
    tx(s1, `Prepared ${today()}`, { x: XR - 4, y: 0.5, w: 4, h: 0.35, fontSize: 12, color: PALE, align: "right", valign: "middle" });
    const m1 = rv("EBITDA margin", y1), pkm = obs.peak;
    big(s1, `${ERX.growthPhrase(c)}.${isNum(m1) ? ` EBITDA margin ${pc(m1)}${pkm && pkm[0] !== y1 ? ` vs a ${pc(pkm[1])} peak` : ""}.` : ""}`, { x: X0, y: 2.22, w: WIDE, h: 0.5, fontSize: 22, color: WHITE });
    tx(s1, `${cap1(c.basis)} statements, ${c.y0} to ${y1}, in ₹ crore.`, { x: X0, y: 2.78, w: WIDE, h: 0.35, fontSize: 13, color: PALE, valign: "middle" });
    const sy = 3.62, sh = 2.95;
    if (weighted) {
      const lw = 4.45, keys = vp.keys, kw = (WIDE - lw) / keys.length;
      box(s1, X0, sy, WIDE, sh, WHITE, "Sheet");
      tx(s1, "Weighted value of one share", { x: X0 + 0.32, y: sy + 0.28, w: lw - 0.5, h: 0.32, fontSize: 15, bold: true, valign: "middle" });
      const vs = fit(rs(r.weighted), lw - 0.6, 72, 28, 0.56);
      big(s1, rs(r.weighted), { x: X0 + 0.32, y: sy + 0.66, w: lw - 0.4, h: 1.2, fontSize: vs });
      tx(s1, r.price ? `${signPct(r.weightedUpside, 0)} vs a ${rs(r.price)} share price` : "Ten-year DCF, three cases", { x: X0 + 0.32, y: sy + 2.12, w: lw - 0.5, h: 0.32, fontSize: 13, bold: !!r.price,
        color: r.price ? (r.weightedUpside >= 0 ? C.OK : C.BAD) : GREY, valign: "middle" });
      keys.forEach((k, i) => {
        const x = X0 + lw + i * kw, d = r.scen[k], sc = vp.s.scen[k], pad = 0.24;
        rule(s1, x, sy, 0, sh);
        tx(s1, sc.label, { x: x + pad, y: sy + 0.28, w: 1.2, h: 0.32, fontSize: 15, bold: true, valign: "middle" });
        tx(s1, `${pc(sc.prob, 0)} weight`, { x: x + kw - 1.3 - pad, y: sy + 0.28, w: 1.3, h: 0.32, fontSize: 12, color: GREY, align: "right", valign: "middle" });
        big(s1, d.ok ? rs(d.perShare) : "–", { x: x + pad, y: sy + 0.68, w: kw - pad - 0.05, h: 0.75, fontSize: fit(d.ok ? rs(d.perShare) : "–", kw - 2 * pad, 34, 16, 0.56) });
        [["Growth", pc(sc.g1)], ["Margin", pc(sc.mT)], ["WACC", d.ok ? pc(d.inputs.wacc) : "–"]].forEach(([l, v], j) => {
          const yy = sy + 1.6 + j * 0.38;
          rule(s1, x + pad, yy, kw - 2 * pad, 0);
          tx(s1, l, { x: x + pad, y: yy + 0.03, w: 1.1, h: 0.34, fontSize: 12, color: GREY, valign: "middle" });
          tx(s1, v, { x: x + kw - pad - 1.1, y: yy + 0.03, w: 1.1, h: 0.34, fontSize: 12, bold: true, align: "right", valign: "middle" });
        });
      });
    } else {
      box(s1, X0, sy, WIDE, 1.9, WHITE, "Sheet");
      ERX.kpis(c).forEach(([l, v, n], i, a) => { const w = WIDE / a.length; if (i) rule(s1, X0 + i * w, sy, 0, 1.9); stat(s1, X0 + i * w, sy, w, 1.9, v, l, n); });
    }
    if (files.length) tx(s1, short(`Read from ${files.join(", ")}`, 150), { x: X0, y: 6.86, w: WIDE, h: 0.3, fontSize: 11, color: PALE, valign: "middle" });
    s1.addNotes(`Summary of ${company} from its published statements. Valuation is a range of three DCF cases with stated assumptions, not a recommendation.`);

    // ================================================================ 2. the short version: the figure first, then what it says
    const tk = ERX.takeaways(result, c, vp).slice(0, 7);
    const s2 = slide("Summary", "The short version", "The main findings on one page. Detail follows.");
    const figure = (t) => {
      const money = t.match(/−?₹[\d,.]*\d(?: cr)?/g) || [], ratio = t.match(/−?\d[\d,.]*(?:%|x)/g) || [];
      if (/^DCF value/.test(t)) return money[money.length - 1] || "";
      if (/^At ₹/.test(t)) return ratio[0] || money[0] || "";
      const count = t.match(/^\d+/);
      if (count) return count[0];
      const first = [money[0], ratio[0]].filter(Boolean).sort((a, b) => t.indexOf(a) - t.indexOf(b));
      return first[0] || "";
    };
    const figs = tk.map(figure), rowT = H / Math.max(tk.length, 4), figSize = Math.min(rowT > 0.8 ? 36 : 28, ...figs.map((v) => fit(v, 2.55, 36, 16, 0.58)));
    // the width at which no sentence leaves a stray word on its last line
    const ts = tk.length > 6 ? 15 : 17, room = WIDE - 3.1 - 0.1, widths = Array.from({ length: 24 }, (_, i) => room - 0.3 - i * 0.1);
    const best = widths.map((w) => [w, Math.min(...tk.map((t) => lastLine(t, ts, w)))]).reduce((a, b) => (b[1] > a[1] + 0.02 ? b : a))[0];
    rule(s2, X0, TOP, WIDE, 0, NAVY, 1.75);
    s2.addTable(tk.map((t, i) => [
      cell(figs[i], { fontFace: HEAD, fontSize: figSize, charSpacing: tight(figSize), color: NAVY, margin: [0, 0.1, 0, 0] }),
      cell(t, { fontSize: ts, margin: [0, +(room - best - 0.04).toFixed(2), 0, 0.1] }),
    ]), { x: X0, y: TOP, w: WIDE, colW: [3.1, WIDE - 3.1], rowH: rowT, objectName: "Findings" });

    // ================================================================ 3. growth
    const gNow = rv("Revenue growth", y1), sideW = 3.55, sideX = XR - sideW, third = H / 3;
    const s3 = slide("Financials", ERX.growthPhrase(c), obs.growth.join(" "));
    const twoYears = !(obs.gmax && obs.gmin && obs.gmax[0] !== obs.gmin[0]);
    const g3 = [[signPct(gNow), `Growth in ${y1}`], ...(twoYears ? [[`₹${nCr.format(gv("revenue_from_operations", y1))} cr`, `Revenue, ${y1}`], [`₹${nCr.format(gv("revenue_from_operations", c.y0))} cr`, `Revenue, ${c.y0}`]]
      : [[pc(obs.gmax[1]), `Fastest year, ${obs.gmax[0]}`], [pc(obs.gmin[1]), `Slowest year, ${obs.gmin[0]}`]])];
    g3.forEach(([v, l], i) => stat(s3, sideX, TOP + i * third, sideW, third, v, l, "", { on: i === 0 }));
    heading(s3, "Revenue, ₹ crore", X0 + 0.3, TOP + 0.22, 6);
    bar(s3, [ser("Revenue, ₹ crore", (y) => gv("revenue_from_operations", y))], { x: X0 + 0.15, y: TOP + 0.6, w: WIDE - sideW - 0.3, h: H - 0.72, dataLabelFontSize: 14, catAxisLabelFontSize: 13, altText: `Revenue by year, ${c.y0} to ${y1}` });
    sheet(s3, X0, TOP, WIDE, H, [sideX], [[sideX, TOP + third, sideW], [sideX, TOP + 2 * third, sideW]]);

    // ================================================================ 4. profitability
    const mh = vp ? vp.f.marginHist.filter(([, m]) => isNum(m)) : [], pk = mh.length ? mh.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
    const s4 = slide("Financials", vp && pk && pk[0] !== y1 ? `Cash EBITDA margin ${pc(vp.f.m0)} in ${y1}, from ${pc(pk[1])} in ${pk[0]}` : `EBITDA margin ${pc(rv("EBITDA margin", y1))} in ${y1}`, obs.margins.join(" "));
    const w4 = 4.35, x4 = XR - w4;
    heading(s4, "Margins, % of revenue", X0 + 0.3, TOP + 0.22, 6);
    line(s4, [ser("EBITDA (Ind AS 116)", (y) => rv("EBITDA margin", y)), ser("Cash EBITDA after lease payments", cashMargin), ser("Profit", (y) => rv("PAT margin", y))],
      { x: X0 + 0.15, y: TOP + 0.6, w: WIDE - w4 - 0.35, h: H - 0.72, altText: `EBITDA, cash EBITDA and profit margins, ${c.y0} to ${y1}` });
    [["EBITDA", S1, rv("EBITDA margin", y1), "As the accounts report it (Ind AS 116), before rent on leased property and equipment."],
      ["Cash EBITDA", S2, cashMargin(y1), "After those lease payments are taken off. The valuation uses this margin."],
      ["Profit", S3, rv("PAT margin", y1), "What is left for shareholders after every cost, interest and tax."]].forEach(([l, col, v, d], i) => {
      const yy = TOP + i * third;
      box(s4, x4 + 0.28, yy + 0.3, 0.17, 0.17, col, `Key ${l}`);
      tx(s4, l, { x: x4 + 0.56, y: yy + 0.22, w: 2, h: 0.34, fontSize: 15, bold: true, valign: "middle" });
      big(s4, pc(v), { x: XR - 1.75, y: yy + 0.14, w: 1.5, h: 0.5, fontSize: 28, align: "right" });
      tx(s4, d, { x: x4 + 0.56, y: yy + 0.7, w: w4 - 0.84, h: 0.68, fontSize: 12.5, color: GREY });
    });
    sheet(s4, X0, TOP, WIDE, H, [x4], [[x4, TOP + third, w4], [x4, TOP + 2 * third, w4]]);

    // ================================================================ 5. returns and cash
    const pb = (result.quality || []).find((x) => x.id === "profit_backed"), half = WIDE / 2, xm = X0 + half;
    const s5 = slide("Financials", `ROE ${pc(rv("ROE", y1))} in ${y1}${pb && pb.value !== "–" ? `; cash after leases ${pb.value} profit` : ""}`, [...obs.returns, ...obs.cash].join(" "));
    heading(s5, "Returns", X0 + 0.3, TOP + 0.22, 5);
    key(s5, X0 + 0.3, TOP + 0.6, [["ROE", S1, pc(rv("ROE", y1))], ["ROCE (pre-tax)", S2, pc(rv("ROCE (pre-tax)", y1))]]);
    line(s5, [ser("ROE", (y) => rv("ROE", y)), ser("ROCE (pre-tax)", (y) => rv("ROCE (pre-tax)", y))], { x: X0 + 0.15, y: TOP + 0.98, w: half - 0.35, h: H - 1.1, altText: `Return on equity and on capital, ${c.y0} to ${y1}` });
    heading(s5, "Cash generation, ₹ crore", xm + 0.3, TOP + 0.22, 5);
    key(s5, xm + 0.3, TOP + 0.6, [["Operating cash flow", S1, crNow("cash_from_operations")], ["Free, after leases", S2, isNum(rv("FCF after leases", y1)) ? F.num(rv("FCF after leases", y1)) : "–"]]);
    bar(s5, [ser("Operating cash flow", (y) => gv("cash_from_operations", y)), ser("Free cash flow after leases", (y) => rv("FCF after leases", y))],
      { x: xm + 0.15, y: TOP + 0.98, w: half - 0.35, h: H - 1.1, altText: `Operating and free cash flow, ${c.y0} to ${y1}` });
    sheet(s5, X0, TOP, WIDE, H, [xm]);

    // ================================================================ 6. balance sheet
    const nd = rv("Net debt excl. leases", y1), leases = gv("d_lease_liabilities", y1);
    const s6 = slide("Financials", isNum(nd) && nd < 0 ? (leases > 0 ? `Net cash ₹${nCr.format(-nd)} cr, beside ₹${nCr.format(leases)} cr of lease liabilities` : `Net cash ₹${nCr.format(-nd)} cr and no lease liabilities`) : leases > 0 ? `Net debt ₹${nCr.format(nd)} cr plus ₹${nCr.format(leases)} cr of leases` : `Net debt ₹${nCr.format(nd)} cr, no lease liabilities`,
      obs.balance.join(" "));
    const rd1 = rv("Receivable days", y1), rd0 = rv("Receivable days", c.y0), q4 = WIDE / 4, h6 = 1.36;
    [[isNum(nd) ? `₹${nCr.format(Math.abs(nd))} cr` : "–", nd < 0 ? "Net cash" : "Net debt", "before leases"],
      [xx(rv("Net debt incl. leases / EBITDA", y1), 2), "Net debt / EBITDA", "leases included"],
      [xx(rv("Interest cover", y1)), "Interest cover", "EBIT / finance costs"],
      [isNum(rd1) ? `${rd1.toFixed(0)} days` : "–", "Receivable days", isNum(rd0) ? `${rd0.toFixed(0)} in ${c.y0}` : "", isNum(rd1) && isNum(rd0) ? (rd1 <= rd0 ? "good" : "bad") : undefined]]
      .forEach(([v, l, n, tone], i) => stat(s6, X0 + i * q4, TOP, q4, h6, v, l, n, { on: i === 0, tone, size: 28 }));
    heading(s6, "Cash and what is owed, ₹ crore", X0 + 0.3, TOP + h6 + 0.14, 4.2);
    key(s6, X0 + 4.6, TOP + h6 + 0.15, [["Cash and liquid investments", S1, crNow("d_cash_and_liquid_investments")], ["Borrowings", S2, crNow("d_borrowings")], ["Leases", S3, crNow("d_lease_liabilities")]]);
    bar(s6, [ser("Cash and liquid investments", (y) => gv("d_cash_and_liquid_investments", y)), ser("Borrowings", (y) => gv("d_borrowings", y)), ser("Lease liabilities", (y) => gv("d_lease_liabilities", y))],
      { x: X0 + 0.15, y: TOP + h6 + 0.48, w: WIDE - 0.3, h: H - h6 - 0.56, altText: `Cash, borrowings and lease liabilities, ${c.y0} to ${y1}` });
    sheet(s6, X0, TOP, WIDE, H, [1, 2, 3].map((i) => [X0 + i * q4, TOP, h6]), [TOP + h6]);

    // ================================================================ 7. quality: what needs a look gets the room, what passed is listed beside it
    const s7 = slide("Financials", `${q.pass} of ${q.total} checks pass${q.flag ? `, ${q.flag} flagged` : ""}${q.watch ? `, ${q.watch} to watch` : ""}`,
      "Each check compares the reported numbers with a threshold from the decision rules. Watch and flag are prompts to read the notes, not verdicts.");
    const QS = result.quality || [], look = [...QS.filter((x) => x.status === "flag"), ...QS.filter((x) => x.status === "watch")], fine = QS.filter((x) => x.status === "pass"), na = QS.filter((x) => x.status === "na");
    const okRows = [...fine.map((x) => [x.title, x.value]), ...na.map((x) => [x.title, "n/a"])];
    const listTable = (s, x, w, title, rows, name) => {
      const rh = Math.min(0.62, (H - 0.46) / Math.max(rows.length, 1)), fs = rh < 0.36 ? 11 : 13;
      s.addTable([[headCell(title, { colspan: 2, fontSize: 14 })], ...rows.map(([a, b]) => [cell(a, { fontSize: fs, bold: true }), cell(b, { fontSize: fs, align: "right" })])],
        { x, y: TOP, w, colW: [w * 0.54, w * 0.46], rowH: [0.46, ...rows.map(() => rh)], objectName: name });
    };
    if (look.length && !okRows.length) {
      s7.addTable([[headCell("Worth a look", { colspan: 4, fontSize: 14 })], ...look.map((x) => [
        cell(x.status === "flag" ? "Flag" : "Watch", { bold: true, fontSize: 12, color: x.status === "flag" ? C.BAD : C.WARN }), cell(x.title, { bold: true, fontSize: 12 }), cell(short(x.why, 88), { fontSize: 11, color: GREY }), cell(x.value, { align: "right", fontSize: 12 })])],
        { x: X0, y: TOP, w: WIDE, colW: [0.85, 2.75, 6.2, 2.333], rowH: [0.46, ...look.map(() => Math.min(0.6, (H - 0.46) / look.length))], objectName: "Worth a look" });
    } else if (look.length) {
      const lw = 7.1, rw = WIDE - lw - 0.3, n = look.length, rh = Math.min(0.88, (H - 0.46) / n), why = rh >= 0.6;
      s7.addTable([[headCell("Worth a look", { colspan: 3, fontSize: 14 })], ...look.map((x) => [
        cell(x.status === "flag" ? "Flag" : "Watch", { bold: true, fontSize: 13, color: x.status === "flag" ? C.BAD : C.WARN }),
        cell(why ? [{ text: x.title, options: { bold: true, fontSize: 13.5, color: INK, breakLine: true } }, { text: short(x.why, 108), options: { fontSize: 11, color: GREY } }] : [{ text: x.title, options: { bold: true, fontSize: 12.5, color: INK } }]),
        cell(x.value, { align: "right", fontSize: why ? 13 : 12, margin: [0.03, 0.14, 0.03, 0.02] })])],
        { x: X0, y: TOP, w: lw, colW: [0.85, 4.05, 2.2], rowH: [0.46, ...look.map(() => rh)], objectName: "Worth a look" });
      if (okRows.length) listTable(s7, X0 + lw + 0.3, rw, "Passed", okRows, "Passed");
    } else {
      const cut = Math.ceil(okRows.length / 2), cw = (WIDE - 0.3) / 2;
      listTable(s7, X0, cw, "Passed", okRows.slice(0, cut), "Passed");
      if (okRows.length > cut) listTable(s7, X0 + cw + 0.3, cw, "Passed, continued", okRows.slice(cut), "Passed, continued");
    }

    if (vp) {
      const sc = vp.s.scen, keys = vp.keys, base = r.scen.base, mk = vp.mk, cc = r.cc, M0 = ER.RULES.MARKET;
      // ============================================================ 8. market
      const m = r.market;
      const s8 = slide("Valuation", r.price && m ? `At ${rs(r.price)}: ${xx(m.pe)} ${vp.f.year} earnings, ${xx(m.evEbitdaPost)} EBITDA` : `The discount rate: ${pc(cc.wacc, 2)}, built from the cost of equity and debt`,
        `Market inputs are reference values as of ${M0.as_of}; the share price is entered by the user. ${M0.why}${r.price ? "" : " No share price was entered: type one on the Market screen and this slide shows market value and multiples."}`);
      const srcNote = `Reference inputs from ${M0.as_of}: RBI/FBIL, Damodaran, CRISIL/ICRA. Beta is a neutral 1.00 unless changed.`;
      if (r.price && m) {
        const lw = 7.2, w3 = lw / 2, h3 = H / 3;
        [["Market cap", `₹${nCr.format(m.mcap)} cr`, `at ${rs(r.price)}${mk.price_date ? ` on ${mk.price_date}` : ""}`], [`P/E, ${vp.f.year}`, xx(m.pe), `${vp.f.epsFrom === "profit / shares" ? "profit per share" : "annual EPS"} ₹${vp.f.eps.toFixed(1)}`], ["EV / EBITDA", xx(m.evEbitdaPost), "Ind AS 116, EV includes leases"],
          ["EV / cash EBITDA", xx(m.evEbitdaPre), "after lease payments"], ["Price / book", xx(m.pb), "price over equity per share"], ["FCF yield", pc(m.fcfYield), `dividend yield ${pc(m.divYield)}`]]
          .forEach(([l, v, n], i) => stat(s8, X0 + (i % 2) * w3, TOP + Math.floor(i / 2) * h3, w3, h3, v, l, n, { on: i === 0, size: 34 }));
        sheet(s8, X0, TOP, lw, H, [X0 + w3], [TOP + h3, TOP + 2 * h3], "Multiples");
        const ex = X0 + lw + 0.3, ew = WIDE - lw - 0.3, two = (l, v, o = {}) => [cell(l, { ...o }), cell(v, { align: "right", bold: true, ...o })];
        s8.addTable([[headCell("Cost of capital", { colspan: 2, fontSize: 14 })],
          two("Risk-free rate (G-sec)", pc(mk.rf, 2)), two(`+ Beta ${mk.beta.toFixed(2)} × premium ${pc(mk.erp, 1)}`, pc(mk.beta * mk.erp, 2)), two("= Cost of equity", pc(cc.ke, 2), { bold: true, fill: { color: TINT } }),
          two("Cost of debt after tax", pc(cc.kdAT, 2)), two(`Debt weight (${cc.weights === "market" ? "market value" : "default"})`, pc(cc.wD, 1)),
          [headCell("WACC", { fontSize: 16 }), headCell(pc(cc.wacc, 2), { align: "right", fontFace: HEAD, fontSize: 26, bold: false })]],
          { x: ex, y: TOP, w: ew, colW: [ew * 0.68, ew * 0.32], rowH: [0.46, 0.53, 0.53, 0.53, 0.53, 0.53, 0.72], objectName: "Cost of capital" });
        tx(s8, srcNote, { x: ex, y: TOP + 3.98, w: ew, h: 0.5, fontSize: 11, color: GREY });
      } else {
        // no price yet: the discount rate worked out in two lines. The last part is the remainder, so each line adds up as printed.
        const P = (v) => `${v.toFixed(2)}%`, R2 = (v) => +(v * 100).toFixed(2), eqPart = R2((1 - cc.wD) * cc.ke), wacc = R2(cc.wacc), rf = R2(mk.rf), ke = R2(cc.ke);
        const lineEq = (y, title, sub, items) => {
          heading(s8, title, X0 + 0.3, y + 0.36, 3.0);
          tx(s8, sub, { x: X0 + 0.3, y: y + 0.76, w: 2.75, h: 0.95, fontSize: 12.5, color: GREY });
          const x0 = X0 + 3.35, w = (WIDE - 3.35) / 3;
          items.forEach(([op, v, l], i) => {
            const x = x0 + i * w, on = i === 2;
            if (on) box(s8, x, y, w, 1.92, i === 2 && y > TOP + 1 ? NAVY : TINT, `Cell ${l}`);
            const dark = on && y > TOP + 1;
            big(s8, op ? [{ text: `${op} `, options: { color: dark ? WHITE : ONRULE } }, { text: v, options: { color: dark ? WHITE : NAVY } }] : v, { x: x + 0.24, y: y + 0.42, w: w - 0.3, h: 0.72, fontSize: 38 });
            tx(s8, l, { x: x + 0.24, y: y + 1.18, w: w - 0.4, h: 0.5, fontSize: 13, color: dark ? WHITE : INK });
          });
        };
        lineEq(TOP, "Cost of equity", "What shareholders need to earn, from a safe rate plus a premium for risk.", [["", P(rf), "Risk-free rate, 10-year G-sec"], ["+", P(+(ke - rf).toFixed(2)), `Beta ${mk.beta.toFixed(2)} × premium ${pc(mk.erp, 1)}`], ["=", P(ke), "Cost of equity"]]);
        lineEq(TOP + 1.92, "Cost of capital", "Equity and debt, each counted by its share of the funding.", [["", P(eqPart), `${pc(1 - cc.wD, 0)} equity at ${pc(cc.ke, 2)}`], ["+", P(+(wacc - eqPart).toFixed(2)), `${pc(cc.wD, 0)} debt at ${pc(cc.kdAT, 2)} after tax`], ["=", P(wacc), "WACC, the discount rate"]]);
        const x0 = X0 + 3.35, w = (WIDE - 3.35) / 3;
        sheet(s8, X0, TOP, WIDE, 3.84, [x0, x0 + w, x0 + 2 * w], [TOP + 1.92], "Discount rate");
        tx(s8, srcNote, { x: X0, y: TOP + 3.98, w: WIDE, h: 0.5, fontSize: 12, color: GREY });
      }

      // ============================================================ 9. scenarios
      const s9 = slide("Valuation", weighted ? `DCF value ${rs(r.low)}–${rs(r.high)} a share; weighted ${rs(r.weighted)}` : "DCF valuation",
        "Ten-year free cash flow after lease payments. Each case sets its own growth, margin, reinvestment and discount rate; the weighted value uses the probabilities shown.");
      const nw = 3.7;
      box(s9, X0, TOP, nw, H, NAVY, "Weighted value");
      tx(s9, "Weighted value of one share", { x: X0 + 0.3, y: TOP + 0.3, w: nw - 0.4, h: 0.34, fontSize: 15, bold: true, color: WHITE, valign: "middle" });
      const wv = weighted ? rs(r.weighted) : "–";
      big(s9, wv, { x: X0 + 0.3, y: TOP + 0.72, w: nw - 0.35, h: 1.1, fontSize: fit(wv, nw - 0.6, 60, 24, 0.56), color: WHITE });
      if (r.price && weighted) tx(s9, `${signPct(r.weightedUpside, 0)} vs a ${rs(r.price)} share price`, { x: X0 + 0.3, y: TOP + 1.84, w: nw - 0.4, h: 0.32, fontSize: 13, bold: true, color: WHITE, valign: "middle" });
      keys.forEach((k, i) => {
        const yy = BOTTOM - 0.3 - (keys.length - i) * 0.5;
        rule(s9, X0 + 0.3, yy, nw - 0.6, 0, ONRULE);
        tx(s9, `${sc[k].label} case`, { x: X0 + 0.3, y: yy + 0.05, w: 2, h: 0.4, fontSize: 13, color: WHITE, valign: "middle" });
        tx(s9, `${pc(sc[k].prob, 0)} weight`, { x: X0 + nw - 1.7, y: yy + 0.05, w: 1.4, h: 0.4, fontSize: 13, color: WHITE, align: "right", valign: "middle" });
      });
      const tw = WIDE - nw, cw = (tw - 2.95) / keys.length, on = (k) => (k === "base" ? { fill: { color: TINT } } : {});
      const lines = [["Growth, years 1 to 5", (d, s) => pc(s.g1)], ["Cash EBITDA margin by year 5", (d, s) => pc(s.mT)], ["Terminal growth", (d, s) => pc(s.gT)], ["WACC", (d) => (d.ok ? pc(d.inputs.wacc) : "–")],
        ["Return on new capital", (d) => (d.ok ? pc(d.inputs.ronic) : "–")], ["Value from beyond year 10", (d) => (d.ok ? pc(d.tvShare, 0) : "–")]];
      const up = r.price ? [["Against the share price", (d) => (d.ok ? signPct(d.upside, 0) : "–"), (d) => (d.ok ? (d.upside >= 0 ? C.OK : C.BAD) : GREY)]] : [];
      const all9 = [...up, ...lines], vh = 0.95, hh = 0.46, rh9 = (H - vh - hh) / all9.length;
      s9.addTable([
        [cell("", { fill: { color: C.MID }, border: [none(), none(), none(), none()] }), ...keys.map((k) => (k === "base" ? headCell(sc[k].label, { align: "right", fontSize: 14 }) : cell(sc[k].label, { align: "right", bold: true, fontSize: 14, color: NAVY, fill: { color: C.MID }, border: [none(), none(), none(), none()] })))],
        [cell("One share", { bold: true, fontSize: 14 }), ...keys.map((k) => { const v = r.scen[k].ok ? rs(r.scen[k].perShare) : "–", fs = fit(v, cw - 0.32, 32, 14, 0.58); return cell(v, { align: "right", fontFace: HEAD, fontSize: fs, charSpacing: tight(fs), color: NAVY, ...on(k) }); })],
        ...all9.map(([l, f, col], i, a) => { const last = i === a.length - 1 ? { border: [none(), none(), none(), none()] } : {};
          return [cell(l, { ...last }), ...keys.map((k) => cell(f(r.scen[k], sc[k]), { align: "right", bold: k === "base" || !!col, color: col ? col(r.scen[k]) : INK, ...on(k), ...last }))]; }),
      ], { x: X0 + nw, y: TOP, w: tw, colW: [2.95, ...keys.map(() => cw)], rowH: [hh, vh, ...all9.map(() => rh9)], objectName: "Three cases" });
      sheet(s9, X0, TOP, WIDE, H);

      // ============================================================ 10. football field
      const ff = r.football || [];
      const where = r.price && isNum(r.low) ? (r.price > r.high ? `The ${rs(r.price)} price sits above even the best case` : r.price < r.low ? `The ${rs(r.price)} price sits below the worst case` : `The ${rs(r.price)} price sits inside the DCF range`) : "How the valuation methods compare";
      const s10 = slide("Valuation", where, "Bars show the range each method gives, in rupees per share. The dashed line is the share price when one is entered.");
      const vals = ff.flatMap((x) => [x.lo, x.hi, ...(x.marks || []).map((mm) => mm[1])]).concat(r.price ? [r.price] : []).filter(isNum);
      heading(s10, "Value of one share, ₹", X0 + 0.3, TOP + 0.2, 4);
      if (vals.length) {
        const lo0 = Math.max(0, Math.min(...vals) * 0.9), hi0 = Math.max(...vals) * 1.06;
        const mag = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, (hi0 - lo0) / 7)))), step = [1, 2, 2.5, 5, 10, 20].map((k) => k * mag).find((st) => st % 1 === 0 && (hi0 - lo0) / st <= 7) || 50 * mag;
        const lo = Math.floor(lo0 / step) * step, hi = Math.max(lo + step, Math.ceil(hi0 / step) * step);
        const px0 = X0 + 3.95, pw = WIDE - 4.75, sx = (v) => px0 + ((v - lo) / (hi - lo)) * pw;
        const y0 = TOP + 0.92, rowH = Math.min(1.15, 2.55 / Math.max(1, ff.length)), bh = Math.min(0.42, rowH * 0.62), yb = y0 + ff.length * rowH;
        for (let v = lo; v <= hi + 1e-9; v += step) {
          rule(s10, sx(v), y0, 0, yb - y0);
          tx(s10, rs(v), { x: sx(v) - 0.6, y: yb + 0.05, w: 1.2, h: 0.28, fontSize: 11, color: GREY, align: "center" });
        }
        const COL = { dcf: S1, sens: S2, pe: S3, ev: "97B7F0", "52w": RULE };
        const diamond = (x, y, k) => s10.addShape(pres.shapes.DIAMOND, { x: x - k, y: y - k, w: 2 * k, h: 2 * k, fill: { color: WHITE }, line: { color: NAVY, width: 1.75 }, objectName: "Weighted value" });
        const mid = (i) => y0 + i * rowH + rowH / 2;
        ff.forEach((x, i) => {
          const cy = mid(i), col = COL[x.key] || C.LIGHT;
          tx(s10, x.label, { x: X0 + 0.3, y: cy - 0.2, w: 3.1, h: 0.4, fontSize: 13, valign: "middle" });
          s10.addShape(pres.shapes.RECTANGLE, { x: sx(x.lo), y: cy - bh / 2, w: Math.max(0.03, sx(x.hi) - sx(x.lo)), h: bh, fill: { color: col }, line: { color: col, width: 0 }, objectName: x.label });
          (x.marks || []).forEach(([nm, v]) => {
            if (!isNum(v)) return;
            if (nm === "Weighted") diamond(sx(v), cy, 0.12);
            else s10.addShape(pres.shapes.LINE, { x: sx(v), y: cy - bh / 2, w: 0, h: bh, line: { color: WHITE, width: 2.5 }, objectName: nm });
          });
        });
        if (r.price) {
          s10.addShape(pres.shapes.LINE, { x: sx(r.price), y: y0 - 0.12, w: 0, h: yb - y0 + 0.12, line: { color: INK, width: 1.75, dashType: "dash" }, objectName: "Share price" });
          tx(s10, `Share price ${rs(r.price)}`, { x: Math.min(XR - 2.6, Math.max(px0 - 0.4, sx(r.price) - 1.2)), y: y0 - 0.44, w: 2.4, h: 0.3, fontSize: 13, bold: true, align: "center", valign: "middle" });
        }
        // the figures go on last, on white, so no line runs through them
        const tag = (v, x, y, right) => { const t = rs(v), w = t.length * 0.095 + 0.08; s10.addText(t, { x: right ? x - w - 0.05 : x + 0.05, y: y - 0.14, w, h: 0.28, margin: 0, isTextBox: true, fontSize: 12, bold: true, color: INK, align: right ? "right" : "left", valign: "middle", fill: { color: WHITE } }); };
        ff.forEach((x, i) => { tag(x.lo, sx(x.lo), mid(i), true); tag(x.hi, sx(x.hi), mid(i), false); });
        const ly = BOTTOM - 0.46;
        rule(s10, X0, ly - 0.14, WIDE, 0);
        const items = [["DCF, worst to best", S1, 1.95], ["Base DCF, WACC ±1 pp, growth ±0.5 pp", S2, 3.55]];
        if (ff.some((x) => x.key === "pe" || x.key === "ev")) items.push(["Peer multiples, quartiles", S3, 2.45]);
        let lx = X0 + 0.3;
        items.forEach(([l, col, w]) => { box(s10, lx, ly + 0.075, 0.17, 0.17, col, `Key ${l}`); tx(s10, l, { x: lx + 0.26, y: ly, w: w - 0.2, h: 0.32, fontSize: 12, color: GREY, valign: "middle" }); lx += w; });
        box(s10, lx, ly + 0.055, 0.34, 0.21, S1, "Key base"); s10.addShape(pres.shapes.LINE, { x: lx + 0.17, y: ly + 0.055, w: 0, h: 0.21, line: { color: WHITE, width: 2 } });
        tx(s10, "Base case", { x: lx + 0.44, y: ly, w: 1, h: 0.32, fontSize: 12, color: GREY, valign: "middle" }); lx += 1.5;
        diamond(lx + 0.1, ly + 0.16, 0.1); tx(s10, "Weighted", { x: lx + 0.3, y: ly, w: 1, h: 0.32, fontSize: 12, color: GREY, valign: "middle" });
      }
      sheet(s10, X0, TOP, WIDE, H);

      // ============================================================ 11. base case: ten years of cash, then the sum down to one share
      if (base && base.ok) {
        const s11 = slide("Valuation", base.sumPV < 0 ? `Base case ${rs(base.perShare)} a share, all from beyond year 10: years 1–10 use cash` : `Base case ${rs(base.perShare)} a share; ${pc(base.tvShare, 0)} from beyond year 10`,
          "Free cash flow to the firm after lease payments, discounted at the base WACC. The line below the chart shows how that cash becomes the value of one share.");
        const f = vp.f, by = base.rows.map((x) => x.year.replace("FY20", "FY")), ch = 2.72;
        heading(s11, "Cash each year, and what it is worth today, ₹ crore", X0 + 0.3, TOP + 0.14, 6.6);
        key(s11, X0 + 7.6, TOP + 0.15, [["Free cash flow", S2], ["Worth today", S1]]);
        bar(s11, [{ name: "Free cash flow", labels: by, values: base.rows.map((x) => x.fcff) }, { name: "Worth today", labels: by, values: base.rows.map((x) => x.pv * base.adj) }],
          { x: X0 + 0.1, y: TOP + 0.46, w: WIDE - 0.2, h: ch - 0.5, labels: true, dataLabelFontSize: 11, chartColors: [S2, S1], barGapWidthPct: 45, altText: "Base case free cash flow by year, and its value today" });
        sheet(s11, X0, TOP, WIDE, ch, [], [], "Cash each year");
        // parts are rounded so that the line adds up as printed
        const R = (v) => +(+v).toFixed(F.crDp()), eq = R(base.equityRaw), nc = R(f.netCash), mi = R(f.nci || 0), ten = R(base.sumPV * base.adj), late = R(eq - nc + mi - ten);
        const E = [["", F.num(ten), "Cash, years 1 to 10"], [late < 0 ? "−" : "+", F.num(Math.abs(late)), "Cash after year 10"], [nc < 0 ? "−" : "+", F.num(Math.abs(nc)), nc < 0 ? "Net debt" : "Net cash"],
          ...(mi ? [["−", F.num(mi), "Minority interest"]] : []), ["=", F.num(eq), "Equity, ₹ crore"], ["÷", f.shares >= 0.1 ? f.shares.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : Math.round(f.shares * 1e7).toLocaleString("en-IN"), f.shares >= 0.1 ? "Shares, crore" : "Shares"], ["=", rs(base.perShare), "One share"]];
        const ey = TOP + ch + 0.18, eh = 1.14, ew = WIDE / E.length, es = Math.min(...E.map(([o, v]) => fit(`${o} ${v}`, ew - 0.3, 30, 14, 0.56)));
        E.forEach(([o, v, l], i) => {
          const x = X0 + i * ew, on = i === E.length - 1;
          if (on) box(s11, x, ey, ew, eh, NAVY, "One share");
          big(s11, o ? [{ text: `${o} `, options: { color: on ? WHITE : ONRULE } }, { text: v, options: { color: on ? WHITE : NAVY } }] : v, { x: x + 0.18, y: ey + 0.14, w: ew - 0.2, h: 0.55, fontSize: es });
          tx(s11, l, { x: x + 0.18, y: ey + 0.69, w: ew - 0.2, h: 0.3, fontSize: 12, color: on ? WHITE : GREY, valign: "middle" });
        });
        sheet(s11, X0, ey, WIDE, eh, E.slice(1).map((_, i) => X0 + (i + 1) * ew), [], "From cash to one share");
        tx(s11, `Enterprise value ${F.rsCr(base.ev)}. The value at year 10 is ${xx(base.exitMultiple)} that year's cash EBITDA. WACC ${pc(base.inputs.wacc)}, terminal growth ${pc(base.inputs.gT)}, cash counted mid-year (× ${base.adj.toFixed(3)}).`,
          { x: X0, y: ey + eh + 0.1, w: WIDE, h: 0.3, fontSize: 12, color: GREY, valign: "middle" });
      }

      // ============================================================ 12. sensitivity
      if (r.sensWG && r.sensGM && base && base.ok) {
        const all = r.sensWG.grid.flat().filter(isNum);
        const s12 = slide("Valuation", `Base value ${rs(Math.min(...all))}–${rs(Math.max(...all))} as WACC and growth move`,
          "Left: discount rate and terminal growth. Right: near-term growth and the margin reached by year 5. A deeper blue is a higher value; the base case is in navy.");
        const mid = base.perShare, gw = (WIDE - 0.5) / 2, first = 1.33, cwd = (gw - first) / 5, grid = () => [hair(), hair(), hair(), hair()], off = () => [none(), none(), none(), none()];
        const longest = [...r.sensWG.grid.flat(), ...r.sensGM.grid.flat()].filter(isNum).map(rs).sort((a, b) => b.length - a.length)[0] || "", vs12 = fit(longest, cwd - 0.06, 14, 9, 0.6);
        const heat = (x, title, rowHead, colHead, sp) => {
          heading(s12, title, x, TOP - 0.02, gw);
          s12.addTable([
            [cell("", { border: off() }), cell(colHead, { colspan: 5, align: "center", fontSize: 12, color: GREY, border: off() })],
            [cell(rowHead, { fontSize: 12, color: GREY, border: off(), margin: [0, 0, 0, 0] }), ...sp.cols.map((v) => cell(pc(v), { bold: true, align: "center", border: off(), margin: 0 }))],
            ...sp.rows.map((rv0, i) => [cell(pc(rv0), { bold: true, border: off(), margin: [0, 0, 0, 0] }), ...sp.grid[i].map((v, j) => {
              const isBase = i === 2 && j === 2;
              return cell(isNum(v) ? rs(v) : "–", { align: "center", margin: 0, bold: isBase, fontSize: vs12, color: isBase ? WHITE : INK, fill: { color: isBase ? NAVY : isNum(v) ? ERX.shade(v, mid) : "F3F5F8" }, border: grid() });
            })]),
          ], { x, y: TOP + 0.36, w: gw, colW: [first, cwd, cwd, cwd, cwd, cwd], rowH: [0.34, 0.4, 0.55, 0.55, 0.55, 0.55, 0.55], objectName: title });
          sheet(s12, x + first, TOP + 0.36 + 0.74, cwd * 5, 2.75, [], [], `${title} frame`);
        };
        heat(X0, "Discount rate and terminal growth", "WACC", "Terminal growth", r.sensWG);
        heat(X0 + gw + 0.5, "Growth and margin", "Growth a year", "Cash EBITDA margin by year 5", r.sensGM);
        tx(s12, `A deeper blue is a higher value. The base case, ${rs(mid)}, is in navy.${r.price ? ` Share price: ${rs(r.price)}.` : ""} On the left, the ten years of cash stay fixed.`,
          { x: X0, y: BOTTOM - 0.42, w: WIDE, h: 0.42, fontSize: 12, color: GREY, valign: "middle" });
      }

      // ============================================================ 13. what the price implies / what to watch
      const W5 = r.sensWG, G5 = r.sensGM, B0 = base && base.ok ? base.perShare : NaN;
      // one step either side of the base case, read from the two value grids
      const pp = (a, i) => +(Math.abs(a[i + 1] - a[i]) * 100).toFixed(2), step = (n) => `±${n} point${n === 1 ? "" : "s"}`;
      const moves = W5 && G5 && isNum(B0) ? [["Discount rate", pp(W5.rows, 2), W5.grid[1][2], W5.grid[3][2]], ["Terminal growth", pp(W5.cols, 2), W5.grid[2][1], W5.grid[2][3]],
        ["Growth, years 1 to 5", pp(G5.rows, 2), G5.grid[1][2], G5.grid[3][2]], ["Cash margin by year 5", pp(G5.cols, 2), G5.grid[2][1], G5.grid[2][3]]]
        .filter((v) => isNum(v[2]) && isNum(v[3])).map(([l, st, a, b]) => ({ l, st, lo: Math.min(a, b), hi: Math.max(a, b) })).sort((a, b) => b.hi - b.lo - (a.hi - a.lo)) : [];
      if (moves.length && moves[0].hi - moves[0].lo < 0.5) moves.length = 0; // worth nothing either way: no bars to draw
      const top = moves[0];
      const s13 = slide("Valuation", r.price && isNum(r.impliedGrowth) ? `${rs(r.price)} needs ${pc(r.impliedGrowth)} revenue growth a year for five years` : r.price ? `${rs(r.price)} is beyond reach on growth alone`
        : top ? `${step(top.st)} on the ${top.l.charAt(0).toLowerCase() + top.l.slice(1)}: ${rs(top.lo)} to ${rs(top.hi)} a share` : "What moves the value",
        `${r.price ? "Reverse DCF: every base-case input is held except the one solved for. " : ""}Each bar moves one base-case input by the step shown and holds the rest.`);
      const lw = r.price ? 5.1 : 0, mx = X0 + lw, mw13 = WIDE - lw;
      if (r.price) {
        const hh2 = H / 2;
        [["Revenue growth needed, years 1 to 5", isNum(r.impliedGrowth) ? pc(r.impliedGrowth) : "> 60%", `Base case ${pc(sc.base.g1)}${sc.best ? `, best case ${pc(sc.best.g1)}` : ""}.`],
          ["Or cash EBITDA margin needed by year 5", isNum(r.impliedMargin) ? pc(r.impliedMargin) : "–", `Base case ${pc(sc.base.mT)}, five-year high ${pc(vp.f.mHigh)}.`]].forEach(([l, v, n], i) => {
          const yy = TOP + i * hh2, on = i === 0;
          if (on) box(s13, X0, yy, lw, hh2, NAVY, "Implied growth");
          tx(s13, l, { x: X0 + 0.3, y: yy + 0.24, w: lw - 0.4, h: 0.34, fontSize: 15, bold: true, color: on ? WHITE : INK, valign: "middle" });
          big(s13, v, { x: X0 + 0.3, y: yy + 0.6, w: lw - 0.4, h: 1.0, fontSize: 60, color: on ? WHITE : NAVY });
          tx(s13, n, { x: X0 + 0.3, y: yy + 1.66, w: lw - 0.4, h: 0.34, fontSize: 12.5, color: on ? WHITE : GREY, valign: "middle" });
        });
      }
      heading(s13, "What moves the base case, one input at a time", mx + 0.3, TOP + 0.2, mw13 - 0.5);
      if (moves.length) {
        const nameW = r.price ? 2.15 : 2.9, tagW = Math.max(0.86, Math.max(...moves.flatMap((v) => [rs(v.lo).length, rs(v.hi).length])) * 0.107 + 0.12), rangeW = r.price ? 0 : 2.0, x0 = mx + 0.3 + nameW + tagW, x1 = XR - rangeW - tagW - 0.2;
        // one scale for both sides, so the lengths compare
        const down = Math.max(...moves.map((v) => B0 - v.lo), 1e-9), upv = Math.max(...moves.map((v) => v.hi - B0), 1e-9), scale = (x1 - x0) / (down + upv), px = x0 + down * scale;
        const y0 = TOP + 0.82, rh = (H - 0.98) / moves.length, bh = Math.min(0.46, rh * 0.55);
        moves.forEach((v, i) => {
          const yy = y0 + i * rh, cy = yy + rh / 2, l = (B0 - v.lo) * scale, u = (v.hi - B0) * scale;
          rule(s13, mx + 0.3, yy, mw13 - 0.6, 0);
          tx(s13, [{ text: v.l, options: { fontSize: 14, bold: true, color: INK, breakLine: true } }, { text: step(v.st), options: { fontSize: 12, color: GREY } }], { x: mx + 0.3, y: cy - 0.28, w: nameW, h: 0.56, valign: "middle" });
          if (l > 0.005) box(s13, px - l, cy - bh / 2, l, bh, S2, `${v.l}, lower`);
          if (u > 0.005) box(s13, px, cy - bh / 2, u, bh, S1, `${v.l}, higher`);
          tx(s13, rs(v.lo), { x: px - l - tagW, y: cy - 0.15, w: tagW - 0.07, h: 0.3, fontSize: 13, bold: true, align: "right", valign: "middle" });
          tx(s13, rs(v.hi), { x: px + u + 0.07, y: cy - 0.15, w: tagW - 0.07, h: 0.3, fontSize: 13, bold: true, valign: "middle" });
          if (rangeW) {
            big(s13, rs(v.hi - v.lo), { x: XR - rangeW - 0.05, y: cy - 0.34, w: rangeW - 0.25, h: 0.4, fontSize: 24, align: "right" });
            tx(s13, "top to bottom", { x: XR - rangeW - 0.05, y: cy + 0.07, w: rangeW - 0.25, h: 0.24, fontSize: 11, color: GREY, align: "right" });
          }
        });
        s13.addShape(pres.shapes.LINE, { x: px, y: y0, w: 0, h: moves.length * rh, line: { color: INK, width: 1.25 }, objectName: "Base case" });
        tx(s13, `Base ${rs(B0)}`, { x: px - 1, y: y0 - 0.3, w: 2, h: 0.28, fontSize: 12, bold: true, align: "center", valign: "middle" });
      } else tx(s13, isNum(B0) ? `The base case is worth ${rs(B0)} a share on these inputs, and one step on any input does not change that.` : "The base case cannot run on these inputs, so there is nothing to test.", { x: mx + 0.3, y: TOP + 0.8, w: mw13 - 0.6, h: 0.6, fontSize: 14, color: GREY });
      sheet(s13, X0, TOP, WIDE, H, r.price ? [mx] : [], r.price ? [[X0, TOP + H / 2, lw]] : [], "What moves the value");

      // ============================================================ 14. method and sources
      const s14 = slide("Appendix", "Method and sources", "How the numbers were produced and where each input came from.");
      const mw = 5.95, ix = X0 + mw + 0.35, iw = WIDE - mw - 0.35;
      const how = [["Data", `Read from ${files.length ? short(files.join(", "), 90) : "the uploaded reports"}: ${nIN0.format(q.values)} values, each linked to its page.`],
        ["Checks", `${q.checks} on balance sheet, cash flow, profit and file against file; ${q.errors} failed${q.warnings ? `, ${q.warnings} flagged` : ""}. Rules ${result.policy.version}.`],
        ["DCF", "Ten years of free cash flow after lease payments; years 6–10 fade to terminal growth. Terminal value = NOPAT × (1 − g / return on new capital) / (WACC − g)."],
        ["Tests", "Three cases with probabilities; sensitivity on WACC, growth and margin; reverse DCF at the share price."],
        ["Limits", "Not suited to banks, insurers or holding companies without changing method."]];
      s14.addTable([[headCell("How it was made", { colspan: 2, fontSize: 14 })], ...how.map(([a, b]) => [cell(a, { bold: true, valign: "top", margin: [0.1, 0.1, 0.08, 0.14] }), cell(b, { fontSize: 12.5, valign: "top", margin: [0.1, 0.1, 0.08, 0.1] })])],
        { x: X0, y: TOP, w: mw, colW: [1.0, mw - 1.0], rowH: [0.46, 0.7, 0.7, 0.92, 0.7, 0.5], objectName: "How it was made" });
      const st = (k) => (mk[k] === M0[k].value ? M0[k].status : "Your input");
      const hdr = (t, o) => headCell(t, { fontSize: 12, ...o }), cl = (t, o = {}) => cell(t, { fontSize: 11, margin: [0.02, 0.06, 0.02, 0.1], ...o });
      const inputs = [[r.price ? rs(r.price) : "–", "Share price", r.price ? "Your input" : "Missing", r.price ? (mk.price_date || "Entered by user") : "Not entered"],
        ...["rf", "erp", "beta", "credit_spread", "tax", "nominal_gdp"].map((k) => [k === "beta" ? mk.beta.toFixed(2) : pc(mk[k], 2), M0[k].label.replace(" (ceiling for terminal growth)", ""), st(k), M0[k].source])];
      s14.addTable([[hdr("Input"), hdr("Value", { align: "right" }), hdr("Status"), hdr("Source")], ...inputs.map(([v, l, s, src]) => [cl(l, { bold: true }), cl(v, { align: "right" }), cl(s), cl(src, { color: GREY })])],
        { x: ix, y: TOP, w: iw, colW: [1.75, 0.95, 0.95, iw - 3.65], rowH: [0.46, ...inputs.map(() => 0.46)], objectName: "Inputs" });
      tx(s14, "Produced automatically from published statements and the assumptions shown. A model, not investment advice or a recommendation to buy or sell.", { x: X0, y: BOTTOM - 0.12, w: WIDE, h: 0.3, fontSize: 11, color: GREY, valign: "middle" });
    }

    const raw = await pres.write({ outputType: outputType === "nodebuffer" ? "nodebuffer" : "arraybuffer" });
    const Z = JSZip || root.JSZip;
    return Z ? ERX.repackZip(raw, Z, undefined, THEME) : raw;
  }

  ERX.buildPptx = buildPptx;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildPptx };
})(typeof window !== "undefined" ? window : globalThis);
