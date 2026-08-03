import mongoose from 'mongoose';

const auditSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    username: String,
    action: { type: String, required: true }, // LOGIN, CREATE_TRIP, UPDATE_TRIP, DELETE_TRIP, ...
    entity: String,                            // Trip, Repair, User
    entityId: String,
    meta: { type: mongoose.Schema.Types.Mixed },
    ip: String,
  },
  { timestamps: true }
);

export default mongoose.model('AuditLog', auditSchema);
