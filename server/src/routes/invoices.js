import { Router } from 'express';
import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import InvoicePayment from '../models/InvoicePayment.js';
import Trip from '../models/Trip.js';
import Counter from '../models/Counter.js';
import AuditLog from '../models/AuditLog.js';
import { getCompanySettings } from '../models/CompanySettings.js';
import { validate } from '../middleware/validate.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { invoiceSchema, paymentSchema, reasonSchema } from '../utils/validators.js';
import { computeInvoiceTotals, effectiveStatus, balanceOf, dueDateFor, lineFromTrip, formatInvoiceNo, amountInWords } from '../utils/invoiceCalc.js';
import { renderInvoicePdf } from '../utils/invoicePdf.js';
import { fyStartYear } from '../utils/fy.js';
import { tripFilter } from './trips.js';
import { withTransaction } from '../utils/tx.js';
import { ensureInvoiceCounter } from '../utils/numbering.js';
import { audit } from '../utils/audit.js';
import { computeTrip } from '../utils/calc.js';

// Billing is restricted to administrators (server-side, on every endpoint).
const router = Router();
router.use(requireAuth, requireRole('admin'));

const httpError = (status, message) => Object.assign(new Error(message), { status });
const isId = (v) => mongoose.isValidObjectId(v);
const paise = (v) => Math.round((Number(v) || 0) * 100);

function present(inv) {
  const o = typeof inv.toObject === 'function' ? inv.toObject() : inv;
  return { ...o, displayStatus: effectiveStatus(o), balance: o.status === 'Issued' ? balanceOf(o) : 0 };
}

/** Apply validated body fields + server-side totals to a draft document. */
function applyDraft(doc, body) {
  const fields = ['invoiceDate', 'movementDate', 'partyName', 'billTo', 'from', 'to', 'sName', 'refNo', 'remarks', 'paymentInstructions', 'charges', 'tax', 'roundToRupee'];
  for (const k of fields) if (body[k] !== undefined) doc[k] = body[k];
  doc.requestedNo = body.requestedNo || '';
  doc.discount = body.discount ?? 0;
  doc.advance = body.advance ?? 0;
  doc.paymentTermsDays = body.paymentTermsDays ?? 0;
  doc.tax = { mode: body.tax?.mode || 'none', rate: body.tax?.rate ?? 0, reverseCharge: Boolean(body.tax?.reverseCharge) };
  const { lines, charges, totals } = computeInvoiceTotals({ ...body, lines: body.lines || [] });
  doc.lines = lines.map((l) => ({ ...l, qty: l.qty ?? 1, tripId: l.tripId || null }));
  doc.charges = charges;
  doc.totals = totals;
  doc.dueDate = dueDateFor(doc.invoiceDate, doc.paymentTermsDays);
  doc.fyStartYear = fyStartYear(doc.invoiceDate);
}

/** A bill number may belong to only one invoice (issued, cancelled or another draft). */
async function assertNumberFree(no, selfId, session) {
  if (!no) return;
  const other = await Invoice.findOne({ _id: { $ne: selfId }, isDeleted: false, $or: [{ invoiceNo: no }, { status: 'Draft', requestedNo: no }] })
    .session(session).select('invoiceNo status').lean();
  if (other) throw httpError(409, other.status === 'Draft' ? `Bill No ${no} is already used on another draft invoice.` : `Bill No ${no} is already used by invoice ${other.invoiceNo} (${other.status.toLowerCase()}).`);
}

/**
 * Reserve the trips on a draft (trip.invoiceId = invoice) so a trip can never be on two
 * open invoices. Trips removed from the draft are released. Runs inside the transaction.
 */
async function syncTripReservations(inv, session) {
  const ids = [...new Set(inv.lines.map((l) => l.tripId && String(l.tripId)).filter(Boolean))];
  if (ids.length !== inv.lines.filter((l) => l.tripId).length) throw httpError(400, 'The same trip is listed twice on this invoice.');
  for (const id of ids) {
    const r = await Trip.updateOne(
      { _id: id, isDeleted: false, $or: [{ invoiceId: null }, { invoiceId: { $exists: false } }, { invoiceId: inv._id }] },
      { $set: { invoiceId: inv._id } }, { session });
    if (!r.matchedCount) {
      const t = await Trip.findById(id).session(session).select('vehicleNo containerNo date invoiceId isDeleted').lean();
      if (!t || t.isDeleted) throw httpError(400, 'A selected trip no longer exists.');
      throw httpError(409, `Trip ${t.vehicleNo} ${t.containerNo || ''} is already on another invoice.`);
    }
  }
  await Trip.updateMany({ invoiceId: inv._id, _id: { $nin: ids } }, { $set: { invoiceId: null } }, { session });
}

async function releaseTrips(inv, session, { clearBillNo }) {
  if (clearBillNo && inv.invoiceNo) {
    await Trip.updateMany({ invoiceId: inv._id, billNo: inv.invoiceNo }, { $set: { billNo: '' } }, { session });
  }
  await Trip.updateMany({ invoiceId: inv._id }, { $set: { invoiceId: null } }, { session });
}

/**
 * Next bill number. Continues the workbook's "Bill No" series: the counter starts after the
 * highest numeric bill number found on trips or invoices (or the number set in Settings).
 * Numbers already used by a trip (typed manually) or an invoice are skipped.
 * The counter is created beforehand by ensureInvoiceCounter(); concurrent $inc inside
 * transactions conflict and are retried by MongoDB, so two invoices never share a number
 * (and the unique index on invoiceNo is the final guard).
 */
export async function nextInvoiceNumber(prefix, session) {
  for (let i = 0; i < 200; i++) {
    const c = await Counter.findOneAndUpdate({ _id: 'invoice' }, { $inc: { seq: 1 } }, { new: true, session });
    const no = formatInvoiceNo(prefix, c.seq);
    const clash = await Invoice.exists({ $or: [{ invoiceNo: no }, { status: 'Draft', isDeleted: false, requestedNo: no }] }).session(session)
      || await Trip.exists({ billNo: no, isDeleted: false }).session(session);
    if (!clash) return { invoiceNo: no, invoiceSeq: c.seq };
  }
  throw httpError(409, 'Could not find a free invoice number — check the next number in Settings.');
}

function snapshotOf(inv, company) {
  const o = typeof inv.toObject === 'function' ? inv.toObject() : inv;
  const { _id, createdAt, updatedAt, __v, updatedBy, ...companyClean } = company;
  return {
    invoiceNo: o.invoiceNo, invoiceDate: o.invoiceDate, movementDate: o.movementDate, dueDate: o.dueDate, paymentTermsDays: o.paymentTermsDays,
    partyName: o.partyName, billTo: o.billTo, from: o.from, to: o.to, sName: o.sName, refNo: o.refNo,
    remarks: o.remarks, paymentInstructions: o.paymentInstructions, lines: o.lines, charges: o.charges,
    discount: o.discount, advance: o.advance, tax: o.tax, roundToRupee: o.roundToRupee, totals: o.totals,
    amountInWords: amountInWords(o.totals?.total), company: companyClean, issuedAt: o.issuedAt,
  };
}

/* ------------------------------------------------------------------ list ---- */
router.get('/', async (req, res, next) => {
  try {
    const q = { isDeleted: false };
    if (req.query.fy) q.fyStartYear = parseInt(req.query.fy);
    if (req.query.party) q.partyName = new RegExp(String(req.query.party).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    let items = (await Invoice.find(q).sort({ invoiceDate: -1, createdAt: -1 }).select('-issuedSnapshot').lean()).map(present);
    if (req.query.q) {
      const s = String(req.query.q).toLowerCase();
      items = items.filter((i) => [i.invoiceNo, i.requestedNo, i.billTo?.name, i.partyName, ...(i.lines || []).flatMap((l) => [l.vehicleNo, l.containerNo])]
        .some((v) => String(v || '').toLowerCase().includes(s)));
    }
    if (req.query.status) items = items.filter((i) => i.displayStatus === req.query.status || i.status === req.query.status);
    const summary = items.filter((i) => i.status === 'Issued').reduce((a, i) => ({
      billed: a.billed + (i.totals?.total || 0), paid: a.paid + (i.amountPaid || 0) + (i.totals?.advance || 0), outstanding: a.outstanding + i.balance,
    }), { billed: 0, paid: 0, outstanding: 0 });
    res.json({ items, summary });
  } catch (e) { next(e); }
});

/* ------------------------------------------------- trips that can be billed ---- */
router.get('/eligible-trips', async (req, res, next) => {
  try {
    const filter = { ...tripFilter({ fy: req.query.fy || '', partyExact: req.query.party || '' }), status: { $ne: 'Cancelled' } };
    if (!req.query.fy) delete filter.date;
    const own = isId(req.query.invoiceId) ? new mongoose.Types.ObjectId(String(req.query.invoiceId)) : null;
    filter.$and = [{ $or: [{ invoiceId: null }, { invoiceId: { $exists: false } }, ...(own ? [{ invoiceId: own }] : [])] }];
    // Trips already on another invoice are excluded above. Trips with a typed Bill No are listed:
    // that bill no becomes the invoice number.
    const trips = await Trip.find(filter).sort({ date: -1 }).limit(300).lean();
    res.json({ trips: trips.map((t) => ({ ...t, ...computeTrip(t) })) });
  } catch (e) { next(e); }
});

/* ------------------------------------------------------------------ read ---- */
router.get('/:id', async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const inv = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).lean();
    if (!inv) throw httpError(404, 'Invoice not found');
    const [payments, history] = await Promise.all([
      InvoicePayment.find({ invoiceId: inv._id }).sort({ date: 1, createdAt: 1 }).lean(),
      AuditLog.find({ entity: 'Invoice', entityId: String(inv._id) }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    res.json({ invoice: present(inv), payments, history });
  } catch (e) { next(e); }
});

/* ---------------------------------------------------------- create draft ---- */
router.post('/', validate(invoiceSchema), async (req, res, next) => {
  try {
    if (req.body.clientRequestId) {
      const dup = await Invoice.findOne({ clientRequestId: req.body.clientRequestId });
      if (dup) return res.status(200).json({ invoice: present(dup), duplicate: true });
    }
    const inv = await withTransaction(async (session) => {
      const doc = new Invoice({ status: 'Draft', clientRequestId: req.body.clientRequestId, createdBy: req.user.id, updatedBy: req.user.id });
      applyDraft(doc, req.body);
      await assertNumberFree(doc.requestedNo, doc._id, session);
      await doc.save({ session });
      await syncTripReservations(doc, session);
      return doc;
    });
    await audit(req, 'CREATE_INVOICE', 'Invoice', inv._id, { total: inv.totals.total, trips: inv.lines.filter((l) => l.tripId).length });
    res.status(201).json({ invoice: present(inv) });
  } catch (e) {
    if (e.code === 11000 && req.body.clientRequestId) {
      const dup = await Invoice.findOne({ clientRequestId: req.body.clientRequestId });
      if (dup) return res.status(200).json({ invoice: present(dup), duplicate: true });
    }
    next(e);
  }
});

/* ----------------------------------------------------------- edit draft ---- */
router.put('/:id', validate(invoiceSchema), async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const inv = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Draft') throw httpError(409, 'Issued invoices cannot be edited. Use "Revise" (cancel & re-issue) instead.');
      applyDraft(doc, req.body);
      await assertNumberFree(doc.requestedNo, doc._id, session);
      doc.updatedBy = req.user.id;
      await doc.save({ session });
      await syncTripReservations(doc, session);
      return doc;
    });
    await audit(req, 'UPDATE_INVOICE', 'Invoice', inv._id, { total: inv.totals.total });
    res.json({ invoice: present(inv) });
  } catch (e) { next(e); }
});

/* ------------------------------------------------------------------ issue ---- */
router.post('/:id/issue', async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    await ensureInvoiceCounter();
    const inv = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Draft') throw httpError(409, `Invoice is already ${doc.status.toLowerCase()}.`);
      if (!doc.billTo?.name) throw httpError(400, 'Enter the customer name (Bill To) before issuing.');
      if (!doc.lines.length) throw httpError(400, 'Add at least one line before issuing.');
      if (!(doc.totals?.total > 0)) throw httpError(400, 'Invoice total must be more than zero.');
      const company = await getCompanySettings(session);
      if (!company.name) throw httpError(400, 'Fill in the company details under Settings → Invoice details before issuing.');
      // Recalculate on the server one last time (never trust stored client numbers).
      const { lines, charges, totals } = computeInvoiceTotals(doc.toObject());
      doc.lines = lines; doc.charges = charges; doc.totals = totals;
      let invoiceNo, invoiceSeq;
      if (doc.requestedNo) {
        // The bill no from the trip / typed on the draft becomes the invoice number.
        await assertNumberFree(doc.requestedNo, doc._id, session);
        invoiceNo = doc.requestedNo;
        const digits = /(\d+)$/.exec(invoiceNo);
        invoiceSeq = digits ? Number(digits[1]) : undefined;
        // Keep the automatic series ahead of manually chosen numbers.
        if (invoiceSeq) await Counter.updateOne({ _id: 'invoice' }, { $max: { seq: invoiceSeq } }, { session, upsert: true });
      } else {
        ({ invoiceNo, invoiceSeq } = await nextInvoiceNumber(company.invoicePrefix, session));
      }
      doc.invoiceNo = invoiceNo;
      doc.invoiceSeq = invoiceSeq;
      doc.status = 'Issued';
      doc.issuedAt = new Date();
      doc.issuedBy = req.user.id;
      doc.updatedBy = req.user.id;
      doc.issuedSnapshot = snapshotOf(doc, company);
      await doc.save({ session });
      // Write the bill number into the trips' "Bill No" column (as in the workbook).
      await Trip.updateMany({ invoiceId: doc._id }, { $set: { billNo: invoiceNo } }, { session });
      return doc;
    });
    await audit(req, 'ISSUE_INVOICE', 'Invoice', inv._id, { invoiceNo: inv.invoiceNo, total: inv.totals.total });
    res.json({ invoice: present(inv) });
  } catch (e) { next(e); }
});

/* ----------------------------------------------------------------- cancel ---- */
router.post('/:id/cancel', validate(reasonSchema), async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const inv = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Issued') throw httpError(409, doc.status === 'Draft' ? 'Drafts are deleted, not cancelled.' : 'Invoice is already cancelled.');
      if (paise(doc.amountPaid) > 0) throw httpError(409, 'This invoice has payments. Void the payments first (or issue a credit note outside the CRM).');
      doc.status = 'Cancelled';
      doc.cancelledAt = new Date();
      doc.cancelledBy = req.user.id;
      doc.cancelReason = req.body.reason;
      doc.updatedBy = req.user.id;
      await doc.save({ session });
      await releaseTrips(doc, session, { clearBillNo: true });
      return doc;
    });
    await audit(req, 'CANCEL_INVOICE', 'Invoice', inv._id, { invoiceNo: inv.invoiceNo, reason: req.body.reason });
    res.json({ invoice: present(inv) });
  } catch (e) { next(e); }
});

/* -------------------------------------- revise = cancel + new draft copy ---- */
router.post('/:id/revise', validate(reasonSchema), async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const { oldInv, draft } = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Issued') throw httpError(409, 'Only issued invoices can be revised.');
      if (paise(doc.amountPaid) > 0) throw httpError(409, 'This invoice has payments. Void them before revising.');
      const src = doc.toObject();
      const nd = new Invoice({
        status: 'Draft', invoiceDate: src.invoiceDate, movementDate: src.movementDate, advance: src.advance, paymentTermsDays: src.paymentTermsDays, partyName: src.partyName,
        billTo: src.billTo, from: src.from, to: src.to, sName: src.sName, refNo: src.refNo, remarks: src.remarks,
        paymentInstructions: src.paymentInstructions, lines: src.lines.map(({ _id, ...l }) => l),
        charges: src.charges.map(({ _id, ...c }) => c), discount: src.discount, tax: src.tax, roundToRupee: src.roundToRupee,
        totals: src.totals, dueDate: src.dueDate, fyStartYear: src.fyStartYear,
        revisionOf: doc._id, version: (src.version || 1) + 1, createdBy: req.user.id, updatedBy: req.user.id,
      });
      await nd.save({ session });
      await Trip.updateMany({ invoiceId: doc._id, billNo: doc.invoiceNo }, { $set: { billNo: '' } }, { session });
      await Trip.updateMany({ invoiceId: doc._id }, { $set: { invoiceId: nd._id } }, { session });
      doc.status = 'Cancelled';
      doc.cancelledAt = new Date();
      doc.cancelledBy = req.user.id;
      doc.cancelReason = `Revised: ${req.body.reason}`;
      doc.revisedBy = nd._id;
      doc.updatedBy = req.user.id;
      await doc.save({ session });
      return { oldInv: doc, draft: nd };
    });
    await audit(req, 'REVISE_INVOICE', 'Invoice', oldInv._id, { invoiceNo: oldInv.invoiceNo, newDraft: String(draft._id), reason: req.body.reason });
    await audit(req, 'CREATE_INVOICE', 'Invoice', draft._id, { revisionOf: oldInv.invoiceNo });
    res.json({ invoice: present(draft), cancelled: present(oldInv) });
  } catch (e) { next(e); }
});

/* ---------------------------------------------------------- delete draft ---- */
router.delete('/:id', async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const inv = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Draft') throw httpError(409, 'Only drafts can be deleted. Issued invoices are cancelled instead.');
      doc.isDeleted = true;
      doc.updatedBy = req.user.id;
      await doc.save({ session });
      await releaseTrips(doc, session, { clearBillNo: false });
      return doc;
    });
    await audit(req, 'DELETE_INVOICE_DRAFT', 'Invoice', inv._id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/* -------------------------------------------------------------- payments ---- */
router.post('/:id/payments', validate(paymentSchema), async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const existing = await InvoicePayment.findOne({ clientRequestId: req.body.clientRequestId }).lean();
    if (existing) {
      if (String(existing.invoiceId) !== req.params.id) throw httpError(409, 'Duplicate payment request id.');
      const inv = await Invoice.findById(req.params.id).lean();
      return res.status(200).json({ payment: existing, invoice: present(inv), duplicate: true });
    }
    const { payment, inv } = await withTransaction(async (session) => {
      const doc = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).session(session);
      if (!doc) throw httpError(404, 'Invoice not found');
      if (doc.status !== 'Issued') throw httpError(409, 'Payments can only be recorded on issued invoices.');
      const amountP = paise(req.body.amount);
      const balanceP = paise(doc.totals.total) - paise(doc.totals.advance) - paise(doc.amountPaid);
      if (amountP > balanceP) throw httpError(400, `Amount is more than the outstanding balance (₹${(balanceP / 100).toFixed(2)}).`);
      const [p] = await InvoicePayment.create([{ ...req.body, amount: amountP / 100, invoiceId: doc._id, createdBy: req.user.id }], { session });
      // Compare-and-set so two simultaneous payments cannot both pass the balance check.
      const upd = await Invoice.updateOne({ _id: doc._id, amountPaid: doc.amountPaid, status: 'Issued' },
        { $set: { amountPaid: (paise(doc.amountPaid) + amountP) / 100, updatedBy: req.user.id } }, { session });
      if (!upd.modifiedCount) throw httpError(409, 'The invoice changed while saving the payment. Please try again.');
      return { payment: p, inv: await Invoice.findById(doc._id).session(session).lean() };
    });
    await audit(req, 'ADD_PAYMENT', 'Invoice', inv._id, { invoiceNo: inv.invoiceNo, amount: payment.amount, method: payment.method, reference: payment.reference });
    res.status(201).json({ payment, invoice: present(inv) });
  } catch (e) {
    if (e.code === 11000 && req.body?.clientRequestId) {
      const p = await InvoicePayment.findOne({ clientRequestId: req.body.clientRequestId }).lean();
      if (p) return res.status(200).json({ payment: p, invoice: present(await Invoice.findById(p.invoiceId).lean()), duplicate: true });
    }
    next(e);
  }
});

router.post('/:id/payments/:pid/void', validate(reasonSchema), async (req, res, next) => {
  try {
    if (!isId(req.params.id) || !isId(req.params.pid)) throw httpError(404, 'Payment not found');
    const { payment, inv } = await withTransaction(async (session) => {
      const p = await InvoicePayment.findOne({ _id: req.params.pid, invoiceId: req.params.id }).session(session);
      if (!p) throw httpError(404, 'Payment not found');
      if (p.isVoided) throw httpError(409, 'Payment is already voided.');
      const doc = await Invoice.findById(req.params.id).session(session);
      p.isVoided = true; p.voidedAt = new Date(); p.voidedBy = req.user.id; p.voidReason = req.body.reason;
      await p.save({ session });
      const upd = await Invoice.updateOne({ _id: doc._id, amountPaid: doc.amountPaid },
        { $set: { amountPaid: Math.max(0, paise(doc.amountPaid) - paise(p.amount)) / 100, updatedBy: req.user.id } }, { session });
      if (!upd.modifiedCount) throw httpError(409, 'The invoice changed while voiding. Please try again.');
      return { payment: p, inv: await Invoice.findById(doc._id).session(session).lean() };
    });
    await audit(req, 'VOID_PAYMENT', 'Invoice', inv._id, { invoiceNo: inv.invoiceNo, amount: payment.amount, reason: req.body.reason });
    res.json({ payment, invoice: present(inv) });
  } catch (e) { next(e); }
});

/* -------------------------------------------------------------------- PDF ---- */
router.get('/:id/pdf', async (req, res, next) => {
  try {
    if (!isId(req.params.id)) throw httpError(404, 'Invoice not found');
    const inv = await Invoice.findOne({ _id: req.params.id, isDeleted: false }).lean();
    if (!inv) throw httpError(404, 'Invoice not found');
    let docData;
    if (inv.issuedSnapshot) {
      // Issued / cancelled: rebuilt from the frozen snapshot -> identical PDF every time.
      docData = { ...inv.issuedSnapshot, watermark: inv.status === 'Cancelled' ? 'CANCELLED' : '' };
    } else {
      const company = await getCompanySettings();
      const { lines, charges, totals } = computeInvoiceTotals(inv);
      docData = { ...inv, lines, charges, totals, company, invoiceNo: inv.requestedNo || '', watermark: 'DRAFT' };
    }
    const buf = await renderInvoicePdf(docData);
    const name = `Invoice ${inv.invoiceNo || 'DRAFT'}${inv.billTo?.name ? ' - ' + inv.billTo.name : ''}.pdf`.replace(/[\\/:*?"<>|]/g, ' ');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${name.replace(/[^\x20-\x7E]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  } catch (e) { next(e); }
});

export default router;
