import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useTailor } from '../../context/TailorContext';
import { hasPermission } from '../../utils/permissions';
import { toBengaliNumerals } from '../../utils/currency';
import {
  PRESET_MEASUREMENT_FIELDS,
  formatFitLabel,
  formatGenderLabel,
  formatMeasurementKeyLabel,
  formatMeasurementsForClipboard,
} from '../../utils/measurementLabels';
import { ModalShell } from '../common/ModalShell';
import { toast } from 'sonner';
import {
  Ruler,
  Search,
  User,
  RefreshCw,
  Plus,
  Edit3,
  Trash2,
  Copy,
  Phone,
  BookmarkPlus,
  X,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Save,
} from 'lucide-react';

type GenderFilter = 'all' | 'men' | 'women' | 'kids';

export interface CustomerQuickPrefill {
  id?: string;
  name: string;
  phone?: string;
  gender?: string;
}

interface MeasurementFormState {
  id?: string;
  userId: string;
  personName: string;
  phone: string;
  profileName: string;
  gender: string;
  garmentName: string;
  fitPreference: string;
  notes: string;
  values: Record<string, string>;
}

const EMPTY_FORM: MeasurementFormState = {
  userId: '',
  personName: '',
  phone: '',
  profileName: '',
  gender: 'men',
  garmentName: '',
  fitPreference: 'regular',
  notes: '',
  values: {},
};

export const AdminMeasurements: React.FC<{
  embedded?: boolean;
  initialSearch?: string;
  customers?: any[];
  onCountChange?: (totalCount: number) => void;
  openAddForCustomer?: CustomerQuickPrefill | null;
  onConsumedAddTrigger?: () => void;
  onSavedMutation?: () => void;
}> = ({
  embedded = false,
  initialSearch = '',
  customers = [],
  onCountChange,
  openAddForCustomer = null,
  onConsumedAddTrigger,
  onSavedMutation,
}) => {
  const { user } = useAuth();
  const { lang, t } = useTailor();
  const canEdit =
    user?.role === 'admin' ||
    hasPermission(user, 'customers', 'edit') ||
    hasPermission(user, 'orders', 'edit');

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string) => (isBn ? toBengaliNumerals(val) : String(val));

  const [data, setData] = useState<{ measurements: any[]; ordersMeasurements: any[] }>({
    measurements: [],
    ordersMeasurements: [],
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(initialSearch);
  const [genderFilter, setGenderFilter] = useState<GenderFilter>('all');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'saved' | 'order_specs'>('saved');

  // Add / Edit / Delete modals
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<MeasurementFormState>(EMPTY_FORM);
  const [customFieldName, setCustomFieldName] = useState('');
  const [customFieldVal, setCustomFieldVal] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [initialSearch]);

  useEffect(() => {
    if (openAddForCustomer && canEdit) {
      setFormState({
        ...EMPTY_FORM,
        userId: openAddForCustomer.id || '',
        personName: openAddForCustomer.name || '',
        phone: openAddForCustomer.phone || '',
        gender: openAddForCustomer.gender || 'men',
        profileName: openAddForCustomer.name
          ? `${openAddForCustomer.name} - ${t('Standard Fit', 'স্ট্যান্ডার্ড মাপ')}`
          : '',
      });
      setFormOpen(true);
      onConsumedAddTrigger?.();
    }
  }, [openAddForCustomer, canEdit, onConsumedAddTrigger]);

  const fetchMeasurements = async () => {
    setLoading(true);
    try {
      const res = await adminApi.getMeasurements();
      const loaded = {
        measurements: res.measurements || [],
        ordersMeasurements: res.ordersMeasurements || [],
      };
      setData(loaded);
      onCountChange?.(loaded.measurements.length + loaded.ordersMeasurements.length);
    } catch (err) {
      console.error('Failed to load measurements:', err);
      toast.error(t('Could not load measurement vault.', 'মাপের ভল্ট লোড করা যায়নি।'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMeasurements();
  }, []);

  const matchesGender = (rawGender?: string) => {
    if (genderFilter === 'all') return true;
    const g = String(rawGender || 'men').toLowerCase();
    if (genderFilter === 'women') return g === 'women' || g === 'female';
    if (genderFilter === 'kids') return g === 'kids' || g === 'child' || g === 'children';
    return g === 'men' || g === 'male' || g === '';
  };

  const q = search.trim().toLowerCase();

  const savedList = useMemo(
    () =>
      (data.measurements || []).filter((item) => {
        if (!matchesGender(item.gender)) return false;
        if (!q) return true;
        return [
          item.profileName,
          item.personName,
          item.phone,
          item.customerPhone,
          item.garmentName,
          item.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [data.measurements, q, genderFilter]
  );

  const ordersList = useMemo(
    () =>
      (data.ordersMeasurements || []).filter((item) => {
        if (!matchesGender(item.gender)) return false;
        if (!q) return true;
        return [
          item.orderNumber,
          item.customerName,
          item.customerPhone,
          item.garment,
          item.garmentBn,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      }),
    [data.ordersMeasurements, q, genderFilter]
  );

  const hasActiveFilters = search.trim() !== '' || genderFilter !== 'all';
  const resetFilters = () => {
    setSearch('');
    setGenderFilter('all');
  };

  const handleCopyMeasurements = async (params: {
    title: string;
    customerName?: string;
    phone?: string;
    garmentName?: string;
    fitPreference?: string;
    notes?: string;
    measurements: Record<string, any>;
  }) => {
    const text = formatMeasurementsForClipboard({ ...params, isBn });
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
      toast.success(t('Measurements copied to clipboard.', 'মাপের তালিকা কপি হয়েছে।'));
    } catch {
      toast.info(text);
    }
  };

  const openCreateModal = () => {
    setFormState(EMPTY_FORM);
    setCustomFieldName('');
    setCustomFieldVal('');
    setFormOpen(true);
  };

  const openEditModal = (item: any) => {
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(item.measurements || {})) {
      if (v !== null && v !== undefined && v !== '') {
        values[k] = String(v);
      }
    }
    setFormState({
      id: item.id,
      userId: item.userId || '',
      personName: item.personName || '',
      phone: item.phone || item.customerPhone || '',
      profileName: item.profileName || '',
      gender: item.gender || 'men',
      garmentName: item.garmentName || '',
      fitPreference: item.fitPreference || 'regular',
      notes: item.notes || '',
      values,
    });
    setCustomFieldName('');
    setCustomFieldVal('');
    setFormOpen(true);
  };

  const openSaveFromOrderModal = (orderItem: any) => {
    const values: Record<string, string> = {};
    for (const [k, v] of Object.entries(orderItem.measurements || {})) {
      if (v !== null && v !== undefined && v !== '') {
        values[k] = String(v);
      }
    }
    const garmentDisplay = isBn ? orderItem.garmentBn || orderItem.garment : orderItem.garment;
    setFormState({
      userId: orderItem.userId || '',
      personName: orderItem.customerName || '',
      phone: orderItem.customerPhone || '',
      profileName: `${garmentDisplay || t('Custom Garment', 'কাস্টম পোশাক')} (${orderItem.orderNumber})`,
      gender: orderItem.gender || 'men',
      garmentName: garmentDisplay || '',
      fitPreference: orderItem.fitPreference || 'regular',
      notes: `${t('Saved from order', 'অর্ডার থেকে সংরক্ষিত')} ${orderItem.orderNumber}`,
      values,
    });
    setCustomFieldName('');
    setCustomFieldVal('');
    setFormOpen(true);
  };

  const handleSelectCustomerForForm = (customerId: string) => {
    const matched = customers.find((c) => c.id === customerId);
    if (!matched) {
      setFormState((prev) => ({ ...prev, userId: '' }));
      return;
    }
    setFormState((prev) => ({
      ...prev,
      userId: matched.id,
      personName: matched.name || prev.personName,
      phone: matched.phone || prev.phone,
      gender: matched.gender || prev.gender,
    }));
  };

  const handleAddCustomField = () => {
    const key = customFieldName.trim();
    const val = customFieldVal.trim();
    if (!key || !val || !Number.isFinite(Number(val)) || Number(val) <= 0) {
      toast.error(t('Enter a valid field name and inch value.', 'সঠিক মাপের নাম এবং ইঞ্চি সংখ্যা লিখুন।'));
      return;
    }
    setFormState((prev) => ({
      ...prev,
      values: { ...prev.values, [key]: val },
    }));
    setCustomFieldName('');
    setCustomFieldVal('');
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!formState.profileName.trim() || !formState.personName.trim()) {
      toast.error(t('Profile name and customer name are required.', 'প্রোফাইলের নাম ও গ্রাহকের নাম আবশ্যক।'));
      return;
    }

    const numericMeasurements: Record<string, number> = {};
    for (const [k, raw] of Object.entries(formState.values)) {
      const n = Number(raw);
      if (k.trim() && raw.trim() !== '' && Number.isFinite(n) && n > 0) {
        numericMeasurements[k.trim()] = Number(n.toFixed(2));
      }
    }

    if (Object.keys(numericMeasurements).length === 0) {
      toast.error(t('Please enter at least one measurement value.', 'কমপক্ষে একটি মাপের সংখ্যা (ইঞ্চি) লিখুন।'));
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        userId: formState.userId || undefined,
        phone: formState.phone.trim(),
        personName: formState.personName.trim(),
        profileName: formState.profileName.trim(),
        gender: formState.gender,
        garmentName: formState.garmentName.trim() || t('Bespoke Garment', 'কাস্টম পোশাক'),
        fitPreference: formState.fitPreference,
        notes: formState.notes.trim(),
        measurements: numericMeasurements,
      };

      if (formState.id) {
        await adminApi.updateMeasurement(formState.id, payload);
        toast.success(t('Measurement profile updated.', 'মাপের প্রোফাইল আপডেট হয়েছে।'));
      } else {
        await adminApi.createMeasurement(payload);
        toast.success(t('Measurement profile saved to vault.', 'মাপের প্রোফাইল ভল্টে সংরক্ষিত হয়েছে।'));
        setActiveTab('saved');
      }
      setFormOpen(false);
      await fetchMeasurements();
      onSavedMutation?.();
    } catch (err: any) {
      console.error('Failed to save measurement:', err);
      toast.error(err?.message || t('Could not save measurement profile.', 'মাপের প্রোফাইল সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !canEdit) return;
    setDeleting(true);
    try {
      await adminApi.deleteMeasurement(pendingDelete.id);
      toast.success(t('Measurement profile deleted.', 'মাপের প্রোফাইল মুছে ফেলা হয়েছে।'));
      setPendingDelete(null);
      await fetchMeasurements();
      onSavedMutation?.();
    } catch (err: any) {
      console.error('Failed to delete measurement:', err);
      toast.error(err?.message || t('Could not delete measurement profile.', 'মাপের প্রোফাইল মুছা যায়নি।'));
    } finally {
      setDeleting(false);
    }
  };

  // Extra custom keys present in formState.values that aren't in PRESET_MEASUREMENT_FIELDS
  const presetKeySet = useMemo(() => new Set(PRESET_MEASUREMENT_FIELDS.map((f) => f.key)), []);
  const extraFormKeys = useMemo(
    () => Object.keys(formState.values).filter((k) => !presetKeySet.has(k)),
    [formState.values, presetKeySet]
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {!embedded ? (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <Ruler className="w-5 h-5 text-[#1E293B]" />
              <span>{t('Measurement Vault', 'মাপের ভল্ট')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              {t(
                'Manage customer body measurements and save order-attached tailoring specs.',
                'গ্রাহকের সংরক্ষিত বডি মেজারমেন্ট পরিচালনা করুন এবং অর্ডারের মাপ ভল্টে সংরক্ষণ করুন।'
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canEdit && (
              <button
                type="button"
                onClick={openCreateModal}
                className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t('Add Measurement', 'নতুন মাপ যোগ')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchMeasurements}
              className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('Refresh', 'রিফ্রেশ')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <p className="text-xs text-[#475569] font-medium">
            {t(
              'Add, edit, or copy saved customer measurement profiles and preserve specs from orders.',
              'গ্রাহকের মাপের প্রোফাইল যোগ, এডিট বা কপি করুন এবং অর্ডারের মাপ ভল্টে সেভ করুন।'
            )}
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            {canEdit && (
              <button
                type="button"
                onClick={openCreateModal}
                className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{t('Add Measurement', 'নতুন মাপ যোগ')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={fetchMeasurements}
              className="min-h-[44px] px-3.5 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('Refresh', 'রিফ্রেশ')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Search, Gender Filter & Sub-Tabs */}
      <div className="bg-[#FCFBF8] p-3.5 sm:p-4 rounded-2xl border border-[#DCE0E6] space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'Search by customer, phone, profile name, order #, garment...',
                'গ্রাহকের নাম, ফোন, প্রোফাইল, অর্ডার নং বা পোশাক দিয়ে খুঁজুন...'
              )}
              className="w-full min-h-[44px] pl-10 pr-9 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('Clear search', 'সার্চ মুছুন')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#EFECE6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="sm:hidden min-h-[44px] px-3.5 py-2 bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{t('Filter by Gender', 'লিঙ্গ অনুযায়ী ফিল্টার')}</span>
            </span>
            {mobileFiltersOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as GenderFilter)}
            className={`${mobileFiltersOpen ? 'block' : 'hidden'} sm:block min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] font-semibold cursor-pointer focus:outline-none focus:border-[#1E293B]`}
          >
            <option value="all">{t('All Categories', 'সব ধরন (পুরুষ/নারী/শিশু)')}</option>
            <option value="men">{t('Men', 'পুরুষ')}</option>
            <option value="women">{t('Women', 'নারী')}</option>
            <option value="kids">{t('Kids', 'শিশু')}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DCE0E6]">
          <div className="flex items-center gap-1.5 text-xs font-semibold overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`min-h-[44px] px-4 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'saved'
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:text-[#0F172A] bg-[#EFECE6]'
              }`}
            >
              {t('Saved Profiles', 'সংরক্ষিত প্রোফাইল')} ({fmtNum(savedList.length)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('order_specs')}
              className={`min-h-[44px] px-4 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                activeTab === 'order_specs'
                  ? 'bg-[#1E293B] text-[#FCFBF8]'
                  : 'text-[#334155] hover:text-[#0F172A] bg-[#EFECE6]'
              }`}
            >
              {t('Order Specs', 'অর্ডারের মাপ')} ({fmtNum(ordersList.length)})
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] text-xs font-semibold border border-[#C5CBD4] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Reset', 'রিসেট')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid of Profiles */}
      {loading ? (
        <div className="p-8 text-center text-xs font-semibold text-[#475569]">
          {t('Loading measurement vault...', 'মাপের ভল্ট লোড হচ্ছে...')}
        </div>
      ) : activeTab === 'saved' ? (
        savedList.length === 0 ? (
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center space-y-3">
            <Ruler className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <p className="text-sm font-bold text-[#0F172A]">
              {hasActiveFilters
                ? t('No saved measurement profiles match your filter.', 'আপনার ফিল্টারের সাথে কোনো সংরক্ষিত মাপ মেলেনি।')
                : t('No saved measurement profiles yet.', 'এখনও কোনো মাপের প্রোফাইল সংরক্ষিত নেই।')}
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-[44px] px-4 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] text-[#0F172A] rounded-xl text-xs font-semibold border border-[#C5CBD4] cursor-pointer"
                >
                  {t('Reset Filters', 'ফিল্টার রিসেট')}
                </button>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('Add First Measurement Profile', 'প্রথম মাপের প্রোফাইল যোগ করুন')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedList.map((item) => {
              const phone = item.phone || item.customerPhone;
              const entries = Object.entries(item.measurements || {}).filter(
                ([, v]) => v !== null && v !== undefined && v !== '' && Number(v) > 0
              );
              return (
                <div
                  key={item.id}
                  className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] text-[#475569] font-semibold block truncate">
                          {formatGenderLabel(item.gender, isBn)} · {item.garmentName}
                          {item.fitPreference ? ` · ${formatFitLabel(item.fitPreference, isBn)}` : ''}
                        </span>
                        <h3 className="text-base font-bold text-[#0F172A] truncate mt-0.5">{item.profileName}</h3>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569] mt-0.5">
                          <span className="inline-flex items-center gap-1 font-medium text-[#334155]">
                            <User className="w-3.5 h-3.5 text-[#475569]" />
                            {item.personName}
                          </span>
                          {phone && (
                            <a
                              href={`tel:${phone}`}
                              className="font-mono font-semibold text-[#0F172A] hover:underline tabular-nums"
                            >
                              {phone}
                            </a>
                          )}
                        </div>
                      </div>
                      {item.updatedAt && (
                        <span className="text-[11px] font-mono text-[#475569] bg-[#F6F4EF] px-2 py-1 rounded-lg border border-[#DCE0E6] shrink-0 tabular-nums">
                          {item.updatedAt}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      {entries.map(([key, val]) => (
                        <div key={key} className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                          <span className="text-[11px] text-[#475569] block truncate font-medium">
                            {formatMeasurementKeyLabel(key, isBn)}
                          </span>
                          <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                            {fmtNum(val as number)}"
                          </span>
                        </div>
                      ))}
                    </div>

                    {item.notes && (
                      <p className="text-[11px] text-[#334155] bg-[#F6F4EF] px-3 py-2 rounded-xl border border-[#DCE0E6] leading-relaxed">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="pt-3 border-t border-[#DCE0E6] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyMeasurements({
                          title: item.profileName,
                          customerName: item.personName,
                          phone,
                          garmentName: item.garmentName,
                          fitPreference: item.fitPreference,
                          notes: item.notes,
                          measurements: item.measurements || {},
                        })
                      }
                      className="min-h-[44px] flex-1 px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{t('Copy', 'কপি')}</span>
                    </button>

                    {phone && (
                      <a
                        href={`tel:${phone}`}
                        className="min-h-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t('Call', 'কল')}</span>
                      </a>
                    )}

                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="min-h-[44px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{t('Edit', 'এডিট')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(item)}
                          aria-label={t('Delete measurement profile', 'মাপের প্রোফাইল মুছুন')}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rose-700 bg-[#FCFBF8] hover:bg-rose-50 border border-[#DCE0E6] hover:border-rose-200 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : ordersList.length === 0 ? (
        <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center space-y-2 text-xs text-[#475569]">
          <Ruler className="w-8 h-8 text-[#94A3B8] mx-auto" />
          <p className="text-sm font-bold text-[#0F172A]">
            {t('No order measurement records found.', 'অর্ডারের সাথে যুক্ত কোনো মাপ পাওয়া যায়নি।')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ordersList.map((item) => {
            const garmentDisplay = isBn ? item.garmentBn || item.garment : item.garment;
            const entries = Object.entries(item.measurements || {}).filter(
              ([, v]) => v !== null && v !== undefined && v !== '' && Number(v) > 0
            );

            return (
              <div
                key={item.orderId || item.orderNumber}
                className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-4 sm:p-5 space-y-3.5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-mono font-bold text-[#1E293B]">{item.orderNumber}</span>
                      <h3 className="text-sm font-bold text-[#0F172A] mt-0.5 truncate">{item.customerName}</h3>
                      {item.customerPhone && (
                        <a
                          href={`tel:${item.customerPhone}`}
                          className="text-xs text-[#334155] hover:underline block font-mono font-semibold tabular-nums"
                        >
                          {item.customerPhone}
                        </a>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-[#334155] bg-[#F6F4EF] px-2.5 py-1 rounded-lg border border-[#DCE0E6] shrink-0">
                      {garmentDisplay}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    {entries.map(([key, val]) => (
                      <div key={key} className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                        <span className="text-[11px] text-[#475569] block truncate font-medium">
                          {formatMeasurementKeyLabel(key, isBn)}
                        </span>
                        <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                          {fmtNum(val as number)}"
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#DCE0E6] flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyMeasurements({
                        title: `${item.orderNumber} · ${garmentDisplay}`,
                        customerName: item.customerName,
                        phone: item.customerPhone,
                        garmentName: garmentDisplay,
                        fitPreference: item.fitPreference,
                        measurements: item.measurements || {},
                      })
                    }
                    className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('Copy', 'কপি')}</span>
                  </button>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openSaveFromOrderModal(item)}
                      className="min-h-[44px] flex-1 px-3 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>{t('Save to Vault', 'ভল্টে সেভ করুন')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Measurement Modal */}
      {formOpen && (
        <ModalShell
          onClose={() => !savingForm && setFormOpen(false)}
          onSubmit={handleSubmitForm}
          maxWidthClass="max-w-2xl"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={
            formState.id
              ? t('Edit Measurement Profile', 'মাপের প্রোফাইল এডিট করুন')
              : t('Add New Measurement Profile', 'নতুন মাপের প্রোফাইল যোগ করুন')
          }
          bodyClassName="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setFormOpen(false)}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer disabled:opacity-50"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-50 text-[#FCFBF8] rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingForm
                    ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                    : formState.id
                    ? t('Save Changes', 'পরিবর্তন সংরক্ষণ')
                    : t('Save to Vault', 'ভল্টে সংরক্ষণ করুন')}
                </span>
              </button>
            </div>
          }
        >
          {customers.length > 0 && !formState.id && (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Link to Registered Customer (optional)', 'নিবন্ধিত গ্রাহক নির্বাচন করুন (ঐচ্ছিক)')}
              </label>
              <select
                value={formState.userId}
                onChange={(e) => handleSelectCustomerForForm(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer"
              >
                <option value="">{t('-- Select customer or enter manually --', '-- গ্রাহক বাছাই করুন অথবা নিচে লিখুন --')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Profile Name *', 'প্রোফাইলের নাম *')}
              </label>
              <input
                type="text"
                required
                value={formState.profileName}
                onChange={(e) => setFormState((prev) => ({ ...prev, profileName: e.target.value }))}
                placeholder={t('e.g. Eid Panjabi Fit', 'যেমন: ঈদের পাঞ্জাবির মাপ')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Garment Type', 'পোশাকের ধরন')}
              </label>
              <input
                type="text"
                value={formState.garmentName}
                onChange={(e) => setFormState((prev) => ({ ...prev, garmentName: e.target.value }))}
                placeholder={t('e.g. Panjabi, Shirt, Salwar Kameez', 'যেমন: পাঞ্জাবি, শার্ট, সালোয়ার কামিজ')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Customer Name *', 'গ্রাহকের নাম *')}
              </label>
              <input
                type="text"
                required
                value={formState.personName}
                onChange={(e) => setFormState((prev) => ({ ...prev, personName: e.target.value }))}
                placeholder={t('Customer full name', 'গ্রাহকের পূর্ণ নাম')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Phone Number', 'ফোন নম্বর')}
              </label>
              <input
                type="tel"
                value={formState.phone}
                onChange={(e) => setFormState((prev) => ({ ...prev, phone: e.target.value }))}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Category / Gender', 'ধরন / লিঙ্গ')}
              </label>
              <select
                value={formState.gender}
                onChange={(e) => setFormState((prev) => ({ ...prev, gender: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer"
              >
                <option value="men">{t('Men', 'পুরুষ')}</option>
                <option value="women">{t('Women', 'নারী')}</option>
                <option value="kids">{t('Kids', 'শিশু')}</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Fit Preference', 'ফিট পছন্দ')}
              </label>
              <select
                value={formState.fitPreference}
                onChange={(e) => setFormState((prev) => ({ ...prev, fitPreference: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-semibold cursor-pointer"
              >
                <option value="regular">{t('Regular Fit', 'রেগুলার ফিট')}</option>
                <option value="slim">{t('Slim Fit', 'স্লিম ফিট')}</option>
                <option value="relaxed">{t('Relaxed / Loose Fit', 'ঢিলেঢালা ফিট')}</option>
              </select>
            </div>
          </div>

          {/* Standard Measurement Inputs (Inches) */}
          <div className="space-y-2 pt-2 border-t border-[#DCE0E6]">
            <h4 className="font-bold text-[#0F172A]">
              {t('Body Measurements (in inches — leave unused fields blank)', 'শরীরের মাপ (ইঞ্চিতে — অপ্রয়োজনীয় ঘর খালি রাখুন)')}
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {PRESET_MEASUREMENT_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1 truncate">
                    {isBn ? field.bn : field.en}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={formState.values[field.key] ?? ''}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        values: { ...prev.values, [field.key]: e.target.value },
                      }))
                    }
                    placeholder='0"'
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
              ))}

              {extraFormKeys.map((extraKey) => (
                <div key={extraKey}>
                  <label className="block text-[11px] font-semibold text-[#334155] mb-1 truncate">
                    {formatMeasurementKeyLabel(extraKey, isBn)}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={formState.values[extraKey] ?? ''}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        values: { ...prev.values, [extraKey]: e.target.value },
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums focus:outline-none focus:border-[#1E293B]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Add Custom Field Row */}
          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2">
            <span className="text-[11px] font-semibold text-[#334155] block">
              {t('Add Custom Measurement Point (optional)', 'অতিরিক্ত কাস্টম মাপের ঘর যোগ করুন (ঐচ্ছিক)')}
            </span>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={customFieldName}
                onChange={(e) => setCustomFieldName(e.target.value)}
                placeholder={t('e.g. Front Neck / Cuff', 'যেমন: সামনের গলা')}
                className="flex-1 min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A]"
              />
              <input
                type="number"
                step="0.25"
                min="0"
                value={customFieldVal}
                onChange={(e) => setCustomFieldVal(e.target.value)}
                placeholder={t('Inches', 'ইঞ্চি')}
                className="w-full sm:w-28 min-h-[44px] px-3 py-2 bg-[#FCFBF8] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={handleAddCustomField}
                className="min-h-[44px] px-4 py-2 bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer shrink-0"
              >
                {t('Add Point', 'যোগ করুন')}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Tailor Notes (optional)', 'দর্জির নোট (ঐচ্ছিক)')}
            </label>
            <textarea
              rows={2}
              value={formState.notes}
              onChange={(e) => setFormState((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder={t('e.g. Slight slope on right shoulder, prefers loose sleeve', 'যেমন: ডান কাঁধ সামান্য ঢালু, হাতা একটু ঢিলেঢালা পছন্দ করেন')}
              className="w-full p-3 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
            />
          </div>
        </ModalShell>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <ModalShell
          onClose={() => !deleting && setPendingDelete(null)}
          maxWidthClass="max-w-sm"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="bg-[#FCFBF8] border-[#DCE0E6]"
          footerClassName="bg-[#F6F4EF] border-[#DCE0E6]"
          title={t('Delete Measurement Profile?', 'মাপের প্রোফাইল মুছে ফেলবেন?')}
          bodyClassName="p-5 text-xs text-[#334155]"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="min-h-[44px] px-4 py-2 bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white rounded-xl font-bold cursor-pointer"
              >
                {deleting ? t('Deleting...', 'মুছা হচ্ছে...') : t('Delete', 'মুছে ফেলুন')}
              </button>
            </div>
          }
        >
          <p className="leading-relaxed">
            {t(
              `Are you sure you want to delete "${pendingDelete.profileName}" for ${pendingDelete.personName}?`,
              `আপনি কি ${pendingDelete.personName}-এর "${pendingDelete.profileName}" মাপের প্রোফাইলটি স্থায়ীভাবে মুছে ফেলতে চান?`
            )}
          </p>
        </ModalShell>
      )}
    </div>
  );
};
