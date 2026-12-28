import { Router, Request, Response } from 'express';
import { db } from '../db';
import { AuthenticatedRequest, requireAdmin, hashPassword, verifyPassword } from '../auth';
import { MYSQL_COLLECTION_KEYS } from '../lib/mysqlStorage';
import { appendAuditLog } from '../lib/audit';
import { restoreRateLimiter } from '../lib/security';
import {
  BACKUP_COLLECTION_KEYS,
  BACKUP_REMINDER_DAYS,
  buildFullBackupPackage,
  computeBusinessSummary,
  createSafetySnapshot,
  deleteSafetySnapshot,
  generateCustomersCsv,
  generateOrdersCsv,
  listSafetySnapshots,
  MAX_SAFETY_SNAPSHOTS,
  readSafetySnapshot,
  validateAndParseBackupPayload,
} from '../lib/backupManager';

export const schemaRouter = Router();

// Strictly protect all schema inspection, backup, restore, and SQL export endpoints (Master Admin only)
schemaRouter.use(requireAdmin);

function getActorInfo(req: AuthenticatedRequest) {
  return {
    actorId: req.user?.id || 'admin',
    actorName: req.user?.name || 'Master Admin',
    actorRole: req.user?.role || 'admin',
  };
}

function recordBackupMetadata(actorName: string): string {
  const nowIso = new Date().toISOString();
  db.mutate((d) => {
    if (d.settings) {
      d.settings.lastBackupAt = nowIso;
      d.settings.lastBackupBy = actorName;
    }
  });
  return nowIso;
}

function formatDateSlug(): string {
  return new Date().toISOString().slice(0, 10);
}

schemaRouter.get('/db-status', (req: Request, res: Response) => {
  res.json({
    success: true,
    storage: db.getStorageStatus(),
  });
});

// ==============================================================================
// 1. Schema Overview & Table Meta
// ==============================================================================
schemaRouter.get('/', (req: Request, res: Response) => {
  const data = db.getData();

  const tables = [
    {
      table_name: 'customers',
      columns: ['id', 'phone', 'email', 'name', 'created_at', 'updated_at'],
      count: data.customers?.length || 0,
      description: 'Customer profiles registered via phone, email, or guest orders'
    },
    {
      table_name: 'addresses',
      columns: ['id', 'customer_id', 'label', 'district', 'thana', 'area', 'street', 'landmark', 'is_default', 'created_at'],
      count: data.addresses?.length || 0,
      description: 'Doorstep pickup and delivery street addresses in Dhaka and divisional districts'
    },
    {
      table_name: 'measurement_profiles',
      columns: ['id', 'customer_id', 'profile_name', 'gender', 'unit', 'notes', 'created_at'],
      count: data.measurement_profiles?.length || 0,
      description: 'Named sizing profiles per client (e.g. Slim Fit, Eid Special, Relaxed Panjabi)'
    },
    {
      table_name: 'measurements',
      columns: ['id', 'profile_id', 'garment_type', 'field_name', 'value', 'unit'],
      count: data.measurements?.length || 0,
      description: 'Individual anatomical measurements (chest, shoulder, sleeve, length, collar)'
    },
    {
      table_name: 'garments',
      columns: ['id', 'slug', 'name_bn', 'name_en', 'gender', 'base_price', 'fabric_yards', 'delivery_days', 'measurement_schema', 'image_url', 'is_active'],
      count: data.garments?.length || 0,
      description: 'Atelier tailor catalog items with specific measurement schemas and base prices'
    },
    {
      table_name: 'orders',
      columns: ['id', 'order_number', 'customer_id', 'guest_phone', 'status', 'payment_status', 'payment_method', 'subtotal', 'delivery_charge', 'total', 'pickup_address_id', 'delivery_address_id', 'pickup_date', 'pickup_time_slot', 'expected_delivery_date', 'special_instructions', 'created_at', 'updated_at'],
      count: data.relational_orders?.length || 0,
      description: 'Master bespoke tailor orders with doorstep pickup and delivery schedules'
    },
    {
      table_name: 'order_items',
      columns: ['id', 'order_id', 'garment_id', 'quantity', 'unit_price', 'fabric_provided', 'fabric_photo_url', 'measurements_snapshot', 'notes'],
      count: data.order_items?.length || 0,
      description: 'Line items within each order with tailored measurements snapshot and fabric details'
    },
    {
      table_name: 'order_status_history',
      columns: ['id', 'order_id', 'status', 'changed_by', 'changed_at', 'note'],
      count: data.order_status_history?.length || 0,
      description: 'Full audit log of atelier progression stages (cutting, stitching, quality inspection, etc.)'
    },
    {
      table_name: 'payments',
      columns: ['id', 'order_id', 'provider', 'provider_txn_id', 'amount', 'status', 'raw_response', 'created_at'],
      count: data.payments?.length || 0,
      description: 'Financial transactions through bKash, Nagad, Rocket, SSLCommerz, or Cash on Delivery'
    },
    {
      table_name: 'deliveries',
      columns: ['id', 'order_id', 'type', 'staff_id', 'status', 'scheduled_at', 'completed_at', 'otp', 'proof_photo_url'],
      count: data.deliveries?.length || 0,
      description: 'Doorstep pickup & delivery dispatches assigned to riders with OTP verification'
    },
    {
      table_name: 'staff',
      columns: ['id', 'auth_user_id', 'role', 'name', 'phone', 'is_active'],
      count: data.relational_staff?.length || 0,
      description: 'Atelier master artisans, cutting masters, seamstresses, and delivery logistics crew'
    },
    {
      table_name: 'notifications',
      columns: ['id', 'order_id', 'channel', 'recipient', 'template', 'status', 'sent_at'],
      count: data.notifications?.length || 0,
      description: 'SMS and email notifications dispatched to customers on order progress'
    }
  ];

  const summary = computeBusinessSummary(data);
  const storage = db.getStorageStatus();
  const lastBackupAt = data.settings?.lastBackupAt || null;
  const lastBackupBy = data.settings?.lastBackupBy || null;
  let daysSinceLastBackup: number | null = null;
  if (lastBackupAt) {
    const parsed = new Date(lastBackupAt).getTime();
    if (Number.isFinite(parsed)) {
      daysSinceLastBackup = Math.max(0, Math.floor((Date.now() - parsed) / (24 * 60 * 60 * 1000)));
    }
  }
  const backupOverdue = daysSinceLastBackup === null || daysSinceLastBackup >= BACKUP_REMINDER_DAYS;
  const snapshots = listSafetySnapshots();

  res.json({
    database: 'Digital Dorji Atelier Data Store',
    version: '3.0.0',
    total_tables: tables.length,
    tables,
    summary,
    storage,
    lastBackupAt,
    lastBackupBy,
    daysSinceLastBackup,
    backupOverdue,
    reminderDays: BACKUP_REMINDER_DAYS,
    snapshotsCount: snapshots.length,
    maxSnapshots: MAX_SAFETY_SNAPSHOTS,
  });
});

// ==============================================================================
// 2. Customers
// ==============================================================================
schemaRouter.get('/customers', (req: Request, res: Response) => {
  res.json({ count: db.getCustomers().length, data: db.getCustomers() });
});

// ==============================================================================
// 3. Orders (Backup Snapshot View)
// ==============================================================================
schemaRouter.get('/orders', (req: Request, res: Response) => {
  const { relational, customer_id, order_number } = req.query;
  const orders = db.getRelationalOrders();
  let filtered = [...orders];

  if (customer_id) {
    filtered = filtered.filter(o => o.customer_id === customer_id);
  }
  if (order_number) {
    filtered = filtered.filter(o => o.order_number === order_number);
  }

  if (relational === 'true') {
    const data = db.getData();
    const joined = filtered.map(order => {
      const customer = data.customers.find(c => c.id === order.customer_id) || null;
      const pickup_address = data.addresses.find(a => a.id === order.pickup_address_id) || null;
      const delivery_address = data.addresses.find(a => a.id === order.delivery_address_id) || null;
      const items = data.order_items
        .filter(i => i.order_id === order.id)
        .map(item => ({
          ...item,
          garment: data.garments.find(g => g.id === item.garment_id) || null
        }));
      const status_history = data.order_status_history.filter(h => h.order_id === order.id);
      const payments = data.payments.filter(p => p.order_id === order.id);
      const deliveries = data.deliveries
        .filter(d => d.order_id === order.id)
        .map(d => ({
          ...d,
          staff: data.relational_staff.find(s => s.id === d.staff_id) || null
        }));
      const notifications = data.notifications.filter(n => n.order_id === order.id);

      return {
        ...order,
        customer,
        pickup_address,
        delivery_address,
        items,
        status_history,
        payments,
        deliveries,
        notifications
      };
    });
    return res.json({ count: joined.length, data: joined });
  }

  res.json({ count: filtered.length, data: filtered });
});

// ==============================================================================
// 4. Payments (Backup Snapshot View)
// ==============================================================================
schemaRouter.get('/payments', (req: Request, res: Response) => {
  const { order_id } = req.query;
  let list = db.getPayments();
  if (order_id) {
    list = list.filter(p => p.order_id === order_id);
  }
  res.json({ count: list.length, data: list });
});

// ==============================================================================
// 5. Notifications (Backup Snapshot View)
// ==============================================================================
schemaRouter.get('/notifications', (req: Request, res: Response) => {
  const { order_id } = req.query;
  let list = db.getData().notifications || [];
  if (order_id) {
    list = list.filter(n => n.order_id === order_id);
  }
  res.json({ count: list.length, data: list });
});

// ==============================================================================
// 14. SQL Export Generator for Hostinger / phpMyAdmin / MySQL
// ==============================================================================
function escapeSqlString(str: any): string {
  if (str === null || str === undefined) return 'NULL';
  if (typeof str === 'boolean') return str ? '1' : '0';
  if (typeof str === 'number') return Number.isFinite(str) ? String(str) : '0';
  if (typeof str === 'object') {
    const json = JSON.stringify(str)
      .replace(/\0/g, '')
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'");
    return `'${json}'`;
  }
  const clean = String(str)
    .replace(/\0/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `'${clean}'`;
}

function escapeSqlNumber(val: any, fallback: number | null = 0): string {
  if (val === null || val === undefined || val === '') {
    return fallback === null ? 'NULL' : String(fallback);
  }
  const num = Number(val);
  if (!Number.isFinite(num)) {
    return fallback === null ? 'NULL' : String(fallback);
  }
  return String(num);
}

function generateHostingerSqlDump(): string {
  const data = db.getData();
  const timestamp = new Date().toISOString();

  // Ensure any legacy plaintext passwords are converted to scrypt hashes in the exported SQL
  const safeUsers = (data.users || []).map((u) => ({
    ...u,
    password: u.password ? hashPassword(u.password) : '',
  }));

  let sql = `-- ==============================================================================\n`;
  sql += `-- Digital Dorji Atelier - Complete MySQL / MariaDB Hostinger Database Dump\n`;
  sql += `-- Generated on: ${timestamp}\n`;
  sql += `-- Compatible with Hostinger hPanel, phpMyAdmin, MySQL 5.7+, MariaDB 10.3+\n`;
  sql += `-- Includes: live app store (dd_collections, all ${BACKUP_COLLECTION_KEYS.length} business collections; active sessions excluded for security) + relational tables\n`;
  sql += `-- ==============================================================================\n\n`;

  sql += `SET FOREIGN_KEY_CHECKS = 0;\n`;
  sql += `SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";\n`;
  sql += `SET NAMES utf8mb4;\n\n`;

  // 0. Live Node.js App Collection Store (all business collections — active sessions strictly excluded)
  sql += `-- Table: dd_collections (Live Node.js mysql2 persistence table — active login sessions excluded for security)\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`dd_collections\` (\n`;
  sql += `  \`collection_key\` VARCHAR(64) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`payload\` LONGTEXT NOT NULL,\n`;
  sql += `  \`record_count\` INT NOT NULL DEFAULT 0,\n`;
  sql += `  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const collectionRows: string[] = [];
  for (const key of MYSQL_COLLECTION_KEYS) {
    // Security: NEVER export active login session tokens into SQL dumps
    if (key === 'sessions') continue;
    const rawVal = key === 'users' ? safeUsers : (data as any)[key];
    if (rawVal === undefined) continue;
    const count = Array.isArray(rawVal) ? rawVal.length : rawVal && typeof rawVal === 'object' ? 1 : 0;
    collectionRows.push(`(${escapeSqlString(key)}, ${escapeSqlString(JSON.stringify(rawVal))}, ${count})`);
  }
  if (collectionRows.length > 0) {
    sql += `INSERT INTO \`dd_collections\` (\`collection_key\`, \`payload\`, \`record_count\`) VALUES\n`;
    sql += collectionRows.join(',\n');
    sql += `\nON DUPLICATE KEY UPDATE \`payload\` = VALUES(\`payload\`), \`record_count\` = VALUES(\`record_count\`);\n\n`;
  }

  // 1. Users Table (includes active, title, permissions)
  sql += `-- Table: users\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`users\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`password\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`role\` ENUM('admin', 'staff', 'customer') NOT NULL DEFAULT 'customer',\n`;
  sql += `  \`title\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`phone\` VARCHAR(50) DEFAULT '',\n`;
  sql += `  \`address\` TEXT,\n`;
  sql += `  \`city\` VARCHAR(100) DEFAULT 'Chattogram',\n`;
  sql += `  \`gender\` VARCHAR(20) DEFAULT 'men',\n`;
  sql += `  \`avatar\` LONGTEXT,\n`;
  sql += `  \`active\` TINYINT(1) NOT NULL DEFAULT 1,\n`;
  sql += `  \`permissions\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`createdAt\` VARCHAR(100) NOT NULL,\n`;
  sql += `  UNIQUE KEY \`idx_users_email\` (\`email\`),\n`;
  sql += `  KEY \`idx_users_role\` (\`role\`),\n`;
  sql += `  KEY \`idx_users_phone\` (\`phone\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (safeUsers.length > 0) {
    sql += `REPLACE INTO \`users\` (\`id\`, \`name\`, \`email\`, \`password\`, \`role\`, \`title\`, \`phone\`, \`address\`, \`city\`, \`gender\`, \`avatar\`, \`active\`, \`permissions\`, \`createdAt\`) VALUES\n`;
    sql += safeUsers.map(u =>
      `(${escapeSqlString(u.id)}, ${escapeSqlString(u.name)}, ${escapeSqlString(u.email)}, ${escapeSqlString(u.password)}, ${escapeSqlString(u.role)}, ${escapeSqlString(u.title ?? null)}, ${escapeSqlString(u.phone)}, ${escapeSqlString(u.address)}, ${escapeSqlString(u.city)}, ${escapeSqlString(u.gender)}, ${escapeSqlString(u.avatar)}, ${u.active === false ? 0 : 1}, ${escapeSqlString(u.permissions ?? null)}, ${escapeSqlString(u.createdAt)})`
    ).join(',\n') + `;\n\n`;
  }

  // 2. Customers Table
  sql += `-- Table: customers\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`customers\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`phone\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`updated_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  KEY \`idx_customers_phone\` (\`phone\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.customers && data.customers.length > 0) {
    sql += `REPLACE INTO \`customers\` (\`id\`, \`phone\`, \`email\`, \`name\`, \`created_at\`, \`updated_at\`) VALUES\n`;
    sql += data.customers.map(c =>
      `(${escapeSqlString(c.id)}, ${escapeSqlString(c.phone)}, ${escapeSqlString(c.email)}, ${escapeSqlString(c.name)}, ${escapeSqlString(c.created_at)}, ${escapeSqlString(c.updated_at)})`
    ).join(',\n') + `;\n\n`;
  }

  // 3. Addresses Table
  sql += `-- Table: addresses\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`addresses\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`customer_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`label\` VARCHAR(100) DEFAULT 'Home',\n`;
  sql += `  \`district\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`thana\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`area\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`street\` TEXT NOT NULL,\n`;
  sql += `  \`landmark\` TEXT DEFAULT NULL,\n`;
  sql += `  \`is_default\` TINYINT(1) DEFAULT 0,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  KEY \`idx_addresses_customer\` (\`customer_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.addresses && data.addresses.length > 0) {
    sql += `REPLACE INTO \`addresses\` (\`id\`, \`customer_id\`, \`label\`, \`district\`, \`thana\`, \`area\`, \`street\`, \`landmark\`, \`is_default\`, \`created_at\`) VALUES\n`;
    sql += data.addresses.map(a =>
      `(${escapeSqlString(a.id)}, ${escapeSqlString(a.customer_id)}, ${escapeSqlString(a.label)}, ${escapeSqlString(a.district)}, ${escapeSqlString(a.thana)}, ${escapeSqlString(a.area)}, ${escapeSqlString(a.street)}, ${escapeSqlString(a.landmark)}, ${a.is_default ? 1 : 0}, ${escapeSqlString(a.created_at)})`
    ).join(',\n') + `;\n\n`;
  }

  // 4. Measurement Profiles & Measurements
  sql += `-- Table: measurement_profiles\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`measurement_profiles\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`customer_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`profile_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`gender\` VARCHAR(20) NOT NULL,\n`;
  sql += `  \`unit\` VARCHAR(20) NOT NULL DEFAULT 'inch',\n`;
  sql += `  \`notes\` TEXT DEFAULT NULL,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  KEY \`idx_mprofiles_customer\` (\`customer_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.measurement_profiles && data.measurement_profiles.length > 0) {
    sql += `REPLACE INTO \`measurement_profiles\` (\`id\`, \`customer_id\`, \`profile_name\`, \`gender\`, \`unit\`, \`notes\`, \`created_at\`) VALUES\n`;
    sql += data.measurement_profiles.map(mp =>
      `(${escapeSqlString(mp.id)}, ${escapeSqlString(mp.customer_id)}, ${escapeSqlString(mp.profile_name)}, ${escapeSqlString(mp.gender)}, ${escapeSqlString(mp.unit)}, ${escapeSqlString(mp.notes)}, ${escapeSqlString(mp.created_at)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: measurements\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`measurements\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`profile_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`garment_type\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`field_name\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`value\` DECIMAL(8,2) NOT NULL,\n`;
  sql += `  \`unit\` VARCHAR(20) NOT NULL DEFAULT 'inch',\n`;
  sql += `  KEY \`idx_measurements_profile\` (\`profile_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.measurements && data.measurements.length > 0) {
    sql += `REPLACE INTO \`measurements\` (\`id\`, \`profile_id\`, \`garment_type\`, \`field_name\`, \`value\`, \`unit\`) VALUES\n`;
    sql += data.measurements.map(m =>
      `(${escapeSqlString(m.id)}, ${escapeSqlString(m.profile_id)}, ${escapeSqlString(m.garment_type)}, ${escapeSqlString(m.field_name)}, ${escapeSqlNumber(m.value, 0)}, ${escapeSqlString(m.unit)})`
    ).join(',\n') + `;\n\n`;
  }

  // 5. Garments Table
  sql += `-- Table: garments\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`garments\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`slug\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`name_bn\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`name_en\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`gender\` VARCHAR(20) NOT NULL DEFAULT 'men',\n`;
  sql += `  \`base_price\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`fabric_yards\` DECIMAL(5,2) DEFAULT 2.50,\n`;
  sql += `  \`delivery_days\` INT DEFAULT 4,\n`;
  sql += `  \`measurement_schema\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`image_url\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`is_active\` TINYINT(1) DEFAULT 1,\n`;
  sql += `  UNIQUE KEY \`idx_garments_slug\` (\`slug\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.garments && data.garments.length > 0) {
    sql += `REPLACE INTO \`garments\` (\`id\`, \`slug\`, \`name_bn\`, \`name_en\`, \`gender\`, \`base_price\`, \`fabric_yards\`, \`delivery_days\`, \`measurement_schema\`, \`image_url\`, \`is_active\`) VALUES\n`;
    sql += data.garments.map(g =>
      `(${escapeSqlString(g.id)}, ${escapeSqlString(g.slug)}, ${escapeSqlString(g.name_bn)}, ${escapeSqlString(g.name_en)}, ${escapeSqlString(g.gender)}, ${escapeSqlNumber(g.base_price, 0)}, ${escapeSqlNumber(g.fabric_yards, 2.5)}, ${escapeSqlNumber(g.delivery_days, 4)}, ${escapeSqlString(g.measurement_schema)}, ${escapeSqlString(g.image_url)}, ${g.is_active ? 1 : 0})`
    ).join(',\n') + `;\n\n`;
  }

  // 6. Relational Orders, Order Items & Status History
  sql += `-- Table: relational_orders\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`relational_orders\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_number\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`customer_id\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`guest_phone\` VARCHAR(50) DEFAULT NULL,\n`;
  sql += `  \`status\` VARCHAR(100) NOT NULL DEFAULT 'pickup_scheduled',\n`;
  sql += `  \`payment_status\` VARCHAR(100) NOT NULL DEFAULT 'pending',\n`;
  sql += `  \`payment_method\` VARCHAR(100) DEFAULT 'cod',\n`;
  sql += `  \`subtotal\` DECIMAL(10,2) DEFAULT 0.00,\n`;
  sql += `  \`delivery_charge\` DECIMAL(10,2) DEFAULT 0.00,\n`;
  sql += `  \`total\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`pickup_address_id\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`delivery_address_id\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`pickup_date\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`pickup_time_slot\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`expected_delivery_date\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`special_instructions\` TEXT DEFAULT NULL,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`updated_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  UNIQUE KEY \`idx_rel_orders_num\` (\`order_number\`),\n`;
  sql += `  KEY \`idx_rel_orders_customer\` (\`customer_id\`),\n`;
  sql += `  KEY \`idx_rel_orders_status\` (\`status\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.relational_orders && data.relational_orders.length > 0) {
    sql += `REPLACE INTO \`relational_orders\` (\`id\`, \`order_number\`, \`customer_id\`, \`guest_phone\`, \`status\`, \`payment_status\`, \`payment_method\`, \`subtotal\`, \`delivery_charge\`, \`total\`, \`pickup_address_id\`, \`delivery_address_id\`, \`pickup_date\`, \`pickup_time_slot\`, \`expected_delivery_date\`, \`special_instructions\`, \`created_at\`, \`updated_at\`) VALUES\n`;
    sql += data.relational_orders.map(ro =>
      `(${escapeSqlString(ro.id)}, ${escapeSqlString(ro.order_number)}, ${escapeSqlString(ro.customer_id)}, ${escapeSqlString(ro.guest_phone)}, ${escapeSqlString(ro.status)}, ${escapeSqlString(ro.payment_status)}, ${escapeSqlString(ro.payment_method)}, ${escapeSqlNumber(ro.subtotal, 0)}, ${escapeSqlNumber(ro.delivery_charge, 0)}, ${escapeSqlNumber(ro.total, 0)}, ${escapeSqlString(ro.pickup_address_id)}, ${escapeSqlString(ro.delivery_address_id)}, ${escapeSqlString(ro.pickup_date)}, ${escapeSqlString(ro.pickup_time_slot)}, ${escapeSqlString(ro.expected_delivery_date)}, ${escapeSqlString(ro.special_instructions)}, ${escapeSqlString(ro.created_at)}, ${escapeSqlString(ro.updated_at)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: order_items\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`order_items\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`garment_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`quantity\` INT NOT NULL DEFAULT 1,\n`;
  sql += `  \`unit_price\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`fabric_provided\` TINYINT(1) DEFAULT 1,\n`;
  sql += `  \`fabric_photo_url\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`measurements_snapshot\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`notes\` TEXT DEFAULT NULL,\n`;
  sql += `  KEY \`idx_order_items_order\` (\`order_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.order_items && data.order_items.length > 0) {
    sql += `REPLACE INTO \`order_items\` (\`id\`, \`order_id\`, \`garment_id\`, \`quantity\`, \`unit_price\`, \`fabric_provided\`, \`fabric_photo_url\`, \`measurements_snapshot\`, \`notes\`) VALUES\n`;
    sql += data.order_items.map(oi =>
      `(${escapeSqlString(oi.id)}, ${escapeSqlString(oi.order_id)}, ${escapeSqlString(oi.garment_id)}, ${escapeSqlNumber(oi.quantity, 1)}, ${escapeSqlNumber(oi.unit_price, 0)}, ${oi.fabric_provided ? 1 : 0}, ${escapeSqlString(oi.fabric_photo_url)}, ${escapeSqlString(oi.measurements_snapshot)}, ${escapeSqlString(oi.notes)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: order_status_history\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`order_status_history\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`status\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`changed_by\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`changed_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`note\` TEXT DEFAULT NULL,\n`;
  sql += `  KEY \`idx_order_history_order\` (\`order_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.order_status_history && data.order_status_history.length > 0) {
    sql += `REPLACE INTO \`order_status_history\` (\`id\`, \`order_id\`, \`status\`, \`changed_by\`, \`changed_at\`, \`note\`) VALUES\n`;
    sql += data.order_status_history.map(h =>
      `(${escapeSqlString(h.id)}, ${escapeSqlString(h.order_id)}, ${escapeSqlString(h.status)}, ${escapeSqlString(h.changed_by)}, ${escapeSqlString(h.changed_at)}, ${escapeSqlString(h.note)})`
    ).join(',\n') + `;\n\n`;
  }

  // 7. Payments, Deliveries, Staff & Notifications
  sql += `-- Table: payments\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`payments\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`provider\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`provider_txn_id\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`amount\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`status\` VARCHAR(100) NOT NULL DEFAULT 'completed',\n`;
  sql += `  \`raw_response\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  KEY \`idx_payments_order\` (\`order_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.payments && data.payments.length > 0) {
    sql += `REPLACE INTO \`payments\` (\`id\`, \`order_id\`, \`provider\`, \`provider_txn_id\`, \`amount\`, \`status\`, \`raw_response\`, \`created_at\`) VALUES\n`;
    sql += data.payments.map(p =>
      `(${escapeSqlString(p.id)}, ${escapeSqlString(p.order_id)}, ${escapeSqlString(p.provider)}, ${escapeSqlString(p.provider_txn_id)}, ${escapeSqlNumber(p.amount, 0)}, ${escapeSqlString(p.status)}, ${escapeSqlString(p.raw_response)}, ${escapeSqlString(p.created_at)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: deliveries\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`deliveries\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`type\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`staff_id\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`status\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`scheduled_at\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`completed_at\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`otp\` VARCHAR(20) DEFAULT NULL,\n`;
  sql += `  \`proof_photo_url\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  KEY \`idx_deliveries_order\` (\`order_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.deliveries && data.deliveries.length > 0) {
    sql += `REPLACE INTO \`deliveries\` (\`id\`, \`order_id\`, \`type\`, \`staff_id\`, \`status\`, \`scheduled_at\`, \`completed_at\`, \`otp\`, \`proof_photo_url\`) VALUES\n`;
    sql += data.deliveries.map(d =>
      `(${escapeSqlString(d.id)}, ${escapeSqlString(d.order_id)}, ${escapeSqlString(d.type)}, ${escapeSqlString(d.staff_id)}, ${escapeSqlString(d.status)}, ${escapeSqlString(d.scheduled_at)}, ${escapeSqlString(d.completed_at)}, ${escapeSqlString(d.otp)}, ${escapeSqlString(d.proof_photo_url)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: notifications\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`notifications\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_id\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`channel\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`recipient\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`template\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`status\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`sent_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  KEY \`idx_notifications_order\` (\`order_id\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.notifications && data.notifications.length > 0) {
    sql += `REPLACE INTO \`notifications\` (\`id\`, \`order_id\`, \`channel\`, \`recipient\`, \`template\`, \`status\`, \`sent_at\`) VALUES\n`;
    sql += data.notifications.map(n =>
      `(${escapeSqlString(n.id)}, ${escapeSqlString(n.order_id)}, ${escapeSqlString(n.channel)}, ${escapeSqlString(n.recipient)}, ${escapeSqlString(n.template)}, ${escapeSqlString(n.status)}, ${escapeSqlString(n.sent_at)})`
    ).join(',\n') + `;\n\n`;
  }

  // 8. Ready-Made Commerce Tables
  sql += `-- Table: ready_made_categories\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`ready_made_categories\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`slug\` VARCHAR(150) NOT NULL,\n`;
  sql += `  \`name_en\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`name_bn\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`department\` VARCHAR(50) DEFAULT 'clothes',\n`;
  sql += `  \`gender\` VARCHAR(30) DEFAULT 'unisex',\n`;
  sql += `  \`is_active\` TINYINT(1) DEFAULT 1,\n`;
  sql += `  UNIQUE KEY \`idx_rm_cat_slug\` (\`slug\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.ready_made_categories && data.ready_made_categories.length > 0) {
    sql += `REPLACE INTO \`ready_made_categories\` (\`id\`, \`slug\`, \`name_en\`, \`name_bn\`, \`department\`, \`gender\`, \`is_active\`) VALUES\n`;
    sql += data.ready_made_categories.map((cat: any) =>
      `(${escapeSqlString(cat.id)}, ${escapeSqlString(cat.slug)}, ${escapeSqlString(cat.name_en)}, ${escapeSqlString(cat.name_bn)}, ${escapeSqlString(cat.department || 'clothes')}, ${escapeSqlString(cat.gender || 'unisex')}, ${cat.is_active === false ? 0 : 1})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: ready_made_products\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`ready_made_products\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`slug\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`department\` VARCHAR(50) DEFAULT 'clothes',\n`;
  sql += `  \`category\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`category_slug\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`name_en\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`name_bn\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`description_en\` TEXT,\n`;
  sql += `  \`description_bn\` TEXT,\n`;
  sql += `  \`fabric_description\` TEXT,\n`;
  sql += `  \`base_price\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`sale_price\` DECIMAL(10,2) DEFAULT NULL,\n`;
  sql += `  \`status\` VARCHAR(50) DEFAULT 'published',\n`;
  sql += `  \`featured\` TINYINT(1) DEFAULT 0,\n`;
  sql += `  \`rating\` DECIMAL(3,2) DEFAULT 5.00,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`updated_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  UNIQUE KEY \`idx_rmp_slug\` (\`slug\`),\n`;
  sql += `  KEY \`idx_rmp_category\` (\`category_slug\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.ready_made_products && data.ready_made_products.length > 0) {
    sql += `REPLACE INTO \`ready_made_products\` (\`id\`, \`slug\`, \`department\`, \`category\`, \`category_slug\`, \`name_en\`, \`name_bn\`, \`description_en\`, \`description_bn\`, \`fabric_description\`, \`base_price\`, \`sale_price\`, \`status\`, \`featured\`, \`rating\`, \`created_at\`, \`updated_at\`) VALUES\n`;
    sql += data.ready_made_products.map((rmp: any) =>
      `(${escapeSqlString(rmp.id)}, ${escapeSqlString(rmp.slug)}, ${escapeSqlString(rmp.department || 'clothes')}, ${escapeSqlString(rmp.category)}, ${escapeSqlString(rmp.category_slug)}, ${escapeSqlString(rmp.name_en)}, ${escapeSqlString(rmp.name_bn)}, ${escapeSqlString(rmp.description_en)}, ${escapeSqlString(rmp.description_bn)}, ${escapeSqlString(rmp.fabric_description)}, ${escapeSqlNumber(rmp.base_price, 0)}, ${escapeSqlNumber(rmp.sale_price, null)}, ${escapeSqlString(rmp.status)}, ${rmp.featured ? 1 : 0}, ${escapeSqlNumber(rmp.rating, 5.0)}, ${escapeSqlString(rmp.created_at)}, ${escapeSqlString(rmp.updated_at)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: product_variants\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`product_variants\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`product_id\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`sku\` VARCHAR(120) NOT NULL,\n`;
  sql += `  \`size\` VARCHAR(50) DEFAULT NULL,\n`;
  sql += `  \`color\` VARCHAR(80) DEFAULT NULL,\n`;
  sql += `  \`stock_quantity\` INT NOT NULL DEFAULT 0,\n`;
  sql += `  \`price_adjustment\` DECIMAL(10,2) DEFAULT 0.00,\n`;
  sql += `  KEY \`idx_variants_product\` (\`product_id\`),\n`;
  sql += `  KEY \`idx_variants_sku\` (\`sku\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.product_variants && data.product_variants.length > 0) {
    sql += `REPLACE INTO \`product_variants\` (\`id\`, \`product_id\`, \`sku\`, \`size\`, \`color\`, \`stock_quantity\`, \`price_adjustment\`) VALUES\n`;
    sql += data.product_variants.map((v: any) =>
      `(${escapeSqlString(v.id)}, ${escapeSqlString(v.product_id)}, ${escapeSqlString(v.sku)}, ${escapeSqlString(v.size ?? null)}, ${escapeSqlString(v.color ?? null)}, ${escapeSqlNumber(v.stock_quantity, 0)}, ${escapeSqlNumber(v.price_adjustment, 0)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: ready_made_orders\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`ready_made_orders\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`order_number\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`customer_name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`customer_phone\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`status\` VARCHAR(50) NOT NULL DEFAULT 'pending',\n`;
  sql += `  \`payment_status\` VARCHAR(50) NOT NULL DEFAULT 'pending',\n`;
  sql += `  \`payment_method\` VARCHAR(50) DEFAULT 'cod',\n`;
  sql += `  \`subtotal\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`delivery_charge\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`discount\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`total\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`created_at\` VARCHAR(100) NOT NULL,\n`;
  sql += `  UNIQUE KEY \`idx_rm_orders_num\` (\`order_number\`),\n`;
  sql += `  KEY \`idx_rm_orders_phone\` (\`customer_phone\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.ready_made_orders && data.ready_made_orders.length > 0) {
    sql += `REPLACE INTO \`ready_made_orders\` (\`id\`, \`order_number\`, \`customer_name\`, \`customer_phone\`, \`status\`, \`payment_status\`, \`payment_method\`, \`subtotal\`, \`delivery_charge\`, \`discount\`, \`total\`, \`created_at\`) VALUES\n`;
    sql += data.ready_made_orders.map((o: any) =>
      `(${escapeSqlString(o.id)}, ${escapeSqlString(o.order_number)}, ${escapeSqlString(o.customer_name)}, ${escapeSqlString(o.customer_phone)}, ${escapeSqlString(o.status)}, ${escapeSqlString(o.payment_status)}, ${escapeSqlString(o.payment_method)}, ${escapeSqlNumber(o.subtotal, 0)}, ${escapeSqlNumber(o.delivery_charge, 0)}, ${escapeSqlNumber(o.discount, 0)}, ${escapeSqlNumber(o.total, 0)}, ${escapeSqlString(o.created_at)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: coupons\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`coupons\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`code\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`discount_type\` VARCHAR(30) NOT NULL,\n`;
  sql += `  \`discount_value\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`min_order_amount\` DECIMAL(10,2) DEFAULT 0.00,\n`;
  sql += `  \`is_active\` TINYINT(1) DEFAULT 1,\n`;
  sql += `  UNIQUE KEY \`idx_coupons_code\` (\`code\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.coupons && data.coupons.length > 0) {
    sql += `REPLACE INTO \`coupons\` (\`id\`, \`code\`, \`discount_type\`, \`discount_value\`, \`min_order_amount\`, \`is_active\`) VALUES\n`;
    sql += data.coupons.map((cp: any) =>
      `(${escapeSqlString(cp.id)}, ${escapeSqlString(cp.code)}, ${escapeSqlString(cp.discount_type)}, ${escapeSqlNumber(cp.discount_value, 0)}, ${escapeSqlNumber(cp.min_order_amount, 0)}, ${cp.is_active === false ? 0 : 1})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: expenses\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`expenses\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`title\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`category\` VARCHAR(80) NOT NULL,\n`;
  sql += `  \`amount\` DECIMAL(10,2) NOT NULL DEFAULT 0.00,\n`;
  sql += `  \`date\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`notes\` TEXT DEFAULT NULL,\n`;
  sql += `  \`recordedBy\` VARCHAR(100) DEFAULT NULL\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.expenses && data.expenses.length > 0) {
    sql += `REPLACE INTO \`expenses\` (\`id\`, \`title\`, \`category\`, \`amount\`, \`date\`, \`notes\`, \`recordedBy\`) VALUES\n`;
    sql += data.expenses.map((ex: any) =>
      `(${escapeSqlString(ex.id)}, ${escapeSqlString(ex.title)}, ${escapeSqlString(ex.category)}, ${escapeSqlNumber(ex.amount, 0)}, ${escapeSqlString(ex.date)}, ${escapeSqlString(ex.notes ?? null)}, ${escapeSqlString(ex.recordedBy ?? null)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: contact_inquiries\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`contact_inquiries\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`ticketNumber\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`name\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`phone\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`email\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`subject\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`message\` TEXT NOT NULL,\n`;
  sql += `  \`status\` VARCHAR(30) NOT NULL DEFAULT 'new',\n`;
  sql += `  \`createdAt\` VARCHAR(100) NOT NULL\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.contactInquiries && data.contactInquiries.length > 0) {
    sql += `REPLACE INTO \`contact_inquiries\` (\`id\`, \`ticketNumber\`, \`name\`, \`phone\`, \`email\`, \`subject\`, \`message\`, \`status\`, \`createdAt\`) VALUES\n`;
    sql += data.contactInquiries.map((inq: any) =>
      `(${escapeSqlString(inq.id)}, ${escapeSqlString(inq.ticketNumber)}, ${escapeSqlString(inq.name)}, ${escapeSqlString(inq.phone)}, ${escapeSqlString(inq.email ?? null)}, ${escapeSqlString(inq.subject)}, ${escapeSqlString(inq.message)}, ${escapeSqlString(inq.status)}, ${escapeSqlString(inq.createdAt)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `-- Table: alteration_requests\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`alteration_requests\` (\n`;
  sql += `  \`id\` VARCHAR(100) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`ticketNumber\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`orderId\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`orderNumber\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`customerId\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`customerName\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`customerPhone\` VARCHAR(50) NOT NULL,\n`;
  sql += `  \`garmentName\` VARCHAR(255) NOT NULL,\n`;
  sql += `  \`issues\` LONGTEXT NOT NULL,\n`;
  sql += `  \`note\` TEXT DEFAULT NULL,\n`;
  sql += `  \`photoUrls\` LONGTEXT DEFAULT NULL,\n`;
  sql += `  \`pickupAddress\` TEXT DEFAULT NULL,\n`;
  sql += `  \`status\` VARCHAR(50) NOT NULL DEFAULT 'requested',\n`;
  sql += `  \`assignedRiderId\` VARCHAR(100) DEFAULT NULL,\n`;
  sql += `  \`assignedRiderName\` VARCHAR(255) DEFAULT NULL,\n`;
  sql += `  \`createdAt\` VARCHAR(100) NOT NULL,\n`;
  sql += `  \`updatedAt\` VARCHAR(100) NOT NULL,\n`;
  sql += `  UNIQUE KEY \`idx_alt_ticket\` (\`ticketNumber\`),\n`;
  sql += `  KEY \`idx_alt_order\` (\`orderNumber\`),\n`;
  sql += `  KEY \`idx_alt_status\` (\`status\`)\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  if (data.alteration_requests && data.alteration_requests.length > 0) {
    sql += `REPLACE INTO \`alteration_requests\` (\`id\`, \`ticketNumber\`, \`orderId\`, \`orderNumber\`, \`customerId\`, \`customerName\`, \`customerPhone\`, \`garmentName\`, \`issues\`, \`note\`, \`photoUrls\`, \`pickupAddress\`, \`status\`, \`assignedRiderId\`, \`assignedRiderName\`, \`createdAt\`, \`updatedAt\`) VALUES\n`;
    sql += data.alteration_requests.map((ar: any) =>
      `(${escapeSqlString(ar.id)}, ${escapeSqlString(ar.ticketNumber)}, ${escapeSqlString(ar.orderId)}, ${escapeSqlString(ar.orderNumber)}, ${escapeSqlString(ar.customerId ?? null)}, ${escapeSqlString(ar.customerName)}, ${escapeSqlString(ar.customerPhone)}, ${escapeSqlString(ar.garmentName)}, ${escapeSqlString(ar.issues || [])}, ${escapeSqlString(ar.note || '')}, ${escapeSqlString(ar.photoUrls || [])}, ${escapeSqlString(ar.pickupAddress || '')}, ${escapeSqlString(ar.status)}, ${escapeSqlString(ar.assignedRiderId ?? null)}, ${escapeSqlString(ar.assignedRiderName ?? null)}, ${escapeSqlString(ar.createdAt)}, ${escapeSqlString(ar.updatedAt)})`
    ).join(',\n') + `;\n\n`;
  }

  sql += `SET FOREIGN_KEY_CHECKS = 1;\n`;
  sql += `-- ==============================================================================\n`;
  sql += `-- Hostinger MySQL Import Ready. Run in Hostinger phpMyAdmin -> SQL tab.\n`;
  sql += `-- ==============================================================================\n`;

  return sql;
}

schemaRouter.get('/export-sql', (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = getActorInfo(req);
    const sqlContent = generateHostingerSqlDump();
    recordBackupMetadata(actor.actorName);
    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_sql_downloaded',
        targetId: 'hostinger-sql',
        targetLabel: 'Hostinger MySQL (.SQL)',
        summary: `${actor.actorName} downloaded full Hostinger MySQL (.SQL) backup`,
        ...actor,
      });
    });

    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="digital_dorji_hostinger_${formatDateSlug()}.sql"`
    );
    res.send(sqlContent);
  } catch (err: any) {
    console.error('Error generating Hostinger SQL dump:', err);
    res.status(500).json({ error: 'Failed to generate SQL dump' });
  }
});

// ==============================================================================
// 15. Complete Full JSON Backup Export (v3 with SHA-256 Integrity Checksum)
// ==============================================================================
schemaRouter.get('/export-json', (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = getActorInfo(req);
    const pkg = buildFullBackupPackage(db.getData(), {
      exportedBy: actor.actorName,
      trigger: 'manual_download',
    });
    recordBackupMetadata(actor.actorName);
    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_json_downloaded',
        targetId: 'full-json-v3',
        targetLabel: 'Full Shop Backup (.JSON)',
        summary: `${actor.actorName} downloaded full v3 JSON backup (${pkg.summary.totalOrders} orders, ${pkg.summary.totalCustomers} customers, ${pkg.summary.collectionsCount} collections)`,
        ...actor,
        meta: {
          totalOrders: pkg.summary.totalOrders,
          totalCustomers: pkg.summary.totalCustomers,
          collectionsCount: pkg.summary.collectionsCount,
        },
      });
    });

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="digital_dorji_backup_${formatDateSlug()}.json"`
    );
    res.send(JSON.stringify(pkg, null, 2));
  } catch (err: any) {
    console.error('Error exporting full JSON backup:', err);
    res.status(500).json({ error: 'Failed to export full JSON backup' });
  }
});

// ==============================================================================
// 16. Excel-Friendly CSV Reports (Orders & Customers)
// ==============================================================================
schemaRouter.get('/export-csv', (req: AuthenticatedRequest, res: Response) => {
  try {
    const type = String(req.query.type || '').trim().toLowerCase();
    if (type !== 'orders' && type !== 'customers') {
      return res.status(400).json({
        error: 'Invalid CSV export type. Supported types: orders, customers.',
        code: 'INVALID_CSV_TYPE',
      });
    }

    const actor = getActorInfo(req);
    const data = db.getData();
    const csv = type === 'orders' ? generateOrdersCsv(data) : generateCustomersCsv(data);
    const filename =
      type === 'orders'
        ? `digital_dorji_orders_${formatDateSlug()}.csv`
        : `digital_dorji_customers_${formatDateSlug()}.csv`;

    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_csv_exported',
        targetId: `csv-${type}`,
        targetLabel: type === 'orders' ? 'Orders Excel Report (.CSV)' : 'Customers Excel Report (.CSV)',
        summary: `${actor.actorName} exported ${type === 'orders' ? 'Orders' : 'Customers'} CSV spreadsheet`,
        ...actor,
        meta: { exportType: type },
      });
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err: any) {
    console.error('Error exporting CSV report:', err);
    res.status(500).json({ error: 'Failed to export CSV report' });
  }
});

// ==============================================================================
// 17. Server-Side Auto-Safety Backup Snapshots (Rolling Max 5)
// ==============================================================================
schemaRouter.get('/snapshots', (_req: Request, res: Response) => {
  try {
    const snapshots = listSafetySnapshots();
    res.json({
      success: true,
      maxSnapshots: MAX_SAFETY_SNAPSHOTS,
      snapshots,
    });
  } catch (err: any) {
    console.error('Error listing safety snapshots:', err);
    res.status(500).json({ error: 'Failed to load safety backup points' });
  }
});

schemaRouter.post('/snapshots', (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = getActorInfo(req);
    const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 120) : '';
    const snapshot = createSafetySnapshot(db.getData(), {
      trigger: 'manual',
      actorName: actor.actorName,
      note: rawNote || 'Manual safety backup point',
    });
    recordBackupMetadata(actor.actorName);
    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_snapshot_created',
        targetId: snapshot.id,
        targetLabel: snapshot.note,
        summary: `${actor.actorName} created safety backup point (${snapshot.summary.totalOrders} orders, ${snapshot.summary.totalCustomers} customers)`,
        ...actor,
      });
    });

    res.status(201).json({
      success: true,
      snapshot,
      snapshots: listSafetySnapshots(),
    });
  } catch (err: any) {
    console.error('Error creating safety snapshot:', err);
    res.status(500).json({ error: 'Failed to create safety backup point' });
  }
});

schemaRouter.get('/snapshots/:id/download', (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    const found = readSafetySnapshot(id);
    if (!found) {
      return res.status(404).json({ error: 'Safety backup point not found', code: 'SNAPSHOT_NOT_FOUND' });
    }
    const actor = getActorInfo(req);
    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_snapshot_downloaded',
        targetId: found.id,
        targetLabel: found.pkg.note || found.id,
        summary: `${actor.actorName} downloaded safety backup point ${found.id}`,
        ...actor,
      });
    });

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${found.id}.json"`);
    res.send(found.rawJson);
  } catch (err: any) {
    console.error('Error downloading safety snapshot:', err);
    res.status(500).json({ error: 'Failed to download safety backup point' });
  }
});

schemaRouter.delete('/snapshots/:id', (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    const deleted = deleteSafetySnapshot(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Safety backup point not found', code: 'SNAPSHOT_NOT_FOUND' });
    }
    const actor = getActorInfo(req);
    db.mutate((d) => {
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_snapshot_deleted',
        targetId: id,
        targetLabel: id,
        summary: `${actor.actorName} deleted safety backup point ${id}`,
        ...actor,
      });
    });

    res.json({
      success: true,
      snapshots: listSafetySnapshots(),
    });
  } catch (err: any) {
    console.error('Error deleting safety snapshot:', err);
    res.status(500).json({ error: 'Failed to delete safety backup point' });
  }
});

// ==============================================================================
// 18. Secure Backup Restore Preview & Password-Protected Atomic Restore
// ==============================================================================
schemaRouter.post('/restore/preview', (req: AuthenticatedRequest, res: Response) => {
  try {
    const { backup, snapshotId } = req.body || {};
    let payloadToValidate: unknown = backup;
    let sourceType: 'file' | 'snapshot' = 'file';
    let resolvedSnapshotId: string | undefined;

    if (typeof snapshotId === 'string' && snapshotId.trim()) {
      const found = readSafetySnapshot(snapshotId.trim());
      if (!found) {
        return res.status(404).json({
          error: 'Safety backup point not found.',
          code: 'SNAPSHOT_NOT_FOUND',
        });
      }
      payloadToValidate = found.pkg;
      sourceType = 'snapshot';
      resolvedSnapshotId = found.id;
    }

    const validation = validateAndParseBackupPayload(payloadToValidate);
    if (!validation.valid || !validation.summary) {
      return res.status(400).json({
        error: validation.error || 'Invalid backup file.',
        code: validation.code || 'INVALID_BACKUP',
      });
    }

    const currentSummary = computeBusinessSummary(db.getData());

    res.json({
      success: true,
      sourceType,
      snapshotId: resolvedSnapshotId,
      formatVersion: validation.formatVersion,
      exportedAt: validation.exportedAt,
      exportedBy: validation.exportedBy,
      checksumVerified: validation.checksumVerified,
      incomingSummary: validation.summary,
      currentSummary,
    });
  } catch (err: any) {
    console.error('Error previewing backup restore:', err);
    res.status(500).json({ error: 'Failed to inspect backup file' });
  }
});

schemaRouter.post('/restore', restoreRateLimiter, (req: AuthenticatedRequest, res: Response) => {
  try {
    const { password, backup, snapshotId } = req.body || {};
    const actor = getActorInfo(req);

    // 1. Strict server-side Master Admin password verification
    if (typeof password !== 'string' || !password.trim()) {
      return res.status(400).json({
        error: 'Master Admin password is required to confirm restore.',
        code: 'PASSWORD_REQUIRED',
      });
    }

    const liveData = db.getData();
    const currentAdmin = (liveData.users || []).find(
      (u) => u.id === req.user?.id && u.role === 'admin' && u.active !== false
    );
    if (!currentAdmin || !verifyPassword(password, currentAdmin.password).valid) {
      return res.status(401).json({
        error: 'Incorrect Master Admin password. Restore cancelled.',
        code: 'INVALID_ADMIN_PASSWORD',
      });
    }

    // 2. Resolve and strictly validate incoming backup package
    let payloadToValidate: unknown = backup;
    let sourceLabel = 'Uploaded Backup File (.JSON)';
    if (typeof snapshotId === 'string' && snapshotId.trim()) {
      const found = readSafetySnapshot(snapshotId.trim());
      if (!found) {
        return res.status(404).json({
          error: 'Safety backup point not found.',
          code: 'SNAPSHOT_NOT_FOUND',
        });
      }
      payloadToValidate = found.pkg;
      sourceLabel = `Safety Point (${found.id})`;
    }

    const validation = validateAndParseBackupPayload(payloadToValidate);
    if (!validation.valid || !validation.normalizedCollections || !validation.summary) {
      return res.status(400).json({
        error: validation.error || 'Backup validation failed.',
        code: validation.code || 'INVALID_BACKUP',
      });
    }

    // 3. Create automatic Pre-Restore Safety Snapshot BEFORE mutating live database
    const preRestoreSnapshot = createSafetySnapshot(liveData, {
      trigger: 'pre_restore',
      actorName: actor.actorName,
      note: `Auto safety copy before restoring ${sourceLabel}`,
    });

    // 4. Atomically restore ONLY allowlisted collections while preserving active login sessions
    const restoredCollections = validation.normalizedCollections;
    db.mutate((d) => {
      const preservedSessions = Array.isArray(d.sessions) ? [...d.sessions] : [];

      for (const key of BACKUP_COLLECTION_KEYS) {
        if (Object.prototype.hasOwnProperty.call(restoredCollections, key)) {
          (d as any)[key] = restoredCollections[key];
        }
      }

      // Preserve active sessions so the Master Admin stays seamlessly logged in
      d.sessions = preservedSessions;

      // Guarantee currently authenticated Master Admin still exists & stays active
      if (!Array.isArray(d.users)) {
        d.users = [];
      }
      const existingRestoredAdmin = d.users.find((u) => u.id === currentAdmin.id);
      if (!existingRestoredAdmin) {
        d.users.unshift({ ...currentAdmin, active: true });
      } else {
        existingRestoredAdmin.active = true;
      }

      // Record restore event in the restored audit log so there is always an unbroken audit trail
      appendAuditLog(d, {
        category: 'settings',
        action: 'backup_restored',
        targetId: typeof snapshotId === 'string' && snapshotId.trim() ? snapshotId.trim() : 'uploaded-json',
        targetLabel: sourceLabel,
        summary: `${actor.actorName} restored shop data from ${sourceLabel} (pre-restore safety copy: ${preRestoreSnapshot.id})`,
        ...actor,
        meta: {
          preRestoreSnapshotId: preRestoreSnapshot.id,
          restoredOrders: validation.summary?.totalOrders || 0,
          restoredCustomers: validation.summary?.totalCustomers || 0,
        },
      });
    });

    const newSummary = computeBusinessSummary(db.getData());

    res.json({
      success: true,
      message: 'Shop data restored successfully.',
      preRestoreSnapshot,
      summary: newSummary,
      snapshots: listSafetySnapshots(),
    });
  } catch (err: any) {
    console.error('Error restoring backup:', err);
    res.status(500).json({ error: 'Failed to restore backup data' });
  }
});


