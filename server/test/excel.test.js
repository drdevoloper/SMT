// Excel export tests. The supplied workbook is parsed with the importer, exported
// again, and the export is compared with the original sheet by sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { buildTripWorkbook, buildDriverStatement, buildPartyWorkbook, buildRegister, groupBy, TRIP_HEADERS, tripRegisterRow } from '../src/utils/excel.js';
import { tripFromRegisterRow, headerIndex } from '../src/migrate.js';
import { computeTrip } from '../src/utils/calc.js';
import { workbookName, sheetName, istParts } from '../src/utils/fy.js';

const SRC = new URL('./fixtures/SMT TRIP 26-27 (source).xlsx', import.meta.url).pathname.replace(/%20/g, ' ');
const source = new ExcelJS.Workbook();
await source.xlsx.readFile(SRC);

const trips = [];
for (const ws of source.worksheets) {
  const idx = headerIndex(ws);
  ws.eachRow((row, n) => {
    if (n < 2) return;
    const t = tripFromRegisterRow(row, idx);
    // _sheet = month sheet the trip belongs to by its DATE. Two source rows (SEP-26 rows 10-11)
    // are dated 09.08.26, so they are exported to AUG-26 — reported, not changed.
    if (t && t.date && t.vehicleNo) trips.push({ ...t, _src: ws.name, _sheet: sheetName(istParts(t.date).m, 2026), _row: n });
  });
}

const reload = async (wb) => { const b = await wb.xlsx.writeBuffer(); const w = new ExcelJS.Workbook(); await w.xlsx.load(b); return w; };
const cellVal = (c) => (c.value && typeof c.value === 'object' && 'formula' in c.value ? c.value.result : c.value);

test('full FY register: file name and 12 monthly sheets APR..MAR', async () => {
  assert.equal(workbookName(2026), 'SMT TRIP 2026-27.xlsx');
  const wb = await reload(await buildTripWorkbook(2026, trips));
  assert.deepEqual(wb.worksheets.map((w) => w.name),
    ['APR-26', 'MAY-26', 'JUN-26', 'JUL-26', 'AUG-26', 'SEP-26', 'OCT-26', 'NOV-26', 'DEC-26', 'JAN-27', 'FEB-27', 'MAR-27']);
});

test('headers and column order match the supplied OCT-26 sheet exactly (36 columns A..AJ)', async () => {
  const oct = source.getWorksheet('OCT-26');
  const original = [];
  oct.getRow(1).eachCell({ includeEmpty: true }, (c) => original.push(c.value));
  assert.equal(original.length, 36);
  assert.deepEqual(TRIP_HEADERS, original);
  const wb = await reload(await buildTripWorkbook(2026, trips));
  for (const ws of wb.worksheets) {
    const got = [];
    ws.getRow(1).eachCell({ includeEmpty: true }, (c) => got.push(c.value));
    assert.deepEqual(got, original, ws.name);
  }
});

test('every trip row carries the workbook formulas (not only the first row)', async () => {
  const wb = await reload(await buildTripWorkbook(2026, trips));
  let rowsChecked = 0;
  for (const ws of wb.worksheets) {
    for (let r = 2; r <= ws.rowCount; r++) {
      const fm = (col) => ws.getCell(`${col}${r}`).value?.formula;
      assert.equal(fm('Q'), `L${r}+P${r}-M${r}-N${r}-O${r}`, `${ws.name}!Q${r}`);
      assert.equal(fm('Z'), `N${r}+U${r}+V${r}+W${r}+X${r}+Y${r}`, `${ws.name}!Z${r}`);
      assert.equal(fm('AD'), `AB${r}-AC${r}`, `${ws.name}!AD${r}`);
      assert.equal(fm('AJ'), `L${r}-R${r}`, `${ws.name}!AJ${r}`);
      const w = ws.getCell(`W${r}`).value;
      assert.ok(w?.formula === `R${r}*12%` || typeof w === 'number', `${ws.name}!W${r}`);
      rowsChecked++;
    }
  }
  assert.equal(rowsChecked, trips.length);
});

test('exported values equal the original workbook values row by row', async () => {
  const wb = await reload(await buildTripWorkbook(2026, trips));
  // Compare every month: original sheet row (by S.NO order of import) vs exported row.
  const cols = { L: 'L', M: 'M', N: 'N', O: 'O', P: 'P', R: 'R', S: 'S', T: 'T', U: 'U', V: 'V', X: 'X', Y: 'Y', AC: 'AC' };
  const issues = [];
  for (const ws of wb.worksheets) {
    // The export lists a month's trips by date (stable for same-day rows), like the CRM.
    const mine = trips.filter((t) => t._sheet === ws.name).sort((a, b) => a.date - b.date);
    for (let i = 0; i < mine.length; i++) {
      const t = mine[i];
      const r = i + 2;
      const c = computeTrip(t);
      const expect = { Q: c.partyBalance, W: c.driverBata, Z: c.tripExpense, AA: c.vehicleBalance, AB: c.driverExp, AD: c.driverBalance, AJ: c.brokerage };
      for (const [col, v] of Object.entries(expect)) {
        const got = cellVal(ws.getCell(`${col}${r}`));
        if (Math.abs((got ?? 0) - v) > 0.005) issues.push(`${ws.name}!${col}${r}: ${got} != ${v}`);
      }
      // Input cells: same numbers as the source sheet, blanks stay blank.
      const srcWs = source.getWorksheet(t._src);
      const shift = srcWs.getCell('C1').value === 'Bill No' ? 0 : 1; // APR..SEP have no Bill No column
      const srcCol = (col) => {
        const n = ws.getColumn(col).number - shift;
        return srcWs.getRow(t._row).getCell(n).value;
      };
      for (const col of Object.keys(cols)) {
        if (col === 'N') continue; // EXP = loading+unloading (single source column)
        let s = srcCol(col);
        if (s && typeof s === 'object') s = null; // formula in an input column — not expected
        const g = ws.getCell(`${col}${r}`).value;
        const norm = (x) => (x === 0 || x === '' || x == null ? null : Number(x));
        if (norm(s) !== norm(g)) issues.push(`${ws.name}!${col}${r}: source ${s} vs export ${g}`);
      }
    }
  }
  assert.deepEqual(issues, []);
});

test('blank historical fields stay blank (no invented zeros)', async () => {
  const wb = await reload(await buildTripWorkbook(2026, trips));
  const jun9 = trips.filter((t) => t._sheet === 'JUN-26').sort((a, b) => a.date - b.date).findIndex((t) => t._row === 9) + 2;
  const ws = wb.getWorksheet('JUN-26');
  assert.equal(ws.getCell(`T${jun9}`).value, null); // D .LITER empty in source
  assert.equal(ws.getCell(`AF${jun9}`).value, null); // After K.M empty
  assert.equal(ws.getCell(`AH${jun9}`).value, null); // total K.M left blank like the workbook
  assert.equal(ws.getCell(`AA${jun9}`).value, 57000); // typed Balance preserved
});

test('a new CRM trip exports with formulas and cached results', async () => {
  const t = { date: new Date('2026-12-01'), billNo: '2865', vehicleNo: 'TN88K6979', partyName: 'Solai', from: 'CWC', to: 'Karur',
    partyFreight: 52000, advanceReceived: 42000, vehicleFreight: 50000, fuelLitres: 250, fuelAmount: 24000, toll: 5000,
    vehicleExpense: 1500, driverAdvance: 6000, kmBefore: 1000, kmAfter: 1750 };
  const wb = await reload(await buildTripWorkbook(2026, [t]));
  const ws = wb.getWorksheet('DEC-26');
  assert.equal(ws.getCell('C2').value, 2865);
  assert.equal(ws.getCell('B2').value, '01.12.26');
  assert.equal(ws.getCell('W2').value.result, 6000);
  assert.equal(ws.getCell('Z2').value.result, 36500);
  assert.equal(ws.getCell('AH2').value.formula, 'AF2-AG2');
  assert.equal(ws.getCell('AI2').value.result, 3);
});

test('party-wise export contains only the requested party and no vehicle/driver money', async () => {
  const solai = groupBy(trips, 'partyName').filter((p) => p.name.toLowerCase() === 'solai');
  assert.equal(solai.length, 1);
  const wb = await reload(await buildPartyWorkbook(2026, solai));
  assert.equal(wb.worksheets.length, 1);
  const ws = wb.worksheets[0];
  const headers = []; ws.getRow(3).eachCell((c) => headers.push(c.value));
  assert.ok(!headers.includes('Driver pata') && !headers.includes('driver advance') && headers.filter((h) => h === 'FERIGHT').length === 1);
  let rows = 0;
  for (let r = 4; r < ws.rowCount; r++) {
    const name = ws.getCell(`F${r}`).value;
    if (!name) continue;
    rows++;
    assert.equal(String(name).trim().toLowerCase(), 'solai', `row ${r}`);
  }
  assert.equal(rows, solai[0].trips.length);
  const total = ws.getRow(ws.rowCount);
  assert.equal(total.getCell('K').value, 'TOTAL');
  assert.match(total.getCell('L').value.formula, /^SUM\(L4:L\d+\)$/);
});

test('full-year party-wise workbook: one sheet per party (case-insensitive grouping)', async () => {
  const parties = groupBy(trips, 'partyName');
  const wb = await reload(await buildPartyWorkbook(2026, parties));
  assert.equal(wb.worksheets.length, parties.length);
  const names = parties.map((p) => p.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test('driver statement shows vehicle freight only — never party freight', async () => {
  // Trips where party freight != vehicle freight make a leak detectable.
  const drivers = groupBy(trips.map(({ partyFreight, advanceReceived, ...t }) => t), 'driverName');
  const all = groupBy(trips, 'driverName');
  const wb = await reload(await buildDriverStatement(drivers));
  assert.equal(wb.worksheets.length, drivers.length);
  for (const ws of wb.worksheets) {
    const headers = []; ws.getRow(4).eachCell((c) => headers.push(c.value));
    assert.equal(headers.filter((h) => h === 'FERIGHT').length, 1);
    const d = all.find((x) => x.name.slice(0, 20) === ws.name.slice(0, 20)) || all.find((x) => ws.name.startsWith(x.name.slice(0, 25)));
    d.trips.forEach((t, i) => {
      const k = ws.getCell(`K${5 + i}`).value;
      assert.equal(k ?? 0, t.vehicleFreight ?? 0, `${ws.name} row ${5 + i} FERIGHT must be vehicle freight`);
    });
  }
  // Builder never reads party freight even if it is present on the object.
  const leak = await reload(await buildDriverStatement([{ name: 'X', vehicleNo: 'V', trips: [{ date: new Date('2026-05-01'), vehicleNo: 'V', driverName: 'X', partyFreight: 987654, vehicleFreight: 50000 }] }]));
  leak.worksheets[0].eachRow((row) => row.eachCell((c) => assert.notEqual(cellVal(c), 987654)));
});

test('driver grouping ignores case and spacing (D.muthuraj / D.Muthuraj)', () => {
  const g = groupBy([{ driverName: 'D.muthuraj', date: new Date() }, { driverName: 'D.Muthuraj ', date: new Date() }], 'driverName');
  assert.equal(g.length, 1);
  assert.equal(g[0].trips.length, 2);
});

test('service register export still builds with totals', async () => {
  const wb = await reload(await buildRegister('Vehicle Service Register', [
    { header: 'Vehicle No', key: 'vehicleNo' }, { header: 'Date', key: 'date', date: true }, { header: 'Amount', key: 'amount', money: true },
  ], [{ vehicleNo: 'TN88K6979', date: new Date('2026-05-02'), amount: 1500 }, { vehicleNo: 'AP26TF4877', date: new Date('2026-05-03'), amount: 2500.5 }]));
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B2').value, '02.05.26');
  assert.equal(ws.getCell('C4').value, 4000.5);
});

test('tripRegisterRow never emits NaN for an empty trip', () => {
  const row = tripRegisterRow({ date: new Date('2026-04-01'), vehicleNo: 'X' }, 0, 2);
  for (const v of row) {
    const x = v && typeof v === 'object' ? v.result : v;
    if (typeof x === 'number') assert.ok(Number.isFinite(x));
  }
});

test('source rows dated outside their sheet month are exported by date (SEP-26 rows 10-11 -> AUG-26)', () => {
  const odd = trips.filter((t) => t._src !== t._sheet).map((t) => `${t._src}!${t._row}->${t._sheet}`);
  assert.deepEqual(odd, ['SEP-26!10->AUG-26', 'SEP-26!11->AUG-26']);
});
