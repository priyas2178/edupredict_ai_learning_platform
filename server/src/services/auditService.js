const { AuditLog } = require('../models');

async function logAudit({ actorId, action, entity, entityId = null, oldValue = null, newValue = null, meta = null }) {
  try {
    return await AuditLog.create({
      actorId: actorId || null,
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      oldValue,
      newValue,
      meta,
    });
  } catch (err) {
    console.error('[AuditLogError]', err?.message || err);
    return null;
  }
}

module.exports = { logAudit };
