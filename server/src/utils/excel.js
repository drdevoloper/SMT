import ExcelJS from 'exceljs';

// Header layout mirrors the client's existing SMT TRIP workbook (31 columns, A..AE).
const COLUMNS = [
  { key: 'sno',            header: 'S.NO',        width: 5 },
  { key: 'date',           header: 'DATE',        width: 10 },
  { key: 'vehicleNo',      header: 'VEHICLE NO',  width: 12 },
  { key: 'partyName',      header: 'PARTY  NAME', width: 12 },
  { key: 'from',           header: 'FROM',        width: 11 },
  { key: 'to',             header: 'TO',          width: 11 },
  { key: 'weight',         header: 'M.TON',       width: 6 },
  { key: 'size',           header: 'SIZE',        width: 6 },
  { key: 'imEx',           header: 'IM/EX',       width: 6 },
  { key: 'freight',        header: 'FERIGHT',     width: 10 },
  { key: 'advanceReceived',header: 'ADVANCE',     width: 10 },
  { key: 'exp',            header: 'EXP',         width: 8 },
  { key: 'halting',        header: 'Halting',     width: 8 },
  { key: 'partyBalance',   header: 'BALANCE',     width: 10 },
  { key: 'adblueLitre',    header: 'a.b Litter',  width: 8 },
  { key: 'adblueAmount',   header: 'Add Blue',    width: 8 },
  { key: 'dieselLitres',   header: 'D .LITER',    width: 8 },
  { key: 'dieselAmount',   header: 'Rs',          width: 9 },
  { key: 'toll',           header: 'Toll Exp',    width: 8 },
  { key: 'driverBata',     header: 'Driver pata', width: 9 },
  { key: 'vehicleExpense', header: 'v.exp',       width: 8 },
  { key: 'totalExpense',   header: 'Total',       width: 10 },
  { key: 'profit',         header: 'Balance',     width: 10 },
  { key: 'driverExp',      header: 'driver exp',  width: 9 },
  { key: 'driverAdvance',  header: 'driver advance', width: 9 },
  { key: 'driverBalance',  header: 'balance',     width: 8 },
  { key: 'driverName',     header: 'D.name',      width: 10 },
  { key: 'endKM',          header: 'k.m',         width: 9 },
  { key: 'startKM',        header: 'k.m',         width: 9 },
  { key: 'totalKM',        header: 'Total.k.m',   width: 9 },
  { key: 'mileage',        header: 'AVRAGE',      width: 8 },
];

const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB').replace(/\//g, '.') : '');
const blank = (v) => (v === 0 || v == null ? null : v); // incomplete columns stay blank

function styleHeader(row) {
  row.height = 22.5;
  row.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FF1A1A1A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2D680' } }; // golden accent
    cell.border = thin();
  });
}
const thin = () => ({
  top: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  left: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } },
  right: { style: 'thin', color: { argb: 'FFBFBFBF' } },
});

function addSheet(wb, name, trips, repairs) {
  const ws = wb.addWorksheet(name, {
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = COLUMNS.map((c) => ({ key: c.key, width: c.width }));
  styleHeader(ws.addRow(COLUMNS.map((c) => c.header)));

  trips.forEach((t, i) => {
    const completed = t.status === 'COMPLETED';
    const partyBalance = (t.freight || 0) + (t.halting || 0) - (t.advanceReceived || 0) - (t.exp || 0);
    const driverExp = (t.driverBata || 0) + (t.vehicleExpense || 0);
    const row = ws.addRow({
      sno: i + 1,
      date: fmtDate(t.date),
      vehicleNo: t.vehicleNo,
      partyName: t.partyName,
      from: t.from,
      to: t.to,
      weight: blank(t.weight),
      size: blank(t.size),
      imEx: t.imEx || '',
      freight: blank(t.freight),
      advanceReceived: blank(t.advanceReceived),
      exp: blank(t.exp),
      halting: blank(t.halting),
      partyBalance: blank(partyBalance),
      // ---- stage 2: blank when still RUNNING ----
      adblueLitre: completed ? blank(t.adblueLitre) : null,
      adblueAmount: completed ? blank(t.adblueAmount) : null,
      dieselLitres: completed ? blank(t.dieselLitres) : null,
      dieselAmount: completed ? blank(t.dieselAmount) : null,
      toll: completed ? blank(t.toll) : null,
      driverBata: completed ? blank(t.driverBata) : null,
      vehicleExpense: completed ? blank(t.vehicleExpense) : null,
      totalExpense: completed ? blank(t.totalExpense) : null,
      profit: completed ? blank(t.profit) : null,
      driverExp: completed ? blank(driverExp) : null,
      driverAdvance: blank(t.driverAdvance),
      driverBalance: completed ? blank(t.driverBalance) : null,
      driverName: t.driverName || '',
      endKM: completed ? blank(t.endKM) : null,
      startKM: completed ? blank(t.startKM) : null,
      totalKM: completed ? blank(t.totalKM) : null,
      mileage: completed ? blank(t.mileage) : null,
    });
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.border = thin();
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      if (!completed) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF9E8' } };
    });
    if (typeof row.getCell('mileage').value === 'number')
      row.getCell('mileage').numFmt = '0.00';
  });

  // Vehicle / other expenses block (mirrors the workbook's lower table).
  if (repairs.length) {
    ws.addRow([]);
    const h = ws.addRow(['S.NO', 'DATE', 'VEHICLE / TYPE', 'DESCRIPTION', 'AMOUNT']);
    h.eachCell((c) => {
      c.font = { bold: true, size: 10 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };
      c.border = thin();
      c.alignment = { horizontal: 'center' };
    });
    repairs.forEach((r, i) => {
      ws.addRow([i + 1, fmtDate(r.date), `${r.vehicleNo} ${r.repairType}`.trim(), r.description || '', r.amount]);
    });
  }
  return ws;
}

// trips/repairs: full-year arrays; grouped into 12 monthly sheets.
export async function buildWorkbook(year, trips, repairs) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SMT Transport Management System';
  wb.created = new Date();

  for (let m = 0; m < 12; m++) {
    const mt = trips.filter((t) => new Date(t.date).getMonth() === m).sort((a, b) => new Date(a.date) - new Date(b.date));
    const mr = repairs.filter((r) => new Date(r.date).getMonth() === m).sort((a, b) => new Date(a.date) - new Date(b.date));
    addSheet(wb, `${MONTHS[m]}-${String(year).slice(2)}`, mt, mr);
  }
  return wb;
}
