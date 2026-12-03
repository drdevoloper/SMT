// LEGACY — the Driver Master page was removed; drivers are typed directly on each trip.
// The model is kept only so the existing "drivers" collection is documented and left untouched.
import mongoose from 'mongoose';

const driverSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, index: true },
    phone: { type: String, trim: true, default: '' },
    license: { type: String, trim: true, default: '' },
    licenseExpiry: { type: Date },
    address: { type: String, trim: true, default: '' },
    emergencyContact: { type: String, trim: true, default: '' },
    joiningDate: { type: Date },
    assignedVehicle: { type: String, trim: true, uppercase: true, default: '' },
    advanceBalance: { type: Number, default: 0 },   // running advance ledger
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    remarks: { type: String, trim: true, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model('Driver', driverSchema);
