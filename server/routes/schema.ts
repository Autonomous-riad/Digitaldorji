import { Router, Request, Response } from 'express';
import { db, Customer, Address, MeasurementProfile, Measurement, Garment, RelationalOrder, OrderItem, OrderStatusHistoryItem, Payment, Delivery, Staff, Notification } from '../db';
import { requireAdmin, hashPassword } from '../auth';
import { MYSQL_COLLECTION_KEYS } from '../lib/mysqlStorage';

export const schemaRouter = Router();

// Strictly protect all schema inspection, mutation, and SQL export endpoints (Master Admin only)
schemaRouter.use(requireAdmin);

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

  res.json({
    database: 'PostgreSQL / Supabase Relational Model',
    version: '1.0.0',
    total_tables: tables.length,
    tables
  });
});

// ==============================================================================
// 2. Customers
// ==============================================================================
schemaRouter.get('/customers', (req: Request, res: Response) => {
  res.json({ count: db.getCustomers().length, data: db.getCustomers() });
});

schemaRouter.post('/customers', (req: Request, res: Response) => {
  const { phone, email, name } = req.body;
  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and phone are required.' });
  }

  const newCustomer: Customer = {
    id: `cust-${Date.now()}`,
    phone,
    email: email || null,
    name,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.mutate(d => {
    d.customers.push(newCustomer);
  });

  res.status(201).json({ message: 'Customer created', customer: newCustomer });
});

// ==============================================================================
// 3. Addresses
// ==============================================================================
schemaRouter.get('/addresses', (req: Request, res: Response) => {
  const { customer_id } = req.query;
  let list = db.getAddresses();
  if (customer_id) {
    list = list.filter(a => a.customer_id === customer_id);
  }
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/addresses', (req: Request, res: Response) => {
  const { customer_id, label, district, thana, area, street, landmark, is_default } = req.body;
  if (!customer_id || !district || !area || !street) {
    return res.status(400).json({ error: 'customer_id, district, area, and street are required.' });
  }

  const newAddress: Address = {
    id: `addr-${Date.now()}`,
    customer_id,
    label: label || 'Home',
    district,
    thana: thana || null,
    area,
    street,
    landmark: landmark || null,
    is_default: Boolean(is_default),
    created_at: new Date().toISOString()
  };

  db.mutate(d => {
    if (newAddress.is_default) {
      d.addresses.forEach(a => {
        if (a.customer_id === customer_id) a.is_default = false;
      });
    }
    d.addresses.push(newAddress);
  });

  res.status(201).json({ message: 'Address created', address: newAddress });
});

// ==============================================================================
// 4. Measurement Profiles
// ==============================================================================
schemaRouter.get('/measurement-profiles', (req: Request, res: Response) => {
  const { customer_id } = req.query;
  let list = db.getMeasurementProfiles();
  if (customer_id) {
    list = list.filter(p => p.customer_id === customer_id);
  }
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/measurement-profiles', (req: Request, res: Response) => {
  const { customer_id, profile_name, gender, unit, notes } = req.body;
  if (!customer_id || !profile_name || !gender) {
    return res.status(400).json({ error: 'customer_id, profile_name, and gender are required.' });
  }

  const newProfile: MeasurementProfile = {
    id: `prof-${Date.now()}`,
    customer_id,
    profile_name,
    gender: gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men',
    unit: unit === 'cm' ? 'cm' : 'inch',
    notes: notes || null,
    created_at: new Date().toISOString()
  };

  db.mutate(d => {
    d.measurement_profiles.push(newProfile);
  });

  res.status(201).json({ message: 'Measurement profile created', profile: newProfile });
});

// ==============================================================================
// 5. Measurements
// ==============================================================================
schemaRouter.get('/measurements', (req: Request, res: Response) => {
  const { profile_id } = req.query;
  let list = db.getMeasurements();
  if (profile_id) {
    list = list.filter(m => m.profile_id === profile_id);
  }
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/measurements', (req: Request, res: Response) => {
  const { profile_id, garment_type, field_name, value, unit } = req.body;
  if (!profile_id || !garment_type || !field_name || value === undefined) {
    return res.status(400).json({ error: 'profile_id, garment_type, field_name, and value are required.' });
  }

  const newMeasurement: Measurement = {
    id: `meas-${Date.now()}`,
    profile_id,
    garment_type,
    field_name,
    value: Number(value),
    unit: unit === 'cm' ? 'cm' : 'inch'
  };

  db.mutate(d => {
    // replace if field already exists for profile
    const existingIdx = d.measurements.findIndex(
      m => m.profile_id === profile_id && m.garment_type === garment_type && m.field_name === field_name
    );
    if (existingIdx >= 0) {
      d.measurements[existingIdx] = newMeasurement;
    } else {
      d.measurements.push(newMeasurement);
    }
  });

  res.status(201).json({ message: 'Measurement saved', measurement: newMeasurement });
});

// ==============================================================================
// 6. Garments
// ==============================================================================
schemaRouter.get('/garments', (req: Request, res: Response) => {
  res.json({ count: db.getGarments().length, data: db.getGarments() });
});

schemaRouter.post('/garments', (req: Request, res: Response) => {
  const { slug, name_bn, name_en, gender, base_price, fabric_yards, delivery_days, measurement_schema, image_url } = req.body;
  if (!slug || !name_bn || !name_en || !base_price) {
    return res.status(400).json({ error: 'slug, name_bn, name_en, and base_price are required.' });
  }

  const newGarment: Garment = {
    id: `garment-${Date.now()}`,
    slug,
    name_bn,
    name_en,
    gender: gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men',
    base_price: Number(base_price),
    fabric_yards: Number(fabric_yards || 2.5),
    delivery_days: Number(delivery_days || 4),
    measurement_schema: measurement_schema || [],
    image_url: image_url || null,
    is_active: true
  };

  db.mutate(d => {
    d.garments.push(newGarment);
  });

  res.status(201).json({ message: 'Garment catalog item created', garment: newGarment });
});

// ==============================================================================
// 7. Orders & Joined Relational View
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
// 8. Order Items
// ==============================================================================
schemaRouter.get('/order-items', (req: Request, res: Response) => {
  const { order_id } = req.query;
  let items = db.getOrderItems();
  if (order_id) {
    items = items.filter(i => i.order_id === order_id);
  }
  res.json({ count: items.length, data: items });
});

// ==============================================================================
// 9. Order Status History
// ==============================================================================
schemaRouter.get('/order-status-history', (req: Request, res: Response) => {
  const { order_id } = req.query;
  let list = db.getOrderStatusHistory();
  if (order_id) {
    list = list.filter(h => h.order_id === order_id);
  }
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/order-status-history', (req: Request, res: Response) => {
  const { order_id, status, changed_by, note } = req.body;
  if (!order_id || !status) {
    return res.status(400).json({ error: 'order_id and status are required.' });
  }

  const newHistory: OrderStatusHistoryItem = {
    id: `hist-${Date.now()}`,
    order_id,
    status,
    changed_by: changed_by || 'Staff',
    changed_at: new Date().toISOString(),
    note: note || null
  };

  db.mutate(d => {
    d.order_status_history.push(newHistory);
    // Also update order status
    const order = d.relational_orders.find(o => o.id === order_id);
    if (order) {
      order.status = status;
      order.updated_at = new Date().toISOString();
    }
  });

  res.status(201).json({ message: 'Order status updated', history: newHistory });
});

// ==============================================================================
// 10. Payments
// ==============================================================================
schemaRouter.get('/payments', (req: Request, res: Response) => {
  const { order_id } = req.query;
  let list = db.getPayments();
  if (order_id) {
    list = list.filter(p => p.order_id === order_id);
  }
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/payments', (req: Request, res: Response) => {
  const { order_id, provider, provider_txn_id, amount, status, raw_response } = req.body;
  if (!order_id || !provider || amount === undefined) {
    return res.status(400).json({ error: 'order_id, provider, and amount are required.' });
  }

  const newPayment: Payment = {
    id: `pay-${Date.now()}`,
    order_id,
    provider,
    provider_txn_id: provider_txn_id || null,
    amount: Number(amount),
    status: status || 'completed',
    raw_response: raw_response || null,
    created_at: new Date().toISOString()
  };

  db.mutate(d => {
    d.payments.push(newPayment);
    if (newPayment.status === 'completed') {
      const order = d.relational_orders.find(o => o.id === order_id);
      if (order) {
        order.payment_status = 'paid';
        order.updated_at = new Date().toISOString();
      }
    }
  });

  res.status(201).json({ message: 'Payment recorded', payment: newPayment });
});

// ==============================================================================
// 11. Deliveries
// ==============================================================================
schemaRouter.get('/deliveries', (req: Request, res: Response) => {
  const { order_id, staff_id } = req.query;
  let list = db.getDeliveries();
  if (order_id) list = list.filter(d => d.order_id === order_id);
  if (staff_id) list = list.filter(d => d.staff_id === staff_id);
  res.json({ count: list.length, data: list });
});

schemaRouter.post('/deliveries', (req: Request, res: Response) => {
  const { order_id, type, staff_id, status, scheduled_at, otp } = req.body;
  if (!order_id || !type) {
    return res.status(400).json({ error: 'order_id and type (pickup or delivery) are required.' });
  }

  const newDelivery: Delivery = {
    id: `del-${Date.now()}`,
    order_id,
    type: type === 'delivery' ? 'delivery' : 'pickup',
    staff_id: staff_id || null,
    status: status || 'scheduled',
    scheduled_at: scheduled_at || new Date().toISOString(),
    completed_at: null,
    otp: otp || Math.floor(1000 + Math.random() * 9000).toString(),
    proof_photo_url: null
  };

  db.mutate(d => {
    d.deliveries.push(newDelivery);
  });

  res.status(201).json({ message: 'Delivery dispatch scheduled', delivery: newDelivery });
});

// ==============================================================================
// 12. Staff
// ==============================================================================
schemaRouter.get('/staff', (req: Request, res: Response) => {
  res.json({ count: db.getRelationalStaff().length, data: db.getRelationalStaff() });
});

// ==============================================================================
// 13. Notifications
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
  sql += `-- Includes: live app store (dd_collections, all 33 collections) + relational tables\n`;
  sql += `-- ==============================================================================\n\n`;

  sql += `SET FOREIGN_KEY_CHECKS = 0;\n`;
  sql += `SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";\n`;
  sql += `SET NAMES utf8mb4;\n\n`;

  // 0. Live Node.js App Collection Store (all 33 collections — authoritative store read by mysql2)
  sql += `-- Table: dd_collections (Live Node.js mysql2 persistence table for all 33 collections)\n`;
  sql += `CREATE TABLE IF NOT EXISTS \`dd_collections\` (\n`;
  sql += `  \`collection_key\` VARCHAR(64) NOT NULL PRIMARY KEY,\n`;
  sql += `  \`payload\` LONGTEXT NOT NULL,\n`;
  sql += `  \`record_count\` INT NOT NULL DEFAULT 0,\n`;
  sql += `  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP\n`;
  sql += `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;\n\n`;

  const collectionRows: string[] = [];
  for (const key of MYSQL_COLLECTION_KEYS) {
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

schemaRouter.get('/export-sql', (req: Request, res: Response) => {
  try {
    const sqlContent = generateHostingerSqlDump();
    res.setHeader('Content-Type', 'application/sql');
    res.setHeader('Content-Disposition', 'attachment; filename="digital_dorji_hostinger_db.sql"');
    res.send(sqlContent);
  } catch (err: any) {
    console.error('Error generating Hostinger SQL dump:', err);
    res.status(500).json({ error: 'Failed to generate SQL dump' });
  }
});

