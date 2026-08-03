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

const money = z.coerce.number().default(0);
const STATUS = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];

// Stage 1 — Booking.
export const tripCreateSchema = z.object({
  date: z.coerce.date(),
  vehicleNo: z.string().min(3).max(20),
  driverName: z.string().max(60).optional().default(''),
  containerNo: z.string().max(30).optional().default(''),
  partyName: z.string().min(1).max(80),
  from: z.string().min(1).max(60),
  to: z.string().min(1).max(60),
  weight: z.string().max(20).optional().default(''),
  size: z.coerce.number().optional().default(40),
  imEx: z.enum(['IM', 'EX', '']).optional().default('IM'),
  partyFreight: money,
  vehicleFreight: money,
  advanceReceived: money,
  driverAdvance: money,
  loadingExp: money.optional(),
  unloadingExp: money.optional(),
  rBalance: money.optional(),
  halting: money.optional(),
  remarks: z.string().max(500).optional().default(''),
  status: z.enum(STATUS).optional(),
});

// Stage 2 / 3 — everything optional; updates the same row.
export const tripUpdateSchema = tripCreateSchema.partial().extend({
  fuelLitres: money.optional(),
  fuelRate: money.optional(),
  fuelAmount: money.optional(),
  driverHalting: money.optional(),
  toll: money.optional(),
  vehicleExpense: money.optional(),
  otherExpense: money.optional(),
  driverBataOverride: z.coerce.number().nullable().optional(),
  kmBefore: money.optional(),
  kmAfter: money.optional(),
  remainingReceived: money.optional(),
  repairCost: money.optional(),
  status: z.enum(STATUS).optional(),
});

export const serviceSchema = z.object({
  date: z.coerce.date(),
  vehicleNo: z.string().min(3).max(20),
  serviceType: z.enum(['Tyre','Engine','Oil','Insurance','FC','Permit','Road Tax','Battery','Maintenance','Repairs','Workshop','Other']),
  description: z.string().max(300).optional().default(''),
  amount: z.coerce.number().min(0),
  odometer: money.optional(),
  nextDueDate: z.coerce.date().optional().nullable(),
  remarks: z.string().max(300).optional().default(''),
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
  mileage: money.optional(),
  currentKM: money.optional(),
  status: z.enum(['Active', 'In Service', 'Idle', 'Inactive']).optional(),
  remarks: z.string().max(300).optional().default(''),
});

export const driverSchema = z.object({
  name: z.string().min(2).max(80),
  assignedVehicle: z.string().max(20).optional().default(''),
  status: z.enum(['Active', 'Inactive']).optional(),
});
