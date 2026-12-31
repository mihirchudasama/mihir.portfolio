/* Equity Research Desk: analysis engine (no DOM).
 *
 * Pipeline: PDF text -> statement pages -> line items with page sources -> standard metrics
 * -> multi-year panel (own report first, restatements flagged) -> validation -> decisions
 * (rules.js POLICY) -> derived figures, ratios, quality scorecard, valuation.
 *
 * Browser: window.ER (needs rules.js loaded first). Node: require("./engine.js").
 */
(function (root) {
  "use strict";
  const RULES = root.ER_RULES || (typeof require !== "undefined" ? require("./rules.js") : null);

  // ------------------------------------------------------------------ numbers and units
  const SCALE = { unit: 1, thousand: 1e3, lakh: 1e5, million: 1e6, crore: 1e7, billion: 1e9 };
  const UNIT_PATTERNS = [
    [/\bin\s+crores?\b|\b(?:rs\.?|₹|inr)\s*(?:in\s+)?crores?\b|\bcr\b\.?/, "crore"],
    [/\bin\s+lakhs?\b|\blakhs?\b|\blacs?\b/, "lakh"],
    [/\bin\s+millions?\b|\b(?:rs\.?|₹|inr)\s*mn\b|\bmillions?\b/, "million"],
    [/\bin\s+billions?\b|\bbillions?\b/, "billion"],
    [/\bin\s+thousands?\b|\b'000\b|\b000s\b/, "thousand"],
    // plain rupees, only when no scale word follows
    [/\bamounts?\s+(?:are\s+)?in\s+(?:rs\.?|₹|inr|rupees)(?![\w\s.]*?(?:crore|lakh|lac|million|billion|thousand|\bmn\b|\bbn\b))|\bin\s+(?:indian\s+)?rupees\b(?![\w\s.]*?(?:crore|lakh|lac|million|billion|thousand))/, "unit"],
  ];
  const UNSCALED = new Set(["eps_basic_diluted", "shares_basic_nos"]);

  function detectUnit(text) {
    const t = text.toLowerCase();
    const found = new Set();
    for (const [re, u] of UNIT_PATTERNS) if (re.test(t)) found.add(u);
    return found.size === 1 ? [...found][0] : null; // none or conflicting -> review, never a guess
  }

  function convert(v, from, to) {
    if (!(from in SCALE) || !(to in SCALE)) throw new Error(`Unknown unit ${from} -> ${to}`);
    return (v * SCALE[from]) / SCALE[to];
  }

  function parseNumber(raw) {
    let s = String(raw).trim().replace(/,/g, "").replace("₹", "").replace(/ /g, "").replace(/^[·'`‘’]+/, "");
    if (["", "-", "—", "–", "nil", "Nil", "NIL"].includes(s)) return null;
    const neg = s.startsWith("(") && s.endsWith(")");
    s = s.replace(/^[()]+|[()]+$/g, "");
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    const v = parseFloat(s);
    return neg ? -v : v;
  }

  // ------------------------------------------------------------------ dates and periods
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december"];
  const MON = "(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?";
  const monthNo = (s) => MONTHS.findIndex((m) => m.startsWith(String(s).toLowerCase().slice(0, 3))) + 1;
  const DATE_RES = [
    () => new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*${MON}[\\s,-]*(\\d{4})\\b`, "gi"), // 31 March 2024, 31-Mar-2024
    () => new RegExp(`\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s*,?\\s*(\\d{4})\\b`, "gi"), // March 31, 2024 / March 31,2024
    () => /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g, // 31.03.2024, 31/03/2024 (day first)
  ];

  function iso(y, m, d) {
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  function validDate(y, m, d) {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  function detectPeriods(text) {
    const found = [];
    for (const make of DATE_RES) {
      const re = make();
      let m;
      while ((m = re.exec(text))) {
        let d, mo, y;
        if (/^\d+$/.test(m[1]) && /^\d+$/.test(m[2])) { d = +m[1]; mo = +m[2]; y = +m[3]; }
        else if (/^\d/.test(m[1])) { d = +m[1]; mo = monthNo(m[2]); y = +m[3]; }
        else { mo = monthNo(m[1]); d = +m[2]; y = +m[3]; }
        if (validDate(y, mo, d)) found.push([m.index, iso(y, mo, d)]);
      }
    }
    found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    const out = [];
    for (const [, d] of found) if (!out.includes(d)) out.push(d);
    return out;
  }

  /** "For the year ended March" / "31,2026 31,2025": one full date found, the other year only. Same day and month, one year earlier. */
  function completePeriods(head, periods) {
    if (periods.length !== 1) return periods;
    const base = periods[0], y0 = +base.slice(0, 4), mo = +base.slice(5, 7), d = +base.slice(8, 10);
    const years = new Set([...head.matchAll(/(?<![\dA-Za-z])((?:19|20)\d{2})(?![\dA-Za-z])/g)].map((m) => +m[1]));
    return years.has(y0 - 1) && validDate(y0 - 1, mo, d) ? [base, iso(y0 - 1, mo, d)] : periods;
  }

  function fiscalYear(isoDate) {
    const y = +isoDate.slice(0, 4), m = +isoDate.slice(5, 7);
    return `FY${m <= 3 ? y : y + 1}`; // Indian FY: year ending 31 Mar 2024 -> FY2024
  }

  // ------------------------------------------------------------------ PDF text -> lines
  /** pdf.js text items -> visual lines, top to bottom, with position (PDF units). */
  function itemsToLines(items) {
    const pts = [];
    for (const it of items) {
      const s = it.str;
      if (!s || !s.trim()) continue;
      const t = it.transform;
      if (Math.abs(t[1]) > 0.01 || Math.abs(t[2]) > 0.01) continue; // rotated text
      const fs = Math.abs(t[3]) || Math.abs(t[0]) || it.height || 10;
      pts.push({ s, x: t[4], y: t[5], w: it.width || 0, fs });
    }
    pts.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const p of pts) {
      const L = lines[lines.length - 1];
      if (L && Math.abs(L.y - p.y) <= Math.max(1.5, 0.35 * Math.min(L.fs, p.fs))) L.items.push(p);
      else lines.push({ y: p.y, fs: p.fs, items: [p] });
    }
    const out = [];
    for (const L of lines) {
      L.items.sort((a, b) => a.x - b.x);
      let text = "", end = null;
      for (const p of L.items) {
        if (end !== null && p.x - end > 0.12 * p.fs) text += " ";
        text += p.s;
        end = p.x + p.w;
      }
      text = text.replace(/\s+/g, " ").trim();
      if (text) out.push({ text, y: L.y, x0: L.items[0].x, x1: end, h: L.fs, parts: L.items.map((p) => ({ s: p.s.trim(), x0: p.x, x1: p.x + p.w })) });
    }
    return out;
  }

  /**
   * Two printed pages side by side on one PDF page (a "spread", common in large annual reports). Finds the empty
   * gutter near the middle and returns the text of each printed page, plus anything printed across the gutter (titles).
   */
  function spreadHalves(items, W, H, X0 = 0) {
    if (!(W > 1.1 * H)) return null;
    const it = items.filter((q) => q.str && q.str.trim() && Math.abs(q.transform[1]) <= 0.01 && Math.abs(q.transform[2]) <= 0.01);
    if (it.length < 12) return null;
    let best = null;
    const rows = new Map();
    for (const q of it) { const k = Math.round(q.transform[5] / 3); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(q); }
    for (const r of rows.values()) r.sort((a, b) => a.transform[4] - b.transform[4]);
    const starts = (g) => { // rows whose first text to the right is a label, less rows where it is a figure
      let n = 0;
      for (const r of rows.values()) { const q = r.find((u) => u.transform[4] >= g - 1); if (q) n += /^[(\-–—]?[\d,.]+\)?$|^[-–—]$/.test(q.str.trim()) ? -1 : /[A-Za-z]{2,}/.test(q.str) ? 1 : 0; }
      return n;
    };
    for (let f = 0.4; f <= 0.6001; f += 0.005) {
      const g = X0 + f * W;
      let cross = 0, l = -Infinity, r = Infinity;
      for (const q of it) {
        const x = q.transform[4], e = x + (q.width || 0);
        if (x < g - 1 && e > g + 1) cross++; else if (e <= g + 1) l = Math.max(l, e); else r = Math.min(r, x);
      }
      const c = { g, cross, gap: r - l, off: Math.abs(f - 0.5), sc: starts(g) - 2 * cross };
      if (!best || c.sc > best.sc || (c.sc === best.sc && (c.gap > best.gap + 1 || (Math.abs(c.gap - best.gap) <= 1 && c.off < best.off)))) best = c;
    }
    if (best.cross > Math.max(4, 0.04 * it.length) || best.sc < 4) return null;
    const L = [], R = [], C = [], g = best.g;
    for (const q of it) { const x = q.transform[4], e = x + (q.width || 0); if (x < g - 1 && e > g + 1) C.push(q); else (e <= g + 1 ? L : R).push(q); }
    const words = (Z) => Z.filter((q) => /[A-Za-z]{3,}/.test(q.str)).length; // one wide table has its words on the left only
    return words(L) >= 4 && words(R) >= 4 ? [L, R, C] : null;
  }
  const RUNNING = /^\d{1,4}\s.*\s\d{1,4}$|annual report|^\d{1,4}$/i; // page-number strips
  const topLines = (X) => headerLines(X.map((l) => l.text), 6).filter((t) => !RUNNING.test(t) && !/\d,\d{2,3}\b.*\d,\d{2,3}\b/.test(t)).slice(0, 4);
  const headLine = (...parts) => ({ text: `${parts.flat().join(" ")} ·`, y: Infinity, x0: 0, x1: 0, h: 0, parts: [] });

  // Rows that only the primary statements carry together; used to recognise a statement by its content.
  const ANCHORS = {
    balance_sheet: [/^total assets$/, /^total equity and liabilities$/, /^total current assets$/, /^total non current assets$/, /^property plant and equipment$/, /^capital work in progress$/,
      /^inventories$/, /^trade receivables$/, /^cash and cash equivalents$/, /^(?:equity )?share capital$/, /^other equity$/, /^total equity$/, /^borrowings$/, /^trade payables$/,
      /^total current liabilities$/, /^total non current liabilities$/, /^total liabilities$/, /^other current liabilities$/, /^other current assets$/, /^provisions$/],
    income_statement: [/^revenue from operations$/, /^other income$/, /^total (?:income|revenue)$/, /^cost of materials/, /^purchases? of stock in trade$/, /^changes in inventories/, /^employee benefits? expenses?$/,
      /^finance costs?$/, /^depreciation/, /^other expenses?$/, /^total expenses?$/, /^profit before/, /^current tax$/, /^deferred tax/, /^profit (?:for the (?:year|period)|after tax)/, /^total comprehensive income/, /^basic/],
    cash_flow: [/net cash.*operating activit/, /net cash.*investing activit/, /net cash.*financing activit/, /^cash generated from operations/, /(?:opening|closing) balance of cash|cash and cash equivalents at the/,
      /^(?:income )?tax(?:es)? paid|^direct taxes paid/, /^interest paid|^finance costs? paid/, /^dividends? (?:paid|income|received)/, /^depreciation/, /^purchase of/, /^proceeds from/, /^inventories$/, /^net (?:increase|decrease)/],
  };
  const TOTALS = { balance_sheet: /^total (?:assets|equity and liabilities)$/, income_statement: /^(?:revenue from operations|total (?:income|revenue|expenses?))$/, cash_flow: /net cash.*(?:operating|investing|financing) activit/ };
  function anchorScores(texts) {
    const hit = { balance_sheet: new Set(), income_statement: new Set(), cash_flow: new Set() }, tot = { balance_sheet: 0, income_statement: 0, cash_flow: 0 };
    for (const t of texts) {
      const sp = splitLine(t, 2);
      if (!sp || /\d,\d{2,3}/.test(sp[0])) continue; // more than two amount columns: a summary or a note, not a statement
      const n = norm(sp[0]);
      for (const k of Object.keys(ANCHORS)) {
        ANCHORS[k].forEach((re, i) => { if (re.test(n)) hit[k].add(i); });
        if (TOTALS[k].test(n)) tot[k]++;
      }
    }
    return Object.fromEntries(Object.keys(ANCHORS).map((k) => [k, { n: hit[k].size, total: tot[k] }]));
  }
  /** Which statement the rows themselves show, or null. */
  function contentKind(texts, head) {
    if (/notes? (?:forming part|to the)|auditor|annexure/i.test(head)) return null;
    const sc = anchorScores(texts);
    const ok = { balance_sheet: sc.balance_sheet.n >= 6 && sc.balance_sheet.total >= 1, income_statement: sc.income_statement.n >= 7 && sc.income_statement.total >= 2, cash_flow: sc.cash_flow.n >= 5 && sc.cash_flow.total >= 2 };
    const best = Object.keys(sc).filter((k) => ok[k]).sort((x, y) => sc[y].n - sc[x].n)[0];
    return best ? { stmt: best, n: sc[best].n } : null;
  }

  /** The statement page(s) on one PDF page: normally none or one; two when a spread shows two statements side by side. */
  function statementPages(items, W, H, X0 = 0) {
    const whole = itemsToLines(items), wt = whole.map((l) => l.text);
    const one = (lines, how, stmt, spread) => ({ lines, texts: lines.map((l) => l.text), stmt, how, spread });
    const amounts = wt.filter((t) => /\d/.test(t)).length;
    const halves = amounts >= 5 ? spreadHalves(items, W, H, X0) : null;
    if (halves) {
      const [A, B] = [itemsToLines(halves[0]), itemsToLines(halves[1])].map((X, h) => X.map((l) => ({ ...l, half: h })));
      const cross = itemsToLines(halves[2]).map((l) => l.text).filter((t) => t.length <= 160 && !/\d,\d{2,3}\b/.test(t) && !RUNNING.test(t));
      const [tA, tB] = [topLines(A), topLines(B)], both = headLine(cross, tA, tB);
      const at = A.map((l) => l.text), bt = B.map((l) => l.text);
      const kA = contentKind(at, tA.join(" ")), kB = contentKind(bt, tB.join(" "));
      const oA = otherNames(at), oB = otherNames(bt);
      const differs = (kA && kB && kA.stmt !== kB.stmt) || (oA && oB && oA !== oB);
      if (differs) return [[A, kA, tA], [B, kB, tB]].filter((q) => q[1]).map(([X, k, t]) => one([headLine(t), ...X], "content", k.stmt, true));
      const joined = one([both, ...A, ...B], "", null, true), kJ = contentKind(joined.texts, "");
      const title = titleKind([...cross, ...tA, ...tB].join(" "));
      const k = kA || kB;
      if (k || kJ) { const st = (k || kJ).stmt; return [{ ...joined, stmt: st, how: title === st ? "title" : "content" }]; }
      if (title && !NOT_STATEMENT.test([...cross, ...tA, ...tB].join(" "))) return [{ ...joined, stmt: title, how: "title" }];
    }
    const stmt = classifyPage(wt);
    if (stmt) return [one(whole, "title", stmt, false)];
    if (amounts < 8) return [];
    const k = contentKind(wt, headerLines(wt, 5).join(" "));
    return k ? [one(whole, "content", k.stmt, false)] : [];
  }

  /** Text item of a rotated page, in the orientation a reader sees. */
  function turn(q, rot, [x0, y0, x1, y1]) {
    const [a, b, c, d, e, f] = q.transform;
    const v = rot === 90 ? (x, y) => [y, -x] : rot === 270 ? (x, y) => [-y, x] : (x, y) => [-x, -y];
    const p0 = rot === 90 ? [e - x0, f - y0] : [e - x0, f - y0], [W, H] = [x1 - x0, y1 - y0];
    const [px, py] = v(p0[0], p0[1]), off = rot === 90 ? [0, W] : rot === 270 ? [H, 0] : [W, H];
    const [na, nb] = v(a, b), [nc, nd] = v(c, d);
    return { ...q, transform: [na, nb, nc, nd, px + off[0], py + off[1]] };
  }

  /**
   * Read a PDF with pdf.js and keep only primary-statement pages (with line positions).
   * onProgress({done, total, found, last}) is called as pages are read.
   */
  async function readPdf(pdfjsLib, data, opts = {}) {
    const { onProgress, signal, docOptions = {} } = opts;
    const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false, ...docOptions }).promise;
    const pages = [];
    let chars = 0, audited = false;
    const scannedPages = [];
    const total = doc.numPages;
    for (let i = 1; i <= total; i++) {
      if (signal && signal.aborted) throw new Error("cancelled");
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const vp = page.getViewport({ scale: 1 }), rot = (((page.rotate || 0) % 360) + 360) % 360, vb = vp.viewBox;
      const items = rot ? tc.items.map((q) => turn(q, rot, vb)) : tc.items; // a page stored sideways: read it the way it is shown
      const lines = itemsToLines(items);
      const texts = lines.map((l) => l.text);
      const pc = texts.reduce((a, t) => a + t.length, 0);
      chars += pc;
      if (pc < 20) scannedPages.push(i);
      if (!audited && AUDIT_RE.test(texts.slice(0, 12).join(" "))) audited = true;
      let found = null;
      const prev = pages[pages.length - 1], sps = statementPages(items, vp.width, vp.height, rot ? 0 : vb[0]);
      if (!sps.length && prev && prev.n === i - 1 && prev.stmt === "income_statement" && !prev.texts.some((t) => /^\W*(?:[a-z0-9][).]\s*)?basic\b.*\d/i.test(t))
        && texts.some((t) => /earnings? per (?:equity )?share/i.test(t)) && texts.some((t) => /\bbasic\b.*\d/i.test(t)) && !NOT_STATEMENT.test(headerLines(texts, 3).join(" ")))
        sps.push({ lines, texts, stmt: "income_statement", how: "content", spread: false });
      for (const sp of sps) {
        pages.push({ n: i, ...sp, w: vp.width, h: vp.height, vx: vb[0], vy: vb[1] });
        found = { page: i, stmt: sp.stmt, title: sp.texts.slice(0, 2).join(" · ").slice(0, 160) };
      }
      if (page.cleanup) page.cleanup();
      if (onProgress && (i % 4 === 0 || i === total || found)) onProgress({ done: i, total, found: pages.length, last: found });
    }
    return { doc, numPages: total, pages, scanned: chars === 0, scannedPages, audited };
  }

  // ------------------------------------------------------------------ scanned pages (OCR)
  /**
   * Binarise a scanned page and erase table rules, so OCR reads text and figures only.
   * rgba: Uint8ClampedArray of W*H*4. Returns a new black-on-white RGBA image.
   */
  function cleanScan(rgba, W, H) {
    const N = W * H, gray = new Uint8Array(N);
    for (let i = 0, j = 0; i < N; i++, j += 4) gray[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
    const W1 = W + 1, S = new Uint32Array(W1 * (H + 1)); // integral image for the local mean (255 x 9M px still fits 32 bits)
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) { row += gray[y * W + x]; S[(y + 1) * W1 + x + 1] = S[y * W1 + x + 1] + row; }
    }
    const r = 17, ink = new Uint8Array(N);
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const mean = (S[y1 * W1 + x1] - S[y0 * W1 + x1] - S[y1 * W1 + x0] + S[y0 * W1 + x0]) / ((y1 - y0) * (x1 - x0));
        ink[y * W + x] = gray[y * W + x] <= mean - 15 ? 1 : 0;
      }
    }
    const rule = new Uint8Array(N), LH = Math.max(40, (W / 30) | 0), LV = Math.max(40, (H / 40) | 0);
    for (let y = 0; y < H; y++) {
      let run = 0;
      for (let x = 0; x <= W; x++) {
        if (x < W && ink[y * W + x]) run++;
        else { if (run >= LH) for (let k = x - run; k < x; k++) rule[y * W + k] = 1; run = 0; }
      }
    }
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = 0; y <= H; y++) {
        if (y < H && ink[y * W + x]) run++;
        else { if (run >= LV) for (let k = y - run; k < y; k++) rule[k * W + x] = 1; run = 0; }
      }
    }
    const out = new Uint8ClampedArray(N * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const near = rule[i] || (x > 0 && rule[i - 1]) || (x < W - 1 && rule[i + 1]) || (y > 0 && rule[i - W]) || (y < H - 1 && rule[i + W]);
        const v = ink[i] && !near ? 0 : 255, j = i * 4;
        out[j] = out[j + 1] = out[j + 2] = v; out[j + 3] = 255;
      }
    }
    return out;
  }

  /** OCR noise around figures: stray bars and brackets, a lone dot for a dash, O for 0 and l for 1 inside numbers. */
  function fixOcrToken(t) {
    let s = String(t).trim().replace(/^[|{}\[\]“”"`~_]+|[|{}\[\]“”"`~_]+$/g, "");
    if (/^[.·•,_—–-]+$/.test(s)) return "-";
    if (/\d/.test(s) && /^\(?[\dOoIl|,.]+\)?$/.test(s)) s = s.replace(/[Oo]/g, "0").replace(/[Il|]/g, "1");
    if (/^\(?[\d.,]+\)?$/.test(s) && (s.match(/\./g) || []).length > 1) { const i = s.lastIndexOf("."); s = s.slice(0, i).replace(/\./g, ",") + s.slice(i); } // 4.968.09 -> 4,968.09
    return s;
  }

  /** Tesseract blocks -> the same line objects pdf.js text gives (PDF units, y up). s: pixels per point. */
  function ocrLines(blocks, s, pageH, vx = 0, vy = 0) {
    const out = [];
    for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
      const words = (l.words || []).map((w) => ({ s: fixOcrToken(w.text), x0: w.bbox.x0 / s, x1: w.bbox.x1 / s, y0: w.bbox.y0 / s, y1: w.bbox.y1 / s })).filter((w) => w.s);
      if (!words.length) continue;
      const y0 = Math.min(...words.map((w) => w.y0)), y1 = Math.max(...words.map((w) => w.y1));
      out.push({ text: words.map((w) => w.s).join(" ").replace(/\s+/g, " ").trim(), y: vy + pageH - y1, x0: vx + words[0].x0, x1: vx + words[words.length - 1].x1,
        h: Math.max(5, y1 - y0), parts: words.map((w) => ({ s: w.s, x0: vx + w.x0, x1: vx + w.x1 })), ocr: true });
    }
    return out.sort((a, b) => b.y - a.y || a.x0 - b.x0);
  }

  /**
   * OCR often drops the decimal point. When almost every figure on the page has two decimals,
   * a bare run of 3+ digits in a figure column (e.g. 1358) is read as 13.58.
   */
  function fixOcrDecimals(lines) {
    const DATEY = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:19|20)\d{2}\b.*\b(?:19|20)\d{2}\b/i;
    const rows = lines.filter((L) => !DATEY.test(L.text) && !detectPeriods(L.text).length); // never touch headers and dates
    const tail = (L) => L.parts.filter((p) => /^\(?-?[\d,]*\.?\d+\)?$/.test(p.s) && !/^(?:19|20)\d{2}$/.test(p.s)).slice(-2);
    const all = rows.flatMap(tail).filter((p) => (p.s.match(/\d/g) || []).length >= 3); // note numbers (1-2 digits) do not count
    const two = all.filter((p) => /\.\d{2}\)?$/.test(p.s)).length;
    if (all.length < 8 || two / all.length < 0.75) return 0;
    let n = 0;
    for (const L of rows) {
      for (const p of tail(L)) {
        const m = /^(\(?)(\d{3,})(\)?)$/.exec(p.s);
        if (!m) continue;
        p.s = `${m[1]}${m[2].slice(0, -2)}.${m[2].slice(-2)}${m[3]}`;
        n++;
      }
      L.text = L.parts.map((q) => q.s).join(" ");
    }
    return n;
  }

  // ------------------------------------------------------------------ page understanding
  const TITLES = [
    [/statement of profit (?:and|&) loss/i, "income_statement"],
    [/balance sheet as at/i, "balance_sheet"],
    [/statement of cash flows?|cash flow statement/i, "cash_flow"],
  ];
  const NOT_STATEMENT = /notes? (?:forming part|to the)|auditor|report on the audit|annexure/i;
  const AUDIT_RE = /independent\s+aud[il1]tor['’]?s?\s+report|report on the audit of (?:the )?(?:standalone |consolidated )?.{0,30}?statements|we have audited the accompanying/i;
  const ENTITY = /\b([A-Z][A-Za-z0-9&.,'’\- ]{2,}?\s+(?:(?:Private|PRIVATE|Pvt\.?|PVT\.?)\s+)?(?:Limited|LIMITED|Ltd\.?|LTD\.?))(?![A-Za-z])/;
  const entKey = (e) => String(e).toUpperCase().replace(/[.,]/g, "").replace(/\s+/g, " ").replace(/\s+(?:(?:PRIVATE|PVT)\s+)?(?:LIMITED|LTD)$/, "").trim();
  const SECTIONS = [
    [/^equity and liabilities$/i, "equity_and_liabilities"], [/^non-current assets$/i, "non_current_assets"], [/^current assets$/i, "current_assets"],
    [/^(?:equity|shareholders?s? funds?)$/i, "equity"], [/^non-current liabilities$/i, "non_current_liabilities"], [/^current liabilities$/i, "current_liabilities"],
    [/^assets$/i, "assets"],
  ];
  // leading list markers: (i) (ia) (a) (1) I. VII. A) 1. - •
  const ENUM_RES = [/^\(\s*[ivxlc]{1,6}[a-z]?\s*\)\s*/i, /^\(\s*[a-z]{1,2}\s*\)\s*/i, /^\(\s*\d{1,2}[a-z]?\s*\)\s*/, /^[ivxlc]{1,6}[.)]\s*/i,
    /^[a-z][.)]\s+/i, /^\d{1,2}[.)]\s+/, /^[IVX]{1,5}\s+(?=[A-Z])/, /^[-–—•*·]+\s*/, /^[(){}|\]]+\s*/];
  function cleanLabel(s) {
    let t = String(s).replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
    for (let i = 0; i < 4; i++) {
      const before = t;
      for (const re of ENUM_RES) t = t.replace(re, "");
      if (t === before) break;
    }
    t = t.replace(/\s+\(?[A-D](?:\s*\+\s*[A-D])*\)?$/, ""); // section tags such as [A] or (A+B+C)
    t = t.replace(/(?:\s+(?:[^\sA-Za-z0-9(]|[A-Za-z]))+$/, ""); // stray single characters left by OCR
    return t.replace(/^[ .:*]+|[ .:*]+$/g, "").trim();
  }
  function sectionOf(line) {
    const t = cleanLabel(line).replace(/\s*-\s*/g, "-").replace(/['’]/g, "").replace(/:$/, "").trim();
    for (const [re, sec] of SECTIONS) if (re.test(t)) return sec;
    return null;
  }
  const VAL = "\\(?-?\\d{1,3}(?:,\\d{2,3})*(?:\\.\\d+)?\\)?|\\(?-?\\d+(?:\\.\\d+)?\\)?|-|—|–";
  const NOTE_TAIL = /(?:\s+(?:\d{1,2}[A-Z]?(?:\s*\([a-z]+\))?|[ivx]+)(?:\s*(?:and|&|,)\s*\d{1,2}[A-Z]?(?:\s*\([a-z]+\))?)*)\s*$/;
  const splitRes = {};

  const headerLines = (texts, n) => texts.filter((t) => t && t.trim()).slice(0, n).map((t) => t.trim());

  const titleKind = (head) => {
    for (const [re, kind] of TITLES) if (re.test(head)) return kind;
    return /\bbalance sheet\b/i.test(head) ? "balance_sheet" : null;
  };
  /** A company named in a page's own heading, beside the report's running strip ("Consolidated Financial Statements Jio Platforms Limited"). */
  const NAME_LEAD = /^.*\b(?:financial statements|statements? of [a-z ]+|profit (?:and|&) loss|balance sheet|cash flows?|(?:19|20)\d{2})\s+(?:of\s+)?(?=[A-Z])/i;
  function otherNames(texts) {
    for (const t of headerLines(texts, 6)) {
      if (/\d,\d{2,3}/.test(t) || RUNNING.test(t) || /^\d{1,4}\s/.test(t)) continue;
      const m = ENTITY.exec(t.replace(NAME_LEAD, ""));
      if (m && t.length <= 120) return entKey(m[1]);
    }
    return null;
  }

  function classifyPage(texts) {
    const head = headerLines(texts, 4).join(" ");
    if (NOT_STATEMENT.test(head)) return null;
    for (const [re, kind] of TITLES) if (re.test(head)) return kind;
    return null;
  }

  function pageEntity(texts) {
    const own = texts.length && texts[0].endsWith(" ·") ? texts.slice(1) : texts; // skip the heading built for a spread
    for (const line of headerLines(own, 3)) {
      const m = ENTITY.exec(line.replace(NAME_LEAD, ""));
      if (m) return m[1].trim();
    }
    return null;
  }

  function detectBasis(text) {
    const t = text.toLowerCase();
    const c = t.includes("consolidated"), s = t.includes("standalone");
    if (c && !s) return "consolidated";
    if (s && !c) return "standalone";
    return "unknown";
  }

  /** Consolidated or standalone as the page states it: heading first, then any title-like line, then a minority-interest row. */
  function statedBasis(texts) {
    const h = detectBasis(headerLines(texts, 3).join(" "));
    if (h !== "unknown") return h;
    const t = detectBasis(texts.filter((x) => x.length <= 140 && /(?:consolidated|standalone)\s+(?:financial|balance|statement|cash|profit)/i.test(x) && !/notes/i.test(x)).join(" "));
    if (t !== "unknown") return t;
    return texts.some((x) => /^(?:[a-z][).]\s*)?(?:non[- ]controlling|minority) interests?\b.*\d/i.test(x.trim())) ? "consolidated" : "unknown";
  }

  function pageContext(texts, statement) {
    const head = headerLines(texts, 8).join("\n");
    let periods = detectPeriods(head);
    if (periods.length > 2) { // title date + two column dates; a misread column date (OCR) falls back to the title date and a year before
      const cols = periods.slice(-2), gap = +cols[0].slice(0, 4) - +cols[1].slice(0, 4);
      periods = gap === 1 && cols[0].slice(4) === cols[1].slice(4) ? cols : completePeriods(`${head} ${+periods[0].slice(0, 4) - 1}`, [periods[0]]);
    }
    if (periods.length === 1) periods = completePeriods(head, periods);
    const yearApart = (a) => a.length === 2 && +a[0].slice(0, 4) - +a[1].slice(0, 4) === 1 && a[0].slice(4) === a[1].slice(4);
    if (periods.length < 2 || !yearApart(periods)) { // look further, down to the first row of amounts, then for "2025-26 2024-25" column heads
      const cut = texts.findIndex((t, i) => i > 0 && /\d,\d{2,3}\b.*\d,\d{2,3}\b/.test(t));
      const zone = texts.slice(0, Math.min(40, cut < 0 ? 12 : cut + 1)).join("\n");
      const far = detectPeriods(zone), last = far.slice(-2);
      if (yearApart(last)) periods = last;
      else {
        const fy = /\b(?:FY\s*)?(20\d{2})\s*[-–—]\s*(\d{2})\b\s+(?:FY\s*)?(20\d{2})\s*[-–—]\s*(\d{2})\b/.exec(texts.slice(0, 40).join("\n"));
        if (fy && (+fy[1] + 1) % 100 === +fy[2] && +fy[1] - +fy[3] === 1) periods = [iso(+fy[1] + 1, 3, 31), iso(+fy[3] + 1, 3, 31)];
        else if (far.length > periods.length) periods = completePeriods(zone, far.slice(0, 1));
      }
    }
    const unit = detectUnit(head) || detectUnit(texts.join("\n"));
    return { statement, basis: statedBasis(texts), unit, periods };
  }

  /** (label, values) if the line ends in exactly n value tokens after a text label. */
  function splitLine(line, n) {
    const s = line.replace(/\s+$/, "");
    const re = splitRes[n] || (splitRes[n] = new RegExp(`((?:\\s+(?:${VAL})){${n}})\\s*$`));
    const m = re.exec(" " + s);
    if (!m) return null;
    let head = (" " + s).slice(0, m.index).trim();
    head = cleanLabel(head.replace(NOTE_TAIL, "").replace(/^[ .:*]+|[ .:*]+$/g, ""));
    if (!/[A-Za-z]{3,}/.test(head)) return null;
    const vals = m[1].trim().split(/\s+/).map((t) => (/^[-—–]$/.test(t) ? 0 : parseNumber(t))); // a printed dash is nil
    return [head, vals];
  }

  const VAL_TOK = new RegExp(`^(?:${VAL})$`);
  /** Right edges of the value columns, learnt from rows that carry every column. */
  function learnColumns(lines, n) {
    const xs = Array.from({ length: n }, () => []);
    for (const L of lines) {
      if (!L.parts || !splitLine(L.text.trim(), n)) continue;
      const vp = L.parts.filter((p) => VAL_TOK.test(p.s));
      if (vp.length < n) continue;
      vp.slice(-n).forEach((p, j) => xs[j].push(p.x1));
    }
    if (!xs.every((a) => a.length)) return null;
    return xs.map((a) => a.sort((u, v) => u - v)[a.length >> 1]); // median right edge: robust to stray rows
  }
  /** Do the last n figures of the line sit in the value columns? (Rejects note numbers read as figures.) */
  function inColumns(L, n, colX) {
    const vp = (L.parts || []).filter((p) => VAL_TOK.test(p.s)).slice(-n);
    if (vp.length < n || !colX) return true;
    const gap = Math.min(...colX.slice(1).map((x, j) => Math.abs(x - colX[j])));
    return vp.every((p, j) => Math.abs(p.x1 - colX[j]) <= 0.35 * gap);
  }
  /** A row with fewer values than columns (e.g. no prior-year figure): place each value by its position. */
  function partialRow(L, n, colX) {
    if (!colX || !L.parts || n < 2) return null;
    const gap = Math.min(...colX.slice(1).map((x, j) => Math.abs(x - colX[j])));
    for (let k = n - 1; k >= 1; k--) {
      const sp = splitLine(L.text.trim(), k);
      if (!sp) continue;
      const vp = L.parts.filter((p) => VAL_TOK.test(p.s)).slice(-k);
      if (vp.length !== k) return null;
      const vals = Array(n).fill(null), used = new Set();
      for (let i = 0; i < k; i++) {
        let best = -1, bd = Infinity;
        colX.forEach((x, j) => { const d = Math.abs(vp[i].x1 - x); if (d < bd) { bd = d; best = j; } });
        if (bd > 0.35 * gap || used.has(best)) return null;
        used.add(best);
        vals[best] = sp[1][i];
      }
      return [sp[0], vals];
    }
    return null;
  }

  function parseLines(lines, nPeriods, opts = {}) {
    const rows = [];
    let section = "", parent = "", prevOnly = "";
    const cols = nPeriods > 1 ? [0, 1].map((h) => learnColumns(lines.filter((l) => (l.half || 0) === h), nPeriods)) : [null, null]; // each printed page of a spread has its own columns
    for (const L of lines) {
      const colX = cols[L.half || 0];
      const line = L.text.trim();
      if (!line) continue;
      const sec = sectionOf(line);
      if (sec) { section = sec; parent = ""; prevOnly = ""; continue; }
      if (detectPeriods(line).length) continue; // header / date rows
      let parsed = splitLine(line, nPeriods);
      if (parsed && opts.strict && colX && !inColumns(L, nPeriods, colX)) parsed = null; // scanned pages: a note number is not a figure
      parsed = parsed || partialRow(L, nPeriods, colX);
      if (parsed) {
        let label = parsed[0];
        // a label wrapped over two lines: "... micro enterprises and small" / "enterprises. 2,779.10 4,235.51"
        const fragment = /^[a-z]/.test(line) && !/^(?:[ivxlc]{1,6}|[a-z])[.)]\s/i.test(line) && label.split(/\s+/).length <= 6;
        if (prevOnly && fragment) label = `${prevOnly} ${label}`;
        rows.push({ section, parent, label, vals: parsed[1], raw: line, y: L.y, x0: L.x0, x1: L.x1, h: L.h });
        if (parsed[1].every((v) => v === null || v === 0) && !SPLIT_CHILD.test(norm(label))) parent = label; // a nil heading row ("Borrowings - -") can still head Secured / Unsecured
        prevOnly = "";
        continue;
      }
      const lab = cleanLabel(line.replace(/(?:\s+(?:[-—–.]|\d{1,3}[A-Z]?))+\s*$/, "").replace(NOTE_TAIL, ""));
      if (/[A-Za-z]{3,}/.test(lab) && lab.length <= 160) { parent = lab; prevOnly = lab; } // a heading such as "Borrowings" above "Secured" / "Unsecured"
    }
    return rows;
  }

  function detectPrimaryEntity(pages) {
    // the report's running strip names its owner on every page
    const strip = new Map();
    for (const p of pages) for (const t of p.texts) {
      const m = t.length <= 160 && /annual report/i.test(t) && /\d/.test(t) && ENTITY.exec(t.replace(/^\d{1,4}\s+/, ""));
      if (m) strip.set(entKey(m[1]), (strip.get(entKey(m[1])) || 0) + 1);
    }
    const lead = [...strip].sort((a, b) => b[1] - a[1])[0];
    if (lead && lead[1] >= 2) return lead[0];
    for (const needBasis of [true, false]) { // statements that say consolidated/standalone first, then any statement page
      const counts = new Map();
      for (const p of pages) {
        if (!(p.stmt || classifyPage(p.texts))) continue;
        const ent = pageEntity(p.texts);
        if (ent && (!needBasis || detectBasis(headerLines(p.texts, 3).join(" ")) !== "unknown")) {
          const k = entKey(ent);
          counts.set(k, (counts.get(k) || 0) + 1);
        }
      }
      let best = null, bestN = 0;
      for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n; }
      if (best) return best;
    }
    // running strips and signature blocks: "112 Reliance Industries Limited Integrated Annual Report"
    const counts = new Map();
    for (const p of pages) {
      const seen = new Set();
      for (const t of p.texts) {
        const m = !/\bLLP\b|bank|auditor/i.test(t) && ENTITY.exec(t);
        if (m) seen.add(entKey(m[1].replace(/^(?:For|Of)\s+/, "")));
      }
      for (const k of seen) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const top = [...counts].sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : null;
  }

  /**
   * One set of statements per file, basis and year-end. Large reports reprint summaries and subsidiaries' own statements
   * (e.g. Jio Platforms inside Reliance): keep the first full set and its continuation pages, set the rest aside.
   */
  function pickStatementSets(list) {
    const byKey = new Map(), drop = new Set();
    for (const q of list) {
      const k = `${q.stmt}|${q.ctx.basis}|${q.ctx.periods[0]}`;
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k).push(q);
    }
    for (const [k, qs] of byKey) {
      const runs = [];
      for (const q of qs) { const r = runs[runs.length - 1]; if (r && q.p.n - r[r.length - 1].p.n <= 1) r.push(q); else runs.push([q]); }
      if (runs.length < 2) continue;
      const st = k.split("|")[0], size = (r) => anchorScores(r.flatMap((q) => q.p.texts))[st].n, mx = Math.max(...runs.map(size));
      const full = runs.filter((r) => size(r) >= 0.6 * mx);
      const keep = full.find((r) => r.some((q) => q.p.how !== "content")) || full[0];
      const first = full[0] === keep ? keep : full[0];
      for (const r of runs) if (r !== first) r.forEach((q) => drop.add(q));
    }
    return drop;
  }

  /** Two detected company names are the same company (allowing a suffix and a scan's small misreads). */
  function sameEntity(a, b) {
    if (!a || !b) return true;
    const x = entKey(a), y = entKey(b);
    if (x === y || x.includes(y) || y.includes(x)) return true;
    return editDistance(x, y, 3) <= Math.max(1, Math.floor(Math.min(x.length, y.length) / 10));
  }

  // ------------------------------------------------------------------ metric mapping
  function norm(label) {
    let s = label.toLowerCase().replace(/&/g, "and").replace(/\bexp\b\.?/g, "expense");
    s = s.replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9 ]/g, " ");
    return s.replace(/\s+/g, " ").trim();
  }

  /** Levenshtein distance, giving up (returning max + 1) once it cannot be within max. */
  function editDistance(a, b, max) {
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < low) low = cur[j];
      }
      if (low > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  class Mapper {
    constructor(metrics) {
      this.exact = new Map();
      this.regex = [];
      this.statementOf = {};
      for (const [metric, spec] of Object.entries(metrics)) {
        const st = spec.statement || "";
        this.statementOf[metric] = st;
        for (const sec of spec.sections || [""]) {
          for (const syn of spec.synonyms || []) this.exact.set(`${st}|${sec}|${norm(syn)}`, metric);
          for (const pat of spec.patterns || []) this.regex.push([st, sec, new RegExp(pat), metric]);
        }
      }
    }
    /** OCR misspellings ("Lisbilities", "Financlal"): the closest synonym within about one letter in twelve, if it is clearly the closest. */
    mapFuzzy(label, section = "", statement = "") {
      const n = norm(label);
      if (n.length < 8) return null;
      const lim = Math.max(1, Math.floor(n.length / 12)), best = new Map();
      for (const [key, metric] of this.exact) {
        const [st, sec, syn] = key.split("|");
        if ((st && st !== statement) || (sec && sec !== section) || Math.abs(syn.length - n.length) > lim) continue;
        const d = editDistance(n, syn, lim);
        if (d <= lim && d < (best.get(metric) ?? Infinity)) best.set(metric, d);
      }
      const ranked = [...best.entries()].sort((a, b) => a[1] - b[1]);
      return ranked.length && (ranked.length === 1 || ranked[1][1] > ranked[0][1]) ? ranked[0][0] : null;
    }
    map(label, section = "", statement = "", fuzzy = false) {
      const hit = this.mapExact(label, section, statement);
      return hit || (fuzzy ? this.mapFuzzy(label, section, statement) : null);
    }
    mapExact(label, section = "", statement = "") {
      const n = norm(label);
      for (const st of [statement, ""]) {
        for (const k of [`${st}|${section}|${n}`, `${st}||${n}`]) if (this.exact.has(k)) return this.exact.get(k);
      }
      for (const st of [statement, ""]) for (const ws of [section, ""]) {
        for (const [s, sec, re, metric] of this.regex) if (s === st && sec === ws && re.test(n)) return metric;
      }
      return null;
    }
  }

  // ------------------------------------------------------------------ extraction
  function confidence(ctx, mapped) {
    let c = 1;
    if (ctx.basis === "unknown") c -= 0.3;
    if (!ctx.unit) c -= 0.3;
    if (ctx.periods.length !== 2) c -= 0.3;
    if (!mapped) c -= 0.1;
    return Math.round(Math.max(c, 0) * 100) / 100;
  }

  // Lines that only split a heading above them ("Borrowings" -> "Secured" / "Unsecured"): summed into the heading's metric.
  const SPLIT_CHILD = /^(?:secured|unsecured|secured loans?|unsecured loans?|term loans?|from banks?|from others|from related parties|loans? from (?:banks?|related parties|directors|others))$/;
  // Current-only metrics never taken from the non-current block.
  const NOT_IN = { non_current_assets: new Set(["trade_receivables", "inventories", "cash_and_equivalents", "other_bank_balances", "current_investments"]) };

  /** pages (statement pages from readPdf) -> {obs, issues} */
  function extractPages(pages, doc, opts = {}) {
    const mapper = opts.mapper || new Mapper(RULES.METRICS);
    const obs = [], issues = [];
    let want = opts.entityName ? entKey(opts.entityName) : null;
    if (!want) {
      want = detectPrimaryEntity(pages);
      if (want) issues.push({ level: "info", text: `Main reporting entity detected as ${want}` });
    }
    const anyConsolidated = pages.some((p) => /consolidated/i.test(headerLines(p.texts, 4).join(" ")));
    // a unit printed on one statement page of a file (e.g. "Amount in Lacs" on the cash flow) holds for the others
    const units = [...new Set(pages.filter((p) => p.stmt || classifyPage(p.texts)).map((p) => pageContext(p.texts, p.stmt).unit).filter(Boolean))];
    const docUnit = units.length === 1 ? units[0] : null;
    const skipped = new Map(), list = [];
    for (const p of pages) {
      const stmt = p.stmt || classifyPage(p.texts);
      if (!stmt) continue;
      const own = otherNames(p.texts.slice(p.spread ? 1 : 0)), ent = own || pageEntity(p.texts);
      if (want && ent && !entKey(ent).includes(want) && !(own && want.includes(own))) { skipped.set(ent, (skipped.get(ent) || 0) + 1); continue; }
      const ctx = pageContext(p.texts, stmt), before = list[list.length - 1];
      if (ctx.basis === "unknown" && before && before.stmt === stmt && p.n - before.p.n === 1) ctx.basis = before.ctx.basis; // the statement runs on
      if (!ctx.periods.length && before && before.stmt === stmt && p.n - before.p.n === 1) ctx.periods = before.ctx.periods;
      list.push({ p, stmt, ctx });
    }
    const anyCons = anyConsolidated || list.some((q) => q.ctx.basis === "consolidated");
    for (const q of list) if (q.ctx.basis === "unknown" && anyCons) {
      q.ctx.basis = "standalone";
      issues.push({ level: "info", text: `p.${q.p.n}: basis not stated; read as standalone, because this file marks its consolidated statements` });
    }
    const dropped = pickStatementSets(list.filter((q) => q.ctx.periods.length));
    if (dropped.size) issues.push({ level: "info", text: `Set aside ${dropped.size} repeated or subsidiary statement page(s): ${[...dropped].map((q) => `p.${q.p.n}`).slice(0, 12).join(", ")}` });
    for (const q of list) {
      if (dropped.has(q)) continue;
      const { p, stmt, ctx } = q;
      if (ctx.basis === "unknown" && !anyConsolidated) {
        ctx.basis = "standalone";
        issues.push({ level: "info", text: `p.${p.n}: basis not stated; read as standalone (no consolidated statements in this file)` });
      } else if (ctx.basis === "unknown") issues.push({ level: "warn", text: `p.${p.n}: consolidated or standalone not stated in the header` });
      if (!ctx.periods.length) { issues.push({ level: "warn", text: `p.${p.n}: no period dates found; page skipped` }); continue; }
      const rows = parseLines(p.lines, ctx.periods.length, { strict: !!p.ocr });
      if (!ctx.unit && docUnit) {
        ctx.unit = docUnit;
        issues.push({ level: "info", text: `p.${p.n}: no unit on the page; using ${docUnit === "unit" ? "rupees" : docUnit + "s"}, printed elsewhere in the same file` });
      }
      if (!ctx.unit) {
        const big = Math.max(0, ...rows.filter((r) => mapper.map(r.label, r.section, stmt)).flatMap((r) => r.vals.filter(isNum).map(Math.abs)));
        if (big >= 1e5) {
          ctx.unit = "unit";
          issues.push({ level: "info", text: `p.${p.n}: no unit stated; amounts read as rupees (the Schedule III default)` });
        } else issues.push({ level: "warn", text: `p.${p.n}: unit not detected unambiguously` });
      }
      const merged = [], groups = new Map();
      const fz = !!p.ocr;
      rows.forEach((r, ri) => {
        let metric = mapper.map(r.label, r.section, stmt, fz), agg = false;
        const nl = norm(r.label);
        if (!metric && r.parent && SPLIT_CHILD.test(nl)) {
          const pm = mapper.map(r.parent, r.section, stmt, fz);
          if (pm) { metric = pm; agg = true; }
        }
        if (metric === "eps_basic_diluted" && (/number of|weighted average/i.test(r.parent) || /\bnos?\b/i.test(r.label.replace(/[().]/g, " ")))) metric = "shares_basic_nos";
        if (!metric && stmt === "income_statement" && /^owners of the (?:company|parent)$/i.test(r.label.trim()) && /profit/i.test(r.parent || "") && !/comprehensive/i.test(r.parent || "")) metric = "profit_owners";
        // a balance sheet printed without section headings: labels that can only mean one thing still count
        if (!metric && stmt === "balance_sheet" && !r.section) metric = { "trade payables": "trade_payables_total", borrowings: "borrowings_non_current", "lease liabilities": "lease_liabilities_non_current" }[nl] || null;
        if (!metric && stmt === "balance_sheet") metric = nl === "total assets" ? "total_assets" : /^total (?:equity and liabilities|liabilities and equity)$/.test(nl) ? "total_equity_and_liabilities" : null;
        if (metric && NOT_IN[r.section] && NOT_IN[r.section].has(metric)) metric = null;
        if (agg) {
          const key = `${metric}|${r.parent}`;
          const g = groups.get(key);
          if (g) { // add this line's values to the heading's running total
            g.vals = g.vals.map((v, j) => (isNum(v) || isNum(r.vals[j]) ? (v || 0) + (r.vals[j] || 0) : null));
            g.raw = `${g.raw} | ${r.raw}`;
            g.label = `${r.parent} (${g.parts.concat(r.label).join(" + ")})`;
            g.parts.push(r.label);
            return;
          }
          const m0 = { ...r, metric, ri, label: `${r.parent} (${r.label})`, parts: [r.label], vals: r.vals.slice() };
          groups.set(key, m0);
          merged.push(m0);
          return;
        }
        merged.push({ ...r, metric, ri });
      });
      for (const r of merged) {
        const conf = confidence(ctx, !!r.metric) - (p.ocr ? 0.2 : 0);
        ctx.periods.forEach((period, col) => {
          const v = r.vals[col];
          if (v === null || v === undefined) return;
          obs.push({
            doc: doc.name, docIdx: doc.idx, page: p.n, stmt, basis: ctx.basis, end: period, fy: fiscalYear(period),
            label: r.label, metric: r.metric, value: v, unit: ctx.unit || "unknown", section: r.section, row: r.ri, col,
            excerpt: r.raw.slice(0, 200), conf: Math.max(0, Math.round(conf * 100) / 100), y: r.y, x0: r.x0, x1: r.x1, h: r.h, pw: p.w, ph: p.h,
            generic: norm(r.label) === "total", audited: !!doc.audited, ocr: !!p.ocr,
          });
        });
      }
    }
    for (const [ent, n] of skipped) issues.push({ level: "info", text: `Skipped ${n} statement pages of ${ent} (a different entity)` });
    return { obs, issues };
  }

  // ------------------------------------------------------------------ findings and panel
  const F = (rule, severity, message, fy = "", basis = "", needsReview = false, detail = {}) =>
    ({ rule, severity, message, fy, basis, needsReview, detail });
  const fmt0 = (v) => Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
  const fmt2 = (v) => Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const isNum = (v) => typeof v === "number" && isFinite(v);

  /** Multi-year panel per basis: {basis: {years, rows: {metric: {FY: value}}}} in the target unit. */
  function buildPanel(obs, target = "crore", tol = 1.0, opts = {}) {
    const findings = [];
    const m = obs.filter((o) => o.metric);
    // within a page: an explicit label beats a bare "Total", and a printed figure beats a dash
    const rank = (o) => (o.generic ? 2 : 0) + (o.value === 0 ? 1 : 0) + (o.metric === "profit_after_tax" && /after tax/i.test(o.label) ? 0.5 : 0);
    m.sort((a, b) => (a.docIdx - b.docIdx) || (a.page - b.page) || (rank(a) - rank(b)) || (a.row - b.row) || (a.col - b.col));
    const seen = new Set(), ded = [];
    for (const o of m) {
      const k = `${o.docIdx}|${o.page}|${o.basis}|${o.metric}|${o.fy}`;
      if (seen.has(k)) continue;
      seen.add(k);
      ded.push(o);
    }
    const groups = new Map();
    for (const o of ded) {
      const k = `${o.basis}|${o.metric}|${o.fy}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(o);
    }
    const sources = [], rowsByBasis = {};
    const conv = (o) => (UNSCALED.has(o.metric) ? o.value : o.unit === "unknown" ? NaN : convert(o.value, o.unit, target));
    // a file chosen in a "files disagree" decision wins for that statement and year
    const want = opts.prefer || new Map(), chosen = (o) => (want.get(`${o.basis}|${o.fy}|${o.stmt}`) === o.doc ? 1 : 0);
    const pref = (a, b) => ((isNum(conv(b)) ? 1 : 0) - (isNum(conv(a)) ? 1 : 0)) || (chosen(b) - chosen(a)) || ((b.audited ? 1 : 0) - (a.audited ? 1 : 0)) || (a.docIdx - b.docIdx) || (a.page - b.page); // readable, chosen, then audited
    for (const g of groups.values()) {
      const own = g.filter((o) => o.col === 0).sort(pref), comp = g.filter((o) => o.col > 0).sort(pref);
      let row, kind;
      if (own.length) {
        row = own[0];
        kind = "own report";
        const c0 = comp[0];
        const differs = c0 && (c0.unit === row.unit ? Math.abs(c0.value - row.value) > tol : !close(conv(c0), conv(row), 0.002, 0.005));
        if (differs) {
          findings.push(F("restatement", "warning",
            `${row.metric}: ${fmt0(row.value)} in own report (p.${row.page}) vs ${fmt0(c0.value)} in next year's comparative (p.${c0.page})`,
            row.fy, row.basis, true, { metric: row.metric, own: row.value, restated: c0.value }));
        }
      } else { row = comp[0]; kind = "comparative only"; }
      const pool = own.length ? own : comp;
      const other = pool.find((o) => o.docIdx !== row.docIdx && isNum(conv(o)) && isNum(conv(row)) && !close(conv(o), conv(row), 0.002, 0.005));
      if (other) findings.push(F("source_conflict", "warning",
        `${row.metric} ${row.fy}: ₹${fmt2(conv(row))} cr in ${row.doc} (p.${row.page}) vs ₹${fmt2(conv(other))} cr in ${other.doc} (p.${other.page})`,
        row.fy, row.basis, true, { metric: row.metric, stmt: row.stmt, used: row.doc, usedAudited: !!row.audited, usedOcr: !!row.ocr, other: other.doc, a: conv(row), b: conv(other) }));
      const v = conv(row);
      sources.push({ ...row, kind, v });
      const rows = (rowsByBasis[row.basis] = rowsByBasis[row.basis] || {});
      (rows[row.metric] = rows[row.metric] || {})[row.fy] = v;
    }
    // tax printed only as current + deferred; profit before tax printed only before associates' share
    for (const rows of Object.values(rowsByBasis)) {
      for (const fy of Object.keys(rows.current_tax || {}))
        if (!(rows.tax_expense && isNum(rows.tax_expense[fy])) && isNum(rows.current_tax[fy]))
          (rows.tax_expense = rows.tax_expense || {})[fy] = rows.current_tax[fy] + (rows.deferred_tax && isNum(rows.deferred_tax[fy]) ? rows.deferred_tax[fy] : 0);
      for (const fy of Object.keys(rows.profit_before_associates || {}))
        if (!(rows.profit_before_tax && isNum(rows.profit_before_tax[fy])))
          (rows.profit_before_tax = rows.profit_before_tax || {})[fy] = rows.profit_before_associates[fy] + (rows.share_of_associates && isNum(rows.share_of_associates[fy]) ? rows.share_of_associates[fy] : 0);
    }
    const panels = {};
    for (const [b, rows] of Object.entries(rowsByBasis)) {
      const years = [...new Set(Object.values(rows).flatMap((r) => Object.keys(r)))].sort();
      panels[b] = { years, rows };
    }
    return { panels, sources, findings };
  }

  // ------------------------------------------------------------------ lines the dictionary does not know
  const DEBT = /\b(?:borrowings?|(?:term|bank|vehicle|demand|secured|unsecured) loans?|loans? from|debentures?|bonds?|ncds?|commercial papers?|cash credit|overdrafts?|working capital (?:loans?|demand|facilit\w+)|packing credit|(?:buyers?|suppliers?) credit|bills? discounted|external commercial|ecbs?|inter ?corporate (?:loans?|deposits?)|public deposits?|current maturit\w+ of (?:long term )?(?:debts?|loans?)|preference shares?|notes payable|finance from)\b|^(?:long term |short term |other )?loans?$|^debt$/;
  const NOT_DEBT = /\b(?:interest accrued|accrued interest|lease|provision|receivables?|prepaid|equity component)\b/;
  // Lines the tool knows and leaves out of the valuation on purpose.
  const KNOWN_BS = /^(?:other |total |current |non current |long term |short term |net |deferred |capital )*(?:financial |tax |income tax |contract |biological |regulatory |deferral |refund |employee |benefits? |derivative )*(?:assets?|liabilit(?:y|ies)|loans?(?: and advances)?|advances?|investments?|provisions?|obligations?|deposits?|receivables?|payables?|others?|reserves?|income|revenue)(?: net| current| non current)*$|provision|employee benefit|gratuity|tax|investment|goodwill|intangible|under development|unbilled|held for sale|disposal|advances?|security deposits?|grants?|statutory dues|unearned|warrants?|share application|treasury|summary of|accounting polic|trade payables?|outstanding dues|creditors|accrued|dividend|cash and|bank balances?|total|property|plant|^land|^buildings?|equity|reserves?|surplus|retained|shareholders|premium/;
  const LEASE_PAID = (n) => /\bleases?\b/.test(n) && /\b(?:repayment|repaid|payments?|paid|principal)\b/.test(n) && !/deposit|income|received|gain|unwinding|modif|reassess|termination|land/.test(n);

  /**
   * Reads each balance sheet as a whole: do the lines read add up to its printed totals, and is any of them borrowed
   * money or a large amount the dictionary has no name for? Nothing here changes a figure; analyse() applies the decisions.
   */
  function unknownLines(obs, sources, panels) {
    const debt = new Map(), lease = new Map(), odd = new Map(), findings = [];
    const cr = (o) => (o.unit === "unknown" ? NaN : convert(o.value, o.unit, "crore"));
    const note = (map, basis, fy, o, extra = {}) => {
      const k = `${basis}|${o.section}|${norm(o.label)}`;
      if (!map.has(k)) map.set(k, { key: k, basis, label: o.label, section: o.section, stmt: o.stmt, amounts: {}, rows: {}, ...extra });
      const e = map.get(k); e.amounts[fy] = (e.amounts[fy] || 0) + cr(o); e.rows[fy] = o;
      if (extra.unsure) e.unsure = true;
    };
    for (const [basis, P] of Object.entries(panels)) for (const fy of P.years) {
      const src = (m) => sources.find((x) => x.basis === basis && x.fy === fy && x.metric === m);
      const page = src("total_equity_and_liabilities") || src("total_assets");
      const val = (m) => (P.rows[m] && isNum(P.rows[m][fy]) ? P.rows[m][fy] : NaN);
      if (page) {
        const all = obs.filter((o) => o.docIdx === page.docIdx && o.stmt === "balance_sheet" && o.basis === basis && o.fy === fy && o.col === page.col && isNum(cr(o)))
          .sort((a, b) => a.page - b.page || a.row - b.row);
        // the two printed totals split the page into its two sides, whichever comes first
        const iA = all.findIndex((o) => o.metric === "total_assets"), iL = all.findIndex((o) => o.metric === "total_equity_and_liabilities");
        const isTotal = (o) => /^(?:sub ?)?totals?\b/.test(norm(o.label)) && !/outstanding dues/.test(norm(o.label));
        const side = (from, to) => all.slice(from, to).filter((o) => !isTotal(o) && o.metric !== "total_equity" && o.metric !== "total_liabilities");
        const A = iA < 0 ? [] : iL >= 0 && iL < iA ? side(iL + 1, iA) : side(0, iA), L = iL < 0 ? [] : iA >= 0 && iA < iL ? side(iA + 1, iL) : side(0, iL);
        const sum = (list) => list.reduce((t, o) => t + cr(o), 0);
        const tot = val("total_equity_and_liabilities"), D = L.filter((o) => !o.metric && !/assets$/.test(o.section) && cr(o) > 0 && DEBT.test(norm(o.label)) && !NOT_DEBT.test(norm(o.label)));
        if (D.length) {
          const s = sum(L), d = sum(D), known = (val("borrowings_current") || 0) + (val("borrowings_non_current") || 0);
          const adds = isNum(tot) && Math.abs(s - tot) <= Math.max(0.05, 0.005 * tot), split = isNum(tot) && !adds && Math.abs(s - d - tot) <= Math.max(0.05, 0.005 * tot);
          if (!split) for (const o of D) note(debt, basis, fy, o, adds || !known ? {} : { unsure: true }); // split: a breakdown of a figure already counted
        }
        for (const [name, list, total] of [["asset", A, val("total_assets")], ["equity and liability", L, tot]]) {
          const s = sum(list);
          if (list.length && isNum(total) && total - s > Math.max(0.05, 0.005 * total)) findings.push({ rule: "lines_vs_total", severity: "warning", fy, basis, needsReview: true,
            message: `The ${name} lines read add up to ₹${fmt2(s)} cr, but the printed total is ₹${fmt2(total)} cr. ₹${fmt2(total - s)} cr was not read: look for a missed line on page ${page.page}.`, detail: { computed: s, reported: total } });
        }
        for (const o of [...A, ...L]) if (!o.metric && !D.includes(o) && Math.abs(cr(o)) >= 0.01 * (val("total_assets") || Infinity) && !KNOWN_BS.test(norm(o.label))) note(odd, basis, fy, o);
      }
      // lease payments under another name: missing them makes cash flow look higher than it is
      const cf = src("cash_from_operations");
      if (cf) for (const o of obs) {
        if (o.metric || o.stmt !== "cash_flow" || o.docIdx !== cf.docIdx || o.basis !== basis || o.fy !== fy || o.col !== cf.col || !(cr(o) < 0) || !LEASE_PAID(norm(o.label))) continue;
        const metric = /interest|finance charge/.test(norm(o.label)) && !/principal|including|along with/.test(norm(o.label)) ? "lease_interest_paid" : "lease_principal_paid";
        if (!isNum(val(metric))) note(lease, basis, fy, o, { metric });
      }
    }
    return { debt: [...debt.values()], lease: [...lease.values()], odd: [...odd.values()], findings };
  }

  const COUNTED = { debt_line: "Count as debt", lease_line: "Count as lease payment" };
  const counts = (it) => it.decision === COUNTED[it.kind] && it.status !== "Rejected";
  /** Borrowed money and lease payments under unfamiliar names join the lines they belong to, unless a person left them out. */
  function applyFoundLines(items, panels, sources) {
    for (const it of items) {
      if (!COUNTED[it.kind] || !counts(it)) continue;
      const { basis, section, amounts, rows } = it.meta, P = panels[basis], metric = it.meta.metric || (section === "current_liabilities" ? "borrowings_current" : "borrowings_non_current");
      if (!P) continue;
      const R = (P.rows[metric] = P.rows[metric] || {});
      for (const [fy, v] of Object.entries(amounts)) {
        R[fy] = (isNum(R[fy]) ? R[fy] : 0) + v;
        const o = rows[fy];
        if (o) sources.push({ ...o, metric, kind: o.col === 0 ? "own report" : "comparative only", v });
      }
    }
  }

  /** What a reader of the valuation should know about the figures under it (A4: failed checks reach the valuation). */
  function valuationNotes(basis, panels, findings, items, setup) {
    const P = panels[basis], y1 = P.years[P.years.length - 1], out = [], mine = findings.filter((x) => x.basis === basis);
    const failed = mine.filter((x) => x.severity === "error" && x.rule !== "completeness"), yrs = [...new Set(failed.map((x) => x.fy))].sort();
    if (failed.length) out.push(`${failed.length} accounting check${failed.length > 1 ? "s" : ""} failed for ${yrs.join(", ")}, so this value may rest on a misread figure. See Decisions.`);
    const gap = mine.filter((x) => x.rule === "lines_vs_total" && x.fy === y1);
    if (gap.length) out.push(`Part of the ${y1} balance sheet was not read, so a debt or an asset may be missing here. See Decisions.`);
    const lack = mine.find((x) => x.rule === "completeness" && x.severity === "error" && x.fy === y1);
    if (lack) out.push(`Some ${y1} figures were not found: ${(lack.detail.missing || []).map((k) => k.replace(/_/g, " ")).join(", ")}.`);
    for (const it of items) if (it.kind === "debt_line" && it.meta.basis === basis && isNum(it.meta.amounts[y1])) {
      out.push(`"${it.meta.label}" (₹${fmt2(it.meta.amounts[y1])} cr) ${counts(it) ? "is counted as debt" : "looks like debt but is not counted"}. See Decisions.`);
    }
    for (const it of items) if (it.kind === "lease_line" && it.meta.basis === basis && isNum(it.meta.amounts[y1]))
      out.push(`"${it.meta.label}" (₹${fmt2(-it.meta.amounts[y1])} cr) ${counts(it) ? "is counted as a lease payment" : "looks like a lease payment but is not counted"}. See Decisions.`);
    const lost = missingYears(P.years);
    if (lost.length) out.push(`${lost.join(", ")} ${lost.length > 1 ? "are" : "is"} missing. Growth across the gap is shown as a yearly rate.`);
    const F1 = setup.facts, none = (k) => !(P.rows[k] && isNum(P.rows[k][y1]));
    if (F1.leases > 0.02 * (F1.rev || Infinity) && P.rows.cash_from_operations && none("lease_principal_paid") && none("lease_interest_paid")) out.push(`There are lease liabilities of ₹${fmt2(F1.leases)} cr, but no lease payments were found, so cash flow may look too high.`);
    if (setup.guessed) out.push(`The report reads like ${setup.guessed === "bank" ? "a bank or lender" : "an insurer"}, so that company type was chosen. If that is wrong, change it on the Market tab.`);
    return out;
  }

  // ------------------------------------------------------------------ validation rules
  const TOL = 0.005, FLOOR = 0.05;
  const close = (a, b, tol = TOL, floor = FLOOR) => Math.abs(a - b) <= Math.max(floor, tol * Math.max(Math.abs(a), Math.abs(b)));
  const has = (m, ...ks) => ks.every((k) => isNum(m[k]));

  function tie(rule, label, calc, reported, fy, basis, sev = "error") {
    const ok = close(calc, reported);
    return F(rule, ok ? "info" : sev, `${label}: computed ${fmt2(calc)} vs reported ${fmt2(reported)}`, fy, basis, !ok,
      { computed: calc, reported });
  }

  function checkYear(m, fy, basis, required, hasCF = true) {
    const out = [];
    if (has(m, "total_assets", "total_equity_and_liabilities"))
      out.push(tie("balance_sheet", "Total assets = Total equity & liabilities", m.total_equity_and_liabilities, m.total_assets, fy, basis));
    else if (has(m, "total_assets", "total_equity", "total_liabilities"))
      out.push(tie("balance_sheet", "Assets = Liabilities + Equity", m.total_equity + m.total_liabilities, m.total_assets, fy, basis));
    else out.push(F("balance_sheet", "warning", "Cannot test A = L + E (totals missing)", fy, basis, true));

    if (has(m, "cash_opening", "cash_net_change", "cash_closing"))
      out.push(tie("cash_flow", "Opening + net change (+FX) = closing cash", m.cash_opening + m.cash_net_change + (m.cash_fx_and_other || 0), m.cash_closing, fy, basis));
    else if (hasCF) out.push(F("cash_flow", "warning", "Cannot reconcile cash (opening/closing/change missing)", fy, basis, true));
    if (has(m, "cash_from_operations", "cash_from_investing", "cash_from_financing", "cash_net_change"))
      out.push(tie("cash_flow", "CFO + CFI + CFF = net change", m.cash_from_operations + m.cash_from_investing + m.cash_from_financing, m.cash_net_change, fy, basis));
    if (has(m, "cash_closing", "cash_and_equivalents")) {
      const f = tie("cross_statement", "Cash flow closing cash = balance sheet cash", m.cash_closing, m.cash_and_equivalents, fy, basis, "warning");
      if (f.severity !== "info") f.message += " (often overdrafts netted in cash flow; confirm)";
      out.push(f);
    }

    if (has(m, "total_income", "total_expenses", "profit_before_tax")) {
      const pbeit = m.total_income - m.total_expenses;
      if (has(m, "profit_before_exceptional_and_tax"))
        out.push(tie("income_statement", "Total income - total expenses = profit before exceptional items", pbeit, m.profit_before_exceptional_and_tax, fy, basis));
      const exc = has(m, "exceptional_items") ? m.exceptional_items : 0;
      if (close(pbeit - exc, m.profit_before_tax)) out.push(F("income_statement", "info", "PBT ties" + (exc ? " (exceptional item read as a charge)" : ""), fy, basis));
      else if (exc && close(pbeit + exc, m.profit_before_tax)) out.push(F("income_statement", "info", "PBT ties (exceptional item read as a gain)", fy, basis));
      else out.push(tie("income_statement", "PBT build-up", pbeit - exc, m.profit_before_tax, fy, basis));
    } else out.push(F("income_statement", "warning", "Cannot test PBT build-up (components missing)", fy, basis, true));
    if (has(m, "profit_before_tax", "tax_expense", "profit_after_tax"))
      out.push(tie("income_statement", "PBT - tax = PAT", m.profit_before_tax - m.tax_expense, m.profit_after_tax, fy, basis));
    if (has(m, "profit_before_tax", "cf_profit_before_tax"))
      out.push(tie("cross_statement", "Cash flow PBT = P&L PBT", m.cf_profit_before_tax, m.profit_before_tax, fy, basis));
    if (has(m, "eps_basic_diluted", "shares_basic_nos", "profit_after_tax") && m.shares_basic_nos > 0) {
      const implied = (m.eps_basic_diluted * m.shares_basic_nos) / 1e7; // EPS in rupees x shares -> crore
      if (close(implied, m.profit_after_tax, 0.02, 0.005)) out.push(F("eps", "info", "EPS × shares = profit", fy, basis));
      else {
        const tci = has(m, "total_comprehensive_income") && close(implied, m.total_comprehensive_income, 0.02, 0.005);
        out.push(F("eps", "warning", `EPS × shares = ₹${fmt2(implied)} cr but profit is ₹${fmt2(m.profit_after_tax)} cr${tci ? "; it matches total comprehensive income, so the reported EPS looks computed on the wrong profit" : ""}`,
          fy, basis, false, { computed: implied, reported: m.profit_after_tax }));
      }
    } else if (has(m, "eps_basic_diluted", "profit_after_tax") && m.eps_basic_diluted > 0) {
      const v = sharesFromEps(m.eps_basic_diluted, m.profit_after_tax, m.total_comprehensive_income, m.equity_share_capital, m.profit_owners);
      if (v.from === "comprehensive income / EPS")
        out.push(F("eps", "warning", `EPS ₹${fmt2(m.eps_basic_diluted)} matches total comprehensive income (₹${fmt2(m.total_comprehensive_income)} cr), not profit (₹${fmt2(m.profit_after_tax)} cr): ` +
          `comprehensive income / EPS gives ${Math.round(v.shares * 1e7).toLocaleString("en-IN")} shares, which fits share capital at ₹${v.fv} face value, so that count is used`,
          fy, basis, false, { computed: v.shares, reported: m.profit_after_tax / m.eps_basic_diluted }));
    }

    if (required) {
      const missing = Object.values(required).flat().filter((k) => !isNum(m[k]));
      out.push(missing.length
        ? F("completeness", "error", `Required metrics missing: ${missing.join(", ")}`, fy, basis, true, { missing })
        : F("completeness", "info", "All required metrics present", fy, basis));
    }
    return out;
  }

  function validate(panels, required = RULES.REQUIRED) {
    const out = [];
    for (const [basis, P] of Object.entries(panels)) {
      const hasCF = Object.keys(P.rows).some((k) => RULES.METRICS[k] && RULES.METRICS[k].statement === "cash_flow");
      const req = hasCF || !required ? required : Object.fromEntries(Object.entries(required).filter(([st]) => st !== "cash_flow"));
      if (!hasCF) out.push(F("completeness", "info", "No cash flow statement supplied: cash-flow measures are left blank", "", basis));
      for (const fy of P.years) {
        const m = {};
        for (const [k, row] of Object.entries(P.rows)) if (isNum(row[fy])) m[k] = row[fy];
        out.push(...checkYear(m, fy, basis, req, hasCF));
      }
    }
    return out;
  }

  // ------------------------------------------------------------------ derived figures
  const yearNo = (fy) => +String(fy).slice(2);
  /** The year before, only if it was supplied: a gap is never treated as one year. */
  const yearBefore = (Y, y) => { const p = Y[Y.indexOf(y) - 1]; return p && yearNo(y) - yearNo(p) === 1 ? p : undefined; };
  const missingYears = (Y) => { const out = []; for (let i = 1; i < Y.length; i++) for (let n = yearNo(Y[i - 1]) + 1; n < yearNo(Y[i]); n++) out.push(`FY${n}`); return out; };

  /** Adds d_* rows (derived, never mistaken for reported facts). Missing inputs give NaN. */
  function addDerived(P) {
    const R = P.rows, Y = P.years;
    const g = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : NaN);
    const z = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : 0); // optional component: absent = nil
    const has = (k) => !!R[k];
    const set = (k, f) => { R[k] = {}; for (const y of Y) { const v = f(y); if (isNum(v)) R[k][y] = v; } };
    if (has("equity_share_capital") && has("other_equity"))
      set("d_total_equity", (y) => g("equity_share_capital", y) + g("other_equity", y) + z("non_controlling_interest", y));
    set("d_borrowings", (y) => z("borrowings_current", y) + z("borrowings_non_current", y));
    set("d_lease_liabilities", (y) => z("lease_liabilities_current", y) + z("lease_liabilities_non_current", y));
    if (has("cash_and_equivalents"))
      set("d_cash_and_liquid_investments", (y) => g("cash_and_equivalents", y) + z("current_investments", y) + z("other_bank_balances", y));
    if (["total_income", "total_expenses", "finance_costs", "depreciation_amortisation", "other_income"].every(has)) {
      set("d_ebitda", (y) => g("total_income", y) - g("total_expenses", y) + g("finance_costs", y) + g("depreciation_amortisation", y) - g("other_income", y)
        + z("d_exceptional_in_ebitda", y)); // exceptional items decided "Recurring" count as operating costs
      set("d_ebit", (y) => g("d_ebitda", y) - g("depreciation_amortisation", y));
    }
    if (has("tax_expense") && has("profit_before_tax")) set("d_effective_tax_rate", (y) => g("tax_expense", y) / g("profit_before_tax", y));
    if (has("cash_from_operations") && has("capex")) {
      set("d_fcf_pre_lease", (y) => g("cash_from_operations", y) + g("capex", y)); // capex printed negative
      set("d_fcf_post_lease", (y) => g("d_fcf_pre_lease", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y));
    }
    if (has("trade_receivables")) set("d_trade_payables", (y) => (z("trade_payables_msme", y) + z("trade_payables_others", y)) || z("trade_payables_total", y));
    if (!has("capex") && has("ppe") && has("depreciation_amortisation")) {
      const fa = (y) => z("ppe", y) + z("cwip", y) + z("other_intangible_assets", y);
      set("d_capex_bs", (y) => { const p = yearBefore(Y, y); return p ? fa(y) - fa(p) + g("depreciation_amortisation", y) : NaN; });
    }
    return P;
  }

  // ------------------------------------------------------------------ ratios
  const RATIO_DEFS = [
    ["Revenue growth", "pct", "Revenue from operations / prior year - 1"],
    ["EBITDA margin", "pct", "EBITDA / revenue. EBITDA = total income - total expenses + finance costs + D&A - other income (before exceptional items, after Ind AS 116)"],
    ["EBIT margin", "pct", "(EBITDA - D&A) / revenue"],
    ["PAT margin", "pct", "Profit for the year / revenue"],
    ["Effective tax rate", "pct", "Total tax expense / profit before tax"],
    ["ROE", "pct", "PAT / average total equity (opening and closing)"],
    ["ROCE (pre-tax)", "pct", "EBIT / average (equity + borrowings + lease liabilities)"],
    ["Receivable days", "days", "Trade receivables / revenue x 365 (closing balance)"],
    ["Capex / revenue", "pct", "Payments for PP&E and intangibles / revenue"],
    ["CFO / EBITDA", "x", "Net cash from operating activities / EBITDA"],
    ["FCF after leases", "cr", "CFO - capex - lease principal - lease interest"],
    ["Net debt excl. leases", "cr", "Borrowings - cash - current investments - other bank balances"],
    ["Net debt incl. leases", "cr", "Net debt excl. leases + lease liabilities"],
    ["Net debt incl. leases / EBITDA", "x", "Net debt including lease liabilities / EBITDA"],
    ["Interest cover", "x", "EBIT / finance costs"],
    ["Dividend payout", "pct", "Dividends paid / PAT"],
  ];

  function ratios(P) {
    const Y = P.years, R = P.rows;
    const g = (k, y) => (R[k] && isNum(R[k][y]) ? R[k][y] : NaN);
    const prev = (y) => yearBefore(Y, y);
    const avg = (k, y, f) => { const p = prev(y); return p ? (f(y) + f(p)) / 2 : NaN; };
    const eq = (y) => g("d_total_equity", y);
    const cap = (y) => g("d_total_equity", y) + g("d_borrowings", y) + g("d_lease_liabilities", y);
    const nd = (y) => g("d_borrowings", y) - g("d_cash_and_liquid_investments", y);
    const f = {
      "Revenue growth": (y) => (prev(y) ? g("revenue_from_operations", y) / g("revenue_from_operations", prev(y)) - 1 : NaN),
      "EBITDA margin": (y) => g("d_ebitda", y) / g("revenue_from_operations", y),
      "EBIT margin": (y) => g("d_ebit", y) / g("revenue_from_operations", y),
      "PAT margin": (y) => g("profit_after_tax", y) / g("revenue_from_operations", y),
      "Effective tax rate": (y) => g("d_effective_tax_rate", y),
      "ROE": (y) => g("profit_after_tax", y) / avg("eq", y, eq),
      "ROCE (pre-tax)": (y) => g("d_ebit", y) / avg("cap", y, cap),
      "Receivable days": (y) => (g("trade_receivables", y) / g("revenue_from_operations", y)) * 365,
      "Capex / revenue": (y) => -g("capex", y) / g("revenue_from_operations", y),
      "CFO / EBITDA": (y) => g("cash_from_operations", y) / g("d_ebitda", y),
      "FCF after leases": (y) => g("d_fcf_post_lease", y),
      "Net debt excl. leases": (y) => nd(y),
      "Net debt incl. leases": (y) => nd(y) + g("d_lease_liabilities", y),
      "Net debt incl. leases / EBITDA": (y) => (nd(y) + g("d_lease_liabilities", y)) / g("d_ebitda", y),
      "Interest cover": (y) => g("d_ebit", y) / g("finance_costs", y),
      "Dividend payout": (y) => -g("dividends_paid", y) / g("profit_after_tax", y),
    };
    const out = {};
    for (const [name] of RATIO_DEFS) {
      out[name] = {};
      for (const y of Y) { const v = f[name](y); if (isNum(v)) out[name][y] = v; }
    }
    return out;
  }

  // ------------------------------------------------------------------ review items and decisions
  function buildReviewItems(panels, sources, findings, unknown = { debt: [], lease: [], odd: [] }) {
    const items = [];
    const add = (item, detail, options, kind, meta = {}) =>
      items.push({ id: `${kind}:${items.length}`, item, detail, options, kind, meta, status: "Pending", decision: "", note: "" });
    add("Primary reporting basis", "Which statements drive the analysis, charts, report and deck.", "Consolidated / Standalone",
      "primary_basis", { bases: Object.keys(panels).sort() });
    add("EBITDA definition", "Before exceptional items, after Ind AS 116 (lease costs in D&A and finance costs).", "Accept / Change", "ebitda_definition");

    const exc = {}, rev = {};
    const allYears = [...new Set(Object.values(panels).flatMap((P) => P.years))].sort();
    for (const [basis, P] of Object.entries(panels)) {
      for (const [fy, v] of Object.entries((P.rows.exceptional_items) || {})) if (isNum(v) && v) (exc[fy] = exc[fy] || {})[basis] = v;
      rev[basis] = P.rows.revenue_from_operations || {};
    }
    const yearsWith = Object.keys(exc).sort();
    for (const fy of yearsWith) {
      const amounts = Object.entries(exc[fy]).sort().map(([b, v]) => `${b} ₹${fmt2(v)} cr`).join(", ");
      add(`Exceptional item ${fy}`, `${amounts}; reduces PBT. Excluded from EBITDA unless treated as recurring.`, "One-off / Recurring",
        "exceptional", { fy, amounts: exc[fy], yearsWith, allYears, revenue: Object.fromEntries(Object.keys(exc[fy]).map((b) => [b, rev[b][fy]])) });
    }
    const ownYears = new Set(sources.filter((s) => s.kind === "own report").map((s) => s.fy));
    for (const fy of [...new Set(sources.map((s) => s.fy))].filter((fy) => !ownYears.has(fy)).sort())
      add(`${fy} from comparative column only`, `No ${fy} annual report supplied; figures come from the next year's comparative column.`,
        "Accept / Supply the report", "comparative_only", { fy });
    const conflicts = new Map();
    for (const f of findings.filter((x) => x.rule === "source_conflict")) {
      const d = f.detail, k = `${f.fy}|${f.basis}|${d.stmt}|${d.used}|${d.other}`;
      if (!conflicts.has(k)) conflicts.set(k, { fy: f.fy, basis: f.basis, stmt: d.stmt, used: d.used, other: d.other, usedAudited: d.usedAudited, usedOcr: d.usedOcr, list: [] });
      conflicts.get(k).list.push(d);
    }
    const STL = { balance_sheet: "Balance sheet", income_statement: "Profit and loss", cash_flow: "Cash flow" };
    for (const c of conflicts.values()) {
      const eg = c.list.slice(0, 3).map((d) => `${d.metric.replace(/_/g, " ")} ₹${fmt2(d.a)} cr vs ₹${fmt2(d.b)} cr`).join("; ");
      add(`${STL[c.stmt] || c.stmt} ${c.fy}: files disagree`, `${c.list.length} line${c.list.length > 1 ? "s" : ""} differ between ${c.used} and ${c.other} (${eg}${c.list.length > 3 ? "; …" : ""}).`,
        `Use ${c.used} / Use ${c.other}`, "conflict", c);
    }
    const spread = (a) => Object.keys(a).sort().map((y) => `${y} ₹${fmt2(Math.abs(a[y]))} cr`).join(", ");
    for (const e of unknown.debt) add(`"${e.label}" (${e.basis})`, `This line is not in the tool's dictionary, but it reads like borrowed money: ${spread(e.amounts)}.${e.unsure ? " Borrowings were also read, and this may already be part of them." : ""}`,
      "Count as debt / Leave out", "debt_line", e);
    for (const e of unknown.lease) add(`"${e.label}" (${e.basis})`, `This line is not in the tool's dictionary, but it reads like a lease payment: ${spread(e.amounts)}.`,
      "Count as lease payment / Leave out", "lease_line", e);
    for (const e of unknown.odd) add(`"${e.label}" (${e.basis})`, `This line is not in the tool's dictionary, so the analysis does not use it: ${spread(e.amounts)}.`,
      "Fine to leave out / Needs correcting", "unknown_line", e);
    for (const f of findings) {
      if (!f.needsReview || f.rule === "source_conflict") continue;
      const d = f.detail || {};
      if (f.rule === "restatement")
        add(`Restatement ${d.metric} ${f.fy} (${f.basis})`, f.message, "Keep original / Use restated", "restatement", { own: d.own, restated: d.restated });
      else if (f.rule === "completeness")
        add(`Missing figures ${f.fy} (${f.basis})`, f.message, "Locate / Accept gap", "missing", { missing: d.missing || [] });
      else add(`${cap1(f.rule.replace(/_/g, " "))} ${f.fy} (${f.basis})`, f.message, "Accept with note / Correct / Exclude", "validation",
        { computed: d.computed, reported: d.reported });
    }
    return items;
  }

  function decide(it, pol) {
    const k = it.kind, m = it.meta;
    if (k === "primary_basis") {
      const r = pol.primary_basis;
      const pick = m.bases.includes(r.prefer) ? r.prefer : m.bases[0];
      return [cap1(pick), `Rule primary_basis: prefer ${r.prefer}. ${r.why}`];
    }
    if (k === "ebitda_definition") return pol.ebitda_definition.accept_default ? ["Accept", `Rule ebitda_definition. ${pol.ebitda_definition.why}`] : null;
    if (k === "exceptional") {
      const r = pol.exceptional_items;
      const win = m.allYears.slice(-r.window_years);
      const n = win.filter((y) => m.yearsWith.includes(y)).length;
      const sizes = Object.entries(m.amounts).filter(([b]) => m.revenue[b]).map(([b, v]) => (Math.abs(v) / m.revenue[b]) * 100);
      const mx = sizes.length ? Math.max(...sizes) : null;
      const sizeTxt = mx === null ? "" : ` Size ${mx.toFixed(2)}% of revenue${mx < r.immaterial_pct_of_revenue ? " (immaterial)" : ""}.`;
      if (n >= r.recurring_if_years_in_window)
        return ["Recurring", `Rule exceptional_items: present in ${n} of the last ${win.length} years (threshold ${r.recurring_if_years_in_window}), so treated as recurring.${sizeTxt}`];
      return ["One-off", `Rule exceptional_items: present in ${n} of the last ${win.length} years (below ${r.recurring_if_years_in_window}), so treated as one-off.${sizeTxt} ${r.why}`];
    }
    if (k === "comparative_only") return pol.comparative_only_year.accept ? ["Accept", `Rule comparative_only_year. ${pol.comparative_only_year.why}`] : null;
    if (k === "conflict") {
      const r = pol.source_conflict || {};
      return r.prefer === "audited" && m.usedAudited
        ? [`Use ${m.used}`, `Rule source_conflict: ${m.used} includes the auditor's report.${m.usedOcr ? " Its figures were read from a scan, so the checks matter." : ""} ${r.why || ""}`.trim()] : null;
    }
    if (k === "restatement") {
      const r = pol.restatement;
      if (m.own && isNum(m.restated)) {
        const d = (Math.abs(m.restated - m.own) / Math.abs(m.own)) * 100;
        if (d <= r.tolerance_pct) return ["Keep original", `Rule restatement: difference ${d.toFixed(2)}% is within ${r.tolerance_pct}%. ${r.why}`];
      }
      return null;
    }
    if (k === "debt_line") {
      const r = pol.unknown_debt || RULES.POLICY.unknown_debt;
      return m.unsure || !r.count_as_debt ? null : ["Count as debt", `Rule unknown_debt. ${r.why}`]; // unsure: it may already be counted, so a person decides
    }
    if (k === "lease_line") {
      const r = pol.unknown_lease || RULES.POLICY.unknown_lease;
      return r.count_as_lease ? ["Count as lease payment", `Rule unknown_lease. ${r.why}`] : null;
    }
    if (k === "validation") {
      const r = pol.validation_failure;
      if (isNum(m.computed) && isNum(m.reported) && Math.max(Math.abs(m.computed), Math.abs(m.reported)) > 0) {
        const gap = (Math.abs(m.computed - m.reported) / Math.max(Math.abs(m.computed), Math.abs(m.reported))) * 100;
        if (gap <= r.materiality_pct) return ["Accept with note", `Rule validation_failure: gap ${gap.toFixed(2)}% within ${r.materiality_pct}%. ${r.why}`];
      }
      return null;
    }
    return null; // missing figures and anything unknown: a person decides
  }

  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /** Settle items with the policy. Items a person already decided ("manual") are left alone. */
  function applyPolicy(items, pol = RULES.POLICY) {
    return items.map((it) => {
      if (it.manual) return it;
      const x = { ...it, status: "Pending", decision: "", note: "" };
      if (pol.auto_mode) {
        const d = decide(x, pol);
        if (d) { x.status = "Auto-approved"; x.decision = d[0]; x.note = `${d[1]} [policy ${pol.version}]`; }
        else x.note = "No rule can settle this safely; please check the PDF page.";
      }
      return x;
    });
  }

  function primaryBasis(items, available) {
    const it = items.find((i) => i.kind === "primary_basis" && i.decision);
    const b = it ? String(it.decision).toLowerCase() : null;
    if (b && available.includes(b)) return b;
    return available.includes("consolidated") ? "consolidated" : available[0];
  }
  /** The basis to analyse: as decided, unless it has no revenue at all while another basis does. */
  function usableBasis(items, panels) {
    const bases = Object.keys(panels).sort(), b = primaryBasis(items, bases);
    const hasRev = (k) => panels[k] && panels[k].rows.revenue_from_operations && Object.values(panels[k].rows.revenue_from_operations).some(isNum);
    return hasRev(b) ? b : bases.find(hasRev) || b;
  }

  // ------------------------------------------------------------------ quality scorecard
  function qualityChecks(P, R, items, findings, Q = RULES.QUALITY) {
    const Y = P.years, y1 = Y[Y.length - 1];
    const g = (k, y) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : NaN);
    const r = (name, y) => (R[name] && isNum(R[name][y]) ? R[name][y] : NaN);
    const last3 = Y.slice(-3);
    const out = [];
    const pct = (v) => `${(v * 100).toFixed(1)}%`;
    const add = (id, title, status, value, detail) => out.push({ id, title, status, value, detail, why: (Q[id] || {}).why || "" });
    const grade = (v, pass, flag, higherIsBetter) => !isNum(v) ? "na"
      : higherIsBetter ? (v >= pass ? "pass" : v >= flag ? "watch" : "flag")
        : (v <= pass ? "pass" : v <= flag ? "watch" : "flag");

    const cc = last3.map((y) => r("CFO / EBITDA", y)).filter(isNum);
    const ccAvg = cc.length ? cc.reduce((a, b) => a + b, 0) / cc.length : NaN;
    add("cash_conversion", "Cash conversion", grade(ccAvg, Q.cash_conversion.pass, Q.cash_conversion.flag, true),
      isNum(ccAvg) ? `${ccAvg.toFixed(2)}x` : "–", `Operating cash flow / EBITDA, average of ${last3[0]}–${y1}.`);

    const zz = (k, y) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    const cfYears = Y.filter((y) => isNum(g("cash_from_operations", y)) && isNum(g("profit_after_tax", y)));
    const cfo = cfYears.map((y) => g("cash_from_operations", y) + zz("lease_principal_paid", y) + zz("lease_interest_paid", y)).reduce((a, b) => a + b, 0);
    const pat = cfYears.map((y) => g("profit_after_tax", y)).reduce((a, b) => a + b, 0);
    const pb = cfYears.length && pat > 0 ? cfo / pat : NaN;
    add("profit_backed", "Profit backed by cash", grade(pb, Q.profit_backed.pass, Q.profit_backed.flag, true),
      isNum(pb) ? `${pb.toFixed(2)}x` : "–", `Cumulative operating cash flow after lease payments / cumulative profit, ${Y[0]}–${y1}.`);

    const yp = yearBefore(Y, y1);
    const avgTA = yp ? (g("total_assets", y1) + g("total_assets", yp)) / 2 : NaN;
    const accr = (g("profit_after_tax", y1) - g("cash_from_operations", y1)) / avgTA;
    add("accruals", "Accruals", grade(accr, Q.accruals.pass, Q.accruals.flag, false), isNum(accr) ? pct(accr) : "–",
      `(Profit - operating cash flow) / average total assets, ${y1}. Negative means cash exceeded profit.`);

    const base = Y[Math.max(0, Y.length - 4)];
    const rdDelta = r("Receivable days", y1) - r("Receivable days", base);
    add("receivable_days", "Receivable days", grade(rdDelta, Q.receivable_days.pass, Q.receivable_days.flag, false),
      isNum(rdDelta) ? `${r("Receivable days", y1).toFixed(0)} days (${rdDelta >= 0 ? "+" : ""}${rdDelta.toFixed(0)} vs ${base})` : "–",
      `Change in receivable days from ${base} to ${y1}.`);

    const trg = yp ? g("trade_receivables", y1) / g("trade_receivables", yp) - 1 : NaN;
    const gap = (trg - r("Revenue growth", y1)) * 100;
    add("receivables_vs_sales", "Receivables vs sales growth", grade(gap, Q.receivables_vs_sales.pass, Q.receivables_vs_sales.flag, false),
      isNum(gap) ? `${gap >= 0 ? "+" : ""}${gap.toFixed(1)} pp` : "–", `Receivables growth minus revenue growth, ${y1}.`);

    const lev = r("Net debt incl. leases / EBITDA", y1);
    add("leverage", "Leverage", grade(lev, Q.leverage.pass, Q.leverage.flag, false), isNum(lev) ? `${lev.toFixed(2)}x` : "–",
      `Net debt including lease liabilities / EBITDA, ${y1}.`);

    const ic = r("Interest cover", y1);
    add("interest_cover", "Interest cover", grade(ic, Q.interest_cover.pass, Q.interest_cover.flag, true), isNum(ic) ? `${ic.toFixed(1)}x` : "–",
      `EBIT / finance costs, ${y1}.`);

    const oi = g("other_income", y1) / g("profit_before_tax", y1);
    add("other_income", "Reliance on other income", grade(oi, Q.other_income.pass, Q.other_income.flag, false), isNum(oi) ? pct(oi) : "–",
      `Other income / profit before tax, ${y1}.`);

    const etr = r("Effective tax rate", y1), T = Q.tax_rate;
    const etrS = !isNum(etr) || g("profit_before_tax", y1) <= 0 ? "na"
      : etr >= T.low && etr <= T.high ? "pass" : etr >= T.flag_low && etr <= T.flag_high ? "watch" : "flag";
    add("tax_rate", "Effective tax rate", etrS, isNum(etr) ? pct(etr) : "–", `Total tax / profit before tax, ${y1}.`);

    const mt = (r("EBITDA margin", base) - r("EBITDA margin", y1)) * 100;
    add("margin_trend", "EBITDA margin trend", grade(mt, Q.margin_trend.pass, Q.margin_trend.flag, false),
      isNum(mt) ? `${mt > 0 ? "−" : "+"}${Math.abs(mt).toFixed(1)} pp since ${base}` : "–", `Change in EBITDA margin from ${base} to ${y1}.`);

    const dp = r("Dividend payout", y1);
    add("dividend_payout", "Dividend payout", !isNum(dp) ? "na" : dp > Q.dividend_payout.flag ? "flag" : "pass", isNum(dp) ? pct(dp) : "–",
      `Dividends paid / profit, ${y1}.`);

    const exc = items.filter((i) => i.kind === "exceptional");
    const rec = exc.some((i) => i.decision === "Recurring");
    add("exceptional_frequency", "Exceptional items", rec ? "flag" : exc.length >= Q.exceptional_frequency.watch ? "watch" : "pass",
      `${exc.length} of ${Y.length} years`, rec ? "Treated as recurring by the decision rules." : "Years with separately disclosed exceptional items.");

    const errs = findings.filter((f) => f.severity === "error").length;
    out.push({ id: "data_integrity", title: "Accounts tie out", status: errs ? "flag" : "pass", value: errs ? `${errs} failed` : "All checks pass",
      detail: "Balance sheet, cash reconciliation and profit build-up checks across all years.", why: "Figures that don't tie out may be misread; fix before relying on the analysis." });
    return out;
  }

  // ------------------------------------------------------------------ valuation
  /*
   * Framework (Koller/McKinsey value drivers, CFA FCFF, Damodaran inputs):
   *  - Leases: cash flows are AFTER lease payments (a pre-Ind AS 116 view), so lease liabilities
   *    are not deducted again in the equity bridge and are not in WACC debt.
   *  - Years 1-5 grow at the near-term rate, years 6-10 fade linearly to terminal growth.
   *  - Cash EBITDA margin (after lease payments) moves from today's level to a target by year 5.
   *  - Terminal value = NOPAT(n+1) x (1 - g / RONIC) / (WACC - g): growth must be paid for.
   *  - Mid-year convention: value x (1 + WACC)^0.5.
   */
  const VCFG = () => RULES.VALUATION;
  const mean = (a) => { const b = a.filter(isNum); return b.length ? b.reduce((x, y) => x + y, 0) / b.length : NaN; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const r4 = (v) => (isNum(v) ? Math.round(v * 10000) / 10000 : v);

  /**
   * Shares (crore) when no count is printed: profit / EPS, unless that fails to match the share capital at any
   * usual face value while comprehensive income / EPS does (a common SME slip: EPS worked out on total comprehensive income).
   */
  function sharesFromEps(eps, pat, tci, capital, owners) {
    // a loss over a negative EPS gives the count just as a profit over a positive one does; opposite signs give nothing
    const usable = isNum(eps) && isNum(pat) && eps !== 0 && pat / eps > 0;
    const out = { shares: usable ? pat / eps : NaN, from: eps < 0 ? "loss / EPS" : "profit / EPS" };
    if (!(usable && isNum(capital) && capital > 0)) return out;
    const fits = (n) => [10, 1, 2, 5, 100].find((fv) => Math.abs(n * fv - capital) <= 0.01 * capital);
    if (fits(pat / eps) !== undefined) return out;
    // consolidated EPS is on the owners' share of profit; an SME slip is EPS on total comprehensive income
    for (const [p, from] of [[owners, "owners' profit / EPS"], [tci, "comprehensive income / EPS"]]) {
      if (!isNum(p) || Math.abs(p - pat) <= 0.02 * Math.max(Math.abs(pat), 1e-9)) continue;
      const fv = fits(p / eps);
      if (fv !== undefined) return { shares: p / eps, from, fv };
    }
    return out;
  }

  /** Facts the valuation needs, from the primary-basis statements (latest year). */
  function companyFacts(P) {
    const Y = P.years, y1 = Y[Y.length - 1];
    const g = (k, y = y1) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : NaN);
    const z = (k, y = y1) => (P.rows[k] && isNum(P.rows[k][y]) ? P.rows[k][y] : 0);
    const cashEbitda = (y) => g("d_ebitda", y) + z("lease_principal_paid", y) + z("lease_interest_paid", y);
    const rev = g("revenue_from_operations"), eps = g("eps_basic_diluted"), pat = g("profit_after_tax"), nos = g("shares_basic_nos");
    const viaEps = sharesFromEps(eps, pat, g("total_comprehensive_income"), g("equity_share_capital"), g("profit_owners"));
    const shares = isNum(nos) && nos > 0 ? nos / 1e7 : viaEps.shares; // crore shares: the printed count if there is one
    const f = {
      year: y1, rev, ebitda: g("d_ebitda"), cashEbitda: cashEbitda(y1), pat, shares,
      // EPS for multiples: the printed one, or profit / shares when the printed EPS does not tie to profit
      ...((calc) => (isNum(eps) && isNum(calc) && Math.abs(eps - calc) > Math.max(0.02 * Math.abs(calc), 0.005)
        ? { eps: calc, epsReported: eps, epsFrom: "profit / shares" } : { eps: isNum(eps) ? eps : calc, epsReported: eps, epsFrom: isNum(eps) ? "reported" : "profit / shares" }))(shares > 0 && isNum(pat) ? (isNum(g("profit_owners")) ? g("profit_owners") : pat) / shares : NaN),
      epsProfit: isNum(g("profit_owners")) ? "profit_owners" : "profit_after_tax",
      equity: g("d_total_equity"), borrowings: z("d_borrowings"), leases: z("d_lease_liabilities"),
      cashLiquid: z("d_cash_and_liquid_investments"), nci: z("non_controlling_interest"),
      dividends: P.rows.dividends_paid ? -z("dividends_paid") : NaN, fcfAfterLeases: g("d_fcf_post_lease"), nYears: Y.length,
      sharesFrom: isNum(nos) && nos > 0 ? "count" : viaEps.from,
    };
    f.netCash = f.cashLiquid - f.borrowings;
    f.m0 = f.cashEbitda / rev;
    const hist = Y.map((y) => ({ y, rev: g("revenue_from_operations", y), m: cashEbitda(y) / g("revenue_from_operations", y),
      dep: (g("depreciation_amortisation", y) + z("lease_principal_paid", y)) / g("revenue_from_operations", y),
      capex: (isNum(g("capex", y)) ? -g("capex", y) : g("d_capex_bs", y)) / g("revenue_from_operations", y),
      // invested capital after leases: equity + borrowings - cash and liquid investments
      capital: g("d_total_equity", y) + z("d_borrowings", y) - z("d_cash_and_liquid_investments", y) }));
    const cagr = (n) => { const i = Y.length - 1 - n, span = i >= 0 ? yearNo(y1) - yearNo(Y[i]) : 0; return span > 0 && hist[i].rev > 0 ? (rev / hist[i].rev) ** (1 / span) - 1 : NaN; };
    f.cagrAll = cagr(Y.length - 1);
    f.cagr3 = cagr(Math.min(3, Y.length - 1));
    const last5 = hist.slice(-5), last3 = hist.slice(-3);
    f.marginHist = hist.map((h) => [h.y, h.m]);
    f.history = hist.map((h, i) => ({ ...h, g: i && hist[i - 1].rev > 0 ? (h.rev / hist[i - 1].rev) ** (1 / (yearNo(h.y) - yearNo(hist[i - 1].y))) - 1 : NaN })); // across a gap: the yearly rate
    // Median growth and margins, so that one unusual year (a slump or a boom) does not set the forecast.
    f.gMedian = qtile(f.history.map((h) => h.g), 0.5);
    const ms = last5.map((h) => h.m).filter(isNum);
    f.mMid = qtile(ms, 0.5); f.mLow = ms.length ? Math.min(...ms) : NaN; f.mHigh = qtile(ms, 0.75); f.mPeak = ms.length ? Math.max(...ms) : NaN;
    f.dep = mean(last3.map((h) => h.dep)); f.capex = mean(last3.map((h) => h.capex));
    if (!isNum(f.dep)) f.dep = 0;
    // Revenue per ₹1 of invested capital. Growth has to be paid for: new sales need new capital at this ratio.
    const V0 = VCFG(), turn = last5.map((h) => (h.rev > 0 && isNum(h.capital) ? (h.capital > 0 ? Math.min(V0.capital_cap, h.rev / h.capital) : V0.capital_cap) : NaN)).filter(isNum);
    f.s2cMid = turn.length ? qtile(turn, 0.5) : V0.capital_default; f.s2cLow = turn.length ? Math.min(...turn) : V0.capital_default; f.s2cRead = turn.length > 0;
    f.capexFrom = P.rows.capex ? "cash flow" : P.rows.d_capex_bs ? "balance sheet" : "depreciation";
    if (!isNum(f.capex)) f.capex = f.dep; // no capex data: assume maintenance spending only
    f.nwc = (z("trade_receivables") + z("inventories") - ((z("trade_payables_msme") + z("trade_payables_others")) || z("trade_payables_total"))) / rev;
    // Return on invested capital, last three years: EBIT after lease costs, after tax, over invested capital.
    const taxRate = (RULES.MARKET.tax || {}).value;
    f.roic = mean(last3.map((h) => (h.capital > 0 ? ((h.m - h.dep) * h.rev * (1 - taxRate)) / h.capital : NaN)));
    return f;
  }

  /** Wording that only a lender's or an insurer's profit and loss account uses. */
  function guessEntity(obs) {
    const L = new Set(obs.filter((o) => o.stmt === "income_statement").map((o) => norm(o.label)));
    const any = (re) => [...L].some((l) => re.test(l));
    if (any(/^(?:net )?premiums? earned|^gross (?:written )?premium|^premium earned/)) return "insurer";
    if (any(/^interest earned$|^impairment on financial instruments$|^provisions and contingencies$/)) return "bank";
    return "corporate";
  }
  const NOT_DCF = {
    bank: "Banks and lenders: a cash flow DCF does not suit them, because borrowing is their raw material. No value is shown. Compare price / book with return on equity instead.",
    insurer: "Insurers: a cash flow DCF does not suit them. No value is shown. Use embedded value or distributable earnings instead.",
    holding: "Holding companies: one blended DCF misleads, so no value is shown. Value each business on its own and add them up.",
  };

  /** CAPM cost of equity and WACC. Market-value debt weight once a share price is known. */
  function costOfCapital(mk, f) {
    const ke = mk.rf + mk.beta * mk.erp, kd = mk.rf + mk.credit_spread, kdAT = kd * (1 - mk.tax);
    let wD = mk.debt_weight, weights = "target";
    if (isNum(mk.price) && mk.price > 0 && isNum(f.shares)) {
      const E = mk.price * f.shares, D = Math.max(0, f.borrowings);
      wD = D / (D + E); weights = "market";
    }
    return { ke, kd, kdAT, wD, wE: 1 - wD, wacc: (1 - wD) * ke + wD * kdAT, weights };
  }

  /** Default inputs: market references from rules.js, scenarios from the company's own history. */
  function valuationSetup(P, R, opts = {}) {
    const guessed = opts.entity && opts.entity !== "corporate" ? opts.entity : null;
    const f = companyFacts(P), M = opts.market || RULES.MARKET, V = opts.valuation || VCFG();
    const market = { price: null, price_date: "", low52: null, high52: null, entity: guessed || "corporate" };
    for (const k of ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"]) market[k] = M[k].value;
    const cc = costOfCapital(market, f);
    // Near-term growth: the company's own record, leaning on long-run nominal GDP when the record is short (full weight from 5 years of changes).
    const hist = f.gMedian;
    f.histWeight = isNum(hist) ? Math.min(1, Math.max(0, f.nYears - 1) / 5) : 0;
    const gMid = isNum(hist) ? f.histWeight * hist + (1 - f.histWeight) * market.nominal_gdp : market.nominal_gdp;
    const scen = {};
    for (const [k, d] of Object.entries(V.scenarios)) {
      const anchor = d.margin === "low" ? f.mLow : d.margin === "high" ? f.mHigh : f.mMid;
      const cut = d.margin_shift < 0 ? -Math.min(-d.margin_shift, 0.25 * Math.abs(anchor)) : d.margin_shift; // thin margins: at most a quarter off
      const mT = anchor + cut;
      const wacc = cc.wacc + d.wacc_shift;
      const gT = Math.min(d.terminal_growth, market.nominal_gdp, wacc - 0.02);
      scen[k] = {
        label: d.label, prob: d.prob, g1: r4(clamp(gMid + d.growth_shift, -0.1, 0.3)), gT: r4(gT), mT: r4(mT),
        dep: r4(f.dep), s2c: r4(d.capital === "low" ? f.s2cLow : f.s2cMid), nwc: r4(f.nwc + d.nwc_shift),
        ronicSpread: d.ronic_spread, waccShift: d.wacc_shift,
      };
    }
    return setSpreads({ facts: f, market, scen, peers: [], midYear: V.mid_year, guessed, notes: [] });
  }

  /** New investment after year 10 keeps part of the return the company earns today above its cost of capital.
   *  That cost moves with the share price and the market inputs, so this runs again whenever they change.
   *  A figure the person typed (spreadSet) stays as it is. */
  function setSpreads(setup) {
    const f = setup.facts, V = VCFG(), base = costOfCapital(setup.market, f).wacc;
    if (!isNum(f.roic)) return setup;
    for (const [k, s] of Object.entries(setup.scen)) {
      s.ronicSpread = spreadAt(k, s, f, base + s.waccShift);
    }
    return setup;
  }
  /** Return kept above the cost of capital when that cost is `wacc`. Used for the cases and for every sensitivity cell, so the two always agree. */
  function spreadAt(k, s, f, wacc) {
    const V = VCFG(), d = V.scenarios[k];
    return d && isNum(f.roic) && !s.spreadSet ? r4(Math.min(V.ronic_cap, d.ronic_share * Math.max(0, f.roic - wacc))) : s.ronicSpread;
  }
  /** Market inputs that cannot be right. A clear message is better than a value built on them. */
  function marketErrors(mk) {
    const out = [], bad = (v, lo, hi) => !(isNum(v) && v >= lo && v < hi);
    if (bad(mk.rf, 0, 1)) out.push("Risk-free rate must be between 0% and 100%.");
    if (bad(mk.erp, 0, 1)) out.push("Equity risk premium must be between 0% and 100%.");
    if (bad(mk.beta, 0, 10)) out.push("Beta must be between 0 and 10.");
    if (bad(mk.credit_spread, 0, 1)) out.push("Credit spread must be between 0% and 100%.");
    if (bad(mk.tax, 0, 1)) out.push("Tax rate must be at least 0% and below 100%.");
    if (bad(mk.debt_weight, 0, 1)) out.push("Debt weight must be at least 0% and below 100%.");
    return out;
  }

  /** Reads a date typed as 28 Dec 2026, 28/12/2026 or 2026-12-28. Returns a UTC time, or NaN. */
  function dateOf(t) {
    const s = String(t ?? "").trim(), MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    let m, d, mo, y;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, mo, d] = [+m[1], +m[2], +m[3]];
    else if ((m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) [d, mo, y] = [+m[1], +m[2], +m[3]];
    else if ((m = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/i))) [d, mo, y] = [+m[1], MON.indexOf(m[2].toLowerCase()) + 1, +m[3]];
    else return NaN;
    const x = new Date(Date.UTC(y, mo - 1, d));
    return y > 1900 && x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x.getTime() : NaN;
  }
  const dayText = (t) => { const x = new Date(t); return `${x.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
  /** The forecast starts at the last year end, but the share price is from a later day. Equity is expected to grow at
   *  its own cost in between, so the value is carried to the price date: both figures then belong to the same day.
   *  Dividends paid in between are not taken off. Without a price and its date the value stays at the year end. */
  function carryOf(mk, f, ke) {
    const V = VCFG(), y = /^FY(\d{4})$/.exec(String(f.year ?? "")), start = y ? Date.UTC(+y[1], V.year_end[0] - 1, V.year_end[1]) : NaN, end = dateOf(mk.price_date);
    const out = { factor: 1, days: 0, start, from: isNum(start) ? dayText(start) : "", to: isNum(start) ? dayText(start) : "", state: "none" };
    if (!(isNum(mk.price) && mk.price > 0) || !isNum(start) || !isNum(ke)) return out;
    if (!isNum(end)) return { ...out, state: "nodate" };
    const days = Math.round((end - start) / 864e5);
    if (days <= 0) return { ...out, state: days < 0 ? "early" : "none" };
    return { ...out, days, end, to: dayText(end), factor: (1 + ke) ** (days / 365), state: days > V.stale_days ? "stale" : "carried" };
  }

  /** One scenario's 10-year DCF. s: {g1,gT,mT,dep,s2c,nwc,ronic,wacc}; f: facts. */
  function dcfRun(s, f, tax, midYear = true, carry = 1) {
    const V = VCFG(), N = V.horizon_years, F = V.fade_from_year, Mn = V.margin_years;
    const out = { ok: true, errors: [], warnings: [], rows: [] };
    if (!s || typeof s !== "object" || Array.isArray(s)) {
      out.ok = false; out.errors.push("Scenario assumptions are missing or invalid."); return out;
    }
    if (!f || typeof f !== "object" || Array.isArray(f)) {
      out.ok = false; out.errors.push("Company facts are missing or invalid."); return out;
    }
    // Validate every input used by the forecast before arithmetic. Direct callers
    // (including sensitivity grids and exports) must never receive a NaN valuation.
    const scenarioFields = ["g1", "gT", "mT", "dep", "s2c", "nwc", "ronic", "wacc"];
    for (const k of scenarioFields) {
      if (!isNum(s[k])) out.errors.push(`Missing or non-finite scenario input: ${k}.`);
    }
    if (!isNum(f.rev) || f.rev <= 0) out.errors.push("Revenue must be a finite number above zero.");
    if (!isNum(f.m0)) out.errors.push("Base EBITDA margin must be a finite number.");
    if (!isNum(f.netCash)) out.errors.push("Net cash / debt adjustment must be a finite number.");
    if (!isNum(f.nci)) out.errors.push("Non-controlling interest adjustment must be a finite number.");
    if (!isNum(f.shares) || f.shares <= 0) out.errors.push("Share count unavailable (needs EPS).");
    const fiscalYear = String(f.year ?? "");
    if (!/^FY(?:19|20)\d{2}$/.test(fiscalYear)) out.errors.push("Fiscal year must use FY followed by a valid four-digit year.");
    if (!isNum(tax) || tax < 0 || tax > 1) out.errors.push("Tax rate must be between zero and 100%.");
    if (isNum(s.g1) && s.g1 <= -1) out.errors.push("Forecast growth must be greater than -100%.");
    if (isNum(s.gT) && s.gT <= -1) out.errors.push("Terminal growth must be greater than -100%.");
    if (isNum(s.wacc) && s.wacc <= -1) out.errors.push("Discount rate must be greater than -100%.");
    if (isNum(s.mT) && s.mT >= 1) out.errors.push("EBITDA margin must be below 100% of revenue.");
    if (isNum(s.dep) && s.dep < 0) out.errors.push("Depreciation rate cannot be negative.");
    if (isNum(s.s2c) && s.s2c <= 0) out.errors.push("Sales per ₹1 of new capital must be above zero.");
    if (isNum(s.wacc) && isNum(s.gT) && !(s.wacc > s.gT)) out.errors.push("Discount rate must be above terminal growth.");
    if (isNum(s.ronic) && s.ronic <= 0) out.errors.push("Return on new capital must be above zero.");
    if (isNum(s.ronic) && isNum(s.gT) && !(s.ronic > s.gT)) out.errors.push("Return on new capital must be above terminal growth.");
    if (out.errors.length) { out.ok = false; return out; }
    let prev = f.rev, sumPV = 0, last = null;
    const fy0 = +String(f.year).slice(2);
    // Years 1-5: capex is upkeep (depreciation) plus the capital that the year's new sales need (new sales / s2c), less the
    // part already spent on working capital.
    let c5 = 0; // capex as a share of revenue in year 5, where the move to the steady level starts
    // from year 6 capex moves to the steady level the terminal value assumes: upkeep (depreciation) plus the new
    // investment that terminal growth needs at the return on new capital, net of working capital
    const capT = Math.max(0, s.dep + (s.gT / s.ronic) * Math.max(0, s.mT - s.dep) * (1 - tax) - (s.nwc * s.gT) / (1 + s.gT));
    if (!isNum(capT)) { out.ok = false; out.errors.push("Terminal reinvestment calculation produced a non-finite result."); return out; }
    for (let t = 1; t <= N; t++) {
      const g = t <= F ? s.g1 : s.g1 + ((s.gT - s.g1) * (t - F)) / (N - F);
      const rev = prev * (1 + g), m = f.m0 + ((s.mT - f.m0) * Math.min(t, Mn)) / Mn;
      const ebitda = rev * m, dep = rev * s.dep, ebit = ebitda - dep, tx = Math.max(0, ebit) * tax, nopat = ebit - tx;
      const dnwc = (rev - prev) * s.nwc, capex = t <= F ? dep + Math.max(0, (rev - prev) / s.s2c - dnwc) : rev * (c5 + ((capT - c5) * (t - F)) / (N - F));
      if (t === F) c5 = capex / rev;
      const fcff = nopat + dep - capex - dnwc;
      const df = 1 / (1 + s.wacc) ** t, pv = fcff * df;
      if (![g, rev, m, ebitda, dep, ebit, tx, nopat, capex, dnwc, fcff, df, pv].every(isNum)) {
        out.ok = false; out.errors.push(`Forecast year ${t} produced a non-finite result; check the scenario assumptions.`);
        out.rows = []; return out;
      }
      sumPV += pv;
      last = { t, year: `FY${fy0 + t}`, g, rev, m, ebitda, dep, ebit, tax: tx, nopat, capex, dnwc, fcff, df, pv };
      out.rows.push(last);
      prev = rev;
    }
    const tv = (last.nopat * (1 + s.gT) * (last.nopat > 0 ? 1 - s.gT / s.ronic : 1)) / (s.wacc - s.gT), pvTV = tv * last.df;
    const adj = midYear ? (1 + s.wacc) ** 0.5 : 1;
    const ev = (sumPV + pvTV) * adj, equityRaw = ev + f.netCash - f.nci, equity = Math.max(0, equityRaw); // limited liability: equity is never below zero
    if (![tv, pvTV, adj, ev, equityRaw, equity, equity / f.shares, carry].every(isNum)) {
      out.ok = false; out.errors.push("Valuation bridge produced a non-finite result; check the scenario assumptions.");
      out.rows = []; return out;
    }
    if (equityRaw < 0) out.warnings.push(f.netCash < 0 ? "Debt is larger than the value of the business in this case, so equity is shown as zero." : "The business loses more than the company's net cash can cover in this case, so equity is shown as zero.");
    Object.assign(out, { capT, sumPV, tv, pvTV, ev, equityRaw, equity, perShareYearEnd: equity / f.shares, carry, perShare: (equity / f.shares) * carry, tvShare: sumPV + pvTV > 0 ? pvTV / (sumPV + pvTV) : null, // neither figure means anything when the case is worth nothing
      exitMultiple: tv > 0 && last.ebitda > 0 ? tv / last.ebitda : null, adj });
    if (out.tvShare > 0.85) out.warnings.push("Terminal value is over 85% of value.");
    if (last.nopat <= 0) out.warnings.push("This case never earns an operating profit after tax, so its terminal value is a permanent loss. Check the margin.");
    if (s.g1 > 0.5) out.warnings.push("Growth above 50% a year for five years is very rare.");
    return out;
  }

  const qtile = (arr, q) => { // Excel QUARTILE / PERCENTILE.INC (linear interpolation)
    const a = arr.filter(isNum).sort((x, y) => x - y);
    if (!a.length) return NaN;
    const h = (a.length - 1) * q, lo = Math.floor(h);
    return a[lo] + (h - lo) * ((a[lo + 1] ?? a[lo]) - a[lo]);
  };

  /** Everything the Market and Valuation views, and the exports, show. */
  function runValuation(setup) {
    setSpreads(setup); // the defaults follow the share price and market inputs (typed figures stay)
    const f = setup.facts, mk = setup.market, cc = costOfCapital(mk, f), price = isNum(mk.price) && mk.price > 0 ? mk.price : null;
    const res = { cc, scen: {}, warnings: [...(setup.notes || [])], price, unsuitable: NOT_DCF[mk.entity] || null };
    const mkErrors = res.unsuitable ? [] : marketErrors(mk);
    const carry = mkErrors.length || res.unsuitable ? carryOf({}, f, NaN) : carryOf(mk, f, cc.ke);
    res.carry = carry;
    if (carry.state === "stale") res.warnings.push(`The accounts end on ${carry.from}, more than 18 months before the price date. Read a newer annual report.`);
    if (carry.state === "early") res.warnings.push(`The price date is before the year end, ${carry.from}, so the value is not carried to it.`);
    const resolve = (k) => { const s = setup.scen[k], wacc = cc.wacc + s.waccShift; return { ...s, wacc, ronic: Math.max(wacc + s.ronicSpread, s.gT + 0.01) }; };
    for (const k of Object.keys(setup.scen)) {
      const s = resolve(k), r = res.unsuitable || mkErrors.length ? { ok: false, errors: [...mkErrors], warnings: [], rows: [] } : dcfRun(s, f, mk.tax, setup.midYear, carry.factor);
      r.inputs = s;
      if (price && r.ok) r.upside = r.perShare / price - 1;
      if (res.unsuitable) { res.scen[k] = r; continue; }
      if (s.gT > mk.nominal_gdp) r.warnings.push("Terminal growth is above long-run nominal GDP.");
      if (isNum(f.mPeak) && s.mT > Math.max(f.mPeak, f.m0) + 0.001) r.warnings.push(`The ${s.label ? s.label.toLowerCase() + " case" : "case"} margin is above the best in the company's recent record.`);
      if (s.gT >= mk.rf) r.warnings.push("Terminal growth is at or above the risk-free rate.");
      res.scen[k] = r;
    }
    const ok = Object.values(res.scen).every((r) => r.ok);
    const probs = Object.values(setup.scen).reduce((a, s) => a + s.prob, 0);
    const badProb = Object.values(setup.scen).some((s) => !(isNum(s.prob) && s.prob >= 0)) || !(probs > 0);
    if (ok) {
      if (!badProb) res.weighted = Object.entries(res.scen).reduce((a, [k, r]) => a + r.perShare * setup.scen[k].prob, 0) / probs;
      const vals = Object.values(res.scen).map((r) => r.perShare);
      res.low = Math.min(...vals); res.high = Math.max(...vals);
      if (price && !badProb) res.weightedUpside = res.weighted / price - 1;
    }
    if (res.unsuitable) { /* no cases, so no weights to check */ }
    else if (badProb) res.warnings.push("Each probability must be 0% or more, and at least one above 0%. Correct them to see the weighted value.");
    else if (Math.abs(probs - 1) > 0.001) res.warnings.push(`Probabilities add up to ${(probs * 100).toFixed(0)}%, not 100%.`);
    if (ok && res.scen.best && res.scen.worst && res.scen.best.perShare < res.scen.worst.perShare)
      res.warnings.push("Faster growth lowers the value here: margins are too thin to pay for the capital that growth needs.");
    const base = res.scen.base;
    if (base && base.ok) {
      const b = base.inputs;
      // every cell is a full run of the model, so it equals what typing the same inputs gives
      const val = (w, g) => {
        const r = dcfRun({ ...b, wacc: w, gT: g, ronic: Math.max(w + spreadAt("base", b, f, w), g + 0.01) }, f, mk.tax, setup.midYear, carry.factor);
        return r.ok ? r.perShare : NaN;
      };
      const dW = [-0.02, -0.01, 0, 0.01, 0.02], dG = [-0.01, -0.005, 0, 0.005, 0.01];
      res.sensWG = { rows: dW.map((d) => b.wacc + d), cols: dG.map((d) => b.gT + d), grid: dW.map((dw) => dG.map((dg) => (b.wacc + dw > b.gT + dg ? val(b.wacc + dw, b.gT + dg) : NaN))) };
      // margin steps shrink for thin-margin businesses, so the grid stays around margins the company could plausibly earn
      const mStep = Math.abs(b.mT) >= 0.04 ? 0.01 : Math.abs(b.mT) >= 0.02 ? 0.005 : 0.0025;
      const gs = [-0.04, -0.02, 0, 0.02, 0.04].map((d) => b.g1 + d), ms = [-2, -1, 0, 1, 2].map((k) => b.mT + k * mStep);
      res.sensGM = { rows: gs, cols: ms, grid: gs.map((g1) => ms.map((mT) => { const r = dcfRun({ ...b, g1, mT }, f, mk.tax, setup.midYear, carry.factor); return r.ok ? r.perShare : NaN; })) };
      if (price) {
        // Finds where the value equals the price. If it never does, says which side the price is on.
        const solve = (fn, lo, hi) => {
          const P = 36, xs = Array.from({ length: P + 1 }, (_, i) => lo + ((hi - lo) * i) / P), ys = xs.map(fn);
          if (ys.some((y) => !isNum(y))) return [NaN, "none"];
          const at = ys.findIndex((y, i) => i && y * ys[i - 1] <= 0);
          if (at < 0) return [NaN, ys[0] > 0 ? "below" : "above"]; // below: worth more than the price everywhere in the range
          let l = xs[at - 1], h = xs[at], fl = ys[at - 1];
          for (let i = 0; i < 80; i++) { const mid = (l + h) / 2, fm = fn(mid); if (fm * fl <= 0) h = mid; else { l = mid; fl = fm; } }
          return [(l + h) / 2, "found"];
        };
        const at = (patch) => { const r = dcfRun({ ...b, ...patch }, f, mk.tax, setup.midYear, carry.factor); return r.ok ? (r.equityRaw / f.shares) * carry.factor - price : NaN; };
        [res.impliedGrowth, res.impliedGrowthStatus] = solve((g1) => at({ g1 }), -0.1, 0.6);
        [res.impliedMargin, res.impliedMarginStatus] = solve((mT) => at({ mT }), -0.2, 0.8);
      }
    }
    // market multiples at today's price
    if (price) {
      const mcap = price * f.shares, evEx = mcap - f.cashLiquid + f.borrowings + f.nci, evInc = evEx + f.leases;
      res.market = { mcap, evEx, evInc, pe: f.eps > 0 ? price / f.eps : NaN, evEbitdaPost: f.ebitda > 0 ? evInc / f.ebitda : NaN, evEbitdaPre: f.cashEbitda > 0 ? evEx / f.cashEbitda : NaN,
        pb: mcap / f.equity, fcfYield: f.fcfAfterLeases / mcap, divYield: f.dividends / mcap };
    }
    // peers
    const pr = (setup.peers || []).filter((p) => p && (isNum(p.ev_ebitda) || isNum(p.pe)));
    const stat = (k) => { const v = pr.map((p) => p[k]).filter((x) => isNum(x) && x > 0); /* a loss-making peer's multiple says nothing */ return { n: v.length, q1: qtile(v, 0.25), med: qtile(v, 0.5), q3: qtile(v, 0.75), min: Math.min(...v), max: Math.max(...v) }; };
    const peE = stat("pe"), evE = stat("ev_ebitda");
    const fromPE = (m) => m * f.eps, fromEV = (m) => (m * f.ebitda - f.leases - f.borrowings + f.cashLiquid - f.nci) / f.shares;
    res.peers = { pe: { ...peE, lo: fromPE(peE.q1), mid: fromPE(peE.med), hi: fromPE(peE.q3) }, ev: { ...evE, lo: fromEV(evE.q1), mid: fromEV(evE.med), hi: fromEV(evE.q3) } };
    // football field
    const ff = [];
    if (ok) ff.push({ key: "dcf", label: "DCF: worst to best", lo: res.low, hi: res.high, marks: [["Base", base.perShare], ["Weighted", res.weighted]].filter((m) => isNum(m[1])) });
    if (res.sensWG) { const inner = res.sensWG.grid.slice(1, 4).flatMap((r) => r.slice(1, 4)).filter(isNum); ff.push({ key: "sens", label: "Base DCF: WACC ±1pp, g ±0.5pp", lo: Math.min(...inner), hi: Math.max(...inner), marks: [] }); }
    // peers: the middle half with three or more, the full spread with one or two; only where the company's own EPS / EBITDA is positive
    const band = (key, name, st, from, ok) => {
      if (!st.n || !ok) return;
      const v = (m) => Math.max(0, from(m)), wide = st.n < 3;
      ff.push({ key, label: `Peer ${name} (${wide ? (st.n === 1 ? "one peer" : "low–high, n=2") : `Q1–Q3, n=${st.n}`})`, lo: v(wide ? st.min : st.q1), hi: v(wide ? st.max : st.q3), marks: [["Median", v(st.med)]] });
    };
    band("pe", "P/E", peE, fromPE, f.eps > 0);
    band("ev", "EV/EBITDA", evE, fromEV, f.ebitda > 0 && f.shares > 0 && !["bank", "insurer"].includes(mk.entity));
    if (isNum(mk.low52) && isNum(mk.high52) && mk.high52 > 0) ff.push({ key: "52w", label: "52-week trading range", lo: Math.min(mk.low52, mk.high52), hi: Math.max(mk.low52, mk.high52), marks: [] });
    res.football = ff;
    res.entityWarning = res.unsuitable;
    return res;
  }

  // ------------------------------------------------------------------ whole analysis
  /**
   * Feed decisions back into the numbers: exceptional items decided "Recurring" (and not rejected)
   * are added to operating costs in EBITDA. The sign is the one the PBT tie-out proved
   * (a charge if PBT = PBEIT - item, a gain if PBT = PBEIT + item).
   */
  function exceptionalAdjust(P, items) {
    const rec = new Set(items.filter((i) => i.kind === "exceptional" && i.decision === "Recurring" && i.status !== "Rejected").map((i) => i.meta.fy));
    const R = P.rows, out = {};
    for (const fy of P.years) {
      const exc = R.exceptional_items && R.exceptional_items[fy];
      if (!rec.has(fy) || !isNum(exc) || !exc) continue;
      const ti = R.total_income && R.total_income[fy], te = R.total_expenses && R.total_expenses[fy], pbt = R.profit_before_tax && R.profit_before_tax[fy];
      const gain = isNum(ti) && isNum(te) && isNum(pbt) && !close(ti - te - exc, pbt) && close(ti - te + exc, pbt);
      out[fy] = gain ? exc : -exc;
    }
    R.d_exceptional_in_ebitda = out;
  }

  function finalize(panels, items) {
    for (const P of Object.values(panels)) { exceptionalAdjust(P, items); addDerived(P); }
    return Object.fromEntries(Object.entries(panels).map(([b, P]) => [b, ratios(P)]));
  }

  /** From observations to everything the app and exports show. */
  function analyse(obs, issues = [], opts = {}) {
    const policy = opts.policy || RULES.POLICY;
    const prefer = new Map();
    for (const it of opts.items || [])
      if (it.kind === "conflict" && it.status !== "Pending" && it.status !== "Rejected" && /^Use /.test(it.decision || "")) prefer.set(`${it.meta.basis}|${it.meta.fy}|${it.meta.stmt}`, it.decision.slice(4));
    const { panels, sources, findings: rf } = buildPanel(obs, "crore", 1.0, { prefer });
    const unknown = unknownLines(obs, sources, panels);
    const findings = [...rf, ...validate(panels), ...unknown.findings];
    const baseItems = opts.items ? opts.items : buildReviewItems(panels, sources, findings, unknown);
    const items = applyPolicy(baseItems, policy);
    applyFoundLines(items, panels, sources);
    const ratiosBy = finalize(panels, items);
    const bases = Object.keys(panels).sort();
    const basis = bases.length ? usableBasis(items, panels) : null;
    const quality = basis ? qualityChecks(panels[basis], ratiosBy[basis], items, findings, opts.quality || RULES.QUALITY) : [];
    const valuation = basis ? valuationSetup(panels[basis], ratiosBy[basis], { entity: guessEntity(obs) }) : null;
    if (valuation) valuation.notes = valuationNotes(basis, panels, findings, items, valuation);
    return { obs, issues, panels, sources, findings, items, basis, bases, ratios: ratiosBy, quality, valuation, policy };
  }

  /** Re-decide after the policy or a manual decision changes; manual decisions are kept. */
  function redecide(result, policy, opts = {}) {
    // which file to trust, and what counts as debt, change the figures themselves, so those decisions rebuild the statements
    if (result.items.some((i) => i.kind === "conflict" || COUNTED[i.kind])) {
      const items = applyPolicy(result.items, policy);
      return analyse(result.obs, result.issues, { policy, quality: opts.quality, items });
    }
    const items = applyPolicy(result.items, policy);
    const ratiosBy = finalize(result.panels, items);
    const basis = usableBasis(items, result.panels);
    const quality = qualityChecks(result.panels[basis], ratiosBy[basis], items, result.findings, opts.quality || RULES.QUALITY);
    const valuation = valuationSetup(result.panels[basis], ratiosBy[basis], { entity: guessEntity(result.obs) });
    valuation.notes = valuationNotes(basis, result.panels, result.findings, items, valuation);
    return { ...result, items, basis, policy, quality, valuation, ratios: ratiosBy };
  }

  const ER = {
    RULES, SCALE, UNSCALED, RATIO_DEFS, detectUnit, convert, parseNumber, detectPeriods, fiscalYear, itemsToLines, readPdf, statementPages, contentKind, anchorScores,
    classifyPage, pageEntity, detectBasis, pageContext, splitLine, parseLines, detectPrimaryEntity, sameEntity, Mapper, norm, extractPages, cleanLabel, completePeriods, entKey,
    cleanScan, fixOcrToken, ocrLines, fixOcrDecimals, AUDIT_RE,
    buildPanel, validate, addDerived, ratios, buildReviewItems, applyPolicy, primaryBasis, qualityChecks,
    companyFacts, guessEntity, unknownLines, yearNo, yearBefore, missingYears, costOfCapital, dateOf, dayText, carryOf, marketErrors, valuationSetup, setSpreads, spreadAt, dcfRun, runValuation, qtile, analyse, redecide, isNum,
  };
  root.ER = ER;
  if (typeof module !== "undefined" && module.exports) module.exports = ER;
})(typeof window !== "undefined" ? window : globalThis);
