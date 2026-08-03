/*
 * Import historical trips from the client's Excel workbooks into MongoDB.
 *
 * Usage:
 *   node src/migrate.js "SMT TRIP 26-27.xlsx"                 # trip register (auto-detected)
 *   node src/migrate.js "d.muniyasame (MAY-JUN26).xlsx" --driver   # driver-statement file
 *   node src/migrate.js file.xlsx --dry                       # parse only, no DB writes
 *
 * Safe to re-run: rows are de-duplicated on (date, vehicleNo, partyName, vehicleFreight).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { connectDB } from './config/db.js';
import Trip from './models/Trip.js';
import Driver from './models/Driver.js';
import User from './models/User.js';

const num = (v) => {
  if (v == null || v === '') return 0;
  if (typeof v === 'object' && 'result' in v) return Number(v.result) || 0;
  const n = Number(String(v).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const str = (v) => (v == null ? '' : String(typeof v === 'object' && 'text' in v ? v.text : v).trim());

// Parse "DD.MM.YY" / "DD.MM.YYYY" / Excel date.
function parseDate(v, fallbackYear) {
  if (v instanceof Date) return v;
  const s = str(v);
  const m = s.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})$/);
  if (m) {
    let [, d, mo, y] = m;
    y = y.length === 2 ? 2000 + parseInt(y) : parseInt(y);
    return new Date(y, parseInt(mo) - 1, parseInt(d));
  }
  return fallbackYear ? new Date(fallbackYear, 0, 1) : null;
}

function tripFromTripRow(row) {
  const c = (i) => row.getCell(i).value;
  const partyFreight = num(c(11)); // K
  const vehicleFreight = num(c(17)); // Q
  const date = parseDate(c(2));
  if (!date || (!partyFreight && !vehicleFreight && !str(c(5)))) return null; // skip blanks
  const stage2 = num(c(19)) || num(c(20)) || num(c(21)) || num(c(18)); // diesel/rs/toll/halting
  return {
    date,
    vehicleNo: str(c(3)).toUpperCase() || 'NA',
    containerNo: str(c(4)).toUpperCase(),
    partyName: str(c(5)) || 'NA',
    from: str(c(6)), to: str(c(7)),
    weight: str(c(8)), size: num(c(9)) || 40, imEx: (str(c(10)).toUpperCase() === 'EX' ? 'EX' : 'IM'),
    partyFreight, advanceReceived: num(c(12)),
    loadingExp: num(c(13)), rBalance: num(c(14)), halting: num(c(15)),
    vehicleFreight, driverHalting: num(c(18)), fuelLitres: num(c(19)), fuelAmount: num(c(20)),
    toll: num(c(21)), vehicleExpense: num(c(23)), otherExpense: num(c(24)),
    driverAdvance: num(c(28)), driverName: str(c(30)),
    kmAfter: num(c(31)), kmBefore: num(c(32)),
    status: stage2 ? 'Completed' : 'Booking',
  };
}

function tripFromDriverRow(row, vehicleNo, driverName) {
  const c = (i) => row.getCell(i).value;
  const date = parseDate(c(2));
  const vehicleFreight = num(c(10)); // J
  if (!date || !vehicleFreight) return null;
  return {
    date, vehicleNo: (vehicleNo || 'NA').toUpperCase(), containerNo: str(c(3)).toUpperCase(),
    partyName: str(c(4)) || 'NA', from: str(c(5)), to: str(c(6)), weight: str(c(7)),
    size: num(c(8)) || 40, imEx: (str(c(9)).toUpperCase() === 'EX' ? 'EX' : 'IM'),
    partyFreight: 0, vehicleFreight, driverHalting: num(c(11)), vehicleExpense: num(c(13)),
    driverAdvance: num(c(15)), driverName: driverName || str(c(17)), status: 'Completed',
  };
}

async function run() {
  const file = process.argv[2];
  const isDriver = process.argv.includes('--driver');
  const dry = process.argv.includes('--dry');
  if (!file) { console.error('Usage: node src/migrate.js <file.xlsx> [--driver] [--dry]'); process.exit(1); }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const parsed = [];

  if (isDriver) {
    const ws = wb.worksheets[0];
    const vehicleNo = str(ws.getCell('G2').value);
    const driverName = str(ws.getCell('G3').value).replace(/^driver\s*;?\s*/i, '');
    ws.eachRow((row, n) => { if (n >= 5) { const t = tripFromDriverRow(row, vehicleNo, driverName); if (t) parsed.push(t); } });
    console.log(`Driver file: ${driverName} / ${vehicleNo} -> ${parsed.length} rows`);
  } else {
    for (const ws of wb.worksheets) {
      const h = str(ws.getCell('A1').value).toUpperCase();
      if (h !== 'S.NO') continue; // skip non-data sheets
      let count = 0;
      ws.eachRow((row, n) => { if (n >= 2) { const t = tripFromTripRow(row); if (t) { parsed.push(t); count++; } } });
      console.log(`Sheet ${ws.name}: ${count} rows`);
    }
  }

  if (dry) { console.log(`\nDRY RUN — ${parsed.length} rows parsed, nothing written.`); console.log(parsed.slice(0, 2)); process.exit(0); }

  await connectDB(process.env.MONGO_URI);
  const admin = await User.findOne({ role: 'admin' });
  let inserted = 0, skipped = 0;
  for (const p of parsed) {
    const dup = await Trip.findOne({
      isDeleted: false, date: p.date, vehicleNo: p.vehicleNo, partyName: p.partyName, vehicleFreight: p.vehicleFreight,
    });
    if (dup) { skipped++; continue; }
    const t = new Trip({ ...p, createdBy: admin?._id, updatedBy: admin?._id });
    await t.save();
    inserted++;
  }
  // Backfill Driver Master from imported trips (one-time; not per-trip auto-create).
  const names = (await Trip.distinct('driverName', { isDeleted: false })).filter(Boolean);
  let drv = 0;
  for (const name of names) {
    const r = await Driver.updateOne(
      { name: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') },
      { $setOnInsert: { name, status: 'Active' } },
      { upsert: true }
    );
    if (r.upsertedCount) drv++;
  }
  console.log(`Backfilled ${drv} drivers into Driver Master.`);
  console.log(`\nDone. Inserted ${inserted}, skipped ${skipped} duplicates.`);
  await mongoose.disconnect();
  process.exit(0);
}

run().catch((e) => { console.error(e); process.exit(1); });
