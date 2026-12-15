import React, { useState, useEffect } from 'react';
import {
  Database,
  Table,
  Layers,
  Download,
  Copy,
  Check,
  RefreshCw,
  Search,
  Users,
  MapPin,
  Ruler,
  ShoppingBag,
  CreditCard,
  Truck,
  Bell,
  CheckCircle2,
  FileCode,
  FileJson,
  ShieldCheck,
  X,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { schemaApi, getStoredToken } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';

export const DatabaseSchemaViewer: React.FC = () => {
  const { t } = useTailor();
  const [activeTab, setActiveTab] = useState<'backup' | 'tables' | 'relational'>('backup');
  const [selectedTable, setSelectedTable] = useState<string>('orders');
  const [tableOverview, setTableOverview] = useState<any[]>([]);
  const [tableData, setTableData] = useState<any[]>([]);
  const [joinedOrders, setJoinedOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [exportingSql, setExportingSql] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportError, setExportError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);
  const [showRawSql, setShowRawSql] = useState(false);

  const TABLES_META = [
    { name: 'customers', icon: Users, labelEn: 'Customers', labelBn: 'গ্রাহক', descEn: 'Registered customers & contacts', descBn: 'নিবন্ধিত গ্রাহক ও ফোন নম্বর' },
    { name: 'addresses', icon: MapPin, labelEn: 'Addresses', labelBn: 'ঠিকানা', descEn: 'Doorstep pickup & delivery locations', descBn: 'পিকআপ ও ডেলিভারির ঠিকানা' },
    { name: 'measurement_profiles', icon: Ruler, labelEn: 'Sizing Profiles', labelBn: 'মাপের প্রোফাইল', descEn: 'Client saved fitting profiles', descBn: 'গ্রাহকদের সংরক্ষিত মাপের প্রোফাইল' },
    { name: 'measurements', icon: Ruler, labelEn: 'Measurements', labelBn: 'মাপের বিবরণ', descEn: 'Granular anatomical dimensions', descBn: 'প্রতিটি মাপের বিস্তারিত সংখ্যা' },
    { name: 'garments', icon: Layers, labelEn: 'Garments', labelBn: 'পোশাক', descEn: 'Catalog styles & pricing', descBn: 'সেলাই ক্যাটালগ ও মূল্য' },
    { name: 'orders', icon: ShoppingBag, labelEn: 'Orders', labelBn: 'অর্ডার', descEn: 'Master tailoring orders', descBn: 'সকল কাস্টম সেলাই অর্ডার' },
    { name: 'order_items', icon: ShoppingBag, labelEn: 'Order Items', labelBn: 'অর্ডার আইটেম', descEn: 'Line items & fabric snapshot', descBn: 'অর্ডারের পোশাক ও কাপড়ের তথ্য' },
    { name: 'order_status_history', icon: CheckCircle2, labelEn: 'Status History', labelBn: 'স্ট্যাটাস ইতিহাস', descEn: 'Lifecycle stage audit logs', descBn: 'অর্ডার ধাপ পরিবর্তনের লগ' },
    { name: 'payments', icon: CreditCard, labelEn: 'Payments', labelBn: 'পেমেন্ট', descEn: 'bKash, Nagad, Rocket & Cash ledger', descBn: 'বিকাশ, নগদ, রকেট ও ক্যাশ লেনদেন' },
    { name: 'deliveries', icon: Truck, labelEn: 'Deliveries', labelBn: 'ডেলিভারি', descEn: 'Doorstep pickup & dropoff dispatch', descBn: 'পিকআপ ও ডেলিভারি রেকর্ড' },
    { name: 'staff', icon: ShieldCheck, labelEn: 'Staff', labelBn: 'স্টাফ ও দর্জি', descEn: 'Master artisans, tailors & riders', descBn: 'কারিগর, দর্জি ও রাইডার তালিকা' },
    { name: 'notifications', icon: Bell, labelEn: 'SMS & Alerts', labelBn: 'এসএমএস ও নোটিফিকেশন', descEn: 'SMS & communication logs', descBn: 'গ্রাহককে পাঠানো এসএমএস রেকর্ড' },
  ];

  const handleDownloadSqlDump = async () => {
    setExportingSql(true);
    setExportError('');
    try {
      const token = getStoredToken();
      const res = await fetch('/api/schema/export-sql', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `digital_dorji_backup_${new Date().toISOString().slice(0, 10)}.sql`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t('SQL backup downloaded', 'SQL ব্যাকআপ ডাউনলোড হয়েছে'));
    } catch (err: any) {
      const msg = err.message || t('Failed to download SQL backup', 'SQL ব্যাকআপ ডাউনলোড করা যায়নি');
      setExportError(msg);
      toast.error(msg);
    } finally {
      setExportingSql(false);
    }
  };

  const handleDownloadJsonSnapshot = async () => {
    setExportingJson(true);
    setExportError('');
    try {
      const [overview, customers, orders, payments, notifications] = await Promise.all([
        schemaApi.getOverview(),
        schemaApi.getCustomers(),
        schemaApi.getOrders(true),
        schemaApi.getPayments(),
        schemaApi.getNotifications(),
      ]);

      const payload = {
        exportedAt: new Date().toISOString(),
        tables: overview.tables || [],
        customers: customers.data || [],
        orders: orders.data || [],
        payments: payments.data || [],
        notifications: notifications.data || [],
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `digital_dorji_snapshot_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(t('JSON snapshot downloaded', 'JSON ব্যাকআপ ফাইল ডাউনলোড হয়েছে'));
    } catch (err: any) {
      const msg = err.message || t('Failed to export JSON snapshot', 'JSON ব্যাকআপ তৈরি করা যায়নি');
      setExportError(msg);
      toast.error(msg);
    } finally {
      setExportingJson(false);
    }
  };

  const loadOverview = async () => {
    try {
      setLoading(true);
      const res = await schemaApi.getOverview();
      setTableOverview(res.tables || []);
    } catch (err) {
      console.error('Error fetching schema overview:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadTableData = async (tbl: string) => {
    try {
      setLoading(true);
      let res: { data: any[] } = { data: [] };
      switch (tbl) {
        case 'customers': res = await schemaApi.getCustomers(); break;
        case 'addresses': res = await schemaApi.getAddresses(); break;
        case 'measurement_profiles': res = await schemaApi.getMeasurementProfiles(); break;
        case 'measurements': res = await schemaApi.getMeasurements(); break;
        case 'garments': res = await schemaApi.getGarments(); break;
        case 'orders': res = await schemaApi.getOrders(false); break;
        case 'order_items': res = await schemaApi.getOrderItems(); break;
        case 'order_status_history': res = await schemaApi.getOrderStatusHistory(); break;
        case 'payments': res = await schemaApi.getPayments(); break;
        case 'deliveries': res = await schemaApi.getDeliveries(); break;
        case 'staff': res = await schemaApi.getStaff(); break;
        case 'notifications': res = await schemaApi.getNotifications(); break;
      }
      setTableData(res.data || []);
    } catch (err) {
      console.error(`Error loading table ${tbl}:`, err);
    } finally {
      setLoading(false);
    }
  };

  const loadRelationalOrders = async () => {
    try {
      setLoading(true);
      const res = await schemaApi.getOrders(true);
      setJoinedOrders(res.data || []);
    } catch (err) {
      console.error('Error loading joined orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
    loadTableData(selectedTable);
    loadRelationalOrders();
  }, []);

  const handleSelectTable = (tbl: string) => {
    setSelectedTable(tbl);
    setSearchQuery('');
    loadTableData(tbl);
  };

  const filteredRows = tableData.filter((row) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q));
  });

  const rawSqlSchema = `-- Digital Dorji Core Tables (12 Entities)
-- 1. customers (id, phone, email, name, created_at, updated_at)
-- 2. addresses (id, customer_id, label, district, thana, area, street, landmark, is_default, created_at)
-- 3. measurement_profiles (id, customer_id, profile_name, gender, unit, notes, created_at)
-- 4. measurements (id, profile_id, garment_type, field_name, value, unit)
-- 5. garments (id, slug, name_bn, name_en, gender, base_price, fabric_yards, delivery_days, measurement_schema, image_url, is_active)
-- 6. orders (id, order_number, customer_id, guest_phone, status, payment_status, payment_method, subtotal, delivery_charge, total, created_at)
-- 7. order_items (id, order_id, garment_id, quantity, unit_price, fabric_provided, fabric_photo_url, measurements_snapshot, notes)
-- 8. order_status_history (id, order_id, status, changed_by, changed_at, note)
-- 9. payments (id, order_id, provider, provider_txn_id, amount, status, created_at)
-- 10. deliveries (id, order_id, type, staff_id, status, scheduled_at, completed_at, otp, proof_photo_url)
-- 11. staff (id, auth_user_id, role, name, phone, is_active)
-- 12. notifications (id, order_id, channel, recipient, template, status, sent_at)`;

  const copySqlToClipboard = () => {
    navigator.clipboard.writeText(rawSqlSchema);
    setCopiedSql(true);
    toast.success(t('SQL schema copied', 'SQL কাঠামো কপি হয়েছে'));
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const selectedMeta = TABLES_META.find((tbl) => tbl.name === selectedTable);
  const totalRecords = tableOverview.reduce((acc, item) => acc + Number(item.count || 0), 0);

  return (
    <div className="space-y-4">
      {/* Header & Clean 3-Tab Switcher */}
      <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
              {t('Shop Data Backup & Table Explorer', 'দোকানের ডাটা ব্যাকআপ ও টেবিল ভিউয়ার')}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                `${TABLES_META.length} active tables · ${totalRecords} total records`,
                `${TABLES_META.length}টি সক্রিয় টেবিল · মোট ${totalRecords}টি রেকর্ড`
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'backup'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('Backup & Export', 'ব্যাকআপ ও এক্সপোর্ট')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tables')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'tables'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Table className="w-3.5 h-3.5" />
            <span>{t('Table Browser', 'টেবিল ব্রাউজার')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('relational')}
            className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'relational'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t('Joined Orders', 'সংযুক্ত অর্ডার')}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: ONE-CLICK BACKUP & EXPORT */}
      {activeTab === 'backup' && (
        <div className="space-y-4">
          <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[#0F172A]">
                  {t('1-Click Shop Data Backup', '১-ক্লিকে দোকানের সম্পূর্ণ ব্যাকআপ')}
                </h3>
                <p className="text-xs text-[#475569] mt-1 max-w-xl">
                  {t(
                    'Download a full SQL backup for hosting import (phpMyAdmin / PostgreSQL) or a readable JSON snapshot of customers, orders, payments, and SMS logs.',
                    'হোস্টিং সার্ভারের (phpMyAdmin / PostgreSQL) জন্য সম্পূর্ণ SQL ব্যাকআপ অথবা গ্রাহক, অর্ডার, পেমেন্ট ও এসএমএস লগের সহজ JSON কপি ডাউনলোড করে সংরক্ষণ করুন।'
                  )}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadSqlDump}
                  disabled={exportingSql}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileCode className="w-4 h-4" />
                  <span>
                    {exportingSql
                      ? t('Preparing .SQL...', '.SQL তৈরি হচ্ছে...')
                      : t('Download .SQL Backup', '.SQL ব্যাকআপ ডাউনলোড')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadJsonSnapshot}
                  disabled={exportingJson}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileJson className="w-4 h-4" />
                  <span>
                    {exportingJson
                      ? t('Exporting JSON...', 'JSON তৈরি হচ্ছে...')
                      : t('Download .JSON Copy', '.JSON ব্যাকআপ কপি')}
                  </span>
                </button>
              </div>
            </div>

            {exportError && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
                {exportError}
              </div>
            )}

            {/* Simple 4-Step Hosting Restore Guide */}
            <div className="pt-4 border-t border-[#E5E2DC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
                <span className="text-[11px] font-bold text-[#475569] font-mono">০১</span>
                <p className="font-bold text-[#0F172A]">{t('Open Hosting Panel', 'হোস্টিং প্যানেল খুলুন')}</p>
                <p className="text-[11px] text-[#475569]">
                  {t('Go to Databases → MySQL Databases.', 'Databases → MySQL Databases অংশে যান।')}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
                <span className="text-[11px] font-bold text-[#475569] font-mono">০২</span>
                <p className="font-bold text-[#0F172A]">{t('Create Database', 'ডাটাবেস তৈরি করুন')}</p>
                <p className="text-[11px] text-[#475569]">
                  {t('Set database name, user, and password.', 'ডাটাবেসের নাম, ইউজার ও পাসওয়ার্ড সেট করুন।')}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
                <span className="text-[11px] font-bold text-[#475569] font-mono">০৩</span>
                <p className="font-bold text-[#0F172A]">{t('Open phpMyAdmin', 'phpMyAdmin খুলুন')}</p>
                <p className="text-[11px] text-[#475569]">
                  {t('Select your database in phpMyAdmin.', 'আপনার তৈরি ডাটাবেসটি সিলেক্ট করুন।')}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
                <span className="text-[11px] font-bold text-[#475569] font-mono">০৪</span>
                <p className="font-bold text-[#0F172A]">{t('Import .SQL File', '.SQL ফাইল ইম্পোর্ট')}</p>
                <p className="text-[11px] text-[#475569]">
                  {t('Upload the downloaded .sql backup file.', 'ডাউনলোড করা .sql ব্যাকআপ ফাইলটি আপলোড করুন।')}
                </p>
              </div>
            </div>
          </div>

          {/* Collapsible SQL Structure Reference */}
          <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowRawSql((prev) => !prev)}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between text-xs font-bold text-[#0F172A] hover:bg-[#F6F4EF] transition-colors cursor-pointer"
            >
              <span>{t('View SQL Table Structure Summary', 'ডাটাবেস টেবিল কাঠামো (SQL) দেখুন')}</span>
              {showRawSql ? <ChevronUp className="w-4 h-4 text-[#475569]" /> : <ChevronDown className="w-4 h-4 text-[#475569]" />}
            </button>
            {showRawSql && (
              <div className="p-4 border-t border-[#DCE0E6] space-y-3">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={copySqlToClipboard}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? t('Copied!', 'কপি হয়েছে!') : t('Copy SQL Summary', 'SQL কপি করুন')}</span>
                  </button>
                </div>
                <pre className="p-3.5 bg-[#0F172A] text-[#F6F4EF] font-mono text-[11px] rounded-xl overflow-x-auto leading-relaxed">
                  <code>{rawSqlSchema}</code>
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TABLE BROWSER */}
      {activeTab === 'tables' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          {/* Mobile Table Selector Dropdown */}
          <div className="lg:hidden bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-3">
            <label className="block text-[11px] font-bold text-[#475569] mb-1.5">
              {t('Select Table', 'টেবিল নির্বাচন করুন')}
            </label>
            <select
              value={selectedTable}
              onChange={(e) => handleSelectTable(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A]"
            >
              {TABLES_META.map((tbl) => {
                const meta = tableOverview.find((x) => x.table_name === tbl.name);
                const count = meta ? meta.count : 0;
                return (
                  <option key={tbl.name} value={tbl.name}>
                    {t(tbl.labelEn, tbl.labelBn)} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          {/* Desktop Table List Sidebar */}
          <div className="hidden lg:block lg:col-span-1 bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-3 h-fit space-y-1">
            <h3 className="text-xs font-bold text-[#475569] px-2.5 py-1.5">
              {t('Tables (12)', 'টেবিলসমূহ (১২)')}
            </h3>
            {TABLES_META.map((tbl) => {
              const Icon = tbl.icon;
              const isSelected = selectedTable === tbl.name;
              const meta = tableOverview.find((x) => x.table_name === tbl.name);
              const count = meta ? meta.count : 0;

              return (
                <button
                  key={tbl.name}
                  type="button"
                  onClick={() => handleSelectTable(tbl.name)}
                  className={`w-full min-h-[42px] flex items-center justify-between px-3 py-2 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#1E293B] text-[#FCFBF8] font-semibold'
                      : 'text-[#334155] hover:bg-[#F6F4EF] hover:text-[#0F172A]'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t(tbl.labelEn, tbl.labelBn)}</span>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums opacity-80 shrink-0">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Table Rows Viewer */}
          <div className="lg:col-span-3 bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E2DC]">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {selectedMeta ? t(selectedMeta.labelEn, selectedMeta.labelBn) : selectedTable}{' '}
                  <span className="text-xs font-mono tabular-nums text-[#64748B] font-normal">
                    ({filteredRows.length} {t('rows', 'সারি')})
                  </span>
                </h3>
                {selectedMeta && (
                  <p className="text-xs text-[#475569] mt-0.5">
                    {t(selectedMeta.descEn, selectedMeta.descBn)}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-52">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    placeholder={t('Filter records...', 'তথ্য খুঁজুন...')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full min-h-[40px] pl-8 pr-8 py-1.5 rounded-xl bg-[#F6F4EF] border border-[#C5CBD4] text-xs text-[#0F172A] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                      aria-label={t('Clear search', 'খোঁজা মুছুন')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => loadTableData(selectedTable)}
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] flex items-center justify-center cursor-pointer"
                  title={t('Refresh table', 'রিফ্রেশ করুন')}
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-10 flex flex-col items-center justify-center text-[#475569] text-xs">
                <RefreshCw className="w-5 h-5 animate-spin text-[#1E293B] mb-2" />
                <span>{t('Loading records...', 'তথ্য লোড হচ্ছে...')}</span>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="py-10 text-center text-[#475569] text-xs">
                {t('No matching records found in this table.', 'এই টেবিলে কোনো তথ্য পাওয়া যায়নি।')}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#DCE0E6]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#EFECE6] border-b border-[#DCE0E6] text-[11px] font-bold text-[#0F172A]">
                      {Object.keys(filteredRows[0] || {}).map((col) => (
                        <th
                          key={col}
                          className="px-3 py-2.5 font-mono whitespace-nowrap border-r border-[#DCE0E6] last:border-r-0"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E2DC]">
                    {filteredRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#F6F4EF] transition-colors">
                        {Object.entries(row).map(([col, val], colIdx) => {
                          const displayVal =
                            typeof val === 'object' && val !== null
                              ? JSON.stringify(val)
                              : String(val ?? '—');

                          return (
                            <td
                              key={colIdx}
                              className="px-3 py-2.5 text-[#0F172A] max-w-xs truncate border-r border-[#E5E2DC] last:border-r-0"
                              title={typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val ?? '')}
                            >
                              {col === 'id' || col.endsWith('_id') ? (
                                <span className="text-[#1E293B] font-semibold font-mono tabular-nums">
                                  {displayVal}
                                </span>
                              ) : (
                                displayVal
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: JOINED RELATIONAL ORDERS */}
      {activeTab === 'relational' && (
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                {t('Joined Order Records', 'সংযুক্ত অর্ডার রেকর্ড')}
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                {t(
                  'Combined customer, address, items, measurements, and delivery view per order.',
                  'প্রতিটি অর্ডারের গ্রাহক, ঠিকানা, পোশাকের মাপ ও ডেলিভারি তথ্য একসাথে।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={loadRelationalOrders}
              className="min-h-[40px] px-3 rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-xs font-semibold text-[#0F172A] flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('Refresh', 'রিফ্রেশ')}</span>
            </button>
          </div>

          {joinedOrders.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#475569]">
              {t('No relational orders recorded yet.', 'এখনও কোনো সংযুক্ত অর্ডার রেকর্ড নেই।')}
            </div>
          ) : (
            <div className="space-y-3">
              {joinedOrders.map((order) => (
                <div
                  key={order.id}
                  className="border border-[#DCE0E6] rounded-2xl p-4 bg-[#F6F4EF] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#DCE0E6]">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold font-mono tabular-nums text-[#0F172A]">
                        {order.order_number}
                      </span>
                      <span className="text-[#64748B]">·</span>
                      <span className="font-semibold text-[#1E293B]">{order.status}</span>
                      <span className="text-[#64748B]">·</span>
                      <span className="text-[#475569]">
                        {t('Payment:', 'পেমেন্ট:')} {order.payment_status} ({order.payment_method})
                      </span>
                    </div>
                    <div className="text-xs font-mono tabular-nums font-bold text-[#0F172A]">
                      ৳{Number(order.total || 0).toLocaleString()}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="bg-[#FCFBF8] p-3 rounded-xl border border-[#DCE0E6] space-y-1">
                      <div className="font-bold text-[#0F172A]">
                        {t('Customer & Pickup', 'গ্রাহক ও পিকআপ')}
                      </div>
                      <p className="font-semibold text-[#1E293B]">{order.customer?.name || t('Guest Order', 'গেস্ট অর্ডার')}</p>
                      <p className="text-[#475569] font-mono tabular-nums">{order.customer?.phone || order.guest_phone}</p>
                      {order.pickup_address && (
                        <p className="text-[11px] text-[#475569] pt-1 border-t border-[#E5E2DC]">
                          {order.pickup_address.street}, {order.pickup_address.area} ({order.pickup_address.district})
                        </p>
                      )}
                    </div>

                    <div className="bg-[#FCFBF8] p-3 rounded-xl border border-[#DCE0E6] space-y-1">
                      <div className="font-bold text-[#0F172A]">
                        {t('Order Items', 'অর্ডার আইটেম')} ({order.items?.length || 0})
                      </div>
                      {order.items?.map((item: any) => (
                        <div key={item.id} className="space-y-0.5">
                          <p className="font-semibold text-[#1E293B]">{item.garment?.name_en || t('Bespoke Garment', 'কাস্টম পোশাক')}</p>
                          <p className="text-[11px] text-[#475569] font-mono tabular-nums">
                            {item.quantity} × ৳{item.unit_price}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-[#FCFBF8] p-3 rounded-xl border border-[#DCE0E6] space-y-1">
                      <div className="font-bold text-[#0F172A]">
                        {t('Deliveries', 'ডেলিভারি')}
                      </div>
                      {(order.deliveries || []).length === 0 ? (
                        <p className="text-[11px] text-[#64748B]">{t('No dispatch yet', 'কোনো ডেলিভারি রেকর্ড নেই')}</p>
                      ) : (
                        order.deliveries.map((del: any) => (
                          <div key={del.id} className="text-[11px] text-[#334155] border-b border-[#E5E2DC] pb-1 last:border-b-0">
                            <span className="font-semibold">{del.type}</span> · {del.status}
                            {del.otp && <span className="ml-1.5 font-mono text-emerald-700 font-bold">OTP: {del.otp}</span>}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
