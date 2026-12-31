"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const ER = require("../engine.js");

const F = Object.freeze({
  year: "FY2026", rev: 1000, m0: 0.16, dep: 0.04, shares: 100,
  netCash: 50, nci: 10, eps: 12, cash: 100, borrowings: 50,
});
const S = Object.freeze({
  g1: 0.08, gT: 0.04, mT: 0.18, dep: 0.04,
  s2c: 3, nwc: 0.10, ronic: 0.12, wacc: 0.10,
});
const TAX = 0.25;
const run = (s = S, f = F, tax = TAX, mid = false) => ER.dcfRun({ ...s }, { ...f }, tax, mid);
const finite = (x) => assert.ok(Number.isFinite(x), `Expected finite number, received ${x}`);

test("01 baseline produces a valid ten-year forecast", () => {
  const r = run(); assert.equal(r.ok, true); assert.equal(r.rows.length, 10);
  assert.equal(r.rows[0].year, "FY2027"); assert.equal(r.rows[9].year, "FY2036");
});
test("02 all baseline forecast outputs are finite", () => {
  const r = run(); for (const row of r.rows) for (const k of ["rev","ebitda","dep","ebit","tax","nopat","capex","dnwc","fcff","df","pv"]) finite(row[k]);
});
test("03 revenue grows at the near-term rate in year one", () => {
  assert.ok(Math.abs(run().rows[0].rev - F.rev * (1 + S.g1)) < 1e-9);
});
test("04 revenue growth fades to terminal growth by year ten", () => {
  assert.ok(Math.abs(run().rows[9].g - S.gT) < 1e-12);
});
test("05 forecast EBITDA margin reaches the target by year five", () => {
  assert.ok(Math.abs(run().rows[4].m - S.mT) < 1e-12);
});
test("06 EBITDA equals revenue multiplied by EBITDA margin", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.ebitda-x.rev*x.m)<1e-8);
});
test("07 depreciation equals revenue multiplied by depreciation rate", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.dep-x.rev*S.dep)<1e-8);
});
test("08 EBIT reconciles to EBITDA less depreciation", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.ebit-(x.ebitda-x.dep))<1e-8);
});
test("09 tax is zero when EBIT is negative", () => {
  const r=run({ ...S, mT: -0.10 }); assert.equal(r.rows[9].tax, 0);
});
test("10 NOPAT reconciles to EBIT less forecast tax", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.nopat-x.ebit+x.tax)<1e-8);
});
test("11 change in NWC is based on incremental revenue", () => {
  const r=run(); assert.ok(Math.abs(r.rows[0].dnwc-(r.rows[0].rev-F.rev)*S.nwc)<1e-8);
});
test("12 FCFF reconciles to NOPAT plus D&A less capex and change in NWC", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.fcff-(x.nopat+x.dep-x.capex-x.dnwc))<1e-8);
});
test("13 discount factor equals annual WACC discounting", () => {
  const r=run(); for (const x of r.rows) assert.ok(Math.abs(x.df-1/(1+S.wacc)**x.t)<1e-12);
});
test("14 present value of forecast FCFF sums correctly", () => {
  const r=run(); const expected=r.rows.reduce((a,x)=>a+x.pv,0); assert.ok(Math.abs(r.sumPV-expected)<1e-8);
});
test("15 terminal value uses the value-driver formula", () => {
  const r=run(); const n=r.rows[9].nopat*(1+S.gT)*(1-S.gT/S.ronic)/(S.wacc-S.gT); assert.ok(Math.abs(r.tv-n)<1e-8);
});
test("16 present value of terminal value uses year-ten discount factor", () => {
  const r=run(); assert.ok(Math.abs(r.pvTV-r.tv*r.rows[9].df)<1e-8);
});
test("17 enterprise value equals PV of forecast plus PV of terminal value", () => {
  const r=run(); assert.ok(Math.abs(r.ev-r.sumPV-r.pvTV)<1e-8);
});
test("18 equity value bridge adds net cash and deducts NCI", () => {
  const r=run(); assert.ok(Math.abs(r.equityRaw-(r.ev+F.netCash-F.nci))<1e-8);
});
test("19 per-share value divides equity by diluted shares", () => {
  const r=run(); assert.ok(Math.abs(r.perShare-r.equity/F.shares)<1e-10);
});
test("20 mid-year convention increases PV versus year-end convention", () => {
  const end=run(S,F,TAX,false), mid=run(S,F,TAX,true); assert.ok(mid.ev>end.ev);
});
test("21 higher WACC reduces enterprise value", () => {
  assert.ok(run({ ...S, wacc: 0.12 }).ev < run().ev);
});
test("22 higher terminal growth increases terminal value when other inputs are fixed", () => {
  assert.ok(run({ ...S, gT: 0.045, ronic: 0.13 }).tv > run().tv);
});
test("23 higher target margin increases enterprise value", () => {
  assert.ok(run({ ...S, mT: 0.20 }).ev > run().ev);
});
test("24 higher sales-to-capital reduces required growth capex and increases value", () => {
  assert.ok(run({ ...S, s2c: 4 }).ev > run().ev);
});
test("25 working-capital investment is included in sales-to-capital reinvestment", () => {
  const base=run(), higher=run({ ...S, nwc: 0.15 });
  assert.ok(higher.rows[0].dnwc > base.rows[0].dnwc);
  assert.ok(higher.rows[0].capex < base.rows[0].capex);
  assert.ok(Math.abs((higher.rows[0].capex+higher.rows[0].dnwc)-(base.rows[0].capex+base.rows[0].dnwc))<1e-8);
});
test("26 WACC equal to terminal growth is rejected", () => {
  const r=run({ ...S, wacc: S.gT }); assert.equal(r.ok,false); assert.ok(r.errors.length);
});
test("27 WACC below terminal growth is rejected", () => {
  const r=run({ ...S, wacc: 0.03 }); assert.equal(r.ok,false);
});
test("28 RONIC equal to terminal growth is rejected", () => {
  const r=run({ ...S, ronic: S.gT }); assert.equal(r.ok,false);
});
test("29 zero sales-to-capital is rejected", () => {
  const r=run({ ...S, s2c: 0 }); assert.equal(r.ok,false);
});
test("30 missing share count is rejected", () => {
  const f={ ...F, shares: null }; const r=run(S,f); assert.equal(r.ok,false);
});
test("31 negative share count is rejected", () => {
  const r=run(S,{ ...F, shares: -1 }); assert.equal(r.ok,false);
});
test("32 missing revenue is rejected rather than returning NaN valuation", () => {
  const r=run(S,{ ...F, rev: null }); assert.equal(r.ok,false);
});
test("33 non-finite revenue is rejected", () => {
  const r=run(S,{ ...F, rev: NaN }); assert.equal(r.ok,false);
});
test("34 negative WACC is rejected", () => {
  const r=run({ ...S, wacc: -0.01 }); assert.equal(r.ok,false);
});
test("35 tax outside the 0–100% range is rejected", () => {
  const r=run(S,F,1.2); assert.equal(r.ok,false);
});
test("36 negative depreciation rate is rejected", () => {
  const r=run({ ...S, dep: -0.02 }); assert.equal(r.ok,false);
});
test("37 missing scenario inputs are rejected", () => {
  const s={ ...S }; delete s.mT; const r=run(s); assert.equal(r.ok,false);
});
test("38 zero revenue produces a controlled validation error", () => {
  const r=run(S,{ ...F, rev: 0 }); assert.equal(r.ok,false);
});
test("39 equity is floored at zero when debt exceeds business value", () => {
  const r=run(S,{ ...F, netCash: -1e9 }); assert.equal(r.ok,true); assert.equal(r.equity,0); assert.ok(r.warnings.length);
});
test("40 terminal value share is reported within a sensible range for positive value", () => {
  const r=run(); assert.ok(r.tvShare>0 && r.tvShare<1);
});

test("41 missing net cash adjustment is rejected", () => {
  const f={ ...F }; delete f.netCash; assert.equal(run(S,f).ok,false);
});
test("42 missing non-controlling interest adjustment is rejected", () => {
  const f={ ...F }; delete f.nci; assert.equal(run(S,f).ok,false);
});
test("43 malformed fiscal year is rejected", () => {
  assert.equal(run(S,{ ...F, year:"FY26" }).ok,false);
});
test("44 discount rate at or below -100% is rejected", () => {
  assert.equal(run({ ...S, wacc:-1 }).ok,false);
});
test("45 forecast growth at or below -100% is rejected", () => {
  assert.equal(run({ ...S, g1:-1 }).ok,false);
});
test("46 terminal growth at or below -100% is rejected", () => {
  assert.equal(run({ ...S, gT:-1 }).ok,false);
});
test("47 non-positive RONIC is rejected", () => {
  assert.equal(run({ ...S, ronic:0 }).ok,false);
});
test("48 zero and negative margins remain valid operating scenarios", () => {
  assert.equal(run({ ...S, mT:0 }).ok,true);
  assert.equal(run({ ...S, mT:-0.10 }).ok,true);
});

test("49 overflow in forecast arithmetic returns a controlled error", () => {
  const r=run(S,{ ...F, rev:1e308 });
  assert.equal(r.ok,false); assert.ok(r.errors.some(x=>/non-finite/i.test(x)));
  assert.equal(r.rows.length,0);
});

test("50 missing scenario object returns a controlled error", () => {
  const r=ER.dcfRun(null,{ ...F },TAX); assert.equal(r.ok,false); assert.equal(r.rows.length,0);
});
test("51 missing company facts object returns a controlled error", () => {
  const r=ER.dcfRun({ ...S },null,TAX); assert.equal(r.ok,false); assert.equal(r.rows.length,0);
});

// ---------------------------------------------------------------- 52 onwards: the layer around dcfRun
// Cost of capital, scenarios, sensitivities, the reverse DCF, the homepage copy and the Blue Dart sample.
const fs = require("node:fs"), path = require("node:path");
globalThis.window = globalThis.window || globalThis;
require("../demo-bluedart.js");
const SAMPLE = globalThis.ERD_SAMPLE;
const obs = () => SAMPLE.rows.map((r) => Object.fromEntries(SAMPLE.cols.map((c, i) => [c, r[i]])));
const setup = (price = 4488, rows = obs()) => { const v = ER.analyse(rows, []).valuation; v.market.price = price; return v; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || "values differ"}: ${a} vs ${b}`);
const homepage = () => {
  const src = fs.readFileSync(path.join(__dirname, "../../site.js"), "utf8"), i = src.indexOf("E = (() => {"), j = src.indexOf("})();", i);
  return (0, eval)("(" + src.slice(i + 4, j + 2) + ")()");
};

test("52 flat company equals profit divided by the discount rate", () => {
  const r = run({ ...S, g1: 0, gT: 0, mT: 0.2, dep: 0.05, nwc: 0, ronic: 0.1 }, { ...F, m0: 0.2 });
  near(r.ev, 1000 * (0.2 - 0.05) * 0.75 / 0.1, 1e-6); // 1,125
});
test("53 steady growth equals the closed-form growing perpetuity", () => {
  const g = 0.05, R = 0.15, w = 0.11, nm = (0.2 - 0.05) * 0.75;
  const r = run({ g1: g, gT: g, mT: 0.2, dep: 0.05, nwc: 0, ronic: R, wacc: w, s2c: R / ((1 + g) * nm) }, { ...F, m0: 0.2 });
  near(r.ev, (1000 * (1 + g) * nm * (1 - g / R)) / (w - g), 1e-6);
});
test("54 growth adds no terminal value when new capital earns only its cost", () => {
  for (const gT of [0.02, 0.04, 0.06]) { const r = run({ ...S, gT, ronic: S.wacc }); near(r.tv / (r.rows[9].nopat * (1 + gT)), 1 / S.wacc, 1e-9); }
});
test("55 value depends on currency units only through scale", () => {
  const k = 100, a = run(), b = run(S, { ...F, rev: F.rev * k, netCash: F.netCash * k, nci: F.nci * k });
  near(b.perShare / a.perShare, k, 1e-8);
});
test("56 WACC reproduces a published example (Damodaran, Titan Cement, 9.33%)", () => {
  const c = ER.costOfCapital({ rf: 0.0605, beta: 0.96, erp: 0.0559 - 0.0095 / 0.96, credit_spread: 0.0075, tax: 0.2449, price: 1 }, { shares: 739217, borrowings: 199766 });
  near(c.wacc, 0.0933, 1e-4);
});
test("57 Blue Dart gives the audited values at the old 6.5% bond yield, and the new ones at 7.30%", () => {
  const old = setup(); old.market.rf = 0.065; const o = ER.runValuation(old);
  near(o.scen.worst.perShare, 1065.6, 0.1); near(o.scen.base.perShare, 1948.4, 0.1); near(o.scen.best.perShare, 3615.2, 0.1); near(o.weighted, 2144.4, 0.1);
  const r = ER.runValuation(setup());
  near(r.scen.worst.perShare, 1008.8, 0.1); near(r.scen.base.perShare, 1762.7, 0.1); near(r.scen.best.perShare, 3145.4, 0.1); near(r.weighted, 1919.9, 0.1);
});
test("58 every WACC sensitivity cell equals typing that WACC change into the model", () => {
  const r = ER.runValuation(setup());
  [-0.02, -0.01, 0, 0.01, 0.02].forEach((dw, i) => [-0.01, -0.005, 0, 0.005, 0.01].forEach((dg, j) => {
    const v = setup(); v.scen.base.waccShift += dw; v.scen.base.gT += dg;
    near(r.sensWG.grid[i][j], ER.runValuation(v).scen.base.perShare, 1e-6, `WACC ${dw}, growth ${dg}`);
  }));
});
test("59 a typed return on new capital is kept in the sensitivity table", () => {
  const v = setup(); v.scen.base.ronicSpread = 0.02; v.scen.base.spreadSet = true;
  const r = ER.runValuation(v), w = setup(); w.scen.base.ronicSpread = 0.02; w.scen.base.spreadSet = true; w.scen.base.waccShift = 0.01;
  near(r.sensWG.grid[3][2], ER.runValuation(w).scen.base.perShare, 1e-6);
});
test("60 every growth and margin cell equals a full run", () => {
  const r = ER.runValuation(setup());
  r.sensGM.rows.forEach((g1, i) => r.sensGM.cols.forEach((mT, j) => {
    const v = setup(); v.scen.base.g1 = g1; v.scen.base.mT = mT; near(r.sensGM.grid[i][j], ER.runValuation(v).scen.base.perShare, 1e-6);
  }));
});
test("61 the growth and the margin the price implies each return that price", () => {
  for (const [k, key] of [["impliedGrowth", "g1"], ["impliedMargin", "mT"]]) {
    const r = ER.runValuation(setup()), v = setup(); v.scen.base[key] = r[k]; near(ER.runValuation(v).scen.base.perShare, 4488, 0.01, k);
  }
});
test("62 a price outside the range says which side it is on", () => {
  assert.equal(ER.runValuation(setup(100)).impliedGrowthStatus, "below"); assert.equal(ER.runValuation(setup(500000)).impliedGrowthStatus, "above");
});
test("63 growth has to be paid for: faster growth takes more capital", () => {
  const need = (g1) => { const x = run({ ...S, g1 }).rows[4]; return x.capex - x.dep + x.dnwc; };
  assert.ok(need(0.05) < need(0.1) && need(0.1) < need(0.2));
});
test("64 weights that add to zero give no weighted value, not a value of zero", () => {
  const v = setup(); for (const s of Object.values(v.scen)) s.prob = 0;
  const r = ER.runValuation(v); assert.equal(r.weighted, undefined); assert.equal(r.weightedUpside, undefined); assert.ok(r.warnings.length);
  assert.ok(r.football.every((x) => x.marks.every((m) => Number.isFinite(m[1]))));
});
test("65 negative or missing weights give no weighted value", () => {
  for (const p of [-0.25, NaN, null, undefined]) { const v = setup(); v.scen.worst.prob = p; const r = ER.runValuation(v); assert.equal(r.weighted, undefined); assert.ok(r.warnings.length); }
});
test("66 impossible market inputs are refused with a clear message", () => {
  for (const [k, x] of [["rf", NaN], ["rf", -0.01], ["erp", null], ["beta", NaN], ["beta", -1], ["credit_spread", -0.2], ["tax", 1], ["tax", 1.5], ["debt_weight", 1]]) {
    const v = setup(); v.market[k] = x; const r = ER.runValuation(v);
    assert.equal(r.scen.base.ok, false, `${k}=${x}`); assert.equal(r.weighted, undefined); assert.equal(r.scen.base.errors.length, 1);
  }
});
test("67 a margin of 100% or more is refused", () => { assert.equal(run({ ...S, mT: 1 }).ok, false); assert.equal(run({ ...S, mT: 1.5 }).ok, false); });
test("68 a permanent loss is flagged, and growth never makes it cheaper to carry", () => {
  const a = run({ ...S, mT: -0.1, gT: 0.04 }); assert.ok(a.warnings.some((x) => /never earns/.test(x)));
  near(a.tv, (a.rows[9].nopat * 1.04) / (S.wacc - 0.04), 1e-6); assert.ok(a.capT >= S.dep - (S.nwc * 0.04) / 1.04 - 1e-12);
});
test("69 a margin above the company's record and very fast growth are flagged", () => {
  const v = setup(); v.scen.base.mT = 0.3; v.scen.base.g1 = 0.6; const w = ER.runValuation(v).scen.base.warnings;
  assert.ok(w.some((x) => /recent record/.test(x))); assert.ok(w.some((x) => /50% a year/.test(x)));
  assert.deepEqual(Object.values(ER.runValuation(setup()).scen).flatMap((x) => x.warnings), []);
});
test("70 banks, insurers and holding companies get no DCF value", () => {
  for (const e of ["bank", "insurer", "holding"]) { const v = setup(); v.market.entity = e; const r = ER.runValuation(v); assert.equal(r.weighted, undefined); assert.ok(r.unsuitable); }
});
test("71 failed accounts are named beside the value", () => {
  const rows = obs(); for (const o of rows) if (o.metric === "total_assets" && o.fy === "FY2026") o.value *= 1.5;
  assert.ok(ER.runValuation(setup(4488, rows)).warnings.some((x) => /accounting check/.test(x)));
});
test("72 a missing year does not distort growth", () => {
  near(setup(4488, obs().filter((o) => o.fy !== "FY2024")).facts.cagrAll, setup().facts.cagrAll, 1e-9);
});
test("73 a loss-making peer does not change the peer median", () => {
  const v = setup(); v.peers = [{ pe: -8 }, { pe: 20 }, { pe: 30 }]; assert.equal(ER.runValuation(v).peers.pe.med, 25);
});
test("74 return on new capital follows the cost of capital when beta changes", () => {
  const v = setup(); v.market.beta = 1.3; const r = ER.runValuation(v), b = r.scen.base.inputs;
  near((b.ronic - b.wacc) / (v.facts.roic - b.wacc), 0.5, 0.005);
});
test("75 the homepage copy of the engine gives the same values", () => {
  const H = homepage(), cases = [S, { ...S, g1: 0.2, s2c: 1 }, { ...S, g1: -0.05 }, { ...S, mT: -0.1 }, { ...S, mT: 0.02 }, { ...S, nwc: -0.2 }, { ...S, gT: 0 }];
  for (const s of cases) for (const mid of [true, false]) { const a = run(s, F, TAX, mid), b = H.dcfRun({ ...s }, { ...F }, TAX, mid); near(a.equityRaw, b.equityRaw, 1e-8); near(a.tv, b.tv, 1e-8); }
});
test("76 two thousand random companies: value reconciles, falls with WACC and rises with margin", () => {
  let x = 20261231; const R = (lo, hi) => { x = (x * 1103515245 + 12345) % 2147483648; return lo + ((hi - lo) * x) / 2147483648; };
  for (let i = 0; i < 2000; i++) {
    const gT = R(0, 0.05), wacc = gT + R(0.03, 0.1), dep = R(0.01, 0.06), mT = dep + R(0.03, 0.25);
    const s = { g1: R(-0.05, 0.2), gT, wacc, ronic: Math.max(wacc + R(0, 0.1), gT + 0.01), mT, dep, s2c: R(0.8, 8), nwc: R(-0.1, 0.25) };
    const f = { ...F, rev: R(10, 50000), m0: dep + R(0, 0.25), netCash: R(-500, 500), nci: R(0, 50) }, a = run(s, f);
    assert.equal(a.ok, true);
    const pv = a.rows.reduce((t, q) => t + q.fcff / (1 + wacc) ** q.t, 0) + a.tv / (1 + wacc) ** 10; near(a.ev / pv, 1, 1e-9);
    near(a.equityRaw, a.ev + f.netCash - f.nci, 1e-6);
    assert.ok(run({ ...s, mT: mT + 0.01 }, f).ev > a.ev, `margin, case ${i}`);
    assert.ok(run({ ...s, wacc: wacc + 0.01, ronic: s.ronic }, f).tv < a.tv, `WACC, case ${i}`);
  }
});

// ---------------------------------------------------------------- 77 onwards: carrying the value to the date of the share price
const dated = (d = "28 Dec 2026", price = 4488) => { const v = setup(price); v.market.price_date = d; return v; };
test("77 the value is carried from the year end to the price date at the cost of equity", () => {
  const a = ER.runValuation(setup()), b = ER.runValuation(dated()), k = (1 + a.cc.ke) ** (272 / 365);
  assert.equal(b.carry.days, 272); near(b.carry.factor, k, 1e-12); near(b.weighted, a.weighted * k, 1e-9); near(b.weighted, 2095.6, 0.1);
  for (const c of ["worst", "base", "best"]) { near(b.scen[c].perShare, a.scen[c].perShare * k, 1e-9); near(b.scen[c].perShareYearEnd, a.scen[c].perShare, 1e-9); }
});
test("78 without a price or a readable date the value stays at the year end", () => {
  for (const v of [dated(""), dated("soon"), dated("31 Feb 2026"), dated("28 Dec 2026", null), dated("31 Mar 2026"), dated("1 Jan 2026")]) assert.equal(ER.runValuation(v).carry.factor, 1);
  assert.equal(ER.runValuation(dated("")).carry.state, "nodate"); assert.ok(ER.runValuation(dated("1 Jan 2026")).warnings.some((x) => /before the year end/.test(x)));
});
test("79 the same day written three ways gives the same value, and old accounts are flagged", () => {
  const w = ["28 Dec 2026", "28/12/2026", "2026-12-28"].map((d) => ER.runValuation(dated(d)).weighted); assert.equal(w[0], w[1]); assert.equal(w[0], w[2]);
  assert.ok(ER.runValuation(dated("28 Dec 2027")).warnings.some((x) => /newer annual report/.test(x)));
});
test("80 the tables, the implied growth and the implied margin use the carried value too", () => {
  const r = ER.runValuation(dated()); near(r.sensWG.grid[2][2], r.scen.base.perShare, 1e-9); near(r.sensGM.grid[2][2], r.scen.base.perShare, 1e-9);
  for (const [k, key] of [["impliedGrowth", "g1"], ["impliedMargin", "mT"]]) { const v = dated(); v.scen.base[key] = r[k]; near(ER.runValuation(v).scen.base.perShare, 4488, 0.01); }
});
