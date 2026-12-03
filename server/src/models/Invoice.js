import mongoose from 'mongoose';

// Customer invoice. The database record is the source of truth; PDFs are rendered from it.
//
// Lifecycle (stored `status`):
//   Draft      – freely editable; trips on it are reserved (trip.invoiceId) so they cannot be billed twice
//   Issued     – locked; a number is assigned and `issuedSnapshot` freezes everything printed on the PDF
//   Cancelled  – kept for history (reason + who/when); its trips are released for re-billing
// Payment state (Issued only) is derived — see utils/invoiceCalc.js#effectiveStatus:
//   Paid / Partially Paid / Overdue / Issued
const lineSchema = new mongoose.Schema(
  {
    tripId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', default: null },
    tripDate: { type: Date, default: null },
    description: { type: String, trim: true, default: '' },
    vehicleNo: { type: String, trim: true, default: '' },
    containerNo: { type: String, trim: true, default: '' },
    size: { type: String, trim: true, default: '' },
    weight: { type: String, trim: true, default: '' },
    from: { type: String, trim: true, default: '' },
    to: { type: String, trim: true, default: '' },
    rate: { type: Number, default: 0 },
    qty: { type: Number, default: 1 },
    amount: { type: Number, default: 0 },        // rate × qty (server-calculated)
  },
  { _id: true }
);

// Extra rows printed inside the item table, e.g. Halting | 25.11.2026 – 01.12.2026 | 3500 /day | 3500 X 7 | 24500
const chargeSchema = new mongoose.Schema({
  label: { type: String, trim: true, default: '' },   // Vehicle No column  (e.g. "Halting")
  detail: { type: String, trim: true, default: '' },  // Container No column (e.g. date range / place)
  unit: { type: String, trim: true, default: '' },    // e.g. "day" -> Weight column shows "3500 /day"
  rate: { type: Number, default: null },              // when set: amount = rate × qty
  qty: { type: Number, default: null },
  amount: { type: Number, default: 0 },
}, { _id: true });

const totalsSchema = new mongoose.Schema(
  {
    lines: { type: Number, default: 0 },
    charges: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxable: { type: Number, default: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    roundOff: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },      // already received, printed as "Advance (-)"
    balanceDue: { type: Number, default: 0 },   // total − advance (printed BALANCE AMOUNT)
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNo: { type: String, default: undefined },   // final number, set when issued (unique)
    requestedNo: { type: String, trim: true, default: '' }, // bill no chosen on the draft (from the trip's Bill No or typed); '' = next in series
    invoiceSeq: { type: Number, default: undefined },
    status: { type: String, enum: ['Draft', 'Issued', 'Cancelled'], default: 'Draft', index: true },
    invoiceDate: { type: Date, required: true, index: true },
    movementDate: { type: Date, default: null },     // MOVEMENT DATE on the bill
    paymentTermsDays: { type: Number, default: 0 },
    dueDate: { type: Date, default: null },
    fyStartYear: { type: Number, index: true },

    partyName: { type: String, trim: true, default: '', index: true },  // party on the trips
    billTo: {
      name: { type: String, trim: true, default: '' },
      address: { type: String, trim: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      stateName: { type: String, trim: true, default: '' },
      phone: { type: String, trim: true, default: '' },
    },
    from: { type: String, trim: true, default: '' },
    to: { type: String, trim: true, default: '' },
    sName: { type: String, trim: true, default: '' },
    refNo: { type: String, trim: true, default: '' },
    remarks: { type: String, trim: true, default: '' },
    paymentInstructions: { type: String, trim: true, default: '' },

    lines: { type: [lineSchema], default: [] },
    charges: { type: [chargeSchema], default: [] },
    discount: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },          // advance received (auto from trips, editable)
    tax: {
      mode: { type: String, enum: ['none', 'cgst_sgst', 'igst'], default: 'none' },
      rate: { type: Number, default: 0 },          // total GST % (e.g. 5 or 12)
      reverseCharge: { type: Boolean, default: false },
    },
    roundToRupee: { type: Boolean, default: true },
    totals: { type: totalsSchema, default: () => ({}) },

    amountPaid: { type: Number, default: 0 },      // sum of non-voided payments (kept in step inside a transaction)

    issuedAt: { type: Date, default: null },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    issuedSnapshot: { type: mongoose.Schema.Types.Mixed, default: null }, // exactly what was issued (incl. company details)
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelReason: { type: String, trim: true, default: '' },
    revisionOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    revisedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    version: { type: Number, default: 1 },

    clientRequestId: { type: String, default: undefined }, // idempotency key for "create"
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'invoices', optimisticConcurrency: true }
);

// Unique invoice numbers (only documents that have one — drafts don't).
invoiceSchema.index({ invoiceNo: 1 }, { unique: true, partialFilterExpression: { invoiceNo: { $type: 'string' } } });
invoiceSchema.index({ clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } });
invoiceSchema.index({ 'lines.tripId': 1 });
invoiceSchema.index({ fyStartYear: 1, invoiceDate: -1 });

export default mongoose.model('Invoice', invoiceSchema);
