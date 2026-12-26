import React, { useState, useEffect } from 'react';
import {
  Database,
  RefreshCw,
  FileCode,
  FileJson,
} from 'lucide-react';
import { schemaApi, getStoredToken } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { toast } from 'sonner';

export const DatabaseSchemaViewer: React.FC = () => {
  const { t } = useTailor();
  const [tableOverview, setTableOverview] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [exportingSql, setExportingSql] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportError, setExportError] = useState('');

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await schemaApi.getOverview();
      setTableOverview(res.tables || []);
    } catch (err) {
      console.error('Error loading backup overview:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleDownloadSqlDump = async () => {
    setExportingSql(true);
    setExportError('');
    try {
      const token = getStoredToken();
      const res = await fetch('/api/schema/export-sql', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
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
      toast.success(t('JSON backup downloaded', 'JSON ব্যাকআপ ডাউনলোড হয়েছে'));
    } catch (err: any) {
      const msg = err.message || t('Failed to download JSON backup', 'JSON ব্যাকআপ ডাউনলোড করা যায়নি');
      setExportError(msg);
      toast.error(msg);
    } finally {
      setExportingJson(false);
    }
  };

  const getTableCount = (name: string) =>
    Number(tableOverview.find((x) => x.table_name === name)?.count || 0);

  const totalRecords = tableOverview.reduce((acc, item) => acc + Number(item.count || 0), 0);

  return (
    <div className="space-y-4">
      <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                {t('Shop Data Backup', 'দোকানের ডাটা ব্যাকআপ')}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5 max-w-xl leading-relaxed">
                {t(
                  'Download a safe copy of your customers, orders, payments, and catalog anytime. Keep a copy on your phone or computer for peace of mind.',
                  'যেকোনো সময় আপনার গ্রাহক, অর্ডার, পেমেন্ট ও পণ্যের নিরাপদ ব্যাকআপ কপি ডাউনলোড করে আপনার ফোন বা কম্পিউটারে সংরক্ষণ করুন।'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadJsonSnapshot}
              disabled={exportingJson}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileJson className="w-4 h-4" />
              <span>
                {exportingJson
                  ? t('Preparing Backup...', 'ব্যাকআপ তৈরি হচ্ছে...')
                  : t('Download Backup (.JSON)', 'ব্যাকআপ ডাউনলোড (.JSON)')}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSqlDump}
              disabled={exportingSql}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileCode className="w-4 h-4" />
              <span>
                {exportingSql
                  ? t('Preparing .SQL...', '.SQL তৈরি হচ্ছে...')
                  : t('Full Database (.SQL)', 'সম্পূর্ণ ডাটাবেস (.SQL)')}
              </span>
            </button>

            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              title={t('Refresh record counts', 'রেকর্ড সংখ্যা রিফ্রেশ করুন')}
              className="min-h-[44px] px-3 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#334155] border border-[#DCE0E6] text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {exportError && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            {exportError}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[#E5E2DC] text-xs">
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">{t('Orders', 'মোট অর্ডার')}</span>
            <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {getTableCount('orders')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">{t('Customers', 'মোট গ্রাহক')}</span>
            <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {getTableCount('customers')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">{t('Payments', 'পেমেন্ট রেকর্ড')}</span>
            <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {getTableCount('payments')}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">{t('All Records', 'সর্বমোট রেকর্ড')}</span>
            <span className="text-base font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {totalRecords}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
