import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Database,
  RefreshCw,
  FileCode,
  FileJson,
  FileSpreadsheet,
  Users,
  Upload,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  Download,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  BookmarkPlus,
  History,
} from 'lucide-react';
import {
  schemaApi,
  getStoredToken,
  SchemaOverviewResponse,
  SafetySnapshotMeta,
  RestorePreviewResponse,
} from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { ModalShell } from '../common/ModalShell';
import { toast } from 'sonner';

function formatBytes(bytes?: number | null): string {
  const value = Number(bytes || 0);
  if (!Number.isFinite(value) || value <= 0) return '0 KB';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso?: string | null, lang: 'en' | 'bn' = 'en'): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

interface PendingRestoreState {
  preview: RestorePreviewResponse;
  rawBackup?: unknown;
  snapshotId?: string;
  sourceLabel: string;
}

interface DatabaseSchemaViewerProps {
  onBackupMutated?: () => void;
}

export const DatabaseSchemaViewer: React.FC<DatabaseSchemaViewerProps> = ({
  onBackupMutated,
}) => {
  const { t, lang } = useTailor();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [overview, setOverview] = useState<SchemaOverviewResponse | null>(null);
  const [snapshots, setSnapshots] = useState<SafetySnapshotMeta[]>([]);
  const [loading, setLoading] = useState(false);

  const [exportingJson, setExportingJson] = useState(false);
  const [exportingSql, setExportingSql] = useState(false);
  const [exportingCsv, setExportingCsv] = useState<'orders' | 'customers' | null>(null);
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);
  const [downloadingSnapshotId, setDownloadingSnapshotId] = useState<string | null>(null);
  const [deletingSnapshotId, setDeletingSnapshotId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [inspectingBackup, setInspectingBackup] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [actionError, setActionError] = useState('');

  // Password-protected restore modal state
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreState | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewRes, snapshotsRes] = await Promise.all([
        schemaApi.getOverview(),
        schemaApi.getSnapshots(),
      ]);
      setOverview(overviewRes);
      setSnapshots(snapshotsRes.snapshots || []);
    } catch (err: any) {
      console.error('Error loading backup overview:', err);
      setActionError(err?.message || t('Failed to load backup details', 'ব্যাকআপ তথ্য লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const downloadAuthenticatedFile = async (endpoint: string, fallbackFilename: string) => {
    const token = getStoredToken();
    const res = await fetch(endpoint, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Download failed (${res.status})`);
    }

    const disposition = res.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const filename = match?.[1] || fallbackFilename;

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullJson = async () => {
    setExportingJson(true);
    setActionError('');
    try {
      const today = new Date().toISOString().slice(0, 10);
      await downloadAuthenticatedFile('/api/schema/export-json', `digital_dorji_backup_${today}.json`);
      toast.success(t('Full shop backup (.JSON) downloaded', 'সম্পূর্ণ ব্যাকআপ (.JSON) ডাউনলোড হয়েছে'));
      await loadAll();
      onBackupMutated?.();
    } catch (err: any) {
      const msg = err?.message || t('Failed to download backup', 'ব্যাকআপ ডাউনলোড করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setExportingJson(false);
    }
  };

  const handleDownloadCsv = async (type: 'orders' | 'customers') => {
    setExportingCsv(type);
    setActionError('');
    try {
      const today = new Date().toISOString().slice(0, 10);
      await downloadAuthenticatedFile(
        `/api/schema/export-csv?type=${type}`,
        `digital_dorji_${type}_${today}.csv`
      );
      toast.success(
        type === 'orders'
          ? t('Orders Excel file (.CSV) downloaded', 'অর্ডার এক্সেল ফাইল (.CSV) ডাউনলোড হয়েছে')
          : t('Customers Excel file (.CSV) downloaded', 'গ্রাহক এক্সেল ফাইল (.CSV) ডাউনলোড হয়েছে')
      );
    } catch (err: any) {
      const msg = err?.message || t('Failed to download CSV report', 'এক্সেল ফাইল ডাউনলোড করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setExportingCsv(null);
    }
  };

  const handleDownloadSqlDump = async () => {
    setExportingSql(true);
    setActionError('');
    try {
      const today = new Date().toISOString().slice(0, 10);
      await downloadAuthenticatedFile('/api/schema/export-sql', `digital_dorji_hostinger_${today}.sql`);
      toast.success(t('Hostinger SQL backup downloaded', 'হোস্টিংগার .SQL ব্যাকআপ ডাউনলোড হয়েছে'));
      await loadAll();
      onBackupMutated?.();
    } catch (err: any) {
      const msg = err?.message || t('Failed to download SQL backup', '.SQL ব্যাকআপ ডাউনলোড করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setExportingSql(false);
    }
  };

  const handleCreateSafetySnapshot = async () => {
    setCreatingSnapshot(true);
    setActionError('');
    try {
      const res = await schemaApi.createSnapshot(
        t('Manual safety point', 'ম্যানুয়াল সেফটি ব্যাকআপ')
      );
      setSnapshots(res.snapshots || []);
      toast.success(t('Safety backup point saved on server', 'সার্ভারে নিরাপদ ব্যাকআপ পয়েন্ট সেভ হয়েছে'));
      await loadAll();
      onBackupMutated?.();
    } catch (err: any) {
      const msg = err?.message || t('Failed to create safety point', 'সেফটি ব্যাকআপ তৈরি করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handleDownloadSnapshot = async (snap: SafetySnapshotMeta) => {
    setDownloadingSnapshotId(snap.id);
    setActionError('');
    try {
      await downloadAuthenticatedFile(
        `/api/schema/snapshots/${encodeURIComponent(snap.id)}/download`,
        `${snap.id}.json`
      );
      toast.success(t('Safety copy downloaded', 'সেফটি কপি ডাউনলোড হয়েছে'));
    } catch (err: any) {
      const msg = err?.message || t('Failed to download safety copy', 'সেফটি কপি ডাউনলোড করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setDownloadingSnapshotId(null);
    }
  };

  const handleDeleteSnapshot = async (id: string) => {
    setDeletingSnapshotId(id);
    setActionError('');
    try {
      const res = await schemaApi.deleteSnapshot(id);
      setSnapshots(res.snapshots || []);
      setConfirmDeleteId(null);
      toast.success(t('Safety backup point deleted', 'সেফটি ব্যাকআপ পয়েন্ট মুছে ফেলা হয়েছে'));
      await loadAll();
    } catch (err: any) {
      const msg = err?.message || t('Failed to delete safety point', 'সেফটি ব্যাকআপ মুছা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setDeletingSnapshotId(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setActionError('');
    if (file.size > 9 * 1024 * 1024) {
      const msg = t(
        'Backup file is too large (max 9 MB).',
        'ব্যাকআপ ফাইলটি অনেক বড় (সর্বোচ্চ ৯ এমবি)।'
      );
      setActionError(msg);
      toast.error(msg);
      return;
    }

    setInspectingBackup(true);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error(
          t(
            'This file is not a valid JSON backup.',
            'এই ফাইলটি সঠিক .JSON ব্যাকআপ ফাইল নয়।'
          )
        );
      }

      const preview = await schemaApi.previewRestore({ backup: parsed });
      setRestorePassword('');
      setShowRestorePassword(false);
      setRestoreError('');
      setPendingRestore({
        preview,
        rawBackup: parsed,
        sourceLabel: file.name,
      });
    } catch (err: any) {
      const msg = err?.message || t('Could not verify backup file', 'ব্যাকআপ ফাইল যাচাই করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setInspectingBackup(false);
    }
  };

  const handlePreviewSnapshotRestore = async (snap: SafetySnapshotMeta) => {
    setInspectingBackup(true);
    setActionError('');
    try {
      const preview = await schemaApi.previewRestore({ snapshotId: snap.id });
      setRestorePassword('');
      setShowRestorePassword(false);
      setRestoreError('');
      setPendingRestore({
        preview,
        snapshotId: snap.id,
        sourceLabel:
          snap.trigger === 'pre_restore'
            ? t('Auto Pre-Restore Safety Point', 'অটো প্রি-রিস্টোর সেফটি পয়েন্ট')
            : snap.note || snap.id,
      });
    } catch (err: any) {
      const msg = err?.message || t('Could not inspect safety point', 'সেফটি পয়েন্ট যাচাই করা যায়নি');
      setActionError(msg);
      toast.error(msg);
    } finally {
      setInspectingBackup(false);
    }
  };

  const handleConfirmRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRestore) return;
    if (!restorePassword.trim()) {
      setRestoreError(
        t('Please enter your Master Admin password.', 'অনুগ্রহ করে আপনার অ্যাডমিন পাসওয়ার্ড দিন।')
      );
      return;
    }

    setRestoring(true);
    setRestoreError('');
    try {
      const res = await schemaApi.executeRestore({
        password: restorePassword,
        ...(pendingRestore.snapshotId
          ? { snapshotId: pendingRestore.snapshotId }
          : { backup: pendingRestore.rawBackup }),
      });

      setSnapshots(res.snapshots || []);
      setPendingRestore(null);
      setRestorePassword('');
      toast.success(
        t(
          'Shop data restored safely! An auto safety copy of your previous data was saved.',
          'দোকানের ডাটা সফলভাবে রিস্টোর হয়েছে! আগের ডাটার একটি অটো সেফটি কপি সংরক্ষিত আছে।'
        )
      );
      await loadAll();
      onBackupMutated?.();
    } catch (err: any) {
      const msg =
        err?.message ||
        t('Restore failed. Please check your password and try again.', 'রিস্টোর ব্যর্থ হয়েছে। পাসওয়ার্ড যাচাই করে আবার চেষ্টা করুন।');
      setRestoreError(msg);
    } finally {
      setRestoring(false);
    }
  };

  const summary = overview?.summary;
  const storageMode =
    overview?.storage?.mode === 'mysql'
      ? t('MySQL Connected', 'MySQL যুক্ত')
      : t('Local Storage', 'লোকাল ডাটাবেস');

  const lastBackupLabel = overview?.lastBackupAt
    ? formatDateTime(overview.lastBackupAt, lang)
    : t('Never backed up', 'এখনো ব্যাকআপ নেওয়া হয়নি');

  return (
    <div className="space-y-4">
      {/* Hidden file input for .JSON backup restore */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Section 1: Backup Status, Reminder & Full JSON Backup */}
      <section className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[#0F172A]">
                {t('Shop Data Backup', 'দোকানের ডাটা ব্যাকআপ')}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                {t(
                  'Keep a complete copy of all orders, customers, measurements, fabrics, accounts, and shop settings.',
                  'সব অর্ডার, গ্রাহক, মাপ, কাপড়, হিসাব-নিকাশ ও দোকানের সেটিংসের সম্পূর্ণ নিরাপদ কপি রাখুন।'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            aria-label={t('Refresh backup status', 'ব্যাকআপ তথ্য রিফ্রেশ করুন')}
            title={t('Refresh backup status', 'ব্যাকআপ তথ্য রিফ্রেশ করুন')}
            className="w-11 h-11 shrink-0 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#334155] border border-[#DCE0E6] flex items-center justify-center transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Unboxed status metadata line */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569] pt-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#0F172A]">
            <Clock className="w-3.5 h-3.5 text-[#64748B]" />
            <span>
              {t('Last backup:', 'শেষ ব্যাকআপ:')} {lastBackupLabel}
            </span>
          </span>
          <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
          <span>{storageMode}</span>
          {summary && (
            <>
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
              <span className="tabular-nums">
                {formatBytes(summary.estimatedSizeBytes)} ({summary.collectionsCount}{' '}
                {t('collections', 'কালেকশন')})
              </span>
            </>
          )}
        </div>

        {/* 7-day Overdue Reminder or Healthy Status Callout (icon + text, never hue-only) */}
        {overview?.backupOverdue ? (
          <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <span className="font-semibold">
                {overview.daysSinceLastBackup === null
                  ? t('Backup recommended:', 'ব্যাকআপ নেওয়া জরুরি:')
                  : t(
                      `${overview.daysSinceLastBackup} days since last backup:`,
                      `শেষ ব্যাকআপের ${overview.daysSinceLastBackup} দিন পার হয়েছে:`
                    )}
              </span>{' '}
              {t(
                'Download a full backup or save a safety point weekly to keep shop records protected.',
                'দোকানের সব হিসাব ও অর্ডার নিরাপদ রাখতে সপ্তাহে অন্তত একবার ব্যাকআপ নিয়ে রাখুন।'
              )}
            </div>
          </div>
        ) : overview?.lastBackupAt ? (
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-900 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {t(
                'Your shop backup is up to date.',
                'আপনার দোকানের ব্যাকআপ হালনাগাদ আছে।'
              )}
            </span>
          </div>
        ) : null}

        {actionError && (
          <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Primary Mobile-Friendly Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleDownloadFullJson}
            disabled={exportingJson}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileJson className="w-4 h-4 shrink-0" />
            <span>
              {exportingJson
                ? t('Preparing Full Backup...', 'সম্পূর্ণ ব্যাকআপ তৈরি হচ্ছে...')
                : t('Download Full Backup (.JSON)', 'সম্পূর্ণ ব্যাকআপ ডাউনলোড (.JSON)')}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCreateSafetySnapshot}
            disabled={creatingSnapshot}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#0F172A] border border-[#C5CBD4] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4 shrink-0 text-[#334155]" />
            <span>
              {creatingSnapshot
                ? t('Saving Safety Point...', 'সেফটি পয়েন্ট সেভ হচ্ছে...')
                : t('Save Server Safety Point', 'সার্ভারে সেফটি পয়েন্ট সেভ করুন')}
            </span>
          </button>
        </div>

        {/* Real Business KPI Summary Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[#E5E2DC]">
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">
              {t('Total Orders', 'মোট অর্ডার')}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {summary?.totalOrders ?? 0}
            </span>
            <span className="text-[11px] text-[#64748B] tabular-nums block mt-0.5">
              {summary?.tailoringOrders ?? 0} {t('custom', 'কাস্টম')} · {summary?.readyMadeOrders ?? 0}{' '}
              {t('ready', 'রেডিমেড')}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">
              {t('Customers', 'মোট গ্রাহক')}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {summary?.totalCustomers ?? 0}
            </span>
            <span className="text-[11px] text-[#64748B] block mt-0.5">
              {t('Unique phone & profiles', 'ইউনিক গ্রাহক প্রোফাইল')}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">
              {t('Catalog & Fabrics', 'পণ্য ও কাপড়')}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {summary?.totalCatalogItems ?? 0}
            </span>
            <span className="text-[11px] text-[#64748B] tabular-nums block mt-0.5">
              {summary?.garmentsCount ?? 0} {t('styles', 'পোশাক')} · {summary?.fabricsCount ?? 0}{' '}
              {t('fabrics', 'কাপড়')}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6]">
            <span className="text-[11px] text-[#475569] block">
              {t('Finance & Logs', 'হিসাব ও লগ')}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-[#0F172A] mt-0.5 block">
              {summary?.totalOperationsRecords ?? 0}
            </span>
            <span className="text-[11px] text-[#64748B] tabular-nums block mt-0.5">
              {summary?.paymentsCount ?? 0} {t('pay', 'পেমেন্ট')} · {summary?.expensesCount ?? 0}{' '}
              {t('exp', 'খরচ')}
            </span>
          </div>
        </div>
      </section>

      {/* Section 2: Excel / Spreadsheet Export (.CSV) */}
      <section className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#0F172A]">
            {t('Excel / Spreadsheet Export (.CSV)', 'এক্সেল রিপোর্ট ডাউনলোড (.CSV)')}
          </h3>
          <p className="text-xs text-[#475569] mt-0.5">
            {t(
              'Download clean Bangla-ready spreadsheets to view orders or customer phone lists in Microsoft Excel or Google Sheets.',
              'মোবাইল বা কম্পিউটারে এক্সেল ও গুগল শিট-এ সহজে হিসাব দেখতে অর্ডার ও গ্রাহকের আলাদা ফাইল ডাউনলোড করুন।'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleDownloadCsv('orders')}
            disabled={exportingCsv !== null}
            className="min-h-[52px] px-4 py-3 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 border border-[#DCE0E6] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white border border-[#DCE0E6] text-[#1E293B] flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-[#0F172A] block">
                  {exportingCsv === 'orders'
                    ? t('Downloading Orders...', 'অর্ডার ফাইল তৈরি হচ্ছে...')
                    : t('Orders Report (.CSV)', 'অর্ডার তালিকা (.CSV)')}
                </span>
                <span className="text-[11px] text-[#64748B] block truncate">
                  {t('Custom & ready-made orders, paid & due', 'কাস্টম ও রেডিমেড অর্ডার, অগ্রিম ও বকেয়া')}
                </span>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#475569] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => handleDownloadCsv('customers')}
            disabled={exportingCsv !== null}
            className="min-h-[52px] px-4 py-3 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 border border-[#DCE0E6] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white border border-[#DCE0E6] text-[#1E293B] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-xs sm:text-sm font-semibold text-[#0F172A] block">
                  {exportingCsv === 'customers'
                    ? t('Downloading Customers...', 'গ্রাহক ফাইল তৈরি হচ্ছে...')
                    : t('Customers List (.CSV)', 'গ্রাহক তালিকা (.CSV)')}
                </span>
                <span className="text-[11px] text-[#64748B] block truncate">
                  {t('Name, phone, city, total orders & spent', 'নাম, ফোন, জেলা, মোট অর্ডার ও খরচ')}
                </span>
              </div>
            </div>
            <Download className="w-4 h-4 text-[#475569] shrink-0" />
          </button>
        </div>
      </section>

      {/* Section 3: Restore from Backup File & Auto-Safety Snapshots */}
      <section className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">
              {t('Restore Data & Safety Points', 'ডাটা রিস্টোর ও অটো-সেফটি পয়েন্ট')}
            </h3>
            <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
              {t(
                'Restore from any downloaded .JSON backup file or a server safety point. Requires your Master Admin password and saves an automatic safety copy first.',
                'ডাউনলোড করা .JSON ব্যাকআপ ফাইল বা সার্ভারের সেফটি পয়েন্ট থেকে ডাটা ফিরিয়ে আনুন। রিস্টোরের আগে অ্যাডমিন পাসওয়ার্ড যাচাই ও বর্তমান ডাটার অটো কপি সেভ হবে।'
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={inspectingBackup}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#F6F4EF] disabled:opacity-60 text-[#0F172A] border border-[#1E293B] text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>
              {inspectingBackup
                ? t('Checking File...', 'ফাইল যাচাই হচ্ছে...')
                : t('Restore from .JSON File', '.JSON ফাইল থেকে রিস্টোর')}
            </span>
          </button>
        </div>

        {/* Server Safety Snapshots List */}
        <div className="pt-3 border-t border-[#E5E2DC] space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[#475569]" />
              {t('Server Safety Backup Points', 'সার্ভারের সেফটি ব্যাকআপ পয়েন্ট')}
            </span>
            <span className="text-[#64748B] tabular-nums">
              {snapshots.length} / {overview?.maxSnapshots ?? 5} {t('saved', 'সংরক্ষিত')}
            </span>
          </div>

          {snapshots.length === 0 ? (
            <div className="px-3.5 py-4 rounded-xl bg-[#F6F4EF] border border-dashed border-[#CBD5E1] text-xs text-[#475569] text-center">
              {t(
                'No safety points saved yet. Tap "Save Server Safety Point" above or restore a file to create one automatically.',
                'এখনো কোনো সেফটি পয়েন্ট সেভ করা হয়নি। উপরে "সার্ভারে সেফটি পয়েন্ট সেভ করুন" বাটনে ট্যাপ করুন — রিস্টোর করলেও অটো সেভ হবে।'
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#DCE0E6] bg-white divide-y divide-[#ECEAE4] overflow-hidden">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-[#0F172A]">
                        {snap.trigger === 'pre_restore'
                          ? t('Auto Pre-Restore Copy', 'অটো প্রি-রিস্টোর সেফটি')
                          : t('Manual Safety Point', 'ম্যানুয়াল সেফটি পয়েন্ট')}
                      </span>
                      <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
                      <span className="text-[#475569]">
                        {formatDateTime(snap.createdAt, lang)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#64748B] tabular-nums truncate">
                      {snap.summary?.totalOrders ?? 0} {t('orders', 'অর্ডার')} ·{' '}
                      {snap.summary?.totalCustomers ?? 0} {t('customers', 'গ্রাহক')} ·{' '}
                      {formatBytes(snap.sizeBytes)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePreviewSnapshotRestore(snap)}
                      disabled={inspectingBackup}
                      className="min-h-[40px] flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('Restore', 'রিস্টোর')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadSnapshot(snap)}
                      disabled={downloadingSnapshotId === snap.id}
                      aria-label={t('Download safety copy', 'সেফটি কপি ডাউনলোড করুন')}
                      title={t('Download safety copy', 'সেফটি কপি ডাউনলোড করুন')}
                      className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#334155] border border-[#DCE0E6] inline-flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === snap.id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(snap.id)}
                        disabled={deletingSnapshotId === snap.id}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        {deletingSnapshotId === snap.id
                          ? '...'
                          : t('Confirm', 'নিশ্চিত')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(snap.id)}
                        aria-label={t('Delete safety copy', 'সেফটি কপি মুছুন')}
                        title={t('Delete safety copy', 'সেফটি কপি মুছুন')}
                        className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-lg bg-[#F6F4EF] hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-[#475569] border border-[#DCE0E6] inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 4: Collapsible Advanced / Hostinger MySQL (.SQL) */}
      <section className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setIsAdvancedOpen((v) => !v)}
          aria-expanded={isAdvancedOpen}
          className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F6F4EF] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCode className="w-4 h-4 text-[#475569] shrink-0" />
            <span className="text-xs sm:text-sm font-semibold text-[#0F172A] truncate">
              {t('Advanced: Hostinger Database (.SQL)', 'অ্যাডভান্সড: হোস্টিংগার ডাটাবেস (.SQL)')}
            </span>
          </div>
          {isAdvancedOpen ? (
            <ChevronUp className="w-4 h-4 text-[#475569] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#475569] shrink-0" />
          )}
        </button>

        {isAdvancedOpen && (
          <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-[#E5E2DC] space-y-3">
            <p className="text-xs text-[#475569] leading-relaxed">
              {t(
                'Use this MySQL / MariaDB .SQL dump only when migrating servers or importing directly into Hostinger phpMyAdmin. Active login session tokens are automatically excluded for account security.',
                'সার্ভার পরিবর্তন বা হোস্টিংগার phpMyAdmin-এ সরাসরি ডাটাবেস ইমপোর্ট করতে এই .SQL ফাইল ব্যবহার করুন। নিরাপত্তার জন্য অ্যাক্টিভ লগইন সেশন টোকেন এতে রাখা হয় না।'
              )}
            </p>
            <button
              type="button"
              onClick={handleDownloadSqlDump}
              disabled={exportingSql}
              className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] disabled:opacity-60 text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileCode className="w-4 h-4" />
              <span>
                {exportingSql
                  ? t('Preparing Hostinger .SQL...', 'হোস্টিংগার .SQL তৈরি হচ্ছে...')
                  : t('Download Hostinger MySQL (.SQL)', 'হোস্টিংগার MySQL (.SQL) ডাউনলোড')}
              </span>
            </button>
          </div>
        )}
      </section>

      <p className="text-[11px] text-[#64748B] px-1">
        {t(
          'Every backup download, Excel export, safety point, and restore action is automatically recorded in the Activity Log tab.',
          'প্রতিটি ব্যাকআপ ডাউনলোড, এক্সেল এক্সপোর্ট, সেফটি পয়েন্ট এবং রিস্টোর কার্যক্রম স্বয়ংক্রিয়ভাবে অ্যাক্টিভিটি লগ ট্যাবে সংরক্ষিত হয়।'
        )}
      </p>

      {/* Password-Protected Restore Confirmation Modal */}
      {pendingRestore && (
        <ModalShell
          onClose={() => {
            if (!restoring) {
              setPendingRestore(null);
              setRestorePassword('');
              setRestoreError('');
            }
          }}
          title={t('Confirm Secure Data Restore', 'নিরাপদ ডাটা রিস্টোর নিশ্চিত করুন')}
          subtitle={t(
            'Verify backup details and enter your Master Admin password to proceed.',
            'ব্যাকআপের তথ্য মিলিয়ে নিন এবং রিস্টোর করতে আপনার অ্যাডমিন পাসওয়ার্ড দিন।'
          )}
          icon={
            <div className="w-9 h-9 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
          }
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          headerClassName="border-[#E5E2DC] bg-[#FCFBF8] text-[#0F172A]"
          footerClassName="border-[#E5E2DC] bg-[#F6F4EF]"
          onSubmit={handleConfirmRestore}
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => {
                  setPendingRestore(null);
                  setRestorePassword('');
                  setRestoreError('');
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-[#EFECE6] disabled:opacity-60 text-[#334155] border border-[#CBD5E1] text-xs font-semibold transition-colors cursor-pointer"
              >
                {t('Cancel', 'বাতিল করুন')}
              </button>
              <button
                type="submit"
                disabled={restoring || !restorePassword.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className={`w-4 h-4 ${restoring ? 'animate-spin' : ''}`} />
                <span>
                  {restoring
                    ? t('Restoring Shop Data...', 'ডাটা রিস্টোর হচ্ছে...')
                    : t('Verify Password & Restore', 'পাসওয়ার্ড যাচাই ও রিস্টোর')}
                </span>
              </button>
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            {/* Source & Integrity Verification */}
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-emerald-950 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5 min-w-0">
                <p className="font-semibold break-words">
                  {t('Verified Backup:', 'যাচাইকৃত ব্যাকআপ:')} {pendingRestore.sourceLabel}
                </p>
                {pendingRestore.preview.exportedAt && (
                  <p className="text-[11px] text-emerald-800">
                    {t('Created:', 'তৈরির সময়:')}{' '}
                    {formatDateTime(pendingRestore.preview.exportedAt, lang)}
                  </p>
                )}
              </div>
            </div>

            {/* Side-by-Side Comparison */}
            <div className="rounded-xl border border-[#DCE0E6] bg-white overflow-hidden">
              <div className="grid grid-cols-3 bg-[#F6F4EF] px-3 py-2 font-semibold text-[#334155] border-b border-[#E5E2DC]">
                <span>{t('Data Type', 'তথ্যের ধরন')}</span>
                <span className="text-right">{t('Current', 'বর্তমান')}</span>
                <span className="text-right">{t('After Restore', 'রিস্টোরের পর')}</span>
              </div>
              <div className="divide-y divide-[#ECEAE4] tabular-nums">
                <div className="grid grid-cols-3 px-3 py-2">
                  <span className="text-[#475569]">{t('Orders', 'অর্ডার')}</span>
                  <span className="text-right font-mono text-[#64748B]">
                    {pendingRestore.preview.currentSummary.totalOrders}
                  </span>
                  <span className="text-right font-mono font-bold text-[#0F172A]">
                    {pendingRestore.preview.incomingSummary.totalOrders}
                  </span>
                </div>
                <div className="grid grid-cols-3 px-3 py-2">
                  <span className="text-[#475569]">{t('Customers', 'গ্রাহক')}</span>
                  <span className="text-right font-mono text-[#64748B]">
                    {pendingRestore.preview.currentSummary.totalCustomers}
                  </span>
                  <span className="text-right font-mono font-bold text-[#0F172A]">
                    {pendingRestore.preview.incomingSummary.totalCustomers}
                  </span>
                </div>
                <div className="grid grid-cols-3 px-3 py-2">
                  <span className="text-[#475569]">{t('Catalog & Fabrics', 'পণ্য ও কাপড়')}</span>
                  <span className="text-right font-mono text-[#64748B]">
                    {pendingRestore.preview.currentSummary.totalCatalogItems}
                  </span>
                  <span className="text-right font-mono font-bold text-[#0F172A]">
                    {pendingRestore.preview.incomingSummary.totalCatalogItems}
                  </span>
                </div>
                <div className="grid grid-cols-3 px-3 py-2">
                  <span className="text-[#475569]">{t('Finance & Logs', 'হিসাব ও লগ')}</span>
                  <span className="text-right font-mono text-[#64748B]">
                    {pendingRestore.preview.currentSummary.totalOperationsRecords}
                  </span>
                  <span className="text-right font-mono font-bold text-[#0F172A]">
                    {pendingRestore.preview.incomingSummary.totalOperationsRecords}
                  </span>
                </div>
              </div>
            </div>

            {/* Automatic Pre-Restore Safety Copy Notice */}
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2.5 leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                {t(
                  'Before replacing live data, the server will automatically save a safety copy of your current shop data so you can undo anytime. Your current admin session stays logged in.',
                  'রিস্টোর শুরু করার আগেই বর্তমান দোকানের ডাটার একটি অটো সেফটি কপি সার্ভারে সংরক্ষণ করা হবে, যাতে প্রয়োজনে সাথে সাথে আগের অবস্থায় ফেরা যায়। আপনার লগইন সেশন চালু থাকবে।'
                )}
              </span>
            </div>

            {/* Master Admin Password Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="restore-admin-password"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {t('Master Admin Password', 'মাস্টার অ্যাডমিন পাসওয়ার্ড')}
              </label>
              <div className="relative">
                <input
                  id="restore-admin-password"
                  type={showRestorePassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={restorePassword}
                  onChange={(e) => {
                    setRestorePassword(e.target.value);
                    if (restoreError) setRestoreError('');
                  }}
                  placeholder={t('Enter your admin password', 'আপনার অ্যাডমিন পাসওয়ার্ড লিখুন')}
                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-white border border-[#C5CBD4] focus:border-[#1E293B] focus:outline-none text-sm text-[#0F172A]"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowRestorePassword((v) => !v)}
                  aria-label={
                    showRestorePassword
                      ? t('Hide password', 'পাসওয়ার্ড লুকান')
                      : t('Show password', 'পাসওয়ার্ড দেখুন')
                  }
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg text-[#64748B] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                >
                  {showRestorePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {restoreError && (
                <p className="text-xs text-rose-700 font-medium flex items-center gap-1.5 pt-0.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{restoreError}</span>
                </p>
              )}
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
