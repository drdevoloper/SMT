import mongoose from 'mongoose';
import { fyStartYear } from '../utils/fy.js';

// Service / maintenance expenses — kept SEPARATE from trip expenses (spec #10).
export const SERVICE_TYPES = [
  'Tyre', 'Engine', 'Oil', 'Insurance', 'FC', 'Permit', 'Road Tax',
  'Battery', 'Maintenance', 'Repairs', 'Workshop', 'Other',
];

const serviceSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, index: true },
    vehicleNo: { type: String, required: true, trim: true, uppercase: true, index: true },
    serviceType: { type: String, enum: SERVICE_TYPES, required: true },
    description: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 0 },
    odometer: { type: Number, default: 0 },
    nextDueDate: { type: Date },
    remarks: { type: String, trim: true, default: '' },
    fyStartYear: { type: Number, index: true },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

serviceSchema.pre('save', function (next) {
  this.fyStartYear = fyStartYear(this.date);
  next();
});

export default mongoose.model('Service', serviceSchema);
