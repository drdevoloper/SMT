import ExcelJS from 'exceljs';
import { sheetName, FY_MONTHS, fyLabel, istParts, fmtWorkbookDate } from './fy.js';
import { computeTrip, n, hasValue, round } from './calc.js';

/* ============================================================================
 * Shared helpers
 * ==========================================================================*/
const thin = () => ({
  top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' },
});
// Input cells: blank when nothing was entered (legacy rows stored blanks as 0).
const blank = (v) => (v === 0 || v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const billValue = (b) => { const s = String(b ?? '').trim(); return /^\d+$/.test(s) ? Number(s) : s || null; };
const byDate = (a, b) => (new Date(a.date) - new Date(b.date)) || (new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
const f = (formula, result) => ({ formula, result: round(result) });

function styleHeader(row, { size = 8, font = 'Arial', height = 22.5, bold = false } = {}) {
  row.height = height;
  row.eachCell((cell) => {
    cell.font = { name: font, size, bold };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
}

/* ============================================================================
 * 1) FULL FINANCIAL-YEAR TRIP REGISTER — identical layout to the client's
 *    SMT TRIP workbook (current OCT-26 / NOV-26 layout, 36 columns A..AJ),
 *    with the workbook's own formulas on every trip row.
 * ==========================================================================*/
export const TRIP_HEADERS = [
  'S.NO', 'DATE', 'Bill No', 'VEHICLE NO', 'condainer no', 'PARTY  NAME', 'FROM', 'TO', 'M.TON', 'SIZE', 'IM/EX',
  'FERIGHT', 'ADVANCE', 'EXP', 'R.Balance', 'Halting', 'BALANCE', 'FERIGHT', 'D.HALTING', 'D .LITER', 'Rs',
  'Toll Exp', 'Driver pata', 'v.exp', 'Other exp', 'Total', 'Balance', 'driver exp', 'driver advance', 'balance',
  'D.name', 'After K.M', 'Befour.k.m', 'total K.M', 'AVRAGE', 'P.balance',
];
// Column widths of the supplied OCT-26 sheet (others use Excel's default width).
const TRIP_WIDTHS = { A: 5.86, C: 9.14, D: 12, E: 18.14 };

/** One register row (array of 36 cell values) for spreadsheet row number r. */
export function tripRegisterRow(t, i, r) {
  const c = computeTrip(t);
  const loadUnload = n(t.loadingExp) + n(t.unloadingExp);
  const hasKm = (hasValue(t.kmAfter) && n(t.kmAfter) !== 0) || (hasValue(t.kmBefore) && n(t.kmBefore) !== 0);
  return [
    i + 1,                                         // A  S.NO
    fmtWorkbookDate(t.date),                       // B  DATE (text dd.mm.yy, as in the workbook)
    billValue(t.billNo),                           // C  Bill No
    t.vehicleNo || '',                             // D  VEHICLE NO
    t.containerNo || null,                         // E  condainer no
    t.partyName || null,                           // F  PARTY  NAME
    t.from || null,                                // G  FROM
    t.to || null,                                  // H  TO
    t.weight || null,                              // I  M.TON
    blank(t.size),                                 // J  SIZE
    t.imEx || null,                                // K  IM/EX
    blank(t.partyFreight),                         // L  FERIGHT (party)
    blank(t.advanceReceived),                      // M  ADVANCE
    blank(loadUnload),                             // N  EXP (loading + unloading)
    blank(t.rBalance),                             // O  R.Balance
    blank(t.halting),                              // P  Halting
    f(`L${r}+P${r}-M${r}-N${r}-O${r}`, c.partyBalance),          // Q  BALANCE
    blank(t.vehicleFreight),                       // R  FERIGHT (vehicle)
    blank(t.driverHalting),                        // S  D.HALTING
    blank(t.fuelLitres),                           // T  D .LITER
    blank(t.fuelAmount),                           // U  Rs
    blank(t.toll),                                 // V  Toll Exp
    hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : f(`R${r}*12%`, c.driverBata), // W Driver pata
    blank(t.vehicleExpense),                       // X  v.exp
    blank(t.otherExpense),                         // Y  Other exp
    f(`N${r}+U${r}+V${r}+W${r}+X${r}+Y${r}`, c.tripExpense),     // Z  Total
    hasValue(t.vehicleBalanceOverride) ? n(t.vehicleBalanceOverride) : f(`R${r}-Z${r}`, c.vehicleBalance), // AA Balance
    hasValue(t.driverExpOverride) ? n(t.driverExpOverride) : f(`S${r}+W${r}+X${r}`, c.driverExp),        // AB driver exp
    blank(t.driverAdvance),                        // AC driver advance
    f(`AB${r}-AC${r}`, c.driverBalance),           // AD balance
    t.driverName || null,                          // AE D.name
    blank(t.kmAfter),                              // AF After K.M
    blank(t.kmBefore),                             // AG Befour.k.m
    hasKm ? f(`AF${r}-AG${r}`, c.totalKM) : null,  // AH total K.M
    hasKm && n(t.fuelLitres) > 0 ? f(`IF(T${r}=0,0,AH${r}/T${r})`, c.mileage) : null, // AI AVRAGE
    f(`L${r}-R${r}`, c.brokerage),                 // AJ P.balance
  ];
}

function addTripSheet(wb, name, trips) {
  const ws = wb.addWorksheet(name);
  ws.properties.defaultRowHeight = 15;
  for (const [col, w] of Object.entries(TRIP_WIDTHS)) ws.getColumn(col).width = w;
  styleHeader(ws.addRow(TRIP_HEADERS));
  trips.forEach((t, i) => {
    const row = ws.addRow(tripRegisterRow(t, i, i + 2));
    // As in the workbook, the BALANCE (Q) cell carries a thin border.
    row.getCell(17).border = thin();
  });
  return ws;
}

/** Trips are grouped into APR..MAR sheets by their India-time calendar month. */
export async function buildTripWorkbook(startYear, trips) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  wb.created = new Date();
  for (const { m } of FY_MONTHS) {
    const mt = trips.filter((t) => istParts(t.date).m === m).sort(byDate);
    addTripSheet(wb, sheetName(m, startYear), mt);
  }
  return wb;
}

/* ============================================================================
 * 2) PARTY-WISE TRIP REGISTER — customer side only (no vehicle freight,
 *    no driver data). One sheet per party.
 * ==========================================================================*/
export const PARTY_HEADERS = [
  'S.NO', 'DATE', 'Bill No', 'VEHICLE NO', 'condainer no', 'PARTY  NAME', 'FROM', 'TO', 'M.TON', 'SIZE', 'IM/EX',
  'FERIGHT', 'ADVANCE', 'EXP', 'R.Balance', 'Halting', 'BALANCE', 'Received', 'Pending',
];

function sheetSafe(wb, base, fallback) {
  const taken = new Set(wb.worksheets.map((w) => w.name.toLowerCase()));
  const clean = (base || fallback).replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 28) || fallback;
  if (!taken.has(clean.toLowerCase())) return clean;
  for (let i = 2; i < 999; i++) {
    const c = `${clean.slice(0, 25)} ${i}`;
    if (!taken.has(c.toLowerCase())) return c;
  }
  return `${clean.slice(0, 20)} ${Date.now() % 10000}`;
}

function addPartySheet(wb, party, fyText, trips) {
  const ws = wb.addWorksheet(sheetSafe(wb, party, 'Party'));
  ws.getCell('A1').value = `Party: ${party}`;
  ws.getCell('A1').font = { bold: true, size: 12 };
  ws.getCell('F1').value = `Financial Year ${fyText}`;
  ws.getCell('F1').font = { bold: true };
  ws.addRow([]);
  const hdr = ws.addRow(PARTY_HEADERS); // row 3
  styleHeader(hdr, { size: 9, bold: true, height: 20 });
  hdr.eachCell((c) => { c.border = thin(); });
  [6, 10, 9, 12, 14, 16, 12, 14, 7, 6, 6, 10, 10, 8, 10, 8, 11, 10, 10].forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  const first = 4;
  trips.forEach((t, i) => {
    const r = first + i;
    const c = computeTrip(t);
    const row = ws.addRow([
      i + 1, fmtWorkbookDate(t.date), billValue(t.billNo), t.vehicleNo || '', t.containerNo || null, t.partyName || null,
      t.from || null, t.to || null, t.weight || null, blank(t.size), t.imEx || null,
      blank(t.partyFreight), blank(t.advanceReceived), blank(n(t.loadingExp) + n(t.unloadingExp)), blank(t.rBalance), blank(t.halting),
      f(`L${r}+P${r}-M${r}-N${r}-O${r}`, c.partyBalance),
      blank(t.remainingReceived),
      f(`Q${r}-R${r}`, c.pendingBalance),
    ]);
    row.eachCell({ includeEmpty: true }, (cell) => { cell.border = thin(); });
  });
  const last = first + trips.length - 1;
  const tr = ws.addRow([]);
  ws.getCell(`K${tr.number}`).value = 'TOTAL';
  const sum = (col) => (trips.length ? { formula: `SUM(${col}${first}:${col}${last})` } : 0);
  for (const col of ['L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S']) ws.getCell(`${col}${tr.number}`).value = sum(col);
  tr.eachCell((cell) => { cell.font = { bold: true }; cell.border = thin(); });
  return ws;
}

/** parties: [{ name, trips }] */
export async function buildPartyWorkbook(startYear, parties) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  for (const p of parties) addPartySheet(wb, p.name, fyLabel(startYear), [...p.trips].sort(byDate));
  if (!parties.length) wb.addWorksheet('No Data');
  return wb;
}

/* ============================================================================
 * 3) DRIVER STATEMENT — layout of "d.muniyasame (MAY-JUN26).xlsx".
 *    FERIGHT here is ALWAYS the vehicle freight (2nd FERIGHT, column R of the
 *    register). Party freight is never written to this workbook.
 * ==========================================================================*/
export const DS_HEADERS = ['S.NO', 'DATE', 'VEHICLE NO', 'condainer no', 'PARTY  NAME', 'FROM', 'TO', 'M.TON', 'SIZE', 'IM/EX',
  'FERIGHT', 'D.HALTING', 'Driver pata', 'v.exp', 'driver exp', 'driver advance', 'balance', 'D.name'];

function addDriverSheet(wb, driverName, vehicleNo, trips) {
  const ws = wb.addWorksheet(sheetSafe(wb, driverName, 'Driver'), {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [6, 9, 12, 13, 10, 10, 12, 6, 5, 5, 9, 8, 9, 7, 9, 9, 9, 12].map((w) => ({ width: w }));
  ws.getCell('G2').value = vehicleNo || '';
  ws.getCell('G2').font = { bold: true };
  ws.getCell('G3').value = `Driver;${driverName}`;
  ws.getCell('G3').font = { bold: true };
  const hdr = ws.addRow(DS_HEADERS); // row 4
  styleHeader(hdr, { size: 9, bold: true, height: 20 });
  hdr.eachCell((c) => { c.border = thin(); });

  const first = 5;
  trips.forEach((t, i) => {
    const r = first + i;
    const c = computeTrip(t);
    const row = ws.addRow([
      i + 1, fmtWorkbookDate(t.date), t.vehicleNo || vehicleNo || '', t.containerNo || null, t.partyName || null, t.from || null, t.to || null,
      t.weight || null, blank(t.size), t.imEx || null,
      blank(t.vehicleFreight),                                   // K  FERIGHT = vehicle freight only
      blank(t.driverHalting),                                    // L  D.HALTING
      hasValue(t.driverBataOverride) ? n(t.driverBataOverride) : f(`K${r}*12%`, c.driverBata), // M Driver pata
      blank(t.vehicleExpense),                                   // N  v.exp
      hasValue(t.driverExpOverride) ? n(t.driverExpOverride) : f(`L${r}+M${r}+N${r}`, c.driverExp), // O driver exp
      blank(t.driverAdvance),                                    // P  driver advance
      f(`O${r}-P${r}`, c.driverBalance),                         // Q  balance
      t.driverName || driverName,                                // R  D.name
    ]);
    row.eachCell({ includeEmpty: true }, (cell) => { cell.border = thin(); cell.alignment = { horizontal: 'center' }; });
  });
  const last = first + trips.length - 1;
  const tr = ws.addRow([]);
  const sum = (col) => (trips.length ? { formula: `SUM(${col}${first}:${col}${last})` } : 0);
  ws.getCell(`J${tr.number}`).value = 'TOTAL';
  for (const col of ['K', 'L', 'M', 'N', 'O', 'P']) ws.getCell(`${col}${tr.number}`).value = sum(col);
  tr.eachCell((cell) => { cell.font = { bold: true }; cell.border = thin(); });
  const fr = ws.addRow([]);
  ws.getCell(`P${fr.number}`).value = 'FINAL AMOUNT';
  ws.getCell(`P${fr.number}`).font = { bold: true };
  const q = ws.getCell(`Q${fr.number}`);
  q.value = sum('Q');
  q.font = { bold: true };
  q.border = thin();
  return ws;
}

// drivers: [{ name, vehicleNo, trips }]
export async function buildDriverStatement(drivers) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  drivers.forEach((d) => addDriverSheet(wb, d.name, d.vehicleNo, [...d.trips].sort(byDate)));
  if (!drivers.length) wb.addWorksheet('No Data');
  return wb;
}

/* ============================================================================
 * 4) GENERIC REGISTER — used by the Vehicle Service Register export.
 * ==========================================================================*/
// columns: [{ header, key, width?, money?, date? }]
export async function buildRegister(title, columns, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 30), { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1 } });
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width || 16 }));
  const hdr = ws.addRow(columns.map((c) => c.header));
  styleHeader(hdr, { size: 10, bold: true, height: 20, font: 'Calibri' });
  hdr.eachCell((c) => { c.border = thin(); });
  rows.forEach((row) => {
    const r = ws.addRow(columns.map((c) => (c.date ? fmtWorkbookDate(row[c.key]) : row[c.key])));
    r.eachCell((c) => { c.border = thin(); c.font = { size: 10 }; c.alignment = { horizontal: 'center' }; });
  });
  const totals = columns.map((c) => (c.money ? round(rows.reduce((a, x) => a + n(x[c.key]), 0)) : ''));
  totals[0] = 'TOTAL';
  const tr = ws.addRow(totals);
  tr.eachCell((c) => { c.font = { bold: true }; c.border = thin(); c.alignment = { horizontal: 'center' }; });
  return wb;
}

/* ============================================================================
 * 5) EXPENSE REGISTER — all categories, one "All" sheet + one sheet per category,
 *    with a category summary at the top of the "All" sheet.
 * ==========================================================================*/
export const EXPENSE_HEADERS = ['S.NO', 'DATE', 'CATEGORY', 'TYPE', 'VEHICLE NO', 'DESCRIPTION', 'REMARKS', 'AMOUNT'];

function addExpenseSheet(wb, name, rows, fyText, withSummary) {
  const ws = wb.addWorksheet(sheetSafe(wb, name, 'Expenses'), { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1 } });
  [6, 10, 10, 18, 13, 34, 24, 12].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.getCell('A1').value = `${name} expenses — FY ${fyText}`;
  ws.getCell('A1').font = { bold: true, size: 12 };
  let r = 3;
  if (withSummary) {
    const cats = [...new Set(rows.map((x) => x.category))];
    for (const c of cats) {
      ws.getCell(`G${r}`).value = c;
      ws.getCell(`H${r}`).value = round(rows.filter((x) => x.category === c).reduce((a, x) => a + n(x.amount), 0));
      ws.getCell(`G${r}`).font = { bold: true };
      r++;
    }
    r++;
  }
  const hdr = ws.getRow(r);
  hdr.values = EXPENSE_HEADERS;
  styleHeader(hdr, { size: 10, bold: true, height: 20, font: 'Calibri' });
  hdr.eachCell((c) => { c.border = thin(); });
  const first = r + 1;
  rows.forEach((x, i) => {
    const row = ws.getRow(first + i);
    row.values = [i + 1, fmtWorkbookDate(x.date), x.category, x.serviceType || '', x.vehicleNo || '', x.description || '', x.remarks || '', round(x.amount)];
    row.eachCell({ includeEmpty: true }, (c) => { c.border = thin(); });
  });
  const tr = ws.getRow(first + rows.length);
  tr.getCell('G').value = 'TOTAL';
  tr.getCell('H').value = rows.length ? { formula: `SUM(H${first}:H${first + rows.length - 1})`, result: round(rows.reduce((a, x) => a + n(x.amount), 0)) } : 0;
  tr.eachCell((c) => { c.font = { bold: true }; c.border = thin(); });
  return ws;
}

export async function buildExpenseWorkbook(fyText, rows) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  const sorted = [...rows].sort(byDate);
  addExpenseSheet(wb, 'All', sorted, fyText, true);
  for (const c of ['Vehicle', 'Office', 'Salary', 'Home', 'Other']) {
    const list = sorted.filter((x) => x.category === c);
    if (list.length) addExpenseSheet(wb, c, list, fyText, false);
  }
  return wb;
}

/** Group trips by a name field, case/space-insensitively, keeping the first spelling seen. */
export function groupBy(trips, field) {
  const map = new Map();
  for (const t of [...trips].sort(byDate)) {
    const raw = String(t[field] || '').trim();
    if (!raw) continue;
    const k = raw.toLowerCase().replace(/\s+/g, ' ');
    if (!map.has(k)) map.set(k, { name: raw, vehicleNo: t.vehicleNo, trips: [] });
    map.get(k).trips.push(t);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export { fyLabel };
