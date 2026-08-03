import AuditLog from '../models/AuditLog.js';

export async function audit(req, action, entity, entityId, meta = {}) {
  try {
    await AuditLog.create({
      user: req.user?.id,
      username: req.user?.username,
      action,
      entity,
      entityId: entityId ? String(entityId) : undefined,
      meta,
      ip: req.ip,
    });
  } catch (e) {
    console.error('audit failed:', e.message);
  }
}
