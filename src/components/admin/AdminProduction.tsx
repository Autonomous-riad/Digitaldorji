import React, { useEffect, useMemo, useState } from 'react';
import { ADMIN_COUNTS_CHANGED_EVENT, adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import {
  hasPermission,
  hasStaffCapability,
  isWorkshopStaffUser,
} from '../../utils/permissions';
import { safeFormatCount } from '../../utils/currency';
import { ModalShell } from '../common/ModalShell';
import { toast } from 'sonner';
import { AdminActionConfirmModal } from './AdminActionConfirmModal';
import { getStageMeta } from '../../utils/orderStageMeta';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';
import { AdminJobSlipPrint } from './AdminJobSlipPrint';
import { OrderCustomDesignSection } from './OrderCustomDesignSection';
import { resolveOrderCustomDesign } from '../../utils/orderCustomDesign';
import {
  PickupPhotoLightbox,
  PickupPhotoLightboxState,
} from '../staff/PickupManifestBlock';
import {
  Scissors,
  RefreshCw,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Search,
  X,
  FileText,
  Printer,
  ExternalLink,
  Ruler,
  Shirt,
  Phone,
  Truck,
  Save,
  Users,
  AlertTriangle,
  ZoomIn
} from 'lucide-react';

type MobileColumnFilter = 'all' | 'cutting' | 'stitching' | 'qc';

const MEASUREMENT_LABELS: Record<string, { en: string; bn: string }> = {
  chest: { en: 'Chest', bn: 'বুক' },
  waist: { en: 'Waist', bn: 'কোমর' },
  shoulder: { en: 'Shoulder', bn: 'কাঁধ' },
  sleeve: { en: 'Sleeve', bn: 'হাতা' },
  sleeve_length: { en: 'Sleeve Length', bn: 'হাতার লম্বা' },
  length: { en: 'Length', bn: 'লম্বা' },
  body_length: { en: 'Body Length', bn: 'বডির লম্বা' },
  neck: { en: 'Neck', bn: 'গলা' },
  collar: { en: 'Collar', bn: 'কলার' },
  cuff: { en: 'Cuff', bn: 'কাফ' },
  armhole: { en: 'Armhole', bn: 'বগল' },
  hip: { en: 'Hip', bn: 'হিপ' },
  pant_length: { en: 'Pant Length', bn: 'প্যান্টের লম্বা' },
  thigh: { en: 'Thigh', bn: 'থাই' },
  knee: { en: 'Knee', bn: 'হাঁটু' },
  bottom_flare: { en: 'Bottom Flare', bn: 'মুহুরি' },
  hem: { en: 'Hem', bn: 'নিচের ঘের' },
  inseam: { en: 'Inseam', bn: 'ইনসিম' },
  back_width: { en: 'Back Width', bn: 'পিঠের চওড়া' },
  bicep: { en: 'Bicep', bn: 'বাহু' },
  wrist: { en: 'Wrist', bn: 'কবজি' },
  bust: { en: 'Bust', bn: 'বুক' },
  kameez_length: { en: 'Kameez Length', bn: 'কামিজের লম্বা' },
  salwar_length: { en: 'Salwar Length', bn: 'সালোয়ারের লম্বা' },
  blouse_length: { en: 'Blouse Length', bn: 'ব্লাউজের লম্বা' }
};

function getNormalizedStage(item: any): string {
  const s = String(item?.currentStage || item?.status || '').toLowerCase();
  if (s === 'fabric_received') return 'fabric_received_at_shop';
  if (s === 'cutting') return 'cutting_in_progress';
  if (s === 'sewing') return 'stitching_in_progress';
  if (s === 'quality_check') return 'quality_and_ironing';
  return s;
}

export const AdminProduction: React.FC = () => {
  const { lang, t, garments } = useTailor();
  const { user } = useAuth();
  const { currentPath, navigate } = useRouter();

  const canManageWorkshop = user?.role === 'admin' || hasPermission(user, 'orders', 'edit');
  const isStaffPortal = currentPath.startsWith('/staff');
  const isWorkshopStaff = isWorkshopStaffUser(user);
  const canAssignStaff = hasStaffCapability(user, 'canAssignStaff');
  const canViewCustomerContact = hasStaffCapability(user, 'canViewCustomerContact');
  const canEditJob = (item: any) =>
    Boolean(canManageWorkshop && (!isWorkshopStaff || item?.isAssignedToMe === true));

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [mobileColumn, setMobileColumn] = useState<MobileColumnFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState<any>(null);
  const [jobNotesDraft, setJobNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [jobSlipOrder, setJobSlipOrder] = useState<any | null>(null);
  const [photoLightbox, setPhotoLightbox] = useState<PickupPhotoLightboxState | null>(null);
  const [pendingStageConfirm, setPendingStageConfirm] = useState<{
    orderId: string;
    orderNumber: string;
    fromStage: string;
    nextStage: string;
    successLabelEn: string;
    successLabelBn: string;
  } | null>(null);

  const artisanWorkload: Array<{
    id: string;
    name: string;
    role: string;
    cutting: number;
    stitching: number;
    qc: number;
    totalActive: number;
    overloaded: boolean;
  }> = (Array.isArray(data?.artisanWorkload) ? data.artisanWorkload : []).map((a: any, idx: number) => {
    const total = Number(a.totalActive ?? a.total ?? 0) || 0;
    return {
      id: a.id || `artisan-${idx}-${a.name || 'unknown'}`,
      name: a.name || 'Artisan',
      role: a.role || 'Tailor',
      cutting: Number(a.cutting) || 0,
      stitching: Number(a.stitching) || 0,
      qc: Number(a.qc) || 0,
      totalActive: total,
      overloaded: Boolean(a.overloaded ?? total >= 5),
    };
  });

  const fetchProduction = async (keepSelectedId?: string) => {
    setLoading(true);
    try {
      const res = await adminApi.getProduction();
      setData(res);
      if (keepSelectedId) {
        const all = [
          ...(res?.cuttingQueue || []),
          ...(res?.stitchingQueue || []),
          ...(res?.qcQueue || [])
        ];
        const refreshed = all.find((item: any) => item.id === keepSelectedId);
        if (refreshed) {
          setSelectedJob(refreshed);
          setJobNotesDraft(refreshed.tailorNotes || '');
        } else {
          setSelectedJob(null);
        }
      }
    } catch (err) {
      console.error('Failed to load production floor:', err);
      toast.error(t('Could not load workshop floor.', 'সেলাই ওয়ার্কশপের তথ্য লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProduction();
    const handleCountsChanged = () => {
      fetchProduction();
    };
    window.addEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleCountsChanged);
    return () => {
      window.removeEventListener(ADMIN_COUNTS_CHANGED_EVENT, handleCountsChanged);
    };
  }, []);

  const openJobSheet = (item: any) => {
    setSelectedJob(item);
    setJobNotesDraft(item.tailorNotes || '');
  };

  const handleAssignWorker = async (
    orderId: string,
    field: 'assignedTailor' | 'assignedInspector',
    workerName: string
  ) => {
    if (!canAssignStaff) {
      toast.error(t('You do not have permission to assign artisans.', 'কারিগর নিয়োগ করার অনুমতি আপনার নেই।'));
      return;
    }
    setBusyOrderId(orderId);
    try {
      await adminApi.assignArtisan(orderId, { [field]: workerName });
      toast.success(
        workerName
          ? field === 'assignedInspector'
            ? t(`Inspector set: ${workerName}`, `পরিদর্শক নির্ধারণ: ${workerName}`)
            : t(`Assigned ${workerName}`, `${workerName}-কে নিয়োগ দেওয়া হয়েছে`)
          : field === 'assignedInspector'
            ? t('Inspector unassigned', 'পরিদর্শক অপসারণ করা হয়েছে')
            : t('Artisan unassigned', 'কারিগর অপসারণ করা হয়েছে')
      );
      await fetchProduction(selectedJob?.id === orderId ? orderId : undefined);
    } catch (err: any) {
      console.error('Failed to assign worker:', err);
      toast.error(err.message || t('Could not update assignment.', 'নিয়োগ আপডেট করা যায়নি।'));
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedJob || !canEditJob(selectedJob)) return;
    setSavingNotes(true);
    try {
      await adminApi.assignArtisan(selectedJob.id, { tailorNotes: jobNotesDraft });
      toast.success(t('Tailor notes saved', 'দর্জির নোট সংরক্ষণ করা হয়েছে'));
      await fetchProduction(selectedJob.id);
    } catch (err: any) {
      console.error('Failed to save tailor notes:', err);
      toast.error(err.message || t('Could not save notes.', 'নোট সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingNotes(false);
    }
  };

  const handleStageTransition = (
    orderId: string,
    nextStage: string,
    successLabelEn: string,
    successLabelBn: string
  ) => {
    const allOrders = [
      ...(data?.cuttingQueue || []),
      ...(data?.stitchingQueue || []),
      ...(data?.qcQueue || []),
    ];
    const orderObj =
      allOrders.find((item: any) => item.id === orderId) ||
      (selectedJob?.id === orderId ? selectedJob : null);
    if (!canEditJob(orderObj)) {
      toast.error(
        isWorkshopStaff
          ? t('You can only advance stages on jobs assigned to you.', 'আপনি শুধুমাত্র নিজের নামে বরাদ্দ কাজের ধাপ পরিবর্তন করতে পারবেন।')
          : t('You do not have permission to change workshop stages.', 'ধাপ পরিবর্তন করার অনুমতি আপনার নেই।')
      );
      return;
    }
    setPendingStageConfirm({
      orderId,
      orderNumber: orderObj?.orderNumber || orderId,
      fromStage: getNormalizedStage(orderObj) || 'fabric_received_at_shop',
      nextStage,
      successLabelEn,
      successLabelBn,
    });
  };

  const executeStageTransition = async () => {
    if (!pendingStageConfirm) return;
    const { orderId, nextStage, successLabelEn, successLabelBn } = pendingStageConfirm;
    setBusyOrderId(orderId);
    try {
      await adminApi.assignArtisan(orderId, { currentStage: nextStage });
      toast.success(t(successLabelEn, successLabelBn));
      setPendingStageConfirm(null);
      await fetchProduction(selectedJob?.id === orderId && nextStage !== 'ready' ? orderId : undefined);
      if (selectedJob?.id === orderId && nextStage === 'ready') {
        setSelectedJob(null);
      }
    } catch (err: any) {
      console.error('Failed to update workshop stage:', err);
      toast.error(err.message || t('Could not update workshop stage.', 'ধাপ আপডেট করা যায়নি।'));
    } finally {
      setBusyOrderId(null);
    }
  };

  const getGarmentName = (item: any) =>
    isBn
      ? item?.garment?.nameBn || item?.garment?.nameEn || 'কাস্টম পোশাক'
      : item?.garment?.nameEn || 'Custom Garment';

  const getMeasurementLabel = (key: string) => {
    const normalized = key.toLowerCase().replace(/[\s-]+/g, '_');
    const match = MEASUREMENT_LABELS[normalized];
    if (match) return isBn ? match.bn : match.en;
    return key.replace(/_/g, ' ');
  };

  const getRoleLabel = (role: string) => {
    if (!isBn) return role;
    if (role === 'Cutting Master') return 'কাটিং মাস্টার';
    if (role === 'Master Tailor') return 'মাস্টার টেইলার';
    if (role === 'Artisan Stitcher') return 'সেলাই কারিগর';
    if (role === 'Quality Inspector') return 'মান পরিদর্শক';
    return role;
  };

  const rawCutting = data?.cuttingQueue || [];
  const rawStitching = data?.stitchingQueue || [];
  const rawQc = data?.qcQueue || [];
  const readyCount = Number(data?.readyCount) || 0;
  const artisans = data?.artisans || [];

  const cuttingAndTailorOptions = useMemo(() => {
    return [...artisans].sort((a: any, b: any) => {
      const aInspector = a.role === 'Quality Inspector' ? 1 : 0;
      const bInspector = b.role === 'Quality Inspector' ? 1 : 0;
      return aInspector - bInspector;
    });
  }, [artisans]);

  const qcInspectorOptions = useMemo(() => {
    return [...artisans].sort((a: any, b: any) => {
      const score = (role: string) =>
        role === 'Quality Inspector' ? 0 : role === 'Master Tailor' ? 1 : 2;
      return score(a.role) - score(b.role);
    });
  }, [artisans]);

  const filterQueue = (queue: any[]) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return queue;
    return queue.filter((item) => {
      return (
        item.orderNumber?.toLowerCase().includes(q) ||
        item.customerName?.toLowerCase().includes(q) ||
        item.customerPhone?.toLowerCase().includes(q) ||
        item.garment?.nameEn?.toLowerCase().includes(q) ||
        item.garment?.nameBn?.toLowerCase().includes(q) ||
        item.assignedTailor?.toLowerCase().includes(q) ||
        item.assignedInspector?.toLowerCase().includes(q) ||
        item.referenceClothDetails?.tagNumber?.toLowerCase().includes(q)
      );
    });
  };

  const cuttingQueue = useMemo(() => filterQueue(rawCutting), [rawCutting, searchQuery]);
  const stitchingQueue = useMemo(() => filterQueue(rawStitching), [rawStitching, searchQuery]);
  const qcQueue = useMemo(() => filterQueue(rawQc), [rawQc, searchQuery]);

  if (loading && !data) {
    return (
      <div className="p-8 flex flex-col items-center justify-center text-[#475569] min-h-[340px]">
        <RefreshCw className="w-7 h-7 animate-spin text-[#1E293B] mb-3" />
        <span className="text-sm font-medium">
          {t('Loading workshop queues...', 'ওয়ার্কশপের কাজের তালিকা লোড হচ্ছে...')}
        </span>
      </div>
    );
  }

  const showCutting = mobileColumn === 'all' || mobileColumn === 'cutting';
  const showStitching = mobileColumn === 'all' || mobileColumn === 'stitching';
  const showQc = mobileColumn === 'all' || mobileColumn === 'qc';

  const openDeliveryQueue = () => {
    navigate(isStaffPortal ? '/staff/delivery' : '/admin/logistics?tab=delivery');
  };

  const openFullOrder = (orderNumber: string) => {
    setSelectedJob(null);
    navigate(
      `${isStaffPortal ? '/staff/orders' : '/admin/orders'}?order=${encodeURIComponent(orderNumber)}`
    );
  };

  const renderCardMetaLine = (item: any) => {
    const measurementCount = Object.keys(item.measurements || {}).length;
    const designCount = resolveOrderCustomDesign(item, garments, lang).designOptions.length;
    const hasSampleTag =
      item.measurementMethod === 'reference_sample' && Boolean(item.referenceClothDetails?.tagNumber);
    const hasNotes = Boolean(item.tailorNotes?.trim() || item.fabricDetails?.specialInstructions?.trim());

    if (!measurementCount && !designCount && !hasSampleTag && !hasNotes) return null;

    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#475569]">
        {designCount > 0 && (
          <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
            <Scissors className="w-3 h-3 text-[#334155]" />
            <span className="font-mono tabular-nums">{fmtNum(designCount)} {t('design parts', 'ডিজাইন')}</span>
          </span>
        )}
        {measurementCount > 0 && (
          <span className="inline-flex items-center gap-1 font-medium">
            <Ruler className="w-3 h-3 text-[#334155]" />
            <span className="font-mono tabular-nums">{fmtNum(measurementCount)} {t('measurements', 'টি মাপ')}</span>
          </span>
        )}
        {hasSampleTag && (
          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#1E293B]">
            <Shirt className="w-3 h-3" />
            <span>{t('Sample', 'নমুনা')}: {item.referenceClothDetails.tagNumber}</span>
          </span>
        )}
        {hasNotes && (
          <span className="inline-flex items-center gap-1 font-medium text-[#1E293B]">
            <FileText className="w-3 h-3" />
            <span>{t('Has notes', 'নোট যুক্ত')}</span>
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5 w-full min-w-0">
      <AdminOrdersHubBar />
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <Scissors className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Workshop Floor', 'সেলাই ও কাটিং ওয়ার্কশপ')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Tap any job card to view measurements, style specs, notes, and printable workshop slips.',
              'যেকোনো অর্ডারে ট্যাপ করে মাপ, ডিজাইন, নোট ও স্লিপ দেখুন এবং ধাপ অনুযায়ী কাজ পরিচালনা করুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {!canManageWorkshop && (
            <span className="px-3 py-1.5 bg-[#EFECE6] border border-[#C5CBD4] text-[#334155] rounded-xl text-xs font-semibold">
              {t('View Only', 'শুধুমাত্র দেখার অনুমতি')}
            </span>
          )}
          {readyCount > 0 && (
            <button
              type="button"
              onClick={openDeliveryQueue}
              className="min-h-[44px] px-3.5 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
            >
              <Truck className="w-3.5 h-3.5 text-[#1E293B]" />
              <span>
                {t(`Ready Queue (${readyCount})`, `ডেলিভারি প্রস্তুত (${fmtNum(readyCount)})`)}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-[#475569]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchProduction()}
            className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors ml-auto sm:ml-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      </div>

      {/* Live Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t(
            'Search by order #, customer, phone, garment, or artisan...',
            'অর্ডার #, গ্রাহকের নাম, ফোন, পোশাক বা কারিগর দিয়ে খুঁজুন...'
          )}
          className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t('Clear search', 'সার্চ মুছুন')}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#EFECE6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Artisan Workload Strip */}
      {artisanWorkload.length > 0 && (
        <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#334155] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#1E293B]" />
              <span>{t('Artisan Workload', 'কারিগরদের কাজের চাপ')}</span>
            </h2>
            <span className="text-[11px] text-[#64748B]">
              {t('Click any artisan to filter their active jobs', 'যেকোনো কারিগরে ক্লিক করে তাঁর কাজগুলো দেখুন')}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {artisanWorkload.map((artisan) => {
              const isSelected = searchQuery.trim().toLowerCase() === artisan.name.trim().toLowerCase();
              return (
                <button
                  key={artisan.id}
                  type="button"
                  onClick={() => setSearchQuery(isSelected ? '' : artisan.name)}
                  className={`text-left rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                      : artisan.overloaded
                      ? 'bg-amber-50/80 border-amber-300 text-[#0F172A] hover:border-amber-400'
                      : 'bg-[#F6F4EF] border-[#DCE0E6] text-[#0F172A] hover:border-[#94A3B8]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate flex items-center gap-1.5">
                      <span className="truncate">{artisan.name}</span>
                      {artisan.overloaded && (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-amber-300' : 'text-amber-600'}`}
                          aria-label={t('Overloaded', 'অতিরিক্ত কাজ')}
                        />
                      )}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 tabular-nums flex flex-wrap items-center gap-x-2 ${
                        isSelected ? 'text-[#CBD5E1]' : 'text-[#475569]'
                      }`}
                    >
                      <span>
                        {t('Cut', 'কাটিং')}:{' '}
                        <strong className={isSelected ? 'text-white' : 'text-[#0F172A]'}>
                          {fmtNum(artisan.cutting)}
                        </strong>
                      </span>
                      <span>
                        {t('Stitch', 'সেলাই')}:{' '}
                        <strong className={isSelected ? 'text-white' : 'text-[#0F172A]'}>
                          {fmtNum(artisan.stitching)}
                        </strong>
                      </span>
                      <span>
                        {t('QC', 'মান যাচাই')}:{' '}
                        <strong className={isSelected ? 'text-white' : 'text-[#0F172A]'}>
                          {fmtNum(artisan.qc)}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold tabular-nums shrink-0 ${
                      isSelected
                        ? 'bg-[#FCFBF8]/20 text-[#FCFBF8]'
                        : artisan.overloaded
                        ? 'bg-amber-600 text-white'
                        : artisan.totalActive > 0
                        ? 'bg-[#1E293B] text-[#FCFBF8]'
                        : 'bg-[#E4E1DA] text-[#475569]'
                    }`}
                  >
                    {fmtNum(artisan.totalActive)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mobile Stage Switcher (< lg) */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 rounded-2xl border border-[#DCE0E6] text-xs">
        {[
          {
            id: 'all',
            label: `${t('All', 'সব')} (${fmtNum(cuttingQueue.length + stitchingQueue.length + qcQueue.length)})`
          },
          { id: 'cutting', label: `${t('Cutting', 'কাটিং')} (${fmtNum(cuttingQueue.length)})` },
          { id: 'stitching', label: `${t('Stitching', 'সেলাই')} (${fmtNum(stitchingQueue.length)})` },
          { id: 'qc', label: `${t('QC & Iron', 'মান যাচাই')} (${fmtNum(qcQueue.length)})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileColumn(tab.id as MobileColumnFilter)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              mobileColumn === tab.id ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:bg-[#EFECE6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 3 Workstation Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Workstation 1: Cutting Table */}
        <div
          className={`${showCutting ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('1. Cutting Table', '১. কাটিং টেবিল')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6]">
              {fmtNum(cuttingQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {cuttingQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {searchQuery
                  ? t('No matching orders in cutting.', 'কাটিং টেবিলে কোনো মিল পাওয়া যায়নি।')
                  : t('No garments waiting for cutting.', 'কাটিং টেবিলে কোনো পোশাক অপেক্ষমাণ নেই।')}
              </p>
            ) : (
              cuttingQueue.map((item: any) => {
                const isShopFab =
                  item.orderType === 'fabric_and_tailoring' || item.fabricDetails?.fabricSource === 'shop_fabric';
                const isBusy = busyOrderId === item.id;
                const stage = getNormalizedStage(item);
                const isCuttingActive = stage === 'cutting_in_progress';

                return (
                  <div
                    key={item.id}
                    className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] hover:border-[#94A3B8] transition-colors space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => openJobSheet(item)}
                      className="w-full text-left space-y-1.5 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1E293B] group-hover:underline">
                          {item.orderNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-[#C5CBD4] bg-[#FCFBF8] text-[11px] font-semibold text-[#1E293B]">
                          {isCuttingActive
                            ? t('Cutting Active', 'কাটিং চলছে')
                            : t('Fabric Received', 'কাপড় প্রাপ্ত')}
                        </span>
                      </div>

                      <p className="text-sm text-[#0F172A] font-bold leading-snug">
                        {item.customerName}{' '}
                        <span className="text-[#475569] font-medium">· {getGarmentName(item)}</span>
                      </p>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#475569]">
                        <span className="font-semibold text-[#334155]">
                          {isShopFab ? t('Shop Fabric', 'দোকানের কাপড়') : t('Customer Fabric', 'গ্রাহকের কাপড়')}
                        </span>
                        {item.fabricDetails?.fabricType && (
                          <span className="font-mono tabular-nums">
                            · {item.fabricDetails.fabricType} ({fmtNum(item.fabricDetails.lengthGaz || 2.5)}{' '}
                            {t('Gaz', 'গজ')})
                          </span>
                        )}
                      </div>

                      {renderCardMetaLine(item)}
                    </button>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openJobSheet(item)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Ruler className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Specs & Notes', 'মাপ ও বিবরণ')}</span>
                      </button>

                      <select
                        value={item.assignedTailor || ''}
                        disabled={isBusy || !canAssignStaff}
                        onChange={(e) => handleAssignWorker(item.id, 'assignedTailor', e.target.value)}
                        aria-label={t('Cutting master', 'কাটিং মাস্টার')}
                        className="min-h-[42px] flex-1 min-w-0 bg-[#FCFBF8] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
                      >
                        <option value="">{t('Select Master...', 'কারিগর নির্বাচন...')}</option>
                        {cuttingAndTailorOptions.map((a: any) => (
                          <option key={a.id} value={a.name}>
                            {a.name} ({getRoleLabel(a.role)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex flex-wrap items-center gap-2">
                      {canEditJob(item) ? (
                        <>
                          {!isCuttingActive && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleStageTransition(
                                  item.id,
                                  'cutting_in_progress',
                                  'Cutting started',
                                  'কাটিং শুরু করা হয়েছে'
                                )
                              }
                              className="min-h-[44px] flex-1 px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                            >
                              <Scissors className="w-3.5 h-3.5" />
                              <span>{t('Start Cutting', 'কাটিং শুরু')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStageTransition(
                                item.id,
                                'stitching_in_progress',
                                'Moved to stitching line',
                                'সেলাই লাইনে পাঠানো হয়েছে'
                              )
                            }
                            className="min-h-[44px] flex-1 px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1 disabled:opacity-50 transition-colors"
                          >
                            <span>{isBusy ? t('Updating...', 'হচ্ছে...') : t('Move to Stitch', 'সেলাইয়ে পাঠান')}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <p className="w-full text-[11px] text-[#64748B] font-medium py-1">
                          {isWorkshopStaff
                            ? t('Assigned to another tailor — view only', 'অন্য কারিগরের কাজ — শুধুমাত্র দেখুন')
                            : t('View only', 'শুধুমাত্র দেখার জন্য')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Workstation 2: Stitching Line */}
        <div
          className={`${showStitching ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('2. Stitching Line', '২. সেলাই লাইন')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-[#EFECE6] text-[#0F172A] border border-[#DCE0E6]">
              {fmtNum(stitchingQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {stitchingQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {searchQuery
                  ? t('No matching orders on sewing machines.', 'সেলাই লাইনে কোনো মিল পাওয়া যায়নি।')
                  : t('No garments currently on sewing machines.', 'এই মুহূর্তে কোনো পোশাক সেলাই হচ্ছে না।')}
              </p>
            ) : (
              stitchingQueue.map((item: any) => {
                const isShopFab =
                  item.orderType === 'fabric_and_tailoring' || item.fabricDetails?.fabricSource === 'shop_fabric';
                const isBusy = busyOrderId === item.id;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] hover:border-[#94A3B8] transition-colors space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => openJobSheet(item)}
                      className="w-full text-left space-y-1.5 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1E293B] group-hover:underline">
                          {item.orderNumber}
                        </span>
                        <span className="text-[11px] font-semibold text-[#475569]">
                          {isShopFab ? t('Shop Fabric', 'দোকানের কাপড়') : t('Customer Fabric', 'গ্রাহকের কাপড়')}
                        </span>
                      </div>

                      <p className="text-sm text-[#0F172A] font-bold leading-snug">
                        {item.customerName}{' '}
                        <span className="text-[#475569] font-medium">· {getGarmentName(item)}</span>
                      </p>

                      <p className="text-xs text-[#475569] line-clamp-2">
                        {t('Notes', 'নোট')}: {item.tailorNotes || t('Standard fitting', 'সাধারণ ফিটিং')}
                      </p>

                      {renderCardMetaLine(item)}
                    </button>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openJobSheet(item)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                      >
                        <Ruler className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Specs & Notes', 'মাপ ও বিবরণ')}</span>
                      </button>

                      <select
                        value={item.assignedTailor || ''}
                        disabled={isBusy || !canAssignStaff}
                        onChange={(e) => handleAssignWorker(item.id, 'assignedTailor', e.target.value)}
                        aria-label={t('Stitching artisan', 'সেলাই কারিগর')}
                        className="min-h-[42px] flex-1 min-w-0 bg-[#FCFBF8] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
                      >
                        <option value="">{t('Assign Stitcher...', 'কারিগর নির্বাচন...')}</option>
                        {cuttingAndTailorOptions.map((a: any) => (
                          <option key={a.id} value={a.name}>
                            {a.name} ({getRoleLabel(a.role)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center gap-2">
                      {canEditJob(item) ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStageTransition(
                                item.id,
                                'cutting_in_progress',
                                'Returned to cutting table',
                                'কাটিং টেবিলে ফেরত পাঠানো হয়েছে'
                              )
                            }
                            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1 shrink-0 disabled:opacity-50 transition-colors"
                            title={t('Send back to cutting', 'কাটিংয়ে ফেরত পাঠান')}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>{t('Cutting', 'কাটিংয়ে ফেরত')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStageTransition(
                                item.id,
                                'quality_and_ironing',
                                'Moved to QC & ironing',
                                'মান যাচাই ও ইস্ত্রিতে পাঠানো হয়েছে'
                              )
                            }
                            className="min-h-[44px] flex-1 px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1 disabled:opacity-50 transition-colors"
                          >
                            <span>{isBusy ? t('Updating...', 'হচ্ছে...') : t('To QC & Iron', 'মান যাচাইয়ে পাঠান')}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <p className="w-full text-[11px] text-[#64748B] font-medium py-1">
                          {isWorkshopStaff
                            ? t('Assigned to another tailor — view only', 'অন্য কারিগরের কাজ — শুধুমাত্র দেখুন')
                            : t('View only', 'শুধুমাত্র দেখার জন্য')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Workstation 3: Quality Check & Ironing */}
        <div
          className={`${showQc ? 'block' : 'hidden lg:block'} bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-4`}
        >
          <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3">
            <h2 className="text-sm font-bold text-[#0F172A]">{t('3. QC & Ironing', '৩. মান যাচাই ও ইস্ত্রি')}</h2>
            <span className="px-2.5 py-0.5 rounded-lg text-xs font-mono tabular-nums font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {fmtNum(qcQueue.length)}
            </span>
          </div>

          <div className="space-y-3">
            {qcQueue.length === 0 ? (
              <p className="text-xs text-[#475569] text-center py-8">
                {searchQuery
                  ? t('No matching orders in quality inspection.', 'মান যাচাইয়ে কোনো মিল পাওয়া যায়নি।')
                  : t('No garments waiting for inspection.', 'মান যাচাইয়ের জন্য কোনো পোশাক অপেক্ষমাণ নেই।')}
              </p>
            ) : (
              qcQueue.map((item: any) => {
                const isBusy = busyOrderId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] hover:border-[#94A3B8] transition-colors space-y-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => openJobSheet(item)}
                      className="w-full text-left space-y-1.5 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1E293B] group-hover:underline">
                          {item.orderNumber}
                        </span>
                        <span className="text-[11px] text-[#475569] font-semibold truncate">
                          {getGarmentName(item)}
                        </span>
                      </div>

                      <p className="text-sm text-[#0F172A] font-bold">{item.customerName}</p>

                      {item.assignedTailor && (
                        <p className="text-[11px] text-[#475569]">
                          {t('Stitcher', 'সেলাই কারিগর')}: <strong className="text-[#1E293B]">{item.assignedTailor}</strong>
                        </p>
                      )}

                      {renderCardMetaLine(item)}
                    </button>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openJobSheet(item)}
                        className="min-h-[38px] px-3 py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                      >
                        <Ruler className="w-3.5 h-3.5 text-[#1E293B]" />
                        <span>{t('Specs & Notes', 'মাপ ও বিবরণ')}</span>
                      </button>

                      <select
                        value={item.assignedInspector || ''}
                        disabled={isBusy || !canAssignStaff}
                        onChange={(e) => handleAssignWorker(item.id, 'assignedInspector', e.target.value)}
                        aria-label={t('QC Inspector', 'মান পরিদর্শক')}
                        className="min-h-[42px] flex-1 min-w-0 bg-[#FCFBF8] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
                      >
                        <option value="">{t('Assign Inspector...', 'পরিদর্শক নির্বাচন...')}</option>
                        {qcInspectorOptions.map((a: any) => (
                          <option key={a.id} value={a.name}>
                            {a.name} ({getRoleLabel(a.role)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pt-2.5 border-t border-[#DCE0E6] flex items-center gap-2">
                      {canEditJob(item) ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStageTransition(
                                item.id,
                                'stitching_in_progress',
                                'Returned to stitching for rework',
                                'সেলাই লাইনে ফেরত পাঠানো হয়েছে'
                              )
                            }
                            className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1 shrink-0 disabled:opacity-50 transition-colors"
                            title={t('Return to stitching for alteration', 'সংশোধনের জন্য সেলাইয়ে ফেরত পাঠান')}
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>{t('Stitching', 'সেলাইয়ে ফেরত')}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleStageTransition(
                                item.id,
                                'ready',
                                'Marked ready for delivery queue',
                                'মান যাচাই সম্পন্ন — ডেলিভারি প্রস্তুত তালিকায় পাঠানো হয়েছে'
                              )
                            }
                            className="min-h-[44px] flex-1 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {isBusy ? t('Updating...', 'হচ্ছে...') : t('Ready for Delivery', 'ডেলিভারি প্রস্তুত')}
                            </span>
                          </button>
                        </>
                      ) : (
                        <p className="w-full text-[11px] text-[#64748B] font-medium py-1">
                          {isWorkshopStaff
                            ? t('Assigned to another tailor — view only', 'অন্য কারিগরের কাজ — শুধুমাত্র দেখুন')
                            : t('View only', 'শুধুমাত্র দেখার জন্য')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Interactive Workshop Job Sheet Modal */}
      {selectedJob && (
        <ModalShell
          onClose={() => setSelectedJob(null)}
          maxWidthClass="max-w-2xl"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={
            <span className="flex items-center gap-2 font-mono text-base sm:text-lg text-[#0F172A]">
              <span>{selectedJob.orderNumber}</span>
              <span className="font-sans font-semibold text-sm text-[#475569]">
                · {getGarmentName(selectedJob)}
              </span>
            </span>
          }
          subtitle={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569]">
              <span className="font-semibold text-[#0F172A]">{selectedJob.customerName}</span>
              {!selectedJob.contactRedacted &&
                (!isStaffPortal || canViewCustomerContact) &&
                selectedJob.customerPhone && (
                <a
                  href={`tel:${selectedJob.customerPhone}`}
                  className="inline-flex items-center gap-1 text-[#1E293B] hover:underline font-mono"
                >
                  <Phone className="w-3 h-3" />
                  <span>{selectedJob.customerPhone}</span>
                </a>
              )}
            </span>
          }
          bodyClassName="p-4 sm:p-5 space-y-4 text-xs"
          footer={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setJobSlipOrder({
                      ...selectedJob,
                      tailorNotes: jobNotesDraft || selectedJob.tailorNotes
                    })
                  }
                  className="min-h-[42px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('Job Slip', 'জব স্লিপ প্রিন্ট')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openFullOrder(selectedJob.orderNumber || selectedJob.id)}
                  className="min-h-[42px] px-3.5 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t('Full Order', 'সম্পূর্ণ অর্ডার')}</span>
                </button>
              </div>

              {(() => {
                const st = getNormalizedStage(selectedJob);
                const busy = busyOrderId === selectedJob.id;
                if (!canEditJob(selectedJob)) return null;

                if (st === 'fabric_received_at_shop' || st === 'cutting_in_progress') {
                  return (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleStageTransition(
                          selectedJob.id,
                          'stitching_in_progress',
                          'Moved to stitching line',
                          'সেলাই লাইনে পাঠানো হয়েছে'
                        )
                      }
                      className="min-h-[42px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <span>{t('Move to Stitch', 'সেলাইয়ে পাঠান')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  );
                }
                if (st === 'stitching_in_progress') {
                  return (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleStageTransition(
                          selectedJob.id,
                          'quality_and_ironing',
                          'Moved to QC & ironing',
                          'মান যাচাই ও ইস্ত্রিতে পাঠানো হয়েছে'
                        )
                      }
                      className="min-h-[42px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <span>{t('To QC & Iron', 'মান যাচাইয়ে পাঠান')}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  );
                }
                if (st === 'quality_and_ironing') {
                  return (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleStageTransition(
                          selectedJob.id,
                          'ready',
                          'Marked ready for delivery queue',
                          'মান যাচাই সম্পন্ন — ডেলিভারি প্রস্তুত তালিকায় পাঠানো হয়েছে'
                        )
                      }
                      className="min-h-[42px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t('Ready for Delivery', 'ডেলিভারি প্রস্তুত')}</span>
                    </button>
                  );
                }
                return null;
              })()}
            </div>
          }
        >
          {/* Body Measurements */}
          <div className="bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-[#0F172A] flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-[#1E293B]" />
                <span>{t('Body Measurements (Inches)', 'শরীরের মাপ (ইঞ্চি)')}</span>
              </h4>
              {selectedJob.measurementMethod && (
                <span className="text-[11px] font-semibold text-[#475569]">
                  {selectedJob.measurementMethod === 'reference_sample'
                    ? t('Reference Sample Cloth', 'নমুনা কাপড়')
                    : t('Manual / Saved Profile', 'গ্রাহকের মাপ')}
                </span>
              )}
            </div>

            {Object.keys(selectedJob.measurements || {}).length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {Object.entries(selectedJob.measurements || {}).map(([key, val]) => (
                  <div
                    key={key}
                    className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-[#475569] truncate">{getMeasurementLabel(key)}</span>
                    <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                      {fmtNum(val as number | string)}&quot;
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[#475569]">
                {selectedJob.measurementMethod === 'reference_sample'
                  ? t(
                      'Follow the collected reference sample garment measurements.',
                      'গ্রাহকের কাছ থেকে সংগৃহীত নমুনা কাপড় অনুযায়ী মাপ নিয়ে কাটুন।'
                    )
                  : t('No numeric body measurements attached.', 'সংখ্যাগত শরীরের মাপ যুক্ত নেই।')}
              </p>
            )}
          </div>

          {/* Customer's Chosen Custom Design, Stitching Specs & Own-Fabric Photos */}
          <OrderCustomDesignSection
            order={selectedJob}
            onOpenPhoto={setPhotoLightbox}
          />

          {/* Fabric Source & Optional Sample Cloth (Sample Card shown ONLY for reference_sample orders) */}
          {(() => {
            const jobDesign = resolveOrderCustomDesign(selectedJob, garments, lang);
            const jobOrderNumber = String(selectedJob.orderNumber || selectedJob.id || '');
            return (
              <div className="bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl p-3.5 space-y-2.5">
                <h4 className="font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Shirt className="w-3.5 h-3.5 text-[#1E293B]" />
                  <span>
                    {jobDesign.isSampleMeasurement
                      ? t('Fabric & Reference Sample Cloth', 'কাপড় ও নমুনা পোশাক')
                      : t('Fabric Specification', 'কাপড়ের বিবরণ')}
                  </span>
                </h4>

                <div
                  className={`grid grid-cols-1 ${
                    jobDesign.isSampleMeasurement ? 'sm:grid-cols-2' : ''
                  } gap-2.5 text-xs`}
                >
                  <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-lg p-2.5 space-y-1">
                    <div className="text-[11px] font-semibold text-[#475569]">{t('Fabric Source', 'কাপড়ের উৎস')}</div>
                    <div className="font-semibold text-[#0F172A]">
                      {selectedJob.orderType === 'fabric_and_tailoring' ||
                      selectedJob.fabricDetails?.fabricSource === 'shop_fabric'
                        ? t('Shop Fabric', 'দোকানের কাপড়')
                        : t('Customer Own Fabric', 'গ্রাহকের নিজস্ব কাপড়')}
                    </div>
                    {selectedJob.fabricDetails?.fabricType && (
                      <div className="text-[#334155] font-mono tabular-nums">
                        {selectedJob.fabricDetails.fabricType}
                        {selectedJob.fabricDetails.colorName ? ` · ${selectedJob.fabricDetails.colorName}` : ''}
                        {selectedJob.fabricDetails.lengthGaz
                          ? ` · ${fmtNum(selectedJob.fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')}`
                          : ''}
                      </div>
                    )}
                  </div>

                  {jobDesign.isSampleMeasurement && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-emerald-900">
                        {t('Reference Sample Garment', 'নমুনা পোশাক ও ট্যাগ')}
                      </div>
                      {selectedJob.referenceClothDetails?.tagNumber && (
                        <div className="font-mono font-bold text-[#0F172A]">
                          {t('Tag', 'ট্যাগ')}: #{selectedJob.referenceClothDetails.tagNumber}
                        </div>
                      )}
                      {(selectedJob.referenceClothDetails?.description || selectedJob.referenceClothDetails?.notes) && (
                        <div className="text-[#334155]">
                          {selectedJob.referenceClothDetails.description || selectedJob.referenceClothDetails.notes}
                        </div>
                      )}
                      {jobDesign.samplePhotos.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {jobDesign.samplePhotos.map((photo, idx) => (
                            <button
                              key={`${photo.src}-${idx}`}
                              type="button"
                              onClick={() =>
                                setPhotoLightbox({
                                  orderNumber: jobOrderNumber,
                                  photos: jobDesign.samplePhotos,
                                  index: idx,
                                })
                              }
                              aria-label={`${t('View sample photo', 'নমুনা ছবি দেখুন')}: ${photo.label}`}
                              className="group relative w-14 h-14 rounded-lg overflow-hidden border border-emerald-300 bg-[#FCFBF8] shrink-0 cursor-pointer"
                            >
                              <img
                                src={photo.src}
                                alt={photo.label}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                              />
                              <span
                                aria-hidden="true"
                                className="absolute bottom-1 right-1 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
                              >
                                <ZoomIn className="w-2.5 h-2.5" />
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {selectedJob.proofPhotoUrl && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#475569]">
                      {t('Workshop Proof Photo', 'ওয়ার্কশপ প্রুফ ছবি')}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoLightbox({
                          orderNumber: jobOrderNumber,
                          photos: [
                            {
                              src: selectedJob.proofPhotoUrl,
                              label: t('Workshop Proof Photo', 'ওয়ার্কশপ প্রুফ ছবি'),
                              category: 'fabric',
                            },
                          ],
                          index: 0,
                        })
                      }
                      className="group relative w-24 h-20 rounded-lg overflow-hidden border border-[#C5CBD4] bg-[#FCFBF8] cursor-pointer"
                    >
                      <img
                        src={selectedJob.proofPhotoUrl}
                        alt={t('Workshop Proof Photo', 'ওয়ার্কশপ প্রুফ ছবি')}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 right-1 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
                      >
                        <ZoomIn className="w-2.5 h-2.5" />
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Assign Tailor / Inspector directly in sheet */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                {t('Assigned Cutting / Stitching Artisan', 'নির্ধারিত কাটিং / সেলাই কারিগর')}
              </label>
              <select
                value={selectedJob.assignedTailor || ''}
                disabled={busyOrderId === selectedJob.id || !canAssignStaff}
                onChange={(e) => handleAssignWorker(selectedJob.id, 'assignedTailor', e.target.value)}
                className="w-full min-h-[42px] bg-[#F6F4EF] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-3 py-2 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
              >
                <option value="">{t('Unassigned', 'নির্ধারিত নয়')}</option>
                {cuttingAndTailorOptions.map((a: any) => (
                  <option key={a.id} value={a.name}>
                    {a.name} ({getRoleLabel(a.role)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                {t('QC Inspector', 'মান যাচাই পরিদর্শক')}
              </label>
              <select
                value={selectedJob.assignedInspector || ''}
                disabled={busyOrderId === selectedJob.id || !canAssignStaff}
                onChange={(e) => handleAssignWorker(selectedJob.id, 'assignedInspector', e.target.value)}
                className="w-full min-h-[42px] bg-[#F6F4EF] border border-[#C5CBD4] text-xs text-[#0F172A] font-medium rounded-xl px-3 py-2 focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
              >
                <option value="">{t('Unassigned', 'নির্ধারিত নয়')}</option>
                {qcInspectorOptions.map((a: any) => (
                  <option key={a.id} value={a.name}>
                    {a.name} ({getRoleLabel(a.role)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editable Tailor Notes */}
          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-[#475569]">
              {t('Tailor & Workshop Notes', 'দর্জি ও ওয়ার্কশপ নির্দেশনা')}
            </label>
            <textarea
              rows={3}
              value={jobNotesDraft}
              disabled={!canEditJob(selectedJob) || savingNotes}
              onChange={(e) => setJobNotesDraft(e.target.value)}
              placeholder={t(
                'Write cutting, collar, button, or fitting instructions for the artisan...',
                'কাটিং, কলার, বোতাম বা ফিটিং সংক্রান্ত বিশেষ নির্দেশনা লিখুন...'
              )}
              className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B] disabled:opacity-60"
            />
            {canEditJob(selectedJob) && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingNotes || jobNotesDraft === (selectedJob.tailorNotes || '')}
                  onClick={handleSaveNotes}
                  className="min-h-[40px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingNotes ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Notes', 'নোট সংরক্ষণ')}</span>
                </button>
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* Price-Free Printable Workshop Job Slip */}
      {jobSlipOrder && (
        <AdminJobSlipPrint order={jobSlipOrder} onClose={() => setJobSlipOrder(null)} />
      )}

      {/* Full-Screen Zoom Lightbox for Own-Fabric, Sample & Proof Photos */}
      <PickupPhotoLightbox
        state={photoLightbox}
        onClose={() => setPhotoLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setPhotoLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
      />

      {/* Confirmation Dialog for Every Workshop Stage Change */}
      {(() => {
        const fromMeta = pendingStageConfirm ? getStageMeta(pendingStageConfirm.fromStage) : null;
        const toMeta = pendingStageConfirm ? getStageMeta(pendingStageConfirm.nextStage) : null;
        return (
          <AdminActionConfirmModal
            open={Boolean(pendingStageConfirm)}
            loading={Boolean(pendingStageConfirm && busyOrderId === pendingStageConfirm.orderId)}
            orderNumber={pendingStageConfirm?.orderNumber}
            title={t('Confirm Workshop Stage Change', 'ওয়ার্কশপ ধাপ পরিবর্তন নিশ্চিত করুন')}
            highlightLabel={
              fromMeta && toMeta
                ? `${t(fromMeta.stageTitleEn, fromMeta.stageTitleBn)} → ${t(toMeta.stageTitleEn, toMeta.stageTitleBn)}`
                : undefined
            }
            description={t(
              'Confirming updates the canonical order stage, timeline, and audit log.',
              'নিশ্চিত করলে অর্ডারের ধাপ, টাইমলাইন এবং অডিট লগ আপডেট হবে।'
            )}
            confirmLabel={t('Confirm Stage Change', 'ধাপ পরিবর্তন নিশ্চিত করুন')}
            onCancel={() => setPendingStageConfirm(null)}
            onConfirm={executeStageTransition}
          />
        );
      })()}
    </div>
  );
};
