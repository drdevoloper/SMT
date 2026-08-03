import ExcelJS from 'exceljs';
import { sheetName, FY_MONTHS, fyLabel } from './fy.js';

/* ============================================================================
 * Shared styling helpers
 * ==========================================================================*/
const GOLD = 'FFF2D680';
const GREY = 'FFEDEDED';
const thin = () => ({
  top: { style: 'thin', color: { argb: 'FFCFCFCF' } },
  left: { style: 'thin', color: { argb: 'FFCFCFCF' } },
  bottom: { style: 'thin', color: { argb: 'FFCFCFCF' } },
  right: { style: 'thin', color: { argb: 'FFCFCFCF' } },
});
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB').replace(/\//g, '.') : '');
const blank = (v) => (v === 0 || v == null ? null : v);

function headerRow(ws, labels, { fill = GOLD, size = 8, height = 22.5 } = {}) {
  const row = ws.addRow(labels);
  row.height = height;
  row.eachCell((cell) => {
    cell.font = { bold: true, size, color: { argb: 'FF1A1A1A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    cell.border = thin();
  });
  return row;
}

/* ============================================================================
 * 1) TRIP REGISTER — reproduces the SMT TRIP workbook (34 cols A..AH)
 *    with the client's original formulas, in financial-year monthly sheets.
 * ==========================================================================*/
const TRIP_HEADERS = [
  'S.NO', 'DATE', 'VEHICLE NO', 'condainer no', 'PARTY  NAME', 'FROM', 'TO', 'M.TON', 'SIZE', 'IM/EX',
  'FERIGHT', 'ADVANCE', 'EXP', 'R.Balance', 'Halting', 'BALANCE', 'FERIGHT', 'D.HALTING', 'D .LITER', 'Rs',
  'Toll Exp', 'Driver pata', 'v.exp', 'Other exp', 'Total', 'Balance', 'driver exp', 'driver advance',
  'balance', 'D.name', 'After K.M', 'Befour.k.m', 'total K.M', 'AVRAGE',
];
const TRIP_WIDTHS = [6.3, 9, 12.3, 12, 8, 10, 15, 6, 5, 5, 9, 9, 6, 8, 7, 9, 9, 7, 8, 9, 8, 9, 7, 8, 9, 9, 8, 9, 8, 10, 9, 9, 8, 8];

function addTripSheet(wb, name, trips, services) {
  const ws = wb.addWorksheet(name, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.2, right: 0.2, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = TRIP_WIDTHS.map((w) => ({ width: w }));
  headerRow(ws, TRIP_HEADERS);

  trips.forEach((t, i) => {
    const r = i + 2;                                   // data starts at row 2
    const done = ['Vehicle Started', 'In Transit', 'Delivered', 'Completed'].includes(t.status);
    const loadUnload = (t.loadingExp || 0) + (t.unloadingExp || 0);
    const row = ws.addRow([
      i + 1,                        // A  S.NO
      fmtDate(t.date),              // B  DATE
      t.vehicleNo,                  // C
      t.containerNo || '',          // D
      t.partyName,                  // E
      t.from,                       // F
      t.to,                         // G
      t.weight || '',               // H  M.TON
      blank(t.size),                // I  SIZE
      t.imEx || '',                 // J
      blank(t.partyFreight),        // K  FERIGHT (party)
      blank(t.advanceReceived),     // L  ADVANCE
      blank(loadUnload),            // M  EXP
      blank(t.rBalance),            // N  R.Balance
      blank(t.halting),             // O  Halting
      { formula: `K${r}+O${r}-L${r}-M${r}-N${r}` },     // P  BALANCE
      blank(t.vehicleFreight),      // Q  FERIGHT (vehicle)
      done ? blank(t.driverHalting) : null, // R  D.HALTING
      done ? blank(t.fuelLitres) : null,    // S  D.LITER
      done ? blank(t.fuelAmount) : null,    // T  Rs
      done ? blank(t.toll) : null,          // U  Toll
      { formula: `Q${r}*12%` },             // V  Driver pata = VF*12%
      done ? blank(t.vehicleExpense) : null,// W  v.exp
      done ? blank(t.otherExpense) : null,  // X  Other exp
      { formula: `M${r}+T${r}+U${r}+V${r}+W${r}+X${r}` }, // Y  Total
      { formula: `Q${r}-Y${r}` },                          // Z  Balance
      { formula: `R${r}+V${r}+W${r}` },                    // AA driver exp
      blank(t.driverAdvance),               // AB driver advance
      { formula: `AA${r}-AB${r}` },         // AC balance
      t.driverName || '',                   // AD D.name
      done ? blank(t.kmAfter) : null,       // AE After K.M
      done ? blank(t.kmBefore) : null,      // AF Befour.k.m
      { formula: `AE${r}-AF${r}` },         // AG total K.M
      { formula: `IF(S${r}=0,0,AG${r}/S${r})` }, // AH AVRAGE
    ]);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = thin();
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = { size: 9 };
      if (!done) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF9E8' } };
    });
  });

  // Service / maintenance block below the trips (kept separate from trip expenses).
  if (services.length) {
    ws.addRow([]);
    headerRow(ws, ['S.NO', 'DATE', 'VEHICLE', 'SERVICE TYPE', 'DESCRIPTION', 'AMOUNT'], { fill: GREY, size: 9, height: 18 });
    services.forEach((s, i) => {
      const row = ws.addRow([i + 1, fmtDate(s.date), s.vehicleNo, s.serviceType, s.description || '', s.amount]);
      row.eachCell((c) => { c.border = thin(); c.font = { size: 9 }; c.alignment = { horizontal: 'center' }; });
    });
  }
  return ws;
}

// Full financial-year workbook: 12 monthly sheets APR..MAR.
export async function buildTripWorkbook(startYear, trips, services) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  wb.created = new Date();
  for (const { m } of FY_MONTHS) {
    const mt = trips.filter((t) => new Date(t.date).getMonth() === m).sort((a, b) => new Date(a.date) - new Date(b.date));
    const ms = services.filter((s) => new Date(s.date).getMonth() === m).sort((a, b) => new Date(a.date) - new Date(b.date));
    addTripSheet(wb, sheetName(m, startYear), mt, ms);
  }
  return wb;
}

/* ============================================================================
 * 2) DRIVER STATEMENT — reproduces d.muniyasame (MAY-JUN26).xlsx
 * ==========================================================================*/
const DS_HEADERS = ['S.NO', 'DATE', 'VEHICLE NO', 'condainer no', 'PARTY  NAME', 'FROM', 'TO', 'M.TON', 'SIZE', 'IM/EX',
  'FERIGHT', 'D.HALTING', 'Driver pata', 'v.exp', 'driver exp', 'driver advance', 'balance', 'D.name'];

function uniqueSheetName(wb, base) {
  const taken = new Set(wb.worksheets.map((w) => w.name.toLowerCase())); // ExcelJS names are case-insensitive
  const clean = (base || 'Driver').replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 28) || 'Driver';
  if (!taken.has(clean.toLowerCase())) return clean;
  for (let i = 2; i < 999; i++) {
    const candidate = `${clean.slice(0, 25)} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${clean.slice(0, 22)} ${Date.now() % 1000}`;
}

function addDriverSheet(wb, driverName, vehicleNo, trips) {
  const safe = uniqueSheetName(wb, driverName);
  const ws = wb.addWorksheet(safe, {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.columns = [6, 9, 12, 12, 9, 10, 12, 6, 5, 5, 9, 8, 9, 7, 9, 9, 8, 10].map((w) => ({ width: w }));
  ws.getCell('G2').value = vehicleNo || '';
  ws.getCell('G2').font = { bold: true };
  ws.getCell('G3').value = `Driver;${driverName}`;
  ws.getCell('G3').font = { bold: true };
  headerRow(ws, DS_HEADERS, { fill: GOLD, size: 9, height: 20 }); // -> row 4

  const first = ws.rowCount + 1; // first data row (5)
  trips.forEach((t, i) => {
    const r = ws.rowCount + 1;
    const row = ws.addRow([
      i + 1, fmtDate(t.date), t.vehicleNo || vehicleNo || '', t.containerNo || '', t.partyName, t.from, t.to,
      t.weight || '', blank(t.size), t.imEx || '',
      blank(t.vehicleFreight),         // K  FERIGHT (vehicle freight)
      blank(t.driverHalting),          // L  D.HALTING
      blank(t.driverBata),             // M  Driver pata
      blank(t.vehicleExpense),         // N  v.exp
      { formula: `L${r}+M${r}+N${r}` },// O  driver exp
      blank(t.driverAdvance),          // P  driver advance
      { formula: `O${r}-P${r}` },      // Q  balance
      t.driverName || driverName,      // R  D.name
    ]);
    row.eachCell({ includeEmpty: true }, (c) => { c.border = thin(); c.font = { size: 9 }; c.alignment = { horizontal: 'center' }; });
  });
  const last = ws.rowCount;
  const totalRow = ws.addRow([]);
  ws.getCell(`P${totalRow.number}`).value = 'FINAL AMOUNT';
  ws.getCell(`P${totalRow.number}`).font = { bold: true };
  const qcell = ws.getCell(`Q${totalRow.number}`);
  qcell.value = { formula: `SUM(Q${first}:Q${last})` };
  qcell.font = { bold: true };
  qcell.border = thin();
  return ws;
}

// drivers: [{ name, vehicleNo, trips: [...] }]
export async function buildDriverStatement(drivers) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  drivers.forEach((d) => addDriverSheet(wb, d.name, d.vehicleNo, d.trips));
  if (!drivers.length) wb.addWorksheet('No Data');
  return wb;
}

/* ============================================================================
 * 3) GENERIC REGISTER / SUMMARY — vehicle, service, pending, outstanding, etc.
 * ==========================================================================*/
// columns: [{ header, key, width?, money? }]
export async function buildRegister(title, columns, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 30), { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1 } });
  ws.columns = columns.map((c) => ({ key: c.key, width: c.width || 16 }));
  headerRow(ws, columns.map((c) => c.header), { size: 10, height: 20 });
  rows.forEach((row) => {
    const r = ws.addRow(columns.map((c) => {
      const v = row[c.key];
      return c.date ? fmtDate(v) : v;
    }));
    r.eachCell((c) => { c.border = thin(); c.font = { size: 10 }; c.alignment = { horizontal: 'center' }; });
  });
  // Totals for money columns
  const totals = columns.map((c) => (c.money ? rows.reduce((a, x) => a + (Number(x[c.key]) || 0), 0) : ''));
  totals[0] = 'TOTAL';
  const tr = ws.addRow(totals);
  tr.eachCell((c) => { c.font = { bold: true }; c.border = thin(); c.alignment = { horizontal: 'center' }; });
  return wb;
}

export { fyLabel };
