/* Equity Research Desk: PowerPoint deck (PptxGenJS 3.12). Needs engine.js and exports.js.
 * buildPptx(result, {PptxGenJS, JSZip, company, files, valuation, outputType}) -> ArrayBuffer (or Buffer in Node)
 * 16:9, fourteen slides, native charts and tables so everything stays editable.
 * The look is the website's: a blue opening, then white slides with a large plain headline, soft rounded panels, and yellow for the one thing to look at.
 * There is one slide layout per section, so a slide added in PowerPoint marks the right section by itself.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const ERX = root.ERX || (typeof require !== "undefined" ? require("./exports.js") : null);
  const isNum = ER.isNum, { C, F } = ERX;
  const { pc, rs, xx, signPct, cap1, nIN0, nCr, today } = F;

  // Arial ships with Office on Windows and Mac; set bold and tight it sits close to the website's typeface
  const THEME = { name: "Equity Research Desk", font: "Arial", head: "Arial",
    colors: { dk1: C.INK, lt1: "FFFFFF", dk2: C.GREY, lt2: C.MIST, accent1: C.S1, accent2: C.S2, accent3: C.SUN, accent4: C.CORAL, accent5: C.SKY, accent6: C.LINE2, hlink: C.S1, folHlink: C.GREY } };
  // theme colours, so a change of theme in PowerPoint recolours the whole deck
  const INK = "tx1", WHITE = "bg1", GREY = "tx2", MIST = "bg2", BLUE = "accent1", LIGHT = "accent2", SUN = "accent3", SKY = "accent5", MID = "accent6";
  const RULE = C.RULE, BODY = "+mn-lt", ONSUN = "CFAE55"; // the hairline used on yellow

  const X0 = 0.6, WIDE = 12.133, XR = X0 + WIDE, TOP = 2.02, H = 4.78, BOTTOM = TOP + H, GAP = 0.2, RAD = 0.24;
  // Arial's letter widths, in thousandths of the type size: enough to see where a line of text will break
  const AW = {};
  for (const [w, chars] of [[222, "ijl'|"], [278, " !,./:;ftI[]"], [333, "-()r"], [500, "cksvxyzJ"], [584, "+−=<>~×"], [611, "FTZ"], [667, "ABEKPSVXY&"], [722, "CDHNRUw"], [778, "GOQ"], [833, "mM"], [889, "%"], [944, "W"]]) for (const ch of chars) AW[ch] = w;
  const inches = (t, size) => Array.from(String(t)).reduce((a, ch) => a + (AW[ch] || 556), 0) * size / 72000;
  const tight = (size) => -Math.round(size * (size > 26 ? 0.36 : 0.18)) / 10; // points between letters
  const boldW = (t, size) => inches(t, size) * 1.07 + (tight(size) / 72) * String(t).length;
  /** The largest bold size, in points, at which a text stays on one line of w inches. */
  const fit = (t, w, max, min = 12) => { let s = max; while (s > min && boldW(t, s) > w) s -= 1; return s; };
  /** How full the last line is when a text wraps at this width: 1 for one line, less for a stray word. */
  const lastLine = (t, size, w) => {
    let line = "", n = 1;
    for (const word of t.split(/(?<=[ -])/)) { if (line && inches((line + word).trimEnd(), size) > w) { n++; line = word; } else line += word; }
    return n === 1 ? 1 : inches(line, size) / w / (n > 2 ? 2 : 1);
  };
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
      title: "Title", background: { color: BLUE },
      objects: [
        { text: { text: "Equity Research Desk", options: { ...plain, x: X0, y: 0.46, w: 6, h: 0.35, fontSize: 14, bold: true, color: WHITE, valign: "middle" } } },
        { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.98, w: WIDE, h: 1.16, fontSize: 66, bold: true, charSpacing: tight(66), color: WHITE, valign: "middle", align: "left", margin: 0 }, text: "" } },
      ],
    });
    const pillW = 1.24, pillsW = pillW * SECTIONS.length + 0.1;
    for (const active of SECTIONS) {
      const pills = SECTIONS.map((name, i) => {
        const on = name === active;
        return { text: { text: name, options: { shape: "roundRect", rectRadius: 0.18, x: XR - pillsW + 0.05 + i * pillW, y: 0.41, w: pillW, h: 0.36, fill: { color: on ? INK : MIST }, line: { color: on ? INK : MIST, width: 0 },
          fontSize: 12, bold: on, color: on ? WHITE : INK, align: "center", valign: "middle", margin: 0, objectName: `Section ${name}` } } };
      });
      pres.defineSlideMaster({
        title: active, background: { color: WHITE },
        objects: [
          { text: { text: short(company, 56), options: { ...plain, x: X0, y: 0.36, w: XR - pillsW - X0 - 0.2, h: 0.46, fontSize: 14, bold: true, color: INK, valign: "middle" } } },
          { text: { text: "", options: { shape: "roundRect", rectRadius: 0.23, x: XR - pillsW, y: 0.36, w: pillsW, h: 0.46, fill: { color: MIST }, line: { color: MIST, width: 0 }, objectName: "Sections" } } },
          ...pills,
          { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.98, w: WIDE, h: 0.86, fontSize: 32, bold: true, charSpacing: tight(32), color: INK, valign: "middle", align: "left", margin: 0 }, text: "" } },
          { text: { text: "₹ crore unless stated. Model output on stated assumptions, not investment advice.", options: { ...plain, x: X0, y: 7.02, w: 9, h: 0.26, fontSize: 10, color: GREY, valign: "middle" } } },
        ],
        slideNumber: { x: XR - 0.6, y: 7.02, w: 0.6, h: 0.26, margin: 0, valign: "middle", fontSize: 10, color: GREY, align: "right" },
      });
    }
    let sectionNow = "";
    const slide = (section, title, notes) => {
      if (section !== sectionNow) { pres.addSection({ title: section }); sectionNow = section; }
      const s = pres.addSlide({ masterName: section, sectionTitle: section }), size = fit(title, WIDE - 0.1, 32, 20);
      s.addText(size === 32 ? title : [{ text: title, options: { fontSize: size, charSpacing: tight(size) } }], { placeholder: "title" });
      if (notes) s.addNotes(notes);
      return s;
    };

    // ---------------- parts
    const tx = (s, text, o) => s.addText(text, { margin: 0, isTextBox: true, color: INK, fontSize: 14, valign: "top", ...o });
    const big = (s, text, o) => tx(s, text, { bold: true, valign: "middle", charSpacing: tight(o.fontSize || 14), ...o });
    const panel = (s, x, y, w, h, color = MIST, name = "Panel", rad = RAD) => s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: Math.min(rad, w / 2, h / 2), fill: { color }, line: { color, width: 0 }, objectName: name });
    const rule = (s, x, y, w, h, color = RULE, width = 0.75) => s.addShape(pres.shapes.LINE, { x, y, w, h, line: { color, width }, objectName: "Rule" });
    const dot = (s, x, y, k, name = "Weighted value") => s.addShape(pres.shapes.OVAL, { x: x - k, y: y - k, w: 2 * k, h: 2 * k, fill: { color: SUN }, line: { color: INK, width: 2 }, objectName: name });
    const heading = (s, text, x, y, w, o = {}) => tx(s, text, { x, y, w, h: 0.34, fontSize: 16, bold: true, valign: "middle", ...o });
    /** Series key: a small rounded square, the name, the latest figure. */
    const key = (s, x, y, items) => items.forEach(([name, color, value]) => {
      panel(s, x, y + 0.07, 0.16, 0.16, color, `Key ${name}`, 0.045);
      const w = inches(name, 12) + (value ? inches(` ${value}`, 12) * 1.08 : 0) + 0.12;
      tx(s, value ? [{ text: `${name} `, options: { color: GREY } }, { text: value, options: { bold: true, color: INK } }] : name, { x: x + 0.24, y, w, h: 0.3, fontSize: 12, color: GREY, valign: "middle" });
      x += w + 0.46;
    });
    /** One figure in its own panel. */
    const stat = (s, x, y, w, h, value, label, note, { color = MIST, tone, size = 40 } = {}) => {
      panel(s, x, y, w, h, color, `Panel ${label}`);
      const dark = color === BLUE, pad = 0.26, sz = fit(value, w - 2 * pad, size, 16), vh = (sz * 1.22) / 72, lh = 0.3, nh = note ? 0.28 : 0, y0 = y + Math.max(0.1, (h - vh - lh - nh) / 2);
      tx(s, label, { x: x + pad, y: y0, w: w - pad - 0.1, h: lh, fontSize: 13, color: dark ? WHITE : INK, valign: "middle" });
      big(s, value, { x: x + pad, y: y0 + lh, w: w - pad - 0.05, h: vh, fontSize: sz, color: dark ? WHITE : INK });
      if (note) tx(s, note, { x: x + pad, y: y0 + lh + vh, w: w - pad - 0.1, h: nh, fontSize: 12, bold: !!tone, color: dark ? WHITE : tone === "good" ? C.OK : tone === "bad" ? C.BAD : color === MIST ? GREY : INK, valign: "middle" });
    };
    const none = () => ({ type: "none" }), hair = (color = RULE, pt = 0.75) => ({ type: "solid", pt, color });
    /** Table cell with a hairline below; fresh options each time because PptxGenJS changes them. */
    const cell = (text, o = {}) => ({ text, options: { fontSize: 13, color: INK, valign: "middle", margin: [0.03, 0.1, 0.03, 0.1], border: [none(), none(), hair(), none()], ...o } });
    const last = (rows) => { rows[rows.length - 1].forEach((x) => { x.options.border = [none(), none(), none(), none()]; }); return rows; };

    // ---------------- charts
    const inner = []; // how the front bar of each chart carries its figure, in the order the charts are added
    const add = (s, type, series, o, how = "out") => { inner.push(how); s.addChart(type, series, o); };
    const AX = () => ({ catAxisLabelColor: GREY, valAxisLabelColor: GREY, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, catAxisLabelFontFace: BODY, valAxisLabelFontFace: BODY, catAxisLabelPos: "low",
      valGridLine: { color: RULE, size: 0.75 }, catGridLine: { style: "none" }, catAxisLineShow: false, valAxisLineShow: false, showLegend: false, showTitle: false,
      dataLabelFontFace: BODY, dataLabelFontSize: 12, dataLabelFontBold: true, dataLabelColor: INK });
    const NUMF = ["#,##0", "#,##0.0", "#,##0.00"][F.crDp()] || "#,##0";
    const flat = (series) => series.flatMap((x) => x.values).filter(isNum);
    // a percent axis needs decimals when the values span only a few points
    const pctFmt = (series) => { const v = flat(series), span = v.length ? Math.max(...v, 0) - Math.min(...v, 0) : 1; return span < 0.04 ? "0.0%" : "0%"; };
    const unit = (series) => {
      const v = flat(series), span = v.length ? Math.max(...v, 0) - Math.min(...v, 0) : 0;
      if (!(span > 0)) return {};
      const raw = span / 4, mag = 10 ** Math.floor(Math.log10(raw));
      return { valAxisMajorUnit: +([1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)).toPrecision(6) };
    };
    const floor0 = (series) => (flat(series).every((v) => v >= 0) ? { valAxisMinVal: 0 } : {});
    const head = (series) => { const v = flat(series); return v.length && v.every((x) => x >= 0) && Math.max(...v) > 0 ? { valAxisMaxVal: +(Math.max(...v) * 1.12).toPrecision(4) } : {}; };
    // bars carry their own figures, so they need no scale beside them
    const bar = (s, series, { how, ...o }) => add(s, pres.charts.BAR, series, { barDir: "col", ...AX(), barGapWidthPct: 32, barOverlapPct: 0, showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: NUMF,
      ...floor0(series), valAxisHidden: true, valGridLine: { style: "none" }, ...head(series), chartColors: [LIGHT], ...o }, how);
    /** The light bar is the whole; the blue bar in front is the part of it that is left. */
    const overlay = (s, whole, part, o) => {
      const pairs = whole.values.map((v, i) => [v, part.values[i]]).filter(([a, b]) => isNum(a) && isNum(b)), all = flat([whole, part]), span = Math.max(...all, 0) - Math.min(...all, 0) || 1;
      const full = Math.max(0, ...pairs.map(([a, b]) => (a * b > 0 ? b / a : 0))), thin = Math.min(1, ...pairs.map(([, b]) => Math.abs(b) / span));
      bar(s, [whole, part], { barOverlapPct: 100, chartColors: [LIGHT, BLUE], how: full < 0.78 ? "out" : thin > 0.13 ? "in" : "none", ...o });
    };
    const LINES = (n) => ({ 1: [BLUE], 2: [BLUE, INK] })[n] || [BLUE, MID, INK];
    const line = (s, series, o) => add(s, pres.charts.LINE, series, { ...AX(), lineSize: 3, lineDataSymbol: "circle", lineDataSymbolSize: 9, valAxisLabelFormatCode: pctFmt(series), ...unit(series), ...floor0(series), chartColors: LINES(series.length), ...o });
    const ser = (name, f) => ({ name, labels: cats, values: Y.map((y) => { const v = f(y); return isNum(v) ? v : null; }) });
    const crNow = (k) => { const v = gv(k, y1); return isNum(v) ? F.num(v) : "–"; };

    // ================================================================ 1. title
    pres.addSection({ title: "Summary" }); sectionNow = "Summary";
    const s1 = pres.addSlide({ masterName: "Title", sectionTitle: "Summary" });
    const one = fit(company, WIDE - 0.1, 66, 20), nameSize = one >= 38 ? one : company.length <= 90 ? 34 : 26; // long names run to two lines
    s1.addText(nameSize === 66 ? company : [{ text: company, options: { fontSize: nameSize, charSpacing: tight(nameSize) } }], { placeholder: "title" });
    tx(s1, `Prepared ${today()}`, { x: XR - 4, y: 0.46, w: 4, h: 0.35, fontSize: 12, color: SKY, align: "right", valign: "middle" });
    const m1 = rv("EBITDA margin", y1), pkm = obs.peak;
    tx(s1, `${ERX.growthPhrase(c)}.${isNum(m1) ? ` EBITDA margin ${pc(m1)}${pkm && pkm[0] !== y1 ? ` vs a ${pc(pkm[1])} peak` : ""}.` : ""}`, { x: X0, y: 2.2, w: WIDE, h: 0.45, fontSize: 21, color: WHITE, valign: "middle" });
    tx(s1, `${cap1(c.basis)} statements, ${c.y0} to ${y1}, in ₹ crore.`, { x: X0, y: 2.7, w: WIDE, h: 0.32, fontSize: 13, color: SKY, valign: "middle" });
    const sy = 3.48, sh = 3.1;
    if (weighted) {
      const lw = 4.6, keys = vp.keys, kw = (WIDE - lw - GAP * keys.length) / keys.length;
      panel(s1, X0, sy, lw, sh, SUN, "Weighted value", 0.3);
      tx(s1, "Weighted value of one share", { x: X0 + 0.34, y: sy + 0.3, w: lw - 0.5, h: 0.32, fontSize: 15, valign: "middle" });
      big(s1, rs(r.weighted), { x: X0 + 0.34, y: sy + 0.72, w: lw - 0.44, h: 1.3, fontSize: fit(rs(r.weighted), lw - 0.7, 80, 28) });
      tx(s1, r.price ? `${signPct(r.weightedUpside, 0)} vs a ${rs(r.price)} share price` : "Ten-year DCF, three cases", { x: X0 + 0.34, y: sy + sh - 0.68, w: lw - 0.5, h: 0.34, fontSize: 15, bold: true, valign: "middle" });
      keys.forEach((k, i) => {
        const x = X0 + lw + GAP + i * (kw + GAP), d = r.scen[k], sc = vp.s.scen[k], pad = 0.26, v = d.ok ? rs(d.perShare) : "–";
        panel(s1, x, sy, kw, sh, WHITE, sc.label, 0.3);
        tx(s1, sc.label, { x: x + pad, y: sy + 0.3, w: 1.2, h: 0.32, fontSize: 15, bold: true, valign: "middle" });
        tx(s1, pc(sc.prob, 0), { x: x + kw - 1 - pad, y: sy + 0.3, w: 1, h: 0.32, fontSize: 13, color: GREY, align: "right", valign: "middle" });
        big(s1, v, { x: x + pad, y: sy + 0.76, w: kw - pad - 0.05, h: 0.75, fontSize: fit(v, kw - 2 * pad, 36, 16) });
        [["Growth", pc(sc.g1)], ["Margin", pc(sc.mT)], ["WACC", d.ok ? pc(d.inputs.wacc) : "–"]].forEach(([l, val], j) => {
          const yy = sy + 1.7 + j * 0.38;
          rule(s1, x + pad, yy, kw - 2 * pad, 0);
          tx(s1, l, { x: x + pad, y: yy + 0.03, w: 1.1, h: 0.34, fontSize: 12, color: GREY, valign: "middle" });
          tx(s1, val, { x: x + kw - pad - 1.1, y: yy + 0.03, w: 1.1, h: 0.34, fontSize: 12, bold: true, align: "right", valign: "middle" });
        });
      });
    } else ERX.kpis(c).forEach(([l, v, n], i, a) => { const w = (WIDE - GAP * (a.length - 1)) / a.length; stat(s1, X0 + i * (w + GAP), sy, w, 1.9, v, l, n, { color: i ? WHITE : SUN }); });
    if (files.length) tx(s1, short(`Read from ${files.join(", ")}`, 150), { x: X0, y: 6.84, w: WIDE, h: 0.3, fontSize: 11, color: SKY, valign: "middle" });
    s1.addNotes(`Summary of ${company} from its published statements. Valuation is a range of three DCF cases with stated assumptions, not a recommendation.`);

    // ================================================================ 2. the short version: the figure first, then what it says; the value is marked in yellow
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
    const figs = tk.map(figure), rowT = H / Math.max(tk.length, 4), figSize = Math.min(rowT > 0.75 ? 32 : 26, ...figs.map((v) => fit(v, 2.4, 32, 16)));
    // the width at which no sentence leaves a stray word on its last line
    const ts = tk.length > 6 ? 15 : 17, room = WIDE - 3.1 - 0.3, widths = Array.from({ length: 24 }, (_, i) => room - 0.3 - i * 0.1);
    const best = widths.map((w) => [w, Math.min(...tk.map((t) => lastLine(t, ts, w)))]).reduce((a, b) => (b[1] > a[1] + 0.02 ? b : a))[0];
    s2.addTable(last(tk.map((t, i) => {
      const mark = /^DCF value/.test(t) ? { fill: { color: SUN }, border: [none(), none(), none(), none()] } : /^DCF value/.test(tk[i + 1] || "") ? { border: [none(), none(), none(), none()] } : {};
      return [cell(figs[i], { bold: true, fontSize: figSize, charSpacing: tight(figSize), margin: [0, 0.1, 0, 0.2], ...mark }), cell(t, { fontSize: ts, margin: [0, +(room - best).toFixed(2), 0, 0.1], ...mark })];
    })), { x: X0, y: TOP, w: WIDE, colW: [3.1, WIDE - 3.1], rowH: rowT, objectName: "Findings" });

    // ================================================================ 3. growth: the latest year is the yellow bar, and the yellow figure
    const gNow = rv("Revenue growth", y1), sideW = 3.5, sideX = XR - sideW, third = (H - 2 * GAP) / 3, mainW = WIDE - sideW - GAP;
    const s3 = slide("Financials", ERX.growthPhrase(c), obs.growth.join(" "));
    const twoYears = !(obs.gmax && obs.gmin && obs.gmax[0] !== obs.gmin[0]);
    const g3 = [[signPct(gNow), `Growth in ${y1}`], ...(twoYears ? [[`₹${nCr.format(gv("revenue_from_operations", y1))} cr`, `Revenue, ${y1}`], [`₹${nCr.format(gv("revenue_from_operations", c.y0))} cr`, `Revenue, ${c.y0}`]]
      : [[pc(obs.gmax[1]), `Fastest year, ${obs.gmax[0]}`], [pc(obs.gmin[1]), `Slowest year, ${obs.gmin[0]}`]])];
    g3.forEach(([v, l], i) => stat(s3, sideX, TOP + i * (third + GAP), sideW, third, v, l, "", { color: i ? MIST : SUN }));
    panel(s3, X0, TOP, mainW, H);
    heading(s3, "Revenue, ₹ crore", X0 + 0.32, TOP + 0.24, 6);
    bar(s3, [ser("Revenue, ₹ crore", (y) => gv("revenue_from_operations", y))], { x: X0 + 0.15, y: TOP + 0.62, w: mainW - 0.3, h: H - 0.76, dataLabelFontSize: 15, catAxisLabelFontSize: 13, altText: `Revenue by year, ${c.y0} to ${y1}`,
      chartColors: Y.map((_, i) => (i === Y.length - 1 ? C.SUN : C.S2)) });

    // ================================================================ 4. profitability
    const mh = vp ? vp.f.marginHist.filter(([, m]) => isNum(m)) : [], pk = mh.length ? mh.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
    const s4 = slide("Financials", vp && pk && pk[0] !== y1 ? `Cash EBITDA margin ${pc(vp.f.m0)} in ${y1}, from ${pc(pk[1])} in ${pk[0]}` : `EBITDA margin ${pc(rv("EBITDA margin", y1))} in ${y1}`, obs.margins.join(" "));
    const w4 = 4.35, x4 = XR - w4, m4 = WIDE - w4 - GAP;
    panel(s4, X0, TOP, m4, H);
    heading(s4, "Margins, % of revenue", X0 + 0.32, TOP + 0.24, 6);
    line(s4, [ser("EBITDA (Ind AS 116)", (y) => rv("EBITDA margin", y)), ser("Cash EBITDA after lease payments", cashMargin), ser("Profit", (y) => rv("PAT margin", y))],
      { x: X0 + 0.15, y: TOP + 0.62, w: m4 - 0.35, h: H - 0.76, altText: `EBITDA, cash EBITDA and profit margins, ${c.y0} to ${y1}` });
    [["EBITDA", BLUE, rv("EBITDA margin", y1), "As the accounts report it (Ind AS 116), before rent on leased property and equipment."],
      ["Cash EBITDA", MID, cashMargin(y1), "After those lease payments are taken off. The valuation uses this margin."],
      ["Profit", INK, rv("PAT margin", y1), "What is left for shareholders after every cost, interest and tax."]].forEach(([l, col, v, d], i) => {
      const yy = TOP + i * (third + GAP);
      panel(s4, x4, yy, w4, third, MIST, `Panel ${l}`);
      panel(s4, x4 + 0.28, yy + 0.33, 0.18, 0.18, col, `Key ${l}`, 0.05);
      tx(s4, l, { x: x4 + 0.58, y: yy + 0.25, w: 2, h: 0.34, fontSize: 16, bold: true, valign: "middle" });
      big(s4, pc(v), { x: XR - 1.95, y: yy + 0.15, w: 1.7, h: 0.54, fontSize: 30, align: "right" });
      tx(s4, d, { x: x4 + 0.28, y: yy + 0.78, w: w4 - 0.56, h: 0.6, fontSize: 12.5, color: GREY });
    });

    // ================================================================ 5. returns and cash
    const pb = (result.quality || []).find((x) => x.id === "profit_backed"), half = (WIDE - GAP) / 2, xm = X0 + half + GAP;
    const s5 = slide("Financials", `ROE ${pc(rv("ROE", y1))} in ${y1}${pb && pb.value !== "–" ? `; cash after leases ${pb.value} profit` : ""}`, [...obs.returns, ...obs.cash].join(" "));
    panel(s5, X0, TOP, half, H); panel(s5, xm, TOP, half, H);
    heading(s5, "Returns", X0 + 0.32, TOP + 0.24, 5);
    key(s5, X0 + 0.32, TOP + 0.64, [["ROE", BLUE, pc(rv("ROE", y1))], ["ROCE, pre-tax", INK, pc(rv("ROCE (pre-tax)", y1))]]);
    line(s5, [ser("ROE", (y) => rv("ROE", y)), ser("ROCE (pre-tax)", (y) => rv("ROCE (pre-tax)", y))], { x: X0 + 0.15, y: TOP + 1.02, w: half - 0.35, h: H - 1.16, altText: `Return on equity and on capital, ${c.y0} to ${y1}` });
    heading(s5, "Cash flow, ₹ crore", xm + 0.32, TOP + 0.24, 5);
    key(s5, xm + 0.32, TOP + 0.64, [["From operations", LIGHT, crNow("cash_from_operations")], ["Free, after leases", BLUE, isNum(rv("FCF after leases", y1)) ? F.num(rv("FCF after leases", y1)) : "–"]]);
    overlay(s5, ser("From operations", (y) => gv("cash_from_operations", y)), ser("Free, after leases", (y) => rv("FCF after leases", y)), { x: xm + 0.15, y: TOP + 1.02, w: half - 0.3, h: H - 1.16, altText: `Operating and free cash flow, ${c.y0} to ${y1}` });

    // ================================================================ 6. balance sheet
    const nd = rv("Net debt excl. leases", y1), leases = gv("d_lease_liabilities", y1);
    const s6 = slide("Financials", isNum(nd) && nd < 0 ? (leases > 0 ? `Net cash ₹${nCr.format(-nd)} cr, beside ₹${nCr.format(leases)} cr of lease liabilities` : `Net cash ₹${nCr.format(-nd)} cr and no lease liabilities`) : leases > 0 ? `Net debt ₹${nCr.format(nd)} cr plus ₹${nCr.format(leases)} cr of leases` : `Net debt ₹${nCr.format(nd)} cr, no lease liabilities`,
      obs.balance.join(" "));
    const rd1 = rv("Receivable days", y1), rd0 = rv("Receivable days", c.y0), q4 = (WIDE - 3 * GAP) / 4, h6 = 1.4;
    [[isNum(nd) ? `₹${nCr.format(Math.abs(nd))} cr` : "–", nd < 0 ? "Net cash" : "Net debt", "before leases"],
      [xx(rv("Net debt incl. leases / EBITDA", y1), 2), "Net debt / EBITDA", "leases included"],
      [xx(rv("Interest cover", y1)), "Interest cover", "EBIT / finance costs"],
      [isNum(rd1) ? `${rd1.toFixed(0)} days` : "–", "Receivable days", isNum(rd0) ? `${rd0.toFixed(0)} in ${c.y0}` : "", isNum(rd1) && isNum(rd0) ? (rd1 <= rd0 ? "good" : "bad") : undefined]]
      .forEach(([v, l, n, tone], i) => stat(s6, X0 + i * (q4 + GAP), TOP, q4, h6, v, l, n, { color: i ? MIST : SUN, tone, size: 28 }));
    const y6 = TOP + h6 + GAP;
    panel(s6, X0, y6, WIDE, BOTTOM - y6);
    heading(s6, "Cash and what is owed, ₹ crore", X0 + 0.32, y6 + 0.16, 4.2);
    key(s6, X0 + 4.9, y6 + 0.18, [["Cash and liquid investments", BLUE], ["Borrowings", LIGHT], ["Leases", INK]]);
    bar(s6, [ser("Cash and liquid investments", (y) => gv("d_cash_and_liquid_investments", y)), ser("Borrowings", (y) => gv("d_borrowings", y)), ser("Lease liabilities", (y) => gv("d_lease_liabilities", y))],
      { x: X0 + 0.15, y: y6 + 0.52, w: WIDE - 0.3, h: BOTTOM - y6 - 0.6, chartColors: [BLUE, LIGHT, INK], barGapWidthPct: 42, dataLabelFontSize: 11, altText: `Cash, borrowings and lease liabilities, ${c.y0} to ${y1}` });

    // ================================================================ 7. quality: what needs a look is on yellow, what passed is listed beside it
    const s7 = slide("Financials", `${q.pass} of ${q.total} checks pass${q.flag ? `, ${q.flag} flagged` : ""}${q.watch ? `, ${q.watch} to watch` : ""}`,
      "Each check compares the reported numbers with a threshold from the decision rules. Watch and flag are prompts to read the notes, not verdicts.");
    const QS = result.quality || [], look = [...QS.filter((x) => x.status === "flag"), ...QS.filter((x) => x.status === "watch")], fine = QS.filter((x) => x.status === "pass"), na = QS.filter((x) => x.status === "na");
    const okRows = [...fine.map((x) => [x.title, x.value]), ...na.map((x) => [x.title, "n/a"])], word = (x) => (x.status === "flag" ? "Flag" : "Watch");
    const HT = 0.78; // room for the panel's title
    const top7 = (x, w, color, title, n, name) => { panel(s7, x, TOP, w, H, color, name); heading(s7, title, x + 0.3, TOP + 0.24, w - 1.2, { fontSize: 20 }); if (n) tx(s7, String(n), { x: x + w - 1.1, y: TOP + 0.24, w: 0.8, h: 0.34, fontSize: 20, bold: true, align: "right", valign: "middle" }); };
    const listTable = (x, w, title, rows) => {
      top7(x, w, MIST, title, title === "Passed" ? fine.length : 0, title);
      const rh = Math.min(0.6, (H - HT - 0.14) / Math.max(rows.length, 1)), fs = rh < 0.36 ? 11 : 13;
      s7.addTable(last(rows.map(([a, b]) => [cell(a, { fontSize: fs }), cell(b, { fontSize: fs, bold: true, align: "right" })])), { x: x + 0.2, y: TOP + HT, w: w - 0.4, colW: [(w - 0.4) * 0.6, (w - 0.4) * 0.4], rowH: rows.map(() => rh), objectName: title });
    };
    if (look.length) {
      const lw = okRows.length ? 7.1 : WIDE, n = look.length, rh = Math.min(0.86, (H - HT - 0.14) / n), why = rh >= 0.56, iw = lw - 0.4, onSun = () => [none(), none(), hair(ONSUN), none()];
      top7(X0, lw, SUN, "Worth a look", n, "Worth a look");
      s7.addTable(last(look.map((x) => [
        ...(q.flag ? [cell(word(x), { bold: true, fontSize: 13, border: onSun() })] : []),
        cell(why ? [{ text: x.title, options: { bold: true, fontSize: 14, color: INK, breakLine: true } }, { text: short(x.why, okRows.length ? 104 : 150), options: { fontSize: 11, color: INK } }] : [{ text: x.title, options: { bold: true, fontSize: 12.5, color: INK } }], { border: onSun() }),
        cell(x.value, { align: "right", bold: true, fontSize: why ? 13 : 12, border: onSun() })])),
        { x: X0 + 0.2, y: TOP + HT, w: iw, colW: q.flag ? [0.85, iw - 0.85 - (okRows.length ? 2.1 : 2.9), okRows.length ? 2.1 : 2.9] : [iw - 2.1, 2.1], rowH: look.map(() => rh), objectName: "Checks to look at" });
      if (okRows.length) listTable(X0 + lw + GAP, WIDE - lw - GAP, fine.length ? "Passed" : "No data", okRows);
    } else {
      const cut = Math.ceil(okRows.length / 2);
      listTable(X0, half, "Passed", okRows.slice(0, cut));
      if (okRows.length > cut) listTable(xm, half, "Passed, continued", okRows.slice(cut));
    }

    if (vp) {
      const sc = vp.s.scen, keys = vp.keys, base = r.scen.base, mk = vp.mk, cc = r.cc, M0 = ER.RULES.MARKET;
      // ============================================================ 8. market
      const m = r.market;
      const s8 = slide("Valuation", r.price && m ? `At ${rs(r.price)}: ${xx(m.pe)} ${vp.f.year} earnings, ${xx(m.evEbitdaPost)} EBITDA` : `The discount rate: ${pc(cc.wacc, 2)}, built from equity and debt`,
        `Market inputs are reference values as of ${M0.as_of}; the share price is entered by the user. ${M0.why}${r.price ? "" : " No share price was entered: type one on the Market screen and this slide shows market value and multiples."}`);
      const srcNote = `Reference inputs from ${M0.as_of}: RBI/FBIL, Damodaran, CRISIL/ICRA. Beta is a neutral 1.00 unless changed.`;
      if (r.price && m) {
        const lw = 7.7, w3 = (lw - 2 * GAP) / 3, h3 = (H - GAP) / 2;
        [["Market cap", `₹${nCr.format(m.mcap)} cr`, `at ${rs(r.price)}`], [`P/E, ${vp.f.year}`, xx(m.pe), `${vp.f.epsFrom === "profit / shares" ? "profit a share" : "annual EPS"} ${vp.f.eps < 0 ? "−" : ""}₹${Math.abs(vp.f.eps).toFixed(1)}`], ["EV / EBITDA", xx(m.evEbitdaPost), "Ind AS 116, with leases"],
          ["EV / cash EBITDA", xx(m.evEbitdaPre), "after lease payments"], ["Price / book", xx(m.pb), "price over equity"], ["FCF yield", pc(m.fcfYield), `dividend yield ${pc(m.divYield)}`]]
          .forEach(([l, v, n], i) => stat(s8, X0 + (i % 3) * (w3 + GAP), TOP + Math.floor(i / 3) * (h3 + GAP), w3, h3, v, l, n, { color: i ? MIST : SUN, size: 36 }));
        const ex = X0 + lw + GAP, ew = WIDE - lw - GAP, two = (l, v, o = {}) => [cell(l, { ...o }), cell(v, { align: "right", bold: true, ...o })];
        panel(s8, ex, TOP, ew, H, MIST, "Cost of capital");
        heading(s8, "Cost of capital", ex + 0.3, TOP + 0.24, ew - 0.6);
        s8.addTable(last([two("Risk-free rate (G-sec)", pc(mk.rf, 2)), two(`+ Beta ${mk.beta.toFixed(2)} × premium ${pc(mk.erp, 1)}`, pc(mk.beta * mk.erp, 2)), two("= Cost of equity", pc(cc.ke, 2), { bold: true }),
          two("Cost of debt after tax", pc(cc.kdAT, 2)), two(`Debt weight (${cc.weights === "market" ? "market value" : "default"})`, pc(cc.wD, 1))]),
          { x: ex + 0.2, y: TOP + 0.72, w: ew - 0.4, colW: [(ew - 0.4) * 0.68, (ew - 0.4) * 0.32], rowH: [0.47, 0.47, 0.47, 0.47, 0.47], objectName: "Cost of capital" });
        panel(s8, ex + 0.2, TOP + 3.2, ew - 0.4, 0.8, BLUE, "WACC", 0.18);
        tx(s8, "WACC", { x: ex + 0.42, y: TOP + 3.2, w: 1.5, h: 0.8, fontSize: 16, bold: true, color: WHITE, valign: "middle" });
        big(s8, pc(cc.wacc, 2), { x: ex + ew - 2.4, y: TOP + 3.2, w: 1.98, h: 0.8, fontSize: 28, color: WHITE, align: "right" });
        tx(s8, srcNote, { x: ex + 0.3, y: TOP + 4.12, w: ew - 0.6, h: 0.5, fontSize: 11, color: GREY });
      } else {
        // no price yet: the discount rate worked out in two lines. The last part is the remainder, so each line adds up as printed.
        const P = (v) => `${v.toFixed(2)}%`, R2 = (v) => +(v * 100).toFixed(2), eqPart = R2((1 - cc.wD) * cc.ke), wacc = R2(cc.wacc), rf = R2(mk.rf), ke = R2(cc.ke), rowH = 2.0;
        const lineEq = (y, title, sub, items, endColor) => {
          panel(s8, X0, y, WIDE, rowH, MIST, title);
          heading(s8, title, X0 + 0.32, y + 0.36, 3.0);
          tx(s8, sub, { x: X0 + 0.32, y: y + 0.78, w: 2.75, h: 0.95, fontSize: 12.5, color: GREY });
          const x0 = X0 + 3.45, w = (WIDE - 3.45) / 3;
          items.forEach(([op, v, l], i) => {
            const x = x0 + i * w, on = i === 2, dark = on && endColor === BLUE;
            if (on) panel(s8, x, y, w, rowH, endColor, `Panel ${l}`);
            big(s8, op ? [{ text: `${op} `, options: { color: dark ? WHITE : GREY } }, { text: v, options: { color: dark ? WHITE : INK } }] : v, { x: x + 0.26, y: y + 0.44, w: w - 0.3, h: 0.72, fontSize: 36 });
            tx(s8, l, { x: x + 0.26, y: y + 1.2, w: w - 0.4, h: 0.5, fontSize: 13, color: dark ? WHITE : INK });
          });
        };
        lineEq(TOP, "Cost of equity", "What shareholders need to earn, from a safe rate plus a premium for risk.", [["", P(rf), "Risk-free rate, 10-year G-sec"], ["+", P(+(ke - rf).toFixed(2)), `Beta ${mk.beta.toFixed(2)} × premium ${pc(mk.erp, 1)}`], ["=", P(ke), "Cost of equity"]], SKY);
        lineEq(TOP + rowH + GAP, "Cost of capital", "Equity and debt, each counted by its share of the funding.", [["", P(eqPart), `${pc(1 - cc.wD, 0)} equity at ${pc(cc.ke, 2)}`], ["+", P(+(wacc - eqPart).toFixed(2)), `${pc(cc.wD, 0)} debt at ${pc(cc.kdAT, 2)} after tax`], ["=", P(wacc), "WACC, the discount rate"]], BLUE);
        tx(s8, srcNote, { x: X0, y: TOP + 2 * rowH + GAP + 0.14, w: WIDE, h: 0.4, fontSize: 12, color: GREY });
      }

      // ============================================================ 9. scenarios
      const s9 = slide("Valuation", weighted ? `${rs(r.low)} to ${rs(r.high)} a share; weighted ${rs(r.weighted)}` : "DCF valuation",
        "Ten-year free cash flow after lease payments. Each case sets its own growth, margin, reinvestment and discount rate; the weighted value uses the probabilities shown.");
      const nw = 3.8, wv = weighted ? rs(r.weighted) : "–";
      panel(s9, X0, TOP, nw, H, BLUE, "Weighted value", 0.3);
      tx(s9, "Weighted value of one share", { x: X0 + 0.32, y: TOP + 0.32, w: nw - 0.4, h: 0.34, fontSize: 15, color: WHITE, valign: "middle" });
      big(s9, wv, { x: X0 + 0.32, y: TOP + 0.74, w: nw - 0.36, h: 1.1, fontSize: fit(wv, nw - 0.64, 64, 24), color: WHITE });
      if (r.price && weighted) tx(s9, `${signPct(r.weightedUpside, 0)} vs a ${rs(r.price)} share price`, { x: X0 + 0.32, y: TOP + 1.9, w: nw - 0.4, h: 0.32, fontSize: 13, bold: true, color: WHITE, valign: "middle" });
      keys.forEach((k, i) => {
        const yy = BOTTOM - 0.28 - (keys.length - i) * 0.5;
        rule(s9, X0 + 0.32, yy, nw - 0.64, 0, "6F8FB8");
        tx(s9, `${sc[k].label} case`, { x: X0 + 0.32, y: yy + 0.05, w: 2, h: 0.4, fontSize: 13, color: WHITE, valign: "middle" });
        tx(s9, `${pc(sc[k].prob, 0)} weight`, { x: X0 + nw - 1.72, y: yy + 0.05, w: 1.4, h: 0.4, fontSize: 13, color: WHITE, align: "right", valign: "middle" });
      });
      const t9 = X0 + nw + GAP, tw = WIDE - nw - GAP, cw = (tw - 2.95) / keys.length, on = (k) => (k === "base" ? { fill: { color: MIST } } : {});
      const lines = [["Growth, years 1 to 5", (d, s) => pc(s.g1)], ["Cash EBITDA margin by year 5", (d, s) => pc(s.mT)], ["Terminal growth", (d, s) => pc(s.gT)], ["WACC", (d) => (d.ok ? pc(d.inputs.wacc) : "–")],
        ["Return on new capital", (d) => (d.ok ? pc(d.inputs.ronic) : "–")], ["Value from beyond year 10", (d) => (d.ok ? pc(d.tvShare, 0) : "–")]];
      const up = r.price ? [["Against the share price", (d) => (d.ok ? signPct(d.upside, 0) : "–"), (d) => (d.ok ? (d.upside >= 0 ? C.OK : C.BAD) : GREY)]] : [];
      const all9 = [...up, ...lines], vh = 0.95, hh = 0.5, rh9 = (H - vh - hh) / all9.length, bi = keys.indexOf("base");
      if (bi >= 0) panel(s9, t9 + 2.95 + bi * cw, TOP, cw, H, MIST, "Base case");
      s9.addTable(last([
        [cell(""), ...keys.map((k) => cell(sc[k].label, { align: "right", bold: true, fontSize: 15 }))],
        [cell("One share", { bold: true, fontSize: 14 }), ...keys.map((k) => { const v = r.scen[k].ok ? rs(r.scen[k].perShare) : "–", fs = fit(v, cw - 0.24, 32, 14); return cell(v, { align: "right", bold: true, fontSize: fs, charSpacing: tight(fs) }); })],
        ...all9.map(([l, f, col]) => [cell(l), ...keys.map((k) => cell(f(r.scen[k], sc[k]), { align: "right", bold: k === "base" || !!col, color: col ? col(r.scen[k]) : INK }))]),
      ]), { x: t9, y: TOP, w: tw, colW: [2.95, ...keys.map(() => cw)], rowH: [hh, vh, ...all9.map(() => rh9)], objectName: "Three cases" });

      // ============================================================ 10. football field
      const ff = r.football || [];
      const where = r.price && isNum(r.low) ? (r.price > r.high ? `The ${rs(r.price)} price sits above even the best case` : r.price < r.low ? `The ${rs(r.price)} price sits below the worst case` : `The ${rs(r.price)} price sits inside the DCF range`) : "How the valuation methods compare";
      const s10 = slide("Valuation", where, "Bars show the range each method gives, in rupees per share. The dashed line is the share price when one is entered.");
      const vals = ff.flatMap((x) => [x.lo, x.hi, ...(x.marks || []).map((mm) => mm[1])]).concat(r.price ? [r.price] : []).filter(isNum);
      panel(s10, X0, TOP, WIDE, H);
      heading(s10, "Value of one share, ₹", X0 + 0.32, TOP + 0.24, 4);
      if (vals.length) {
        const lo0 = Math.max(0, Math.min(...vals) * 0.9), hi0 = Math.max(...vals) * 1.06;
        const mag = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, (hi0 - lo0) / 7)))), step = [1, 2, 2.5, 5, 10, 20].map((k) => k * mag).find((st) => st % 1 === 0 && (hi0 - lo0) / st <= 7) || 50 * mag;
        const lo = Math.floor(lo0 / step) * step, hi = Math.max(lo + step, Math.ceil(hi0 / step) * step);
        const px0 = X0 + 4.25, pw = WIDE - 5.15, sx = (v) => px0 + ((v - lo) / (hi - lo)) * pw;
        const y0 = TOP + 1.12, rowH = Math.min(1.15, 2.6 / Math.max(1, ff.length)), bh = Math.min(0.46, rowH * 0.62), yb = y0 + ff.length * rowH;
        for (let v = lo; v <= hi + 1e-9; v += step) {
          rule(s10, sx(v), y0, 0, yb - y0);
          tx(s10, rs(v), { x: sx(v) - 0.6, y: yb + 0.06, w: 1.2, h: 0.28, fontSize: 11, color: GREY, align: "center" });
        }
        const COL = { dcf: BLUE, sens: LIGHT, pe: INK, ev: MID, "52w": C.LIGHT }, mid = (i) => y0 + i * rowH + rowH / 2;
        if (r.price) {
          s10.addShape(pres.shapes.LINE, { x: sx(r.price), y: y0 - 0.12, w: 0, h: yb - y0 + 0.12, line: { color: INK, width: 2, dashType: "dash" }, objectName: "Share price" });
          tx(s10, `Share price ${rs(r.price)}`, { x: Math.min(XR - 2.7, Math.max(px0 - 0.4, sx(r.price) - 1.2)), y: y0 - 0.46, w: 2.4, h: 0.3, fontSize: 14, bold: true, align: "center", valign: "middle" });
        }
        // the figures sit on the panel's own colour, so no line runs through them
        const tag = (v, x, y, right) => { const t = rs(v), w = inches(t, 13) * 1.07 + 0.08; s10.addText(t, { x: right ? x - w - 0.06 : x + 0.06, y: y - 0.15, w, h: 0.3, margin: 0, isTextBox: true, fontSize: 13, bold: true, color: INK, align: right ? "right" : "left", valign: "middle", fill: { color: MIST } }); };
        ff.forEach((x, i) => { const gap = sx(x.hi) - sx(x.lo) < 0.34 ? 0.1 : 0; tag(x.lo, sx(x.lo) - gap, mid(i), true); tag(x.hi, sx(x.hi) + gap, mid(i), false); }); // a very short bar leaves room for its dot
        ff.forEach((x, i) => {
          const cy = mid(i), col = COL[x.key] || C.LIGHT;
          tx(s10, x.label, { x: X0 + 0.32, y: cy - 0.2, w: 3.1, h: 0.4, fontSize: 14, valign: "middle" });
          panel(s10, sx(x.lo), cy - bh / 2, Math.max(0.06, sx(x.hi) - sx(x.lo)), bh, col, x.label, 0.12);
          (x.marks || []).forEach(([nm, v]) => {
            if (!isNum(v)) return;
            if (nm === "Weighted") dot(s10, sx(v), cy, 0.14);
            else s10.addShape(pres.shapes.LINE, { x: sx(v), y: cy - bh / 2, w: 0, h: bh, line: { color: WHITE, width: 3 }, objectName: nm });
          });
        });
        const ly = BOTTOM - 0.52, items = [["DCF, worst to best", BLUE], ["Base DCF, WACC ±1 pp, growth ±0.5 pp", LIGHT], ...(ff.some((x) => x.key === "pe" || x.key === "ev") ? [["Peer multiples, quartiles", INK]] : [])];
        key(s10, X0 + 0.32, ly, items);
        let lx = X0 + 0.32 + items.reduce((a, [t]) => a + inches(t, 12) + 0.58, 0);
        panel(s10, lx, ly + 0.05, 0.36, 0.2, BLUE, "Key base", 0.06); s10.addShape(pres.shapes.LINE, { x: lx + 0.18, y: ly + 0.05, w: 0, h: 0.2, line: { color: WHITE, width: 2.5 } });
        tx(s10, "Base case", { x: lx + 0.45, y: ly, w: 1, h: 0.3, fontSize: 12, color: GREY, valign: "middle" }); lx += 1.52;
        dot(s10, lx + 0.1, ly + 0.15, 0.1, "Key weighted"); tx(s10, "Weighted", { x: lx + 0.3, y: ly, w: 1, h: 0.3, fontSize: 12, color: GREY, valign: "middle" });
      }

      // ============================================================ 11. base case: ten years of cash, then the sum down to one share
      if (base && base.ok) {
        const s11 = slide("Valuation", !(base.ev > 0) ? `Base case ${rs(base.perShare)} a share: it uses more cash than it makes` : base.sumPV < 0 ? `Base case ${rs(base.perShare)} a share, all from beyond year 10: years 1–10 use cash` : `Base case ${rs(base.perShare)} a share; ${pc(base.tvShare, 0)} from beyond year 10`,
          "Free cash flow to the firm after lease payments, discounted at the base WACC. The line below the chart shows how that cash becomes the value of one share.");
        const f = vp.f, by = base.rows.map((x) => x.year.replace("FY20", "FY")), ch = 3.0;
        panel(s11, X0, TOP, WIDE, ch, MIST, "Cash each year");
        heading(s11, "Cash each year, and its present value, ₹ crore", X0 + 0.32, TOP + 0.2, 6.6);
        key(s11, X0 + 8.6, TOP + 0.22, [["Free cash flow", LIGHT], ["Present value", BLUE]]);
        overlay(s11, { name: "Free cash flow", labels: by, values: base.rows.map((x) => x.fcff) }, { name: "Present value", labels: by, values: base.rows.map((x) => x.pv * base.adj) },
          { x: X0 + 0.1, y: TOP + 0.54, w: WIDE - 0.2, h: ch - 0.62, altText: "Base case free cash flow by year, and its present value" });
        // parts are rounded so that the line adds up as printed
        const R = (v) => +(+v).toFixed(F.crDp()), eq = R(base.equityRaw), nc = R(f.netCash), mi = R(f.nci || 0), ten = R(base.sumPV * base.adj), late = R(eq - nc + mi - ten);
        const E = [["", F.num(ten), "Cash, years 1 to 10"], [late < 0 ? "−" : "+", F.num(Math.abs(late)), "Cash after year 10"], [nc < 0 ? "−" : "+", F.num(Math.abs(nc)), nc < 0 ? "Net debt" : "Net cash"],
          ...(mi ? [["−", F.num(mi), "Minority interest"]] : []), ["=", F.num(eq), "Equity, ₹ crore"], ["÷", f.shares >= 0.1 ? f.shares.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : Math.round(f.shares * 1e7).toLocaleString("en-IN"), f.shares >= 0.1 ? "Shares, crore" : "Shares"], ...(r.carry.days ? [["×", r.carry.factor.toFixed(3), `To ${r.carry.to}`]] : []), ["=", rs(base.perShare), "One share"]];
        const ey = TOP + ch + GAP, eh = 1.14, ew = WIDE / E.length, es = Math.min(...E.map(([o, v]) => fit(`${o} ${v}`, ew - 0.36, 28, 14)));
        panel(s11, X0, ey, WIDE, eh, MIST, "From cash to one share");
        E.forEach(([o, v, l], i) => {
          const x = X0 + i * ew, dark = i === E.length - 1;
          if (dark) panel(s11, x, ey, ew, eh, BLUE, "One share");
          big(s11, o ? [{ text: `${o} `, options: { color: dark ? WHITE : GREY } }, { text: v, options: { color: dark ? WHITE : INK } }] : v, { x: x + 0.24, y: ey + 0.16, w: ew - 0.26, h: 0.52, fontSize: es });
          tx(s11, l, { x: x + 0.24, y: ey + 0.68, w: ew - 0.26, h: 0.3, fontSize: 12, color: dark ? WHITE : GREY, valign: "middle" });
        });
        tx(s11, `Enterprise value ${F.rsCr(base.ev)}.${isNum(base.exitMultiple) ? ` The value at year 10 is ${xx(base.exitMultiple)} that year's cash EBITDA.` : ""} WACC ${pc(base.inputs.wacc)}, terminal growth ${pc(base.inputs.gT)}, cash counted mid-year.${r.carry.days ? ` Carried ${r.carry.days} days from the year end at the ${pc(r.cc.ke)} cost of equity.` : ""}`,
          { x: X0, y: ey + eh + 0.1, w: WIDE, h: 0.3, fontSize: 12, color: GREY, valign: "middle" });
      }

      // ============================================================ 12. sensitivity
      if (r.sensWG && r.sensGM && base && base.ok) {
        const all = r.sensWG.grid.flat().filter(isNum);
        const s12 = slide("Valuation", `${rs(Math.min(...all))} to ${rs(Math.max(...all))} as the rates move`,
          "Left: discount rate and terminal growth. Right: near-term growth and the margin reached by year 5. A deeper blue is a higher value; the blue cell is the base case.");
        const mid = base.perShare, tg = half - 0.5, first = 1.16, cwd = (tg - first) / 5, off = () => [none(), none(), none(), none()], th = 4.02;
        const longest = [...r.sensWG.grid.flat(), ...r.sensGM.grid.flat()].filter(isNum).map(rs).sort((a, b) => b.length - a.length)[0] || "", vs12 = fit(longest, cwd - 0.08, 14, 9);
        const heat = (x, title, rowHead, colHead, sp) => {
          panel(s12, x, TOP, half, H - 0.42, MIST, title);
          heading(s12, title, x + 0.3, TOP + 0.2, half - 0.6);
          s12.addTable([
            [cell("", { border: off() }), cell(colHead, { colspan: 5, align: "center", fontSize: 12, color: GREY, border: off() })],
            [cell(rowHead, { fontSize: 12, color: GREY }), ...sp.cols.map((v) => cell(pc(v), { bold: true, align: "center", margin: 0 }))],
            ...sp.rows.map((rv0, i) => [cell(pc(rv0), { bold: true, fill: { color: WHITE } }), ...sp.grid[i].map((v, j) => {
              const isBase = i === 2 && j === 2;
              return cell(isNum(v) ? rs(v) : "–", { align: "center", margin: 0, bold: true, fontSize: vs12, color: isBase ? WHITE : INK, fill: { color: isBase ? BLUE : isNum(v) ? ERX.shade(v, mid) : "FFFFFF" }, border: [none(), none(), hair("E9EEF6"), none()] });
            })]),
          ], { x: x + 0.25, y: TOP + 0.62, w: tg, colW: [first, cwd, cwd, cwd, cwd, cwd], rowH: [0.38, 0.42, 0.53, 0.53, 0.53, 0.53, 0.53], objectName: title });
        };
        heat(X0, "What if the rates are wrong?", "WACC", "Terminal growth", r.sensWG);
        heat(xm, "What if growth or margin is?", "Growth", "Cash EBITDA margin by year 5", r.sensGM);
        tx(s12, `Base case, ₹ a share. A deeper blue is a higher value; the blue cell is the base case, ${rs(mid)}.${r.price ? ` Share price: ${rs(r.price)}.` : ""}`,
          { x: X0, y: BOTTOM - 0.3, w: WIDE, h: 0.32, fontSize: 12, color: GREY, valign: "middle" });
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
      const s13 = slide("Valuation", r.price ? ERX.implied(r).head
        : top ? `${step(top.st)} on the ${top.l.charAt(0).toLowerCase() + top.l.slice(1)}: ${rs(top.lo)} to ${rs(top.hi)} a share` : "What moves the value",
        `${r.price ? "Reverse DCF: every base-case input is held except the one solved for. " : ""}Each bar moves one base-case input by the step shown and holds the rest.`);
      const lw = r.price ? 4.9 : 0, mx = X0 + lw + (lw ? GAP : 0), mw13 = XR - mx;
      if (r.price) {
        const hh2 = (H - GAP) / 2;
        [["Revenue growth needed, years 1 to 5", ERX.implied(r).growth, `Base case ${pc(sc.base.g1)}${sc.best ? `, best case ${pc(sc.best.g1)}` : ""}.`],
          ["Or cash EBITDA margin needed by year 5", ERX.implied(r).margin, `Base case ${pc(sc.base.mT)}, five-year high ${pc(vp.f.mPeak)}.`]].forEach(([l, v, n], i) => {
          const yy = TOP + i * (hh2 + GAP);
          panel(s13, X0, yy, lw, hh2, i ? SKY : SUN, `Panel ${l}`);
          tx(s13, l, { x: X0 + 0.32, y: yy + 0.26, w: lw - 0.4, h: 0.34, fontSize: 15, valign: "middle" });
          big(s13, v, { x: X0 + 0.32, y: yy + 0.6, w: lw - 0.4, h: 1.0, fontSize: v.length > 6 ? 46 : 62 });
          tx(s13, n, { x: X0 + 0.32, y: yy + 1.64, w: lw - 0.4, h: 0.34, fontSize: 13, valign: "middle" });
        });
      }
      panel(s13, mx, TOP, mw13, H, MIST, "What moves the value");
      heading(s13, "What moves the base case, one input at a time", mx + 0.32, TOP + 0.24, mw13 - 0.5);
      if (moves.length) {
        const nameW = r.price ? 2.15 : 2.9, tagW = Math.max(0.86, Math.max(...moves.flatMap((v) => [rs(v.lo).length, rs(v.hi).length])) * 0.107 + 0.12), rangeW = r.price ? 0 : 2.0, x0 = mx + 0.32 + nameW + tagW, x1 = XR - rangeW - tagW - 0.24;
        // one scale for both sides, so the lengths compare
        const down = Math.max(...moves.map((v) => B0 - v.lo), 1e-9), upv = Math.max(...moves.map((v) => v.hi - B0), 1e-9), scale = (x1 - x0) / (down + upv), px = x0 + down * scale;
        const y0 = TOP + 1.0, rh = (H - 1.16) / moves.length, bh = Math.min(0.5, rh * 0.58);
        tx(s13, `Base ${rs(B0)}`, { x: px - 1, y: y0 - 0.32, w: 2, h: 0.28, fontSize: 13, bold: true, align: "center", valign: "middle" });
        moves.forEach((v, i) => {
          const yy = y0 + i * rh, cy = yy + rh / 2, l = (B0 - v.lo) * scale, u = (v.hi - B0) * scale;
          if (i) rule(s13, mx + 0.32, yy, mw13 - 0.64, 0);
          tx(s13, [{ text: v.l, options: { fontSize: 14, bold: true, color: INK, breakLine: true } }, { text: step(v.st), options: { fontSize: 12, color: GREY } }], { x: mx + 0.32, y: cy - 0.28, w: nameW, h: 0.56, valign: "middle" });
          if (l > 0.005) panel(s13, px - l, cy - bh / 2, l, bh, LIGHT, `${v.l}, lower`, 0.08);
          if (u > 0.005) panel(s13, px, cy - bh / 2, u, bh, BLUE, `${v.l}, higher`, 0.08);
          tx(s13, rs(v.lo), { x: px - l - tagW, y: cy - 0.15, w: tagW - 0.08, h: 0.3, fontSize: 13, bold: true, align: "right", valign: "middle" });
          tx(s13, rs(v.hi), { x: px + u + 0.08, y: cy - 0.15, w: tagW - 0.07, h: 0.3, fontSize: 13, bold: true, valign: "middle" });
          if (rangeW) {
            big(s13, rs(v.hi - v.lo), { x: XR - rangeW - 0.1, y: cy - 0.34, w: rangeW - 0.25, h: 0.4, fontSize: 24, align: "right" });
            tx(s13, "top to bottom", { x: XR - rangeW - 0.1, y: cy + 0.07, w: rangeW - 0.25, h: 0.24, fontSize: 11, color: GREY, align: "right" });
          }
        });
        s13.addShape(pres.shapes.LINE, { x: px, y: y0, w: 0, h: moves.length * rh, line: { color: INK, width: 1.5 }, objectName: "Base case" });
      } else tx(s13, isNum(B0) ? `The base case is worth ${rs(B0)} a share on these inputs, and one step on any input does not change that.` : "The base case cannot run on these inputs, so there is nothing to test.", { x: mx + 0.32, y: TOP + 0.8, w: mw13 - 0.64, h: 0.6, fontSize: 14, color: GREY });

      // ============================================================ 14. method and sources
      const s14 = slide("Appendix", "Method and sources", "How the numbers were produced and where each input came from.");
      const mw = 5.8, ix = X0 + mw + 0.3, iw = WIDE - mw - 0.3, h14 = H - 0.4;
      const how = [["Data", `Read from ${files.length ? short(files.join(", "), 90) : "the uploaded reports"}: ${nIN0.format(q.values)} values, each linked to its page.`],
        ["Checks", `${q.checks} on balance sheet, cash flow, profit and file against file; ${q.errors} failed${q.warnings ? `, ${q.warnings} flagged` : ""}. Rules ${result.policy.version}.`],
        ["DCF", "Ten years of free cash flow after lease payments; years 6–10 fade to terminal growth. Terminal value = NOPAT × (1 − g / return on new capital) / (WACC − g)."],
        ["Tests", "Three cases with probabilities; sensitivity on WACC, growth and margin; reverse DCF at the share price."],
        ["Limits", "Not used for banks, insurers or holding companies: they need other methods."]];
      panel(s14, X0, TOP, mw, h14, MIST, "How it was made");
      heading(s14, "How it was made", X0 + 0.3, TOP + 0.2, mw - 0.6);
      s14.addTable(last(how.map(([a, b]) => [cell(a, { bold: true, valign: "top", margin: [0.1, 0.1, 0.08, 0.1] }), cell(b, { fontSize: 12.5, valign: "top", margin: [0.1, 0.1, 0.08, 0.1] })])),
        { x: X0 + 0.2, y: TOP + 0.62, w: mw - 0.4, colW: [0.95, mw - 1.35], rowH: [0.7, 0.7, 0.92, 0.7, 0.62], objectName: "How it was made" });
      const st = (k) => (mk[k] === M0[k].value ? M0[k].status : "Your input");
      const hdr = (t, o) => cell(t, { fontSize: 12, color: GREY, margin: [0.02, 0.06, 0.02, 0.06], ...o }), cl = (t, o = {}) => cell(t, { fontSize: 11, margin: [0.02, 0.06, 0.02, 0.06], ...o });
      const inputs = [[r.price ? rs(r.price) : "–", "Share price", r.price ? "Your input" : "Missing", r.price ? (mk.price_date || "Entered by user") : "Not entered"],
        ...["rf", "erp", "beta", "credit_spread", "tax", "nominal_gdp"].map((k) => [k === "beta" ? mk.beta.toFixed(2) : pc(mk[k], 2), M0[k].label.replace(" (ceiling for terminal growth)", ""), st(k), M0[k].source])];
      s14.addTable([[hdr("Input"), hdr("Value", { align: "right" }), hdr("Status"), hdr("Source")], ...last(inputs.map(([v, l, s, src]) => [cl(l, { bold: true }), cl(v, { align: "right", bold: true }), cl(s), cl(src, { color: GREY })]))],
        { x: ix, y: TOP, w: iw, colW: [1.68, 1.04, 0.98, iw - 3.7], rowH: [0.46, ...inputs.map(() => 0.54)], objectName: "Inputs" });
      tx(s14, "Produced automatically from published statements and the assumptions shown. A model, not investment advice or a recommendation to buy or sell.", { x: X0, y: BOTTOM - 0.26, w: WIDE, h: 0.3, fontSize: 11, color: GREY, valign: "middle" });
    }

    const raw = await pres.write({ outputType: outputType === "nodebuffer" ? "nodebuffer" : "arraybuffer" });
    const Z = JSZip || root.JSZip;
    /** Where the blue bar fills most of the light one, its figure goes inside it in white (PptxGenJS sets one label style for a whole chart). */
    const relabel = (xml, i) => {
      const parts = xml.split("<c:ser>");
      if (inner[i] === "out" || !inner[i] || parts.length < 3) return xml;
      parts[2] = parts[2].replace(/<c:dLbls>[\s\S]*?<\/c:dLbls>/, (d) => (inner[i] === "none" ? d.replace(/<c:showVal val="1"\/>/g, '<c:showVal val="0"/>')
        : d.replace(/<c:dLblPos [^>]*\/>/g, "").replace("<c:showLegendKey", '<c:dLblPos val="inEnd"/><c:showLegendKey').replace(/(<a:defRPr[^>]*>\s*)<a:solidFill>[\s\S]*?<\/a:solidFill>/g, '$1<a:solidFill><a:schemeClr val="bg1"/></a:solidFill>')));
      return parts.join("<c:ser>");
    };
    return Z ? ERX.repackZip(raw, Z, undefined, THEME, relabel) : raw;
  }

  ERX.buildPptx = buildPptx;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildPptx };
})(typeof window !== "undefined" ? window : globalThis);
