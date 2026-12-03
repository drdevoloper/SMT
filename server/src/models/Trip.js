import mongoose from 'mongoose';
import { computeTrip, bataFromMode } from '../utils/calc.js';
import { fyStartYear } from '../utils/fy.js';

// Optional amount: left blank -> null (exported as a blank cell, treated as 0 in formulas).
// Existing documents keep whatever they already store (usually 0).
const amt = { type: Number, default: null };
// Persisted computed value (always a number).
const num = { type: Number, default: 0 };

export const TRIP_STATUSES = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];

// Column letters refer to the current SMT TRIP workbook layout (OCT-26 sheet, A..AJ).
const tripSchema = new mongoose.Schema(
  {
    // ---- A. Booking ----
    date: { type: Date, required: true, index: true },                                  // B  DATE
    billNo: { type: String, trim: true, default: '', index: true },                     // C  Bill No
    vehicleNo: { type: String, required: true, trim: true, uppercase: true, index: true }, // D  VEHICLE NO (free text)
    containerNo: { type: String, trim: true, uppercase: true, default: '', index: true }, // E  condainer no
    partyName: { type: String, trim: true, default: '', index: true },                  // F  PARTY  NAME
    from: { type: String, trim: true, default: '' },                                    // G  FROM
    to: { type: String, trim: true, default: '' },                                      // H  TO
    weight: { type: String, trim: true, default: '' },                                  // I  M.TON e.g. "24+"
    size: { type: Number, default: 40 },                                                // J  SIZE
    imEx: { type: String, enum: ['IM', 'EX', ''], default: 'IM' },                     // K  IM/EX
    driverName: { type: String, trim: true, default: '', index: true },                 // AE D.name (free text)
    remarks: { type: String, trim: true, default: '' },

    // ---- B. Party accounting ----
    partyFreight: amt,        // L  FERIGHT (1st) — company income
    advanceReceived: amt,     // M  ADVANCE
    loadingExp: amt,          // N  EXP (loading part)
    unloadingExp: amt,        // N  EXP (unloading part)
    rBalance: amt,            // O  R.Balance
    halting: amt,             // P  Halting (party)

    // ---- C/D. Vehicle, fuel & driver ----
    vehicleFreight: amt,      // R  FERIGHT (2nd) — driver/vehicle accounts only
    driverHalting: amt,       // S  D.HALTING
    fuelLitres: amt,          // T  D .LITER
    fuelRate: amt,            //    rate per litre (helper for U)
    fuelAmount: amt,          // U  Rs
    toll: amt,                // V  Toll Exp
    driverBataOverride: { type: Number, default: null }, // W  manual Driver pata (null = R*12%)
    // Bata calculator on the trip form. 'auto' = 12% of vehicle freight; others fill driverBataOverride.
    bataMode: { type: String, enum: ['auto', 'percent', 'perDay', 'fixed', null], default: null },
    bataPercent: amt,         // percent mode: % of vehicle freight
    bataPerDay: amt,          // per-day mode: ₹ per day
    bataDays: amt,            // per-day mode: number of days
    vehicleExpense: amt,      // X  v.exp
    otherExpense: amt,        // Y  Other exp
    vehicleBalanceOverride: { type: Number, default: null }, // AA typed value in historical rows
    driverExpOverride: { type: Number, default: null },      // AB manual driver exp (null = S+W+X)
    driverAdvance: amt,       // AC driver advance
    kmAfter: amt,             // AF After K.M
    kmBefore: amt,            // AG Befour.k.m

    // ---- E. Completion ----
    remainingReceived: amt,   // balance received from the party
    repairCost: amt,          // per-trip repair/service cost

    // ---- Computed (persisted on every save by calc.js) ----
    driverBata: num,          // W
    partyBalance: num,        // Q
    tripExpense: num,         // Z
    vehicleBalance: num,      // AA
    driverExp: num,           // AB
    driverBalance: num,       // AD
    totalKM: num,             // AH
    mileage: num,             // AI
    brokerage: num,           // AJ P.balance = L-R
    profit: num,              // L - Z
    netProfit: num,           // profit - repairCost
    pendingBalance: num,      // Q - remainingReceived

    // ---- Billing link (set when the trip is put on a customer invoice) ----
    invoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null, index: true },

    // ---- Lifecycle ----
    status: { type: String, enum: TRIP_STATUSES, default: 'Booking', index: true },
    fyStartYear: { type: Number, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

tripSchema.pre('save', function (next) {
  // Server is the authority: re-derive the bata from the chosen calculator mode.
  if (this.bataMode) this.driverBataOverride = bataFromMode(this);
  Object.assign(this, computeTrip(this));
  this.fyStartYear = fyStartYear(this.date);
  next();
});

tripSchema.index({ vehicleNo: 1, date: -1 });
tripSchema.index({ fyStartYear: 1, date: 1 });
tripSchema.index({ driverName: 1, date: 1 });
tripSchema.index({ partyName: 1, date: 1 });

export default mongoose.model('Trip', tripSchema);
