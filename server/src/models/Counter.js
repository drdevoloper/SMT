import mongoose from 'mongoose';

// Atomic sequences (e.g. _id "invoice" -> last issued bill number).
const counterSchema = new mongoose.Schema(
  { _id: { type: String, required: true }, seq: { type: Number, required: true } },
  { collection: 'counters', versionKey: false }
);

export default mongoose.model('Counter', counterSchema);
