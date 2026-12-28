import fs from 'fs';
import path from 'path';
import mysql, { Pool, PoolOptions, RowDataPacket } from 'mysql2/promise';

/**
 * Explicit allowlist of top-level DatabaseSchema collection keys persisted in Hostinger MySQL.
 * Keeps persistence strictly confined to known schema keys.
 */
export const MYSQL_COLLECTION_KEYS = [
  'users',
  'staff',
  'settings',
  'orders',
  'savedMeasurements',
  'pickups',
  'garments_catalog',
  'fabrics_catalog',
  'sessions',
  'expenses',
  'contactInquiries',
  'customers',
  'addresses',
  'measurement_profiles',
  'measurements',
  'garments',
  'relational_orders',
  'order_items',
  'order_status_history',
  'payments',
  'deliveries',
  'relational_staff',
  'notifications',
  'ready_made_categories',
  'ready_made_products',
  'product_variants',
  'product_images',
  'customization_groups',
  'ready_made_orders',
  'ready_made_order_items',
  'inventory_transactions',
  'coupons',
  'product_libraries',
  'alteration_requests',
  'auditLogs',
] as const;

export type MysqlCollectionKey = (typeof MYSQL_COLLECTION_KEYS)[number];

export interface StorageStatus {
  mode: 'mysql' | 'json';
  configured: boolean;
  connected: boolean;
  database: string | null;
  collectionsCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

const COLLECTION_KEY_SET = new Set<string>(MYSQL_COLLECTION_KEYS);

const CREATE_COLLECTIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS \`dd_collections\` (
  \`collection_key\` VARCHAR(64) NOT NULL PRIMARY KEY,
  \`payload\` LONGTEXT NOT NULL,
  \`record_count\` INT NOT NULL DEFAULT 0,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
`;

let envLoaded = false;

/**
 * Lightweight zero-dependency .env loader for Hostinger Node.js hosting.
 * Never overwrites environment variables already configured in hPanel / process.env.
 */
export function loadEnvFileIfPresent(): void {
  if (envLoaded) return;
  envLoaded = true;

  try {
    const envPath = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;

    const raw = fs.readFileSync(envPath, 'utf-8');
    const lines = raw.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = line.slice(0, eqIdx).trim();
      if (!/^[A-Z0-9_]+$/i.test(key)) continue;
      if (process.env[key] !== undefined && process.env[key] !== '') continue;

      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  } catch (err) {
    console.warn('Could not read .env file (using process.env):', (err as Error).message);
  }
}

function parseMysqlPoolConfig(): { poolOptions: PoolOptions; databaseName: string } | null {
  loadEnvFileIfPresent();

  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  const dbHost = (process.env.DB_HOST || '').trim();
  const dbUser = (process.env.DB_USER || '').trim();
  const dbName = (process.env.DB_NAME || '').trim();
  const dbPassword = process.env.DB_PASSWORD ?? '';
  const dbPort = Number.parseInt(process.env.DB_PORT || '3306', 10) || 3306;
  const connectionLimit = Math.min(
    20,
    Math.max(2, Number.parseInt(process.env.DB_CONNECTION_LIMIT || '8', 10) || 8)
  );
  const useSsl = (process.env.DB_SSL || '').toLowerCase() === 'true';
  const sslRejectUnauthorized = (process.env.DB_SSL_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false';

  const baseOptions: PoolOptions = {
    waitForConnections: true,
    connectionLimit,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    connectTimeout: 10000,
    charset: 'utf8mb4',
    ...(useSsl ? { ssl: { rejectUnauthorized: sslRejectUnauthorized } } : {}),
  };

  if (databaseUrl && /^mysql2?:\/\//i.test(databaseUrl)) {
    try {
      const parsed = new URL(databaseUrl);
      const parsedDb = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
      if (!parsed.hostname || !parsedDb) return null;
      return {
        databaseName: parsedDb,
        poolOptions: {
          ...baseOptions,
          host: parsed.hostname,
          port: parsed.port ? Number.parseInt(parsed.port, 10) || 3306 : 3306,
          user: decodeURIComponent(parsed.username || ''),
          password: decodeURIComponent(parsed.password || ''),
          database: parsedDb,
        },
      };
    } catch {
      console.error('Invalid DATABASE_URL format; skipping MySQL connection.');
      return null;
    }
  }

  if (!dbHost || !dbUser || !dbName) {
    return null;
  }

  return {
    databaseName: dbName,
    poolOptions: {
      ...baseOptions,
      host: dbHost,
      port: dbPort,
      user: dbUser,
      password: dbPassword,
      database: dbName,
    },
  };
}

class MysqlStorageAdapter {
  private pool: Pool | null = null;
  private databaseName: string | null = null;
  private configured = false;
  private connected = false;
  private lastSyncAt: string | null = null;
  private lastError: string | null = null;
  private lastSerializedByKey = new Map<string, string>();
  private inFlightSync: Promise<void> | null = null;
  private pendingSnapshot: Record<string, unknown> | null = null;

  public async connect(): Promise<boolean> {
    const config = parseMysqlPoolConfig();
    if (!config) {
      this.configured = false;
      this.connected = false;
      return false;
    }

    this.configured = true;
    this.databaseName = config.databaseName;

    try {
      this.pool = mysql.createPool(config.poolOptions);
      await this.pool.query('SELECT 1');
      await this.pool.query(CREATE_COLLECTIONS_TABLE_SQL);
      this.connected = true;
      this.lastError = null;
      console.log(`Connected to Hostinger MySQL database "${this.databaseName}" (table dd_collections ready).`);
      return true;
    } catch (err: any) {
      this.connected = false;
      this.lastError = err?.code || 'MYSQL_CONNECTION_FAILED';
      if (this.pool) {
        try {
          await this.pool.end();
        } catch {
          // ignore cleanup error
        }
        this.pool = null;
      }
      console.log(
        `MySQL host unreachable in this environment (${this.lastError}); using local JSON storage.`
      );
      return false;
    }
  }

  public isConnected(): boolean {
    return this.connected && this.pool !== null;
  }

  public getStatus(): StorageStatus {
    return {
      mode: this.isConnected() ? 'mysql' : 'json',
      configured: this.configured,
      connected: this.connected,
      database: this.isConnected() ? this.databaseName : null,
      collectionsCount: this.lastSerializedByKey.size,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
    };
  }

  /**
   * Loads all stored collections from MySQL. Returns null if the table is empty.
   */
  public async loadAllCollections(): Promise<Record<string, unknown> | null> {
    if (!this.pool || !this.connected) return null;

    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT collection_key, payload FROM dd_collections'
    );

    if (!Array.isArray(rows) || rows.length === 0) {
      return null;
    }

    const hydrated: Record<string, unknown> = {};
    this.lastSerializedByKey.clear();

    for (const row of rows) {
      const key = String(row.collection_key || '');
      if (!COLLECTION_KEY_SET.has(key)) continue;
      const rawPayload = typeof row.payload === 'string' ? row.payload : String(row.payload ?? 'null');
      try {
        hydrated[key] = JSON.parse(rawPayload);
        this.lastSerializedByKey.set(key, rawPayload);
      } catch {
        console.warn(`Skipping malformed JSON payload for MySQL collection "${key}".`);
      }
    }

    this.lastSyncAt = new Date().toISOString();
    return Object.keys(hydrated).length > 0 ? hydrated : null;
  }

  private syncRetryCount = 0;
  private syncRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly MAX_SYNC_RETRIES = 3;
  private static readonly RETRY_DELAYS_MS = [2000, 5000, 10000];

  /**
   * Queues a diff-based sync of changed collections to MySQL so rapid mutations never overlap.
   */
  public enqueueSave(data: Record<string, unknown>, forceAll = false): Promise<void> {
    if (!this.pool || !this.connected) {
      return Promise.resolve();
    }

    if (forceAll) {
      this.lastSerializedByKey.clear();
    }

    if (this.syncRetryTimer) {
      clearTimeout(this.syncRetryTimer);
      this.syncRetryTimer = null;
    }

    // Capture the latest collection state right away
    this.pendingSnapshot = data;

    if (!this.inFlightSync) {
      this.inFlightSync = this.drainSyncQueue().finally(() => {
        this.inFlightSync = null;
      });
    }

    return this.inFlightSync;
  }

  private async drainSyncQueue(): Promise<void> {
    while (this.pendingSnapshot && this.pool && this.connected) {
      const target = this.pendingSnapshot;
      this.pendingSnapshot = null;

      const changedEntries: Array<{ key: MysqlCollectionKey; serialized: string; count: number }> = [];

      for (const key of MYSQL_COLLECTION_KEYS) {
        const value = target[key];
        if (value === undefined) continue;
        const serialized = JSON.stringify(value);
        if (this.lastSerializedByKey.get(key) !== serialized) {
          const count = Array.isArray(value) ? value.length : value && typeof value === 'object' ? 1 : 0;
          changedEntries.push({ key, serialized, count });
        }
      }

      if (changedEntries.length === 0) {
        continue;
      }

      let conn: mysql.PoolConnection | null = null;
      try {
        conn = await this.pool.getConnection();
        await conn.beginTransaction();
        for (const entry of changedEntries) {
          await conn.execute(
            'INSERT INTO `dd_collections` (`collection_key`, `payload`, `record_count`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `payload` = VALUES(`payload`), `record_count` = VALUES(`record_count`)',
            [entry.key, entry.serialized, entry.count]
          );
        }
        await conn.commit();

        for (const entry of changedEntries) {
          this.lastSerializedByKey.set(entry.key, entry.serialized);
        }
        this.lastSyncAt = new Date().toISOString();
        this.lastError = null;
        this.syncRetryCount = 0;
      } catch (err: any) {
        if (conn) {
          try {
            await conn.rollback();
          } catch {
            // ignore rollback failure
          }
        }
        this.lastError = err?.code || 'MYSQL_WRITE_FAILED';
        console.error(`MySQL sync error (${this.lastError})`);

        // Re-queue failed snapshot with bounded backoff retry so transient glitches don't lose writes
        if (!this.pendingSnapshot) {
          this.pendingSnapshot = target;
        }
        if (this.syncRetryCount < MysqlStorageAdapter.MAX_SYNC_RETRIES) {
          const delay =
            MysqlStorageAdapter.RETRY_DELAYS_MS[this.syncRetryCount] ||
            MysqlStorageAdapter.RETRY_DELAYS_MS[MysqlStorageAdapter.RETRY_DELAYS_MS.length - 1];
          this.syncRetryCount += 1;
          this.syncRetryTimer = setTimeout(() => {
            this.syncRetryTimer = null;
            if (this.pendingSnapshot && this.pool && this.connected && !this.inFlightSync) {
              this.inFlightSync = this.drainSyncQueue().finally(() => {
                this.inFlightSync = null;
              });
            }
          }, delay);
        }
        break;
      } finally {
        if (conn) conn.release();
      }
    }
  }

  public async flush(): Promise<void> {
    if (this.syncRetryTimer) {
      clearTimeout(this.syncRetryTimer);
      this.syncRetryTimer = null;
      if (this.pendingSnapshot && this.pool && this.connected && !this.inFlightSync) {
        this.inFlightSync = this.drainSyncQueue().finally(() => {
          this.inFlightSync = null;
        });
      }
    }
    if (this.inFlightSync) {
      await this.inFlightSync;
    }
  }

  public async close(): Promise<void> {
    await this.flush();
    if (this.syncRetryTimer) {
      clearTimeout(this.syncRetryTimer);
      this.syncRetryTimer = null;
    }
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.connected = false;
    }
  }
}

export const mysqlStorage = new MysqlStorageAdapter();
