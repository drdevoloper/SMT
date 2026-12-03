import mongoose from 'mongoose';
import { fyStartYear } from '../utils/fy.js';

// Expenses kept SEPARATE from trip expenses (trip costs live on the trip row).
// Collection name stays "services" so every existing service record keeps working:
// documents without a category are Vehicle expenses.
export const EXPENSE_CATEGORIES = ['Vehicle', 'Office', 'Salary', 'Home', 'Other'];

// Business categories reduce Net Profit. "Home" is personal/household spending and is
// reported separately (Net Profit after home expenses) so business profit stays clean.
export const BUSINESS_CATEGORIES = ['Vehicle', 'Office', 'Salary', 'Other'];

export const EXPENSE_TYPES = {
  Vehicle: ['Tyre', 'Engine', 'Oil', 'Insurance', 'FC', 'Permit', 'Road Tax', 'Battery', 'Maintenance', 'Repairs', 'Workshop', 'Other'],
  Office: ['Rent', 'Electricity', 'Internet / Phone', 'Stationery', 'Accounting / Audit', 'Bank Charges', 'Travel', 'Other'],
  Salary: ['Driver Salary', 'Staff Salary', 'Bonus', 'Other'],
  Home: ['Household', 'Groceries', 'Rent / EMI', 'Electricity', 'School Fees', 'Medical', 'Other'],
  Other: ['Other'],
};
export const SERVICE_TYPES = EXPENSE_TYPES.Vehicle; // backward compatibility

const serviceSchema = new mongoose.Schema(
  {
    date: { type: Date, required: true, index: true },
    category: { type: String, enum: EXPENSE_CATEGORIES, default: 'Vehicle', index: true },
    vehicleNo: { type: String, trim: true, uppercase: true, default: '', index: true }, // required for Vehicle (validator)
    serviceType: { type: String, trim: true, required: true },  // expense type within the category
    description: { type: String, trim: true, default: '' },
    amount: { type: Number, required: true, min: 0 },
    odometer: { type: Number, default: null },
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
  if (!this.category) this.category = 'Vehicle';
  next();
});

/** Category of a stored expense (old records have none = Vehicle). */
export const categoryOf = (s) => s?.category || 'Vehicle';

export default mongoose.model('Service', serviceSchema);
