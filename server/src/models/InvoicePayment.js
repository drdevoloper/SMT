import mongoose from 'mongoose';

// Payments received against an issued invoice — stored separately from invoices and
// from trip accounting. They never change dashboard income (income = party freight of trips).
export const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Trip Advance', 'Adjustment', 'Other'];

const paymentSchema = new mongoose.Schema(
  {
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    date: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: PAYMENT_METHODS, default: 'Bank Transfer' },
    reference: { type: String, trim: true, default: '' },
    notes: { type: String, trim: true, default: '' },
    clientRequestId: { type: String, required: true },  // idempotency key: a retried request cannot pay twice
    isVoided: { type: Boolean, default: false },
    voidedAt: { type: Date, default: null },
    voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    voidReason: { type: String, trim: true, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'invoicepayments' }
);

paymentSchema.index({ clientRequestId: 1 }, { unique: true });

export default mongoose.model('InvoicePayment', paymentSchema);
