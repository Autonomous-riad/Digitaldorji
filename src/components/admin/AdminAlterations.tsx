import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Phone,
  MessageCircle,
  Truck,
  X,
  Calendar,
  MapPin,
  Clock,
  CheckCircle2,
  Loader2,
  Image as ImageIcon,
  Lock,
  ExternalLink,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { adminApi, alterationsApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { ViewportPortal } from '../common/ViewportPortal';
import {
  hasPermission,
  isDeliveryStaffUser,
  RIDER_ALLOWED_ALTERATION_STAGES,
} from '../../utils/permissions';
import {
  ALTERATION_STAGE_META,
  ALTERATION_TIME_SLOTS,
  AlterationRequest,
  AlterationStatus,
  getAlterationIssueLabel,
  getAlterationStageMeta,
} from '../../utils/alterationRules';
import {
  buildWhatsAppOrderUrl,
  OrderMessageTemplateKey,
  renderCustomerOrderMessage,
} from '../../utils/orderMessageTemplates';
import { toBengaliNumerals } from '../../utils/currency';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';

interface RiderOption {
  id: string;
  name: string;
  phone: string;
  title: string;
  isDelivery: boolean;
}

const NEXT_STAGE_MAP: Partial<Record<AlterationStatus, AlterationStatus>> = {
  requested: 'pickup_scheduled',
  pickup_scheduled: 'picked_up',
  picked_up: 'in_alteration',
  in_alteration: 'ready',
  ready: 'out_for_delivery',
  out_for_delivery: 'completed',
};

const cleanTel = (phone?: string) => (phone || '').replace(/[^+\d]/g, '');

export const AdminAlterations: React.FC = () => {
  const { lang, t, shopSettings } = useTailor();
  const { user } = useAuth();
  const { currentPath, navigate } = useRouter();
  const isBn = lang === 'bn';
  const isStaffPortal = currentPath.startsWith('/staff');
  const isDeliveryOnly = isDeliveryStaffUser(user);
  const canEditAlterations = user?.role === 'admin' || hasPermission(user, 'orders', 'edit');
  const alterationWindowDays =
    typeof shopSettings?.alterationWindowDays === 'number' ? shopSettings.alterationWindowDays : 7;

  const [requests, setRequests] = useState<AlterationRequest[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [riders, setRiders] = useState<RiderOption[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<
    Partial<Record<OrderMessageTemplateKey, string>>
  >({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<AlterationRequest | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Drawer form state
  const [draftStatus, setDraftStatus] = useState<AlterationStatus>('requested');
  const [draftRiderId, setDraftRiderId] = useState<string>('');
  const [draftPickupDate, setDraftPickupDate] = useState<string>('');
  const [draftAdminNote, setDraftAdminNote] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const loadQueue = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await alterationsApi.adminList();
      if (Array.isArray(res?.requests)) {
        setRequests(res.requests);
      }
      if (res?.counts) setCounts(res.counts);
      if (Array.isArray(res?.riders)) setRiders(res.riders);
    } catch (err: any) {
      if (!silent) {
        toast.error(err?.message || t('Could not load alteration requests.', 'অলটারেশন তালিকা লোড করা যায়নি।'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadQueue(false);
    let active = true;
    adminApi
      .getMessageTemplates()
      .then((res) => {
        if (active && res?.templates) {
          setMessageTemplates(res.templates);
        }
      })
      .catch(() => {});

    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleRealtime = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        loadQueue(true);
      }, 600);
    };
    window.addEventListener('digitaldorji:order_updated', handleRealtime);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      window.removeEventListener('digitaldorji:order_updated', handleRealtime);
    };
  }, []);

  const openDrawer = (ticket: AlterationRequest) => {
    setSelected(ticket);
    setDraftStatus(ticket.status);
    setDraftRiderId(ticket.assignedRiderId || '');
    setDraftPickupDate(ticket.scheduledPickupAt ? ticket.scheduledPickupAt.slice(0, 10) : '');
    setDraftAdminNote(ticket.adminNote || '');
  };

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.ticketNumber.toLowerCase().includes(q) ||
        r.orderNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.garmentName.toLowerCase().includes(q)
      );
    });
  }, [requests, statusFilter, searchQuery]);

  const handleSaveChanges = async (overrideStatus?: AlterationStatus) => {
    if (!selected) return;
    if (!canEditAlterations) {
      toast.error(t('You have view-only access.', 'আপনার শুধু দেখার অনুমতি রয়েছে।'));
      return;
    }
    const nextStatus = overrideStatus || draftStatus;
    if (
      isDeliveryOnly &&
      nextStatus !== selected.status &&
      !(RIDER_ALLOWED_ALTERATION_STAGES as readonly string[]).includes(nextStatus)
    ) {
      toast.error(
        t(
          'Delivery riders can only mark Picked Up, Out for Delivery, or Completed.',
          'ডেলিভারি রাইডার শুধু সংগৃহীত, ডেলিভারির পথে অথবা সম্পন্ন ধাপ আপডেট করতে পারবেন।'
        )
      );
      return;
    }
    setSaving(true);
    try {
      const riderObj = riders.find((r) => r.id === draftRiderId);
      const res = await alterationsApi.adminUpdate(selected.id, {
        status: nextStatus,
        assignedRiderId: isDeliveryOnly ? undefined : draftRiderId || null,
        assignedRiderName: isDeliveryOnly ? undefined : riderObj?.name || null,
        scheduledPickupAt: isDeliveryOnly ? undefined : draftPickupDate || null,
        adminNote: draftAdminNote.trim(),
      });
      if (res?.request) {
        const updated: AlterationRequest = res.request;
        setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setSelected(updated);
        setDraftStatus(updated.status);
        toast.success(
          t(
            `Updated ${updated.ticketNumber} to ${getAlterationStageMeta(updated.status).labelEn}`,
            `${updated.ticketNumber} হালনাগাদ হয়েছে: ${getAlterationStageMeta(updated.status).labelBn}`
          )
        );
        // Refresh counters cleanly
        alterationsApi.adminList().then((r) => {
          if (r?.counts) setCounts(r.counts);
        }).catch(() => {});
      }
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update alteration ticket.', 'অলটারেশন আপডেট করা যায়নি।'));
    } finally {
      setSaving(false);
    }
  };

  const formatSlot = (slot?: string) => {
    if (!slot) return '';
    const match = ALTERATION_TIME_SLOTS.find((s) => s.key === slot);
    return match ? (isBn ? match.labelBn : match.labelEn) : slot;
  };

  const formatShortDate = (iso?: string | null) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(isBn ? 'bn-BD' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  const filterTabs = [
    { key: 'all', labelEn: 'All', labelBn: 'সব', count: counts.all ?? requests.length },
    ...ALTERATION_STAGE_META.map((s) => ({
      key: s.key,
      labelEn: s.labelEn,
      labelBn: s.labelBn,
      count: counts[s.key] ?? 0,
    })),
  ];

  return (
    <div className="space-y-4">
      <AdminOrdersHubBar />

      {/* Header Row */}
      <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-[#0F172A] flex items-center gap-2">
            <Wrench className="w-5 h-5 text-[#1E293B]" />
            <span>
              {t(
                `${alterationWindowDays}-Day Free Alterations`,
                `${toBengaliNumerals(alterationWindowDays)} দিনের ফ্রি অলটারেশন`
              )}
            </span>
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            {isDeliveryOnly
              ? t(
                  'Assigned free alteration pickups and return deliveries (৳0 cash due).',
                  'আপনার নির্ধারিত ফ্রি অলটারেশন পিকআপ ও ডেলিভারি (৳০ আদায়যোগ্য)।'
                )
              : t(
                  'Review customer fit requests, assign pickup riders, and track alteration progress.',
                  'গ্রাহকদের ফিট সমস্যার আবেদন দেখুন, রাইডার নির্ধারণ করুন ও কাজের অগ্রগতি পরিচালনা করুন।'
                )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('Ticket, order, phone...', 'টিকিট, অর্ডার, ফোন...')}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-[#C5CBD4] bg-white text-sm sm:text-xs text-[#0F172A] outline-none focus:border-[#1E293B]"
            />
          </div>
          <button
            type="button"
            onClick={() => loadQueue(false)}
            disabled={loading}
            className="min-h-[44px] min-w-[44px] rounded-xl border border-[#C5CBD4] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] flex items-center justify-center cursor-pointer"
            title={t('Refresh', 'রিফ্রেশ')}
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Segmented Status Filter Bar */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 rounded-2xl border border-[#DCE0E6]">
        {filterTabs.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[44px] lg:min-h-[38px] px-3 py-2 lg:py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:bg-[#EFECE6] hover:text-[#0F172A]'
              }`}
            >
              <span>{t(tab.labelEn, tab.labelBn)}</span>
              <span className={`font-mono tabular-nums text-[11px] ${active ? 'opacity-80' : 'text-[#64748B]'}`}>
                {isBn ? toBengaliNumerals(tab.count) : tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Queue List */}
      <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="py-14 flex flex-col items-center justify-center text-[#475569] text-xs">
            <Loader2 className="w-5 h-5 animate-spin text-[#1E293B] mb-2" />
            <span>{t('Loading alteration queue...', 'অলটারেশন তালিকা লোড হচ্ছে...')}</span>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-1">
            <p className="text-sm font-semibold text-[#0F172A]">
              {t('No alteration requests found', 'কোনো অলটারেশন আবেদন পাওয়া যায়নি')}
            </p>
            <p className="text-xs text-[#64748B]">
              {t(
                `When customers submit a ${alterationWindowDays}-day free alteration from Account or Order Tracking, it will appear here.`,
                `গ্রাহক অ্যাকাউন্ট বা অর্ডার ট্র্যাকিং থেকে ${toBengaliNumerals(alterationWindowDays)} দিনের ফ্রি অলটারেশনের আবেদন করলে এখানে দেখা যাবে।`
              )}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F6F4EF] border-b border-[#DCE0E6] text-[11px] font-bold text-[#475569]">
                    <th className="px-4 py-3 whitespace-nowrap">{t('Ticket / Order', 'টিকিট / অর্ডার')}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t('Customer', 'গ্রাহক')}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t('Garment & Fit Issues', 'পোশাক ও সমস্যা')}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t('Rider', 'রাইডার')}</th>
                    <th className="px-4 py-3 whitespace-nowrap">{t('Status', 'স্ট্যাটাস')}</th>
                    <th className="px-4 py-3 whitespace-nowrap text-right">{t('Action', 'পদক্ষেপ')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E2DC]">
                  {filteredRequests.map((req) => {
                    const meta = getAlterationStageMeta(req.status);
                    return (
                      <tr key={req.id} className="hover:bg-[#F6F4EF]/70 transition-colors">
                        <td className="px-4 py-3 align-top">
                          <div className="font-bold font-mono tabular-nums text-[#0F172A]">
                            {req.ticketNumber}
                          </div>
                          <div className="text-[11px] text-[#475569] tabular-nums mt-0.5">
                            #{req.orderNumber} · {formatShortDate(req.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="font-semibold text-[#0F172A]">{req.customerName}</div>
                          <div className="text-[11px] font-mono tabular-nums text-[#475569] mt-0.5">
                            {req.customerPhone}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top max-w-xs">
                          <div className="font-semibold text-[#0F172A] truncate">
                            {isBn ? req.garmentNameBn || req.garmentName : req.garmentName}
                          </div>
                          <div className="text-[11px] text-[#475569] truncate mt-0.5">
                            {req.issues.length > 0
                              ? req.issues.map((k) => getAlterationIssueLabel(k, lang)).join(' · ')
                              : req.note || '—'}
                          </div>
                          {req.photoUrls?.length > 0 && (
                            <div className="text-[11px] text-[#64748B] flex items-center gap-1 mt-0.5">
                              <ImageIcon className="w-3 h-3" />
                              <span className="tabular-nums">
                                {req.photoUrls.length} {t('photo(s)', 'টি ছবি')}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-[#334155]">
                          {req.assignedRiderName || <span className="text-[#64748B]">{t('Unassigned', 'অনির্ধারিত')}</span>}
                        </td>
                        <td className="px-4 py-3 align-top">
                          <span className={`font-semibold whitespace-nowrap ${meta.toneClass}`}>
                            {t(meta.labelEn, meta.labelBn)}
                          </span>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            {t('Free · ৳0 due', 'ফ্রি · ৳০')}
                          </div>
                        </td>
                        <td className="px-4 py-3 align-top text-right">
                          <button
                            type="button"
                            onClick={() => openDrawer(req)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#C5CBD4] bg-white hover:bg-[#EFECE6] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap"
                          >
                            {canEditAlterations ? t('Manage', 'পরিচালনা') : t('View', 'দেখুন')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#E5E2DC]">
              {filteredRequests.map((req) => {
                const meta = getAlterationStageMeta(req.status);
                return (
                  <div key={req.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold font-mono tabular-nums text-[#0F172A]">
                          {req.ticketNumber} · #{req.orderNumber}
                        </div>
                        <div className="text-xs font-semibold text-[#334155] mt-0.5">
                          {req.customerName} · <span className="font-mono tabular-nums">{req.customerPhone}</span>
                        </div>
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${meta.toneClass}`}>
                        {t(meta.labelEn, meta.labelBn)}
                      </span>
                    </div>
                    <div className="text-xs text-[#475569]">
                      <span className="font-semibold text-[#0F172A]">
                        {isBn ? req.garmentNameBn || req.garmentName : req.garmentName}
                      </span>
                      {req.issues.length > 0 && (
                        <>
                          {' — '}
                          {req.issues.map((k) => getAlterationIssueLabel(k, lang)).join(', ')}
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-[#64748B]">
                        {req.assignedRiderName
                          ? `${t('Rider:', 'রাইডার:')} ${req.assignedRiderName}`
                          : t('Free · Unassigned', 'ফ্রি · রাইডার অনির্ধারিত')}
                      </span>
                      <button
                        type="button"
                        onClick={() => openDrawer(req)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] text-[#FCFBF8] text-xs font-semibold cursor-pointer"
                      >
                        {canEditAlterations ? t('Manage', 'পরিচালনা') : t('View', 'দেখুন')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Ticket Detail Slide-Over Drawer */}
      {selected && (() => {
        const meta = getAlterationStageMeta(selected.status);
        const nextStage = NEXT_STAGE_MAP[selected.status];
        const nextMeta = nextStage ? getAlterationStageMeta(nextStage) : null;
        const allowedStages = isDeliveryOnly
          ? ALTERATION_STAGE_META.filter(
              (s) =>
                s.key === selected.status ||
                (RIDER_ALLOWED_ALTERATION_STAGES as readonly string[]).includes(s.key)
            )
          : ALTERATION_STAGE_META;
        const canUseNextStage = Boolean(
          canEditAlterations &&
            nextStage &&
            nextMeta &&
            (!isDeliveryOnly ||
              (RIDER_ALLOWED_ALTERATION_STAGES as readonly string[]).includes(nextStage))
        );
        const waMessage = renderCustomerOrderMessage(
          { ...shopSettings, ...messageTemplates },
          'alteration',
          {
            customerName: selected.customerName,
            orderNumber: selected.orderNumber,
            stageLabel: isBn ? meta.labelBn : meta.labelEn,
          }
        );
        const waCustomer = buildWhatsAppOrderUrl(selected.customerPhone, waMessage);

        return (
          <ViewportPortal onClose={() => !saving && setSelected(null)}>
            <div
              className="fixed inset-0 z-[70] flex justify-end bg-[#0F172A]/50 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              onClick={(e) => {
                if (e.target === e.currentTarget && !saving) setSelected(null);
              }}
            >
              <div className="w-full max-w-md bg-[#FCFBF8] h-full flex flex-col border-l border-[#DCE0E6] shadow-2xl">
                {/* Drawer Header */}
                <div className="px-5 py-4 border-b border-[#DCE0E6] bg-[#F6F4EF] flex items-start justify-between gap-3 shrink-0">
                  <div>
                    <h2 className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                      {selected.ticketNumber}
                    </h2>
                    <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                      #{selected.orderNumber} · {t('Free Alteration (৳0)', 'ফ্রি অলটারেশন (৳০)')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#475569] hover:bg-white cursor-pointer"
                    aria-label={t('Close', 'বন্ধ করুন')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
                  {/* Customer Contact & Original Order Jump */}
                  <div className="space-y-2 pb-4 border-b border-[#E5E2DC]">
                    <div className="font-bold text-sm text-[#0F172A]">{selected.customerName}</div>
                    <div className="text-[#475569] font-mono tabular-nums">{selected.customerPhone}</div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {cleanTel(selected.customerPhone) && (
                        <a
                          href={`tel:${cleanTel(selected.customerPhone)}`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C5CBD4] bg-white hover:bg-[#F6F4EF] font-semibold text-[#0F172A]"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>{t('Call', 'কল')}</span>
                        </a>
                      )}
                      {waCustomer && (
                        <a
                          href={waCustomer}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#C5CBD4] bg-white hover:bg-[#F6F4EF] font-semibold text-emerald-700"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                        </a>
                      )}
                      {!isDeliveryOnly && selected.orderNumber && (
                        <button
                          type="button"
                          onClick={() => {
                            const orderNo = selected.orderNumber;
                            setSelected(null);
                            navigate(
                              `${isStaffPortal ? '/staff/orders' : '/admin/orders'}?order=${encodeURIComponent(
                                orderNo
                              )}`
                            );
                          }}
                          className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#1E293B] bg-[#1E293B] hover:bg-[#0F172A] font-semibold text-[#FCFBF8] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{t('View Original Order', 'মূল অর্ডার দেখুন')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                {/* Fit Issues & Notes */}
                <div className="space-y-2 pb-4 border-b border-[#E5E2DC]">
                  <div className="font-bold text-[#0F172A]">
                    {isBn ? selected.garmentNameBn || selected.garmentName : selected.garmentName}
                  </div>
                  {selected.issues.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1 text-[#334155]">
                      {selected.issues.map((k) => (
                        <li key={k}>{getAlterationIssueLabel(k, lang)}</li>
                      ))}
                    </ul>
                  )}
                  {selected.note && (
                    <p className="text-[#334155] leading-relaxed pt-1">
                      <span className="font-semibold text-[#0F172A]">{t('Customer note:', 'গ্রাহকের নোট:')}</span>{' '}
                      {selected.note}
                    </p>
                  )}
                  {selected.photoUrls?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {selected.photoUrls.map((url, idx) => (
                        <button
                          key={url + idx}
                          type="button"
                          onClick={() => setLightboxUrl(url)}
                          className="h-16 w-16 rounded-xl overflow-hidden border border-[#DCE0E6] bg-white cursor-pointer"
                        >
                          <img
                            src={url}
                            alt={`Fit issue ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pickup Details */}
                <div className="space-y-1.5 pb-4 border-b border-[#E5E2DC] text-[#334155]">
                  <div className="font-bold text-[#0F172A] mb-1">{t('Pickup Information', 'পিকআপ তথ্য')}</div>
                  {selected.pickupAddress && (
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#64748B]" />
                      <span>{selected.pickupAddress}</span>
                    </div>
                  )}
                  {selected.preferredPickupDate && (
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                      <span className="tabular-nums">{selected.preferredPickupDate}</span>
                    </div>
                  )}
                  {selected.preferredTimeSlot && (
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                      <span>{formatSlot(selected.preferredTimeSlot)}</span>
                    </div>
                  )}
                </div>

                {/* Stage & Rider Controls */}
                <div className="space-y-3">
                  {!canEditAlterations && (
                    <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] px-3 py-2.5 text-[11px] text-[#475569] flex items-start gap-2">
                      <Lock className="w-3.5 h-3.5 text-[#334155] shrink-0 mt-0.5" />
                      <span>
                        {t(
                          'View-only access: you can inspect this request and call/WhatsApp the customer, but cannot change its stage or assignment.',
                          'শুধু দেখার অনুমতি: আপনি আবেদনের তথ্য দেখতে এবং গ্রাহককে কল/হোয়াটসঅ্যাপ করতে পারবেন, তবে স্ট্যাটাস বা রাইডার পরিবর্তন করতে পারবেন না।'
                        )}
                      </span>
                    </div>
                  )}

                  {canEditAlterations && isDeliveryOnly && (
                    <p className="text-[11px] text-[#475569] bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl px-3 py-2">
                      {t(
                        'Rider transit controls: you can mark Picked Up, Out for Delivery, or Completed.',
                        'রাইডার কন্ট্রোল: আপনি শুধু সংগৃহীত, ডেলিভারির পথে অথবা সম্পন্ন ধাপ আপডেট করতে পারবেন।'
                      )}
                    </p>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">
                      {t('Alteration Stage', 'অলটারেশন ধাপ')}
                    </label>
                    <select
                      value={draftStatus}
                      disabled={!canEditAlterations}
                      onChange={(e) => setDraftStatus(e.target.value as AlterationStatus)}
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-white disabled:bg-[#F6F4EF] disabled:text-[#64748B] text-xs font-semibold text-[#0F172A]"
                    >
                      {allowedStages.map((s) => (
                        <option key={s.key} value={s.key}>
                          {t(s.labelEn, s.labelBn)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!isDeliveryOnly && (
                    <>
                      <div>
                        <label className="block text-[11px] font-bold text-[#475569] mb-1 flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5" />
                          <span>{t('Assign Pickup / Delivery Rider', 'রাইডার নির্ধারণ করুন')}</span>
                        </label>
                        <select
                          value={draftRiderId}
                          disabled={!canEditAlterations}
                          onChange={(e) => setDraftRiderId(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-white disabled:bg-[#F6F4EF] disabled:text-[#64748B] text-xs text-[#0F172A]"
                        >
                          <option value="">{t('Unassigned', 'অনির্ধারিত')}</option>
                          {riders.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} {r.isDelivery ? `(${t('Rider', 'রাইডার')})` : `(${r.title})`}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[#475569] mb-1">
                          {t('Scheduled Pickup Date', 'নির্ধারিত পিকআপ তারিখ')}
                        </label>
                        <input
                          type="date"
                          value={draftPickupDate}
                          disabled={!canEditAlterations}
                          onChange={(e) => setDraftPickupDate(e.target.value)}
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#C5CBD4] bg-white disabled:bg-[#F6F4EF] disabled:text-[#64748B] text-xs text-[#0F172A]"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">
                      {t('Atelier / Rider Note', 'ওয়ার্কশপ / রাইডার নোট')}
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={draftAdminNote}
                      disabled={!canEditAlterations}
                      onChange={(e) => setDraftAdminNote(e.target.value)}
                      placeholder={t('Internal progress note...', 'অগ্রগতির নোট লিখুন...')}
                      className="w-full px-3 py-2 rounded-xl border border-[#C5CBD4] bg-white disabled:bg-[#F6F4EF] disabled:text-[#64748B] text-xs text-[#0F172A]"
                    />
                  </div>
                </div>

                {/* Status History */}
                {selected.statusHistory?.length > 0 && (
                  <div className="space-y-2 pt-3 border-t border-[#E5E2DC]">
                    <div className="font-bold text-[#0F172A]">{t('History', 'ইতিহাস')}</div>
                    <div className="space-y-2">
                      {selected.statusHistory.slice().reverse().map((h) => (
                        <div key={h.id} className="text-[11px] text-[#475569] flex flex-col gap-0.5">
                          <span className="font-semibold text-[#0F172A]">
                            {isBn ? h.noteBn : h.noteEn}
                          </span>
                          <span className="tabular-nums">
                            {h.changedBy} · {formatShortDate(h.timestamp)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

                {/* Drawer Footer */}
                <div className="px-5 py-3.5 border-t border-[#DCE0E6] bg-[#F6F4EF] flex flex-col gap-2 shrink-0">
                  {canEditAlterations ? (
                    <>
                      {canUseNextStage && nextStage && nextMeta && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleSaveChanges(nextStage)}
                          className="min-h-[44px] w-full rounded-xl bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-[#FCFBF8] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {t(`Mark as ${nextMeta.labelEn}`, `পরবর্তী ধাপ: ${nextMeta.labelBn}`)}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSaveChanges()}
                        className="min-h-[44px] w-full rounded-xl border border-[#C5CBD4] bg-white hover:bg-[#EFECE6] disabled:opacity-60 text-[#0F172A] text-xs font-semibold cursor-pointer"
                      >
                        {saving ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      className="min-h-[44px] w-full rounded-xl border border-[#C5CBD4] bg-white hover:bg-[#EFECE6] text-[#0F172A] text-xs font-semibold cursor-pointer"
                    >
                      {t('Close', 'বন্ধ করুন')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </ViewportPortal>
        );
      })()}

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <ViewportPortal onClose={() => setLightboxUrl(null)}>
          <div
            className="fixed inset-0 z-[80] bg-[#0F172A]/85 flex items-center justify-center p-4"
            onClick={() => setLightboxUrl(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute top-4 right-4 min-h-[44px] min-w-[44px] rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
              aria-label={t('Close preview', 'বন্ধ করুন')}
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxUrl}
              alt="Alteration photo full preview"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain"
            />
          </div>
        </ViewportPortal>
      )}
    </div>
  );
};
