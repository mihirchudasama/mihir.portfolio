/* Equity Research Desk: interface. Needs rules.js, engine.js and exports.js loaded first. */
{
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isNum = ER.isNum;
  const CDN = window.ERD_CDN || "https://cdn.jsdelivr.net/npm/";
  const LIBS = {
    pdf: "pdfjs-dist@3.11.174/build/pdf.min.js", worker: "pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    excel: "exceljs@4.4.0/dist/exceljs.min.js", jspdf: "jspdf@2.5.2/dist/jspdf.umd.min.js",
    autotable: "jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js", pptx: "pptxgenjs@3.12.0/dist/pptxgen.bundle.js",
    tess: "tesseract.js@7.0.0/dist/tesseract.min.js", tessWorker: "tesseract.js@7.0.0/dist/worker.min.js", tessCore: "tesseract.js-core@7.0.0",
    tessLang: "@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
  };
  const nIN0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
  const nIN2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cr = (v) => (isNum(v) ? (v < 0 ? "−" + nIN0.format(-v) : nIN0.format(v)) : "–");
  const crc = (v) => ERX.F.num(v); // ₹ crore amounts, decimals by company size
  const cr2 = (v) => (isNum(v) ? (v < 0 ? "(" + nIN2.format(-v) + ")" : nIN2.format(v)) : "–");
  const pc = (v, d = 1) => (isNum(v) ? `${v < 0 ? "−" : ""}${Math.abs(v * 100).toFixed(d)}%` : "–");
  const xx = (v) => (isNum(v) ? `${v.toFixed(2)}x` : "–");
  const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(And|Of|The)\b/g, (m) => m.toLowerCase());
  const reduced = () => window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ------------------------------------------------------------ icons
  const P = {
    overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z", statements: "M3 5h18v14H3zM3 10h18M9 10v9",
    quality: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4", valuation: "M3 17l6-6 4 4 8-8M14 7h7v7",
    decisions: "M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17", export: "M12 3v12M7 10l5 5 5-5M4 21h16",
    check: "M5 12l4 4 10-10", alert: "M12 7v6M12 17v.5", x: "M6 6l12 12M18 6L6 18", up: "M12 19V5M6 11l6-6 6 6", down: "M12 5v14M6 13l6 6 6-6",
    info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v5M12 7.6v.3", market: "M3 20h18M6 16v-3M10 16V9M14 16v-5M18 16V6", link: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5", chev: "M6 9l6 6 6-6", pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", minus: "M5 12h14", doc: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6",
  };
  const PLUS = '<svg class="plus" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1V13M1 7H13"/></svg>';
  const ic = (k, cls = "i") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;
  const VIEWS = [["overview", "Overview"], ["statements", "Statements"], ["quality", "Checks"], ["decisions", "Decisions"], ["market", "Market"], ["valuation", "Valuation"], ["export", "Research pack"]];
  const GROUPS = [["Review", ["overview", "statements", "quality", "decisions"]], ["Model", ["market", "valuation"]], ["Output", ["export"]]];
  const VIEW_IDS = VIEWS.map(([v]) => v);

  // ------------------------------------------------------------ state
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const defaultRules = () => clone({ policy: ER.RULES.POLICY, quality: ER.RULES.QUALITY });
  const state = { result: null, company: "", files: [], pages: 0, demo: false, docs: [], view: "overview", basis: null, scen: "base",
    val: null, valBase: null, valEdited: false, rules: loadRules(), abort: null, screen: "landing", zoom: 1.5,
    queue: [], id: null, stSec: "all", stMode: "v", stFind: "", kept: {} };

  function mergeKnown(base, src) {
    if (!src || typeof src !== "object") return base;
    for (const k of Object.keys(base)) {
      if (!(k in src) || k === "__proto__" || k === "constructor") continue;
      const b = base[k], s = src[k];
      if (b && typeof b === "object" && !Array.isArray(b)) mergeKnown(b, s);
      else if (typeof s === typeof b) base[k] = s;
    }
    return base;
  }
  function loadRules() {
    const d = defaultRules();
    try { const s = JSON.parse(localStorage.getItem("erd.rules.v1") || "null"); if (s) mergeKnown(d, s); } catch (e) { /* storage unavailable */ }
    return d;
  }
  function saveRules() { try { localStorage.setItem("erd.rules.v1", JSON.stringify(state.rules)); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------ utilities
  const loaded = {};
  function loadScript(path) {
    if (!loaded[path]) loaded[path] = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = CDN + path;
      s.onload = res;
      s.onerror = () => { delete loaded[path]; rej(new Error(`Could not load ${path}`)); };
      document.head.appendChild(s);
    });
    return loaded[path];
  }
  function loadLocal(path) {
    const key = "local:" + path;
    if (!loaded[key]) loaded[key] = new Promise((res, rej) => {
      const sc = document.createElement("script");
      sc.src = path;
      sc.onload = res;
      sc.onerror = () => { delete loaded[key]; rej(new Error(`Could not load ${path}`)); };
      document.head.appendChild(sc);
    });
    return loaded[key];
  }
  let toastT;
  function toast(msg, ms = 4000) { const t = $("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toastT); toastT = setTimeout(() => (t.style.display = "none"), ms); }

  function countUp(el, target, fmt) {
    if (!isNum(target) || reduced()) { el.textContent = fmt(target); return; }
    const t0 = performance.now(), dur = 700;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = fmt(target * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ screens
  function setScreen(s) {
    state.screen = s;
    $("landing").hidden = s !== "landing";
    $("busy").hidden = s !== "busy";
    $("desk").hidden = s !== "app";
    document.body.classList.toggle("app", s === "app");
    if (s === "landing") { renderLib(); renderQueue(); }
    if (s === "app") renderView();
  }
  // ------------------------------------------------------------ analysis
  function analyse(obs, issues) { return ER.analyse(obs, issues, { policy: state.rules.policy, quality: state.rules.quality }); }

  const SAMPLE_PRICE = { price: 4488, price_date: "28 Dec 2026" }; // Blue Dart Express, supplied by Mihir
  function adopt(result, meta) {
    state.notes = [];
    state.result = result;
    ERX.setScale(result);
    Object.assign(state, meta);
    state.basis = result.basis;
    if (state.demo && result.valuation) { Object.assign(result.valuation.market, SAMPLE_PRICE); ER.setSpreads(result.valuation); }
    state.valBase = result.valuation ? clone(result.valuation) : null;
    state.val = result.valuation ? clone(result.valuation) : null;
    if (state.val) { loadMarket(state.val); ER.setSpreads(state.val); }
    state.scen = "base";
    state.valEdited = false;
    const kept = state.val && state.kept[state.id]; // figures you changed stay when you move between companies
    if (kept && Object.keys(kept).join() === Object.keys(state.val.scen).join()) { state.val.scen = clone(kept); ER.setSpreads(state.val); state.valEdited = true; }
    Object.assign(state, { stSec: "all", stFind: "", stMode: "v" });
    $("stFind").value = "";
    try { if (state.demo) sessionStorage.setItem("erd.sample", "1"); else sessionStorage.removeItem("erd.sample"); } catch (e) { /* storage unavailable */ }
    rendered.clear();
    if (!VIEW_IDS.includes(location.hash.slice(1))) history.replaceState(null, "", "#overview");
    state.view = VIEW_IDS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overview";
    setScreen("app");
    window.scrollTo(0, 0);
  }

  async function loadSample(direct) {
    if (direct === true) { setScreen("busy"); startReading([], "Opening the sample"); $("scanLine").textContent = SAMPLE.name; setProgress(0, "Five years of Blue Dart Express reports"); }
    try {
      const inl = $("demoData"); // the one-file build carries the sample inside the page
      const d = inl ? JSON.parse(inl.textContent) : (await loadLocal("demo-bluedart.js"), window.ERD_SAMPLE);
      const obs = d.rows.map((r) => Object.fromEntries(d.cols.map((c, i) => [c, r[i]])));
      adopt(analyse(obs, d.issues), { company: d.company, files: d.files, pages: d.pages, demo: true, docs: [], id: "sample", obsIn: null });
    } catch (e) { if (direct === true) setScreen("landing"); toast("The sample could not be loaded here."); }
  }

  let pdfjsReady = null;
  async function pdfjs() {
    if (!pdfjsReady) pdfjsReady = (async () => {
      await loadScript(LIBS.pdf);
      const lib = window.pdfjsLib;
      const blob = new Blob([`importScripts(${JSON.stringify(CDN + LIBS.worker)});`], { type: "application/javascript" });
      lib.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(blob));
      return lib;
    })();
    try { return await pdfjsReady; } catch (e) { pdfjsReady = null; throw e; }
  }

  // ---------------- scanned PDFs: render each page, clean it, OCR the top to find statements, then OCR those pages in full
  let tessReady = null;
  async function tesseract() {
    if (!tessReady) tessReady = (async () => {
      await loadScript(LIBS.tess);
      // inside Claude the page may only fetch its own files, so the language data ships with it; elsewhere it comes from the CDN
      const langPath = typeof window.claude !== "undefined" ? new URL(".", location.href).href.replace(/\/$/, "") : CDN + LIBS.tessLang;
      // a language file that cannot be fetched would leave the reader waiting for ever, so check it first and cap the start-up time
      let status = 0;
      try { const ctl = new AbortController(), probe = await fetch(`${langPath}/eng.traineddata.gz`, { signal: ctl.signal }); status = probe.status; ctl.abort(); }
      catch (e) { throw new Error("its language file could not be reached"); }
      if (status >= 400) throw new Error(`its language file is not available in this view (HTTP ${status})`);
      let cacheMethod = "none";
      try { if (window.indexedDB) cacheMethod = "write"; } catch (e) { /* no storage here */ }
      const w = await Promise.race([
        window.Tesseract.createWorker("eng", 1, { workerPath: CDN + LIBS.tessWorker, corePath: CDN + LIBS.tessCore, langPath, gzip: true, workerBlobURL: true, cacheMethod }),
        new Promise((_, rej) => setTimeout(() => rej(new Error("it did not start within two minutes")), 120000)),
      ]);
      await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1", user_defined_dpi: "300" });
      return w;
    })();
    try { return await tessReady; } catch (e) { tessReady = null; throw e; }
  }
  const toCanvas = (rgba, W, H) => { const c = document.createElement("canvas"); c.width = W; c.height = H; c.getContext("2d").putImageData(new ImageData(rgba, W, H), 0, 0); return c; };
  async function ocrPages(doc, nums, signal, onStep) {
    const stop = new Promise((_, rej) => { if (signal) signal.addEventListener("abort", () => rej(new Error("cancelled")), { once: true }); });
    const w = await Promise.race([tesseract(), stop]);
    const pages = [];
    let audited = false;
    const canvas = document.createElement("canvas"), cx = canvas.getContext("2d", { willReadFrequently: true });
    for (const [i, n] of nums.entries()) {
      if (signal && signal.aborted) throw new Error("cancelled");
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const s = Math.min(300 / 72, 3600 / Math.max(vp1.width, vp1.height)); // about 300 dpi, capped for memory
      const vp = page.getViewport({ scale: s });
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      cx.fillStyle = "#fff"; cx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: cx, viewport: vp }).promise;
      const W = canvas.width, H = canvas.height, hh = Math.round(H * 0.22);
      const head = cx.getImageData(0, 0, W, hh);
      const { data: hd } = await w.recognize(toCanvas(ER.cleanScan(head.data, W, hh), W, hh), {}, { blocks: true, text: false });
      const ht = ER.ocrLines(hd.blocks, s, vp1.height).map((l) => l.text);
      if (ER.AUDIT_RE.test(ht.join(" "))) audited = true;
      const stmt = ER.classifyPage(ht);
      let found = null;
      if (stmt) {
        const full = cx.getImageData(0, 0, W, H);
        const { data } = await w.recognize(toCanvas(ER.cleanScan(full.data, W, H), W, H), {}, { blocks: true, text: false });
        const lines = ER.ocrLines(data.blocks, s, vp1.height, vp1.viewBox[0], vp1.viewBox[1]);
        ER.fixOcrDecimals(lines);
        pages.push({ n, lines, texts: lines.map((l) => l.text), stmt, w: vp1.width, h: vp1.height, vx: vp1.viewBox[0], vy: vp1.viewBox[1], ocr: true });
        found = { page: n, stmt, title: lines.slice(0, 3).map((l) => l.text).join(" · ") };
      }
      if (page.cleanup) page.cleanup();
      onStep(i + 1, nums.length, found);
    }
    canvas.width = canvas.height = 0;
    return { pages, audited };
  }

  const STMT = { income_statement: "Profit & loss", balance_sheet: "Balance sheet", cash_flow: "Cash flow" };
  async function runFiles(list) {
    const files = [...list].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!files.length) { toast("Please choose PDF files."); return; }
    const back = state.screen;
    setScreen("busy");
    startReading(files, files.length > 1 ? `Reading ${files.length} reports` : "Reading the report");
    setProgress(0, "Loading the PDF reader…");
    const ctrl = new AbortController();
    state.abort = ctrl;
    try {
      const lib = await pdfjs();
      const obsAll = [], issuesAll = [], docs = [], perFile = [];
      let totalPages = 0;
      for (const [idx, f] of files.entries()) {
        const buf = new Uint8Array(await f.arrayBuffer());
        stage(1);
        fileRow(idx, "now", "Reading");
        const r = await ER.readPdf(lib, buf, {
          signal: ctrl.signal,
          onProgress: (p) => {
            setProgress((idx + p.done / p.total) / files.length, `Page ${nIN0.format(p.done)} of ${nIN0.format(p.total)}${files.length > 1 ? ` in ${f.name}` : ""}`);
            stage(1, `${nIN0.format(totalPages + p.done)} read`);
            fileRow(idx, "now", `Page ${nIN0.format(p.done)} of ${nIN0.format(p.total)}`);
            if (p.last) addFound(p.last);
          },
        });
        totalPages += r.numPages;
        docs.push({ name: f.name, idx, pdf: r.doc, numPages: r.numPages });
        // image-only pages are read by OCR only when the text layer lacks the statements (a scan, or scanned statements in a text report)
        const kinds = new Set(r.pages.map((p) => p.stmt || ER.classifyPage(p.texts)).filter(Boolean));
        const needOcr = r.scannedPages.length && !(kinds.has("balance_sheet") && kinds.has("income_statement"));
        if (r.scannedPages.length && !needOcr) issuesAll.push({ level: "info", text: `${f.name}: ${r.scannedPages.length} image-only page(s) skipped; the statements are in the text` });
        let ocrErr = null;
        if (needOcr) {
          $("busyTitle").textContent = "Reading scanned pages";
          setProgress(idx / files.length, `Preparing to read ${r.scannedPages.length} scanned page${r.scannedPages.length > 1 ? "s" : ""}…`);
          try {
            const o = await ocrPages(r.doc, r.scannedPages, ctrl.signal, (done, total, found) => {
              setProgress((idx + done / total) / files.length, `Scanned page ${nIN0.format(done)} of ${nIN0.format(total)}${files.length > 1 ? ` in ${f.name}` : ""}`);
              fileRow(idx, "now", `Scan ${nIN0.format(done)} of ${nIN0.format(total)}`);
              if (found) addFound(found);
            });
            r.pages.push(...o.pages);
            r.pages.sort((a, b) => a.n - b.n);
            r.audited = r.audited || o.audited;
            issuesAll.push({ level: o.pages.length ? "info" : "warn", text: `${f.name}: ${r.scannedPages.length} scanned page(s) read by OCR; ${o.pages.length} statement page(s) found` });
          } catch (e) {
            if (e && e.message === "cancelled") throw e;
            ocrErr = String((e && e.message) || e).slice(0, 120);
            issuesAll.push({ level: "warn", text: `${f.name}: scanned pages could not be read (${ocrErr})` });
          }
          $("busyTitle").textContent = files.length > 1 ? `Reading ${files.length} reports` : "Reading the report";
        }
        const ent = ER.detectPrimaryEntity(r.pages);
        const { obs, issues } = ER.extractPages(r.pages, { name: f.name, idx, audited: r.audited }, {});
        perFile.push({ name: f.name, ent, obs, issues: issues.map((i) => ({ ...i, text: `${f.name}: ${i.text}` })), pages: r.numPages, scanned: r.scannedPages.length,
          stmtPages: r.pages.filter((p) => p.stmt || ER.classifyPage(p.texts)).length, n: obs.filter((o) => o.metric).length, ocrErr });
        const pf = perFile[perFile.length - 1], all = perFile.reduce((a, x) => a + x.n, 0);
        stage(3, `${nIN0.format(all)} linked to a page`);
        fileRow(idx, pf.n ? "ok" : "no", pf.n ? "Done" : "Nothing found", `${nIN0.format(pf.pages)} page${pf.pages > 1 ? "s" : ""}, ${pf.stmtPages} with statements, ${nIN0.format(pf.n)} figures`);
      }
      // one company per analysis: files that name a different company are set aside, not mixed in
      const groups = [];
      for (const pf of perFile.filter((x) => x.n && x.ent)) {
        const g = groups.find((gg) => ER.sameEntity(gg.ent, pf.ent));
        if (g) { g.files.push(pf); g.n += pf.n; } else groups.push({ ent: pf.ent, files: [pf], n: pf.n });
      }
      const main = groups.slice().sort((x, y) => y.n - x.n)[0];
      const aside = groups.filter((g) => g !== main).flatMap((g) => g.files.map((pf) => ({ name: pf.name, ent: g.ent })));
      const empty = perFile.filter((pf) => !pf.n);
      for (const pf of perFile) {
        if (aside.some((x) => x.name === pf.name)) continue;
        obsAll.push(...pf.obs);
        issuesAll.push(...pf.issues);
      }
      for (const x of aside) issuesAll.push({ level: "warn", text: `${x.name}: set aside, it is for ${titleCase(x.ent)}. Analyse one company at a time.` });
      for (const pf of empty) issuesAll.push({ level: "warn", text: `${pf.name}: ${whyEmpty(pf)}` });
      if (!obsAll.some((o) => o.metric)) {
        setScreen(back === "app" ? "app" : "landing");
        showDropNote(perFile.map((pf) => [pf.name, whyEmpty(pf)]));
        toast("No figures found. See the note beside your files.", 7000);
        return;
      }
      const entity = main ? main.ent : null;
      const notes = [...aside.map((x) => `${x.name} was set aside: it is for ${titleCase(x.ent)}, and one analysis covers one company.`),
        ...empty.map((pf) => `Nothing read from ${pf.name}: ${whyEmpty(pf)}`)];
      setProgress(1, "Checking the accounts…");
      stage(4, "Adding up");
      await new Promise((r) => setTimeout(r, 30));
      const result = analyse(obsAll, issuesAll);
      // never open an empty dashboard: without revenue or total assets there is nothing to analyse
      const seen = (k) => result.basis && Object.values(result.panels[result.basis].rows[k] || {}).some(isNum);
      if (!seen("revenue_from_operations") && !seen("total_assets")) {
        setScreen(back === "app" ? "app" : "landing");
        showDropNote(perFile.map((pf) => [pf.name, whyEmpty({ ...pf, n: 0 })]));
        toast("The statements could not be read. See the note beside your files.", 7000);
        return;
      }
      const company = entity ? titleCase(entity) : files[0].name.replace(/\.pdf$/i, "");
      for (const d of state.docs) { try { d.pdf.destroy(); } catch (e) { /* ignore */ } }
      history.replaceState(null, "", "#overview");
      showDropNote(null);
      const used = files.filter((f) => !aside.some((x) => x.name === f.name));
      state.queue = [];
      const id = `c${Date.now().toString(36)}`;
      adopt(result, { company, files: used.map((f) => f.name), pages: totalPages, demo: false, docs, id, obsIn: { obs: obsAll, issues: issuesAll } });
      state.notes = notes; // adopt clears the notes of the company before
      rerender("head"); renderHead();
      keepCompany();
      const pend = result.items.filter((i) => i.status === "Pending").length;
      toast(pend ? `${pend} item(s) need your review` : `${nIN0.format(result.obs.length)} figures from ${nIN0.format(totalPages)} pages`);
    } catch (e) {
      setScreen(back === "app" ? "app" : "landing");
      const stopped = e && e.message === "cancelled", why = String((e && e.message) || e);
      if (!stopped) showDropNote([[files.map((f) => f.name).join(", "), /password/i.test(why) ? "A file is locked with a password. Save an unlocked copy and try again." : /invalid pdf|missing pdf/i.test(why) ? "A file is damaged or is not really a PDF. Download it again and retry." : `The reader stopped: ${why}`]], "Could not read the files");
      toast(stopped ? "Cancelled" : "Could not read the files. See the note beside them.", 7000);
    } finally { state.abort = null; }
  }
  /** Why a file gave no figures, in plain words. */
  function whyEmpty(pf) {
    if (pf.ocrErr && !pf.stmtPages) return `${pf.pages} page${pf.pages > 1 ? "s" : ""}, scanned; the scan reader could not start: ${pf.ocrErr}. ${/in this view/.test(pf.ocrErr) ? "Open the site from its own link, or upload a PDF whose text can be selected." : "Check the internet connection and try again."}`;
    if (pf.scanned && !pf.stmtPages) return `${pf.pages} page${pf.pages > 1 ? "s" : ""}, ${pf.scanned === pf.pages ? "all" : pf.scanned} scanned; no balance sheet, profit and loss or cash flow page could be read. A clearer scan (300 dpi, straight) usually fixes this.`;
    if (!pf.stmtPages) return `${pf.pages} page${pf.pages > 1 ? "s" : ""} read; none is a balance sheet, profit and loss or cash flow statement. Upload the financial statements or the full annual report.`;
    return `${pf.stmtPages} statement page${pf.stmtPages > 1 ? "s" : ""} found, but no line could be matched to a figure. Send this file to the developer so its layout can be added.`;
  }
  function showDropNote(rows, title = "No figures found") {
    const el = $("dropNote");
    if (!el) return;
    el.hidden = !rows;
    el.innerHTML = rows ? `<b>${ic("alert")}${title}</b><ul>${rows.map(([n, w]) => `<li><span>${esc(n)}</span>${esc(w)}</li>`).join("")}</ul>` : "";
  }
  function setProgress(f, text) {
    const p = Math.round(f * 100);
    $("pct").textContent = `${p}%`;
    $("barFill").style.width = `${p}%`;
    $("barBox").setAttribute("aria-valuenow", p);
    $("busy").style.setProperty("--p", Math.min(1, f).toFixed(3)); // the marker moves down the page
    $("progText").textContent = text;
  }
  const STAGES = ["Open the files", "Read every page", "Find the statements", "Take the figures", "Check the sums and value it"];
  let stageAt = 0, stageText = [], foundN = 0;
  function startReading(files, title) {
    $("busyTitle").textContent = title;
    $("found").innerHTML = "";
    $("foundH").hidden = true;
    $("scanLine").textContent = "Looking for the statements";
    stageAt = 0; stageText = [files.length ? `${files.length} PDF${files.length > 1 ? "s" : ""}` : ""]; foundN = 0;
    $("stages").hidden = !files.length;
    $("cancel").hidden = !files.length;
    $("ftab").innerHTML = files.map((f, i) => `<li id="fr${i}"><b title="${esc(f.name)}">${esc(f.name)}</b><span>Waiting</span><small>${esc(size(f.size))}</small></li>`).join("");
    paintStages();
  }
  function stage(k, text) {
    if (text) stageText[k] = text;
    if (k > stageAt || (k === 1 && stageAt === 3)) { stageAt = k; $("liveBusy").textContent = STAGES[k]; }
    paintStages();
  }
  function paintStages() { $("stages").innerHTML = STAGES.map((s, i) => `<li class="${i === stageAt || (i === 1 && stageAt === 2) ? "now" : i < stageAt && !(i === 2 && !foundN) ? "done" : ""}"><span>${esc(s)}</span><b>${esc(stageText[i] || "")}</b></li>`).join(""); }
  function fileRow(i, cls, word, detail) { const li = $(`fr${i}`); if (!li) return; li.className = cls; li.querySelector("span").textContent = word; if (detail) li.querySelector("small").textContent = detail; }
  const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  function addFound(last) {
    const t = (last.title || "").toLowerCase();
    const basis = t.includes("consolidated") ? "Consolidated " : t.includes("standalone") ? "Standalone " : "";
    const el = document.createElement("span");
    el.className = "chip";
    const what = basis + (STMT[last.stmt] || last.stmt).toLowerCase().replace(/^./, (c) => (basis ? c : c.toUpperCase()));
    el.innerHTML = `<span>${esc(what)}</span><b>page ${esc(last.page)}</b>`;
    $("scanLine").textContent = `${what}, page ${last.page}`;
    const box = $("found");
    foundN += 1;
    $("foundH").hidden = false;
    stage(2, `${foundN} page${foundN > 1 ? "s" : ""}`);
    box.prepend(el);
    while (box.children.length > 7) box.lastChild.remove();
  }

  // ------------------------------------------------------------ companies kept in this browser
  // The figures and the printed lines are kept, never the PDF files; storage can be refused, and then nothing is kept.
  const SAMPLE = { name: "Blue Dart Express", note: "Sample: five annual reports, 1,898 pages" };
  let dbReady = null;
  function db() {
    if (!dbReady) dbReady = new Promise((res) => {
      try {
        const q = indexedDB.open("erd", 1);
        q.onupgradeneeded = () => q.result.createObjectStore("companies", { keyPath: "id" });
        q.onsuccess = () => res(q.result);
        q.onerror = q.onblocked = () => res(null);
      } catch (e) { res(null); }
    });
    return dbReady;
  }
  async function store(mode, fn) {
    const d = await db();
    if (!d) return null;
    return new Promise((res) => { try { const q = fn(d.transaction("companies", mode).objectStore("companies")); q.onsuccess = () => res(q.result ?? true); q.onerror = () => res(null); } catch (e) { res(null); } });
  }
  async function keepCompany() {
    if (state.demo || !state.obsIn || !state.id) return;
    const c = ctx(state.basis);
    await store("readwrite", (s) => s.put({ id: state.id, company: state.company, files: state.files, pages: state.pages, notes: state.notes, years: `${c.y0} to ${c.y1}`, at: Date.now(), obs: state.obsIn.obs, issues: state.obsIn.issues }));
    renderLib();
  }
  async function renderLib() {
    const list = ((await store("readonly", (s) => s.getAll())) || []);
    const rows = (Array.isArray(list) ? list : []).sort((a, b) => b.at - a.at).map((c) => ({ id: c.id, name: c.company, note: `${c.years}, ${c.files.length} file${c.files.length > 1 ? "s" : ""}, ${nIN0.format(c.pages)} pages` }));
    const all = [{ id: "sample", ...SAMPLE }, ...rows];
    if (state.result && !all.some((c) => c.id === state.id)) all.push({ id: state.id, name: state.company, note: "This run. Not kept after you close the page", now: true });
    const li = (c, tag) => `<li><button class="op" type="button" data-open="${esc(c.id)}"${state.result && c.id === state.id ? ' aria-current="true"' : ""}><b>${esc(c.name)}</b>${tag ? `<span>${state.result && c.id === state.id ? "Go back to it" : "Open"}</span>` : ""}<small>${esc(c.note)}</small></button>${c.id === "sample" || c.now ? "" : `<button class="rm" type="button" data-rm="${esc(c.id)}" aria-label="Remove ${esc(c.name)} from this browser">${ic("x")}</button>`}</li>`;
    $("lib").innerHTML = all.map((c) => li(c, true)).join("");
    $("swList").innerHTML = all.map((c) => li(c, false)).join("");
  }
  async function openCompany(id) {
    switcher(false);
    if (state.result && id === state.id) { if (state.screen !== "app") { history.replaceState(null, "", `#${state.view}`); setScreen("app"); } return; }
    if (id === "sample") { await loadSample(); return; }
    const c = await store("readonly", (s) => s.get(id));
    if (!c || !c.obs) { toast("That company is no longer kept here."); renderLib(); return; }
    for (const d of state.docs) { try { d.pdf.destroy(); } catch (e) { /* ignore */ } }
    adopt(analyse(c.obs, c.issues), { company: c.company, files: c.files, pages: c.pages, demo: false, docs: [], id: c.id, obsIn: { obs: c.obs, issues: c.issues } });
    state.notes = c.notes || [];
    rerender("head"); renderHead();
  }
  async function dropCompany(id) {
    await store("readwrite", (s) => s.delete(id));
    if (id === state.id) state.obsIn = null;
    await renderLib();
    toast("Removed from this browser");
    const f = $(state.screen === "app" ? "swList" : "lib").querySelector(".op");
    if (f) f.focus();
  }
  // on a phone the choice of accounts sits with the choice of company
  const small = matchMedia("(max-width:560px)");
  function placeBasis() { if (small.matches) $("swBasis").appendChild($("basisSeg")); else $("abar").querySelector(".wrap").insertBefore($("basisSeg"), $("live")); if (state.result) renderHead(); }
  function switcher(on) { $("swPop").hidden = !on; $("swBtn").setAttribute("aria-expanded", on); if (on) renderLib(); }

  // ---------------- the files waiting to be read
  function addFiles(list) {
    const pdf = [...list].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (!pdf.length) { toast("Please choose PDF files."); return; }
    if (pdf.length < list.length) toast("Only the PDF files were added.");
    for (const f of pdf) if (!state.queue.some((q) => q.name === f.name && q.size === f.size)) state.queue.push(f);
    showDropNote(null);
    if (state.screen !== "landing") { history.replaceState(null, "", location.pathname + location.search); setScreen("landing"); window.scrollTo(0, 0); }
    renderQueue();
    $("readBtn").focus();
  }
  function renderQueue() {
    const q = state.queue, n = q.length;
    $("queue").hidden = $("readBtn").hidden = !n;
    document.querySelector(".ask").classList.toggle("has", n > 0);
    $("askSub").textContent = n ? "Add more years of the same company, or start" : "PDF, one or several years of the same company";
    $("pick").textContent = n ? "Add more" : "Choose files";
    $("readBtn").textContent = n > 1 ? `Read ${n} reports` : "Read the report";
    $("queue").innerHTML = q.map((f, i) => `<li><b title="${esc(f.name)}">${esc(f.name)}</b><small>${esc(size(f.size))}</small><button class="rm" type="button" data-qi="${i}" aria-label="Take out ${esc(f.name)}">${ic("x")}</button></li>`).join("");
  }

  // ------------------------------------------------------------ charts (SVG at container width)
  // Lines: blue, light blue, ink. Bars: the light bar is the whole, the blue bar in front is the part that is left of it.
  const LINES = { 1: ["var(--s1)"], 2: ["var(--s1)", "var(--s3)"], 3: ["var(--s1)", "#6488b3", "var(--s3)"] }, BARS = ["var(--s2)", "var(--s1)"];
  /** A bar with rounded corners at its far end only. */
  const barPath = (x, y0, y1, w) => {
    const h = Math.abs(y1 - y0), r = Math.min(7, w / 3, h), d = y1 < y0 ? -1 : 1;
    return `M${x},${y0}V${y1 - d * r}q0,${d * r} ${r},${d * r}h${w - 2 * r}q${r},0 ${r},${-d * r}V${y0}z`;
  };
  function niceTicks(lo, hi, n = 4) {
    if (lo === hi) hi = lo + 1;
    const step0 = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(step0));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || mag * 10;
    const out = [];
    for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) out.push(+(Math.round(v / step) * step).toPrecision(12));
    return out;
  }
  function chart(host, spec) {
    const SER = spec.colors || (spec.type === "bar" ? BARS : LINES[spec.series.length] || LINES[3]);
    const legend = spec.series.length > 1 ? `<div class="legend">${spec.series.map((s, i) => `<span><i style="background:${SER[i]}"></i>${esc(s.name)}</span>`).join("")}</div>` : "";
    host.innerHTML = `<h3>${esc(spec.title)}</h3>${legend}<div class="plot"></div><div class="tip"></div>`;
    const plot = host.querySelector(".plot"), tip = host.querySelector(".tip");
    const cats = spec.cats, n = cats.length;
    let geo = null;
    const draw = () => {
      const W = Math.max(240, plot.clientWidth || 600), H = Math.round(Math.min(spec.height || 220, Math.max(180, W * (spec.ratio || 0.6))));
      const direct = spec.type === "bar" && spec.labels && W / n >= 46; // room for a figure on every bar, so no scale is needed
      const vals = spec.series.flatMap((s) => s.values).filter(isNum);
      const padL = direct ? 0 : 50, padR = spec.type === "line" ? 60 : direct ? 0 : 2, padT = direct ? 24 : 8, padB = direct && Math.min(...vals) < 0 ? 44 : 26;
      if (!vals.length) { plot.innerHTML = '<p class="muted small">Not enough data.</p>'; return; }
      const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
      const lo = direct ? Math.min(0, ...vals) * 1.05 : ticks[0], hi = direct ? Math.max(0, ...vals) || 1 : ticks[ticks.length - 1];
      const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
      const band = (W - padL - padR) / n;
      let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="${spec.pick ? "group" : "img"}" aria-label="${esc(spec.title)}">`;
      if (!direct) for (const t of ticks) s += `<line x1="${padL}" x2="${W - padR}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--grid)"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end" font-size="14" style="fill:var(--mute)">${esc(spec.fmt(t, ticks.length > 1 ? ticks[1] - ticks[0] : 1))}</text>`;
      if (lo < 0) s += `<line x1="${padL}" x2="${W - padR}" y1="${y(0)}" y2="${y(0)}" style="stroke:#93a0b8" stroke-width="2"/>`;
      const every = band < 40 ? 2 : 1;
      cats.forEach((c, i) => { if ((n - 1 - i) % every) return; s += `<text x="${padL + band * (i + 0.5)}" y="${H - 5}" text-anchor="middle" font-size="14" style="fill:var(--mute)">${esc(c.replace("FY20", "FY"))}</text>`; });
      if (spec.type === "bar") {
        // the blue bar stands in front of the light one: how much of the whole is left
        const w = Math.min(band * 0.76, 92), y0 = y(0);
        cats.forEach((c, i) => {
          const x = padL + band * i + (band - w) / 2;
          spec.series.map((ser, j) => [ser.values[i], j]).filter(([v]) => isNum(v)).sort((p, q) => Math.abs(q[0]) - Math.abs(p[0])).forEach(([v, j], k) => {
            const y1 = y(v), tall = Math.abs(y1 - y0), key = spec.pick && spec.pick[j];
            s += `<path d="${barPath(x, y0, Math.abs(y1 - y0) < 0.5 ? y0 - 0.5 : y1, w)}" style="fill:${SER[j]}${key || !spec.pick ? "" : ";pointer-events:none"}"${key ? ` class="pk" tabindex="0" role="button" data-m="${esc(key)}" data-y="${esc(c)}" aria-label="${esc(`${spec.series[j].name}, ${c}: ${spec.fmt(v)}. See its page`)}"` : ""}/>`;
            if (!direct) return;
            const t = ERX.F.num(v);
            if (!k || (v < 0 && y1 > y0 && spec.series.every((q, m) => m === j || !(q.values[i] < 0)))) s += `<text x="${x + w / 2}" y="${v < 0 ? y1 + 18 : y1 - 8}" text-anchor="middle" font-size="${band < 54 ? 13 : 15}" font-weight="600" style="fill:var(--ink)">${esc(t)}</text>`;
            else if (tall > 19 && t.length * 8.2 < w) s += `<text x="${x + w / 2}" y="${v < 0 ? y1 - 7 : y1 + (tall > 24 ? 18 : 15)}" text-anchor="middle" font-size="${band < 54 ? 13 : 15}" font-weight="600" style="fill:${j ? "#fff" : "var(--ink)"};pointer-events:none">${esc(t)}</text>`;
          });
        });
      } else {
        const ends = [];
        spec.series.forEach((ser, j) => {
          let d = "";
          ser.values.forEach((v, i) => { if (isNum(v)) d += `${d ? "L" : "M"}${padL + band * (i + 0.5)},${y(v)}`; });
          s += `<path d="${d}" fill="none" style="stroke:${SER[j]}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
          ser.values.forEach((v, i) => { if (isNum(v)) s += `<circle cx="${padL + band * (i + 0.5)}" cy="${y(v)}" r="4.5" style="fill:${SER[j]};stroke:#fff" stroke-width="2"/>`; });
          const li = ser.values.map(isNum).lastIndexOf(true);
          if (li >= 0) ends.push({ y: y(ser.values[li]), x: padL + band * (li + 0.5), t: spec.fmt(ser.values[li]), j });
        });
        ends.sort((a, b) => a.y - b.y);
        for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 17) ends[i].y = ends[i - 1].y + 17;
        for (const e of ends) s += `<text x="${e.x + 10}" y="${e.y + 5}" font-size="15" font-weight="600" style="fill:var(--ink)">${esc(e.t)}</text>`;
        s += `<line class="xh" x1="0" x2="0" y1="${padT}" y2="${H - padB}" style="stroke:var(--mute);display:none" stroke-dasharray="3 3"/>`;
      }
      plot.innerHTML = s + "</svg>";
      geo = { padL, band, W };
    };
    plot.onpointermove = (e) => {
      if (!geo) return;
      const r = plot.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - geo.padL) / geo.band), xh = plot.querySelector(".xh");
      if (i < 0 || i >= n) { tip.style.display = "none"; if (xh) xh.style.display = "none"; return; }
      tip.innerHTML = `<b>${esc(cats[i])}</b>` + spec.series.map((sr, j) => `<br><i style="background:${SER[j] === "var(--s3)" ? "#fff" : SER[j]}"></i>${esc(sr.name)}: ${esc(spec.fmt(sr.values[i]))}`).join("") + (spec.pick ? "<small>Pick the bar to see its page</small>" : "");
      tip.style.display = "block";
      tip.style.left = `${Math.min(Math.max(0, geo.padL + geo.band * (i + 0.5) - tip.offsetWidth / 2 + plot.offsetLeft), plot.offsetLeft + geo.W - tip.offsetWidth)}px`;
      tip.style.top = `${plot.offsetTop - tip.offsetHeight + 4}px`;
      if (xh) { const cx = geo.padL + geo.band * (i + 0.5); xh.setAttribute("x1", cx); xh.setAttribute("x2", cx); xh.style.display = ""; }
    };
    if (spec.pick) {
      const go = (e) => { const b = e.target.closest && e.target.closest(".pk"); if (b) { e.preventDefault(); openSource(b.dataset.m, b.dataset.y, b); } };
      plot.onclick = go;
      plot.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") go(e); };
    }
    plot.onpointerleave = () => { tip.style.display = "none"; const xh = plot.querySelector(".xh"); if (xh) xh.style.display = "none"; };
    draw();
    if (host._ro) host._ro.disconnect();
    host._ro = new ResizeObserver(() => draw());
    host._ro.observe(plot);
  }
  // axis labels carry as many decimals as the tick step needs; amounts in crore follow the company's size
  const stepDp = (st) => (st >= 0.95 ? 0 : st >= 0.095 ? 1 : 2);
  const axNum = (v, st) => { const d = stepDp(st), r = +v.toFixed(d); return (r === 0 ? 0 : r).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d }); };
  const fmtCr = (v, st) => (st ? axNum(v, st) : isNum(v) ? ERX.F.rsCr(v) : "–");
  const fmtPct = (v, st) => (isNum(v) ? `${(v * 100).toFixed(st ? stepDp(st * 100) : 1)}%` : "–");

  /** One small bar a year, the latest in yellow, as on the website. */
  function spark(values, onBlue) {
    values = values.slice(Math.max(0, values.findIndex(isNum)));
    const v = values.filter(isNum), n = values.length;
    if (v.length < 2) return "";
    const lo = Math.min(0, ...v), hi = Math.max(0, ...v), W = 96, H = 48, gap = 4, w = Math.min(13, (W - gap * (n - 1)) / n), y = (x) => (1 - (x - lo) / (hi - lo || 1)) * H, x0 = 0;
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${values.map((x, i) => (isNum(x) ? `<rect x="${(x0 + i * (w + gap)).toFixed(1)}" y="${Math.min(y(0), y(x)).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(2, Math.abs(y(x) - y(0))).toFixed(1)}" rx="2" fill="${i === n - 1 ? "#ecc766" : onBlue ? "rgba(255,255,255,.36)" : "#9db6d3"}"/>` : "")).join("")}</svg>`;
  }

  // ------------------------------------------------------------ result helpers
  function ctx(basis) {
    const r = state.result, Pn = r.panels[basis], R = r.ratios[basis], Y = Pn.years;
    return { basis, P: Pn, R, years: Y, y0: Y[0], y1: Y[Y.length - 1], yp: Y[Y.length - 2] };
  }
  const gv = (c, k, y) => (c.P.rows[k] && isNum(c.P.rows[k][y]) ? c.P.rows[k][y] : NaN);
  const rv = (c, k, y) => (c.R[k] && isNum(c.R[k][y]) ? c.R[k][y] : NaN);
  const series = (c, f) => c.years.map(f);

  function renderHead() {
    const c = ctx(state.basis), r = state.result;
    const em = c.years.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const pk = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const obs = ERX.observations(c);
    if (document.activeElement !== $("coName")) $("coName").textContent = state.company;
    $("swName").textContent = state.company;
    $("swMeta").textContent = small.matches && r.bases.length > 1 ? `${c.y0.replace("FY20", "FY")} to ${c.y1.replace("FY20", "FY")}, ${state.basis}` : `${c.y0} to ${c.y1}`;
    renderLive();
    $("ovNote").innerHTML = (state.notes || []).map((n) => `<div class="warnbox">${ic("alert")}<span>${esc(n)}</span></div>`).join("");
    $("finding").textContent = `${ERX.growthPhrase(c)}. EBITDA margin ${pc(rv(c, "EBITDA margin", c.y1))}${pk && pk[0] !== c.y1 ? ` vs a ${pc(pk[1])} peak` : ""}.`;
    const q = ERX.quality(r), files = state.files.length, ocr = new Set(r.obs.filter((o) => o.ocr).map((o) => `${o.docIdx}:${o.page}`)).size;
    $("meta").textContent = `${state.demo ? "Sample company" : state.docs.length ? "Read on this device" : "Kept in this browser"}. Amounts in ₹ crore, ${state.basis} accounts.`;
    $("runlist").innerHTML = [["", state.demo ? "Pages read, five annual reports" : `Pages read, from ${files} file${files > 1 ? "s" : ""}`, nIN0.format(state.pages)], ["", "Statement pages found", nIN0.format(new Set(r.obs.map((o) => `${o.docIdx}:${o.page}`)).size)],
      ["statements", "Figures taken, each with its page", nIN0.format(r.obs.length)], ["quality", "Accounting checks passed", `${q.passed} of ${q.checks}`], ...(ocr ? [["statements", "Scanned pages read by OCR", nIN0.format(ocr)]] : [])]
      .map(([h, a, b]) => `<li>${h ? `<a href="#${h}">` : "<p>"}<span>${esc(a)}</span><strong>${esc(b)}</strong>${h ? "</a>" : "</p>"}</li>`).join("");
    $("basisSeg").innerHTML = r.bases.map((b) => `<button type="button" aria-pressed="${b === state.basis}" data-b="${esc(b)}">${esc(cap1(b))}</button>`).join("");
  }

  /** The figures that follow you: the bar at the top and the marks beside each step. */
  function renderLive() {
    const r = state.result, res = state.val ? ER.runValuation(state.val) : null, has = res && isNum(res.weighted), qs = count(r.quality), pend = r.items.filter((i) => i.status === "Pending").length;
    const u = has && res.price ? res.weightedUpside : NaN;
    $("live").innerHTML = [has ? [`₹${cr(res.low)} to ₹${cr(res.high)}`, "Worst to best"] : null, has ? [`₹${cr(res.weighted)}`, "Weighted"] : null, res && res.price ? [`₹${cr(res.price)}`, "Share price"] : null, isNum(u) ? [`${u >= 0 ? "+" : "−"}${pc(Math.abs(u), 0)}`, "Against price", u >= 0 ? "good" : "bad"] : null]
      .filter(Boolean).map(([v, l, k]) => `<div><dt>${esc(l)}</dt><dd${k ? ` class="${k}"` : ""}>${esc(v)}</dd></div>`).join("");
    const mark = { statements: nIN0.format(r.obs.length), quality: `${qs.pass || 0} of ${r.quality.length}`, decisions: pend ? [`${pend} for you`] : "All made", market: res && res.price ? `₹${cr(res.price)}` : ["Add price"], valuation: has ? `₹${cr(res.weighted)}` : "–" };
    for (const a of document.querySelectorAll("#tabs a")) { const m = mark[a.dataset.v], s = a.querySelector("small"); if (!s) continue; s.textContent = Array.isArray(m) ? m[0] : m || ""; s.className = Array.isArray(m) ? "need" : ""; }
  }

  // ------------------------------------------------------------ views
  const rendered = new Set();
  function renderView() {
    if (!state.result) return;
    const v = state.view;
    for (const id of VIEW_IDS) $(`v-${id}`).classList.toggle("on", id === v);
    document.querySelectorAll("#tabs a").forEach((a) => {
      const on = a.dataset.v === v, box = $("tabs");
      a.setAttribute("aria-current", on ? "page" : "false");
      if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = a.offsetLeft - (box.clientWidth - a.offsetWidth) / 2;
    });
    if (!rendered.has("head")) { renderHead(); rendered.add("head"); }
    if (rendered.has(v)) return;
    rendered.add(v);
    ({ overview: renderOverview, statements: renderStatements, quality: renderQuality, market: renderMarket, valuation: renderValuation, decisions: renderDecisions, export: renderExport })[v]();
  }
  const rerender = (v) => { rendered.delete(v); if (state.view === v) renderView(); };

  function renderOverview() {
    const r = state.result, c = ctx(state.basis), Y = c.years, y1 = c.y1, yp = c.yp;
    const delta = (d, goodIfUp, text, eps = 0.0005) => {
      if (!isNum(d)) return "";
      if (Math.abs(d) < eps) return `<span class="delta flat">${ic("minus")}No change</span>`;
      const good = goodIfUp ? d >= 0 : d <= 0;
      return `<span class="delta ${good ? "good" : "bad"}">${ic(d >= 0 ? "up" : "down")}${esc(text)}</span>`;
    };
    const K = [
      { l: `Revenue ${y1}`, v: gv(c, "revenue_from_operations", y1), f: (x) => ERX.F.rsCr(x), d: delta(rv(c, "Revenue growth", y1), true, `${pc(Math.abs(rv(c, "Revenue growth", y1)))} YoY`), s: series(c, (y) => gv(c, "revenue_from_operations", y)) },
      { l: "EBITDA margin", v: rv(c, "EBITDA margin", y1), f: (x) => pc(x), d: delta(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp), true, `${(Math.abs(rv(c, "EBITDA margin", y1) - rv(c, "EBITDA margin", yp)) * 100).toFixed(1)} pp`), s: series(c, (y) => rv(c, "EBITDA margin", y)) },
      { l: "Return on equity", v: rv(c, "ROE", y1), f: (x) => pc(x), d: delta(rv(c, "ROE", y1) - rv(c, "ROE", yp), true, `${(Math.abs(rv(c, "ROE", y1) - rv(c, "ROE", yp)) * 100).toFixed(1)} pp`), s: series(c, (y) => rv(c, "ROE", y)) },
      { l: "Net debt / EBITDA", v: rv(c, "Net debt incl. leases / EBITDA", y1), f: (x) => xx(x), d: delta(rv(c, "Net debt incl. leases / EBITDA", y1) - rv(c, "Net debt incl. leases / EBITDA", yp), false, `${Math.abs(rv(c, "Net debt incl. leases / EBITDA", y1) - rv(c, "Net debt incl. leases / EBITDA", yp)).toFixed(2)}x`, 0.005), s: series(c, (y) => rv(c, "Net debt incl. leases / EBITDA", y)) },
    ];
    $("kpis").innerHTML = K.map((k, i) => `<div class="kpi"><div class="l">${esc(k.l)}</div><div class="v" id="kv${i}"></div>${k.d}${spark(k.s, false)}</div>`).join("");
    K.forEach((k, i) => countUp($(`kv${i}`), k.v, k.f));

    chart($("chMain"), { title: "Revenue, and the EBITDA in it, ₹ crore", type: "bar", cats: Y, height: 340, fmt: fmtCr, labels: true, pick: ["revenue_from_operations", null],
      series: [{ name: "Revenue", values: Y.map((y) => gv(c, "revenue_from_operations", y)) }, { name: "EBITDA", values: Y.map((y) => gv(c, "d_ebitda", y)) }] });
    chart($("chMargins"), { title: "Margins", type: "line", cats: Y, fmt: fmtPct, series: ["EBITDA margin", "EBIT margin", "PAT margin"].map((nm) => ({ name: nm.replace(" margin", ""), values: Y.map((y) => rv(c, nm, y)) })) });
    chart($("chReturns"), { title: "Returns", type: "line", cats: Y, fmt: fmtPct, series: [["ROE", "ROE"], ["ROCE (pre-tax)", "ROCE"]].map(([k, nm]) => ({ name: nm, values: Y.map((y) => rv(c, k, y)) })) });
    chart($("chCash"), { title: "Cash flow, ₹ crore", type: "bar", cats: Y, fmt: fmtCr, labels: true, pick: ["cash_from_operations", null],
      series: [{ name: "From operations", values: Y.map((y) => gv(c, "cash_from_operations", y)) }, { name: "Free, after leases", values: Y.map((y) => gv(c, "d_fcf_post_lease", y)) }] });

    const obs = ERX.observations(c);
    const em = Y.map((y) => [y, rv(c, "EBITDA margin", y)]).filter(([, v]) => isNum(v));
    const pk = em.reduce((a, b) => (b[1] > a[1] ? b : a), em[0]);
    const nd = rv(c, "Net debt excl. leases", y1);
    $("insights").innerHTML = [
      [pc(obs.cagr), `Revenue growth a year, ${c.y0.replace("FY20", "FY")}–${y1.replace("FY20", "FY")}`],
      [pk && pk[0] !== y1 ? `${pc(pk[1])} → ${pc(rv(c, "EBITDA margin", y1))}` : pc(rv(c, "EBITDA margin", y1)), pk && pk[0] !== y1 ? `EBITDA margin, ${pk[0].replace("FY20", "FY")} peak to now` : em.length > 2 ? "EBITDA margin, the highest in the period" : `EBITDA margin, ${y1.replace("FY20", "FY")}`],
      [`₹${crc(Math.abs(nd))} cr`, isNum(nd) && nd < 0 ? "Net cash, before leases" : "Net debt, before leases"],
      [xx(rv(c, "CFO / EBITDA", y1)), "Cash conversion (CFO / EBITDA)"],
    ].map(([b, t]) => `<div class="it"><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join("");

    const qs = count(r.quality), auto = r.items.filter((i) => i.status === "Auto-approved").length, pend = r.items.filter((i) => i.status === "Pending").length;
    const vres = state.val ? ER.runValuation(state.val) : null, u = vres && vres.weightedUpside, cf = r.items.filter((i) => i.kind === "conflict");
    const next = [["quality", "Earnings quality", `${qs.pass || 0} of ${r.quality.length} checks pass`, `${qs.watch || 0} to watch, ${qs.flag || 0} flagged`],
      ["decisions", "Judgement calls", pend ? `${pend} need${pend > 1 ? "" : "s"} you` : `${auto} of ${r.items.length} made by rules`, cf.length ? `${cf.length} statement${cf.length > 1 ? "s" : ""} differ between files: ${cf.some((i) => i.status === "Pending") ? "your call" : cf.every((i) => i.meta && i.meta.usedAudited) ? "audited copy used" : "see Decisions"}` : pend ? `${auto} of ${r.items.length} made by rules` : "Change any of them yourself"]];
    if (vres && isNum(vres.weighted)) next.push(["valuation", "DCF value a share", `₹${cr(vres.low)} to ₹${cr(vres.high)}`, `Weighted ₹${cr(vres.weighted)}, ${vres.price ? `${pc(Math.abs(u), 0)} ${u >= 0 ? "above" : "below"} the ₹${cr(vres.price)} price` : "no share price yet"}`]);
    $("next").innerHTML = next.map(([h, a, b, d]) => `<a href="#${h}"><span>${esc(a)}</span><b>${esc(b)}</b><small>${esc(d)}</small></a>`).join("");
  }
  const count = (q) => q.reduce((a, x) => ((a[x.status] = (a[x.status] || 0) + 1), a), {});

  const DER = [["Exceptional items treated as recurring", "d_exceptional_in_ebitda"], ["EBITDA", "d_ebitda"], ["EBIT", "d_ebit"], ["Total equity", "d_total_equity"],
    ["Borrowings", "d_borrowings"], ["Lease liabilities", "d_lease_liabilities"], ["Cash + liquid investments", "d_cash_and_liquid_investments"], ["FCF after leases", "d_fcf_post_lease"]];
  const TOTALS = new Set(["revenue_from_operations", "total_income", "total_expenses", "profit_before_tax", "profit_after_tax", "total_assets", "total_equity_and_liabilities", "cash_from_operations", "cash_from_investing", "cash_from_financing", "cash_closing"]);
  const SECTIONS = [["all", "All"], ["Income statement", "Income"], ["Balance sheet", "Balance sheet"], ["Cash flow (outflows negative, as printed)", "Cash flow"], ["Calculated", "Calculated"], ["Ratios", "Ratios"]];
  const PLAIN = new Set(["eps_basic_diluted", "shares_basic_nos"]); // not money totals, so they have no share of revenue
  function renderStatements() {
    const r = state.result, c = ctx(state.basis), Y = c.years, mode = state.stMode, find = state.stFind.trim().toLowerCase();
    const restated = new Set(r.findings.filter((f) => f.rule === "restatement" && f.basis === state.basis).map((f) => `${f.detail.metric}|${f.fy}`));
    $("stSeg").innerHTML = SECTIONS.map(([k, l]) => `<button type="button" data-s="${esc(k)}" aria-pressed="${k === state.stSec}">${esc(l)}</button>`).join("");
    for (const b of $("stMode").children) b.setAttribute("aria-pressed", b.dataset.m === mode);
    const signed = (v, f) => (isNum(v) ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${f(Math.abs(v))}` : "–");
    /** One figure in the chosen view: as printed, against the year before, or as a share of revenue or assets. */
    const show = (sec, key, y) => {
      const v = c.P.rows[key][y];
      if (!isNum(v)) return "–";
      if (mode === "g") { const i = Y.indexOf(y), p = i ? c.P.rows[key][Y[i - 1]] : NaN; return isNum(p) && p > 0 && v >= 0 ? signed(v / p - 1, (x) => pc(x)) : "–"; }
      if (mode === "s") { const d = PLAIN.has(key) ? NaN : gv(c, sec === "Balance sheet" ? "total_assets" : "revenue_from_operations", y); return isNum(d) && d > 0 ? pc(v / d) : "–"; }
      return key === "eps_basic_diluted" ? v.toFixed(2) : cr2(v);
    };
    let n = 0, h = `<thead><tr><th>${{ v: "₹ crore", g: "Change on the year before", s: "Share of revenue or total assets" }[mode]}</th>${Y.map((y) => `<th>${esc(y)}</th>`).join("")}</tr></thead><tbody>`;
    const block = (id, title, rows) => { // rows: [label, html cells, class]
      if (state.stSec !== "all" && state.stSec !== id) return;
      const on = rows.filter(([l]) => !find || l.toLowerCase().includes(find));
      if (!on.length) return;
      n += on.length;
      h += `<tr class="sec"><td colspan="${Y.length + 1}">${esc(title)}</td></tr>` + on.map(([l, cells, cls]) => `<tr${cls ? ` class="${cls}"` : ""}><td>${esc(l)}</td>${cells}</tr>`).join("");
    };
    for (const [sec, list] of Object.entries(ERX.STATEMENT_ROWS)) block(sec, sec.replace(/ \(.*/, ""), list.filter(([, key]) => c.P.rows[key]).map(([label, key]) => [label.replace(" (₹, not scaled)", " (₹)"), Y.map((y) => {
      if (!isNum(c.P.rows[key][y])) return "<td>–</td>";
      return `<td><button class="cell${restated.has(`${key}|${y}`) ? " restated" : ""}" type="button" data-m="${esc(key)}" data-y="${esc(y)}">${esc(show(sec, key, y))}</button></td>`;
    }).join(""), TOTALS.has(key) ? "tot" : ""]));
    block("Calculated", "Calculated", DER.filter(([, key]) => c.P.rows[key] && Object.keys(c.P.rows[key]).length).map(([label, key]) => [label, Y.map((y) => `<td>${esc(show("Calculated", key, y))}</td>`).join(""), "der"]));
    block("Ratios", "Ratios", ER.RATIO_DEFS.map(([name, kind]) => [name, Y.map((y, i) => {
      const v = rv(c, name, y), p = i ? rv(c, name, Y[i - 1]) : NaN, d = v - p;
      if (mode === "g") return `<td>${esc(!isNum(d) ? "–" : kind === "pct" ? signed(d, (x) => `${(x * 100).toFixed(1)} pp`) : kind === "x" ? signed(d, (x) => xx(x)) : kind === "days" ? signed(d, (x) => `${x.toFixed(0)} days`) : "–")}</td>`;
      return `<td>${esc(kind === "pct" ? pc(v) : kind === "x" ? xx(v) : kind === "days" ? (isNum(v) ? v.toFixed(0) : "–") : crc(v))}</td>`;
    }).join(""), "der"]));
    $("stTable").innerHTML = h + "</tbody>";
    $("stNote").textContent = !n ? "No line has that name. Try a shorter word." : [find ? `${n} line${n > 1 ? "s" : ""} found.` : "", restated.size ? "A figure underlined in coral was restated in a later report." : ""].filter(Boolean).join(" ");
  }
  function renderQuality() {
    const r = state.result, qs = count(r.quality), total = r.quality.length;
    const split = (v) => { const m = /^(.*?)\s(\(.+\)|since .+)$/.exec(v); return m ? [m[1], m[2].replace(/^\(|\)$/g, "")] : [v, ""]; };
    $("qhead").textContent = `${qs.pass || 0} of ${total} checks pass`;
    $("qsub").textContent = `${[`${qs.watch || 0} to watch`, qs.flag ? `${qs.flag} flagged` : "none flagged", ...(qs.na ? [`${qs.na} without data`] : [])].join(", ")}. Open a line to see what it checks and why.`;
    const ORDER = [["flag", "Flag"], ["watch", "Watch"], ["pass", "Pass"], ["na", "No data"]].filter(([k]) => qs[k]);
    $("qdots").innerHTML = [...ORDER].reverse().map(([k]) => `<i class="${k}"></i>`.repeat(qs[k])).join("");
    $("qgrid").innerHTML = ORDER.map(([k, word]) =>
      `<div class="grp ${k}"><h3><span>${word}</span><span>${qs[k]}</span></h3>${r.quality.filter((q) => q.status === k).map((q) => {
        const [big, small] = split(String(q.value).replace(/^-/, "−"));
        return `<details class="ro"><summary><span>${esc(q.title)}</span><strong>${esc(big)}${small ? `<small>${esc(small)}</small>` : ""}</strong>${PLUS}</summary><div class="body"><p>${esc(q.detail)}</p><p>${esc(q.why)}</p></div></details>`;
      }).join("")}</div>`).join("");
    renderTies();
  }

  const TIES = [["balance_sheet", "Assets equal equity and liabilities"], ["income_statement", "Profit adds up, line by line"], ["cash_flow", "Cash flow reaches the closing cash"], ["cross_statement", "The three statements agree"], ["completeness", "Every needed line was found"], ["lines_vs_total", "Lines add to their total"], ["restatement", "Later reports print the same figure"]];
  function renderTies() {
    const r = state.result, c = ctx(state.basis), q = ERX.quality(r), F = r.findings.filter((f) => f.basis === state.basis && f.fy);
    $("tieSub").textContent = `${q.passed} of ${q.checks} sums agree across ${r.bases.length > 1 ? "both sets of accounts" : "the accounts"}. Shown here: ${state.basis}.`;
    const known = new Set(TIES.map(([k]) => k)), rows = [...TIES, ...[...new Set(F.map((f) => f.rule))].filter((k) => !known.has(k)).map((k) => [k, cap1(k.replace(/_/g, " "))])].filter(([k]) => F.some((f) => f.rule === k));
    $("tie").innerHTML = `<thead><tr><th>Check</th>${c.years.map((y) => `<th>${esc(y)}</th>`).join("")}</tr></thead><tbody>${rows.map(([k, l]) => `<tr><th scope="row">${esc(l)}</th>${c.years.map((y) => {
      const m = F.filter((f) => f.rule === k && f.fy === y), bad = m.some((f) => f.severity !== "info");
      return `<td>${m.length ? `<button type="button" class="tk${bad ? " bad" : ""}" data-r="${esc(k)}" data-y="${esc(y)}" aria-pressed="false" aria-label="${esc(`${l}, ${y}: ${bad ? "look at this" : "agrees"}`)}">${ic(bad ? "alert" : "check")}<span>${m.length > 1 ? m.length : ""}</span></button>` : '<span class="muted">–</span>'}</td>`; }).join("")}</tr>`).join("")}</tbody>`;
    $("tieNote").textContent = "Choose a mark to see the sum behind it.";
  }
  function showTie(b) {
    for (const x of $("tie").querySelectorAll(".tk")) x.setAttribute("aria-pressed", x === b);
    const m = state.result.findings.filter((f) => f.basis === state.basis && f.rule === b.dataset.r && f.fy === b.dataset.y);
    $("tieNote").innerHTML = `<b>${esc(b.dataset.y)}</b> ${m.map((f) => esc(f.message.replace(": computed ", ". Worked out ").replace(" vs reported ", ", printed ").replace(/-(\d)/g, "−$1")) + ".").join(" ")}`;
  }

  // ---------------- market
  const MKEYS = ["rf", "erp", "beta", "credit_spread", "tax", "debt_weight", "nominal_gdp"];
  const MK_LABEL = { rf: "Risk-free rate (10-year G-sec)", erp: "Equity risk premium", beta: "Beta", credit_spread: "Credit spread", tax: "Marginal tax rate", debt_weight: "Debt weight (no price)", nominal_gdp: "Long-run nominal GDP growth" };
  const xx1 = (v) => (isNum(v) ? `${v.toFixed(1)}x` : "–");
  const memoKey = () => `erd.market.v1:${state.company}`;
  const isoDay = (t) => { const d = ER.dateOf(t); return isNum(d) ? new Date(d).toISOString().slice(0, 10) : ""; };
  function saveMarket() {
    if (!state.val) return;
    const m = state.val.market, o = { price: m.price, price_date: m.price_date, low52: m.low52, high52: m.high52, entity: m.entity, peers: state.val.peers, over: {} };
    for (const k of MKEYS) if (m[k] !== ER.RULES.MARKET[k].value) o.over[k] = m[k];
    try { localStorage.setItem(memoKey(), JSON.stringify(o)); } catch (e) { /* storage unavailable */ }
  }
  function loadMarket(setup) {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(memoKey()) || "null"); } catch (e) { o = null; }
    if (!o || typeof o !== "object") return;
    const m = setup.market;
    for (const k of ["price", "low52", "high52"]) if (isNum(o[k]) && o[k] > 0) m[k] = o[k];
    if (isNum(m.low52) && isNum(m.high52) && m.low52 > m.high52) [m.low52, m.high52] = [m.high52, m.low52];
    if (typeof o.price_date === "string") m.price_date = o.price_date.slice(0, 40);
    if (["corporate", "bank", "insurer", "holding"].includes(o.entity)) m.entity = o.entity;
    if (o.over && typeof o.over === "object") for (const k of MKEYS) if (isNum(o.over[k])) m[k] = o.over[k];
    if (Array.isArray(o.peers)) setup.peers = o.peers.slice(0, 12).filter((x) => x && typeof x === "object")
      .map((x) => ({ name: String(x.name || "").slice(0, 40), pe: isNum(x.pe) ? x.pe : null, ev_ebitda: isNum(x.ev_ebitda) ? x.ev_ebitda : null }));
  }
  const ensurePeers = () => { if (!state.val.peers || !state.val.peers.length) state.val.peers = [{ name: "", pe: null, ev_ebitda: null }, { name: "", pe: null, ev_ebitda: null }, { name: "", pe: null, ev_ebitda: null }]; };

  function renderMarket() {
    const s = state.val;
    if (!s) { $("mkTiles").innerHTML = '<p class="muted">Not enough data for market measures.</p>'; return; }
    const m = s.market, M = ER.RULES.MARKET;
    $("mkAsOf").textContent = `Type today’s share price. The other inputs are reference values from ${M.as_of}.`;
    $("mkPrice").value = isNum(m.price) ? m.price : "";
    $("mkDate").value = isoDay(m.price_date);
    $("mkLow").value = isNum(m.low52) ? m.low52 : "";
    $("mkHigh").value = isNum(m.high52) ? m.high52 : "";
    $("mkEntity").value = m.entity || "corporate";
    $("mkInputs").innerHTML = MKEYS.map((k) => {
      const pct = k !== "beta", v = m[k];
      return `<div class="mi"><label for="mk-${k}">${esc(MK_LABEL[k])}</label><div class="in"><input id="mk-${k}" data-mk="${k}" data-pct="${pct}" type="number" inputmode="decimal" step="${pct ? "0.05" : "0.05"}" value="${esc(pct ? +(v * 100).toFixed(3) : +v.toFixed(2))}">${pct ? '<span class="u">%</span>' : ""}</div>`
        + `<span class="st" id="st-${k}"></span>${M[k].url ? `<a class="src" href="${esc(M[k].url)}" target="_blank" rel="noopener" title="${esc(M[k].source)}" aria-label="Source: ${esc(M[k].source)}">${ic("link")}</a>` : `<span class="src" title="${esc(M[k].source)}">${ic("info")}</span>`}</div>`;
    }).join("");
    ensurePeers();
    renderPeers();
    renderMarketDyn();
  }
  function renderPeers() {
    const P = state.val.peers;
    $("mkPeers").innerHTML = `<thead><tr><th>Peer</th><th>P/E</th><th>EV/EBITDA</th><th><span class="sr">Remove</span></th></tr></thead><tbody>${P.map((x, i) =>
      `<tr><td><input data-pi="${i}" data-pk="name" value="${esc(x.name || "")}" placeholder="Company" maxlength="40" aria-label="Peer ${i + 1} name"></td>`
      + `<td><input data-pi="${i}" data-pk="pe" type="number" inputmode="decimal" step="any" value="${isNum(x.pe) ? x.pe : ""}" aria-label="Peer ${i + 1} P/E"></td>`
      + `<td><input data-pi="${i}" data-pk="ev_ebitda" type="number" inputmode="decimal" step="any" value="${isNum(x.ev_ebitda) ? x.ev_ebitda : ""}" aria-label="Peer ${i + 1} EV/EBITDA"></td>`
      + `<td><button class="xbtn" type="button" data-prm="${i}" aria-label="Remove peer ${i + 1}">${ic("x")}</button></td></tr>`).join("")}</tbody>`;
  }
  function renderMarketDyn() {
    const s = state.val, m = s.market, M = ER.RULES.MARKET, f = s.facts, res = ER.runValuation(s), mm = res.market;
    const SHORT = { "Neutral default": "Default" };
    for (const k of MKEYS) { const el = $(`st-${k}`); if (!el) continue; const you = Math.abs(m[k] - M[k].value) > 1e-12; el.textContent = you ? "Yours" : SHORT[M[k].status] || M[k].status; el.className = `st${you ? " you" : ""}`; el.title = M[k].source; }
    const T = [["Market cap", mm ? `₹${crc(mm.mcap)} cr` : "", ""], [`P/E, ${f.year}`, mm ? xx1(mm.pe) : "", `on ${f.epsFrom === "profit / shares" ? "profit per share" : "annual EPS"} ${isNum(f.eps) ? `${f.eps < 0 ? "−" : ""}₹${Math.abs(f.eps).toFixed(1)}` : "₹–"}`],
      ["EV / EBITDA", mm ? xx1(mm.evEbitdaPost) : "", "Ind AS 116"], ["EV / cash EBITDA", mm ? xx1(mm.evEbitdaPre) : "", "after lease payments"],
      ["Price / book", mm ? xx1(mm.pb) : "", ""], ["FCF yield", mm ? pc(mm.fcfYield) : "", mm ? `dividend ${pc(mm.divYield)}` : "after leases"]];
    $("mkTiles").innerHTML = T.map(([l, v, n]) => `<div class="mt${v ? "" : " empty"}"><span class="l">${esc(l)}</span><b${v.length > 10 ? ' class="long"' : ""}>${esc(v || "–")}</b><span class="n">${esc(n)}</span></div>`).join("")
      + `<p class="mnote">Multiples use ${esc(f.year)} annual figures. Google and NSE show P/E on the last four quarters, so theirs can differ.</p>`;
    const cc = res.cc;
    $("mkWacc").innerHTML = `<div><b>${esc(pc(cc.ke, 2))}</b>Cost of equity</div><div><b>${esc(pc(cc.kdAT, 2))}</b>Debt, after tax</div><div><b>${esc(pc(cc.wD, 1))}</b>Debt weight${cc.weights === "market" ? ", market" : ""}</div><div class="big"><b>${esc(pc(cc.wacc, 2))}</b>WACC</div>`;
    const b = s.scen.base;
    $("mkImplied").innerHTML = res.unsuitable ? '<p class="muted">No value is worked out for this type of company, so there is nothing to compare the price with.</p>' : res.price
      ? `<div class="implied"><div><b>${esc(ERX.implied(res).growth)}</b>revenue growth a year for five years<span>The base case has ${esc(pc(b.g1))}</span></div><div><b>${esc(ERX.implied(res).margin)}</b>or this cash EBITDA margin by year 5<span>The base case has ${esc(pc(b.mT))}</span></div></div>`
      : `<p class="muted">Type a share price above to see the growth it needs.</p>`;
    const pe = res.peers.pe, ev = res.peers.ev;
    $("mkPeerStats").innerHTML = pe.n || ev.n
      ? `<div class="kv">${pe.n ? `<div><b>${esc(xx1(pe.med))}</b>Median P/E</div><div><b>₹${esc(cr(pe.mid))}</b>At median P/E</div>` : ""}${ev.n ? `<div><b>${esc(xx1(ev.med))}</b>Median EV/EBITDA</div><div><b>₹${esc(cr(ev.mid))}</b>At median EV/EBITDA</div>` : ""}</div>`
      : `<p class="muted small" style="padding-top:12px">Add peers' P/E or EV/EBITDA to see them on the valuation range. Three or more give a fairer middle range.</p>`;
    $("entityWarn").innerHTML = res.entityWarning ? `<div class="warnbox">${ic("alert")}<span>${esc(res.entityWarning)}</span></div>` : "";
  }
  function marketChanged() { ER.setSpreads(state.val); saveMarket(); renderMarketDyn(); renderLive(); for (const v of ["valuation", "overview", "export"]) rendered.delete(v); }

  // ---------------- valuation
  const AROWS = [["prob", "Probability", 5], ["g1", "Growth, years 1–5", 0.5], ["gT", "Terminal growth", 0.25], ["mT", "Cash EBITDA margin, year 5", 0.5],
    ["s2c", "New sales per ₹1 of new capital, ₹", 0.25], ["nwc", "Working capital, % of revenue change", 0.5], ["dep", "Depreciation, % of revenue", 0.25],
    ["waccShift", "WACC adjustment", 0.25], ["ronicSpread", "Return on new capital above WACC", 0.5]];
  function renderValuation() {
    const s = state.val;
    if (!s) { $("valHero").innerHTML = '<p class="muted">Not enough data for a valuation.</p>'; return; }
    const keys = Object.keys(s.scen);
    $("valAssume").innerHTML = `<thead><tr><th>In %, unless marked</th>${keys.map((k) => `<th data-sk="${esc(k)}">${esc(s.scen[k].label)}</th>`).join("")}</tr></thead><tbody>${AROWS.map(([p, label, step]) =>
      `<tr><td>${esc(label)}</td>${keys.map((k) => `<td><input class="ain" type="number" inputmode="decimal" step="${step}" data-sk="${k}" data-sp="${p}" value="${esc(+(s.scen[k][p] * (p === "s2c" ? 1 : 100)).toFixed(2))}" aria-label="${esc(label)}, ${esc(s.scen[k].label)} case${p === "s2c" ? "" : ", percent"}"></td>`).join("")}</tr>`).join("")}</tbody>`;
    renderValDyn();
  }
  function heatTable(el, sp, mid, rowHead, colHead) {
    const shade = (t) => (t > 0.3 ? "#b9cbe0" : t > 0.1 ? "#dce6f1" : t > 0.03 ? "#eaf0f7" : t > -0.03 ? "#f5f7fa" : "#fff"); // deeper blue = higher value
    el.innerHTML = `<thead><tr><th rowspan="2">${esc(rowHead)}</th><th colspan="${sp.cols.length}">${esc(colHead)}</th></tr><tr>${sp.cols.map((v) => `<th>${esc(pc(v))}</th>`).join("")}</tr></thead><tbody>${sp.rows.map((rv0, i) => `<tr><th>${esc(pc(rv0))}</th>${sp.grid[i].map((v, j) => {
      if (!isNum(v)) return "<td>–</td>";
      const base = i === 2 && j === 2;
      return `<td style="background:${base ? "var(--blue);color:#fff" : shade(mid > 0 ? v / mid - 1 : 0)}">₹${esc(cr(v))}</td>`;
    }).join("")}</tr>`).join("")}</tbody>`;
  }
  function football(host, rows, price) {
    const draw = () => {
      const W = Math.max(280, host.clientWidth || 700), narrow = W < 620, lab = narrow ? 0 : 250, rowH = narrow ? 76 : 52, top = price ? 36 : 14;
      const vals = rows.flatMap((x) => [x.lo, x.hi, ...(x.marks || []).map((mm) => mm[1])]).concat(price ? [price] : []).filter(isNum);
      if (!vals.length) { host.innerHTML = '<p class="muted small">Not enough data.</p>'; return; }
      const ticks = niceTicks(Math.max(0, Math.min(...vals) * 0.9), Math.max(...vals) * 1.06, narrow ? 3 : 5);
      const lo = ticks[0], hi = ticks[ticks.length - 1], padR = narrow ? 12 : 64, x0 = narrow ? 12 : lab + 54, sx = (v) => x0 + ((v - lo) / (hi - lo)) * (W - x0 - padR);
      const H = top + rows.length * rowH + 30;
      const col = { dcf: "var(--s1)", sens: "var(--s2)", pe: "var(--s3)", ev: "#6488b3", "52w": "#93a0b8" };
      let g = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Valuation range in rupees per share">`, names = "";
      if (narrow) rows.forEach((x, i) => { const cy = top + i * rowH + rowH / 2 + 14; g += `<rect x="${x0}" y="${cy - 13}" width="${W - x0 - padR}" height="26" rx="9" style="fill:var(--mist)"/>`; });
      for (const t of ticks) g += narrow ? `<text x="${sx(t)}" y="${H - 8}" text-anchor="${t === lo ? "start" : t === hi ? "end" : "middle"}" font-size="14" style="fill:var(--mute)">₹${esc(cr(t))}</text>` : `<line x1="${sx(t)}" x2="${sx(t)}" y1="${top - 6}" y2="${H - 26}" style="stroke:var(--grid)"/><text x="${sx(t)}" y="${H - 8}" text-anchor="middle" font-size="14" style="fill:var(--mute)">₹${esc(cr(t))}</text>`;
      rows.forEach((x, i) => {
        const cy = top + i * rowH + rowH / 2 + (narrow ? 14 : 0), rng = isNum(x.lo) && isNum(x.hi) ? `₹${esc(cr(x.lo))} to ₹${esc(cr(x.hi))}` : "";
        names += narrow ? `<text x="0" y="${cy - 23}" font-size="15" style="fill:var(--ink)">${esc(x.label.replace("Base DCF: WACC ±1pp, g ±0.5pp", "Base DCF, rates moved"))}</text><text x="${W}" y="${cy - 23}" text-anchor="end" font-size="15" font-weight="600" style="fill:var(--ink)">${rng}</text>` : `<text x="0" y="${cy + 6}" font-size="17" style="fill:var(--ink)">${esc(x.label)}</text>`;
        if (!isNum(x.lo) || !isNum(x.hi)) return;
        g += `<rect class="ffb" data-i="${i}" x="${sx(x.lo)}" y="${cy - 13}" width="${Math.max(3, sx(x.hi) - sx(x.lo))}" height="26" rx="${Math.min(9, Math.max(3, sx(x.hi) - sx(x.lo)) / 2)}" style="fill:${col[x.key] || "var(--mute)"}"/>`;
        if (!narrow) names += `<text x="${sx(x.lo) - 6}" y="${cy + 4}" text-anchor="end" font-size="14" class="v hal" style="fill:var(--ink)">₹${esc(cr(x.lo))}</text><text x="${sx(x.hi) + 6}" y="${cy + 4}" font-size="14" class="v hal" style="fill:var(--ink)">₹${esc(cr(x.hi))}</text>`;
        for (const [nm, v] of x.marks || []) {
          if (!isNum(v)) continue;
          g += nm === "Weighted" ? `<circle cx="${sx(v)}" cy="${cy}" r="9" style="fill:var(--sun);stroke:var(--ink)" stroke-width="3"><title>Weighted ₹${esc(cr(v))}</title></circle>`
            : `<line x1="${sx(v)}" x2="${sx(v)}" y1="${cy - 13}" y2="${cy + 13}" style="stroke:#fff" stroke-width="3"><title>${esc(nm)} ₹${esc(cr(v))}</title></line>`;
        }
      });
      if (price) g += (narrow ? rows.map((x, i) => { const cy = top + i * rowH + rowH / 2 + 14; return `<line x1="${sx(price)}" x2="${sx(price)}" y1="${cy - 17}" y2="${cy + 17}" style="stroke:var(--ink)" stroke-width="3"/>`; }).join("") : `<line x1="${sx(price)}" x2="${sx(price)}" y1="${top - 8}" y2="${H - 26}" style="stroke:var(--ink)" stroke-width="2" stroke-dasharray="5 4"/>`) + `<text x="${sx(price)}" y="${top - 14}" text-anchor="middle" font-size="15" font-weight="600" style="fill:var(--ink)">Price ₹${esc(cr(price))}</text>`;
      host.innerHTML = g + names + "</svg>";
    };
    draw();
    if (host._ro) host._ro.disconnect();
    host._ro = new ResizeObserver(() => draw());
    host._ro.observe(host);
  }
  /** The model laid out year by year, so every step from revenue to present value can be followed. */
  function renderValWork(s, d, res) {
    const f = s.facts, past = (f.history || []).slice(-3), num = (v) => (isNum(v) ? ERX.F.num(v) : "–"), pct = (v) => (isNum(v) ? pc(v) : "–");
    const neg = (v) => (isNum(v) ? (v > 0 ? `(${ERX.F.num(v)})` : ERX.F.num(Math.abs(v))) : "–"); // a deduction is shown in brackets
    // [label, past-year value, forecast-year value, format, strong]
    const L = [
      ["Revenue", (h) => h.rev, (x) => x.rev, num, true],
      ["Growth", (h) => h.g, (x) => x.g, pct],
      ["Cash EBITDA, after lease payments", (h) => h.m * h.rev, (x) => x.ebitda, num],
      ["Margin", (h) => h.m, (x) => x.m, pct],
      ["Less depreciation", (h) => h.dep * h.rev, (x) => x.dep, neg],
      ["EBIT", (h) => (h.m - h.dep) * h.rev, (x) => x.ebit, num, true],
      ["Less tax", null, (x) => x.tax, neg],
      ["After-tax operating profit (NOPAT)", null, (x) => x.nopat, num],
      ["Add back depreciation", null, (x) => x.dep, num],
      ["Less capex", (h) => h.capex * h.rev, (x) => x.capex, neg],
      ["Less working capital", null, (x) => x.dnwc, neg],
      ["Free cash flow", null, (x) => x.fcff, num, true],
      ["Discount factor, mid-year", null, (x) => x.df * d.adj, (v) => (isNum(v) ? v.toFixed(3) : "–")],
      ["Present value", null, (x) => x.pv * d.adj, num, true],
    ];
    $("valWork").innerHTML = `<thead><tr><th>₹ crore</th>${past.map((h) => `<th class="act">${esc(h.y)}<small>actual</small></th>`).join("")}${d.rows.map((x) => `<th>${esc(x.year)}<small>forecast</small></th>`).join("")}</tr></thead><tbody>${L.map(([l, a, b, fmt, strong]) =>
      `<tr${strong ? ' class="st"' : ""}><th>${esc(l)}</th>${past.map((h) => `<td class="act">${a ? esc(fmt(a(h))) : ""}</td>`).join("")}${d.rows.map((x) => `<td>${esc(fmt(b(x)))}</td>`).join("")}</tr>`).join("")}</tbody>`;
    $("valWorkHead").textContent = `${s.scen[state.scen].label} case, year by year`;
    const how = ERX.howSet({ s, f, mk: s.market, res, keys: Object.keys(s.scen) });
    $("valHow").innerHTML = AROWS.map(([p, label]) => `<dt>${esc(label)}</dt><dd>${esc(how[p])}</dd>`).join("");
  }
  /** Move one assumption at a time in the base case, and see how far the value of a share goes. Same engine, nothing kept. */
  const MOVES = [["mT", 0.01, "Cash margin, year 5", "1 pp"], ["g1", 0.02, "Growth, years 1 to 5", "2 pp"], ["waccShift", 0.01, "Discount rate", "1 pp"], ["gT", 0.005, "Terminal growth", "0.5 pp"], ["s2c", 0.5, "New sales per ₹1 of capital", "₹0.50"], ["dep", 0.005, "Depreciation, % of revenue", "0.5 pp"], ["nwc", 0.01, "Working capital, % of change", "1 pp"], ["ronicSpread", 0.01, "Return on new capital", "1 pp"]];
  function tornado(s, base) {
    const at = (k, d) => {
      const x = clone(s), b = x.scen.base;
      b[k] += d;
      if (k === "ronicSpread") b.spreadSet = true; else ER.setSpreads(x);
      const o = ER.runValuation(x).scen.base;
      return o.ok ? o.perShare : NaN;
    };
    const rows = MOVES.map(([k, d, l, u]) => { const a = at(k, -d), z = at(k, d); return { l, u, lo: Math.min(a, z), hi: Math.max(a, z), down: a > z }; }).filter((r) => isNum(r.lo) && isNum(r.hi)).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo));
    const still = rows.filter((r) => r.hi - r.lo < 2);
    for (const r of still) rows.splice(rows.indexOf(r), 1);
    if (!rows.length) { $("torn").innerHTML = '<p class="muted">The base case cannot be tested with these figures.</p>'; return; }
    const lo = Math.min(...rows.map((r) => r.lo), base), hi = Math.max(...rows.map((r) => r.hi), base), tight = $("torn").clientWidth < 520, P = (v) => (tight ? 19 : 13) + ((v - lo) / (hi - lo || 1)) * (tight ? 60 : 74);
    $("torn").innerHTML = rows.map((r) => `<div class="tr"><div>${esc(r.l)}<small>${esc(r.u)} lower or higher</small></div><div class="tb" style="--m:${P(base).toFixed(2)}%"><i class="lo" style="left:${P(r.lo).toFixed(2)}%;width:${Math.max(0, P(base) - P(r.lo)).toFixed(2)}%"></i><i class="hi" style="left:${P(base).toFixed(2)}%;width:${Math.max(0, P(r.hi) - P(base)).toFixed(2)}%"></i><b class="a" style="left:${P(r.lo).toFixed(2)}%">₹${esc(cr(r.lo))}</b><b class="z" style="left:${P(r.hi).toFixed(2)}%">₹${esc(cr(r.hi))}</b></div></div>`).join("")
      + `<p class="tleg">The black line is the base case, ₹${esc(cr(base))} a share.${still.length ? ` Moving ${esc(still.map((r) => r.l.split(",")[0].toLowerCase()).join(" or "))} by ${esc(still[0].u)} changes it by less than ₹2.` : ""}</p>`;
  }
  function renderValDyn() {
    const s = state.val, res = ER.runValuation(s), keys = Object.keys(s.scen);
    renderLive();
    if (!keys.includes(state.scen)) state.scen = keys.includes("base") ? "base" : keys[0];
    const sel = state.scen, d = res.scen[sel];
    const warns = [...new Set(Object.values(res.scen).flatMap((x) => [...(x.errors || []), ...(x.warnings || [])]).concat(res.warnings || []))];
    $("v-valuation").classList.toggle("nodcf", !!res.unsuitable); // nothing to show but the reason
    $("valWarn").innerHTML = [res.entityWarning, ...warns, res.carry.state === "nodate" ? `Add the date of the share price on the Market page. Until then the value is as at ${res.carry.from}, not the day of the price.` : ""].filter(Boolean).map((w) => `<div class="warnbox">${ic("alert")}<span>${esc(w)}</span></div>`).join("");
    const up = (u) => (isNum(u) ? `<span class="delta ${u >= 0 ? "good" : "bad"}">${ic(u >= 0 ? "up" : "down")}${esc(pc(Math.abs(u), 0))}</span>` : "");
    $("valHero").innerHTML = keys.map((k) => { const x = res.scen[k], sc = s.scen[k];
        return `<button type="button" class="sc" data-s="${esc(k)}" aria-pressed="${k === sel}"><span class="l">${esc(sc.label)}<span>${esc(pc(sc.prob, 0))}</span></span><b>${x.ok ? "₹" + esc(cr(x.perShare)) : "–"}</b>${res.price && x.ok ? up(x.upside) : ""}</button>`; }).join("")
      + `<div class="vw"><div class="l"><b>Weighted value</b><br> of one share${res.carry.days ? `, ${esc(res.carry.to)}` : ""}${res.price ? `<div class="vcmp">${up(res.weightedUpside)} vs ₹${esc(cr(res.price))}</div>` : `<br><a class="addp" href="#market">Add a share price</a>`}</div><div class="vbig">${isNum(res.weighted) ? "₹" + esc(cr(res.weighted)) : "–"}</div></div>`;
    document.querySelectorAll("#valAssume [data-sk]").forEach((e) => e.classList.toggle("on", e.dataset.sk === sel));
    football($("ffChart"), res.football, res.price);
    $("lgPeers").hidden = !res.football.some((x) => x.key === "pe" || x.key === "ev");
    if (d && d.ok) {
      chart($("chFcf"), { title: `Cash each year, and its present value, ₹ crore`, type: "bar", cats: d.rows.map((x) => x.year), height: 520, ratio: 0.93, fmt: fmtCr, labels: true,
        series: [{ name: `Free cash flow, ${s.scen[sel].label.toLowerCase()} case`, values: d.rows.map((x) => x.fcff) }, { name: "Present value", values: d.rows.map((x) => x.pv * d.adj) }] });
      // from the value of the business to the value of a share; parts are rounded so that the line on screen adds up
      const f = s.facts, dp = ERX.F.crDp(), R = (v) => +(+v).toFixed(dp), eq = R(d.equityRaw), nc = R(f.netCash), mi = R(f.nci || 0), ten = R(d.sumPV * d.adj), late = R(eq - nc + mi - ten);
      const T = [["", ERX.F.num(ten), "Cash, years 1 to 10"], [late < 0 ? "−" : "+", ERX.F.num(Math.abs(late)), "Cash after year 10"], [nc < 0 ? "−" : "+", ERX.F.num(Math.abs(nc)), nc < 0 ? "Net debt" : "Net cash"],
        ...(mi ? [["−", ERX.F.num(mi), "Minority interest"]] : []), ["=", ERX.F.num(eq), "Equity, ₹ crore"], ["÷", f.shares >= 0.1 ? f.shares.toLocaleString("en-IN", { maximumFractionDigits: 3 }) : Math.round(f.shares * 1e7).toLocaleString("en-IN"), f.shares >= 0.1 ? "Shares, crore" : "Shares"], ...(res.carry.days ? [["×", d.carry.toFixed(3), `To ${res.carry.to}`]] : []), ["=", "₹" + cr(d.perShare), "One share"]];
      $("valEq").innerHTML = T.map(([o, n, l], i) => `<li${i === T.length - 1 ? ' class="r"' : ""}><span>${o}</span><strong>${esc(n)}</strong><p>${esc(l)}</p></li>`).join("");
      renderValWork(s, d, res);
      $("valKv").textContent = `${!(d.ev > 0) ? "This case uses more cash than it makes, so the business is worth nothing." : `The business is worth ${ERX.F.rsCr(d.ev)}, ${d.sumPV < 0 ? "all of it from after year 10, because years 1 to 10 use cash" : `and ${pc(d.tvShare, 0)} of that comes after year 10`}.`} Discount rate ${pc(d.inputs.wacc)}. Return on new capital ${pc(d.inputs.ronic)}${isNum(s.facts.roic) ? ` against ${pc(s.facts.roic)} earned today` : ""}.${isNum(d.exitMultiple) ? ` Exit multiple ${xx1(d.exitMultiple)} cash EBITDA.` : ""}${res.carry.days ? ` The forecast starts at the year end, ${res.carry.from}, where a share is worth ₹${cr(d.perShareYearEnd)}. That is carried ${res.carry.days} days to the price date at the ${pc(res.cc.ke)} cost of equity. Dividends paid since are not taken off.` : ""}`
        + (res.price && isNum(res.impliedGrowth) && isNum(res.impliedMargin) ? ` The price of ₹${cr(res.price)} needs ${pc(res.impliedGrowth)} growth a year for five years, or a ${pc(res.impliedMargin)} margin by year 5, with everything else as in the base case.` : res.price && res.unsuitable === null ? ` ${ERX.implied(res).line}` : "");
    } else { $("chFcf").innerHTML = `<p class="err">${esc((d && d.errors || []).join(" ") || (res.unsuitable ? "No value is shown for this type of company." : "This case cannot run."))}</p>`; $("valKv").textContent = ""; $("valEq").innerHTML = ""; $("valWork").innerHTML = ""; $("valHow").innerHTML = ""; }
    const b = res.scen.base;
    if (res.sensWG && b && b.ok) {
      heatTable($("sensWG"), res.sensWG, b.perShare, "Discount rate", "Terminal growth");
      heatTable($("sensGM"), res.sensGM, b.perShare, "Growth a year", "Cash EBITDA margin by year 5");
      tornado(s, b.perShare);
    } else { $("torn").innerHTML = ""; $("sensWG").innerHTML = ""; $("sensGM").innerHTML = ""; }
  }

  // ---------------- decisions and rules
  const RULE_FIELDS = [
    ["Automation", "policy", [["auto_mode", "Decide automatically", "bool"]]],
    ["Primary basis", "policy.primary_basis", [["prefer", "Prefer", "basis"]]],
    ["EBITDA definition", "policy.ebitda_definition", [["accept_default", "Accept standard", "bool"]]],
    ["Exceptional items", "policy.exceptional_items", [["recurring_if_years_in_window", "Recurring if in (years)", "int"], ["window_years", "…of last (years)", "int"], ["immaterial_pct_of_revenue", "Immaterial below (%)", "num"]]],
    ["Comparative-only years", "policy.comparative_only_year", [["accept", "Accept", "bool"]]],
    ["Restatements", "policy.restatement", [["tolerance_pct", "Accept below (%)", "num"]]],
    ["Unfamiliar lines", "policy.unknown_debt", [["count_as_debt", "Count debt", "bool"]]],
    ["Unfamiliar leases", "policy.unknown_lease", [["count_as_lease", "Count payments", "bool"]]],
    ["Failed tie-outs", "policy.validation_failure", [["materiality_pct", "Accept below (%)", "num"]]],
    ["Cash conversion", "quality.cash_conversion", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Profit backed by cash", "quality.profit_backed", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Accruals", "quality.accruals", [["pass", "Pass up to", "num"], ["flag", "Flag above", "num"]]],
    ["Receivable days", "quality.receivable_days", [["pass", "Pass if rise ≤ (days)", "num"], ["flag", "Flag if rise > (days)", "num"]]],
    ["Receivables vs sales", "quality.receivables_vs_sales", [["pass", "Pass up to (pp)", "num"], ["flag", "Flag above (pp)", "num"]]],
    ["Leverage", "quality.leverage", [["pass", "Pass up to (x)", "num"], ["flag", "Flag above (x)", "num"]]],
    ["Interest cover", "quality.interest_cover", [["pass", "Pass from (x)", "num"], ["flag", "Flag below (x)", "num"]]],
    ["Other income", "quality.other_income", [["pass", "Pass up to", "num"], ["flag", "Flag above", "num"]]],
    ["Tax rate", "quality.tax_rate", [["low", "Normal from", "num"], ["high", "Normal to", "num"], ["flag_low", "Flag below", "num"], ["flag_high", "Flag above", "num"]]],
    ["Margin trend", "quality.margin_trend", [["pass", "Pass if fall ≤ (pp)", "num"], ["flag", "Flag if fall > (pp)", "num"]]],
    ["Dividend payout", "quality.dividend_payout", [["flag", "Flag above", "num"]]],
  ];
  const getPath = (o, p) => p.split(".").reduce((a, k) => (a ? a[k] : undefined), o);

  function renderDecisions() {
    const items = state.result.items;
    const a = items.filter((i) => i.status === "Auto-approved").length, p = items.filter((i) => i.status === "Pending").length, m = items.filter((i) => i.manual).length;
    $("dhead").textContent = p ? `${p} call${p > 1 ? "s" : ""} need${p > 1 ? "" : "s"} you` : `${a} of ${items.length} calls made by rules`;
    $("dsum").textContent = `${p ? `${a} of ${items.length} made by rules, ${m} by you` : `${m || "None"} changed by you, none waiting`}. Open a line to see the reason, or change it.`;
    $("items").innerHTML = items.map((it, i) => {
      const k = it.manual ? ["man", "pen"] : it.status === "Pending" ? ["pend", "alert"] : ["auto", "check"];
      return `<details class="ro"${it.status === "Pending" ? " open" : ""}><summary>${ic(k[1], `i ic ${k[0]}`)}<span>${esc(it.item)}</span><strong>${esc(it.decision || "Needs you")}</strong>${PLUS}</summary>
        <div class="body"><p>${esc(it.detail)}</p><p>${esc(it.note)}</p>
        <div class="over"><select id="ov-${i}" aria-label="Your decision">${it.options.split(" / ").map((o) => `<option${o === it.decision ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>
        <button class="btn s" type="button" data-act="approve" data-i="${i}">Approve</button><button class="btn s" type="button" data-act="reject" data-i="${i}">Reject</button>${it.manual ? `<button class="btn link" type="button" data-act="undo" data-i="${i}">Back to the rule</button>` : ""}</div></div></details>`;
    }).join("") || '<p class="muted">Nothing to review.</p>';
    const R = state.rules;
    $("rulesNote").textContent = `Policy ${R.policy.version}, saved in this browser`;
    $("rules").innerHTML = RULE_FIELDS.map(([title, path, fields]) => {
      const obj = getPath(R, path);
      return `<div class="rbox"><h3 title="${esc(obj && obj.why ? obj.why : "")}">${esc(title)}</h3>${fields.map(([k, label, kind]) => {
        const id = `r-${path}-${k}`.replace(/\./g, "_"), v = obj[k];
        const ctl = kind === "bool" ? `<select id="${id}" data-p="${path}" data-k="${k}" data-t="bool"><option value="true"${v ? " selected" : ""}>Yes</option><option value="false"${!v ? " selected" : ""}>No</option></select>`
          : kind === "basis" ? `<select id="${id}" data-p="${path}" data-k="${k}" data-t="str">${["consolidated", "standalone"].map((b) => `<option${b === v ? " selected" : ""}>${b}</option>`).join("")}</select>`
            : `<input id="${id}" type="number" step="${kind === "int" ? 1 : "any"}" data-p="${path}" data-k="${k}" data-t="num" value="${esc(v)}">`;
        return `<div class="f"><label for="${id}">${esc(label)}</label>${ctl}</div>`;
      }).join("")}</div>`;
    }).join("");
    $("rulesJson").value = JSON.stringify(state.rules, null, 2);
  }
  function readRulesForm() {
    document.querySelectorAll("#rules [data-p]").forEach((el) => {
      const obj = getPath(state.rules, el.dataset.p), k = el.dataset.k;
      if (el.dataset.t === "bool") obj[k] = el.value === "true";
      else if (el.dataset.t === "str") obj[k] = el.value;
      else { const v = parseFloat(el.value); if (isFinite(v)) obj[k] = v; }
    });
  }
  function refreshDecisions(keepOpen) {
    const r = state.result, open = keepOpen ? $("rulesPanel").open : false;
    const res = ER.redecide(r, state.rules.policy, { quality: state.rules.quality });
    if (res.basis !== r.basis) state.basis = res.basis;
    state.result = res;
    ERX.setScale(res);
    const keepM = state.val ? clone({ market: state.val.market, peers: state.val.peers }) : null, keepS = state.valEdited && state.val ? clone(state.val.scen) : null;
    state.valBase = res.valuation ? clone(res.valuation) : null;
    state.val = res.valuation ? clone(res.valuation) : null;
    if (state.val && keepM) { Object.assign(state.val.market, keepM.market); state.val.peers = keepM.peers; }
    if (state.val && keepS) state.val.scen = keepS;
    if (state.val) ER.setSpreads(state.val);
    rendered.clear();
    renderView();
    if (open) $("rulesPanel").open = true;
  }

  // ---------------- download
  let dlPromise = null;
  const inClaude = () => !!(window.claude && typeof window.claude.use === "function");
  function downloadsNS() {
    if (!inClaude()) return Promise.resolve(null);
    if (!dlPromise) dlPromise = Promise.race([Promise.resolve(window.claude.use("downloads")).catch(() => null), new Promise((r) => setTimeout(() => r(null), 20000))]);
    return dlPromise;
  }
  const NO_DL = "Downloads aren't available in this view. Open the public site, or ask the owner for the files.";
  async function saveFile(name, data) {
    if (inClaude()) {
      const dl = await downloadsNS();
      if (!dl) return { ok: false, msg: NO_DL };
      try { await dl.save({ filename: name, data: new Blob([data]) }); return { ok: true }; }
      catch (e) {
        const code = e && e.code;
        const msg = { declined: "Download cancelled.", rate_limited: "Another download prompt is open; try again.", host_unavailable: "This app can't save files. Open the page in a browser.", too_large: "The file is too large here." }[code];
        return { ok: false, msg: msg || `Download not available here (${code || "error"}).` };
      }
    }
    const url = URL.createObjectURL(new Blob([data]));
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    return { ok: true };
  }
  const stem = () => state.company.replace(/[^A-Za-z0-9 ._-]/g, "").trim().replace(/\s+/g, "_") || "Company";
  async function build(kind) {
    const r = state.result, o = { company: state.company, files: state.files, valuation: state.val };
    if (kind === "xlsx") {
      await loadScript(LIBS.excel); await loadScript(LIBS.pptx);
      return [`${stem()}_research_workbook.xlsx`, await ERX.buildExcel(r, { ...o, ExcelJS: window.ExcelJS, JSZip: window.JSZip })];
    }
    if (kind === "pdf") {
      await loadScript(LIBS.jspdf); await loadScript(LIBS.autotable);
      if (!window.ERD_PDF_FONTS) await loadLocal("pdf-font.js").catch(() => null);
      return [`${stem()}_research_report.pdf`, ERX.buildPdf(r, { ...o, jsPDF: window.jspdf.jsPDF, fonts: window.ERD_PDF_FONTS })];
    }
    await loadScript(LIBS.pptx);
    return [`${stem()}_summary_deck.pptx`, await ERX.buildPptx(r, { ...o, PptxGenJS: window.PptxGenJS, JSZip: window.JSZip })];
  }
  /** Small pictures of the three files, drawn with this company's own figures. */
  function preview(kind) {
    const c = ctx(state.result.basis), rev = c.years.map((y) => gv(c, "revenue_from_operations", y)), eb = c.years.map((y) => gv(c, "d_ebitda", y)), top = Math.max(1, ...rev.filter(isNum));
    const res = state.val ? ER.runValuation(state.val) : null, has = res && isNum(res.weighted), name = state.company.length > 20 ? state.company.slice(0, 19).trim() + "…" : state.company;
    const T = (x, y, s, txt, o = "") => `<text x="${x}" y="${y}" font-size="${s}" ${o}>${esc(txt)}</text>`, serif = 'font-family="Source Serif 4,Georgia,serif" fill="#0f1f38"', ink = 'font-weight="600" fill="#0f1f38"', soft = 'fill="#566377"', end = 'text-anchor="end"';
    const bars = (x, y, w, h) => { const b = w / rev.length; return rev.map((v, i) => (isNum(v) ? `<rect x="${(x + i * b).toFixed(1)}" y="${(y - (Math.max(0, v) / top) * h).toFixed(1)}" width="${(b * 0.78).toFixed(1)}" height="${((Math.max(0, v) / top) * h).toFixed(1)}" fill="#9db6d3"/>` + (eb[i] > 0 ? `<rect x="${(x + i * b).toFixed(1)}" y="${(y - (eb[i] / top) * h).toFixed(1)}" width="${(b * 0.78).toFixed(1)}" height="${((eb[i] / top) * h).toFixed(1)}" fill="#2f5a8f"/>` : "") : "")).join(""); };
    if (kind === "xlsx") {
      const Y = c.years.slice(-3), L = [["Revenue", "revenue_from_operations"], ["EBITDA", "d_ebitda"], ["Net profit", "profit_after_tax"], ["Total assets", "total_assets"], ["Operating cash", "cash_from_operations"]];
      return `<rect width="320" height="200" rx="8" fill="#fff"/>${T(16, 28, 15, name, serif)}${Y.map((y, k) => T(196 + k * 54, 52, 10, y.replace("FY20", "FY"), `${end} ${soft}`)).join("")}${L.map(([l, k], n) => `<path d="M16 ${60 + n * 22}H304" stroke="#e6ebf4"/>${T(16, 75 + n * 22, 10.5, l, 'fill="#0f1f38"')}${Y.map((y, q) => T(196 + q * 54, 75 + n * 22, 10.5, crc(gv(c, k, y)), `${end} ${ink}`)).join("")}`).join("")}<rect x="16" y="174" width="58" height="26" fill="#0f1f38"/>${T(45, 191, 10, "Summary", 'text-anchor="middle" fill="#fff"')}${["Financials", "Ratios", "DCF", "Market"].map((s, n) => T(104 + n * 54, 191, 10, s, `text-anchor="middle" ${soft}`)).join("")}`;
    }
    if (kind === "pdf") return `<g transform="translate(166 18) rotate(4)"><rect width="126" height="190" fill="#fff" stroke="#d9dfe8"/>${T(12, 24, 11, "Statements", serif)}${[...Array(11)].map((_, n) => `<rect x="12" y="${38 + n * 13}" width="${[48, 40, 54, 44, 50, 36][n % 6]}" height="4" fill="#d9dfe8"/><rect x="78" y="${38 + n * 13}" width="14" height="4" fill="#c3cddb"/><rect x="98" y="${38 + n * 13}" width="16" height="4" fill="#c3cddb"/>`).join("")}</g><g transform="translate(24 10) rotate(-3)"><rect width="140" height="206" fill="#fff" stroke="#d9dfe8"/>${T(13, 27, 13, name, serif)}${T(13, 41, 8.5, `Equity research, ${c.y1}`, soft)}<rect x="13" y="52" width="114" height="36" fill="#2f5a8f"/>${T(21, 65, 8, "Weighted value a share", 'fill="#fff"')}${T(21, 82, 15, has ? `₹${cr(res.weighted)}` : "–", 'font-weight="600" fill="#fff"')}${bars(13, 154, 114, 50)}${[0, 1, 2].map((n) => `<rect x="13" y="${168 + n * 10}" width="${[112, 104, 74][n]}" height="4" fill="#d9dfe8"/>`).join("")}</g>`;
    return `<g transform="translate(92 0)"><rect width="220" height="124" rx="4" fill="#0b1d36"/>${T(18, 44, 18, name, 'font-family="Source Serif 4,Georgia,serif" fill="#fff"')}${T(18, 62, 10, `${c.y0} to ${c.y1}`, 'fill="#c8d5e6"')}</g><g transform="translate(8 66)"><rect width="246" height="139" rx="4" fill="#fff" stroke="#d9dfe8"/>${T(16, 27, 13, "Revenue, and the EBITDA in it", serif)}${bars(16, 122, 136, 74)}${[["Revenue", crc(rev[rev.length - 1])], ["EBITDA", crc(eb[eb.length - 1])], ["Value", has ? `₹${cr(res.weighted)}` : "–"]].map(([l, v], n) => T(172, 54 + n * 28, 8.5, l, soft) + T(172, 67 + n * 28, 12.5, v, ink)).join("")}</g>`;
  }
  function renderExport() {
    const r = state.result, c = ctx(r.basis), q = ERX.quality(r), pend = r.items.filter((i) => i.status === "Pending").length, res = state.val ? ER.runValuation(state.val) : null;
    $("gateText").textContent = "Three files, written from what is on these pages. They carry every figure and assumption you have changed.";
    $("gate").innerHTML = pend ? `<div class="warnbox">${ic("alert")}<span>${pend} decision${pend > 1 ? "s" : ""} still need${pend > 1 ? "" : "s"} you. The files will say so. <a href="#decisions">Open Decisions</a></span></div>` : "";
    const R = [["quality", "The accounts tie", `${q.passed} of ${q.checks}`, q.passed === q.checks], ["decisions", "Judgement calls made", `${r.items.length - pend} of ${r.items.length}`, !pend], ["market", "Share price", res && res.price ? `₹${cr(res.price)}${state.val.market.price_date ? `, ${state.val.market.price_date}` : ""}` : "Not set", !!(res && res.price)],
      ["quality", "Earnings quality", `${q.pass} pass, ${q.watch} to watch${q.flag ? `, ${q.flag} flagged` : ""}`, !q.flag], ["valuation", "Assumptions", state.valEdited ? "Changed by you" : "Starting values", true]];
    $("ready").innerHTML = R.map(([h, l, v, ok]) => `<li${ok ? "" : ' class="w"'}><a href="#${h}">${ic(ok ? "check" : "alert")}<span>${esc(l)}</span><b>${esc(v)}</b></a></li>`).join("");
    $("says").innerHTML = ERX.takeaways(r, c, state.val ? ERX.valuationPack(r, state.val) : null).slice(0, 5).map((x) => `<li>${esc(x)}</li>`).join("");
    $("xgrid").innerHTML = [["xlsx", "Excel model", "Six sheets with live formulas. Change an assumption and the value updates."],
      ["pdf", "PDF report", "Eight pages: summary, performance, quality, valuation and the statements."],
      ["pptx", "PowerPoint deck", "Fourteen slides. Every chart and table can be edited."]]
      .map(([k, n, d]) => `<div class="x"><div class="pvw"><svg class="pv" viewBox="0 0 320 200" aria-hidden="true">${preview(k)}</svg></div><h3>${esc(n)}</h3><p>${esc(d)}</p><button class="btn" type="button" data-x="${k}" aria-label="Download the ${esc(n)}">Download</button></div>`).join("");
    if (inClaude()) downloadsNS().then((dl) => { if (!dl) { $("xmsg").textContent = NO_DL; document.querySelectorAll("[data-x]").forEach((b) => (b.disabled = true)); } });
  }
  const FILE = { xlsx: "Excel model", pdf: "PDF report", pptx: "PowerPoint deck" };
  async function onExport(kind, btn) {
    const msg = $("xmsg");
    btn.disabled = true;
    const label = btn.innerHTML;
    btn.textContent = "Building…";
    try {
      let name, data;
      if (kind === "zip") {
        const parts = [];
        for (const k of ["xlsx", "pdf", "pptx"]) { msg.textContent = `Building the ${FILE[k]}…`; parts.push(await build(k)); }
        const z = new window.JSZip();
        for (const [n, d] of parts) z.file(n, d, { createFolders: false });
        data = await z.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
        name = `${stem()}_research_pack.zip`;
      } else { msg.textContent = `Building the ${FILE[kind]}…`; [name, data] = await build(kind); }
      const res = await saveFile(name, data);
      msg.textContent = res.ok ? `${name} is ready.` : res.msg;
    } catch (e) { msg.textContent = `Could not build the file: ${(e && e.message) || e}`; }
    finally { btn.disabled = false; btn.innerHTML = label; }
  }

  // ------------------------------------------------------------ source drawer
  let fromCell = null;
  async function openSource(metric, fy, from) {
    const r = state.result;
    const s = r.sources.find((x) => x.basis === state.basis && x.metric === metric && x.fy === fy);
    if (!s) return;
    const label = (Object.values(ERX.STATEMENT_ROWS).flat().find(([, k]) => k === metric) || [metric])[0];
    $("dwKicker").textContent = `${cap1(s.basis)} ${(STMT[s.stmt] || s.stmt).toLowerCase()}`;
    $("dwTitle").textContent = `${label.replace(" (₹, not scaled)", "")}, ${fy}`;
    const doc = state.docs.find((d) => d.idx === s.docIdx);
    const restated = r.findings.find((f) => f.rule === "restatement" && f.basis === s.basis && f.fy === fy && f.detail.metric === metric);
    const own = s.kind === "own report", num0 = (t) => Math.abs(parseFloat(t.replace(/[^\d.]/g, "")));
    let marked = false;
    const line = String(s.excerpt).split(/(\(?[−-]?\d[\d,]*(?:\.\d+)?\)?)/).map((t, i) => (i % 2 && !marked && Math.abs(num0(t) - Math.abs(s.value)) < 1e-9 ? ((marked = true), `<mark>${esc(t)}</mark>`) : esc(t))).join("");
    $("dwBody").innerHTML = `<p class="val">${esc(metric === "eps_basic_diluted" ? "₹" + s.v.toFixed(2) : metric === "shares_basic_nos" ? nIN0.format(s.v) + " shares" : "₹" + cr2(s.v) + " crore")}</p>
      <div class="strip"><i style="width:44%"></i><i style="width:68%"></i><p class="excerpt">${line}</p><i style="width:62%"></i><i style="width:36%"></i></div>
      <p>Page ${esc(nIN0.format(s.page))}, ${own ? `in the ${esc(fy)} report` : "in the next year’s report, as the comparative figure"}. Printed ${esc(metric === "eps_basic_diluted" ? "in ₹ a share" : metric === "shares_basic_nos" ? "as a number of shares" : s.unit === "unknown" ? "in the report’s own unit" : `in ₹ ${s.unit}`)}.</p>
      ${restated ? `<p class="note">${esc(restated.message)}</p>` : ""}
      <div id="dwPage">${doc ? '<p class="muted small">Drawing the page…</p>' : `<p class="muted small">${state.demo ? "This is the line as printed. Read your own PDF and the whole page is drawn here." : "This is the line as printed. To see the whole page, read the PDF again: the files themselves are never kept."}</p>`}</div>`;
    if (fromCell && fromCell.classList) fromCell.classList.remove("sel");
    fromCell = from || $("stTable").querySelector(`button.cell[data-m="${metric}"][data-y="${fy}"]`);
    if (fromCell) fromCell.classList.add("sel");
    $("drawer").hidden = false;
    $("dwClose").focus();
    if (doc && isNum(s.y)) drawPage(s, doc, state.zoom);
  }
  let drawSeq = 0;
  async function drawPage(s, doc, zoom) {
    const seq = ++drawSeq, host = $("dwPage");
    try {
      const page = await doc.pdf.getPage(s.page);
      if (seq !== drawSeq) return;
      host.innerHTML = `<div class="row" style="margin-bottom:8px;justify-content:space-between"><span class="muted small">${esc(s.doc)}, page ${esc(s.page)} of ${esc(doc.numPages)}</span>
        <div class="seg" role="group" aria-label="Zoom"><button type="button" data-z="1" aria-pressed="${zoom === 1}">Fit</button><button type="button" data-z="1.5" aria-pressed="${zoom === 1.5}">Zoom</button></div></div><div class="page"><div class="sheetpos"></div></div>`;
      host.querySelector(".seg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.zoom = +b.dataset.z; drawPage(s, doc, state.zoom); };
      const box = host.querySelector(".page"), pin = host.querySelector(".sheetpos");
      const w = (box.clientWidth || 500) * zoom, dpr = window.devicePixelRatio || 1;
      const vp1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(4, (w * dpr) / vp1.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      canvas.style.width = `${w}px`; pin.style.width = `${w}px`;
      pin.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
      if (seq !== drawSeq) return;
      const [ax, ay, bx, by] = vp.convertToViewportRectangle([s.x0 - 4, s.y - s.h * 0.4, s.x1 + 4, s.y + s.h * 1.1]);
      const k = w / vp.width, left = Math.min(ax, bx) * k, top = Math.min(ay, by) * k;
      const mk = document.createElement("div");
      mk.className = "mark";
      Object.assign(mk.style, { left: `${left}px`, top: `${top}px`, width: `${Math.abs(bx - ax) * k}px`, height: `${Math.abs(by - ay) * k}px` });
      pin.appendChild(mk);
      box.scrollTop = Math.max(0, top - box.clientHeight / 2);
      box.scrollLeft = Math.max(0, Math.max(ax, bx) * k - box.clientWidth + 24);
    } catch (e) { host.innerHTML = `<p class="muted small">The page could not be drawn (${esc((e && e.message) || e)}).</p>`; }
  }
  const closeDrawer = () => { $("drawer").hidden = true; if (fromCell) fromCell.classList.remove("sel"); if (fromCell && fromCell.isConnected) fromCell.focus({ preventScroll: true }); fromCell = null; };

  // ------------------------------------------------------------ events and boot
  function route() {
    const h = location.hash.slice(1);
    if (h === "sample" && state.screen === "landing") { loadSample(true); return; }
    if (!VIEW_IDS.includes(h)) return;
    state.view = h;
    if (state.screen === "app") renderView();
  }
  const toTop = () => { const y = $("desk").getBoundingClientRect().top + window.scrollY; if (window.scrollY > y) window.scrollTo({ top: y, behavior: "instant" }); };
  function bind() {
    const label = Object.fromEntries(VIEWS);
    $("tabs").innerHTML = GROUPS.map(([g, vs]) => `<h2>${g}</h2>${vs.map((v) => `<a href="#${v}" data-v="${v}"><span>${esc(label[v])}</span><small></small></a>`).join("")}`).join("");
    addEventListener("hashchange", () => { route(); if (state.screen === "app" && VIEW_IDS.includes(location.hash.slice(1))) toTop(); });
    $("pick").onclick = () => $("files").click();
    $("readBtn").onclick = () => { if (state.queue.length) runFiles(state.queue); };
    $("queue").onclick = (e) => { const b = e.target.closest("[data-qi]"); if (!b) return; state.queue.splice(+b.dataset.qi, 1); renderQueue(); $("pick").focus(); };
    $("files").onchange = (e) => { if (e.target.files.length) addFiles(e.target.files); e.target.value = ""; };
    $("drop").onsubmit = (e) => e.preventDefault();
    $("cancel").onclick = () => state.abort && state.abort.abort();
    const pickCo = (e) => { const o = e.target.closest("[data-open]"), x = e.target.closest("[data-rm]"); if (x) dropCompany(x.dataset.rm); else if (o) openCompany(o.dataset.open); };
    $("lib").onclick = pickCo;
    $("swList").onclick = pickCo;
    placeBasis();
    small.addEventListener("change", placeBasis);
    $("swBtn").onclick = () => switcher($("swPop").hidden);
    document.addEventListener("click", (e) => { if (!$("swPop").hidden && !e.target.closest(".sw") && e.target.isConnected) switcher(false); });
    $("newBtn").onclick = () => {
      switcher(false);
      try { sessionStorage.removeItem("erd.sample"); } catch (e) { /* storage unavailable */ }
      history.replaceState(null, "", location.pathname + location.search);
      setScreen("landing"); window.scrollTo(0, 0); $("pick").focus();
    };
    $("stSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.stSec = b.dataset.s; renderStatements(); $("stBox").scrollTop = 0; $("stSeg").querySelector("[aria-pressed=true]").focus(); };
    $("stMode").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.stMode = b.dataset.m; renderStatements(); };
    $("stFind").oninput = (e) => { state.stFind = e.target.value; renderStatements(); $("stBox").scrollTop = 0; };
    $("tie").onclick = (e) => { const b = e.target.closest(".tk"); if (b) showTie(b); };
    const dz = $("drop");
    addEventListener("dragover", (e) => { e.preventDefault(); if (state.screen === "landing") dz.classList.add("over"); });
    addEventListener("dragleave", (e) => { if (!e.relatedTarget) dz.classList.remove("over"); });
    addEventListener("drop", (e) => { e.preventDefault(); dz.classList.remove("over"); if (state.screen !== "busy" && e.dataTransfer && e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
    $("basisSeg").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; state.basis = b.dataset.b; rendered.clear(); renderView(); };
    $("coName").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } };
    $("coName").onblur = (e) => { const t = e.target.textContent.trim(); if (t) state.company = t.slice(0, 80); e.target.textContent = state.company; $("swName").textContent = state.company; if (t) keepCompany(); };
    $("stTable").onclick = (e) => { const b = e.target.closest("button.cell"); if (b) openSource(b.dataset.m, b.dataset.y); };
    $("dwClose").onclick = closeDrawer;
    addEventListener("keydown", (e) => { if (e.key !== "Escape") return; if (!$("swPop").hidden) { switcher(false); $("swBtn").focus(); } else if (!$("drawer").hidden) closeDrawer(); });
    const pickScen = (e) => { const b = e.target.closest("[data-s]"); if (!b || !state.val) return; state.scen = b.dataset.s; renderValDyn(); };
    $("valHero").onclick = pickScen;
    $("valAssume").oninput = (e) => {
      const el = e.target, k = el.dataset.sk, p = el.dataset.sp;
      if (!k || !p || !state.val) return;
      const v = parseFloat(el.value);
      if (!isFinite(v)) return;
      state.val.scen[k][p] = p === "s2c" ? v : v / 100;
      if (p === "ronicSpread") state.val.scen[k].spreadSet = true; // a typed figure stays; the default follows the discount rate
      else if (p === "waccShift" && !state.val.scen[k].spreadSet) {
        ER.setSpreads(state.val);
        $("valAssume").querySelector(`[data-sk="${k}"][data-sp=ronicSpread]`).value = +(state.val.scen[k].ronicSpread * 100).toFixed(2);
      }
      state.valEdited = true;
      state.kept[state.id] = clone(state.val.scen);
      rendered.delete("overview"); rendered.delete("export");
      renderValDyn();
    };
    $("valReset").onclick = () => { if (!state.valBase) return; state.val.scen = clone(state.valBase.scen); ER.setSpreads(state.val); state.valEdited = false; delete state.kept[state.id]; rendered.delete("overview"); rendered.delete("export"); rerender("valuation"); toast("Back to the starting assumptions"); };
    $("v-market").oninput = (e) => {
      const el = e.target, s = state.val;
      if (!s) return;
      const num = () => { const v = parseFloat(el.value); return isFinite(v) && v > 0 ? v : null; };
      if (el.id === "mkPrice") {
        s.market.price = num();
        if (s.market.price && !isNum(ER.dateOf(s.market.price_date))) { const n = new Date(); s.market.price_date = ER.dayText(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); $("mkDate").value = isoDay(s.market.price_date); } // a price typed now is today's, unless you say otherwise
      }
      else if (el.id === "mkLow") s.market.low52 = num();
      else if (el.id === "mkHigh") s.market.high52 = num();
      else if (el.id === "mkDate") { const d = ER.dateOf(el.value); s.market.price_date = isNum(d) ? ER.dayText(d) : ""; }
      else if (el.dataset.mk) { const v = parseFloat(el.value); if (!isFinite(v)) return; s.market[el.dataset.mk] = el.dataset.pct === "true" ? v / 100 : v; }
      else if (el.dataset.pk) { const i = +el.dataset.pi, x = s.peers[i]; if (!x) return; if (el.dataset.pk === "name") x.name = el.value.slice(0, 40); else { const v = parseFloat(el.value); x[el.dataset.pk] = isFinite(v) && v > 0 ? v : null; } }
      else return;
      marketChanged();
    };
    $("mkEntity").onchange = (e) => { if (!state.val) return; state.val.market.entity = e.target.value; marketChanged(); };
    $("v-market").addEventListener("change", (e) => {
      if (!state.val || !["mkLow", "mkHigh"].includes(e.target.id)) return;
      const m = state.val.market;
      if (isNum(m.low52) && isNum(m.high52) && m.low52 > m.high52) {
        [m.low52, m.high52] = [m.high52, m.low52];
        $("mkLow").value = m.low52; $("mkHigh").value = m.high52;
        toast("Swapped: the 52-week low is the smaller number");
        marketChanged();
      }
    });
    $("v-market").onclick = (e) => {
      const rm = e.target.closest("[data-prm]");
      if (rm && state.val) { state.val.peers.splice(+rm.dataset.prm, 1); ensurePeers(); renderPeers(); marketChanged(); return; }
      if (e.target.closest("#peerAdd") && state.val) { if (state.val.peers.length < 12) state.val.peers.push({ name: "", pe: null, ev_ebitda: null }); renderPeers(); const ins = $("mkPeers").querySelectorAll("input[data-pk=name]"); if (ins.length) ins[ins.length - 1].focus(); return; }
      if (e.target.closest("#mkReset") && state.val) { for (const k of MKEYS) state.val.market[k] = ER.RULES.MARKET[k].value; marketChanged(); rerender("market"); }
    };
    $("items").onclick = (e) => {
      const b = e.target.closest("button[data-act]");
      if (!b) return;
      const i = +b.dataset.i, it = state.result.items[i];
      if (b.dataset.act === "undo") it.manual = false;
      else { it.manual = true; it.status = b.dataset.act === "approve" ? "Approved" : "Rejected"; it.decision = $(`ov-${i}`).value; it.note = "Decided by you."; }
      refreshDecisions(false);
    };
    $("rulesApply").onclick = () => {
      readRulesForm(); saveRules(); refreshDecisions(true);
      const r = state.result;
      toast(`${r.items.filter((i) => i.status === "Auto-approved").length} of ${r.items.length} decided by the rules`);
    };
    $("rulesReset").onclick = () => { state.rules = defaultRules(); saveRules(); for (const it of state.result.items) it.manual = false; refreshDecisions(true); toast("Rules reset"); };
    $("rulesCopy").onclick = async () => { try { await navigator.clipboard.writeText($("rulesJson").value); $("rulesMsg").textContent = "Copied"; } catch (e) { $("rulesJson").select(); $("rulesMsg").textContent = "Select and copy the text"; } };
    $("rulesLoad").onclick = () => {
      try { const d = defaultRules(); mergeKnown(d, JSON.parse($("rulesJson").value)); state.rules = d; saveRules(); refreshDecisions(true); toast("Rules loaded"); }
      catch (e) { $("rulesMsg").textContent = "That isn't valid JSON"; }
    };
    document.addEventListener("click", (e) => { const b = e.target.closest("[data-x]"); if (b && !b.disabled) onExport(b.dataset.x, b); });
  }

  function start(saved) {
    bind();
    if (saved && saved.rules) state.rules = mergeKnown(defaultRules(), saved.rules);
    setScreen("landing");
    const h = location.hash.slice(1);
    let again = false;
    try { again = sessionStorage.getItem("erd.sample") === "1"; } catch (e) { /* storage unavailable */ }
    if (h === "sample" || (again && VIEW_IDS.includes(h))) loadSample(true);
    setTimeout(() => { if (inClaude()) downloadsNS(); }, 0);
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ rules: state.rules }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
