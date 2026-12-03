/*
 * Recalculate the STORED computed fields of existing trips with the current formulas.
 * Input fields (freight, expenses, advances, names, dates...) are never touched.
 *
 *   node src/scripts/recalc-trips.js          # dry run: report how many trips would change
 *   node src/scripts/recalc-trips.js --apply  # write the new computed values
 *
 * Not required for correctness — the dashboard and the Excel exports already calculate
 * from the input fields — but it keeps the stored profit/expense columns in step.
 * Safe to re-run (idempotent).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import Trip from '../models/Trip.js';
import { computeTrip } from '../utils/calc.js';

const apply = process.argv.includes('--apply');
await connectDB(process.env.MONGO_URI);
const total = await Trip.countDocuments({});
let changed = 0;
const sample = [];
for await (const t of Trip.find({}).lean().cursor()) {
  const c = computeTrip(t);
  const diff = Object.fromEntries(Object.entries(c).filter(([k, v]) => Math.abs((t[k] ?? 0) - v) > 0.005));
  if (!Object.keys(diff).length) continue;
  changed++;
  if (sample.length < 5) sample.push({ id: String(t._id), vehicleNo: t.vehicleNo, before: Object.fromEntries(Object.keys(diff).map((k) => [k, t[k]])), after: diff });
  if (apply) await Trip.updateOne({ _id: t._id }, { $set: c }, { timestamps: false });
}
console.log(`${total} trips checked, ${changed} with outdated computed values.`);
console.log(JSON.stringify(sample, null, 2));
console.log(apply ? 'Computed fields updated.' : 'Dry run — nothing written. Re-run with --apply to update.');
await mongoose.disconnect();
