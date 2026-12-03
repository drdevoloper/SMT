import Counter from '../models/Counter.js';
import Trip from '../models/Trip.js';
import Invoice from '../models/Invoice.js';

/** Highest numeric bill number already used on trips (workbook "Bill No") or invoices. */
export async function highestBillNo(session = null) {
  const [tripMax] = await Trip.aggregate([
    { $match: { billNo: { $regex: /^\d{1,9}$/ } } },
    { $group: { _id: null, max: { $max: { $toLong: '$billNo' } } } },
  ]).session(session);
  const [invMax] = await Invoice.aggregate([{ $group: { _id: null, max: { $max: '$invoiceSeq' } } }]).session(session);
  return Math.max(Number(tripMax?.max) || 0, Number(invMax?.max) || 0);
}

/** Number the next issued invoice will (most likely) get — for display only. */
export async function nextInvoiceNumberPreview() {
  const c = await Counter.findById('invoice').lean();
  return (c ? c.seq : await highestBillNo()) + 1;
}

/**
 * Create the "invoice" counter once, starting after the highest bill number already used.
 * Runs OUTSIDE the issuing transaction (a duplicate-key race inside a transaction would abort it).
 */
export async function ensureInvoiceCounter() {
  if (await Counter.exists({ _id: 'invoice' })) return;
  const base = await highestBillNo();
  try {
    await Counter.updateOne({ _id: 'invoice' }, { $setOnInsert: { seq: base } }, { upsert: true });
  } catch (e) {
    if (e.code !== 11000) throw e; // another request created it first — fine
  }
}
