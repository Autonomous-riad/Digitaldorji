import { DatabaseSchema, AuditLogEntry } from '../db';
import { generateId } from './security';

export const MAX_AUDIT_LOGS = 1500;

export type AuditActionCategory =
  | 'order'
  | 'payment'
  | 'settings'
  | 'staff'
  | 'catalog'
  | 'inquiry'
  | 'alteration'
  | 'security';

export interface RecordAuditParams {
  category: AuditActionCategory;
  action: string;
  targetId?: string;
  targetLabel?: string;
  orderNumber?: string;
  summary: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  meta?: Record<string, any>;
}

/**
 * Appends a structured audit log entry inside an active `db.mutate(data => ...)` callback.
 */
export function appendAuditLog(data: DatabaseSchema, params: RecordAuditParams): AuditLogEntry {
  if (!Array.isArray(data.auditLogs)) {
    data.auditLogs = [];
  }
  const entry: AuditLogEntry = {
    id: generateId('aud'),
    category: params.category,
    action: params.action,
    targetId: params.targetId || '',
    targetLabel: params.targetLabel || params.orderNumber || '',
    ...(params.orderNumber ? { orderNumber: params.orderNumber } : {}),
    summary: String(params.summary || '').slice(0, 500),
    actorId: params.actorId || 'system',
    actorName: params.actorName || 'System',
    actorRole: params.actorRole || 'admin',
    timestamp: new Date().toISOString(),
    ...(params.before !== undefined ? { before: params.before } : {}),
    ...(params.after !== undefined ? { after: params.after } : {}),
    ...(params.meta ? { meta: params.meta } : {}),
  };
  data.auditLogs.unshift(entry);
  if (data.auditLogs.length > MAX_AUDIT_LOGS) {
    data.auditLogs.length = MAX_AUDIT_LOGS;
  }
  return entry;
}
