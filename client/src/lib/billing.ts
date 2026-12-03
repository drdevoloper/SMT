export interface InvoiceLine {
  _id?: string;
  tripId?: string | null;
  tripDate?: string | null;
  description: string;
  vehicleNo: string; containerNo: string; size: string; weight: string; from: string; to: string;
  rate: number | string; qty?: number | string | null; amount?: number;
}
export interface Charge { _id?: string; label: string; detail?: string; unit?: string; rate?: number | string | null; qty?: number | string | null; amount: number | string }
export interface Totals {
  lines: number; charges: number; discount: number; taxable: number; cgst: number; sgst: number; igst: number;
  taxTotal: number; roundOff: number; total: number; advance: number; balanceDue: number;
}
export interface BillTo { name: string; address: string; gstin: string; stateName: string; phone: string }
export interface Company {
  name: string; tagline: string; addressLines: string[]; phones: string; gstLabel: string; gstin: string; pan: string;
  stateName: string; bank: { accountName?: string; accountNo?: string; ifsc?: string; bankName?: string; branch?: string };
  logoDataUrl: string; signatureDataUrl?: string; stampDataUrl?: string; printSignature?: boolean; signatoryLabel: string; defaultRemarks: string; defaultPaymentTermsDays: number | null;
  defaultPaymentInstructions: string; invoicePrefix: string;
}
export type InvoiceStatus = 'Draft' | 'Issued' | 'Cancelled';
export type DisplayStatus = InvoiceStatus | 'Paid' | 'Partially Paid' | 'Overdue';
export interface Invoice {
  _id: string;
  invoiceNo?: string;
  requestedNo?: string;
  status: InvoiceStatus;
  displayStatus: DisplayStatus;
  invoiceDate: string; movementDate?: string | null; dueDate?: string | null; paymentTermsDays: number;
  partyName: string; billTo: BillTo;
  from: string; to: string; sName: string; refNo: string; remarks: string; paymentInstructions: string;
  lines: InvoiceLine[]; charges: Charge[]; discount: number; advance: number;
  tax: { mode: 'none' | 'cgst_sgst' | 'igst'; rate: number; reverseCharge: boolean };
  roundToRupee: boolean;
  totals: Totals;
  amountPaid: number; balance: number;
  issuedAt?: string; issuedSnapshot?: (Omit<Invoice, 'issuedSnapshot'> & { company: Company }) | null;
  cancelledAt?: string; cancelReason?: string; revisionOf?: string | null; revisedBy?: string | null; version: number;
  createdAt: string; updatedAt: string;
}
export interface Payment {
  _id: string; invoiceId: string; date: string; amount: number; method: string; reference: string; notes: string;
  isVoided: boolean; voidReason?: string; createdAt: string;
}
export interface AuditEntry { _id: string; action: string; username?: string; meta?: Record<string, unknown>; createdAt: string }

export const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Trip Advance', 'Adjustment', 'Other'];

export const STATUS_STYLE: Record<DisplayStatus, string> = {
  Draft: 'bg-white/10 text-[color:var(--text)]',
  Issued: 'bg-sky-500/15 text-sky-300',
  'Partially Paid': 'bg-amber-500/15 text-amber-300',
  Paid: 'bg-emerald-500/15 text-emerald-300',
  Overdue: 'bg-red-500/15 text-red-300',
  Cancelled: 'bg-zinc-500/20 text-zinc-400 line-through',
};

/** Idempotency key so a retried request can never create a second invoice / payment. */
export const requestId = () =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
