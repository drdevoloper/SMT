import mongoose from 'mongoose';

const repairSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, index: true },
    vehicleNo: { type: String, required: true, trim: true, uppercase: true, index: true },
    repairType: { type: String, required: true, trim: true }, // e.g. Tyre, Service, Insurance, Due
    description: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 0 },
    remarks: { type: String, trim: true, default: '' },
    isDeleted: { type: Boolean, default: false, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model('Repair', repairSchema);
