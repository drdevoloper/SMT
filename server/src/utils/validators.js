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

const money = z.coerce.number().min(0).default(0);

// Stage 1 — create a RUNNING trip.
export const tripCreateSchema = z.object({
  date: z.coerce.date(),
  vehicleNo: z.string().min(3).max(20),
  driverName: z.string().max(60).optional().default(''),
  partyName: z.string().min(1).max(80),
  from: z.string().min(1).max(60),
  to: z.string().min(1).max(60),
  containerNo: z.string().max(30).optional().default(''),
  weight: z.coerce.number().default(0),
  size: z.coerce.number().default(0),
  imEx: z.enum(['im', 'ex', '']).optional().default('im'),
  freight: money,
  advanceReceived: money,
  exp: money,
  halting: money,
  driverAdvance: money,
});

// Stage 2 — update (may complete) the SAME trip. All optional.
export const tripUpdateSchema = tripCreateSchema.partial().extend({
  adblueLitre: money.optional(),
  adblueAmount: money.optional(),
  dieselLitres: money.optional(),
  dieselAmount: money.optional(),
  toll: money.optional(),
  driverBata: money.optional(),
  vehicleExpense: money.optional(),
  otherExpense: money.optional(),
  startKM: z.coerce.number().optional(),
  endKM: z.coerce.number().optional(),
  finalPayment: money.optional(),
  remarks: z.string().max(500).optional(),
  status: z.enum(['RUNNING', 'COMPLETED']).optional(),
});

export const repairSchema = z.object({
  date: z.coerce.date(),
  vehicleNo: z.string().min(3).max(20),
  repairType: z.string().min(1).max(60),
  description: z.string().max(300).optional().default(''),
  amount: z.coerce.number().min(0),
  remarks: z.string().max(300).optional().default(''),
});
