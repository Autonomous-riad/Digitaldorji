import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { formatBDT } from '../../utils/currency';
import { ModalShell } from '../common/ModalShell';
import { toast } from 'sonner';
import {
  Scissors,
  Shirt,
  UserCheck,
  Ruler,
  Plus,
  Loader2,
  Phone,
  CheckCircle2
} from 'lucide-react';

interface AdminManualOrderModalProps {
  staffList?: any[];
  onClose: () => void;
  onOrderCreated: (order: any) => void;
}

const DEFAULT_MEAS_FIELDS = [
  { key: 'chest', en: 'Chest (")', bn: 'বুক (")' },
  { key: 'waist', en: 'Waist (")', bn: 'কোমর (")' },
  { key: 'shoulder', en: 'Shoulder (")', bn: 'কাঁধ (")' },
  { key: 'sleeve', en: 'Sleeve (")', bn: 'হাতা (")' },
  { key: 'length', en: 'Length (")', bn: 'লম্বা (")' },
  { key: 'collar', en: 'Collar (")', bn: 'কলার (")' }
];

export const AdminManualOrderModal: React.FC<AdminManualOrderModalProps> = ({
  staffList = [],
  onClose,
  onOrderCreated
}) => {
  const { lang, t, garments, fabrics, shopSettings } = useTailor();
  const isBn = lang === 'bn';
  const fmtMoney = (v: number) => formatBDT(v, { useBanglaNumerals: isBn });

  const [orderType, setOrderType] = useState<'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made'>(
    'custom_own_fabric'
  );
  const [sourceChannel, setSourceChannel] = useState<'walk_in' | 'phone' | 'whatsapp'>('walk_in');

  // Customer info + phone lookup
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customersCache, setCustomersCache] = useState<any[]>([]);
  const [matchedCustomer, setMatchedCustomer] = useState<any | null>(null);

  // Garment / Fabric / Item
  const [selectedGarmentId, setSelectedGarmentId] = useState<string>(() => garments[0]?.id || '');
  const [customItemName, setCustomItemName] = useState('');
  const [fabricType, setFabricType] = useState('');
  const [fabricColor, setFabricColor] = useState('');
  const [fabricLengthGaz, setFabricLengthGaz] = useState('2.5');
  const [selectedFabricId, setSelectedFabricId] = useState<string>('');
  const [urgency, setUrgency] = useState<'standard' | 'express' | 'urgent'>('standard');

  // Measurements
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [tailorNotes, setTailorNotes] = useState('');
  const [assignedTailor, setAssignedTailor] = useState('');

  // Pricing & Payment
  const [tailoringCharge, setTailoringCharge] = useState<string>(() =>
    String(garments[0]?.basePrice || 850)
  );
  const [fabricCharge, setFabricCharge] = useState<string>('0');
  const [deliveryCharge, setDeliveryCharge] = useState<string>('0');
  const [advancePaid, setAdvancePaid] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bkash' | 'nagad' | 'cod'>('cash');
  const [submitting, setSubmitting] = useState(false);

  const tailors = useMemo(
    () =>
      staffList.filter(
        (s) =>
          !s.isDelivery &&
          (s.role === 'Master Tailor' ||
            s.role === 'Cutting Master' ||
            s.role === 'Artisan Stitcher' ||
            /tailor|stitch|cut|workshop|artisan/i.test(String(s.role || '')))
      ),
    [staffList]
  );

  // Quietly load customers for instant phone lookup & Measurement Vault pre-fill
  useEffect(() => {
    let active = true;
    adminApi
      .getCustomers()
      .then((res) => {
        if (active && Array.isArray(res?.customers)) {
          setCustomersCache(res.customers);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Auto-lookup customer when phone reaches >= 8 digits
  useEffect(() => {
    const cleanDigits = customerPhone.replace(/\D/g, '');
    if (cleanDigits.length < 8) {
      setMatchedCustomer(null);
      return;
    }
    const found = customersCache.find((c) => {
      const cDigits = String(c.phone || '').replace(/\D/g, '');
      return cDigits && (cDigits === cleanDigits || cDigits.endsWith(cleanDigits.slice(-10)));
    });
    if (found) {
      setMatchedCustomer(found);
      if (!customerName.trim() && found.name) setCustomerName(found.name);
      if (!customerAddress.trim() && found.address) setCustomerAddress(found.address);
    } else {
      setMatchedCustomer(null);
    }
  }, [customerPhone, customersCache]);

  const handleGarmentChange = (gId: string) => {
    setSelectedGarmentId(gId);
    const g = garments.find((item) => item.id === gId);
    if (g && typeof g.basePrice === 'number') {
      setTailoringCharge(String(g.basePrice));
    }
  };

  const handleFabricChange = (fId: string) => {
    setSelectedFabricId(fId);
    const f = fabrics.find((item) => item.id === fId);
    if (f) {
      setFabricType(f.nameEn || f.nameBn || '');
      const gaz = Math.max(0.5, Number(fabricLengthGaz) || 2.5);
      const pricePerGaz = Number(f.pricePerGaz || 0);
      if (pricePerGaz > 0) {
        setFabricCharge(String(Math.round(pricePerGaz * gaz)));
      }
    }
  };

  const applySavedProfile = (profile: any) => {
    const m = profile?.measurements || profile;
    if (!m || typeof m !== 'object') return;
    const next: Record<string, string> = {};
    Object.entries(m).forEach(([k, v]) => {
      if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v)))) {
        next[k] = String(v);
      }
    });
    setMeasurements(next);
    toast.success(
      t(
        `Applied saved measurements (${profile.profileName || profile.label || 'Vault'})`,
        `সংরক্ষিত মাপ বসানো হয়েছে (${profile.profileName || profile.label || 'ভল্ট'})`
      )
    );
  };

  const expressSurcharge = useMemo(() => {
    if (orderType === 'ready_made') return 0;
    const base = Math.max(0, Number(tailoringCharge) || 0);
    const pct = Number(shopSettings?.expressMarkupPercent ?? 30) / 100;
    if (urgency === 'express') {
      return Math.round((Number(shopSettings?.expressFee) || 250) + base * pct);
    }
    if (urgency === 'urgent') {
      return Math.round((Number(shopSettings?.urgentFee) || 400) + base * pct);
    }
    return 0;
  }, [orderType, urgency, tailoringCharge, shopSettings]);

  const grandTotal = useMemo(() => {
    const base = Math.max(0, Number(tailoringCharge) || 0);
    const fab = orderType === 'fabric_and_tailoring' ? Math.max(0, Number(fabricCharge) || 0) : 0;
    const del = Math.max(0, Number(deliveryCharge) || 0);
    return base + fab + expressSurcharge + del;
  }, [tailoringCharge, fabricCharge, orderType, expressSurcharge, deliveryCharge]);

  const advanceNum = Math.min(grandTotal, Math.max(0, Number(advancePaid) || 0));
  const balanceDue = Math.max(0, grandTotal - advanceNum);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim()) {
      toast.error(t('Customer name and phone are required.', 'গ্রাহকের নাম ও ফোন নম্বর অবশ্যই দিতে হবে।'));
      return;
    }

    const garmentObj = garments.find((g) => g.id === selectedGarmentId);
    const numericMeasurements: Record<string, number> = {};
    Object.entries(measurements).forEach(([k, v]) => {
      const n = Number(v);
      if (v.trim() !== '' && Number.isFinite(n) && n > 0) {
        numericMeasurements[k] = n;
      }
    });

    setSubmitting(true);
    try {
      const res = await adminApi.createManualOrder({
        orderType,
        sourceChannel,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim() || shopSettings?.address || 'Walk-in Atelier Counter',
        garment:
          orderType === 'ready_made'
            ? {
                id: 'rm_walkin',
                nameEn: customItemName.trim() || 'Ready-Made Garment',
                nameBn: customItemName.trim() || 'রেডিমেড পোশাক',
                basePrice: Number(tailoringCharge) || 0
              }
            : {
                id: garmentObj?.id || 'custom_walkin',
                nameEn: customItemName.trim() || garmentObj?.nameEn || 'Custom Garment',
                nameBn: customItemName.trim() || garmentObj?.nameBn || garmentObj?.nameEn || 'কাস্টম পোশাক',
                basePrice: Number(tailoringCharge) || garmentObj?.basePrice || 0,
                image: garmentObj?.image
              },
        fabricDetails:
          orderType !== 'ready_made'
            ? {
                fabricType: fabricType.trim() || (orderType === 'custom_own_fabric' ? 'Customer Own Fabric' : 'Shop Fabric'),
                colorName: fabricColor.trim(),
                lengthGaz: Number(fabricLengthGaz) || 2.5
              }
            : undefined,
        measurements: numericMeasurements,
        urgency,
        tailoringCharge: Math.max(0, Number(tailoringCharge) || 0),
        fabricCharge: orderType === 'fabric_and_tailoring' ? Math.max(0, Number(fabricCharge) || 0) : 0,
        expressCharge: expressSurcharge,
        deliveryCharge: Math.max(0, Number(deliveryCharge) || 0),
        grandTotal,
        advancePaid: advanceNum,
        paymentMethod,
        tailorNotes: tailorNotes.trim(),
        assignedTailor: assignedTailor || undefined
      });

      if (res?.order) {
        toast.success(
          t(
            `Walk-in order ${res.order.orderNumber} created!`,
            `অর্ডার ${res.order.orderNumber} সফলভাবে তৈরি হয়েছে!`
          )
        );
        onOrderCreated(res.order);
        onClose();
      }
    } catch (err: any) {
      toast.error(err?.message || t('Failed to create order', 'অর্ডার তৈরি করা যায়নি'));
    } finally {
      setSubmitting(false);
    }
  };

  const savedProfiles: any[] = Array.isArray(matchedCustomer?.savedMeasurements)
    ? matchedCustomer.savedMeasurements
    : [];

  return (
    <ModalShell
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      title={t('New Walk-In / Phone Order', 'নতুন ওয়াক-ইন / ফোন অর্ডার')}
      subtitle={t(
        'Quickly record counter, phone, or WhatsApp orders with instant customer lookup.',
        'দোকানের কাউন্টার, ফোন বা হোয়াটসঅ্যাপ অর্ডার দ্রুত এন্ট্রি করুন।'
      )}
      bodyClassName="p-5 overflow-y-auto max-h-[75vh]"
      footer={
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 w-full">
          <div className="text-xs font-mono tabular-nums flex items-center gap-4">
            <span>
              {t('Total:', 'মোট:')} <strong className="text-[#0F172A]">{fmtMoney(grandTotal)}</strong>
            </span>
            <span>
              {t('Due:', 'বকেয়া:')} <strong className="text-amber-700">{fmtMoney(balanceDue)}</strong>
            </span>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EFECE6] text-[#334155] text-xs font-semibold cursor-pointer"
            >
              {t('Cancel', 'বাতিল')}
            </button>
            <button
              type="submit"
              form="manual-order-form"
              disabled={submitting}
              className="min-h-[40px] px-5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{t('Create Order', 'অর্ডার তৈরি করুন')}</span>
            </button>
          </div>
        </div>
      }
    >
      <form id="manual-order-form" onSubmit={handleSubmit} className="space-y-5 text-xs">
        {/* Order Type & Source Channel */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#334155] mb-1.5">
              {t('Order Type', 'অর্ডারের ধরন')}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'custom_own_fabric', en: 'Own Fabric', bn: 'নিজস্ব কাপড়', icon: Scissors },
                { id: 'fabric_and_tailoring', en: 'Shop Fabric', bn: 'কাপড় + সেলাই', icon: Scissors },
                { id: 'ready_made', en: 'Ready-Made', bn: 'রেডিমেড', icon: Shirt }
              ].map((opt) => {
                const Icon = opt.icon;
                const active = orderType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOrderType(opt.id as any)}
                    className={`min-h-[38px] px-2 py-1.5 rounded-xl border font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                        : 'bg-[#F6F4EF] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t(opt.en, opt.bn)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-[#334155] mb-1.5">
              {t('Order Source', 'অর্ডারের মাধ্যম')}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'walk_in', en: 'Shop Counter', bn: 'দোকানে ওয়াক-ইন' },
                { id: 'phone', en: 'Phone Call', bn: 'ফোন কল' },
                { id: 'whatsapp', en: 'WhatsApp', bn: 'হোয়াটসঅ্যাপ' }
              ].map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSourceChannel(ch.id as any)}
                  className={`min-h-[38px] px-2 py-1.5 rounded-xl border font-semibold cursor-pointer transition-colors ${
                    sourceChannel === ch.id
                      ? 'bg-[#1E293B] text-[#FCFBF8] border-[#1E293B]'
                      : 'bg-[#F6F4EF] text-[#334155] border-[#DCE0E6] hover:bg-[#EFECE6]'
                  }`}
                >
                  {t(ch.en, ch.bn)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Customer Details + Auto-Lookup */}
        <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <span>{t('Customer Information', 'গ্রাহকের তথ্য')}</span>
            </span>
            {matchedCustomer && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <UserCheck className="w-3.5 h-3.5" />
                {t('Existing Customer Found', 'পুরোনো গ্রাহক পাওয়া গেছে')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Mobile Number *', 'মোবাইল নম্বর *')}
              </label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Customer Name *', 'গ্রাহকের নাম *')}
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('e.g. Mahmudul Hasan', 'যেমন: মাহমুদুল হাসান')}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Delivery / Pickup Address', 'ডেলিভারি বা পিকআপ ঠিকানা')}
              </label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder={t('House, Road, Area (leave blank for Counter Pickup)', 'বাসা, রোড, এলাকা (দোকান থেকে নিলে খালি রাখুন)')}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>
          </div>

          {savedProfiles.length > 0 && orderType !== 'ready_made' && (
            <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-[#475569]">
                {t('Prefill from Measurement Vault:', 'সংরক্ষিত মাপ বসান:')}
              </span>
              {savedProfiles.map((p: any, idx: number) => (
                <button
                  key={p.id || idx}
                  type="button"
                  onClick={() => applySavedProfile(p)}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#1E293B] hover:text-white border border-[#C5CBD4] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{p.profileName || p.label || `Profile ${idx + 1}`}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Garment, Fabric & Urgency */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {orderType !== 'ready_made' ? (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Select Garment', 'পোশাক নির্বাচন করুন')}
              </label>
              <select
                value={selectedGarmentId}
                onChange={(e) => handleGarmentChange(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                {garments.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isBn ? g.nameBn || g.nameEn : g.nameEn} (৳{g.basePrice})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Product / Item Name *', 'পণ্যের নাম *')}
              </label>
              <input
                type="text"
                required
                value={customItemName}
                onChange={(e) => setCustomItemName(e.target.value)}
                placeholder={t('e.g. Premium Cotton Panjabi (Size L)', 'যেমন: প্রিমিয়াম কটন পাঞ্জাবি (সাইজ L)')}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>
          )}

          {orderType !== 'ready_made' && (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Turnaround Speed', 'ডেলিভারির গতি')}
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as any)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="standard">
                  {t(`Standard (${shopSettings?.standardDays ?? 4} days)`, `সাধারণ (${shopSettings?.standardDays ?? 4} দিন)`)}
                </option>
                <option value="express">
                  {t(`Express (${shopSettings?.expressDays ?? 2} days)`, `এক্সপ্রেস (${shopSettings?.expressDays ?? 2} দিন)`)}
                </option>
                <option value="urgent">
                  {t(`Urgent (${shopSettings?.urgentDays ?? 1} day)`, `আর্জেন্ট (${shopSettings?.urgentDays ?? 1} দিন)`)}
                </option>
              </select>
            </div>
          )}

          {orderType === 'fabric_and_tailoring' && (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Shop Fabric (Optional)', 'দোকানের কাপড় (ঐচ্ছিক)')}
              </label>
              <select
                value={selectedFabricId}
                onChange={(e) => handleFabricChange(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              >
                <option value="">{t('-- Select Fabric --', '-- কাপড় বাছুন --')}</option>
                {fabrics.map((f) => (
                  <option key={f.id} value={f.id}>
                    {isBn ? f.nameBn || f.nameEn : f.nameEn} (৳{f.pricePerGaz || 0}/gaz)
                  </option>
                ))}
              </select>
            </div>
          )}

          {orderType !== 'ready_made' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Fabric / Color', 'কাপড় ও রঙ')}
                </label>
                <input
                  type="text"
                  value={fabricColor}
                  onChange={(e) => setFabricColor(e.target.value)}
                  placeholder={t('e.g. Off-white Cotton', 'যেমন: অফ-হোয়াইট কটন')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Length (Gaz)', 'পরিমাণ (গজ)')}
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0.5"
                  value={fabricLengthGaz}
                  onChange={(e) => setFabricLengthGaz(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Measurements (Bespoke Orders) */}
        {orderType !== 'ready_made' && (
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2.5">
            <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <Ruler className="w-3.5 h-3.5" />
              <span>{t('Quick Measurements (Inches)', 'দ্রুত মাপ এন্ট্রি (ইঞ্চি)')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {DEFAULT_MEAS_FIELDS.map((f) => (
                <div key={f.key}>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    {t(f.en, f.bn)}
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={measurements[f.key] || ''}
                    onChange={(e) =>
                      setMeasurements((prev) => ({ ...prev, [f.key]: e.target.value }))
                    }
                    placeholder="—"
                    className="w-full min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pricing, Payment & Tailor Assignment */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {orderType === 'ready_made'
                ? t('Item Price (৳)', 'পণ্যের দাম (৳)')
                : t('Stitching Charge (৳)', 'সেলাই চার্জ (৳)')}
            </label>
            <input
              type="number"
              min="0"
              value={tailoringCharge}
              onChange={(e) => setTailoringCharge(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
            />
          </div>

          {orderType === 'fabric_and_tailoring' && (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Fabric Charge (৳)', 'কাপড়ের দাম (৳)')}
              </label>
              <input
                type="number"
                min="0"
                value={fabricCharge}
                onChange={(e) => setFabricCharge(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
              />
            </div>
          )}

          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Delivery Fee (৳)', 'ডেলিভারি ফি (৳)')}
            </label>
            <input
              type="number"
              min="0"
              value={deliveryCharge}
              onChange={(e) => setDeliveryCharge(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Advance Paid (৳)', 'অগ্রিম জমা (৳)')}
            </label>
            <input
              type="number"
              min="0"
              max={grandTotal}
              value={advancePaid}
              onChange={(e) => setAdvancePaid(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-[#0F172A]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Payment Method', 'পেমেন্ট মাধ্যম')}
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A]"
            >
              <option value="cash">{t('Cash at Counter', 'কাউন্টারে নগদ')}</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="cod">{t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি')}</option>
            </select>
          </div>

          {orderType !== 'ready_made' && tailors.length > 0 && (
            <div className="sm:col-span-2">
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Assign Tailor Immediately (Optional)', 'সরাসরি কারিগর নির্ধারণ (ঐচ্ছিক)')}
              </label>
              <select
                value={assignedTailor}
                onChange={(e) => setAssignedTailor(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A]"
              >
                <option value="">{t('-- Unassigned --', '-- নির্ধারিত নয় --')}</option>
                {tailors.map((st) => (
                  <option key={st.id} value={st.name}>
                    {st.name} ({st.role})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Tailor / Counter Notes */}
        <div>
          <label className="block font-semibold text-[#334155] mb-1">
            {t('Special Instructions / Tailor Notes', 'বিশেষ নির্দেশনা / দর্জির নোট')}
          </label>
          <textarea
            rows={2}
            value={tailorNotes}
            onChange={(e) => setTailorNotes(e.target.value)}
            placeholder={t('Collar style, fitting preference, pocket details...', 'কলার ডিজাইন, ফিটিং পছন্দ, পকেটের বিবরণ...')}
            className="w-full p-2.5 rounded-xl bg-white border border-[#C5CBD4] text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
          />
        </div>
      </form>
    </ModalShell>
  );
};
