import mongoose from 'mongoose';
import { computeTrip } from '../utils/calc.js';
import { fyStartYear } from '../utils/fy.js';

const num = { type: Number, default: 0 };

export const TRIP_STATUSES = ['Booking', 'Vehicle Started', 'In Transit', 'Delivered', 'Completed', 'Cancelled'];

const tripSchema = new mongoose.Schema(
  {
    // ---- Stage 1: Booking ----
    date: { type: Date, required: true, index: true },
    vehicleNo: { type: String, required: true, trim: true, uppercase: true, index: true },
    driverName: { type: String, trim: true, default: '', index: true },
    containerNo: { type: String, trim: true, uppercase: true, default: '', index: true },
    partyName: { type: String, required: true, trim: true, index: true },
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    weight: { type: String, trim: true, default: '' },   // M.TON e.g. "24+"
    size: { type: Number, default: 40 },                 // SIZE
    imEx: { type: String, enum: ['IM', 'EX', ''], default: 'IM' },

    partyFreight: num,        // K  FERIGHT (company income)
    vehicleFreight: num,      // Q  FERIGHT (transport cost)
    advanceReceived: num,     // L  ADVANCE
    driverAdvance: num,       // AB driver advance
    remarks: { type: String, trim: true, default: '' },

    // ---- Party side extras ----
    loadingExp: num,          // part of M EXP
    unloadingExp: num,        // part of M EXP
    rBalance: num,            // N  R.Balance (received/adjustment)
    halting: num,             // O  Halting (party)

    // ---- Stage 2: Vehicle Started / In Transit ----
    fuelLitres: num,          // S  D.LITER
    fuelRate: num,            // fuel rate (per litre)
    fuelAmount: num,          // T  Rs
    driverHalting: num,       // R  D.HALTING
    toll: num,                // U  Toll Exp
    vehicleExpense: num,      // W  v.exp
    otherExpense: num,        // X  Other exp
    driverBataOverride: { type: Number, default: null }, // optional manual bata
    kmBefore: num,            // AF Befour.k.m
    kmAfter: num,             // AE After K.M

    // ---- Stage 3: Completed ----
    remainingReceived: num,   // remaining amount received from party
    repairCost: num,          // per-trip repair/service cost

    // ---- Computed (persisted) ----
    driverBata: num,          // V  = VF*12%
    partyBalance: num,        // P
    tripExpense: num,         // Y
    vehicleBalance: num,      // Z
    driverExp: num,           // AA
    driverBalance: num,       // AC
    totalKM: num,             // AG
    mileage: num,             // AH
    brokerage: num,           // K-Q
    profit: num,              // K-Q-tripExp
    netProfit: num,           // profit - service
    pendingBalance: num,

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
  Object.assign(this, computeTrip(this));
  this.fyStartYear = fyStartYear(this.date);
  next();
});

tripSchema.index({ vehicleNo: 1, date: -1 });
tripSchema.index({ fyStartYear: 1, date: 1 });
tripSchema.index({ driverName: 1, date: 1 });

export default mongoose.model('Trip', tripSchema);
