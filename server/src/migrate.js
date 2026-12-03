/*
 * Import historical trips from the client's SMT TRIP workbook into MongoDB — safely.
 *
 *   node src/migrate.js "SMT TRIP 26-27.xlsx" --dry      # parse only, print what would happen (no DB)
 *   node src/migrate.js "SMT TRIP 26-27.xlsx" --verify   # READ-ONLY: compare workbook rows with the DB
 *   node src/migrate.js "SMT TRIP 26-27.xlsx"            # insert rows that are not in the DB yet
 *   node src/migrate.js "d.muniyasame (MAY-JUN26).xlsx" --driver [--dry]
 *
 * - Columns are located by HEADER NAME, so both workbook layouts work:
 *   APR..SEP (no "Bill No", 34/35 columns) and OCT onwards ("Bill No" in column C, 36 columns).
 *   (The previous importer used fixed positions and mis-read every OCT/NOV row.)
 * - Never updates or deletes existing trips. Re-running is safe: a row is skipped when a
 *   trip with the same calendar day + vehicle + party + vehicle freight (or bill no) exists.
 * - Typed values in formula columns (Driver pata, Balance, driver exp) are kept as overrides
 *   so the CRM reproduces the workbook exactly.
 * - Rows without a date are reported and skipped — no dates are invented.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { connectDB } from './config/db.js';
import Trip from './models/Trip.js';
import User from './models/User.js';
import { computeTrip } from './utils/calc.js';
import { istMidnight } from './utils/fy.js';

const isFormula = (v) => v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v);
const str = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('').trim();
    if ('text' in v) return String(v.text).trim();
    if ('result' in v) return String(v.result ?? '').trim();
  }
  return String(v).trim();
};
/** Number, or null for blank. Formula cells return null (they are recalculated by the CRM). */
const num = (v) => {
  if (v == null || v === '' || isFormula(v)) return null;
  const n = Number(String(typeof v === 'object' && 'result' in v ? v.result : v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};
/** A value typed into a formula column (e.g. Driver pata = 0) — kept as an override. */
const typed = (v) => (isFormula(v) ? null : num(v));

// "02.10.26", "2.11.26", "29..06.26", "01/04/2026", or a real Excel date -> UTC midnight of that day.
export function parseDate(v) {
  if (v instanceof Date) return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  const m = str(v).match(/^(\d{1,2})[.\/-]+(\d{1,2})[.\/-]+(\d{2,4})$/);
  if (!m) return null;
  let [, d, mo, y] = m;
  y = y.length === 2 ? 2000 + parseInt(y) : parseInt(y);
  const dt = new Date(Date.UTC(y, parseInt(mo) - 1, parseInt(d)));
  return dt.getUTCDate() === parseInt(d) ? dt : null;
}

/** Map header text -> column numbers (duplicates such as FERIGHT keep their order). */
export function headerIndex(ws) {
  const idx = {};
  ws.getRow(1).eachCell((cell, col) => {
    const h = str(cell.value).replace(/\s+/g, ' ').trim().toUpperCase();
    if (h) (idx[h] ||= []).push(col);
  });
  return idx;
}

export function tripFromRegisterRow(row, idx) {
  const col = (h, k = 0) => idx[h]?.[k];
  const v = (h, k = 0) => (col(h, k) ? row.getCell(col(h, k)).value : null);
  const t = {
    date: parseDate(v('DATE')),
    billNo: str(v('BILL NO')),
    vehicleNo: str(v('VEHICLE NO')).toUpperCase(),
    containerNo: str(v('CONDAINER NO')).toUpperCase(),
    partyName: str(v('PARTY NAME')),
    from: str(v('FROM')), to: str(v('TO')),
    weight: str(v('M.TON')), size: num(v('SIZE')),
    imEx: ['IM', 'EX'].includes(str(v('IM/EX')).toUpperCase()) ? str(v('IM/EX')).toUpperCase() : '',
    partyFreight: num(v('FERIGHT', 0)), advanceReceived: num(v('ADVANCE')), loadingExp: num(v('EXP')),
    rBalance: num(v('R.BALANCE')), halting: num(v('HALTING')),
    vehicleFreight: num(v('FERIGHT', 1)), driverHalting: num(v('D.HALTING')), fuelLitres: num(v('D .LITER')),
    fuelAmount: num(v('RS')), toll: num(v('TOLL EXP')),
    driverBataOverride: typed(v('DRIVER PATA')),
    vehicleExpense: num(v('V.EXP')), otherExpense: num(v('OTHER EXP')),
    // 'BALANCE' (Q, party), 'Balance' (AA, vehicle), 'balance' (AD, driver) share one key in idx.
    vehicleBalanceOverride: typed(v('BALANCE', 1)),
    driverExpOverride: typed(v('DRIVER EXP')),
    driverAdvance: num(v('DRIVER ADVANCE')), driverName: str(v('D.NAME')),
    kmAfter: num(v('AFTER K.M')), kmBefore: num(v('BEFOUR.K.M')),
  };
  const hasContent = t.vehicleNo || t.partyName || t.partyFreight || t.vehicleFreight || t.driverName;
  if (!hasContent) return null;
  const stage2 = t.fuelAmount || t.toll || t.fuelLitres || t.driverHalting || t.vehicleExpense;
  t.status = stage2 ? 'Completed' : 'Booking';
  return t;
}

// Column positions of the original driver-statement file (as read by the previous importer):
// S.NO, DATE, condainer no, PARTY NAME, FROM, TO, M.TON, SIZE, IM/EX, FERIGHT(J), D.HALTING, Driver pata, v.exp, driver exp, advance, balance, D.name
function tripFromDriverRow(row, vehicleNo, driverName) {
  const c = (i) => row.getCell(i).value;
  const date = parseDate(c(2));
  const vehicleFreight = num(c(10)); // J FERIGHT (vehicle)
  if (!date || !vehicleFreight) return null;
  return {
    date, vehicleNo: (vehicleNo || '').toUpperCase(), containerNo: str(c(3)).toUpperCase(),
    partyName: str(c(4)), from: str(c(5)), to: str(c(6)), weight: str(c(7)), size: num(c(8)),
    imEx: str(c(9)).toUpperCase() === 'EX' ? 'EX' : 'IM',
    vehicleFreight, driverHalting: num(c(11)), driverBataOverride: typed(c(12)), vehicleExpense: num(c(13)),
    driverAdvance: num(c(15)), driverName: driverName || str(c(17)), status: 'Completed',
  };
}

// Same calendar day whether stored at UTC midnight (form) or IST midnight (old importer on an IST PC).
function dayRange(d) {
  return { $gte: istMidnight(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), $lte: d };
}
const sameVehicle = (v) => new RegExp('^' + v.replace(/\s+/g, '').split('').map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*') + '$', 'i');

async function findExisting(p) {
  const q = { isDeleted: false, date: dayRange(p.date) };
  if (p.vehicleNo) q.vehicleNo = sameVehicle(p.vehicleNo);
  const candidates = await Trip.find(q).lean();
  return candidates.find((c) =>
    (p.billNo && c.billNo && String(c.billNo) === String(p.billNo)) ||
    ((c.partyName || '').trim().toLowerCase() === (p.partyName || '').trim().toLowerCase() || ['', 'na'].includes((c.partyName || '').toLowerCase())) &&
      Math.abs((c.vehicleFreight || 0) - (p.vehicleFreight || 0)) < 0.01);
}

async function run() {
  const file = process.argv[2];
  const isDriver = process.argv.includes('--driver');
  const dry = process.argv.includes('--dry');
  const verify = process.argv.includes('--verify');
  if (!file) { console.error('Usage: node src/migrate.js <file.xlsx> [--driver] [--dry | --verify]'); process.exit(1); }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const parsed = [];
  const skippedNoDate = [];

  if (isDriver) {
    const ws = wb.worksheets[0];
    const vehicleNo = str(ws.getCell('G2').value);
    const driverName = str(ws.getCell('G3').value).replace(/^driver\s*;?\s*/i, '');
    ws.eachRow((row, n) => { if (n >= 5) { const t = tripFromDriverRow(row, vehicleNo, driverName); if (t) parsed.push({ ...t, _src: `${ws.name}!${n}` }); } });
    console.log(`Driver file: ${driverName} / ${vehicleNo} -> ${parsed.length} rows`);
  } else {
    for (const ws of wb.worksheets) {
      if (str(ws.getCell('A1').value).toUpperCase() !== 'S.NO') continue;
      const idx = headerIndex(ws);
      let count = 0;
      ws.eachRow((row, n) => {
        if (n < 2) return;
        const t = tripFromRegisterRow(row, idx);
        if (!t) return;
        if (!t.date) { skippedNoDate.push(`${ws.name}!row ${n} (${t.vehicleNo || '-'} ${t.partyName || ''} ${t.to || ''})`); return; }
        if (!t.vehicleNo) { skippedNoDate.push(`${ws.name}!row ${n} has no vehicle number`); return; }
        parsed.push({ ...t, _src: `${ws.name}!${n}` }); count++;
      });
      console.log(`Sheet ${ws.name}: ${count} rows (${idx['BILL NO'] ? 'with' : 'without'} Bill No column)`);
    }
  }
  if (skippedNoDate.length) console.log(`\nSkipped (no valid date / vehicle — not invented):\n  ${skippedNoDate.join('\n  ')}`);

  if (dry) {
    console.log(`\nDRY RUN — ${parsed.length} rows parsed, nothing written.`);
    console.log(parsed.slice(0, 2).map((p) => ({ ...p, computed: computeTrip(p) })));
    process.exit(0);
  }

  await connectDB(process.env.MONGO_URI);

  if (verify) {
    let found = 0; const missing = []; const diffs = [];
    for (const p of parsed) {
      const ex = await findExisting(p);
      if (!ex) { missing.push(p._src); continue; }
      found++;
      const a = computeTrip(p), b = computeTrip(ex);
      for (const k of ['partyBalance', 'tripExpense', 'driverBalance']) if (Math.abs(a[k] - b[k]) > 0.01) diffs.push(`${p._src} ${k}: workbook ${a[k]} vs CRM ${b[k]}`);
    }
    console.log(`\nVERIFY (read-only): ${found}/${parsed.length} workbook rows found in the database.`);
    if (missing.length) console.log(`Not found (${missing.length}):\n  ${missing.join('\n  ')}`);
    if (diffs.length) console.log(`Different values (${diffs.length}):\n  ${diffs.join('\n  ')}`);
    const suspicious = await Trip.countDocuments({ isDeleted: false, vehicleNo: /^\d{3,6}$/ });
    if (suspicious) console.log(`\nWARNING: ${suspicious} trips have a purely numeric vehicle number — likely OCT/NOV rows read by the old importer (bill no in the vehicle column). Review them before re-importing.`);
    await mongoose.disconnect();
    process.exit(0);
  }

  const admin = await User.findOne({ role: 'admin' });
  let inserted = 0, skipped = 0;
  for (const { _src, ...p } of parsed) {
    if (await findExisting(p)) { skipped++; continue; }
    const t = new Trip({ ...p, createdBy: admin?._id, updatedBy: admin?._id });
    await t.save();
    inserted++;
  }
  console.log(`\nDone. Inserted ${inserted}, skipped ${skipped} already present.`);
  await mongoose.disconnect();
  process.exit(0);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run().catch((e) => { console.error(e); process.exit(1); });
}
