import mongoose from 'mongoose';
import { computeTrip } from '../utils/calc.js';

const num = { type: Number, default: 0, min: 0 };

const tripSchema = new mongoose.Schema(
  {
    // ---- Stage 1: created as RUNNING ----
    date: { type: Date, required: true, index: true },
    vehicleNo: { type: String, required: true, trim: true, uppercase: true, index: true },
    driverName: { type: String, trim: true, index: true, default: '' },
    partyName: { type: String, required: true, trim: true, index: true },
    from: { type: String, required: true, trim: true },
    to: { type: String, required: true, trim: true },
    containerNo: { type: String, trim: true, uppercase: true, default: '', index: true },
    weight: { type: Number, default: 0 },          // M.TON
    size: { type: Number, default: 0 },            // SIZE (e.g. 40)
    imEx: { type: String, enum: ['im', 'ex', ''], default: 'im' },
    freight: num,                                  // FERIGHT
    advanceReceived: num,                          // ADVANCE
    exp: num,                                       // EXP (misc at load)
    halting: num,                                  // Halting
    driverAdvance: num,                            // driver advance

    // ---- Stage 2: filled on COMPLETE ----
    adblueLitre: num,                              // a.b Litter
    adblueAmount: num,                             // Add Blue Rs
    dieselLitres: num,                             // D.LITER
    dieselAmount: num,                             // Rs
    toll: num,                                     // Toll Exp
    driverBata: num,                               // Driver pata
    vehicleExpense: num,                           // v.exp
    otherExpense: num,
    startKM: { type: Number, default: 0 },         // k.m (start)
    endKM: { type: Number, default: 0 },           // k.m (end)
    finalPayment: num,
    remarks: { type: String, trim: true, default: '' },

    // ---- Computed (persisted for fast queries/exports) ----
    totalKM: { type: Number, default: 0 },
    mileage: { type: Number, default: 0 },
    totalExpense: { type: Number, default: 0 },
    driverBalance: { type: Number, default: 0 },
    remainingBalance: { type: Number, default: 0 },
    profit: { type: Number, default: 0 },

    // ---- Lifecycle ----
    status: { type: String, enum: ['RUNNING', 'COMPLETED'], default: 'RUNNING', index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// Recompute derived fields on every save.
tripSchema.pre('save', function (next) {
  Object.assign(this, computeTrip(this));
  next();
});

// Text-ish search index across the common fields.
tripSchema.index({ vehicleNo: 1, date: -1 });

export default mongoose.model('Trip', tripSchema);
