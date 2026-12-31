/* Equity Research Desk: PDF research report (jsPDF 2.5 + jspdf-autotable 3.8). Needs engine.js and exports.js.
 * buildPdf(result, {jsPDF, fonts, company, files, valuation}) -> ArrayBuffer
 * fonts: window.ERD_PDF_FONTS from pdf-font.js (Schibsted Grotesk with the rupee sign). Without it the report falls back to Helvetica and "Rs".
 * The look is the website's: white pages, one plain typeface, soft rounded panels, blue for what matters, yellow for the latest figure.
 */
(function (root) {
  "use strict";
  const ER = root.ER || (typeof require !== "undefined" ? require("./engine.js") : null);
  const ERX = root.ERX || (typeof require !== "undefined" ? require("./exports.js") : null);
  const isNum = ER.isNum, { C, F } = ERX;
  const { pc, rs, xx, signPct, cap1, nIN0, nCr, today } = F;

  const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  const ascii = (s) => String(s).replace(/₹/g, "Rs ").replace(/[−–—]/g, "-").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[·•]/g, "-").replace(/×/g, "x").replace(/→/g, "to").replace(/[^\x20-\x7E\n]/g, "");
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

  function buildPdf(result, { jsPDF, fonts, company, files = [], valuation }) {
    const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
    const FONTS = fonts || root.ERD_PDF_FONTS;
    let FN = "helvetica", T = ascii;
    if (FONTS && FONTS.r) {
      doc.addFileToVFS("Schibsted-Regular.ttf", FONTS.r); doc.addFont("Schibsted-Regular.ttf", "Schibsted", "normal");
      doc.addFileToVFS("Schibsted-SemiBold.ttf", FONTS.b); doc.addFont("Schibsted-SemiBold.ttf", "Schibsted", "bold");
      FN = "Schibsted"; T = (s) => uni(String(s).replace(/ & /g, " and "));
    }
    doc.setProperties({ title: `${company}: equity research report`, subject: "Equity research", creator: "Equity Research Desk" });
    const W = 210, H = 297, M = 16, CW = W - 2 * M, GAP = 4, R = 4.6;
    const HEAD = 24.6, HEAD1 = 61; // where the page header ends: later pages, and the first
    const c = ERX.context(result), q = ERX.quality(result), obs = ERX.observations(c), vp = ERX.valuationPack(result, valuation);
    const Y = c.years, y1 = c.y1;
    const gv = (k, y) => ERX.gv(c, k, y), rv = (k, y) => ERX.rv(c, k, y);
    const z0 = (v) => (isNum(v) ? v : 0);
    const cashMargin = (y) => (z0(gv("d_ebitda", y)) + z0(gv("lease_principal_paid", y)) + z0(gv("lease_interest_paid", y))) / gv("revenue_from_operations", y);

    // ---------------- primitives
    const font = (style = "normal", size = 9, color = C.INK) => {
      doc.setFont(FN, style);
      doc.setFontSize(size);
      doc.setTextColor(...(Array.isArray(color) ? color : rgb(color)));
    };
    const text = (s, x, y, o = {}) => { font(o.style, o.size, o.color); doc.text(T(s), x, y, { align: o.align || "left" }); };
    const width = (s, o = {}) => { font(o.style, o.size, o.color); return doc.getTextWidth(T(s)); };
    // headings and figures: semibold, set tighter the larger they are, as on the website
    const track = (size) => -Math.min(0.048, 0.012 + size * 0.0011) * size * 0.3528;
    const bigW = (s, size) => width(s, { size, style: "bold" }) + track(size) * (T(s).length - 1);
    const big = (s, x, y, size, o = {}) => {
      const w = bigW(s, size);
      font("bold", size, o.color);
      doc.text(T(s), o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x, y, { charSpace: track(size) });
      return w;
    };
    const fitBig = (s, max, size, min) => { while (size > min && bigW(s, size) > max) size -= 0.5; return size; };
    const para = (s, x, y, w, o = {}) => {
      font(o.style, o.size || 9, o.color);
      const lines = doc.splitTextToSize(T(s), w), lh = ((o.size || 9) * 0.3528) * (o.lh || 1.45);
      lines.forEach((ln, i) => doc.text(ln, x, y + i * lh));
      return y + lines.length * lh;
    };
    const fill = (hex) => doc.setFillColor(...rgb(hex));
    const stroke = (hex, w = 0.2) => { doc.setDrawColor(...rgb(hex)); doc.setLineWidth(w); };
    const panel = (x, y, w, h, color = C.MIST, r = R) => { fill(color); doc.roundedRect(x, y, w, h, Math.min(r, w / 2, h / 2), Math.min(r, w / 2, h / 2), "F"); };
    const inside = (x, y, w, h, r, draw) => { // draw within rounded corners
      doc.saveGraphicsState();
      doc.roundedRect(x, y, w, h, r, r, null); doc.clip(); doc.discardPath();
      draw();
      doc.restoreGraphicsState();
    };
    const sections = {};
    let section = "Summary";
    const newPage = (name) => { doc.addPage(); section = name; sections[doc.getNumberOfPages()] = name; return HEAD + 17; };
    sections[1] = "Summary";
    const h1 = (s, y, size = 23) => {
      font("bold", size, C.INK);
      const cs = track(size), lines = doc.splitTextToSize(T(s), CW * 1.06);
      lines.forEach((ln, i) => doc.text(ln, M, y + i * size * 0.39, { charSpace: cs }));
      return y + (lines.length - 1) * size * 0.39;
    };
    const h3 = (s, x, y) => text(s, x, y, { style: "bold", size: 10 });
    const rule = (x, y, w, color = C.RULE) => { stroke(color, 0.2); doc.line(x, y, x + w, y); };

    const TABLE = (opts) => {
      const { styles, headStyles, ...rest } = opts;
      doc.autoTable({
        theme: "plain",
        styles: { font: FN, fontSize: 7.8, textColor: rgb(C.INK), cellPadding: { top: 1.35, bottom: 1.35, left: 1.4, right: 1.4 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.16 }, overflow: "linebreak", ...(styles || {}) },
        headStyles: { textColor: rgb(C.GREY), fontStyle: "normal", lineColor: rgb(C.LIGHT), lineWidth: { bottom: 0.3 }, ...(headStyles || {}) },
        margin: { left: M, right: M, top: HEAD + 9, bottom: 17 },
        didDrawPage: () => { const p = doc.getCurrentPageInfo().pageNumber; if (!sections[p]) sections[p] = section; },
        ...rest,
      });
      return doc.lastAutoTable.finalY;
    };
    const T2 = (rows) => rows.map((r) => r.map((v) => (typeof v === "string" ? T(v) : v && typeof v === "object" && typeof v.content === "string" ? { ...v, content: T(v.content) } : v)));

    // ---------------- pictures
    /** A bar with rounded corners at its far end. */
    const bar = (x, w, y0, y1v, color) => {
      const h = Math.abs(y1v - y0), top = Math.min(y0, y1v), r = Math.min(1.1, w / 3, h / 2);
      fill(color);
      if (h < 0.5) { doc.rect(x, top, w, Math.max(0.25, h), "F"); return; }
      doc.roundedRect(x, top, w, h, r, r, "F");
      doc.rect(x, y1v < y0 ? y0 - h / 2 : y0, w, h / 2, "F");
    };
    /** One small bar a year, the latest in yellow. */
    const spark = (values, right, base, onBlue) => {
      const v = values.filter(isNum), n = values.length, h = 8, gap = 0.75, w = Math.min(2.3, (17 - gap * (n - 1)) / n);
      if (v.length < 2) return;
      const lo = Math.min(0, ...v), hi = Math.max(0, ...v), yy = (x) => base - ((x - lo) / (hi - lo || 1)) * h;
      values.forEach((x, i) => { if (isNum(x)) bar(right - (n - i) * (w + gap) + gap, w, yy(0), yy(x), i === n - 1 ? C.SUN : onBlue ? "6F8FB8" : C.S2); });
    };
    /** Dots, one a check: blue passes, yellow to watch, coral flagged. */
    const dots = (x, y, r = 1.5) => {
      const col = { pass: C.BLUE, watch: C.SUN, flag: C.CORAL, na: C.RULE };
      ["pass", "watch", "flag", "na"].flatMap((s) => Array(q[s]).fill(s)).forEach((s, i) => { fill(col[s]); doc.circle(x + r + i * r * 2.75, y, r, "F"); });
    };
    const legend = (items, x, y) => { let lx = x; items.forEach(([color, name]) => { fill(color); doc.roundedRect(lx, y - 2.3, 2.7, 2.7, 0.8, 0.8, "F"); text(name, lx + 3.9, y, { size: 7.2, color: C.GREY }); lx += 8.4 + width(name, { size: 7.2 }); }); };
    const pickLine = (n) => ({ 1: [C.S1], 2: [C.S1, C.S3] })[n] || [C.S1, C.LINE2, C.S3];

    /** A chart in its own soft panel. Bars: the light bar is the whole, the blue bar in front is the part of it that is left. */
    function vchart({ x, y, w, h, title, sub, cats, series, kind, fmt }) {
      panel(x, y, w, h);
      const p = 5, colors = kind === "bar" ? [C.S2, C.S1] : pickLine(series.length);
      h3(title, x + p, y + 8);
      if (sub) text(sub, x + w - p, y + 8, { size: 7.2, color: C.GREY, align: "right" });
      legend(series.map((s, i) => [colors[i], s.name]), x + p, y + 13.4);
      const vals = series.flatMap((s) => s.values).filter(isNum);
      if (!vals.length) { text("Not enough data", x + p, y + 24, { size: 8, color: C.GREY }); return; }
      const n = cats.length, lo0 = Math.min(0, ...vals), hi0 = Math.max(0, ...vals);
      const left = x + p + (kind === "line" ? 9 : 0), right = x + w - p - (kind === "line" ? 11 : 0), bottom = y + h - 9 - (kind === "bar" && lo0 < 0 ? 3 : 0), top = y + (kind === "bar" ? 22 : 19);
      const ticks = niceTicks(lo0, hi0, 3), lo = kind === "bar" ? lo0 : ticks[0], hi = kind === "bar" ? hi0 || 1 : ticks[ticks.length - 1];
      const yy = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top), band = (right - left) / n;
      if (kind === "line") {
        const st = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
        ticks.forEach((t) => { stroke(C.RULE, 0.18); doc.line(left, yy(t), right, yy(t)); text(fmt(t, st), left - 1.6, yy(t) + 0.9, { size: 6.6, color: C.GREY, align: "right" }); });
      } else if (lo < 0) { stroke(C.LIGHT, 0.3); doc.line(left, yy(0), right, yy(0)); }
      cats.forEach((cat, i) => text(String(cat).replace("FY20", "FY"), left + band * (i + 0.5), y + h - 4.2, { size: 6.8, color: C.GREY, align: "center" }));
      if (kind === "bar") {
        const bw = Math.min(band * 0.76, 13), size = band < 11 ? 6.4 : 7;
        cats.forEach((_, i) => {
          const bx = left + band * i + (band - bw) / 2, y0 = yy(0);
          series.map((s, j) => [s.values[i], j]).filter(([v]) => isNum(v)).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).forEach(([v, j], k) => {
            const y1v = yy(v), tall = Math.abs(y1v - y0), t = F.num(v);
            bar(bx, bw, y0, y1v, colors[j]);
            if (!k || (v < 0 && series.every((s2, m) => m === j || !(s2.values[i] < 0)))) text(t, bx + bw / 2, v < 0 ? y1v + 3.2 : y1v - 1.5, { size, style: "bold", align: "center" });
            else if (tall > 3.3 && width(t, { size, style: "bold" }) < bw - 0.6) text(t, bx + bw / 2, v < 0 ? y1v - 1.1 : y1v + (tall > 4.4 ? 3.3 : 2.7), { size, style: "bold", color: j ? "FFFFFF" : C.INK, align: "center" });
          });
        });
        return;
      }
      const ends = [];
      series.forEach((s, j) => {
        stroke(colors[j], 0.7);
        let prev = null;
        s.values.forEach((v, i) => {
          if (!isNum(v)) { prev = null; return; }
          const px = left + band * (i + 0.5), py = yy(v);
          if (prev) doc.line(prev[0], prev[1], px, py);
          prev = [px, py];
        });
        s.values.forEach((v, i) => { if (isNum(v)) { fill(colors[j]); stroke(C.MIST, 0.4); doc.circle(left + band * (i + 0.5), yy(v), 1.05, "FD"); } });
        const li = s.values.map(isNum).lastIndexOf(true);
        if (li >= 0) ends.push({ x: left + band * (li + 0.5) + 2.2, y: yy(s.values[li]) + 0.9, t: fmt(s.values[li]) });
      });
      ends.sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 3.2) ends[i].y = ends[i - 1].y + 3.2;
      ends.forEach((e) => text(e.t, e.x, e.y, { size: 7, style: "bold" }));
    }

    /** Horizontal valuation ranges in a panel, with the share price as a line and the weighted value as a yellow dot. */
    function football({ x, y, w, rows, price }) {
      const p = 6, rowH = rows.length > 3 ? 6.6 : 8.6, h = 31 + rows.length * rowH, labelW = 50, plotX = x + p + labelW, plotW = w - 2 * p - labelW - 12;
      const vals = rows.flatMap((r) => [r.lo, r.hi, ...(r.marks || []).map((m) => m[1])]).concat(price ? [price] : []).filter(isNum);
      if (!vals.length) return y;
      panel(x, y, w, h);
      h3("Valuation range, ₹ per share", x + p, y + 8.4);
      const col = { dcf: C.S1, sens: C.S2, pe: C.S3, ev: C.LINE2, "52w": C.LIGHT }, peers = rows.some((r) => r.key === "pe" || r.key === "ev");
      legend([[C.S1, "DCF, worst to best"], [C.S2, "Base case, WACC ±1 pp, growth ±0.5 pp"], ...(peers ? [[C.S3, "Peers"]] : [])], x + p, y + 13.8);
      const mark = (mx, my, k) => { fill(C.SUN); stroke(C.INK, 0.55); doc.circle(mx, my, k, "FD"); };
      let lx = x + p + [["DCF, worst to best"], ["Base case, WACC ±1 pp, growth ±0.5 pp"], ...(peers ? [["Peers"]] : [])].reduce((a, [t]) => a + 8.4 + width(t, { size: 7.2 }), 0);
      mark(lx + 1.4, y + 12.9, 1.3); text("Weighted", lx + 4.2, y + 13.8, { size: 7.2, color: C.GREY });
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = (hi - lo) * 0.08 || hi * 0.1, ticks = niceTicks(Math.max(0, lo - pad), hi + pad, 5);
      lo = ticks[0]; hi = ticks[ticks.length - 1];
      const sx = (v) => plotX + ((v - lo) / (hi - lo)) * plotW, top = y + 22, bottom = top + rows.length * rowH;
      ticks.forEach((t) => { stroke(C.RULE, 0.18); doc.line(sx(t), top - 1, sx(t), bottom); text(rs(t), sx(t), bottom + 4.2, { size: 6.8, color: C.GREY, align: "center" }); });
      if (price) {
        stroke(C.INK, 0.5); doc.setLineDashPattern([0.9, 0.9], 0); doc.line(sx(price), top - 1.6, sx(price), bottom); doc.setLineDashPattern([], 0);
        text(`Price ${rs(price)}`, sx(price), top - 2.8, { size: 7.2, style: "bold", align: "center" });
      }
      rows.forEach((r, i) => {
        const cy = top + i * rowH + rowH / 2;
        text(r.label, x + p, cy + 1.1, { size: 7.8 });
        if (!isNum(r.lo) || !isNum(r.hi)) return;
        const bw = Math.max(1.2, sx(r.hi) - sx(r.lo)), wl = width(rs(r.lo), { size: 6.8 }), wh = width(rs(r.hi), { size: 6.8 });
        fill(C.MIST); doc.rect(sx(r.lo) - wl - 2, cy - 1.9, wl + 1.6, 3.8, "F"); doc.rect(sx(r.lo) + bw + 0.4, cy - 1.9, wh + 1.6, 3.8, "F");
        fill(col[r.key] || C.LIGHT); doc.roundedRect(sx(r.lo), cy - 2.3, bw, 4.6, Math.min(1.5, bw / 2), Math.min(1.5, bw / 2), "F");
        text(rs(r.lo), sx(r.lo) - 1.3, cy + 1.1, { size: 6.8, align: "right" });
        text(rs(r.hi), sx(r.lo) + bw + 1.3, cy + 1.1, { size: 6.8 });
        (r.marks || []).forEach(([name, v]) => {
          if (!isNum(v)) return;
          if (name === "Weighted") mark(sx(v), cy, 1.6);
          else { stroke("FFFFFF", 0.7); doc.line(sx(v), cy - 2.3, sx(v), cy + 2.3); }
        });
      });
      return y + h;
    }

    /** Value grid: the deeper the blue, the higher the value; the base case is the blue cell. */
    function heat({ x, y, w, title, rowHead, colHead, rows, cols, grid, mid }) {
      const p = 4.6, ch = 7.4, tw = w - 2 * p, hw = 15.5, cw = (tw - hw) / cols.length, h = 13 + 12.6 + ch * rows.length + p, tx = x + p, ty = y + 13;
      panel(x, y, w, h);
      h3(title, x + p, y + 8.2);
      panel(tx, ty, tw, h - 13 - p, "FFFFFF", 2.6);
      text(colHead, tx + hw + (tw - hw) / 2, ty + 5, { size: 7, color: C.GREY, align: "center" });
      text(rowHead, tx + 2.6, ty + 10.2, { size: 7, color: C.GREY });
      cols.forEach((v, j) => text(pc(v), tx + hw + cw * (j + 0.5), ty + 10.2, { size: 7.2, style: "bold", align: "center" }));
      inside(tx, ty, tw, h - 13 - p, 2.6, () => rows.forEach((_, i) => cols.forEach((__, j) => {
        const v = grid[i][j], base = i === 2 && j === 2;
        fill(base ? C.BLUE : isNum(v) ? ERX.shade(v, mid) : "FFFFFF"); doc.rect(tx + hw + cw * j, ty + 12.6 + ch * i, cw + 0.02, ch + 0.02, "F");
      })));
      rows.forEach((rv0, i) => {
        const ry = ty + 12.6 + ch * i;
        rule(tx, ry, tw, "EDF1F7");
        text(pc(rv0), tx + 2.6, ry + ch / 2 + 1.1, { size: 7.2, style: "bold" });
        cols.forEach((_, j) => { const v = grid[i][j]; text(isNum(v) ? rs(v) : "–", tx + hw + cw * (j + 0.5), ry + ch / 2 + 1.1, { size: 7.2, align: "center", style: "bold", color: i === 2 && j === 2 ? "FFFFFF" : C.INK }); });
      });
      return y + h;
    }

    /** Headline figures, one panel each. items: [label, value, note, tone, values over time] */
    function tiles(items, y, h = 29, first = C.MIST) {
      const tw = (CW - GAP * (items.length - 1)) / items.length;
      items.forEach(([label, value, note, tn, hist], i) => {
        const x = M + i * (tw + GAP);
        panel(x, y, tw, h, i ? C.MIST : first);
        text(label, x + 4.4, y + 7, { size: 7.8 });
        big(value, x + 4.4, y + 15.4, fitBig(value, tw - 8, 21, 9));
        if (note) text(note, x + 4.4, y + h - 4.6, { size: 7, color: tn === "good" ? C.OK : tn === "bad" ? C.BAD : first !== C.MIST && !i ? C.INK : C.GREY, style: tn ? "bold" : "normal" });
        if (hist) spark(hist, x + tw - 4.4, y + h - 4.6);
      });
      return y + h;
    }
    const tone = (d, goodUp = true, eps = 0.0005) => (isNum(d) ? (Math.abs(d) < eps ? undefined : (goodUp ? d >= 0 : d <= 0) ? "good" : "bad") : undefined);

    // ================================================================ page 1: summary
    let y = HEAD1 + 8;
    {
      text("Equity Research Desk", M, 13, { size: 9.4, style: "bold" });
      text(`Prepared ${today()}`, W - M, 13, { size: 8.2, color: C.GREY, align: "right" });
      big(company, M, 32.5, fitBig(company, CW, 46, 11));
      const pk1 = obs.peak, m1 = rv("EBITDA margin", y1);
      let find = `${ERX.growthPhrase(c)}.${isNum(m1) ? ` EBITDA margin ${pc(m1)}${pk1 && pk1[0] !== y1 ? ` vs a ${pc(pk1[1])} peak` : ""}.` : ""}`, fs = 12.4;
      while (fs > 8 && width(find, { size: fs }) > CW) fs -= 0.4;
      text(find, M, 41, { size: fs, color: C.GREY });
      let meta = `${cap1(c.basis)} statements, ${c.y0} to ${y1}, in ₹ crore.${files.length ? ` Read from ${files.join(", ")}.` : ""}`;
      while (meta.length > 60 && width(meta, { size: 7.8 }) > CW) meta = meta.slice(0, -5).replace(/[\s,.]*$/, "") + "…";
      text(meta, M, 47, { size: 7.8, color: C.GREY });
    }
    const r = vp ? vp.res : null;
    if (vp && isNum(r.weighted)) {
      const vh = 36, nw = 62, keys = vp.keys, kw = (CW - nw - GAP * keys.length) / keys.length, b = r.scen.base && r.scen.base.ok ? r.scen.base.inputs : null;
      panel(M, y, nw, vh, C.BLUE);
      text("Weighted value of one share", M + 5, y + 8, { size: 8.4, color: "FFFFFF" });
      big(rs(r.weighted), M + 5, y + 22.4, fitBig(rs(r.weighted), nw - 10, 38, 16), { color: "FFFFFF" });
      text(r.price ? `${signPct(r.weightedUpside, 0)} vs ${rs(r.price)}${vp.mk.price_date ? ` (${vp.mk.price_date})` : " share price"}` : "No share price entered", M + 5, y + vh - 5, { size: 8, style: "bold", color: "FFFFFF" });
      keys.forEach((k, i) => {
        const x = M + nw + GAP + i * (kw + GAP), d = r.scen[k], sc = vp.s.scen[k];
        panel(x, y, kw, vh);
        text(sc.label, x + 4.4, y + 8, { size: 8.6, style: "bold" });
        text(pc(sc.prob, 0), x + kw - 4.4, y + 8, { size: 7.6, color: C.GREY, align: "right" });
        big(d.ok ? rs(d.perShare) : "–", x + 4.4, y + 20.6, d.ok ? fitBig(rs(d.perShare), kw - 8, 22, 10) : 20);
        if (r.price && d.ok) text(`${signPct(d.upside, 0)} vs price`, x + 4.4, y + vh - 5, { size: 7.6, style: "bold", color: d.upside >= 0 ? C.OK : C.BAD });
      });
      y += vh;
      if (b) { text(`Base case: WACC ${pc(b.wacc)}, revenue growth ${pc(b.g1)} for five years fading to ${pc(b.gT)}, cash EBITDA margin ${pc(b.mT)} by year 5, after lease payments.`, M, y + 5.4, { size: 7.4, color: C.GREY }); y += 5.4; }
      y = football({ x: M, y: y + 4.6, w: CW, rows: r.football, price: r.price }) + GAP;
    } else if (vp) {
      y = para(`No weighted value: ${(r.warnings || []).join(" ")} ${Object.values(r.scen).flatMap((d) => d.errors || []).join(" ")}`, M, y + 4, CW, { size: 9, color: C.BAD }) + 6;
    }
    const kp = ERX.kpis(c);
    const dRev = rv("Revenue growth", y1), dM = rv("EBITDA margin", y1) - rv("EBITDA margin", c.yp), dRoe = rv("ROE", y1) - rv("ROE", c.yp);
    const ndx = rv("Net debt incl. leases / EBITDA", y1), ndxp = rv("Net debt incl. leases / EBITDA", c.yp);
    const since = (s) => String(s).replace(/ vs FY\d+$/, "");
    y = tiles([
      [kp[0][0], kp[0][1], since(kp[0][2]), tone(dRev), Y.map((yy) => gv("revenue_from_operations", yy))],
      ["EBITDA margin", kp[1][1], since(kp[1][2]), tone(dM), Y.map((yy) => rv("EBITDA margin", yy))],
      ["Return on equity", kp[2][1], since(kp[2][2]), tone(dRoe), Y.map((yy) => rv("ROE", yy))],
      ["Net debt / EBITDA", xx(ndx, 2), Math.abs(ndx - ndxp) < 0.005 ? "No change" : `${xx(ndxp, 2)} in ${c.yp}`, tone(ndx - ndxp, false, 0.005), Y.map((yy) => rv("Net debt incl. leases / EBITDA", yy))],
    ], y, 31) + 10.5;
    h3("What stands out", M, y);
    y += 3.4;
    ERX.takeaways(result, c, vp).forEach((t, i) => {
      if (y > H - 38) return;
      if (i) rule(M, y, CW);
      y = para(t, M, y + 4.9, CW, { size: 9 }) - 2.1;
    });
    y = Math.min(y + 6, H - 24);
    dots(M, y);
    const dw = q.total * 1.5 * 2.75 + 4;
    text(`${q.pass} checks pass, ${q.watch} to watch, ${q.flag || "none"} flagged`, M + dw, y + 1, { size: 8, style: "bold" });
    text(`${nIN0.format(q.values)} figures from ${nIN0.format(q.pages)} pages. ${q.checks} accounting checks, ${q.errors} failed${q.warnings ? `, ${q.warnings} flagged` : ""}. ${q.pending.length ? `${q.pending.length} decisions pending.` : "All decisions made."}`, M, y + 6.6, { size: 7.6, color: C.GREY });

    // ================================================================ page 2: performance
    y = newPage("Performance");
    const pk = obs.peak;
    y = h1(`${ERX.growthPhrase(c)}${pk && pk[0] !== y1 ? `; EBITDA margin below its ${pk[0]} peak` : ""}`, y) + 7;
    const half = (CW - GAP) / 2, ch2 = 66, cats = Y;
    const pctFmt = (v, st) => (st ? axPct(v, st) : `${(v * 100).toFixed(1)}%`);
    vchart({ x: M, y, w: half, h: ch2, title: "Revenue, and the EBITDA in it", sub: "₹ crore", cats, kind: "bar", series: [{ name: "Revenue", values: Y.map((yy) => gv("revenue_from_operations", yy)) }, { name: "EBITDA", values: Y.map((yy) => gv("d_ebitda", yy)) }] });
    vchart({ x: M + half + GAP, y, w: half, h: ch2, title: "Margins", sub: "% of revenue", cats, kind: "line", fmt: pctFmt,
      series: [{ name: "EBITDA", values: Y.map((yy) => rv("EBITDA margin", yy)) }, { name: "Cash EBITDA after leases", values: Y.map(cashMargin) }, { name: "Profit", values: Y.map((yy) => rv("PAT margin", yy)) }] });
    y += ch2 + GAP;
    vchart({ x: M, y, w: half, h: ch2, title: "Returns", sub: "a year", cats, kind: "line", fmt: pctFmt,
      series: [{ name: "Return on equity", values: Y.map((yy) => rv("ROE", yy)) }, { name: "ROCE, pre-tax", values: Y.map((yy) => rv("ROCE (pre-tax)", yy)) }] });
    vchart({ x: M + half + GAP, y, w: half, h: ch2, title: "Cash flow", sub: "₹ crore", cats, kind: "bar",
      series: [{ name: "From operations", values: Y.map((yy) => gv("cash_from_operations", yy)) }, { name: "Free, after leases", values: Y.map((yy) => rv("FCF after leases", yy)) }] });
    y += ch2 + 5;
    const kf = [
      ["Revenue", (yy) => nCr.format(gv("revenue_from_operations", yy))], ["Revenue growth", (yy) => pc(rv("Revenue growth", yy))],
      ["EBITDA margin (Ind AS 116)", (yy) => pc(rv("EBITDA margin", yy))], ["Cash EBITDA margin (after leases)", (yy) => pc(cashMargin(yy))],
      ["Profit for the year", (yy) => F.num(gv("profit_after_tax", yy))], ["ROE", (yy) => pc(rv("ROE", yy))], ["ROCE (pre-tax)", (yy) => pc(rv("ROCE (pre-tax)", yy))],
      ["Operating cash flow", (yy) => F.num(gv("cash_from_operations", yy))], ["Free cash flow after leases", (yy) => F.num(rv("FCF after leases", yy))],
      ["Net debt incl. leases", (yy) => F.num(rv("Net debt incl. leases", yy))], ["Receivable days", (yy) => (isNum(rv("Receivable days", yy)) ? rv("Receivable days", yy).toFixed(0) : "–")],
    ];
    const leftHead = (d) => { if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left"; };
    TABLE({ startY: y, head: [T2([["₹ crore", ...Y]])[0]], body: T2(kf.map(([l, f]) => [l, ...Y.map((yy) => f(yy))])),
      columnStyles: Object.fromEntries([[0, { cellWidth: 56 }], ...Y.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" }, didParseCell: leftHead });

    // ================================================================ page 3: quality
    y = newPage("Quality");
    y = h1(`${q.pass} of ${q.total} checks pass${q.flag ? `; ${q.flag} flagged` : ""}${q.watch ? `, ${q.watch} to watch` : ""}`, y) + 8;
    dots(M, y - 1.4, 1.9);
    y = para("Each check compares the reported numbers with a threshold from the decision rules. Watch and flag are prompts to read the notes to accounts, not verdicts.", M, y + 6.4, CW, { size: 8.4, color: C.GREY }) + 2;
    const ST = { pass: ["Pass", C.SKY], watch: ["Watch", C.SUN], flag: ["Flag", C.CORAL], na: ["No data", C.RULE] };
    y = TABLE({ startY: y, head: [T2([["Check", "Result", "Value", "What it measures", "Why it matters"]])[0]],
      body: T2((result.quality || []).map((x) => [x.title, "", x.value, x.detail, x.why])),
      styles: { fontSize: 7.4, cellPadding: { top: 1.12, bottom: 1.12, left: 1.4, right: 1.4 } },
      columnStyles: { 0: { cellWidth: 31, fontStyle: "bold" }, 1: { cellWidth: 17 }, 2: { cellWidth: 23, fontStyle: "bold" }, 3: { cellWidth: 51 }, 4: { cellWidth: 56, textColor: rgb(C.GREY) } },
      didDrawCell: (d) => {
        if (d.section !== "body" || d.column.index !== 1) return;
        const [t, col] = ST[(result.quality || [])[d.row.index].status], w = width(t, { size: 7.2, style: "bold" }) + 4.6;
        panel(d.cell.x + 0.6, d.cell.y + 0.7, w, 4.4, col, 2.2);
        text(t, d.cell.x + 2.9, d.cell.y + 3.8, { size: 7.2, style: "bold" });
      } }) + 10;
    if (y > H - 66) y = newPage("Quality");
    h3("Data checks and decisions", M, y);
    y = para(`${nIN0.format(q.values)} figures were read from ${nIN0.format(q.pages)} pages. ${q.checks} checks ran (balance sheet, cash flow, profit, cross-statement and file against file); ${q.errors} failed${q.warnings ? ` and ${q.warnings} were flagged for a look` : ""}. ` +
      `${result.items.length} items needed a decision: ${result.items.filter((i) => i.status === "Auto-approved").length} were settled by the rules (${result.policy.version})${q.pending.length ? `, ${q.pending.length} still need a person` : ""}.`, M, y + 5.4, CW, { size: 8.4, color: C.GREY }) + 2;
    if (result.items.length) TABLE({ startY: y, head: [T2([["Item", "Decision", "Status"]])[0]],
      body: T2(result.items.slice(0, 14).map((i) => [i.item, i.decision || "", i.status]).concat(result.items.length > 14 ? [[`and ${result.items.length - 14} more (see the workbook)`, "", ""]] : [])),
      columnStyles: { 0: { cellWidth: 92 }, 1: { cellWidth: 52, fontStyle: "bold" }, 2: { cellWidth: 34 } } });

    // ================================================================ page 4: valuation
    if (vp) {
      y = newPage("Valuation");
      const keys = vp.keys, sc = vp.s.scen;
      y = h1(isNum(r.weighted) ? `${rs(r.low)} to ${rs(r.high)} a share; weighted ${rs(r.weighted)}` : "DCF valuation", y) + 7;
      y = para("Ten years of free cash flow after lease payments. Years 1–5 grow at each case's rate, with new sales paid for at the company's own sales-to-capital ratio; years 6–10 fade to terminal growth; the cash EBITDA margin moves to its target by year 5. " +
        "The terminal value charges for the investment growth needs: NOPAT × (1 − g / return on new capital) / (WACC − g). Cash flows are discounted mid-year.", M, y, CW, { size: 8.2, color: C.GREY }) + 1;
      const pick = (k, f) => (r.scen[k] && r.scen[k].ok ? f(r.scen[k], sc[k], r.scen[k].inputs) : "–");
      const rowsA = [
        ["Probability", (k) => pc(sc[k].prob, 0)], ["Revenue growth, years 1–5", (k) => pc(sc[k].g1)], ["Terminal growth", (k) => pc(sc[k].gT)],
        ["Cash EBITDA margin by year 5", (k) => pc(sc[k].mT)], ["New sales per ₹1 of new capital", (k) => `₹${sc[k].s2c.toFixed(2)}`], ["Working capital, % of revenue change", (k) => pc(sc[k].nwc)],
        ["WACC", (k) => pick(k, (d, s, i) => pc(i.wacc))], ["Return on new capital", (k) => pick(k, (d, s, i) => pc(i.ronic))],
        ["Enterprise value, ₹ cr", (k) => pick(k, (d) => F.num(d.ev))], ["Equity value, ₹ cr", (k) => pick(k, (d) => F.num(d.equity))],
        ["Value per share", (k) => pick(k, (d) => rs(d.perShare))], ["Share of value from terminal value", (k) => pick(k, (d) => pc(d.tvShare, 0))],
        ["Implied exit multiple (TV / cash EBITDA)", (k) => pick(k, (d) => xx(d.exitMultiple))],
        ...(r.price ? [["Upside / (downside) vs price", (k) => pick(k, (d) => signPct(d.upside, 0))]] : []),
      ];
      y = TABLE({ startY: y, head: [T2([["", ...keys.map((k) => sc[k].label)]])[0]], body: T2(rowsA.map(([l, f]) => [l, ...keys.map(f)])),
        styles: { cellPadding: { top: 1.1, bottom: 1.1, left: 1.4, right: 1.4 } },
        columnStyles: Object.fromEntries([[0, { cellWidth: 70 }], ...keys.map((k, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right", fontStyle: "bold", textColor: rgb(C.INK) },
        didParseCell: (d) => {
          leftHead(d);
          if (d.section === "body" && rowsA[d.row.index][0] === "Value per share") { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = rgb(C.SKY); }
        } }) + 8;
      const bs = r.scen.base;
      if (bs && bs.ok) {
        h3("Base case cash flows, ₹ crore", M, y);
        const rowsB = [["Revenue", (x) => F.num(x.rev)], ["Growth", (x) => pc(x.g)], ["Cash EBITDA", (x) => F.num(x.ebitda)], ["Margin", (x) => pc(x.m)],
          ["NOPAT", (x) => F.num(x.nopat)], ["Capex", (x) => F.num(x.capex)], ["Working capital", (x) => F.num(x.dnwc)],
          ["Free cash flow", (x) => F.num(x.fcff)], ["Present value", (x) => F.num(x.pv * bs.adj)]];
        y = TABLE({ startY: y + 2, head: [T2([["", ...bs.rows.map((x) => x.year.replace("FY20", "FY"))]])[0]], body: T2(rowsB.map(([l, f]) => [l, ...bs.rows.map(f)])),
          styles: { font: FN, fontSize: 7, textColor: rgb(C.INK), cellPadding: { top: 1, bottom: 1, left: 1.2, right: 1.2 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.15 } },
          columnStyles: Object.fromEntries([[0, { cellWidth: 28 }], ...bs.rows.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" },
          didParseCell: (d) => { leftHead(d); if (d.section === "body" && d.row.index === 7) d.cell.styles.fontStyle = "bold"; } }) + 5.6;
        // parts are rounded so that the line adds up, as on the page
        const f = vp.f, dp = F.crDp(), RD = (v) => +(+v).toFixed(dp), eq = RD(bs.equityRaw), nc = RD(f.netCash), mi = RD(f.nci || 0), ten = RD(bs.sumPV * bs.adj), late = RD(eq - nc + mi - ten);
        y = para(`From the business to one share: ${F.rsCr(ten)} from years 1–10, plus ${F.rsCr(late)} from after year 10, makes the business worth ${F.rsCr(RD(ten + late))}. ${nc >= 0 ? "Add net cash of" : "Take away net debt of"} ${F.rsCr(Math.abs(nc))}${mi ? ` and take away minority interest of ${F.rsCr(mi)}` : ""} for equity of ${F.rsCr(eq)}, ` +
          `then divide by ${f.shares >= 0.1 ? `${f.shares.toFixed(2)} crore` : (f.shares * 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} shares: ${rs(bs.perShareYearEnd)} a share${r.carry.days ? ` on ${r.carry.from}. Carried ${r.carry.days} days to the price date at the ${pc(r.cc.ke)} cost of equity, that is ${rs(bs.perShare)} on ${r.carry.to}` : ""}. Cash is counted mid-year.`, M, y, CW, { size: 8 });
        const h = Math.min(70, H - 17 - y);
        if (h > 46 && !Object.values(r.scen).some((d) => (d.warnings || []).length) && !(r.warnings || []).length) {
          vchart({ x: M, y: y + 0.6, w: CW, h, title: "Cash each year, and its present value", sub: "Base case, ₹ crore", cats: bs.rows.map((x) => x.year), kind: "bar",
            series: [{ name: "Free cash flow", values: bs.rows.map((x) => x.fcff) }, { name: "Present value", values: bs.rows.map((x) => x.pv * bs.adj) }] });
          y += h + 4;
        }
      }
      const warns = [...new Set(Object.values(r.scen).flatMap((d) => d.warnings || []).concat(r.warnings || []))];
      if (warns.length) para(`Check: ${warns.join(" ")}`, M, y + 3, CW, { size: 8, color: C.WARN, style: "bold" });

      // ============================================================ page 5: sensitivity and market
      y = newPage("Sensitivity and market");
      const wg = r.sensWG, gm = r.sensGM;
      const span = wg ? wg.grid.flat().filter(isNum) : [];
      y = h1(span.length ? `${rs(Math.min(...span))} to ${rs(Math.max(...span))} as the rates move` : "Sensitivity", y) + 6;
      const mid = bs && bs.ok ? bs.perShare : 0;
      if (wg && gm) {
        const y2 = heat({ x: M, y, w: half, title: "What if the rates are wrong?", rowHead: "WACC", colHead: "Terminal growth", rows: wg.rows, cols: wg.cols, grid: wg.grid, mid });
        heat({ x: M + half + GAP, y, w: half, title: "What if growth or margin is?", rowHead: "Growth", colHead: "Cash EBITDA margin by year 5", rows: gm.rows, cols: gm.cols, grid: gm.grid, mid });
        y = y2 + 5;
        text(`Base case, ₹ per share. A deeper blue is a higher value; the blue cell is the base case, ${rs(mid)}.${r.price ? ` Share price: ${rs(r.price)}.` : ""}`, M, y, { size: 7.4, color: C.GREY });
        y += 9.6;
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
      y = TABLE({ startY: y + 2, head: [T2([["Input", "Value", "Status", "Source"]])[0]], body: T2(rowsM),
        styles: { cellPadding: { top: 1.1, bottom: 1.1, left: 1.4, right: 1.4 } },
        columnStyles: { 0: { cellWidth: 48 }, 1: { cellWidth: 22, halign: "right", fontStyle: "bold" }, 2: { cellWidth: 26 }, 3: { textColor: rgb(C.GREY) } },
        didParseCell: (d) => { if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "right"; if (d.section === "body" && d.row.index === 7) d.cell.styles.fontStyle = "bold"; } }) + 2.4;
      y = para(`Reference values as of ${M0.as_of}: check them against today's figures. ${M0.why}`, M, y + 2, CW, { size: 7.4, color: C.GREY }) + 5;
      if (r.price && r.market) {
        if (y > H - 84) y = newPage("Sensitivity and market");
        const m = r.market;
        y = tiles([["Share price", rs(r.price), mk.price_date || ""], ["Market cap", `₹${nCr.format(m.mcap)} cr`, ""], [`P/E, ${vp.f.year}`, xx(m.pe), `${vp.f.epsFrom === "profit / shares" ? "profit a share" : "annual EPS"} ${vp.f.eps < 0 ? "−" : ""}₹${Math.abs(vp.f.eps).toFixed(1)}`],
          ["EV / cash EBITDA", xx(m.evEbitdaPre), "after lease payments"], ["FCF yield", pc(m.fcfYield), `dividend ${pc(m.divYield)}`]], y, 25, C.SUN) + GAP;
        if (r.impliedGrowthStatus && r.impliedGrowthStatus !== "none") {
          const im = ERX.implied(r), parts = [[im.growth, "revenue growth a year for five years", `The base case has ${pc(vp.s.scen.base.g1)}`], ...(im.margin !== "–" ? [[im.margin, "or this cash EBITDA margin by year 5", `The base case has ${pc(vp.s.scen.base.mT)}`]] : [])];
          panel(M, y, CW, 34, C.SKY);
          h3(r.impliedGrowthStatus === "found" ? "What the price implies" : im.head, M + 5, y + 8);
          parts.forEach(([n, a, b2], i) => { const x = M + 5 + i * (CW / 2); big(n, x, y + 20.4, 29); text(a, x, y + 25.8, { size: 8.2 }); text(b2, x, y + 30, { size: 7.6, color: C.GREY }); });
          y += 34 + 5;
        } else y = para("The base case cannot reach the share price by changing growth alone.", M, y + 4, CW, { size: 8.8, style: "bold" }) + 4;
      }
      const peers = (vp.s.peers || []).filter((p) => p && p.name);
      if (peers.length) {
        if (y > H - 50) y = newPage("Sensitivity and market");
        h3("Peers", M, y + 3);
        const pe = r.peers.pe, ev = r.peers.ev;
        TABLE({ startY: y + 5, head: [T2([["Company", "P/E", "EV/EBITDA"]])[0]],
          body: T2(peers.map((p) => [p.name, xx(p.pe), xx(p.ev_ebitda)]).concat([["Median", xx(pe.med), xx(ev.med)], ["Implied value per share at the median", pe.n ? rs(pe.mid) : "–", ev.n ? rs(ev.mid) : "–"]])),
          columnStyles: { 0: { cellWidth: 90 }, 1: { halign: "right" }, 2: { halign: "right" } },
          didParseCell: (d) => { if (d.section === "head" && d.column.index > 0) d.cell.styles.halign = "right"; if (d.section === "body" && d.row.index >= peers.length) d.cell.styles.fontStyle = "bold"; } });
      }
    }

    // ================================================================ appendix: statements
    y = newPage("Financial statements");
    y = h1(`${cap1(c.basis)} statements, ₹ crore`, y) + 4;
    const secs = Object.entries(ERX.STATEMENT_ROWS), parts = [secs.slice(0, -1), secs.slice(-1)];
    parts.forEach((part, pi) => {
      const body = [];
      for (const [sec, list] of part) {
        body.push([{ content: T(sec), colSpan: Y.length + 1, styles: { fontStyle: "bold", fontSize: 9, fillColor: rgb(C.MIST), cellPadding: { top: 1.9, bottom: 1.7, left: 1.8, right: 1.4 } } }]);
        for (const [label, key] of list) {
          if (!c.P.rows[key]) continue;
          body.push([T(label.replace(" (₹, not scaled)", " (₹)")), ...Y.map((yy) => { const v = gv(key, yy); return isNum(v) ? (key === "eps_basic_diluted" ? v.toFixed(2) : key === "shares_basic_nos" ? nIN0.format(v) : F.cr(v)) : "–"; })]);
        }
      }
      y = TABLE({ startY: y, pageBreak: pi ? "avoid" : "auto", head: [T2([["", ...Y]])[0]], body, styles: { font: FN, fontSize: 7.2, textColor: rgb(C.INK), cellPadding: { top: 0.86, bottom: 0.86, left: 1.8, right: 1.4 }, lineColor: rgb(C.RULE), lineWidth: { bottom: 0.13 } },
        columnStyles: Object.fromEntries([[0, { cellWidth: 64 }], ...Y.map((_, i) => [i + 1, { halign: "right" }])]), headStyles: { halign: "right" }, didParseCell: leftHead }) + 6;
    });

    // ================================================================ appendix: method and sources
    y = newPage("Method and sources");
    y = h1("Method and sources", y) + 7;
    const method = [
      ["Data", `Figures are read from the financial statement pages of ${files.length ? files.join(", ") : "the uploaded reports"}. Each value keeps its page and printed line (see the workbook's Sources and checks sheet).`],
      ["Checks", "Balance sheets must balance, cash flows must reconcile to the change in cash, profit must tie between statements, and restated comparatives are flagged."],
      ["Decisions", `Choices such as the primary basis and how to treat exceptional items are made by written rules (${result.policy.version}); anything outside the rules waits for a person.`],
      ["Valuation", "Free cash flow to the firm after lease payments, ten years, three cases with probabilities. Growth and margins start from the company's median year. Terminal growth stays below long-run nominal GDP and the WACC; the terminal value uses the value-driver formula, so growth must earn a return. The value starts at the last year end and is carried to the date of the share price at the cost of equity; dividends paid since are not taken off."],
      ["Market inputs", `Risk-free rate, equity risk premium, credit spread and GDP growth are reference values (${ER.RULES.MARKET.as_of}) with their sources; beta defaults to 1.00. The share price and peers are entered by the user. Nothing is fetched live.`],
      ["Limits", "Banks, insurers and holding companies need other methods (residual income, embedded value, sum of the parts). The model reads published statements only: segment data, guidance and notes to accounts are not used."],
    ];
    method.forEach(([k, t], i) => {
      if (i) rule(M, y, CW);
      text(k, M, y + 6.4, { style: "bold", size: 9.4 });
      y = para(t, M + 36, y + 6.4, CW - 36, { size: 8.8, color: C.GREY }) + 0.6;
    });
    panel(M, y + 5, CW, 21);
    para("This report is produced automatically from published financial statements and the assumptions shown. It is a model, not investment advice or a recommendation to buy or sell any security. Check the source pages and market inputs before relying on it.",
      M + 5, y + 12, CW - 10, { size: 8, color: C.GREY });

    // ---------------- page furniture
    const n = doc.getNumberOfPages(), first = {}, SHORT = { "Sensitivity and market": "Market", "Financial statements": "Statements", "Method and sources": "Method" };
    for (let i = 1; i <= n; i++) if (sections[i] && !first[sections[i]]) first[sections[i]] = i;
    const small = company.length > 60 ? company.slice(0, 57) + "…" : company;
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      const end = i > 1 ? HEAD : HEAD1, th = 7.8, ty = end - th, tabs = Object.entries(first).map(([name, page]) => { const lab = SHORT[name] || name; return { name, page, lab, w: width(lab, { size: 8, style: "bold" }) + 8 }; });
      if (i > 1) {
        text(small, M, 12, { size: 10.4, style: "bold" });
        text("Equity Research Desk", W - M, 12, { size: 8.2, color: C.GREY, align: "right" });
      }
      panel(M, ty, tabs.reduce((a, t) => a + t.w, 0) + 1.8, th, C.MIST, th / 2);
      let tx = M + 0.9;
      for (const t of tabs) {
        const on = sections[i] === t.name;
        if (on) panel(tx, ty + 0.9, t.w, th - 1.8, C.INK, th / 2);
        text(t.lab, tx + t.w / 2, ty + th / 2 + 1.05, { size: 8, style: on ? "bold" : "normal", color: on ? "FFFFFF" : C.INK, align: "center" });
        if (!on) doc.link(tx, ty, t.w, th, { pageNumber: t.page });
        tx += t.w;
      }
      text("Equity Research Desk. Model output on stated assumptions, not investment advice.", M, H - 9, { size: 7, color: C.GREY });
      text(`${i} of ${n}`, W - M, H - 9, { size: 7, color: C.GREY, align: "right" });
    }
    return doc.output("arraybuffer");
  }

  ERX.buildPdf = buildPdf;
  if (typeof module !== "undefined" && module.exports) module.exports = { buildPdf };
})(typeof window !== "undefined" ? window : globalThis);
