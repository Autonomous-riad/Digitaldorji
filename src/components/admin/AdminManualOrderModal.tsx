import React, { useEffect, useMemo, useRef, useState } from 'react';
import { adminApi, productStudioApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { formatBDT, toBengaliNumerals } from '../../utils/currency';
import { calculateDeliveryCharge, DELIVERY_FEE_CONFIG } from '../../config/deliveryFees';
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
  CheckCircle2,
  Trash2,
  Package,
} from 'lucide-react';

export interface ManualOrderCustomerPrefill {
  name?: string;
  phone?: string;
  address?: string;
  sourceChannel?: 'walk_in' | 'phone' | 'whatsapp';
}

interface AdminManualOrderModalProps {
  staffList?: any[];
  initialCustomer?: ManualOrderCustomerPrefill | null;
  onClose: () => void;
  onOrderCreated: (order: any) => void;
}

interface ReadyMadeCartItem {
  key: string;
  productId: string;
  variantId?: string;
  nameEn: string;
  nameBn: string;
  size: string;
  color: string;
  unitPrice: number;
  maxStock: number;
  quantity: number;
}

const DEFAULT_MEAS_FIELDS = [
  { key: 'chest', en: 'Chest (")', bn: 'বুক (")' },
  { key: 'waist', en: 'Waist (")', bn: 'কোমর (")' },
  { key: 'shoulder', en: 'Shoulder (")', bn: 'কাঁধ (")' },
  { key: 'sleeve', en: 'Sleeve (")', bn: 'হাতা (")' },
  { key: 'length', en: 'Length (")', bn: 'লম্বা (")' },
  { key: 'collar', en: 'Collar (")', bn: 'কলার (")' },
];

export const AdminManualOrderModal: React.FC<AdminManualOrderModalProps> = ({
  staffList = [],
  initialCustomer = null,
  onClose,
  onOrderCreated,
}) => {
  const { lang, t, garments, fabrics, shopSettings } = useTailor();
  const isBn = lang === 'bn';
  const fmtNum = (v: number | string) => (isBn ? toBengaliNumerals(v) : String(v));
  const fmtMoney = (v: number) => formatBDT(v, { useBanglaNumerals: isBn });

  const [orderType, setOrderType] = useState<'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made'>(
    'custom_own_fabric'
  );
  const [sourceChannel, setSourceChannel] = useState<'walk_in' | 'phone' | 'whatsapp'>(
    initialCustomer?.sourceChannel || 'walk_in'
  );

  // Customer info + phone lookup
  const [customerPhone, setCustomerPhone] = useState(initialCustomer?.phone || '');
  const [customerName, setCustomerName] = useState(initialCustomer?.name || '');
  const [customerAddress, setCustomerAddress] = useState(initialCustomer?.address || '');
  const [customersCache, setCustomersCache] = useState<any[]>([]);
  const [matchedCustomer, setMatchedCustomer] = useState<any | null>(null);
  const autoFilledRef = useRef<{ name: string; address: string }>({ name: '', address: '' });

  // Bespoke Garment / Fabric / Urgency
  const [selectedGarmentId, setSelectedGarmentId] = useState<string>(() => garments[0]?.id || '');
  const [fabricType, setFabricType] = useState('');
  const [fabricColor, setFabricColor] = useState('');
  const [fabricLengthGaz, setFabricLengthGaz] = useState('2.5');
  const [selectedFabricId, setSelectedFabricId] = useState<string>('');
  const [urgency, setUrgency] = useState<'standard' | 'express' | 'urgent'>('standard');

  // Ready-Made Catalog Picker & Cart
  const [rmProducts, setRmProducts] = useState<any[]>([]);
  const [rmLoading, setRmLoading] = useState(false);
  const [selectedRmProductId, setSelectedRmProductId] = useState('');
  const [selectedRmVariantId, setSelectedRmVariantId] = useState('');
  const [selectedRmQty, setSelectedRmQty] = useState('1');
  const [rmCart, setRmCart] = useState<ReadyMadeCartItem[]>([]);

  // Measurements & Vault Save
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [saveToVault, setSaveToVault] = useState(true);
  const [tailorNotes, setTailorNotes] = useState('');
  const [assignedTailor, setAssignedTailor] = useState('');

  // Pricing & Payment
  const [tailoringCharge, setTailoringCharge] = useState<string>(() =>
    String(garments[0]?.basePrice || 850)
  );
  const [fabricCharge, setFabricCharge] = useState<string>('0');
  const [deliveryZone, setDeliveryZone] = useState<'chattogram' | 'dhaka' | 'outside' | 'pickup'>('chattogram');
  const [deliveryFeeOverridden, setDeliveryFeeOverridden] = useState<boolean>(false);
  const [deliveryFeeOverrideInput, setDeliveryFeeOverrideInput] = useState<string>('0');
  const [deliveryFeeOverrideReason, setDeliveryFeeOverrideReason] = useState<string>('');
  const [advancePaid, setAdvancePaid] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'bkash' | 'nagad' | 'cod'>('cash');
  const [submitting, setSubmitting] = useState(false);

  // Active tailors only (exclude suspended / inactive / on_leave staff)
  const tailors = useMemo(
    () =>
      staffList.filter((s) => {
        if (s.active === false) return false;
        const st = String(s.status || '').toLowerCase();
        if (st === 'inactive' || st === 'on_leave' || st === 'suspended') return false;
        if (s.isDelivery) return false;
        return (
          s.role === 'Master Tailor' ||
          s.role === 'Cutting Master' ||
          s.role === 'Artisan Stitcher' ||
          /tailor|stitch|cut|workshop|artisan/i.test(String(s.role || ''))
        );
      }),
    [staffList]
  );

  // Quietly load customers (registered + guest/walk-in with savedMeasurements)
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

  // Load Ready-Made Catalog when switching to Ready-Made mode
  useEffect(() => {
    if (orderType !== 'ready_made' || rmProducts.length > 0) return;
    let active = true;
    setRmLoading(true);
    productStudioApi
      .getReadyMadeProducts()
      .catch(async () => {
        const res = await fetch('/api/ready-made/products?limit=100');
        return res.ok ? res.json() : { data: [] };
      })
      .then((res) => {
        if (!active) return;
        const raw = Array.isArray(res?.data) ? res.data : Array.isArray(res?.products) ? res.products : [];
        const list = raw.filter((p: any) => p.is_active !== false);
        setRmProducts(list);
        if (list.length > 0) {
          setSelectedRmProductId(list[0].id);
          const firstVar = (list[0].variants || []).find((v: any) => v.is_active !== false) || list[0].variants?.[0];
          setSelectedRmVariantId(firstVar?.id || '');
        }
      })
      .catch(() => {
        if (active) {
          toast.error(t('Could not load ready-made catalog.', 'রেডিমেড পণ্যের তালিকা লোড করা যায়নি।'));
        }
      })
      .finally(() => {
        if (active) setRmLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderType, rmProducts.length, t]);

  // Keep garment selection synced if garments load asynchronously
  useEffect(() => {
    if (!selectedGarmentId && garments.length > 0) {
      setSelectedGarmentId(garments[0].id);
      if (typeof garments[0].basePrice === 'number') {
        setTailoringCharge(String(garments[0].basePrice));
      }
    }
  }, [garments, selectedGarmentId]);

  // Auto-lookup customer when phone reaches >= 8 digits & clear stale auto-filled fields on mismatch
  useEffect(() => {
    const cleanDigits = customerPhone.replace(/\D/g, '');
    if (cleanDigits.length < 8) {
      if (matchedCustomer) {
        setMatchedCustomer(null);
        if (autoFilledRef.current.name && customerName === autoFilledRef.current.name) {
          setCustomerName('');
        }
        if (autoFilledRef.current.address && customerAddress === autoFilledRef.current.address) {
          setCustomerAddress('');
        }
        autoFilledRef.current = { name: '', address: '' };
      }
      return;
    }

    const found = customersCache.find((c) => {
      const cDigits = String(c.phone || '').replace(/\D/g, '');
      return cDigits && (cDigits === cleanDigits || cDigits.endsWith(cleanDigits.slice(-10)));
    });

    if (found) {
      setMatchedCustomer(found);
      const shouldFillName = !customerName.trim() || customerName === autoFilledRef.current.name;
      const shouldFillAddr = !customerAddress.trim() || customerAddress === autoFilledRef.current.address;
      if (shouldFillName && found.name) {
        setCustomerName(found.name);
        autoFilledRef.current.name = found.name;
      }
      if (shouldFillAddr && found.address) {
        setCustomerAddress(found.address);
        autoFilledRef.current.address = found.address;
      }
    } else if (matchedCustomer) {
      setMatchedCustomer(null);
      if (autoFilledRef.current.name && customerName === autoFilledRef.current.name) {
        setCustomerName('');
      }
      if (autoFilledRef.current.address && customerAddress === autoFilledRef.current.address) {
        setCustomerAddress('');
      }
      autoFilledRef.current = { name: '', address: '' };
    }
  }, [customerPhone, customersCache]);

  const handleGarmentChange = (gId: string) => {
    setSelectedGarmentId(gId);
    const g = garments.find((item) => item.id === gId);
    if (g && typeof g.basePrice === 'number') {
      setTailoringCharge(String(g.basePrice));
    }
  };

  const recalcShopFabricCharge = (fId: string, gazValue: string) => {
    const f = fabrics.find((item) => item.id === fId);
    if (!f) return;
    const gaz = Math.max(0.5, Number(gazValue) || 2.5);
    const pricePerGaz = Number(f.pricePerGaz || 0);
    if (pricePerGaz > 0) {
      setFabricCharge(String(Math.round(pricePerGaz * gaz)));
    }
  };

  const handleFabricChange = (fId: string) => {
    setSelectedFabricId(fId);
    const f = fabrics.find((item) => item.id === fId);
    if (f) {
      setFabricType(f.nameEn || f.nameBn || '');
      if (f.colorName && !fabricColor.trim()) setFabricColor(f.colorName);
      recalcShopFabricCharge(fId, fabricLengthGaz);
    } else {
      setFabricCharge('0');
    }
  };

  const handleGazChange = (nextGaz: string) => {
    setFabricLengthGaz(nextGaz);
    if (orderType === 'fabric_and_tailoring' && selectedFabricId) {
      recalcShopFabricCharge(selectedFabricId, nextGaz);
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
    setSaveToVault(false); // Already saved in vault
    toast.success(
      t(
        `Applied saved measurements (${profile.profileName || profile.label || 'Vault'})`,
        `সংরক্ষিত মাপ বসানো হয়েছে (${profile.profileName || profile.label || 'ভল্ট'})`
      )
    );
  };

  const activeRmProduct = useMemo(
    () => rmProducts.find((p) => p.id === selectedRmProductId) || null,
    [rmProducts, selectedRmProductId]
  );

  const activeRmVariants = useMemo(
    () => (activeRmProduct?.variants || []).filter((v: any) => v.is_active !== false),
    [activeRmProduct]
  );

  const handleRmProductSelect = (productId: string) => {
    setSelectedRmProductId(productId);
    const prod = rmProducts.find((p) => p.id === productId);
    const firstVar = (prod?.variants || []).find((v: any) => v.is_active !== false) || prod?.variants?.[0];
    setSelectedRmVariantId(firstVar?.id || '');
    setSelectedRmQty('1');
  };

  const handleAddRmItem = () => {
    if (!activeRmProduct) {
      toast.error(t('Please select a ready-made product.', 'একটি রেডিমেড পণ্য নির্বাচন করুন।'));
      return;
    }
    const variant = activeRmVariants.find((v: any) => v.id === selectedRmVariantId) || activeRmVariants[0];
    const qty = Math.max(1, Math.min(50, Math.round(Number(selectedRmQty) || 1)));
    const maxStock = typeof variant?.stock_quantity === 'number' ? variant.stock_quantity : 99;
    if (maxStock <= 0) {
      toast.error(t('Selected variant is out of stock.', 'নির্বাচিত সাইজ/রঙের স্টক শেষ।'));
      return;
    }
    const baseUnit = Number(activeRmProduct.sale_price ?? activeRmProduct.base_price ?? 0);
    const variantAdj = Number(variant?.price_adjustment ?? 0);
    const unitPrice = Math.max(0, baseUnit + variantAdj);
    const key = `${activeRmProduct.id}__${variant?.id || 'default'}`;

    setRmCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        const nextQty = Math.min(maxStock, existing.quantity + qty);
        if (existing.quantity + qty > maxStock) {
          toast.info(t(`Max stock reached (${maxStock}).`, `সর্বোচ্চ স্টক সীমা (${fmtNum(maxStock)})।`));
        }
        return prev.map((i) => (i.key === key ? { ...i, quantity: nextQty } : i));
      }
      return [
        ...prev,
        {
          key,
          productId: activeRmProduct.id,
          variantId: variant?.id,
          nameEn: activeRmProduct.name_en,
          nameBn: activeRmProduct.name_bn || activeRmProduct.name_en,
          size: variant?.size || 'Standard',
          color: variant?.color || 'Default',
          unitPrice,
          maxStock,
          quantity: Math.min(maxStock, qty),
        },
      ];
    });
    setSelectedRmQty('1');
  };

  const rmSubtotal = useMemo(
    () => rmCart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [rmCart]
  );

  const expressSurcharge = useMemo(() => {
    if (orderType === 'ready_made') return 0;
    const base = Math.max(0, Number(tailoringCharge) || 0);
    const pct = Math.max(0, Number(shopSettings?.expressMarkupPercent ?? 30)) / 100;
    const expressFlat =
      typeof shopSettings?.expressFee === 'number' && Number.isFinite(shopSettings.expressFee)
        ? Math.max(0, shopSettings.expressFee)
        : 250;
    const urgentFlat =
      typeof shopSettings?.urgentFee === 'number' && Number.isFinite(shopSettings.urgentFee)
        ? Math.max(0, shopSettings.urgentFee)
        : expressFlat * 2;
    if (urgency === 'express') {
      return Math.round(expressFlat + base * pct);
    }
    if (urgency === 'urgent') {
      return Math.round(urgentFlat + base * pct);
    }
    return 0;
  }, [orderType, urgency, tailoringCharge, shopSettings]);

  const itemsSubtotal = useMemo(() => {
    if (orderType === 'ready_made') {
      return rmSubtotal;
    }
    const base = Math.max(0, Number(tailoringCharge) || 0);
    const fab = orderType === 'fabric_and_tailoring' ? Math.max(0, Number(fabricCharge) || 0) : 0;
    return base + fab + expressSurcharge;
  }, [orderType, rmSubtotal, tailoringCharge, fabricCharge, expressSurcharge]);

  const deliveryDistrictForZone = useMemo(() => {
    if (deliveryZone === 'dhaka') return 'Dhaka';
    if (deliveryZone === 'outside') return 'Outside Dhaka & Chattogram';
    return 'Chattogram';
  }, [deliveryZone]);

  const deliveryFeeCalc = useMemo(() => {
    if (deliveryZone === 'pickup') {
      return {
        deliveryFee: 0,
        baseDeliveryFee: 0,
        waivedByFreeThreshold: false,
        freeDeliveryAbove: shopSettings?.freeDeliveryAbove ?? DELIVERY_FEE_CONFIG.freeDeliveryAbove,
      };
    }
    const res = calculateDeliveryCharge({
      district: deliveryDistrictForZone,
      subtotal: itemsSubtotal,
      orderType:
        orderType === 'ready_made'
          ? 'ready_made'
          : orderType === 'fabric_and_tailoring'
          ? 'tailoring_shop_fabric'
          : 'tailoring_own_fabric',
      settings: shopSettings,
    });
    return {
      deliveryFee: res.deliveryFee,
      baseDeliveryFee: res.baseDeliveryFee,
      waivedByFreeThreshold: res.waivedByFreeThreshold,
      freeDeliveryAbove: res.freeDeliveryAbove,
    };
  }, [deliveryZone, deliveryDistrictForZone, itemsSubtotal, orderType, shopSettings]);

  const effectiveDeliveryFee = deliveryFeeOverridden
    ? Math.max(0, Number(deliveryFeeOverrideInput) || 0)
    : deliveryFeeCalc.deliveryFee;

  const grandTotal = useMemo(() => {
    return itemsSubtotal + effectiveDeliveryFee;
  }, [itemsSubtotal, effectiveDeliveryFee]);

  const advanceNum = Math.min(grandTotal, Math.max(0, Number(advancePaid) || 0));
  const balanceDue = Math.max(0, grandTotal - advanceNum);

  const hasEnteredMeasurements = useMemo(
    () =>
      Object.values(measurements).some((v) => {
        const n = Number(v);
        return String(v || '').trim() !== '' && Number.isFinite(n) && n > 0;
      }),
    [measurements]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');

    if (cleanName.length < 2) {
      toast.error(t('Customer name must be at least 2 characters.', 'গ্রাহকের নাম কমপক্ষে ২ অক্ষরের হতে হবে।'));
      return;
    }
    const isValidBdMobile = /^(?:88)?01[3-9]\d{8}$/.test(phoneDigits);
    if (
      phoneDigits.length < 10 ||
      phoneDigits.length > 15 ||
      (phoneDigits.startsWith('01') && !isValidBdMobile)
    ) {
      toast.error(
        t('Please enter a valid mobile number (e.g. 017XXXXXXXX).', 'সঠিক মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)।')
      );
      return;
    }

    if (orderType === 'ready_made') {
      if (rmCart.length === 0) {
        toast.error(t('Please add at least one ready-made product to the order.', 'অন্তত একটি রেডিমেড পণ্য তালিকায় যোগ করুন।'));
        return;
      }
      setSubmitting(true);
      try {
        const res = await adminApi.createManualOrder({
          orderMode: 'ready_made',
          sourceChannel,
          customerName: cleanName,
          customerPhone: cleanPhone,
          address: customerAddress.trim() || shopSettings?.address || 'Walk-in Atelier Counter',
          district: deliveryDistrictForZone,
          deliveryZone,
          items: rmCart.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            size: i.size,
            color: i.color,
            quantity: i.quantity,
          })),
          deliveryCharge: effectiveDeliveryFee,
          deliveryFeeOverridden,
          deliveryFeeOverrideReason: deliveryFeeOverridden ? deliveryFeeOverrideReason.trim() : undefined,
          advancePaid: advanceNum,
          paymentMethod,
          notes: tailorNotes.trim(),
        });
        if (res?.order) {
          toast.success(
            t(
              `Ready-made order ${res.order.order_number || res.order.orderNumber} created!`,
              `রেডিমেড অর্ডার ${res.order.order_number || res.order.orderNumber} সফলভাবে তৈরি হয়েছে!`
            )
          );
          onOrderCreated(res.order);
          onClose();
        }
      } catch (err: any) {
        toast.error(err?.message || t('Failed to create ready-made order', 'রেডিমেড অর্ডার তৈরি করা যায়নি'));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Bespoke order validation
    if (!selectedGarmentId) {
      toast.error(t('Please select a garment.', 'একটি পোশাক নির্বাচন করুন।'));
      return;
    }
    if (orderType === 'fabric_and_tailoring' && !selectedFabricId) {
      toast.error(t('Please select a shop fabric.', 'দোকানের একটি কাপড় নির্বাচন করুন।'));
      return;
    }

    const numericMeasurements: Record<string, number> = {};
    Object.entries(measurements).forEach(([k, v]) => {
      const n = Number(v);
      if (String(v).trim() !== '' && Number.isFinite(n) && n > 0) {
        numericMeasurements[k] = n;
      }
    });

    setSubmitting(true);
    try {
      const res = await adminApi.createManualOrder({
        orderMode: 'bespoke',
        orderType,
        sourceChannel,
        customerName: cleanName,
        customerPhone: cleanPhone,
        address: customerAddress.trim() || shopSettings?.address || 'Walk-in Atelier Counter',
        district: deliveryDistrictForZone,
        deliveryZone,
        garmentId: selectedGarmentId,
        fabricSource: orderType === 'fabric_and_tailoring' ? 'shop_fabric' : 'own_fabric',
        fabricId: orderType === 'fabric_and_tailoring' ? selectedFabricId : undefined,
        fabricGaz: Math.max(0.5, Number(fabricLengthGaz) || 2.5),
        fabricColor: fabricColor.trim(),
        fabricNote: fabricType.trim(),
        measurements: numericMeasurements,
        saveMeasurementsToVault: saveToVault && Object.keys(numericMeasurements).length > 0,
        urgency,
        customStitchingPrice: Math.max(0, Number(tailoringCharge) || 0),
        fabricCharge: orderType === 'fabric_and_tailoring' ? Math.max(0, Number(fabricCharge) || 0) : 0,
        deliveryCharge: effectiveDeliveryFee,
        deliveryFeeOverridden,
        deliveryFeeOverrideReason: deliveryFeeOverridden ? deliveryFeeOverrideReason.trim() : undefined,
        advancePaid: advanceNum,
        paymentMethod,
        notes: tailorNotes.trim(),
        assignedTailor: assignedTailor || undefined,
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
        'Quickly record counter, phone, or WhatsApp orders with instant customer lookup & Vault prefill.',
        'দোকানের কাউন্টার, ফোন বা হোয়াটসঅ্যাপ অর্ডার দ্রুত এন্ট্রি করুন এবং সংরক্ষিত মাপ বসান।'
      )}
      bodyClassName="p-4 sm:p-5 overflow-y-auto max-h-[75vh]"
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
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFECE6] text-[#334155] text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {t('Cancel', 'বাতিল')}
            </button>
            <button
              type="submit"
              form="manual-order-form"
              disabled={submitting}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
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
                { id: 'ready_made', en: 'Ready-Made', bn: 'রেডিমেড', icon: Shirt },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = orderType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setOrderType(opt.id as any)}
                    className={`min-h-[44px] px-2 py-2 rounded-xl border font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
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
                { id: 'walk_in', en: 'Shop Counter', bn: 'কাউন্টার' },
                { id: 'phone', en: 'Phone Call', bn: 'ফোন কল' },
                { id: 'whatsapp', en: 'WhatsApp', bn: 'হোয়াটসঅ্যাপ' },
              ].map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setSourceChannel(ch.id as any)}
                  className={`min-h-[44px] px-2 py-2 rounded-xl border font-semibold cursor-pointer transition-colors ${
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
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5" />
              <span>{t('Customer Information', 'গ্রাহকের তথ্য')}</span>
            </span>
            {matchedCustomer && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <UserCheck className="w-3.5 h-3.5" />
                {matchedCustomer.isGuest
                  ? t('Previous Walk-in / Guest Found', 'পুরোনো ওয়াক-ইন গ্রাহক পাওয়া গেছে')
                  : t('Registered Customer Found', 'নিবন্ধিত গ্রাহক পাওয়া গেছে')}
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
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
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
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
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
                placeholder={t(
                  'House, Road, Area (leave blank for Counter Pickup)',
                  'বাসা, রোড, এলাকা (দোকান থেকে নিলে খালি রাখুন)'
                )}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
            </div>
          </div>

          {savedProfiles.length > 0 && orderType !== 'ready_made' && (
            <div className="pt-2.5 border-t border-[#DCE0E6] space-y-1.5">
              <span className="text-[11px] font-semibold text-[#475569] block">
                {t('Prefill from Measurement Vault (1-tap):', 'সংরক্ষিত মাপের ভল্ট থেকে ১-ট্যাপে বসান:')}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {savedProfiles.map((p: any, idx: number) => (
                  <button
                    key={p.id || idx}
                    type="button"
                    onClick={() => applySavedProfile(p)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#1E293B] hover:text-white border border-[#C5CBD4] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{p.profileName || p.garmentName || `Profile ${idx + 1}`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Ready-Made Catalog Picker OR Bespoke Garment/Fabric Section */}
        {orderType === 'ready_made' ? (
          <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-3">
            <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <Package className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Select Ready-Made Products from Stock', 'স্টক থেকে রেডিমেড পণ্য নির্বাচন করুন')}</span>
            </div>

            {rmLoading ? (
              <div className="py-4 text-center text-[#475569] flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('Loading products...', 'পণ্য লোড হচ্ছে...')}</span>
              </div>
            ) : rmProducts.length === 0 ? (
              <p className="text-xs text-[#475569]">
                {t('No active ready-made products found in catalog.', 'ক্যাটালগে কোনো সক্রিয় রেডিমেড পণ্য পাওয়া যায়নি।')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block font-semibold text-[#334155] mb-1">
                    {t('Product', 'পণ্য')}
                  </label>
                  <select
                    value={selectedRmProductId}
                    onChange={(e) => handleRmProductSelect(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-xs text-[#0F172A]"
                  >
                    {rmProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isBn ? p.name_bn || p.name_en : p.name_en} ({fmtMoney(Number(p.sale_price ?? p.base_price ?? 0))})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-semibold text-[#334155] mb-1">
                    {t('Size / Color', 'সাইজ ও রঙ')}
                  </label>
                  <select
                    value={selectedRmVariantId}
                    onChange={(e) => setSelectedRmVariantId(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-xs text-[#0F172A]"
                  >
                    {activeRmVariants.length === 0 ? (
                      <option value="">{t('Standard', 'স্ট্যান্ডার্ড')}</option>
                    ) : (
                      activeRmVariants.map((v: any) => (
                        <option key={v.id} value={v.id} disabled={(v.stock_quantity ?? 0) <= 0}>
                          {v.size || 'Std'} · {v.color || 'Default'} ({t('Stock', 'স্টক')}: {fmtNum(v.stock_quantity ?? 0)})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="sm:col-span-3 flex items-end gap-2">
                  <div className="w-16 shrink-0">
                    <label className="block font-semibold text-[#334155] mb-1">
                      {t('Qty', 'সংখ্যা')}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      value={selectedRmQty}
                      onChange={(e) => setSelectedRmQty(e.target.value)}
                      className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-xs text-[#0F172A]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddRmItem}
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('Add', 'যোগ')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Selected Ready-Made Cart Items */}
            {rmCart.length > 0 && (
              <div className="divide-y divide-[#DCE0E6] bg-white rounded-xl border border-[#DCE0E6]">
                {rmCart.map((item) => (
                  <div key={item.key} className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0F172A] truncate">
                        {isBn ? item.nameBn : item.nameEn}
                      </div>
                      <div className="text-[11px] text-[#475569] tabular-nums">
                        {item.size} · {item.color} · {fmtMoney(item.unitPrice)} × {fmtNum(item.quantity)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                        {fmtMoney(item.unitPrice * item.quantity)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRmCart((prev) => prev.filter((i) => i.key !== item.key))}
                        aria-label={t('Remove item', 'আইটেম সরান')}
                        className="min-h-[40px] min-w-[40px] rounded-lg text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Bespoke Garment, Fabric & Urgency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Select Garment', 'পোশাক নির্বাচন করুন')}
                </label>
                <select
                  value={selectedGarmentId}
                  onChange={(e) => handleGarmentChange(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                >
                  {garments.map((g) => (
                    <option key={g.id} value={g.id}>
                      {isBn ? g.nameBn || g.nameEn : g.nameEn} ({fmtMoney(g.basePrice)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#334155] mb-1">
                  {t('Turnaround Speed', 'ডেলিভারির গতি')}
                </label>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as any)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                >
                  <option value="standard">
                    {t(
                      `Standard (${shopSettings?.standardDays ?? 4} days)`,
                      `সাধারণ (${fmtNum(shopSettings?.standardDays ?? 4)} দিন)`
                    )}
                  </option>
                  <option value="express">
                    {t(
                      `Express (${shopSettings?.expressDays ?? 2} days)`,
                      `এক্সপ্রেস (${fmtNum(shopSettings?.expressDays ?? 2)} দিন)`
                    )}
                  </option>
                  <option value="urgent">
                    {t(
                      `Urgent (${shopSettings?.urgentDays ?? 1} day)`,
                      `আর্জেন্ট (${fmtNum(shopSettings?.urgentDays ?? 1)} দিন)`
                    )}
                  </option>
                </select>
              </div>

              {orderType === 'fabric_and_tailoring' && (
                <div>
                  <label className="block font-semibold text-[#334155] mb-1">
                    {t('Shop Fabric *', 'দোকানের কাপড় *')}
                  </label>
                  <select
                    required
                    value={selectedFabricId}
                    onChange={(e) => handleFabricChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
                  >
                    <option value="">{t('-- Select Fabric --', '-- কাপড় বাছুন --')}</option>
                    {fabrics.map((f) => (
                      <option key={f.id} value={f.id} disabled={typeof f.stockGaz === 'number' && f.stockGaz <= 0}>
                        {isBn ? f.nameBn || f.nameEn : f.nameEn} ({fmtMoney(f.pricePerGaz || 0)}/{t('gaz', 'গজ')}
                        {typeof f.stockGaz === 'number' ? ` · ${t('Stock', 'স্টক')}: ${fmtNum(f.stockGaz)}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A]"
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
                    onChange={(e) => handleGazChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A]"
                  />
                </div>
              </div>
            </div>

            {/* Measurements (Bespoke Orders) */}
            <div className="p-3.5 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                  <Ruler className="w-3.5 h-3.5" />
                  <span>{t('Quick Measurements (Inches)', 'দ্রুত মাপ এন্ট্রি (ইঞ্চি)')}</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#334155] cursor-pointer select-none min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={saveToVault}
                    onChange={(e) => setSaveToVault(e.target.checked)}
                    disabled={!hasEnteredMeasurements}
                    className="w-4 h-4 accent-[#1E293B] rounded cursor-pointer"
                  />
                  <span>{t('Save to Measurement Vault', 'মাপের ভল্টে সেভ করুন')}</span>
                </label>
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
                      className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Pricing, Payment & Tailor Assignment */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {orderType !== 'ready_made' && (
            <div>
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Stitching Charge (৳)', 'সেলাই চার্জ (৳)')}
              </label>
              <input
                type="number"
                min="0"
                value={tailoringCharge}
                onChange={(e) => setTailoringCharge(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A]"
              />
            </div>
          )}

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
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A]"
              />
            </div>
          )}

          <div className="col-span-2">
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Delivery Zone (Auto Fee)', 'ডেলিভারি জোন (স্বয়ংক্রিয় ফি)')}
            </label>
            <select
              value={deliveryZone}
              onChange={(e) => {
                const nextZone = e.target.value as 'chattogram' | 'dhaka' | 'outside' | 'pickup';
                setDeliveryZone(nextZone);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs font-semibold text-[#0F172A]"
            >
              <option value="chattogram">
                {t(
                  `Chattogram District (${fmtMoney(shopSettings?.chattogramCityDeliveryFee ?? DELIVERY_FEE_CONFIG.chattogramLocalFee)})`,
                  `চট্টগ্রাম জেলা (${fmtMoney(shopSettings?.chattogramCityDeliveryFee ?? DELIVERY_FEE_CONFIG.chattogramLocalFee)})`
                )}
              </option>
              <option value="dhaka">
                {t(
                  `Dhaka (${fmtMoney(shopSettings?.dhakaDeliveryFee ?? DELIVERY_FEE_CONFIG.dhakaFee)})`,
                  `ঢাকা (${fmtMoney(shopSettings?.dhakaDeliveryFee ?? DELIVERY_FEE_CONFIG.dhakaFee)})`
                )}
              </option>
              <option value="outside">
                {t(
                  `Outside Dhaka & Chattogram (${fmtMoney(shopSettings?.nationwideCourierFee ?? DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee)})`,
                  `ঢাকা ও চট্টগ্রামের বাইরে (${fmtMoney(shopSettings?.nationwideCourierFee ?? DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee)})`
                )}
              </option>
              <option value="pickup">
                {t('Shop Counter Pickup (৳0)', 'দোকান থেকে পিকআপ (৳০)')}
              </option>
            </select>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-semibold text-[#0F172A]">
                {t('Delivery Fee:', 'ডেলিভারি ফি:')}{' '}
                <strong className={effectiveDeliveryFee === 0 ? 'text-emerald-700' : 'text-[#0F172A]'}>
                  {fmtMoney(effectiveDeliveryFee)}
                </strong>
                {!deliveryFeeOverridden && deliveryFeeCalc.waivedByFreeThreshold && (
                  <span className="ml-1.5 font-sans text-emerald-700">
                    ({t(
                      `Free on ${fmtMoney(deliveryFeeCalc.freeDeliveryAbove || 3000)}+`,
                      `${fmtMoney(deliveryFeeCalc.freeDeliveryAbove || 3000)}+ অর্ডারে ফ্রি`
                    )})
                  </span>
                )}
                {deliveryFeeOverridden && (
                  <span className="ml-1.5 font-sans text-amber-800 font-bold">
                    ({t('Manual Override', 'ম্যানুয়াল ওভাররাইড')})
                  </span>
                )}
              </span>

              <label className="inline-flex items-center gap-1.5 text-[#334155] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryFeeOverridden}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDeliveryFeeOverridden(checked);
                    if (checked) {
                      setDeliveryFeeOverrideInput(String(deliveryFeeCalc.deliveryFee));
                    }
                  }}
                  className="accent-[#1E293B]"
                />
                <span>{t('Override fee', 'ফি পরিবর্তন')}</span>
              </label>
            </div>

            {deliveryFeeOverridden && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                <div>
                  <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                    {t('Override Delivery Fee (৳)', 'কাস্টম ডেলিভারি ফি (৳)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={deliveryFeeOverrideInput}
                    onChange={(e) => setDeliveryFeeOverrideInput(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 font-mono text-xs text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-amber-950 mb-1">
                    {t('Override Reason', 'পরিবর্তনের কারণ')}
                  </label>
                  <input
                    type="text"
                    value={deliveryFeeOverrideReason}
                    onChange={(e) => setDeliveryFeeOverrideReason(e.target.value)}
                    placeholder={t('e.g., VIP waived fee', 'যেমন: ভিআইপি ছাড়')}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs text-[#0F172A]"
                  />
                </div>
              </div>
            )}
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
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] font-mono text-sm sm:text-xs text-[#0F172A]"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#334155] mb-1">
              {t('Payment Method', 'পেমেন্ট মাধ্যম')}
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A]"
            >
              <option value="cash">{t('Cash at Counter', 'কাউন্টারে নগদ')}</option>
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="cod">{t('Cash on Delivery', 'ক্যাশ অন ডেলিভারি')}</option>
            </select>
          </div>

          {orderType !== 'ready_made' && tailors.length > 0 && (
            <div className="col-span-2">
              <label className="block font-semibold text-[#334155] mb-1">
                {t('Assign Tailor Immediately (Optional)', 'সরাসরি কারিগর নির্ধারণ (ঐচ্ছিক)')}
              </label>
              <select
                value={assignedTailor}
                onChange={(e) => setAssignedTailor(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A]"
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
            placeholder={t(
              'Collar style, fitting preference, pocket details...',
              'কলার ডিজাইন, ফিটিং পছন্দ, পকেটের বিবরণ...'
            )}
            className="w-full p-3 rounded-xl bg-white border border-[#C5CBD4] text-sm sm:text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
          />
        </div>
      </form>
    </ModalShell>
  );
};
