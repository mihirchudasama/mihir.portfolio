/* Equity Research Desk: PDF research report (jsPDF 2.5 + jspdf-autotable 3.8). Needs engine.js and exports.js.
 * buildPdf(result, {jsPDF, fonts, company, files, valuation}) -> ArrayBuffer
 * fonts: window.ERD_PDF_FONTS from pdf-font.js (Schibsted Grotesk and Newsreader, both with the rupee sign). Without it the report falls back to Helvetica and "Rs".
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const ERX = root.ERX || (typeof require !== "undefined" ? require("./exports.js") : null);
  const isNum = ER.isNum, { C, F } = ERX;
  const { pc, rs, xx, signPct, signPp, cap1, nIN0, nCr, today } = F;

  const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const tint = (hex, t) => rgb(hex).map((v) => Math.round(255 - (255 - v) * t)); // t = 0 white ... 1 full colour
  const ascii = (s) => String(s).replace(/₹/g, "Rs ").replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[·•]/g, "-").replace(/×/g, "x").replace(/[^\x20-\x7E\n]/g, "");
  const OKCH = /[\x20-\x7E\n\u00A0-\u00AC\u00AE-\u00FF\u2013\u2014\u2018-\u201A\u201C-\u201E\u2020-\u2022\u2026\u2030\u2032\u2033\u20AC\u20B9\u2122\u2190-\u2193\u2212\u2264\u2265\u2248\u2260]/;
  const uni = (s) => Array.from(String(s).normalize("NFC").replace(/[\u2010\u2011]/g, "-").replace(/\u2015/g, "\u2014")).map((ch) => {
    if (OKCH.test(ch)) return ch;
    if (/[\u2000-\u200A\u202F]/.test(ch)) return " ";
    const d = ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return Array.from(d).every((x) => OKCH.test(x)) ? d : "";
  }).join("");

  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) hi = lo + 1;
    const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || mag * 10;
    const t = [];
    for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) t.push(+(Math.round(v / step) * step).toPrecision(12));
    return t;
  }

  // axis labels: as many decimals as the tick step needs
  const stepDp = (st) => (st >= 0.95 ? 0 : st >= 0.095 ? 1 : 2);
  const axPct = (v, st) => `${(v * 100).toFixed(stepDp(st * 100))}%`;
  const axNum = (v, st) => { const d = stepDp(st), r = +v.toFixed(d); return (r === 0 ? 0 : r).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }); };

  function buildPdf(result, { jsPDF, fonts, company, files = [], valuation }) {
    const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
    const FONTS = fonts || root.ERD_PDF_FONTS;
    let FN = "helvetica", FX = "times", T = ascii;
    if (FONTS && FONTS.r) {
      doc.addFileToVFS("Schibsted-Regular.ttf", FONTS.r); doc.addFont("Schibsted-Regular.ttf", "Schibsted", "normal");
      doc.addFileToVFS("Schibsted-Bold.ttf", FONTS.b); doc.addFont("Schibsted-Bold.ttf", "Schibsted", "bold");
      doc.addFileToVFS("Newsreader-Medium.ttf", FONTS.x); doc.addFont("Newsreader-Medium.ttf", "Newsreader", "normal");
      FN = "Schibsted"; FX = "Newsreader"; T = (s) => uni(String(s).replace(/ & /g, " and "));
    }
    const TB = (s) => T(String(s).replace(/\s*\u2192\s*/g, " to ").replace(/[\u2190-\u2193]/g, "")); // the serif has no arrows
    doc.setProperties({ title: `${company}: equity research report`, subject: "Equity research", creator: "Equity Research Desk" });
    const W = 210, H = 297, M = 16, CW = W - 2 * M;
    const BAND1 = 54, BAND = 27, TABH = 8; // the navy band at the top of each page; the section tabs sit on its lower edge
    const c = ERX.context(result), q = ERX.quality(result), obs = ERX.observations(c), vp = ERX.valuationPack(result, valuation);
    const Y = c.years, y1 = c.y1;
    const gv = (k, y) => ERX.gv(c, k, y), rv = (k, y) => ERX.rv(c, k, y);
    const z0 = (v) => (isNum(v) ? v : 0);
    const cashMargin = (y) => (z0(gv("d_ebitda", y)) + z0(gv("lease_principal_paid", y)) + z0(gv("lease_interest_paid", y))) / gv("revenue_from_operations", y);

    // ---------------- primitives
    const font = (style = "normal", size = 9, color = C.INK, big = false) => {
      doc.setFont(big ? FX : FN, big ? "normal" : style);
      doc.setFontSize(size);
      doc.setTextColor(...(Array.isArray(color) ? color : rgb(color)));
    };
    const text = (s, x, y, o = {}) => {
      font(o.style, o.size, o.color, o.big);
      const cs = o.cs || (o.big && (!o.align || o.align === "left") ? -0.018 * (o.size || 9) * 0.3528 : 0); // large serif figures are set a little tighter
      doc.text(o.big ? TB(s) : T(s), x, y, { align: o.align || "left", charSpace: cs, baseline: o.baseline || "alphabetic" });
    };
    const width = (s, o = {}) => { font(o.style, o.size, o.color, o.big); return doc.getTextWidth(o.big ? TB(s) : T(s)); };
    const para = (s, x, y, w, o = {}) => {
      font(o.style, o.size || 9, o.color, o.big);
      const lines = doc.splitTextToSize(T(s), w), lh = ((o.size || 9) * 0.3528) * (o.lh || 1.45);
      lines.forEach((ln, i) => doc.text(ln, x, y + i * lh));
      return y + lines.length * lh;
    };
    const fill = (hexOrRgb) => doc.setFillColor(...(Array.isArray(hexOrRgb) ? hexOrRgb : rgb(hexOrRgb)));
    const stroke = (hex, w = 0.2) => { doc.setDrawColor(...(Array.isArray(hex) ? hex : rgb(hex))); doc.setLineWidth(w); };
    const sections = {};
    let section = "Summary";
    const newPage = (name) => { doc.addPage(); section = name; sections[doc.getNumberOfPages()] = name; return BAND + 13; };
    sections[1] = "Summary";
    const h1 = (s, y, size = 20) => {
      font("normal", size, C.INK, true);
      const cs = -0.018 * size * 0.3528, lines = doc.splitTextToSize(TB(s), CW);
      lines.forEach((ln, i) => doc.text(ln, M, y + i * size * 0.4, { charSpace: cs }));
      return y + (lines.length - 1) * size * 0.4 + (lines.length > 1 ? 1 : 0);
    };
    // a ruled sheet: thin lines inside, one navy frame around
    const frame = (x, y, w, h, cols = [], rows = []) => {
      stroke(C.RULE, 0.2);
      cols.forEach((cx) => doc.line(cx, y, cx, y + h));
      rows.forEach((ry) => doc.line(x, ry, x + w, ry));
      stroke(C.NAVY, 0.5); doc.rect(x, y, w, h, "S");
    };
    const h3 = (s, x, y) => text(s, x, y, { style: "bold", size: 9.5 });

    const TABLE = (opts) => {
      const { styles, headStyles, ...rest } = opts;
      doc.autoTable({
        theme: "plain",
        styles: { font: FN, fontSize: 7.6, textColor: rgb(C.INK), cellPadding: { top: 1.25, bottom: 1.25, left: 1.6, right: 1.6 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.15 }, overflow: "linebreak", ...(styles || {}) },
        headStyles: { fillColor: rgb(C.NAVY), textColor: [255, 255, 255], fontStyle: "bold", lineWidth: 0, ...(headStyles || {}) },
        margin: { left: M, right: M, top: BAND + 8, bottom: 16 },
        didDrawPage: () => { const p = doc.getCurrentPageInfo().pageNumber; if (!sections[p]) sections[p] = section; },
        ...rest,
      });
      return doc.lastAutoTable.finalY;
    };
    const T2 = (rows) => rows.map((r) => r.map((v) => (typeof v === "string" ? T(v) : v && typeof v === "object" && typeof v.content === "string" ? { ...v, content: T(v.content) } : v)));

    // vertical bar or line chart
    function vchart({ x, y, w, h, title, sub, cats, series, kind, fmt, colors = ERX.SERIES, labels = true }) {
      text(title, x, y, { style: "bold", size: 9.5 });
      let ly = y + 4.2;
      if (sub) { text(sub, x, ly, { size: 7, color: C.GREY }); ly += 3.6; }
      if (series.length > 1) {
        let lx = x;
        series.forEach((s, i) => { fill(colors[i]); doc.rect(lx, ly - 2.2, 2.6, 2.6, "F"); text(s.name, lx + 3.6, ly, { size: 7, color: C.GREY }); lx += 7.5 + width(s.name, { size: 7 }); });
        ly += 3.4;
      }
      const top = ly + 2, bottom = y + h - 5, left = x + 13, right = x + w - (kind === "line" ? 12 : 1);
      const vals = series.flatMap((s) => s.values).filter(isNum);
      if (!vals.length) { text("Not enough data", x, top + 8, { size: 8, color: C.GREY }); return; }
      const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4);
      const lo = ticks[0], hi = ticks[ticks.length - 1], yy = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
      stroke(C.RULE, 0.15);
      const tstep = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
      ticks.forEach((t) => { doc.line(left, yy(t), right, yy(t)); text(fmt(t, tstep), left - 1.8, yy(t) + 1, { size: 6.5, color: C.GREY, align: "right" }); });
      if (lo < 0) { stroke(C.LIGHT, 0.3); doc.line(left, yy(0), right, yy(0)); }
      const band = (right - left) / cats.length;
      cats.forEach((cat, i) => text(String(cat).replace("FY20", "FY"), left + band * (i + 0.5), bottom + 3.6, { size: 6.5, color: C.GREY, align: "center" }));
      if (kind === "bar") {
        const k = series.length, inner = band * 0.7, bw = inner / k;
        series.forEach((s, j) => s.values.forEach((v, i) => {
          if (!isNum(v)) return;
          const bx = left + band * i + (band - inner) / 2 + j * bw + 0.3, y0 = yy(0), y1v = yy(v);
          fill(colors[j]);
          doc.rect(bx, Math.min(y0, y1v), Math.max(0.4, bw - 0.6), Math.max(0.2, Math.abs(y1v - y0)), "F");
          if (labels && k === 1) text(fmt(v), bx + (bw - 0.6) / 2, v >= 0 ? y1v - 1.2 : y1v + 3, { size: 6.2, color: C.INK, align: "center" });
        }));
      } else {
        const ends = [];
        series.forEach((s, j) => {
          stroke(colors[j], 0.6);
          let prev = null;
          s.values.forEach((v, i) => {
            if (!isNum(v)) { prev = null; return; }
            const px = left + band * (i + 0.5), py = yy(v);
            if (prev) doc.line(prev[0], prev[1], px, py);
            prev = [px, py];
          });
          s.values.forEach((v, i) => { if (isNum(v)) { fill(colors[j]); doc.circle(left + band * (i + 0.5), yy(v), 0.75, "F"); } });
          const li = s.values.map(isNum).lastIndexOf(true);
          if (li >= 0) ends.push({ x: left + band * (li + 0.5) + 1.8, y: yy(s.values[li]) + 1, t: fmt(s.values[li]), j });
        });
        ends.sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 3) ends[i].y = ends[i - 1].y + 3;
        ends.forEach((e) => text(e.t, e.x, e.y, { size: 6.5, style: "bold", color: C.INK }));
      }
    }

    // horizontal valuation ranges with the share price as a line
    function football({ x, y, w, rows, price, priceLabel }) {
      const labelW = 50, plotX = x + labelW, plotW = w - labelW - 16, rowH = 8.2;
      const vals = rows.flatMap((r) => [r.lo, r.hi, ...(r.marks || []).map((m) => m[1])]).concat(price ? [price] : []).filter(isNum);
      if (!vals.length) return y;
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = (hi - lo) * 0.08 || hi * 0.1;
      const ticks = niceTicks(Math.max(0, lo - pad), hi + pad, 5);
      lo = ticks[0]; hi = ticks[ticks.length - 1];
      const xx2 = (v) => plotX + ((v - lo) / (hi - lo)) * plotW;
      const top = y + 3, bottom = top + rows.length * rowH;
      stroke(C.RULE, 0.15);
      ticks.forEach((t) => { doc.line(xx2(t), top - 1, xx2(t), bottom); text(rs(t), xx2(t), bottom + 3.6, { size: 6.3, color: C.GREY, align: "center" }); });
      const col = { dcf: C.S1, sens: C.S2, pe: C.S3, ev: tint(C.S3, 0.5), "52w": C.RULE };
      const diamond = (mx, top0, k) => { fill("FFFFFF"); stroke(C.NAVY, 0.5); doc.lines([[k, k], [-k, k], [-k, -k], [k, -k]], mx, top0, [1, 1], "FD", true); };
      rows.forEach((r, i) => {
        const cy = top + i * rowH + rowH / 2;
        text(r.label, x, cy + 1.1, { size: 7.4, color: C.INK });
        if (!isNum(r.lo) || !isNum(r.hi)) return;
        fill(col[r.key] || C.GREY);
        doc.rect(xx2(r.lo), cy - 2.2, Math.max(0.6, xx2(r.hi) - xx2(r.lo)), 4.4, "F");
        (r.marks || []).forEach(([name, v]) => {
          if (!isNum(v)) return;
          const mx = xx2(v);
          if (name === "Weighted") diamond(mx, cy - 1.5, 1.5);
          else { stroke("FFFFFF", 0.7); doc.line(mx, cy - 2.2, mx, cy + 2.2); }
        });
      });
      if (price) {
        stroke(C.INK, 0.45);
        doc.setLineDashPattern([0.8, 0.8], 0);
        doc.line(xx2(price), top - 2.5, xx2(price), bottom);
        doc.setLineDashPattern([], 0);
        text(priceLabel || `Price ${rs(price)}`, xx2(price), top - 3.6, { size: 6.8, style: "bold", align: "center" });
      }
      rows.forEach((r, i) => {
        if (!isNum(r.lo) || !isNum(r.hi)) return;
        const cy = top + i * rowH + rowH / 2, wl = width(rs(r.lo), { size: 6.4 }), wh = width(rs(r.hi), { size: 6.4 });
        fill("FFFFFF"); doc.rect(xx2(r.lo) - wl - 1.8, cy - 1.8, wl + 1.6, 3.6, "F"); doc.rect(xx2(r.hi) + 0.2, cy - 1.8, wh + 1.6, 3.6, "F");
        text(rs(r.lo), xx2(r.lo) - 1.2, cy + 1.1, { size: 6.4, color: C.GREY, align: "right" });
        text(rs(r.hi), xx2(r.hi) + 1.2, cy + 1.1, { size: 6.4, color: C.GREY });
      });
      // legend
      let lx = x, ly = bottom + 8;
      const leg = [["dcf", "DCF, worst to best"], ["sens", "Base DCF: WACC ±1 pp, growth ±0.5 pp"]];
      if (rows.some((r) => r.key === "pe" || r.key === "ev")) leg.push(["pe", "Peer multiples, quartiles"]);
      leg.forEach(([k, t]) => { fill(col[k]); doc.rect(lx, ly - 2.2, 3, 2.6, "F"); text(t, lx + 4.2, ly, { size: 6.6, color: C.GREY }); lx += 9 + width(t, { size: 6.6 }); });
      fill(C.S1); doc.rect(lx, ly - 2.2, 3, 2.6, "F"); stroke("FFFFFF", 0.6); doc.line(lx + 1.5, ly - 2.2, lx + 1.5, ly + 0.4);
      text("Base", lx + 4.2, ly, { size: 6.6, color: C.GREY }); lx += 12;
      diamond(lx + 1.5, ly - 2.2, 1.3);
      text("Probability-weighted", lx + 4.2, ly, { size: 6.6, color: C.GREY });
      return ly + 2;
    }

    // value grid: the deeper the blue, the higher the value; the base case is navy
    function heat({ x, y, w, title, sub, rowHead, colHead, rows, cols, grid, mid, rowFmt, colFmt, base = [2, 2] }) {
      text(title, x, y, { style: "bold", size: 9 });
      text(sub, x, y + 3.8, { size: 6.8, color: C.GREY });
      const hw = 17, cw = (w - hw) / cols.length, ch = 6.6, top = y + 7.5;
      text(colHead, x + hw + (w - hw) / 2, top + 0.2, { size: 6.4, color: C.GREY, align: "center" });
      cols.forEach((v, j) => text(colFmt(v), x + hw + cw * (j + 0.5), top + 4.2, { size: 6.8, style: "bold", align: "center" }));
      text(rowHead, x, top + 4.2, { size: 6.4, color: C.GREY });
            rows.forEach((rv0, i) => {
        const ry = top + 6 + i * ch;
        text(rowFmt(rv0), x + hw - 2, ry + ch / 2 + 1.1, { size: 6.8, style: "bold", align: "right" });
        cols.forEach((_, j) => {
          const v = grid[i][j], cx = x + hw + cw * j;
          const isBase = i === base[0] && j === base[1];
          fill(isBase ? C.NAVY : isNum(v) ? ERX.shade(v, mid) : "F3F5F8");
          doc.rect(cx, ry, cw, ch, "F");
          text(isNum(v) ? rs(v) : "–", cx + cw / 2, ry + ch / 2 + 1.1, { size: 6.8, align: "center", style: isBase ? "bold" : "normal", color: isBase ? "FFFFFF" : C.INK });
        });
      });
      frame(x + hw, top + 6, cw * cols.length, ch * rows.length, cols.slice(1).map((_, j) => x + hw + cw * (j + 1)), rows.slice(1).map((_, i) => top + 6 + ch * (i + 1)));
      return top + 6 + rows.length * ch;
    }

    function tiles(items, y, h = 20.5) {
      const tw = CW / items.length;
      items.forEach(([label, value, note, tone], i) => {
        const x = M + i * tw, on = i === 0;
        if (on) { fill(C.NAVY); doc.rect(x, y, tw, h, "F"); }
        text(label, x + 3.6, y + 5.6, { size: 7.4, color: on ? "FFFFFF" : C.INK, style: "bold" });
        let vs = 17;
        while (vs > 9 && width(value, { size: vs, big: true }) > tw - 5) vs -= 0.5;
        text(value, x + 3.6, y + 12.9, { size: vs, big: true, color: on ? "FFFFFF" : C.NAVY });
        if (note) text(note, x + 3.6, y + 17.6, { size: 6.8, color: on ? "FFFFFF" : tone === "good" ? C.OK : tone === "bad" ? C.BAD : C.GREY, style: tone ? "bold" : "normal" });
      });
      frame(M, y, CW, h, items.slice(1).map((_, i) => M + (i + 1) * tw));
      return y + h;
    }
    const tone = (d, goodUp = true, eps = 0.0005) => (isNum(d) ? (Math.abs(d) < eps ? undefined : (goodUp ? d >= 0 : d <= 0) ? "good" : "bad") : undefined);

    // ================================================================ page 1: summary
    let y;
    {
      fill(C.NAVY); doc.rect(0, 0, W, BAND1, "F");
      text("Equity Research Desk", M, 12.5, { size: 9, style: "bold", color: "FFFFFF" });
      text(`Prepared ${today()}`, W - M, 12.5, { size: 8, color: C.PALE, align: "right" });
      let sz = 31;
      while (sz > 15 && width(company, { size: sz, big: true }) > CW) sz -= 1;
      text(company, M, 27, { size: sz, big: true, color: "FFFFFF" });
      const pk1 = obs.peak, m1 = rv("EBITDA margin", y1);
      text(`${ERX.growthPhrase(c)}.${isNum(m1) ? ` EBITDA margin ${pc(m1)}${pk1 && pk1[0] !== y1 ? ` vs a ${pc(pk1[1])} peak` : ""}.` : ""}`, M, 35.4, { size: 12.5, big: true, color: "FFFFFF" });
      let meta = `${cap1(c.basis)} statements, ${c.y0} to ${y1}, in ₹ crore.${files.length ? ` Read from ${files.join(", ")}.` : ""}`;
      while (meta.length > 60 && width(meta, { size: 7.6 }) > CW) meta = meta.slice(0, -5).replace(/[\s,.]*$/, "") + "…";
      text(meta, M, 41.4, { size: 7.6, color: C.PALE });
      y = BAND1 + 8;
    }
    const r = vp ? vp.res : null;
    if (vp && isNum(r.weighted)) {
      const vh = 30, nw = 60, keys = vp.keys, kw = (CW - nw) / keys.length, b = r.scen.base && r.scen.base.ok ? r.scen.base.inputs : null, bh = vh + (b ? 8 : 0);
      fill(C.NAVY); doc.rect(M, y, nw, vh, "F");
      text("Weighted value of one share", M + 4, y + 6.4, { size: 8, style: "bold", color: "FFFFFF" });
      let vs = 33;
      while (vs > 16 && width(rs(r.weighted), { size: vs, big: true }) > nw - 8) vs -= 1;
      text(rs(r.weighted), M + 4, y + 19, { size: vs, big: true, color: "FFFFFF" });
      if (r.price) text(`${signPct(r.weightedUpside, 0)} vs ${rs(r.price)}${vp.mk.price_date ? ` (${vp.mk.price_date})` : " share price"}`, M + 4, y + 25.6, { size: 7.6, style: "bold", color: "FFFFFF" });
      else text("No share price entered", M + 4, y + 25.6, { size: 7.4, color: C.PALE });
      keys.forEach((k, i) => {
        const x = M + nw + i * kw, d = r.scen[k], sc = vp.s.scen[k];
        text(sc.label, x + 3.6, y + 6.4, { size: 8.4, style: "bold" });
        text(`${pc(sc.prob, 0)} weight`, x + kw - 3.6, y + 6.4, { size: 7, color: C.GREY, align: "right" });
        let ps = 20;
        while (ps > 10 && d.ok && width(rs(d.perShare), { size: ps, big: true }) > kw - 6) ps -= 0.5;
        text(d.ok ? rs(d.perShare) : "–", x + 3.6, y + 18, { size: ps, big: true, color: C.NAVY });
        if (r.price && d.ok) text(`${signPct(d.upside, 0)} vs price`, x + 3.6, y + 25.6, { size: 7.4, style: "bold", color: d.upside >= 0 ? C.OK : C.BAD });
      });
      if (b) text(`Base case: WACC ${pc(b.wacc)}, revenue growth ${pc(b.g1)} for five years fading to ${pc(b.gT)}, cash EBITDA margin ${pc(b.mT)} by year 5, after lease payments.`, M + 4, y + vh + 5.1, { size: 7, color: C.GREY });
      frame(M, y, CW, vh, keys.slice(1).map((_, i) => M + nw + (i + 1) * kw));
      if (b) { stroke(C.NAVY, 0.5); doc.rect(M, y, CW, bh, "S"); }
      y += bh + 9.5;
      h3("Valuation range, ₹ per share", M, y);
      y = football({ x: M, y: y + 6, w: CW, rows: r.football, price: r.price }) + 7;
    } else if (vp) {
      y = para(`Valuation could not run: ${Object.values(r.scen).flatMap((d) => d.errors || []).join(" ")}`, M, y + 4, CW, { size: 9, color: C.BAD }) + 6;
    }
    const kp = ERX.kpis(c);
    const dRev = rv("Revenue growth", y1), dM = rv("EBITDA margin", y1) - rv("EBITDA margin", c.yp), dRoe = rv("ROE", y1) - rv("ROE", c.yp);
    const ndx = rv("Net debt incl. leases / EBITDA", y1), ndxp = rv("Net debt incl. leases / EBITDA", c.yp);
    y = tiles([
      [kp[0][0], kp[0][1], kp[0][2], tone(dRev)],
      ["EBITDA margin", kp[1][1], kp[1][2], tone(dM)],
      ["Return on equity", kp[2][1], kp[2][2], tone(dRoe)],
      ["Net debt / EBITDA", xx(ndx, 2), `incl. leases; ${xx(ndxp, 2)} in ${c.yp}`, tone(ndx - ndxp, false, 0.005)],
    ], y) + 9;
    h3("What stands out", M, y);
    y += 2.6;
    for (const t of ERX.takeaways(result, c, vp)) {
      stroke(C.RULE, 0.2); doc.line(M, y, W - M, y);
      y = para(t, M, y + 4.4, CW, { size: 8.8 }) - 2.4;
      if (y > H - 30) break;
    }
    stroke(C.NAVY, 0.5); doc.line(M, y, W - M, y);
    y = Math.min(y + 5.6, H - 22);
    text(`Quality: ${q.pass} pass, ${q.watch} watch, ${q.flag} flag`, M, y, { size: 8, style: "bold" });
    text(`${nIN0.format(q.values)} figures from ${nIN0.format(q.pages)} pages. ${q.checks} checks, ${q.errors} failed${q.warnings ? `, ${q.warnings} flagged` : ""}. ${q.pending.length ? `${q.pending.length} decisions pending.` : "All decisions made."}`, M, y + 4.2, { size: 7.4, color: C.GREY });

    // ================================================================ page 2: performance
    y = newPage("Performance");
    const pk = obs.peak;
    y = h1(`${ERX.growthPhrase(c)}${pk && pk[0] !== y1 ? `; EBITDA margin below its ${pk[0]} peak` : ""}`, y) + 7;
    const pad = 4.5, half = CW / 2, cw2 = half - 2 * pad, ch2 = 55, cell = ch2 + 9.5;
    frame(M, y, CW, 2 * cell, [M + half], [y + cell]);
    y += 6.6;
    const cats = Y;
    vchart({ x: M + pad, y, w: cw2, h: ch2, title: "Revenue", sub: "₹ crore", cats, kind: "bar", fmt: (v, st) => (st ? axNum(v, st) : nCr.format(v)), series: [{ name: "Revenue", values: Y.map((yy) => gv("revenue_from_operations", yy)) }] });
    vchart({ x: M + half + pad, y, w: cw2, h: ch2, title: "Margins", sub: "% of revenue", cats, kind: "line", fmt: (v, st) => (st ? axPct(v, st) : `${(v * 100).toFixed(1)}%`),
      series: [{ name: "EBITDA (Ind AS 116)", values: Y.map((yy) => rv("EBITDA margin", yy)) }, { name: "Cash EBITDA after leases", values: Y.map(cashMargin) }, { name: "Profit", values: Y.map((yy) => rv("PAT margin", yy)) }] });
    y += cell;
    vchart({ x: M + pad, y, w: cw2, h: ch2, title: "Returns", sub: "Return on equity and pre-tax return on capital", cats, kind: "line", fmt: (v, st) => (st ? axPct(v, st) : `${(v * 100).toFixed(1)}%`),
      series: [{ name: "ROE", values: Y.map((yy) => rv("ROE", yy)) }, { name: "ROCE (pre-tax)", values: Y.map((yy) => rv("ROCE (pre-tax)", yy)) }] });
    vchart({ x: M + half + pad, y, w: cw2, h: ch2, title: "Cash generation", sub: "₹ crore", cats, kind: "bar", fmt: (v, st) => (st ? axNum(v, st) : nCr.format(v)),
      series: [{ name: "Operating cash flow", values: Y.map((yy) => gv("cash_from_operations", yy)) }, { name: "Free cash flow after leases", values: Y.map((yy) => rv("FCF after leases", yy)) }] });
    y += cell + 0.4;
    const kf = [
      ["Revenue", (yy) => nCr.format(gv("revenue_from_operations", yy))], ["Revenue growth", (yy) => pc(rv("Revenue growth", yy))],
      ["EBITDA margin (Ind AS 116)", (yy) => pc(rv("EBITDA margin", yy))], ["Cash EBITDA margin (after leases)", (yy) => pc(cashMargin(yy))],
      ["Profit for the year", (yy) => F.num(gv("profit_after_tax", yy))], ["ROE", (yy) => pc(rv("ROE", yy))], ["ROCE (pre-tax)", (yy) => pc(rv("ROCE (pre-tax)", yy))],
      ["Operating cash flow", (yy) => F.num(gv("cash_from_operations", yy))], ["Free cash flow after leases", (yy) => F.num(rv("FCF after leases", yy))],
      ["Net debt incl. leases", (yy) => F.num(rv("Net debt incl. leases", yy))], ["Receivable days", (yy) => (isNum(rv("Receivable days", yy)) ? rv("Receivable days", yy).toFixed(0) : "–")],
    ];
    TABLE({ startY: y, head: [T2([["₹ crore", ...Y]])[0]], body: T2(kf.map(([l, f]) => [l, ...Y.map((yy) => f(yy))])),
      columnStyles: Object.fromEntries([[0, { cellWidth: 52 }], ...Y.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" },
      didParseCell: (d) => { if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left"; } });

    // ================================================================ page 3: quality
    y = newPage("Quality");
    y = h1(`${q.pass} of ${q.total} checks pass${q.flag ? `; ${q.flag} flagged` : ""}${q.watch ? `, ${q.watch} to watch` : ""}`, y) + 6;
    y = para("Each check compares the reported numbers with a threshold from the decision rules. Watch and flag are prompts to read the notes to accounts, not verdicts.", M, y, CW, { size: 8, color: C.GREY }) + 3;
    const ST = { pass: ["Pass", C.OK], watch: ["Watch", C.WARN], flag: ["Flag", C.BAD], na: ["n/a", C.GREY] };
    y = TABLE({ startY: y, head: [T2([["Check", "Result", "Value", "What it measures", "Why it matters"]])[0]],
      body: T2((result.quality || []).map((x) => [x.title, ST[x.status][0], x.value, x.detail, x.why])),
      columnStyles: { 0: { cellWidth: 32, fontStyle: "bold" }, 1: { cellWidth: 14, fontStyle: "bold" }, 2: { cellWidth: 24 }, 3: { cellWidth: 52 }, 4: { cellWidth: 56, textColor: rgb(C.GREY) } },
      didParseCell: (d) => {
        if (d.section !== "body" || d.column.index !== 1) return;
        const st = (result.quality || [])[d.row.index].status;
        d.cell.styles.textColor = rgb(ST[st][1]);
        d.cell.styles.fillColor = tint(ST[st][1], 0.12);
      } }) + 9;
    if (y > H - 70) y = newPage("Quality");
    h3("Data checks and decisions", M, y);
    y = para(`${nIN0.format(q.values)} figures were read from ${nIN0.format(q.pages)} pages. ${q.checks} checks ran (balance sheet, cash flow, profit, cross-statement and file against file); ${q.errors} failed${q.warnings ? ` and ${q.warnings} were flagged for a look` : ""}. ` +
      `${result.items.length} items needed a decision: ${result.items.filter((i) => i.status === "Auto-approved").length} were settled by the rules (${result.policy.version})${q.pending.length ? `, ${q.pending.length} still need a person` : ""}.`, M, y + 5, CW, { size: 8.4 }) + 3;
    if (result.items.length) TABLE({ startY: y, head: [T2([["Item", "Decision", "Status"]])[0]],
      body: T2(result.items.slice(0, 14).map((i) => [i.item, i.decision || "", i.status]).concat(result.items.length > 14 ? [[`and ${result.items.length - 14} more (see the workbook)`, "", ""]] : [])),
      columnStyles: { 0: { cellWidth: 92 }, 1: { cellWidth: 52 }, 2: { cellWidth: 34 } } });

    // ================================================================ page 4: valuation
    if (vp) {
      y = newPage("Valuation");
      const keys = vp.keys, sc = vp.s.scen;
      y = h1(isNum(r.weighted) ? `DCF value ${rs(r.low)}–${rs(r.high)} a share; probability-weighted ${rs(r.weighted)}` : "DCF valuation", y) + 6;
      y = para("Ten years of free cash flow after lease payments. Years 1–5 grow at each case's rate and years 6–10 fade to terminal growth; the cash EBITDA margin moves to its target by year 5. " +
        "The terminal value charges for the investment growth needs: NOPAT × (1 − g / return on new capital) / (WACC − g). Cash flows are discounted mid-year.", M, y, CW, { size: 8, color: C.GREY }) + 3;
      const pick = (k, f) => (r.scen[k] && r.scen[k].ok ? f(r.scen[k], sc[k], r.scen[k].inputs) : "–");
      const rowsA = [
        ["Probability", (k) => pc(sc[k].prob, 0)], ["Revenue growth, years 1–5", (k) => pc(sc[k].g1)], ["Terminal growth", (k) => pc(sc[k].gT)],
        ["Cash EBITDA margin by year 5", (k) => pc(sc[k].mT)], ["Capex, % of revenue", (k) => pc(sc[k].capex)], ["Working capital, % of revenue change", (k) => pc(sc[k].nwc)],
        ["WACC", (k) => pick(k, (d, s, i) => pc(i.wacc))], ["Return on new capital", (k) => pick(k, (d, s, i) => pc(i.ronic))],
        ["Enterprise value, ₹ cr", (k) => pick(k, (d) => F.num(d.ev))], ["Equity value, ₹ cr", (k) => pick(k, (d) => F.num(d.equity))],
        ["Value per share", (k) => pick(k, (d) => rs(d.perShare))], ["Share of value from terminal value", (k) => pick(k, (d) => pc(d.tvShare, 0))],
        ["Implied exit multiple (TV / cash EBITDA)", (k) => pick(k, (d) => xx(d.exitMultiple))],
        ...(r.price ? [["Upside / (downside) vs price", (k) => pick(k, (d) => signPct(d.upside, 0))]] : []),
      ];
      y = TABLE({ startY: y, head: [T2([["", ...keys.map((k) => sc[k].label)]])[0]], body: T2(rowsA.map(([l, f]) => [l, ...keys.map(f)])),
        columnStyles: Object.fromEntries([[0, { cellWidth: 70 }], ...keys.map((k, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && rowsA[d.row.index][0] === "Value per share") { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = rgb(C.HI); }
          if (d.section === "body" && d.row.index === 8) d.cell.styles.lineWidth = { top: 0.4, bottom: 0.15 };
        } }) + 8;
      const bs = r.scen.base;
      if (bs && bs.ok) {
        h3("Base case cash flows, ₹ crore", M, y);
        const rowsB = [["Revenue", (x) => F.num(x.rev)], ["Growth", (x) => pc(x.g)], ["Cash EBITDA", (x) => F.num(x.ebitda)], ["Margin", (x) => pc(x.m)],
          ["NOPAT", (x) => F.num(x.nopat)], ["Capex", (x) => F.num(x.capex)], ["Working capital", (x) => F.num(x.dnwc)],
          ["Free cash flow", (x) => F.num(x.fcff)], ["Present value", (x) => F.num(x.pv)]];
        y = TABLE({ startY: y + 3, head: [T2([["", ...bs.rows.map((x) => x.year.replace("FY20", "FY"))]])[0]], body: T2(rowsB.map(([l, f]) => [l, ...bs.rows.map(f)])),
          styles: { font: FN, fontSize: 6.9, cellPadding: { top: 1.1, bottom: 1.1, left: 1.2, right: 1.2 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.15 } },
          columnStyles: Object.fromEntries([[0, { cellWidth: 28 }], ...bs.rows.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" },
          didParseCell: (d) => { if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left"; if (d.section === "body" && d.row.index === 7) d.cell.styles.fontStyle = "bold"; } }) + 6;
        const f = vp.f;
        y = para(`Base case bridge: present value of years 1–10 ${F.rsCr(bs.sumPV)} + present value of the terminal value ${F.rsCr(bs.pvTV)}, × ${bs.adj.toFixed(3)} for mid-year timing = enterprise value ${F.rsCr(bs.ev)}; ` +
          `${f.netCash >= 0 ? "+" : "−"} net ${f.netCash >= 0 ? "cash" : "debt"} ₹${nCr.format(Math.abs(f.netCash))} cr${f.nci ? ` − minority interest ₹${nCr.format(f.nci)} cr` : ""} = equity ${F.rsCr(bs.equity)} ÷ ${f.shares >= 0.1 ? `${f.shares.toFixed(2)} crore` : (f.shares * 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} shares = ${rs(bs.perShare)} a share.`, M, y, CW, { size: 8 });
        const h = Math.min(66, H - 20 - y);
        if (h > 44 && !Object.values(r.scen).some((d) => (d.warnings || []).length) && !(r.warnings || []).length) {
          frame(M, y + 1.5, CW, h);
          vchart({ x: M + 4.5, y: y + 8, w: CW - 9, h: h - 9, title: "Cash each year, and what it is worth today", sub: "Base case, ₹ crore", cats: bs.rows.map((x) => x.year), kind: "bar", fmt: (v, st) => (st ? axNum(v, st) : nCr.format(v)),
            colors: [C.S2, C.S1], series: [{ name: "Free cash flow", values: bs.rows.map((x) => x.fcff) }, { name: "Worth today", values: bs.rows.map((x) => x.pv * bs.adj) }] });
          y += h + 4;
        }
      }
      const warns = [...new Set(Object.values(r.scen).flatMap((d) => d.warnings || []).concat(r.warnings || []))];
      if (warns.length) para(`Check: ${warns.join(" ")}`, M, y + 3, CW, { size: 8, color: C.WARN, style: "bold" });

      // ============================================================ page 5: sensitivity and market
      y = newPage("Sensitivity and market");
      const wg = r.sensWG, gm = r.sensGM;
      const span = wg ? wg.grid.flat().filter(isNum) : [];
      y = h1(span.length ? `Base value ${rs(Math.min(...span))}–${rs(Math.max(...span))} across WACC ±2 pp and terminal growth ±1 pp` : "Sensitivity", y) + 8;
      const mid = bs && bs.ok ? bs.perShare : 0;
      if (wg && gm) {
        const hw2 = (CW - 8) / 2;
        const y2 = heat({ x: M, y, w: hw2, title: "WACC and terminal growth", sub: "Base case, ₹ per share", rowHead: "WACC", colHead: "Terminal growth",
          rows: wg.rows, cols: wg.cols, grid: wg.grid, mid, rowFmt: (v) => pc(v), colFmt: (v) => pc(v) });
        heat({ x: M + hw2 + 8, y, w: hw2, title: "Growth and margin", sub: "Base case, ₹ per share", rowHead: "Growth 1–5", colHead: "Cash EBITDA margin by year 5",
          rows: gm.rows, cols: gm.cols, grid: gm.grid, mid, rowFmt: (v) => pc(v), colFmt: (v) => pc(v) });
        y = y2 + 4;
        text(`A deeper blue is a higher value. The base case, ${rs(mid)}, is in navy.${r.price ? ` Share price: ${rs(r.price)}.` : ""}`, M, y, { size: 6.8, color: C.GREY });
        y += 9;
      }
      h3("Market inputs and cost of capital", M, y);
      const M0 = ER.RULES.MARKET, mk = vp.mk, cc = r.cc;
      const st = (k) => (mk[k] === M0[k].value ? M0[k].status : "Your input");
      const rowsM = [
        ["Share price", r.price ? rs(r.price) : "Not entered", r.price ? "Your input" : "Missing", r.price ? (mk.price_date || "") : "Enter it on the Market screen"],
        ["Risk-free rate (10-year G-sec)", pc(mk.rf, 2), st("rf"), M0.rf.source], ["Equity risk premium", pc(mk.erp, 2), st("erp"), M0.erp.source],
        ["Beta", mk.beta.toFixed(2), st("beta"), M0.beta.source], ["Cost of equity", pc(cc.ke, 2), "Formula", "Risk-free + beta × premium"],
        ["Cost of debt after tax", pc(cc.kdAT, 2), "Formula", `(Risk-free + ${pc(mk.credit_spread, 1)} spread) × (1 − ${pc(mk.tax, 1)} tax)`],
        ["Debt weight", pc(cc.wD, 1), cc.weights === "market" ? "Market" : st("debt_weight"), cc.weights === "market" ? "Borrowings / (borrowings + market cap)" : M0.debt_weight.source],
        ["WACC", pc(cc.wacc, 2), "Formula", ""], ["Long-run nominal GDP growth", pc(mk.nominal_gdp, 1), st("nominal_gdp"), M0.nominal_gdp.source],
      ];
      y = TABLE({ startY: y + 3, head: [T2([["Input", "Value", "Status", "Source"]])[0]], body: T2(rowsM),
        columnStyles: { 0: { cellWidth: 48 }, 1: { cellWidth: 22, halign: "right" }, 2: { cellWidth: 24 }, 3: { textColor: rgb(C.GREY) } },
        didParseCell: (d) => { if (d.section === "body" && d.row.index === 7) d.cell.styles.fontStyle = "bold"; } }) + 3;
      y = para(`Reference values as of ${M0.as_of}: check them against today's figures. ${M0.why}`, M, y + 2, CW, { size: 7.2, color: C.GREY }) + 5;
      if (r.price && r.market) {
        if (y > H - 60) y = newPage("Sensitivity and market");
        h3(`At ${rs(r.price)} a share`, M, y);
        const m = r.market;
        y = tiles([["Market cap", `₹${nCr.format(m.mcap)} cr`, ""], [`P/E, ${vp.f.year}`, xx(m.pe), `${vp.f.epsFrom === "profit / shares" ? "profit per share" : "annual EPS"} ₹${vp.f.eps.toFixed(1)}`], ["EV / EBITDA", xx(m.evEbitdaPost), "Ind AS 116"],
          ["EV / cash EBITDA", xx(m.evEbitdaPre), "after lease payments"], ["FCF yield", pc(m.fcfYield), `dividend ${pc(m.divYield)}`]], y + 3) + 6.4;
        y = para(isNum(r.impliedGrowth) ? `What the price implies: with every other base-case input unchanged, ${rs(r.price)} needs ${pc(r.impliedGrowth)} revenue growth a year for five years (base case: ${pc(vp.s.scen.base.g1)})` +
          `${isNum(r.impliedMargin) ? `, or a ${pc(r.impliedMargin)} cash EBITDA margin by year 5 (base case: ${pc(vp.s.scen.base.mT)})` : ""}.` : "The base case cannot reach the share price by changing growth alone.", M, y, CW, { size: 8.6, style: "bold" }) + 4;
      }
      const peers = (vp.s.peers || []).filter((p) => p && p.name);
      if (peers.length) {
        if (y > H - 50) y = newPage("Sensitivity and market");
        h3("Peers", M, y);
        const pe = r.peers.pe, ev = r.peers.ev;
        TABLE({ startY: y + 3, head: [T2([["Company", "P/E", "EV/EBITDA"]])[0]],
          body: T2(peers.map((p) => [p.name, xx(p.pe), xx(p.ev_ebitda)]).concat([["Median", xx(pe.med), xx(ev.med)], ["Implied value per share at the median", pe.n ? rs(pe.mid) : "–", ev.n ? rs(ev.mid) : "–"]])),
          columnStyles: { 0: { cellWidth: 90 }, 1: { halign: "right" }, 2: { halign: "right" } },
          didParseCell: (d) => { if (d.section === "head" && d.column.index > 0) d.cell.styles.halign = "right"; if (d.section === "body" && d.row.index >= peers.length) d.cell.styles.fontStyle = "bold"; } });
      }
    }

    // ================================================================ appendix: statements
    y = newPage("Financial statements");
    y = h1(`Financial statements, ${c.basis} (₹ crore)`, y) + 5;
    const secs = Object.entries(ERX.STATEMENT_ROWS), parts = [secs.slice(0, -1), secs.slice(-1)];
    parts.forEach((part, pi) => {
    const body = [];
    for (const [sec, list] of part) {
      body.push([{ content: T(sec), colSpan: Y.length + 1, styles: { fontStyle: "bold", textColor: rgb(C.NAVY), fillColor: rgb(C.MID) } }]);
      for (const [label, key] of list) {
        if (!c.P.rows[key]) continue;
        body.push([T(label.replace(" (₹, not scaled)", " (₹)")), ...Y.map((yy) => { const v = gv(key, yy); return isNum(v) ? (key === "eps_basic_diluted" ? v.toFixed(2) : key === "shares_basic_nos" ? nIN0.format(v) : F.cr(v)) : "–"; })]);
      }
    }
    y = TABLE({ startY: y, pageBreak: pi ? "avoid" : "auto", head: [T2([["", ...Y]])[0]], body, styles: { font: FN, fontSize: 6.9, cellPadding: { top: 0.9, bottom: 0.9, left: 1.4, right: 1.4 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.12 } },
      columnStyles: Object.fromEntries([[0, { cellWidth: 64 }], ...Y.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" },
      didParseCell: (d) => { if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left"; } }) + 6;
    });

    // ================================================================ appendix: method and sources
    y = newPage("Method and sources");
    y = h1("Method and sources", y) + 6;
    const method = [
      ["Data", `Figures are read from the financial statement pages of ${files.length ? files.join(", ") : "the uploaded reports"}. Each value keeps its page and printed line (see the workbook's Sources and checks sheet).`],
      ["Checks", "Balance sheets must balance, cash flows must reconcile to the change in cash, profit must tie between statements, and restated comparatives are flagged."],
      ["Decisions", `Choices such as the primary basis and how to treat exceptional items are made by written rules (${result.policy.version}); anything outside the rules waits for a person.`],
      ["Valuation", "Free cash flow to the firm after lease payments, ten years, three cases with probabilities. Terminal growth stays below long-run nominal GDP and the WACC; the terminal value uses the value-driver formula so growth must earn a return."],
      ["Market inputs", `Risk-free rate, equity risk premium, credit spread and GDP growth are reference values (${ER.RULES.MARKET.as_of}) with their sources; beta defaults to 1.00. The share price and peers are entered by the user. Nothing is fetched live.`],
      ["Limits", "Banks, insurers and holding companies need other methods (residual income, embedded value, sum of the parts). The model reads published statements only: segment data, guidance and notes to accounts are not used."],
    ];
    for (const [k, t] of method) {
      stroke(C.RULE, 0.2); doc.line(M, y, W - M, y);
      text(k, M, y + 5.4, { style: "bold", size: 8.8 });
      y = para(t, M + 34, y + 5.4, CW - 34, { size: 8.6 }) - 0.6;
    }
    stroke(C.NAVY, 0.5); doc.line(M, y, W - M, y);
    para("This report is produced automatically from published financial statements and the assumptions shown. It is a model, not investment advice or a recommendation to buy or sell any security. Check the source pages and market inputs before relying on it.",
      M, y + 6, CW, { size: 7.6, color: C.GREY });

    // ---------------- page furniture
    const n = doc.getNumberOfPages(), first = {}, SHORT = { "Sensitivity and market": "Market", "Financial statements": "Statements", "Method and sources": "Method" };
    for (let i = 1; i <= n; i++) if (sections[i] && !first[sections[i]]) first[sections[i]] = i;
    const small = company.length > 60 ? company.slice(0, 57) + "…" : company;
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      const edge = i > 1 ? BAND : BAND1;
      if (i > 1) {
        fill(C.NAVY); doc.rect(0, 0, W, BAND, "F");
        text(small, M, 12.4, { size: 15, big: true, color: "FFFFFF" });
        text("Equity Research Desk", W - M, 12.2, { size: 8, color: C.PALE, align: "right" });
      }
      let tx = M;
      for (const [name, page] of Object.entries(first)) {
        const on = sections[i] === name, lab = SHORT[name] || name, tw = width(lab, { size: 8, style: "bold" }) + 7;
        fill(on ? "FFFFFF" : C.LIFT);
        doc.roundedRect(tx, edge - TABH, tw, TABH - 2, 1.2, 1.2, "F"); doc.rect(tx, edge - TABH + 2, tw, TABH - 2 + (on ? 0.2 : 0), "F");
        text(lab, tx + 3.5, edge - 2.7, { size: 8, style: on ? "bold" : "normal", color: on ? C.NAVY : "FFFFFF" });
        if (!on) doc.link(tx, edge - TABH, tw, TABH, { pageNumber: page });
        tx += tw + 0.9;
      }
      text("Equity Research Desk. Model output on stated assumptions, not investment advice.", M, H - 9, { size: 6.8, color: C.GREY });
      text(`${i} of ${n}`, W - M, H - 9, { size: 6.8, color: C.GREY, align: "right" });
    }
    return doc.output("arraybuffer");
  }

  ERX.buildPdf = buildPdf;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildPdf };
})(typeof window !== "undefined" ? window : globalThis);
