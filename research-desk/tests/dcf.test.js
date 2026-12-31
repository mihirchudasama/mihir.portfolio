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
