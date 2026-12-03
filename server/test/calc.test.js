// Regression tests: every row of the supplied SMT TRIP 26-27 workbook.
// Expected values were produced by recalculating the original workbook's own
// formulas in a spreadsheet engine (see test/fixtures/README.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeTrip, summarizeTrips, n } from '../src/utils/calc.js';

const rows = JSON.parse(readFileSync(new URL('./fixtures/smt-trip-26-27.json', import.meta.url)));
const clientCalc = await import('../../client/src/lib/calc.ts').catch(() => null);

const close = (a, b) => Math.abs(n(a) - n(b)) < 0.005;

test('fixture covers all monthly sheets of the supplied workbook', () => {
  const sheets = new Set(rows.map((r) => r.sheet));
  assert.deepEqual([...sheets], ['APR-26', 'MAY-26', 'JUN-26', 'JUL-26', 'AUG-26', 'SEP-26', 'OCT-26', 'NOV-26']);
  assert.ok(rows.length > 200);
});

// Two cells in the supplied workbook reference the PREVIOUS row's D.HALTING
// (MAY-26!AA8 = R7+V8+W8 and MAY-26!AA9 = R8+V9+W9). The CRM uses the intended
// formula (same-row R+V+W); these rows are checked separately below.
const KNOWN_WORKBOOK_ERRORS = { 'MAY-26!8': ['driverExp', 'driverBalance'], 'MAY-26!9': ['driverExp', 'driverBalance'] };

test('server calc reproduces every workbook formula result', () => {
  const failures = [];
  let checked = 0;
  for (const r of rows) {
    const got = computeTrip(r.input);
    const skip = KNOWN_WORKBOOK_ERRORS[`${r.sheet}!${r.row}`] || [];
    for (const [k, exp] of Object.entries(r.expected)) {
      if (skip.includes(k)) continue;
      checked++;
      if (!close(got[k], exp)) failures.push(`${r.sheet}!row${r.row} ${k}: expected ${exp}, got ${got[k]}`);
    }
  }
  assert.deepEqual(failures, []);
  assert.ok(checked > 1400, `only ${checked} values checked`);
});

test('MAY-26 rows 8-9: workbook driver-exp formula points at the wrong row; CRM uses the same-row formula', () => {
  const r8 = rows.find((r) => r.sheet === 'MAY-26' && r.row === 8);
  const r9 = rows.find((r) => r.sheet === 'MAY-26' && r.row === 9);
  assert.equal(r8.formulas.AB, '=R7+V8+W8');
  assert.equal(r9.formulas.AB, '=R8+V9+W9');
  assert.equal(computeTrip(r8.input).driverExp, 800 + 5640 + 4900); // 11340 (workbook shows 10540)
  assert.equal(computeTrip(r9.input).driverExp, 0 + 4800 + 1000);   // 5800 (workbook shows 6600)
});

test('client calc.ts is identical to server calc.js on every workbook row', { skip: !clientCalc && 'client calc.ts not importable on this Node version' }, () => {
  for (const r of rows) assert.deepEqual(clientCalc.computeTrip(r.input), computeTrip(r.input), `${r.sheet}!row${r.row}`);
  for (const r of rows) assert.deepEqual(clientCalc.computeTrip({ ...r.input, kmAfter: 1200, kmBefore: 400, repairCost: 500, remainingReceived: 10 }),
    computeTrip({ ...r.input, kmAfter: 1200, kmBefore: 400, repairCost: 500, remainingReceived: 10 }));
});

test('APR-26 row 2 — worked example', () => {
  const c = computeTrip(rows.find((r) => r.sheet === 'APR-26' && r.row === 2).input);
  assert.equal(c.partyBalance, 0);        // 20000+0-15000-0-5000
  assert.equal(c.driverBata, 2400);       // 20000*12%
  assert.equal(c.tripExpense, 3950);      // 0+0+0+2400+1550+0
  assert.equal(c.vehicleBalance, 16050);  // 20000-3950
  assert.equal(c.driverExp, 3950);        // 0+2400+1550
  assert.equal(c.driverBalance, -1050);   // 3950-5000
  assert.equal(c.brokerage, 0);           // 20000-20000
  assert.equal(c.profit, 16050);          // party freight - total expense
});

test('OCT-26 bill 2812 (hired vehicle, bata typed as 0)', () => {
  const r = rows.find((x) => x.sheet === 'OCT-26' && x.billNo === 2812);
  const c = computeTrip(r.input);
  assert.equal(c.driverBata, 0);
  assert.equal(c.tripExpense, 48500);     // Rs 44000 + v.exp 4500
  assert.equal(c.vehicleBalance, 500);
  assert.equal(c.brokerage, 1000);        // P.balance = 50000-49000
  assert.equal(c.partyBalance, 50000);
});

test('driver advance is never part of the trip expense', () => {
  const base = { vehicleFreight: 50000, fuelAmount: 20000, toll: 3000 };
  assert.equal(computeTrip(base).tripExpense, computeTrip({ ...base, driverAdvance: 9000 }).tripExpense);
});

test('vehicle expense is part of the trip expense and the driver expense', () => {
  const a = computeTrip({ vehicleFreight: 10000 });
  const b = computeTrip({ vehicleFreight: 10000, vehicleExpense: 700 });
  assert.equal(b.tripExpense - a.tripExpense, 700);
  assert.equal(b.driverExp - a.driverExp, 700);
});

test('bata override: 0 is a real override, null/blank falls back to 12%', () => {
  assert.equal(computeTrip({ vehicleFreight: 50000, driverBataOverride: 0 }).driverBata, 0);
  assert.equal(computeTrip({ vehicleFreight: 50000, driverBataOverride: null }).driverBata, 6000);
  assert.equal(computeTrip({ vehicleFreight: 50000, driverBataOverride: '' }).driverBata, 6000);
  assert.equal(computeTrip({ vehicleFreight: 50000, driverBataOverride: 5500 }).driverBata, 5500);
});

test('mileage and blanks never produce NaN or Infinity', () => {
  const c = computeTrip({ kmAfter: 1500, kmBefore: 1000, fuelLitres: 0 });
  assert.equal(c.totalKM, 500);
  assert.equal(c.mileage, 0);
  assert.equal(computeTrip({ kmAfter: 1500, kmBefore: 1000, fuelLitres: 125 }).mileage, 4);
  const junk = computeTrip({ partyFreight: 'abc', vehicleFreight: NaN, toll: Infinity, fuelLitres: undefined });
  for (const [k, v] of Object.entries(junk)) assert.ok(Number.isFinite(v), `${k} is ${v}`);
  for (const v of Object.values(computeTrip({}))) assert.equal(v, 0);
});

test('negative balances are kept, not clamped', () => {
  const c = computeTrip({ partyFreight: 10000, advanceReceived: 12000 });
  assert.equal(c.partyBalance, -2000);
  assert.equal(c.pendingBalance, -2000);
});

test('decimals are kept to 2 places', () => {
  const c = computeTrip({ vehicleFreight: 47333.5, fuelAmount: 27329.7 });
  assert.equal(c.driverBata, 5680.02);
  assert.equal(c.tripExpense, 33009.72);
});

test('summarizeTrips: income is party freight, expenses are column Z, profit = income - Z', () => {
  const s = summarizeTrips(rows.map((r) => r.input));
  const income = rows.reduce((a, r) => a + n(r.input.partyFreight), 0);
  const z = rows.reduce((a, r) => a + n(r.expected.tripExpense), 0);
  assert.ok(close(s.partyFreight, income));
  assert.ok(close(s.tripExpense, z));
  assert.ok(close(s.profit, income - z));
});

test('bata calculator modes: 12% / custom % / per day / fixed', async () => {
  const { bataFromMode } = await import('../src/utils/calc.js');
  const vf = { vehicleFreight: 50000 };
  assert.equal(bataFromMode({ ...vf, bataMode: 'auto', driverBataOverride: 999 }), null); // -> formula 12%
  assert.equal(computeTrip({ ...vf, driverBataOverride: bataFromMode({ ...vf, bataMode: 'auto' }) }).driverBata, 6000);
  assert.equal(bataFromMode({ ...vf, bataMode: 'percent', bataPercent: 10 }), 5000);
  assert.equal(bataFromMode({ ...vf, bataMode: 'perDay', bataPerDay: 600, bataDays: 7 }), 4200);
  assert.equal(bataFromMode({ ...vf, bataMode: 'fixed', driverBataOverride: 3500 }), 3500);
  assert.equal(bataFromMode({ ...vf, bataMode: 'fixed', driverBataOverride: 0 }), 0);
  assert.equal(bataFromMode({ ...vf, driverBataOverride: 2500 }), 2500); // old trips without a mode keep their typed value
  if (clientCalc) assert.equal(clientCalc.bataFromMode({ ...vf, bataMode: 'perDay', bataPerDay: '600', bataDays: '7' }), 4200);
});
