import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { DatabaseSchema } from '../db';
import { hashPassword } from '../auth';
import { MYSQL_COLLECTION_KEYS } from './mysqlStorage';
import { normalizePhoneDigits } from './security';

export const BACKUP_FORMAT_ID = 'digital-dorji-backup';
export const BACKUP_FORMAT_VERSION = 3;
export const MAX_SAFETY_SNAPSHOTS = 5;
export const BACKUP_REMINDER_DAYS = 7;

/**
 * Authoritative allowlist of collections included in full JSON backups and restores.
 * Active login `sessions` are intentionally NEVER exported or restored to prevent
 * session token leakage and avoid logging out the restoring Master Admin.
 */
export const BACKUP_COLLECTION_KEYS = MYSQL_COLLECTION_KEYS.filter(
  (key): key is Exclude<(typeof MYSQL_COLLECTION_KEYS)[number], 'sessions'> => key !== 'sessions'
);

export type BackupCollectionKey = (typeof BACKUP_COLLECTION_KEYS)[number];

const OBJECT_COLLECTION_KEYS = new Set<string>(['settings', 'product_libraries']);
const BACKUP_COLLECTION_KEY_SET = new Set<string>(BACKUP_COLLECTION_KEYS);
const FORBIDDEN_OBJECT_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

export interface BackupBusinessSummary {
  tailoringOrders: number;
  readyMadeOrders: number;
  totalOrders: number;
  totalCustomers: number;
  garmentsCount: number;
  fabricsCount: number;
  readyMadeProductsCount: number;
  totalCatalogItems: number;
  paymentsCount: number;
  expensesCount: number;
  alterationsCount: number;
  staffCount: number;
  teamAccountsCount: number;
  auditLogsCount: number;
  totalOperationsRecords: number;
  totalRecords: number;
  collectionsCount: number;
  estimatedSizeBytes: number;
}

export interface FullBackupPackage {
  format: typeof BACKUP_FORMAT_ID;
  version: typeof BACKUP_FORMAT_VERSION;
  app: string;
  exportedAt: string;
  exportedBy: string;
  trigger?: 'manual_download' | 'manual_snapshot' | 'pre_restore';
  note?: string;
  checksum: string;
  summary: BackupBusinessSummary;
  collections: Record<string, any>;
}

export interface SafetySnapshotMeta {
  id: string;
  trigger: 'manual' | 'pre_restore';
  createdAt: string;
  createdBy: string;
  note: string;
  sizeBytes: number;
  summary: BackupBusinessSummary;
}

const SNAPSHOT_DIR = path.resolve(process.cwd(), 'backups');
const SNAPSHOT_ID_REGEX = /^snap-[a-z0-9_-]{4,64}$/i;

function ensureSnapshotDir(): void {
  if (!fs.existsSync(SNAPSHOT_DIR)) {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  }
}

function resolveSafeSnapshotPath(snapshotId: string): string | null {
  const cleanId = String(snapshotId || '').trim();
  if (!SNAPSHOT_ID_REGEX.test(cleanId)) return null;
  const resolved = path.resolve(SNAPSHOT_DIR, `${cleanId}.json`);
  if (!resolved.startsWith(SNAPSHOT_DIR + path.sep)) return null;
  return resolved;
}

function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function sanitizeCollectionsForExport(data: DatabaseSchema): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of BACKUP_COLLECTION_KEYS) {
    const rawVal = (data as any)[key];
    if (rawVal === undefined) continue;
    if (key === 'users' && Array.isArray(rawVal)) {
      out.users = rawVal.map((u: any) => ({
        ...u,
        password: u?.password ? hashPassword(String(u.password)) : '',
      }));
      continue;
    }
    out[key] = rawVal;
  }
  return out;
}

function countUniqueCustomers(data: Partial<DatabaseSchema>): number {
  const seen = new Set<string>();
  const addKey = (phone?: string | null, email?: string | null, id?: string | null) => {
    const p = normalizePhoneDigits(phone);
    if (p.length >= 10) {
      seen.add(`p:${p}`);
      return;
    }
    const e = String(email || '').trim().toLowerCase();
    if (e) {
      seen.add(`e:${e}`);
      return;
    }
    if (id) seen.add(`i:${String(id)}`);
  };

  for (const c of data.customers || []) {
    addKey(c?.phone, c?.email, c?.id);
  }
  for (const u of data.users || []) {
    if (u?.role === 'customer') {
      addKey(u?.phone, u?.email, u?.id);
    }
  }
  return seen.size;
}

export function computeBusinessSummary(
  data: Partial<DatabaseSchema>,
  precomputedCollections?: Record<string, any>
): BackupBusinessSummary {
  const tailoringOrders = Array.isArray(data.orders) ? data.orders.length : 0;
  const readyMadeOrders = Array.isArray(data.ready_made_orders) ? data.ready_made_orders.length : 0;
  const totalOrders = tailoringOrders + readyMadeOrders;
  const totalCustomers = countUniqueCustomers(data);

  const garmentsCount = Array.isArray(data.garments_catalog) ? data.garments_catalog.length : 0;
  const fabricsCount = Array.isArray(data.fabrics_catalog) ? data.fabrics_catalog.length : 0;
  const readyMadeProductsCount = Array.isArray(data.ready_made_products)
    ? data.ready_made_products.length
    : 0;
  const totalCatalogItems = garmentsCount + fabricsCount + readyMadeProductsCount;

  const paymentsCount = Array.isArray(data.payments) ? data.payments.length : 0;
  const expensesCount = Array.isArray(data.expenses) ? data.expenses.length : 0;
  const alterationsCount = Array.isArray(data.alteration_requests)
    ? data.alteration_requests.length
    : 0;
  const staffCount = Array.isArray(data.staff) ? data.staff.length : 0;
  const teamAccountsCount = Array.isArray(data.users)
    ? data.users.filter((u: any) => u?.role === 'admin' || u?.role === 'staff').length
    : 0;
  const auditLogsCount = Array.isArray(data.auditLogs) ? data.auditLogs.length : 0;
  const totalOperationsRecords = paymentsCount + expensesCount + alterationsCount + staffCount;

  const collections = precomputedCollections ?? sanitizeCollectionsForExport(data as DatabaseSchema);
  let totalRecords = 0;
  let collectionsCount = 0;
  for (const key of BACKUP_COLLECTION_KEYS) {
    const val = collections[key];
    if (val === undefined) continue;
    collectionsCount += 1;
    if (Array.isArray(val)) {
      totalRecords += val.length;
    } else if (val && typeof val === 'object') {
      totalRecords += 1;
    }
  }

  const estimatedSizeBytes = Buffer.byteLength(JSON.stringify(collections), 'utf8');

  return {
    tailoringOrders,
    readyMadeOrders,
    totalOrders,
    totalCustomers,
    garmentsCount,
    fabricsCount,
    readyMadeProductsCount,
    totalCatalogItems,
    paymentsCount,
    expensesCount,
    alterationsCount,
    staffCount,
    teamAccountsCount,
    auditLogsCount,
    totalOperationsRecords,
    totalRecords,
    collectionsCount,
    estimatedSizeBytes,
  };
}

export function buildFullBackupPackage(
  data: DatabaseSchema,
  options: {
    exportedBy: string;
    trigger?: 'manual_download' | 'manual_snapshot' | 'pre_restore';
    note?: string;
  }
): FullBackupPackage {
  const collections = sanitizeCollectionsForExport(data);
  const serializedCollections = JSON.stringify(collections);
  const checksum = computeSha256(serializedCollections);
  // Deep-clone from the exact hashed serialization so later live DB mutations
  // (e.g. recording lastBackupAt or auditLogs) can never mutate pkg.collections
  // and invalidate the SHA-256 integrity checksum.
  const detachedCollections = JSON.parse(serializedCollections) as Record<string, any>;
  const summary = computeBusinessSummary(data, detachedCollections);

  return {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    app: 'Digital Dorji Atelier',
    exportedAt: new Date().toISOString(),
    exportedBy: options.exportedBy || 'Master Admin',
    trigger: options.trigger || 'manual_download',
    ...(options.note ? { note: options.note } : {}),
    checksum,
    summary,
    collections: detachedCollections,
  };
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  code?: string;
  formatVersion?: number;
  exportedAt?: string;
  exportedBy?: string;
  checksumVerified?: boolean;
  summary?: BackupBusinessSummary;
  normalizedCollections?: Record<string, any>;
}

function stripForbiddenKeysDeep(value: any, depth = 0): any {
  if (depth > 16 || value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenKeysDeep(item, depth + 1));
  }
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_OBJECT_KEYS.has(k)) continue;
    clean[k] = stripForbiddenKeysDeep(v, depth + 1);
  }
  return clean;
}

export function validateAndParseBackupPayload(rawPayload: unknown): BackupValidationResult {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    return {
      valid: false,
      code: 'INVALID_BACKUP_FORMAT',
      error: 'Invalid backup file. Please select a valid Digital Dorji .JSON backup file.',
    };
  }

  const pkg = rawPayload as Record<string, any>;
  if (pkg.format !== BACKUP_FORMAT_ID || !pkg.collections || typeof pkg.collections !== 'object' || Array.isArray(pkg.collections)) {
    return {
      valid: false,
      code: 'UNSUPPORTED_BACKUP_FORMAT',
      error:
        'This JSON file is not a complete Digital Dorji v3 backup. Please download a fresh backup from this Backup page.',
    };
  }

  const version = Number(pkg.version);
  if (!Number.isFinite(version) || version < 3) {
    return {
      valid: false,
      code: 'LEGACY_BACKUP_FORMAT',
      error: 'Legacy partial snapshots cannot be restored safely. Please use a full v3 .JSON backup.',
    };
  }

  // Require and verify SHA-256 integrity checksum on all v3 backups
  const checksumRaw = typeof pkg.checksum === 'string' ? pkg.checksum.trim().toLowerCase() : '';
  if (!/^[a-f0-9]{64}$/.test(checksumRaw)) {
    return {
      valid: false,
      code: 'BACKUP_CHECKSUM_MISMATCH',
      error:
        'Backup integrity signature is missing or invalid. Please select an unmodified Digital Dorji .JSON backup.',
    };
  }
  const computed = computeSha256(JSON.stringify(pkg.collections));
  if (computed !== checksumRaw) {
    return {
      valid: false,
      code: 'BACKUP_CHECKSUM_MISMATCH',
      error:
        'Backup integrity check failed — the file appears modified or corrupted and cannot be restored.',
    };
  }
  const checksumVerified = true;

  const normalizedCollections: Record<string, any> = {};
  let matchedKeys = 0;

  for (const [key, val] of Object.entries(pkg.collections)) {
    if (!BACKUP_COLLECTION_KEY_SET.has(key)) continue;
    if (OBJECT_COLLECTION_KEYS.has(key)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        return {
          valid: false,
          code: 'INVALID_COLLECTION_TYPE',
          error: `Backup collection "${key}" is invalid (expected an object).`,
        };
      }
      normalizedCollections[key] = stripForbiddenKeysDeep(val);
      matchedKeys += 1;
    } else {
      if (!Array.isArray(val)) {
        return {
          valid: false,
          code: 'INVALID_COLLECTION_TYPE',
          error: `Backup collection "${key}" is invalid (expected a list).`,
        };
      }
      normalizedCollections[key] = stripForbiddenKeysDeep(val);
      matchedKeys += 1;
    }
  }

  if (matchedKeys === 0 || !normalizedCollections.settings || !Array.isArray(normalizedCollections.users)) {
    return {
      valid: false,
      code: 'INCOMPLETE_BACKUP_DATA',
      error: 'Backup is missing core shop settings or user accounts and cannot be restored.',
    };
  }

  // Ensure at least one active Master Admin account remains after restore so shop owner is never locked out
  const hasMasterAdmin = (normalizedCollections.users as any[]).some(
    (u) => u && u.role === 'admin' && u.active !== false
  );
  if (!hasMasterAdmin) {
    return {
      valid: false,
      code: 'MISSING_MASTER_ADMIN',
      error: 'Backup contains no active Master Admin account. Restore blocked to prevent lockout.',
    };
  }

  // Re-ensure user passwords remain hashed
  normalizedCollections.users = (normalizedCollections.users as any[]).map((u: any) => ({
    ...u,
    password: u?.password ? hashPassword(String(u.password)) : '',
  }));

  const summary = computeBusinessSummary(normalizedCollections as Partial<DatabaseSchema>, normalizedCollections);

  return {
    valid: true,
    formatVersion: version,
    exportedAt: typeof pkg.exportedAt === 'string' ? pkg.exportedAt : undefined,
    exportedBy: typeof pkg.exportedBy === 'string' ? pkg.exportedBy : undefined,
    checksumVerified,
    summary,
    normalizedCollections,
  };
}

function buildSnapshotMetaFromPackage(
  id: string,
  pkg: FullBackupPackage,
  sizeBytes: number
): SafetySnapshotMeta {
  return {
    id,
    trigger: pkg.trigger === 'pre_restore' ? 'pre_restore' : 'manual',
    createdAt: pkg.exportedAt || new Date().toISOString(),
    createdBy: pkg.exportedBy || 'Master Admin',
    note: pkg.note || (pkg.trigger === 'pre_restore' ? 'Auto safety copy before restore' : 'Manual safety point'),
    sizeBytes,
    summary: pkg.summary || computeBusinessSummary(pkg.collections as Partial<DatabaseSchema>, pkg.collections),
  };
}

function pruneOldSnapshots(): void {
  ensureSnapshotDir();
  const entries = fs
    .readdirSync(SNAPSHOT_DIR)
    .filter((f) => f.endsWith('.json') && SNAPSHOT_ID_REGEX.test(f.slice(0, -5)))
    .map((f) => {
      const fullPath = path.resolve(SNAPSHOT_DIR, f);
      const stat = fs.statSync(fullPath);
      return { file: f, fullPath, mtimeMs: stat.mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const stale of entries.slice(MAX_SAFETY_SNAPSHOTS)) {
    try {
      fs.unlinkSync(stale.fullPath);
    } catch {
      // ignore cleanup errors
    }
  }
}

export function createSafetySnapshot(
  data: DatabaseSchema,
  options: {
    trigger: 'manual' | 'pre_restore';
    actorName: string;
    note?: string;
  }
): SafetySnapshotMeta {
  ensureSnapshotDir();
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = crypto.randomBytes(3).toString('hex');
  const id = `snap-${options.trigger === 'pre_restore' ? 'auto' : 'man'}-${stamp}-${rand}`;
  const targetPath = resolveSafeSnapshotPath(id);
  if (!targetPath) {
    throw new Error('Failed to resolve snapshot path');
  }

  const pkg = buildFullBackupPackage(data, {
    exportedBy: options.actorName,
    trigger: options.trigger === 'pre_restore' ? 'pre_restore' : 'manual_snapshot',
    note: options.note,
  });
  const payloadStr = JSON.stringify(pkg);
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, payloadStr, 'utf-8');
  fs.renameSync(tmpPath, targetPath);

  pruneOldSnapshots();
  return buildSnapshotMetaFromPackage(id, pkg, Buffer.byteLength(payloadStr, 'utf8'));
}

export function listSafetySnapshots(): SafetySnapshotMeta[] {
  ensureSnapshotDir();
  const files = fs
    .readdirSync(SNAPSHOT_DIR)
    .filter((f) => f.endsWith('.json') && SNAPSHOT_ID_REGEX.test(f.slice(0, -5)));

  const items: SafetySnapshotMeta[] = [];
  for (const file of files) {
    const id = file.slice(0, -5);
    const fullPath = resolveSafeSnapshotPath(id);
    if (!fullPath) continue;
    try {
      const stat = fs.statSync(fullPath);
      const raw = fs.readFileSync(fullPath, 'utf-8');
      const parsed = JSON.parse(raw) as FullBackupPackage;
      if (parsed?.format !== BACKUP_FORMAT_ID) continue;
      items.push(buildSnapshotMetaFromPackage(id, parsed, stat.size));
    } catch {
      // skip corrupted snapshot entry
    }
  }

  return items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function readSafetySnapshot(snapshotId: string): {
  id: string;
  pkg: FullBackupPackage;
  rawJson: string;
  sizeBytes: number;
} | null {
  const fullPath = resolveSafeSnapshotPath(snapshotId);
  if (!fullPath || !fs.existsSync(fullPath)) return null;
  try {
    const rawJson = fs.readFileSync(fullPath, 'utf-8');
    const pkg = JSON.parse(rawJson) as FullBackupPackage;
    if (!pkg || pkg.format !== BACKUP_FORMAT_ID) return null;
    return {
      id: snapshotId,
      pkg,
      rawJson,
      sizeBytes: Buffer.byteLength(rawJson, 'utf8'),
    };
  } catch {
    return null;
  }
}

export function deleteSafetySnapshot(snapshotId: string): boolean {
  const fullPath = resolveSafeSnapshotPath(snapshotId);
  if (!fullPath || !fs.existsSync(fullPath)) return false;
  fs.unlinkSync(fullPath);
  return true;
}

/**
 * Escapes a single CSV cell safely and neutralizes spreadsheet formula injection
 * (=, +, -, @, tab, CR) so exported files open safely in Microsoft Excel & Google Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateOrdersCsv(data: DatabaseSchema): string {
  const header = [
    'Order Number',
    'Order Type',
    'Order Date',
    'Customer Name',
    'Customer Phone',
    'District',
    'Area / Thana',
    'Status / Stage',
    'Payment Method',
    'Payment Status',
    'Total (BDT)',
    'Paid / Advance (BDT)',
    'Balance Due (BDT)',
  ];

  const rows: Array<{ sortTs: number; cols: unknown[] }> = [];

  for (const o of data.orders || []) {
    const total = Number(o.grandTotal ?? o.totalPrice ?? 0);
    const paid =
      o.paymentStatus === 'paid'
        ? total
        : Number(o.advancePaid ?? 0);
    const due = Math.max(0, Number(o.balanceDue ?? total - paid));
    const addr = o.deliveryAddress || o.pickupAddress || {};
    const dateStr = o.createdAt || o.orderDate || '';
    rows.push({
      sortTs: new Date(dateStr).getTime() || 0,
      cols: [
        o.orderNumber || o.id,
        'Custom Tailoring',
        dateStr ? String(dateStr).slice(0, 19).replace('T', ' ') : '',
        o.customerName || addr.fullName || '',
        o.customerPhone || addr.phone || '',
        addr.district || '',
        addr.area || addr.thana || '',
        o.currentStage || o.status || '',
        o.paymentMethod || '',
        o.paymentStatus || '',
        total,
        paid,
        due,
      ],
    });
  }

  for (const ro of data.ready_made_orders || []) {
    const total = Number(ro.total ?? 0);
    const paid =
      ro.payment_status === 'paid'
        ? total
        : Number((ro as any).advance_paid ?? 0);
    const due = Math.max(0, Number((ro as any).balance_due ?? total - paid));
    const dateStr = ro.created_at || '';
    rows.push({
      sortTs: new Date(dateStr).getTime() || 0,
      cols: [
        ro.order_number || ro.id,
        'Ready-Made / Cart',
        dateStr ? String(dateStr).slice(0, 19).replace('T', ' ') : '',
        ro.customer_name || '',
        ro.customer_phone || '',
        ro.district || '',
        ro.area || (ro as any).thana || '',
        ro.order_status || '',
        ro.payment_method || '',
        ro.payment_status || '',
        total,
        paid,
        due,
      ],
    });
  }

  rows.sort((a, b) => b.sortTs - a.sortTs);
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.cols.map(escapeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function generateCustomersCsv(data: DatabaseSchema): string {
  const header = [
    'Customer Name',
    'Phone',
    'Email',
    'District / City',
    'Account Type',
    'Total Orders',
    'Total Spent (BDT)',
    'Joined / Last Activity',
  ];

  const byKey = new Map<
    string,
    {
      name: string;
      phone: string;
      email: string;
      city: string;
      accountType: string;
      orders: number;
      spent: number;
      joinedAt: string;
    }
  >();

  const getKey = (phone?: string | null, email?: string | null, fallback?: string) => {
    const p = normalizePhoneDigits(phone);
    if (p.length >= 10) return `p:${p}`;
    const e = String(email || '').trim().toLowerCase();
    if (e) return `e:${e}`;
    return `id:${fallback || Math.random().toString(36).slice(2)}`;
  };

  for (const u of data.users || []) {
    if (u?.role !== 'customer') continue;
    const key = getKey(u.phone, u.email, u.id);
    byKey.set(key, {
      name: u.name || '',
      phone: u.phone || '',
      email: u.email || '',
      city: u.city || '',
      accountType: 'Registered',
      orders: 0,
      spent: 0,
      joinedAt: u.createdAt || '',
    });
  }

  for (const c of data.customers || []) {
    const key = getKey(c.phone, c.email, c.id);
    const existing = byKey.get(key);
    if (existing) {
      if (!existing.name && c.name) existing.name = c.name;
      if (!existing.email && c.email) existing.email = c.email;
    } else {
      byKey.set(key, {
        name: c.name || '',
        phone: c.phone || '',
        email: c.email || '',
        city: '',
        accountType: 'Guest / Profile',
        orders: 0,
        spent: 0,
        joinedAt: c.created_at || '',
      });
    }
  }

  for (const o of data.orders || []) {
    const phone = o.customerPhone || o.pickupAddress?.phone || '';
    const name = o.customerName || o.pickupAddress?.fullName || '';
    const key = getKey(phone, o.customerEmail, o.id);
    const rec = byKey.get(key) || {
      name,
      phone,
      email: o.customerEmail || '',
      city: o.pickupAddress?.district || o.deliveryAddress?.district || '',
      accountType: 'Order Customer',
      orders: 0,
      spent: 0,
      joinedAt: o.createdAt || '',
    };
    rec.orders += 1;
    if (o.currentStage !== 'cancelled' && o.status !== 'cancelled') {
      rec.spent += Number(o.grandTotal ?? o.totalPrice ?? 0);
    }
    if (!rec.city) rec.city = o.deliveryAddress?.district || o.pickupAddress?.district || '';
    byKey.set(key, rec);
  }

  for (const ro of data.ready_made_orders || []) {
    const key = getKey(ro.customer_phone, ro.customer_email, ro.id);
    const rec = byKey.get(key) || {
      name: ro.customer_name || '',
      phone: ro.customer_phone || '',
      email: ro.customer_email || '',
      city: ro.district || '',
      accountType: 'Order Customer',
      orders: 0,
      spent: 0,
      joinedAt: ro.created_at || '',
    };
    rec.orders += 1;
    if (String(ro.order_status || '').toLowerCase() !== 'cancelled') {
      rec.spent += Number(ro.total ?? 0);
    }
    if (!rec.city && ro.district) rec.city = ro.district;
    byKey.set(key, rec);
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => b.orders - a.orders || b.spent - a.spent);
  const lines = [
    header.map(escapeCsvCell).join(','),
    ...sorted.map((c) =>
      [
        c.name,
        c.phone,
        c.email,
        c.city,
        c.accountType,
        c.orders,
        Math.round(c.spent),
        c.joinedAt ? String(c.joinedAt).slice(0, 19).replace('T', ' ') : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}
