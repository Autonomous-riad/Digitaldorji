import React, { useEffect, useMemo, useState } from 'react';
import { contactApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { useRouter } from '../../context/RouterContext';
import { hasPermission } from '../../utils/permissions';
import { safeFormatCount } from '../../utils/currency';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';
import { ViewportPortal } from '../common/ViewportPortal';
import { toast } from 'sonner';
import {
  MessageSquare,
  Search,
  RefreshCw,
  Phone,
  Mail,
  MessageCircle,
  Trash2,
  X,
  CheckCircle2,
  Clock,
  Save,
  ChevronRight,
  Plus,
  Users
} from 'lucide-react';

type InquiryStatus = 'new' | 'in_progress' | 'replied' | 'resolved' | 'closed';

interface ContactInquiryItem {
  id: string;
  ticketNumber: string;
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
  status: InquiryStatus;
  adminNote?: string;
  repliedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

const STATUS_META: Record<
  InquiryStatus,
  { en: string; bn: string; badgeClass: string; dotClass: string }
> = {
  new: {
    en: 'New',
    bn: 'নতুন',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500'
  },
  in_progress: {
    en: 'In Progress',
    bn: 'চলমান',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    dotClass: 'bg-sky-500'
  },
  replied: {
    en: 'Replied',
    bn: 'উত্তর দেয়া হয়েছে',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dotClass: 'bg-indigo-500'
  },
  resolved: {
    en: 'Resolved',
    bn: 'সমাধান হয়েছে',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500'
  },
  closed: {
    en: 'Closed',
    bn: 'বন্ধ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dotClass: 'bg-slate-400'
  }
};

const normalizePhoneForWhatsApp = (rawPhone: string): string => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  return `880${digits}`;
};

export const AdminInquiries: React.FC = () => {
  const { user } = useAuth();
  const { lang, t, shopSettings } = useTailor();
  const { navigate } = useRouter();
  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);

  const canEdit = hasPermission(user, 'orders', 'edit');
  const canCreateOrder = user?.role === 'admin' || hasPermission(user, 'orders', 'create');
  const canViewCustomers = user?.role === 'admin' || hasPermission(user, 'customers', 'view');
  const canDelete = hasPermission(user, 'orders', 'delete');

  const [inquiries, setInquiries] = useState<ContactInquiryItem[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    new: 0,
    in_progress: 0,
    replied: 0,
    resolved: 0,
    closed: 0
  });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | InquiryStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<ContactInquiryItem | null>(null);
  const [draftStatus, setDraftStatus] = useState<InquiryStatus>('new');
  const [draftNote, setDraftNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadInquiries = async () => {
    setLoading(true);
    try {
      const res = await contactApi.list();
      setInquiries(Array.isArray(res?.inquiries) ? res.inquiries : []);
      if (res?.counts) setCounts(res.counts);
    } catch (err: any) {
      toast.error(err?.message || t('Failed to load inquiries', 'গ্রাহকের বার্তা লোড করা যায়নি'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInquiries();
  }, []);

  const openDetail = (item: ContactInquiryItem) => {
    setSelected(item);
    setDraftStatus(item.status || 'new');
    setDraftNote(item.adminNote || '');
    setConfirmDeleteId(null);
  };

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries.filter((item) => {
      if (statusFilter === 'resolved') {
        if (item.status !== 'resolved' && item.status !== 'closed') return false;
      } else if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.ticketNumber || '').toLowerCase().includes(q) ||
        String(item.name || '').toLowerCase().includes(q) ||
        String(item.phone || '').toLowerCase().includes(q) ||
        String(item.email || '').toLowerCase().includes(q) ||
        String(item.subject || '').toLowerCase().includes(q) ||
        String(item.message || '').toLowerCase().includes(q)
      );
    });
  }, [inquiries, statusFilter, searchQuery]);

  const handleSave = async () => {
    if (!selected || !canEdit) return;
    setSaving(true);
    try {
      const res = await contactApi.update(selected.id, {
        status: draftStatus,
        adminNote: draftNote
      });
      if (res?.inquiry) {
        setSelected(res.inquiry);
      }
      toast.success(t('Inquiry updated', 'গ্রাহকের বার্তা আপডেট হয়েছে'));
      await loadInquiries();
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update inquiry', 'বার্তা আপডেট করা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canDelete) return;
    setSaving(true);
    try {
      await contactApi.delete(id);
      toast.success(t('Inquiry deleted', 'বার্তা মুছে ফেলা হয়েছে'));
      setSelected(null);
      setConfirmDeleteId(null);
      await loadInquiries();
    } catch (err: any) {
      toast.error(err?.message || t('Failed to delete inquiry', 'বার্তা মুছা যায়নি'));
    } finally {
      setSaving(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const buildWhatsAppLink = (item: ContactInquiryItem) => {
    const phone = normalizePhoneForWhatsApp(item.phone);
    if (!phone) return '';
    const shopName = shopSettings?.shopName || 'Digital Dorji';
    const text = isBn
      ? `আসসালামু আলাইকুম ${item.name}, ${shopName} থেকে বলছি। আপনার বার্তা (${item.ticketNumber}: ${item.subject}) এর উত্তরে যোগাযোগ করছি—`
      : `Hello ${item.name}, this is ${shopName} replying to your inquiry (${item.ticketNumber}: ${item.subject}). `;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  };

  const safeTotal = Number((counts as any)?.total ?? (counts as any)?.all ?? inquiries.length) || 0;
  const safeNew = Number((counts as any)?.new) || 0;
  const safeInProgress = Number((counts as any)?.in_progress) || 0;
  const safeReplied = Number((counts as any)?.replied) || 0;
  const safeResolved =
    Number((counts as any)?.resolvedTotal ?? ((Number((counts as any)?.resolved) || 0) + (Number((counts as any)?.closed) || 0))) || 0;

  const filterTabs: Array<{ id: 'all' | InquiryStatus; labelEn: string; labelBn: string; count: number }> = [
    { id: 'all', labelEn: 'All', labelBn: 'সকল', count: safeTotal },
    { id: 'new', labelEn: 'New', labelBn: 'নতুন', count: safeNew },
    { id: 'in_progress', labelEn: 'In Progress', labelBn: 'চলমান', count: safeInProgress },
    { id: 'replied', labelEn: 'Replied', labelBn: 'উত্তর দেয়া', count: safeReplied },
    { id: 'resolved', labelEn: 'Resolved', labelBn: 'সমাধান', count: safeResolved }
  ];

  return (
    <div className="space-y-5 w-full min-w-0">
      <AdminOrdersHubBar />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold font-serif-title text-[#0F172A] tracking-tight">
            {t('Customer Inquiries', 'গ্রাহকের বার্তা ইনবক্স')}
          </h1>
          <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
            {t(
              'Review, respond, and track messages submitted via the storefront contact form.',
              'স্টোরফ্রন্টের যোগাযোগ ফর্ম থেকে আসা গ্রাহকদের প্রশ্ন ও বার্তা দেখুন এবং উত্তর দিন।'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={loadInquiries}
          className="self-start sm:self-auto min-h-[44px] lg:min-h-[38px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs lg:text-[13.5px] font-semibold flex items-center gap-2 cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('Refresh', 'রিফ্রেশ')}</span>
        </button>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[44px] lg:min-h-[38px] px-3 py-2 lg:py-1.5 rounded-xl text-xs lg:text-[13px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#F6F4EF] text-[#334155] hover:bg-[#EFECE6]'
                }`}
              >
                <span>{t(tab.labelEn, tab.labelBn)}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] font-bold ${
                    active ? 'text-[#FCFBF8]/85' : 'text-[#475569]'
                  }`}
                >
                  ({fmtNum(tab.count)})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('Search ticket, name, phone...', 'টিকিট, নাম বা ফোন খুঁজুন...')}
            className="w-full min-h-[44px] lg:min-h-[38px] pl-9 pr-3 py-2 bg-[#F6F4EF] border border-[#DCE0E6] rounded-xl text-sm sm:text-xs lg:text-[13.5px] text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
          />
        </div>
      </div>

      {/* Main List / Table */}
      <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
        {loading && inquiries.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center text-[#475569]">
            <RefreshCw className="w-6 h-6 animate-spin text-[#1E293B] mb-2" />
            <span className="text-sm">{t('Loading inquiries...', 'বার্তাসমূহ লোড হচ্ছে...')}</span>
          </div>
        ) : filteredInquiries.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#EFECE6] text-[#475569] flex items-center justify-center mx-auto">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#0F172A]">
              {t('No customer inquiries found', 'কোনো গ্রাহকের বার্তা পাওয়া যায়নি')}
            </h3>
            <p className="text-xs text-[#475569] max-w-md mx-auto">
              {t(
                'Messages sent from the storefront Contact Us page will appear here immediately.',
                'দোকানের যোগাযোগ পেজ থেকে গ্রাহকরা বার্তা পাঠালে তা সাথে সাথে এখানে জমা হবে।'
              )}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile List */}
            <div className="lg:hidden divide-y divide-[#DCE0E6]">
              {filteredInquiries.map((item) => {
                const st = STATUS_META[item.status] || STATUS_META.new;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openDetail(item)}
                    className="w-full text-left p-4 hover:bg-[#F6F4EF] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#1E293B]">
                        {item.ticketNumber}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${st.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                        {t(st.en, st.bn)}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-[#0F172A] truncate">{item.subject}</div>
                    <p className="text-xs text-[#475569] line-clamp-2">{item.message}</p>
                    <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-1">
                      <span className="truncate">
                        {item.name} · <span className="font-mono">{item.phone}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left text-[13.5px]">
                <thead className="text-xs text-[#475569] bg-[#F6F4EF] border-b border-[#DCE0E6]">
                  <tr>
                    <th className="py-3 px-4 font-semibold">{t('Ticket & Date', 'টিকিট ও তারিখ')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Customer', 'গ্রাহক')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Subject & Message', 'বিষয় ও বার্তা')}</th>
                    <th className="py-3 px-4 font-semibold">{t('Status', 'অবস্থা')}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t('Action', 'অ্যাকশন')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE0E6]">
                  {filteredInquiries.map((item) => {
                    const st = STATUS_META[item.status] || STATUS_META.new;
                    return (
                      <tr
                        key={item.id}
                        onClick={() => openDetail(item)}
                        className="hover:bg-[#F6F4EF] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-[#1E293B]">{item.ticketNumber}</div>
                          <div className="text-[12px] text-[#64748B] flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" />
                            <span>{formatDate(item.createdAt)}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#0F172A] truncate max-w-[200px]">
                            {item.name}
                          </div>
                          <div className="text-[12px] font-mono text-[#475569]">{item.phone}</div>
                        </td>
                        <td className="py-3.5 px-4 max-w-[360px]">
                          <div className="font-semibold text-[#0F172A] truncate">{item.subject}</div>
                          <div className="text-[12.5px] text-[#475569] truncate mt-0.5">
                            {item.message}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${st.badgeClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${st.dotClass}`} />
                            {t(st.en, st.bn)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDetail(item);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#EFECE6] hover:bg-[#1E293B] hover:text-[#FCFBF8] text-[#1E293B] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            {t('Open', 'খুলুন')}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Slide-Over Detail Drawer */}
      {selected && (
        <ViewportPortal onClose={() => setSelected(null)}>
          <div className="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs"
              onClick={() => setSelected(null)}
            />
            <div className="relative z-10 w-full max-w-lg bg-[#FCFBF8] h-full border-l border-[#DCE0E6] shadow-2xl flex flex-col overflow-hidden">
              {/* Drawer Header */}
              <div className="px-5 py-4 border-b border-[#DCE0E6] flex items-center justify-between gap-3 bg-[#F6F4EF]">
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-[#475569]">
                    {selected.ticketNumber}
                  </div>
                  <h2 className="text-base font-bold text-[#0F172A] truncate">
                    {selected.subject}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#334155] hover:bg-[#EFECE6] cursor-pointer shrink-0"
                  aria-label={t('Close', 'বন্ধ করুন')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Customer Info & Quick Contact */}
                <div className="bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#0F172A]">{selected.name}</div>
                      <div className="text-xs font-mono text-[#475569] mt-0.5">{selected.phone}</div>
                      {selected.email && (
                        <div className="text-xs text-[#475569] mt-0.5 flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5" />
                          <span>{selected.email}</span>
                        </div>
                      )}
                    </div>
                    <span className="text-[11px] text-[#64748B] shrink-0">
                      {formatDate(selected.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={`tel:${selected.phone}`}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{t('Call', 'কল করুন')}</span>
                    </a>
                    {buildWhatsAppLink(selected) && (
                      <a
                        href={buildWhatsAppLink(selected)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                      </a>
                    )}
                    {canCreateOrder && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = selected;
                          setSelected(null);
                          const params = new URLSearchParams({
                            newOrder: '1',
                            name: target.name || '',
                            phone: target.phone || '',
                            source: 'phone',
                          });
                          navigate(`/admin/orders?${params.toString()}`);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{t('Create Order', 'অর্ডার নিন')}</span>
                      </button>
                    )}
                    {canViewCustomers && selected.phone && (
                      <button
                        type="button"
                        onClick={() => {
                          const phone = selected.phone;
                          setSelected(null);
                          navigate(`/admin/customers?search=${encodeURIComponent(phone)}`);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>{t('Find Customer', 'গ্রাহক খুঁজুন')}</span>
                      </button>
                    )}
                    {selected.email && (
                      <a
                        href={`mailto:${selected.email}?subject=${encodeURIComponent(`Re: ${selected.subject} (${selected.ticketNumber})`)}`}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] inline-flex items-center gap-1.5"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{t('Email', 'ইমেইল')}</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* Full Customer Message */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#475569]">
                    {t('Customer Message', 'গ্রাহকের বার্তা')}
                  </div>
                  <div className="p-4 rounded-xl bg-white border border-[#DCE0E6] text-sm text-[#0F172A] leading-relaxed whitespace-pre-wrap">
                    {selected.message}
                  </div>
                </div>

                {/* Status & Admin Note Editor */}
                <div className="space-y-3 pt-2 border-t border-[#DCE0E6]">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                      {t('Inquiry Status', 'বার্তার অবস্থা')}
                    </label>
                    <select
                      value={draftStatus}
                      disabled={!canEdit}
                      onChange={(e) => setDraftStatus(e.target.value as InquiryStatus)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                    >
                      {(Object.keys(STATUS_META) as InquiryStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {t(STATUS_META[k].en, STATUS_META[k].bn)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                      {t('Internal Follow-Up Note', 'অভ্যন্তরীণ ফলো-আপ নোট')}
                    </label>
                    <textarea
                      rows={4}
                      disabled={!canEdit}
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder={t(
                        'Record call outcome, quoted price, or resolution details...',
                        'ফোন কলের বিবরণ, দেয়া দাম বা সমাধানের তথ্য লিখে রাখুন...'
                      )}
                      className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#1E293B]"
                    />
                  </div>

                  {selected.repliedBy && (
                    <div className="text-xs text-[#64748B] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>
                        {t('Last updated by', 'সর্বশেষ আপডেট করেছেন')}: <strong>{selected.repliedBy}</strong>
                        {selected.updatedAt ? ` · ${formatDate(selected.updatedAt)}` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="px-5 py-3.5 border-t border-[#DCE0E6] bg-[#F6F4EF] flex items-center justify-between gap-3">
                {canDelete ? (
                  confirmDeleteId === selected.id ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleDelete(selected.id)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('Confirm Delete', 'নিশ্চিত মুছুন')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[44px] px-3 py-2 rounded-xl bg-[#FCFBF8] border border-[#C5CBD4] text-xs font-semibold text-[#334155] cursor-pointer"
                      >
                        {t('Cancel', 'বাতিল')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t('Delete', 'মুছুন')}</span>
                    </button>
                  )
                ) : (
                  <div />
                )}

                {canEdit && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Changes', 'সংরক্ষণ করুন')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}
    </div>
  );
};
