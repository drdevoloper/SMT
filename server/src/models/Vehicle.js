// LEGACY — the Vehicle Registry page was removed; vehicle numbers are typed directly on each trip.
// The model is kept only so the existing "vehicles" collection is documented and left untouched.
import mongoose from 'mongoose';

const vehicleSchema = new mongoose.Schema(
  {
    vehicleNo: { type: String, required: true, unique: true, trim: true, uppercase: true, index: true },
    owner: { type: String, trim: true, default: '' },
    vehicleType: { type: String, trim: true, default: '' },      // container, trailer, etc.
    rcNumber: { type: String, trim: true, default: '' },
    insuranceExpiry: { type: Date },
    permitExpiry: { type: Date },
    fcExpiry: { type: Date },                                     // Fitness Certificate
    roadTaxExpiry: { type: Date },
    mileage: { type: Number, default: 0 },
    currentKM: { type: Number, default: 0 },
    status: { type: String, enum: ['Active', 'In Service', 'Idle', 'Inactive'], default: 'Active' },
    remarks: { type: String, trim: true, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model('Vehicle', vehicleSchema);
