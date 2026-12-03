import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().min(3).max(50),
  password: z.string().min(6).max(128),
});

export const createUserSchema = z.object({
  name: z.string().min(2).max(80),
  username: z.string().min(3).max(50),
  password: z.string().min(8).max(128),
  role: z.enum(['admin', 'staff']).default('staff'),
});

// ---- Numeric input handling ----------------------------------------------
// Form inputs arrive as strings while the user edits. Rules:
//   undefined          -> field not sent (left untouched on update)
//   '' / null          -> null (genuinely blank optional field)
//   '1,23,456.50'      -> 123456.5
//   'abc', NaN, ±Inf   -> rejected with a 400 (never stored)
const toNum = (v) => {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v === 'string') {
    const s = v.trim().replace(/,/g, '');
    return s === '' ? null : Number(s);
  }
  return v;
};
const LIMIT = 1e10;
const amount = z.preprocess(toNum, z.number({ invalid_type_error: 'Must be a number' }).finite().min(-LIMIT).max(LIMIT).nullable().optional());
const STATUS = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];
const text = (max) => z.string().trim().max(max).optional();

const tripFields = {
  date: z.coerce.date(),
  billNo: text(20),
  vehicleNo: z.string().trim().min(1, 'Vehicle number is required').max(20),
  driverName: text(60),
  containerNo: text(30),
  partyName: text(80),
  from: text(60),
  to: text(60),
  weight: text(20),
  size: amount,
  imEx: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(['IM', 'EX', '']).optional()),
  remarks: z.string().max(500).optional(),
  // party
  partyFreight: amount, advanceReceived: amount, loadingExp: amount, unloadingExp: amount, rBalance: amount, halting: amount,
  // vehicle / fuel / driver
  vehicleFreight: amount, driverHalting: amount, fuelLitres: amount, fuelRate: amount, fuelAmount: amount, toll: amount,
  driverBataOverride: amount, bataMode: z.enum(['auto', 'percent', 'perDay', 'fixed']).nullable().optional(),
  bataPercent: amount, bataPerDay: amount, bataDays: amount,
  vehicleExpense: amount, otherExpense: amount, vehicleBalanceOverride: amount,
  driverExpOverride: amount, driverAdvance: amount, kmBefore: amount, kmAfter: amount,
  // completion
  remainingReceived: amount, repairCost: amount,
  status: z.enum(STATUS).optional(),
};

// Create — only date and vehicle number are mandatory; everything else is optional.
export const tripCreateSchema = z.object(tripFields).strip();

// Update — every field optional; updates the same row (no duplicates).
export const tripUpdateSchema = z.object(tripFields).partial().strip();

// Expenses (vehicle service, office, salary, home, other). Vehicle number only for Vehicle.
const EXPENSE_CATEGORIES = ['Vehicle', 'Office', 'Salary', 'Home', 'Other'];
export const serviceSchema = z.object({
  date: z.coerce.date(),
  category: z.enum(EXPENSE_CATEGORIES).optional().default('Vehicle'),
  vehicleNo: z.string().trim().max(20).optional().default(''),
  serviceType: z.string().trim().min(1, 'Choose an expense type').max(40),
  description: z.string().max(300).optional().default(''),
  amount: z.preprocess(toNum, z.number({ required_error: 'Amount is required', invalid_type_error: 'Amount must be a number' }).finite().min(0).max(LIMIT)),
  odometer: amount,
  nextDueDate: z.coerce.date().optional().nullable(),
  remarks: z.string().max(300).optional().default(''),
}).strip().superRefine((v, ctx) => {
  if (v.category === 'Vehicle' && v.vehicleNo.length < 3) ctx.addIssue({ code: 'custom', path: ['vehicleNo'], message: 'Vehicle number is required for vehicle expenses' });
  if (v.category !== 'Vehicle') v.vehicleNo = v.vehicleNo || '';
});

export const vehicleSchema = z.object({
  vehicleNo: z.string().min(3).max(20),
  owner: z.string().max(80).optional().default(''),
  vehicleType: z.string().max(40).optional().default(''),
  rcNumber: z.string().max(40).optional().default(''),
  insuranceExpiry: z.coerce.date().optional().nullable(),
  permitExpiry: z.coerce.date().optional().nullable(),
  fcExpiry: z.coerce.date().optional().nullable(),
  roadTaxExpiry: z.coerce.date().optional().nullable(),
  mileage: amount,
  currentKM: amount,
  status: z.enum(['Active', 'In Service', 'Idle', 'Inactive']).optional(),
  remarks: z.string().max(300).optional().default(''),
});

export const driverSchema = z.object({
  name: z.string().min(2).max(80),
  assignedVehicle: z.string().max(20).optional().default(''),
  status: z.enum(['Active', 'Inactive']).optional(),
});

// ---- Billing ---------------------------------------------------------------
const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const money = (min = 0) => z.preprocess(toNum, z.number({ invalid_type_error: 'Must be a number' }).finite().min(min).max(LIMIT));
const str = (max) => z.string().trim().max(max).optional().default('');
const GSTIN = /^[0-9]{2}[A-Z0-9]{13}$/;

const invoiceLine = z.object({
  tripId: objectId.nullable().optional(),
  tripDate: z.coerce.date().nullable().optional(),
  description: str(300),
  vehicleNo: str(30), containerNo: str(30), size: str(10), weight: str(20), from: str(60), to: str(60),
  rate: money(0),
  qty: z.preprocess(toNum, z.number().finite().min(0.001).max(100000).nullable().optional()),
}).strip();

export const invoiceSchema = z.object({
  clientRequestId: z.string().trim().min(8).max(80).optional(),
  requestedNo: z.string().trim().max(30).regex(/^[A-Za-z0-9\-\/]*$/, 'Bill No may contain letters, digits, - and / only').optional().default(''),
  invoiceDate: z.coerce.date(),
  paymentTermsDays: z.preprocess(toNum, z.number().int().min(0).max(365).nullable().optional()),
  partyName: str(80),
  billTo: z.object({
    name: str(120),
    address: str(500),
    gstin: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
      z.string().refine((v) => v === '' || GSTIN.test(v), 'GSTIN must be 15 characters (e.g. 33ABCDE1234F1Z5)').optional().default('')),
    stateName: str(60),
    phone: str(40),
  }).strip().default({}),
  from: str(120), to: str(120), sName: str(120), refNo: str(120),
  remarks: str(1000), paymentInstructions: str(1000),
  lines: z.array(invoiceLine).max(100).default([]),
  charges: z.array(z.object({
    label: str(80), detail: str(80), unit: str(20),
    rate: z.preprocess(toNum, z.number().finite().min(0).max(LIMIT).nullable().optional()),
    qty: z.preprocess(toNum, z.number().finite().min(0).max(100000).nullable().optional()),
    amount: z.preprocess(toNum, z.number().finite().min(-LIMIT).max(LIMIT).nullable().optional()),
  }).strip()).max(20).default([]),
  advance: z.preprocess(toNum, z.number().finite().min(0).max(LIMIT).nullable().optional()),
  movementDate: z.preprocess((v) => (v === '' ? null : v), z.coerce.date().nullable().optional()),
  discount: z.preprocess(toNum, z.number().finite().min(0).max(LIMIT).nullable().optional()),
  tax: z.object({
    mode: z.enum(['none', 'cgst_sgst', 'igst']).default('none'),
    rate: z.preprocess(toNum, z.number().finite().min(0).max(28).nullable().optional()),
    reverseCharge: z.boolean().optional().default(false),
  }).strip().default({ mode: 'none' }),
  roundToRupee: z.boolean().optional().default(true),
}).strip();

export const paymentSchema = z.object({
  clientRequestId: z.string().trim().min(8).max(80),
  date: z.coerce.date(),
  amount: money(0.01),
  method: z.enum(['Bank Transfer', 'UPI', 'Cheque', 'Cash', 'Trip Advance', 'Adjustment', 'Other']).default('Bank Transfer'),
  reference: str(120),
  notes: str(300),
}).strip();

export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Please give a reason').max(300) }).strip();

export const companySettingsSchema = z.object({
  name: str(120), tagline: str(160),
  addressLines: z.array(z.string().trim().max(120)).max(6).default([]),
  phones: str(120), gstLabel: str(20), gstin: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
    z.string().refine((v) => v === '' || GSTIN.test(v), 'GSTIN must be 15 characters').optional().default('')),
  pan: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
    z.string().refine((v) => v === '' || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), 'PAN must look like ABCDE1234F').optional().default('')),
  stateName: str(60),
  bank: z.object({ accountName: str(120), accountNo: str(40), ifsc: str(20), bankName: str(120), branch: str(120) }).strip().default({}),
  // ~150 KB image max so it fits the API body limit; PNG/JPEG only (no SVG -> no script injection).
  logoDataUrl: z.string().max(210000).refine((v) => v === '' || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v), 'Logo must be a PNG or JPEG').optional().default(''),
  signatureDataUrl: z.string().max(210000).refine((v) => v === '' || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v), 'Signature must be a PNG or JPEG').optional().default(''),
  stampDataUrl: z.string().max(210000).refine((v) => v === '' || /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v), 'Stamp must be a PNG or JPEG').optional().default(''),
  printSignature: z.boolean().optional().default(false),
  signatoryLabel: str(60), defaultRemarks: str(500),
  defaultPaymentTermsDays: z.preprocess(toNum, z.number().int().min(0).max(365).nullable().optional()),
  defaultPaymentInstructions: str(500),
  invoicePrefix: z.string().trim().max(15).regex(/^[A-Za-z0-9\-\/]*$/, 'Prefix may contain letters, digits, - and / only').optional().default(''),
  nextInvoiceNo: z.preprocess(toNum, z.number().int().min(1).max(99999999).nullable().optional()),
}).strip();
