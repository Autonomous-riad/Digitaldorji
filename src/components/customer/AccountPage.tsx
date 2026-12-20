import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { authApi, customerApi } from '../../services/api';
import { formatBDT } from '../../utils/currency';
import { normalizeCanonicalStage, getStageMeta } from '../../utils/orderStageMeta';
import { evaluateCustomerCancelEligibility } from '../../utils/orderCancelRules';
import { BANGLADESH_64_DISTRICTS } from '../../data/bangladeshGeo';
import {
  validateDistrictAndThana,
  formatDistrictThanaLabel,
} from '../../utils/bangladeshGeoResolver';
import { OptimizedImage } from '../common/OptimizedImage';
import { ModalShell } from '../common/ModalShell';
import { NumericInput } from '../common/NumericInput';
import { CancelOrderModal } from '../common/CancelOrderModal';
import { toast } from 'sonner';
import { 
  User, 
  ShoppingBag, 
  Ruler, 
  MapPin, 
  LogOut, 
  Plus, 
  CheckCircle2, 
  Clock, 
  Trash2, 
  ShieldCheck, 
  Truck,
  ArrowRight,
  Package,
  Phone,
  Mail,
  Home,
  Scissors,
  Layers,
  Shirt,
  CreditCard,
  RefreshCw,
  AlertCircle,
  XCircle,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  MessageCircle
} from 'lucide-react';

export const AccountPage: React.FC = () => {
  const { user, logout, updateProfile } = useAuth();
  const { currentPath, navigate } = useRouter();
  const { lang, t, shopSettings, setActiveStep, updateFabricDetails, updatePickupAddress, loadSavedProfile } = useTailor();

  const resolveTabFromUrl = (): 'orders' | 'measurements' | 'addresses' | 'profile' => {
    if (typeof window === 'undefined') return 'orders';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'measurements' || tabParam === 'addresses' || tabParam === 'profile') {
      return tabParam;
    }
    return 'orders';
  };

  const [activeTab, setActiveTab] = useState<'orders' | 'measurements' | 'addresses' | 'profile'>(resolveTabFromUrl);
  const [orderDivisionFilter, setOrderDivisionFilter] = useState<'all' | 'combined_order' | 'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made'>('all');
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<any>(null);

  // Profile Edit State
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  // Delete Account State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState('');
  const [blockingActiveOrders, setBlockingActiveOrders] = useState<Array<{ orderNumber: string; stage: string }>>([]);

  // Cancel Order Modal State
  const [cancelTargetOrder, setCancelTargetOrder] = useState<any | null>(null);

  // Delete Confirmation Modal (for addresses & measurements — never window.confirm)
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    type: 'address' | 'measurement';
    id: string;
    label: string;
  } | null>(null);

  // Saved Addresses State
  const [addresses, setAddresses] = useState<any[]>([]);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    district: 'Chattogram',
    thana: '',
    area: '',
    street: '',
    landmark: '',
    is_default: true,
  });

  // New Measurement Profile Modal State
  const [showMeasurementModal, setShowMeasurementModal] = useState(false);
  const [savingMeasurement, setSavingMeasurement] = useState(false);
  const [newProfileForm, setNewProfileForm] = useState({
    profileName: 'My Regular Fit',
    personName: user?.name || '',
    gender: (user?.gender || 'men') as 'men' | 'women',
    garmentName: 'Panjabi / Shirt',
    chest: 40,
    length: 42,
    shoulder: 17.5,
    sleeve: 24.5,
    waist: 36,
    neck: 16
  });

  const isOtpOnlyAccount = Boolean(
    user?.id?.startsWith('usr-otp-') && user?.email?.toLowerCase().endsWith('@digitaldorji.client')
  );

  const selectedDistrictObj =
    BANGLADESH_64_DISTRICTS.find(
      (d) => d.nameEn.toLowerCase() === (newAddress.district || '').toLowerCase()
    ) || BANGLADESH_64_DISTRICTS.find((d) => d.id === 'chattogram');
  const availableThanas = selectedDistrictObj?.thanas || [];

  const liveHotline =
    shopSettings?.hotline?.trim() ||
    shopSettings?.whatsappNumber?.trim() ||
    '+880 1700-824567';
  const liveWhatsapp = shopSettings?.whatsappNumber?.trim() || liveHotline;
  const liveWhatsappDigits = liveWhatsapp.replace(/\D/g, '');
  const liveWhatsappUrl = `https://wa.me/${
    liveWhatsappDigits.startsWith('01') ? '88' + liveWhatsappDigits : liveWhatsappDigits
  }`;

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await customerApi.getDashboard();
      setDashboardData(res);
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
    } catch (err) {
      console.warn('Customer data load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    setActiveTab(resolveTabFromUrl());
  }, [currentPath]);

  // Live SSE real-time order update synchronization
  useEffect(() => {
    const handleLiveOrderUpdate = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;
      const incomingId = detail.orderId || detail.order?.id;
      const incomingNum = detail.orderNumber || detail.order?.orderNumber;
      const nextStage = normalizeCanonicalStage(detail.stage || detail.order?.currentStage);

      let matchedExisting = false;
      setDashboardData((prev: any) => {
        if (!prev || !Array.isArray(prev.recentOrders)) return prev;
        const updatedOrders = prev.recentOrders.map((ord: any) => {
          const isMatch =
            (incomingId && ord.id === incomingId) ||
            (incomingNum && ord.orderNumber === incomingNum);
          if (!isMatch) return ord;
          matchedExisting = true;
          return {
            ...ord,
            ...(detail.order ? { paymentStatus: detail.order.paymentStatus ?? ord.paymentStatus } : {}),
            currentStage: nextStage,
          };
        });
        if (!matchedExisting) return prev;
        const activeCount = updatedOrders.filter((o: any) => {
          const st = normalizeCanonicalStage(o.currentStage);
          return st !== 'delivered' && st !== 'cancelled';
        }).length;
        return {
          ...prev,
          recentOrders: updatedOrders,
          stats: {
            ...(prev.stats || {}),
            activeOrders: activeCount,
            activeOrdersCount: activeCount,
          },
        };
      });
    };

    window.addEventListener('digitaldorji:order_updated', handleLiveOrderUpdate);
    return () => window.removeEventListener('digitaldorji:order_updated', handleLiveOrderUpdate);
  }, []);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setEmail(user.email || '');
      setNewProfileForm(prev => ({ ...prev, personName: user.name || prev.personName }));
    }
  }, [user]);

  const handleStartService = (division: 'own_fabric' | 'shop_fabric' | 'ready_made') => {
    if (division === 'own_fabric') {
      updateFabricDetails({ fabricSource: 'customer_provided' });
      setActiveStep('catalog');
      navigate('/catalog');
    } else if (division === 'shop_fabric') {
      updateFabricDetails({ fabricSource: 'shop_fabric' });
      setActiveStep('fabric_catalog');
      navigate('/fabric-catalog');
    } else {
      navigate('/ready-made');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess(false);
    setSavingProfile(true);
    try {
      if (updateProfile) {
        const payload: { name: string; phone: string; email?: string } = {
          name: name.trim(),
          phone: phone.trim(),
        };
        if (email.trim() && email.trim().toLowerCase() !== (user?.email || '').toLowerCase()) {
          payload.email = email.trim();
        }
        await updateProfile(payload);
      }
      setProfileSuccess(true);
      toast.success(t('Profile updated successfully', 'প্রোফাইল তথ্য সফলভাবে হালনাগাদ হয়েছে'));
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (err: any) {
      const msg = err?.message || t('Failed to update profile', 'প্রোফাইল আপডেট ব্যর্থ হয়েছে');
      setProfileError(msg);
      toast.error(msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError(t('Please enter your current password.', 'অনুগ্রহ করে আপনার বর্তমান পাসওয়ার্ড দিন।'));
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError(t('New password must be at least 6 characters long.', 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t('New passwords do not match.', 'নতুন পাসওয়ার্ড দুটি মিলছে না।'));
      return;
    }

    setSavingPassword(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess(true);
      toast.success(t('Password updated successfully', 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে'));
      setTimeout(() => setPasswordSuccess(false), 3500);
    } catch (err: any) {
      const msg = err?.message || t('Failed to change password', 'পাসওয়ার্ড পরিবর্তন করা যায়নি');
      setPasswordError(msg);
      toast.error(msg);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteAccountError('');
    setBlockingActiveOrders([]);

    if (isOtpOnlyAccount) {
      if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
        setDeleteAccountError(
          t('Please type DELETE to confirm permanent account deletion.', 'স্থায়ীভাবে অ্যাকাউন্ট মুছতে DELETE লিখুন।')
        );
        return;
      }
    } else if (!deletePassword) {
      setDeleteAccountError(
        t('Please enter your current password to confirm.', 'নিশ্চিত করতে আপনার বর্তমান পাসওয়ার্ড দিন।')
      );
      return;
    }

    setDeletingAccount(true);
    try {
      await authApi.deleteAccount(
        isOtpOnlyAccount ? { confirmText: deleteConfirmText.trim() } : { password: deletePassword }
      );
      setDeleteModalOpen(false);
      await logout();
      toast.success(
        t('Your account has been permanently deleted.', 'আপনার অ্যাকাউন্ট স্থায়ীভাবে মুছে ফেলা হয়েছে।')
      );
      navigate('/', { replace: true });
    } catch (err: any) {
      if (err?.code === 'ACTIVE_ORDERS_EXIST' && Array.isArray(err?.data?.activeOrders)) {
        setBlockingActiveOrders(err.data.activeOrders);
      }
      setDeleteAccountError(
        err?.message || t('Could not delete your account right now.', 'এই মুহূর্তে অ্যাকাউন্ট মুছে ফেলা যায়নি।')
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleConfirmCancelOrder = async (reason: string) => {
    if (!cancelTargetOrder) return;
    const res = await customerApi.cancelOrder(
      cancelTargetOrder.id || cancelTargetOrder.orderNumber,
      reason
    );
    toast.success(
      res.refundRequired
        ? t(
            'Order cancelled. Our team will process your online payment refund within 3–5 business days.',
            'অর্ডার বাতিল হয়েছে। ৩–৫ কর্মদিবসের মধ্যে আপনার অনলাইন পেমেন্ট রিফান্ড করা হবে।'
          )
        : t('Order cancelled successfully.', 'অর্ডার সফলভাবে বাতিল করা হয়েছে।')
    );
    await loadData();
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const geoCheck = validateDistrictAndThana({
      district: newAddress.district,
      thana: newAddress.thana,
    });
    if (!geoCheck.ok || !geoCheck.district || !geoCheck.thana) {
      toast.error(
        t(
          geoCheck.errorEn || 'Please select both District and Thana / Upazila from the list.',
          geoCheck.errorBn || 'অনুগ্রহ করে তালিকা থেকে জেলা ও থানা / উপজেলা নির্বাচন করুন।'
        )
      );
      return;
    }
    setSavingAddress(true);
    try {
      const res = await customerApi.addAddress({
        ...newAddress,
        district: geoCheck.district.nameEn,
        thana: geoCheck.thana.nameEn,
      });
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
      setShowAddressModal(false);
      setNewAddress({
        label: 'Home',
        district: 'Chattogram',
        thana: '',
        area: '',
        street: '',
        landmark: '',
        is_default: false,
      });
      toast.success(t('Address saved successfully', 'নতুন ঠিকানা সংরক্ষিত হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || t('Failed to save address', 'ঠিকানা সেভ করা যায়নি'));
    } finally {
      setSavingAddress(false);
    }
  };

  const handleSetDefaultAddress = async (id: string) => {
    try {
      const res = await customerApi.setDefaultAddress(id);
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
      toast.success(t('Default address updated', 'ডিফল্ট ঠিকানা আপডেট হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Failed to update default address');
    }
  };

  const handleDeleteAddress = async (id: string) => {
    try {
      const res = await customerApi.deleteAddress(id);
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
      toast.success(t('Address deleted', 'ঠিকানা মুছে ফেলা হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete address');
    }
  };

  const handleUseAddressForOrder = (addr: any) => {
    const geoCheck = validateDistrictAndThana({
      district: addr.district,
      thana: addr.thana || addr.area,
    });
    const matchedDistrict =
      geoCheck.district ||
      BANGLADESH_64_DISTRICTS.find(
        (d) =>
          d.id.toLowerCase() === String(addr.district || '').toLowerCase() ||
          d.nameEn.toLowerCase() === String(addr.district || '').toLowerCase()
      );
    updatePickupAddress({
      fullName: user?.name || '',
      phone: user?.phone || '',
      division: matchedDistrict?.divisionEn || addr.district || 'Chattogram',
      district: matchedDistrict?.id || 'chattogram',
      thana: geoCheck.ok && geoCheck.thana ? geoCheck.thana.id : '',
      area: addr.area || geoCheck.thana?.nameEn || '',
      streetAddress: addr.street || '',
      landmark: addr.landmark || '',
    });
    toast.success(
      t(
        `Selected "${addr.label}" for your next order`,
        `"${addr.label}" ঠিকানাটি অর্ডারের জন্য নির্বাচন করা হয়েছে`
      )
    );
    setActiveStep('catalog');
    navigate('/catalog');
  };

  const handleSaveNewMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeasurement(true);
    try {
      await customerApi.saveMeasurement({
        profileName: newProfileForm.profileName,
        personName: newProfileForm.personName || user?.name || 'Self',
        gender: newProfileForm.gender,
        garmentId: 'panjabi',
        garmentName: newProfileForm.garmentName,
        measurements: {
          chest: Number(newProfileForm.chest),
          length: Number(newProfileForm.length),
          shoulder: Number(newProfileForm.shoulder),
          sleeve: Number(newProfileForm.sleeve),
          waist: Number(newProfileForm.waist),
          neck: Number(newProfileForm.neck)
        }
      });
      setShowMeasurementModal(false);
      toast.success(t('Measurement profile saved!', 'আপনার মাপ সফলভাবে সংরক্ষিত হয়েছে!'));
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to save measurement profile');
    } finally {
      setSavingMeasurement(false);
    }
  };

  const handleDeleteMeasurement = async (id: string) => {
    try {
      await customerApi.deleteMeasurement(id);
      toast.success(t('Measurement profile removed', 'মাপের প্রোফাইল মুছে ফেলা হয়েছে'));
      loadData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete measurement');
    }
  };

  const handleConfirmPendingDelete = async () => {
    if (!pendingDeleteItem) return;
    const target = pendingDeleteItem;
    setPendingDeleteItem(null);
    if (target.type === 'address') {
      await handleDeleteAddress(target.id);
    } else {
      await handleDeleteMeasurement(target.id);
    }
  };

  const allOrders: any[] = dashboardData?.recentOrders || [];
  const filteredOrders = orderDivisionFilter === 'all'
    ? allOrders
    : allOrders.filter(o => o.orderType === orderDivisionFilter);
  const measurementProfiles: any[] = dashboardData?.measurementProfiles || [];
  const stats = dashboardData?.stats || {};

  const getStageStepper = (ord: any) => {
    if (ord.orderType === 'ready_made') {
      const rmStages = [
        { key: 'fabric_received_at_shop', labelBn: 'কনফার্মড', labelEn: 'Confirmed' },
        { key: 'quality_and_ironing', labelBn: 'প্যাকিং ও কিউসি', labelEn: 'Packing & QC' },
        { key: 'out_for_delivery', labelBn: 'কুরিয়ারে প্রেরিত', labelEn: 'Dispatched' },
        { key: 'delivered', labelBn: 'ডেলিভার্ড', labelEn: 'Delivered' },
      ];
      const canonical = normalizeCanonicalStage(ord.currentStage);
      if (canonical === 'cancelled') {
        return { stages: rmStages, currentIdx: -1, isCancelled: true };
      }
      const idx = rmStages.findIndex(s => s.key === canonical);
      return { stages: rmStages, currentIdx: idx === -1 ? 0 : idx, isCancelled: false };
    }
    const bespokeStages = [
      ...(ord.orderType === 'custom_own_fabric'
        ? [{ key: 'pickup_scheduled', labelBn: 'কাপড় পিকআপ', labelEn: 'Fabric Pickup' }]
        : []),
      { key: 'fabric_received_at_shop', labelBn: 'কারখানায় প্রাপ্ত', labelEn: 'At Atelier' },
      { key: 'cutting_in_progress', labelBn: 'কাটিং', labelEn: 'Cutting' },
      { key: 'stitching_in_progress', labelBn: 'সেলাই', labelEn: 'Stitching' },
      { key: 'quality_and_ironing', labelBn: 'আয়রন ও কিউসি', labelEn: 'QC & Iron' },
      { key: 'out_for_delivery', labelBn: 'ডেলিভারিতে', labelEn: 'On the Way' },
      { key: 'delivered', labelBn: 'ডেলিভার্ড', labelEn: 'Delivered' },
    ];
    const canonical = normalizeCanonicalStage(ord.currentStage);
    if (canonical === 'cancelled') {
      return { stages: bespokeStages, currentIdx: -1, isCancelled: true };
    }
    const mappedKey = canonical === 'deliveryman_enroute_pickup' ? 'pickup_scheduled' : canonical;
    const idx = bespokeStages.findIndex(s => s.key === mappedKey);
    return { stages: bespokeStages, currentIdx: idx === -1 ? 0 : idx, isCancelled: false };
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-10 space-y-7">
      {/* Top Banner with Unified Customer Account Overview */}
      <div className="bg-purple-950 rounded-3xl p-6 sm:p-8 text-cream-50 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 shadow-xl relative overflow-hidden border border-purple-900">
        <div className="flex items-center gap-4 z-10">
          <div className="w-16 h-16 rounded-2xl bg-cream-50 text-[#0F172A] flex items-center justify-center font-bold text-2xl shadow-md border-2 border-cream-300 shrink-0">
            {user?.name ? user.name[0].toUpperCase() : 'C'}
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-white">{user?.name || 'Customer'}</h1>
            <p className="text-xs text-slate-200 mt-1 flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-slate-200" /> {user?.phone || 'No Phone'}</span>
              {user?.email && <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5 text-slate-200" /> {user.email}</span>}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 z-10">
          <button
            onClick={loadData}
            className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-xl text-xs flex items-center gap-1.5 border border-slate-600 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
          <button
            onClick={logout}
            className="px-4 py-2.5 bg-rose-900/80 hover:bg-rose-800 text-white font-semibold rounded-xl text-xs flex items-center gap-1.5 border border-rose-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-white" />
            <span>{t('Sign Out', 'লগআউট')}</span>
          </button>
        </div>
      </div>

      {/* Unified Account Summary & Payment Ledger KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-cream-50 p-4 rounded-2xl border border-cream-300 shadow-2xs">
          <span className="text-xs font-semibold text-purple-950/70 block">{t('Total Orders (All 3 Services)', 'মোট অর্ডার (৩ বিভাগ)')}</span>
          <span className="text-2xl font-bold font-mono text-purple-950 mt-1 block">{stats.totalOrders || 0}</span>
          <span className="text-[11px] text-emerald-800 font-semibold">{stats.activeOrders || 0} {t('active in progress', 'টি চলমান')}</span>
        </div>

        <div className="bg-cream-50 p-4 rounded-2xl border border-cream-300 shadow-2xs">
          <span className="text-xs font-semibold text-purple-950/70 block">{t('Total Billed Amount', 'মোট অর্ডারের বিল')}</span>
          <span className="text-2xl font-bold font-mono text-purple-950 mt-1 block">{formatBDT(stats.totalSpent || 0)}</span>
          <span className="text-[11px] text-purple-950/70 font-medium">{t('Paid:', 'পরিশোধিত:')} {formatBDT(stats.totalPaid || 0)}</span>
        </div>

        <div className="bg-cream-50 p-4 rounded-2xl border border-cream-300 shadow-2xs">
          <span className="text-xs font-semibold text-purple-950/70 block">{t('Due Balance (COD / Advance)', 'বকেয়া বিল (ডেলিভারিতে দেয়)')}</span>
          <span className="text-2xl font-bold font-mono text-purple-950 mt-1 block">{formatBDT(stats.totalDue || 0)}</span>
          <span className="text-[11px] text-purple-950/70 font-medium">{t('Payable on delivery', 'ডেলিভারির সময় পরিশোধযোগ্য')}</span>
        </div>

        <div className="bg-cream-50 p-4 rounded-2xl border border-cream-300 shadow-2xs">
          <span className="text-xs font-semibold text-purple-950/70 block">{t('Saved Sizes & Addresses', 'সংরক্ষিত মাপ ও ঠিকানা')}</span>
          <span className="text-2xl font-bold font-mono text-purple-950 mt-1 block">
            {measurementProfiles.length} {t('Sizes', 'টি মাপ')} • {addresses.length} {t('Addr', 'টি ঠিকানা')}
          </span>
          <span className="text-[11px] text-purple-950/70 font-medium">{t('Ready for faster checkout', 'দ্রুত চেকআউটের জন্য প্রস্তুত')}</span>
        </div>
      </div>

      {/* Account Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-cream-300 pb-2 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('orders')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap min-h-[42px] shrink-0 ${
            activeTab === 'orders'
              ? 'bg-purple-950 text-cream-50 shadow-xs'
              : 'text-purple-950 hover:bg-cream-200'
          }`}
        >
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <span>{t('Orders, Payments & Live Status', 'অর্ডার, পেমেন্ট ও লাইভ স্ট্যাটাস')} ({allOrders.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('measurements')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap min-h-[42px] shrink-0 ${
            activeTab === 'measurements'
              ? 'bg-purple-950 text-cream-50 shadow-xs'
              : 'text-purple-950 hover:bg-cream-200'
          }`}
        >
          <Ruler className="w-4 h-4 shrink-0" />
          <span>{t('Saved Measurements', 'নিজের মাপ সংরক্ষণ')} ({measurementProfiles.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('addresses')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap min-h-[42px] shrink-0 ${
            activeTab === 'addresses'
              ? 'bg-purple-950 text-cream-50 shadow-xs'
              : 'text-purple-950 hover:bg-cream-200'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span>{t('Saved Addresses', 'একাধিক ঠিকানা সংরক্ষণ')} ({addresses.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('profile')}
          className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap min-h-[42px] shrink-0 ${
            activeTab === 'profile'
              ? 'bg-purple-950 text-cream-50 shadow-xs'
              : 'text-purple-950 hover:bg-cream-200'
          }`}
        >
          <User className="w-4 h-4 shrink-0" />
          <span>{t('Account Profile', 'প্রোফাইল বিবরণ')}</span>
        </button>
      </div>

      {/* TAB 1: ORDERS, PAYMENTS & LIVE STATUS */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-purple-950 font-serif-title flex items-center gap-2">
              <Package className="w-5 h-5 text-purple-950 shrink-0" />
              <span>{t('All Orders, Payment Ledger & Live Tracking', 'সকল অর্ডার, পেমেন্ট হিসাব ও লাইভ স্ট্যাটাস')}</span>
            </h2>

            {/* Division Filter Pills - Horizontal scroll on mobile */}
            <div className="flex items-center gap-1.5 bg-cream-100 p-1 rounded-xl border border-cream-300 text-xs overflow-x-auto no-scrollbar">
              {[
                { id: 'all', labelEn: 'All Services', labelBn: 'সব সার্ভিস' },
                { id: 'combined_order', labelEn: 'Combined', labelBn: 'একীভূত অর্ডার' },
                { id: 'custom_own_fabric', labelEn: 'Own Fabric', labelBn: 'নিজের কাপড়' },
                { id: 'fabric_and_tailoring', labelEn: 'Shop Fabric + Tailor', labelBn: 'দোকানের কাপড় + সেলাই' },
                { id: 'ready_made', labelEn: 'Ready-Made', labelBn: 'রেডিমেড পোশাক' },
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOrderDivisionFilter(tab.id as any)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                    orderDivisionFilter === tab.id
                      ? 'bg-purple-950 text-white shadow-2xs'
                      : 'text-purple-950/70 hover:text-purple-950'
                  }`}
                >
                  {t(tab.labelEn, tab.labelBn)}
                </button>
              ))}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-cream-50 rounded-3xl border border-dashed border-cream-300 p-8 sm:p-10 text-center space-y-4">
              <ShoppingBag className="w-10 h-10 text-purple-950/50 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-purple-950">
                  {t('No orders in this category yet', 'এই বিভাগে এখনো কোনো অর্ডার নেই')}
                </h3>
                <p className="text-xs text-purple-950/70 max-w-md mx-auto">
                  {t(
                    'Start your first order below — choose custom tailoring with your own fabric, pick shop fabrics with stitching, or browse ready-made outfits.',
                    'নিচের যেকোনো একটি সেবা বেছে নিয়ে আপনার প্রথম অর্ডার শুরু করুন।'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleStartService('own_fabric')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Scissors className="w-4 h-4" />
                  <span>{t('Custom Tailoring', 'কাস্টম সেলাই')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartService('shop_fabric')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-purple-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Layers className="w-4 h-4" />
                  <span>{t('Shop Fabrics', 'দোকানের কাপড়')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartService('ready_made')}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-purple-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Shirt className="w-4 h-4" />
                  <span>{t('Ready-Made', 'রেডিমেড পোশাক')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((ord: any) => {
                const { stages, currentIdx, isCancelled } = getStageStepper(ord);
                const hasSeparateDelivery = ord.deliverySameAsPickup === false && Boolean(ord.deliveryAddress?.streetAddress);
                return (
                  <div key={ord.id} className="bg-cream-50 rounded-2xl border border-cream-300 p-5 shadow-xs space-y-4">
                    {/* Top Row: Order Number, Service Division Badge & Payment Breakdown */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-cream-300 pb-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-[#0F172A] bg-cream-200 border border-cream-300 px-2.5 py-1 rounded-lg">
                          #{ord.orderNumber}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          ord.orderType === 'ready_made'
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : ord.orderType === 'fabric_and_tailoring'
                            ? 'bg-purple-100 text-purple-950 border-purple-300'
                            : 'bg-cream-200 text-[#0F172A] border-cream-300'
                        }`}>
                          {t(ord.orderTypeLabelEn || 'Tailoring Order', ord.orderTypeLabelBn || 'সেলাই অর্ডার')}
                        </span>
                        <span className="text-xs text-purple-950/70">
                          {new Date(ord.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          ord.paymentStatus === 'paid'
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-cream-200 text-[#0F172A] border border-cream-300'
                        }`}>
                          {ord.paymentStatus} • {(ord.paymentMethod || 'COD').toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {/* Middle Row: Product Info + Payment Ledger Box */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                      <div className="md:col-span-2 flex items-start gap-4">
                        <OptimizedImage
                          src={ord.garment?.image || '/images/garments/formal-shirt.jpg'}
                          alt={ord.garment?.nameEn || 'Garment'}
                          width={64}
                          height={64}
                          className="w-16 h-16 rounded-xl object-cover border border-cream-300 shrink-0"
                        />
                        <div className="space-y-1 flex-1">
                          <h4 className="text-sm font-bold text-purple-950">{t(ord.garment?.nameEn, ord.garment?.nameBn || ord.garment?.nameEn)}</h4>
                          {ord.fabricDetails && (
                            <p className="text-xs text-purple-950/80">
                              {ord.fabricDetails.fabricType} {ord.fabricDetails.colorName ? `• ${ord.fabricDetails.colorName}` : ''}
                            </p>
                          )}
                          {hasSeparateDelivery ? (
                            <div className="space-y-1 text-[11px] text-[#434C5E]">
                              <p className="flex items-start gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-[#2C3A52] shrink-0 mt-0.5" />
                                <span>
                                  <strong className="text-[#1E2530]">{t('Pickup:', 'পিকআপ:')}</strong>{' '}
                                  {ord.pickupAddress?.streetAddress}, {ord.pickupAddress?.area}
                                </span>
                              </p>
                              <p className="flex items-start gap-1.5">
                                <Truck className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                                <span>
                                  <strong className="text-[#1E2530]">{t('Delivery:', 'ডেলিভারি:')}</strong>{' '}
                                  {ord.deliveryAddress?.streetAddress}, {ord.deliveryAddress?.area}
                                </span>
                              </p>
                            </div>
                          ) : (
                            <p className="text-[11px] text-[#434C5E] flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                              <span>{ord.pickupAddress?.streetAddress}, {ord.pickupAddress?.area}</span>
                            </p>
                          )}
                          {ord.courierName && (
                            <p className="text-[11px] font-mono font-bold text-emerald-800">
                              {t('Courier:', 'কুরিয়ার:')} {ord.courierName} {ord.courierTrackingNumber ? `(#${ord.courierTrackingNumber})` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Payment Ledger Card */}
                      <div className="bg-cream-100 rounded-xl p-3 border border-cream-300 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2 text-purple-950/80">
                          <span className="flex items-center gap-1 min-w-0"><CreditCard className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{t('Total Bill:', 'মোট বিল:')}</span></span>
                          <span className="font-mono tabular-nums font-bold text-purple-950 shrink-0 whitespace-nowrap">{formatBDT(ord.grandTotal || 0)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-emerald-800">
                          <span className="min-w-0 truncate">{t('Paid / Advance:', 'পরিশোধিত:')}</span>
                          <span className="font-mono tabular-nums font-bold shrink-0 whitespace-nowrap">{formatBDT(ord.paidAmount || 0)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-cream-300 pt-1 font-bold text-purple-950">
                          <span className="min-w-0 truncate">{t('Due Balance:', 'বকেয়া:')}</span>
                          <span className="font-mono tabular-nums shrink-0 whitespace-nowrap">{formatBDT(ord.dueAmount ?? 0)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Combined / Multi-item Breakdown & Child Workshop Stages */}
                    {Array.isArray(ord.items) && ord.items.length > 0 && (
                      <div className="p-3 bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-[#1E2530]">
                          <span>
                            {t('Items in this Order', 'এই অর্ডারের আইটেমসমূহ')} ({ord.items.length})
                          </span>
                          <span className="text-[#2C3A52] font-semibold">
                            {ord.orderType === 'combined_order' && ord.deliveryPreference === 'split'
                              ? t('Ready-Made First', 'রেডিমেড আগে')
                              : null}
                            {ord.pickupSchedule?.pickupDate
                              ? `${
                                  ord.orderType === 'combined_order' && ord.deliveryPreference === 'split'
                                    ? ' · '
                                    : ''
                                }${t('Pickup:', 'পিকআপ:')} ${ord.pickupSchedule.pickupDate}`
                              : ''}
                          </span>
                        </div>
                        <div className="divide-y divide-[#EFECE6]">
                          {ord.items.map((item: any, idx: number) => {
                            const isTailored = item.item_type === 'tailored' || Boolean(item.tailor_details);
                            const isOwnFab = isTailored && item.tailor_details?.fabricSource === 'customer_provided';
                            const child = isTailored
                              ? (ord.childTailoringOrders || []).find(
                                  (c: any) => c.orderNumber === `${ord.orderNumber}-T${idx + 1}` || c.garmentNameEn === item.product_name_en
                                )
                              : null;
                            const stageMeta = child ? getStageMeta(child.currentStage) : null;
                            return (
                              <div key={item.id || idx} className="py-1.5 flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-[#1E2530] truncate">
                                    {t(item.product_name_en, item.product_name_bn || item.product_name_en)}{' '}
                                    <span className="text-[#434C5E] font-normal tabular-nums">×{item.quantity}</span>
                                  </p>
                                  <p className="text-[11px] text-[#434C5E] truncate">
                                    {isTailored
                                      ? isOwnFab
                                        ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                        : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')
                                      : t('Ready-Made', 'রেডিমেড পোশাক')}{' '}
                                    · {item.selected_size}
                                  </p>
                                </div>
                                <div className="text-right shrink-0 flex flex-col items-end">
                                  <span className="text-[11px] font-bold text-[#1E2530] font-mono tabular-nums whitespace-nowrap">
                                    {formatBDT(item.total_price || 0)}
                                  </span>
                                  {stageMeta && (
                                    <span className="text-[10px] font-semibold text-[#2C3A52] whitespace-nowrap">
                                      {t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Live Order Status Stepper */}
                    <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#1E2530] flex items-center gap-1.5 min-w-0">
                          <Clock className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                          <span className="truncate">{t('Live Order Progress:', 'অর্ডারের লাইভ স্ট্যাটাস:')}</span>
                        </span>
                        <div className="flex items-center gap-3 shrink-0">
                          {evaluateCustomerCancelEligibility(ord).canCancel && (
                            <button
                              type="button"
                              onClick={() => setCancelTargetOrder(ord)}
                              className="text-xs font-bold text-rose-700 hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <XCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('Cancel Order', 'অর্ডার বাতিল')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const phoneQuery = ord.customerPhone || ord.pickupAddress?.phone || user?.phone || '';
                              navigate(
                                `/track-orders?orderId=${encodeURIComponent(ord.orderNumber)}${
                                  phoneQuery ? `&phone=${encodeURIComponent(phoneQuery)}` : ''
                                }`
                              );
                            }}
                            className="text-xs font-bold text-[#2C3A52] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>{t('Full Tracker', 'বিস্তারিত ট্র্যাকার')}</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>

                      {isCancelled ? (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>
                            {t(
                              'This order has been cancelled. Any applicable refund or adjustment will be reflected in your payment ledger.',
                              'এই অর্ডারটি বাতিল করা হয়েছে। প্রযোজ্য রিফান্ড বা সমন্বয় আপনার পেমেন্ট বিবরণীতে প্রতিফলিত হবে।'
                            )}
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                          {stages.map((st, idx) => {
                            const isDone = idx <= currentIdx;
                            const isCurrent = idx === currentIdx;
                            return (
                              <div
                                key={st.key}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 ${
                                  isCurrent
                                    ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs'
                                    : isDone
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                    : 'bg-[#FCFBF8] text-[#64748B] border-[#DCE0E6]'
                                }`}
                              >
                                <span className={`w-4 h-4 rounded-full text-[10px] flex items-center justify-center shrink-0 ${
                                  isCurrent ? 'bg-[#FCFBF8] text-[#1E2530]' : isDone ? 'bg-emerald-600 text-white' : 'bg-[#EFECE6] text-[#1E2530]'
                                }`}>
                                  {isDone && !isCurrent ? '✓' : idx + 1}
                                </span>
                                <span className="truncate">{t(st.labelEn, st.labelBn)}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MEASUREMENT PROFILES */}
      {activeTab === 'measurements' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-purple-950 font-serif-title flex items-center gap-2">
                <Ruler className="w-5 h-5 text-purple-950" />
                <span>{t('Saved Body Measurement Profiles', 'সংরক্ষিত শারীরিক মাপের প্রোফাইল')}</span>
              </h2>
              <p className="text-xs text-purple-950/70">
                {t('Save your measurements once and use them across any Custom Tailoring or Shop Fabric order.', 'একবার মাপ সংরক্ষণ করে যেকোনো সেলাই অর্ডারে ১-ক্লিকে ব্যবহার করুন।')}
              </p>
            </div>
            <button
              onClick={() => setShowMeasurementModal(true)}
              className="px-4 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-cream-50" />
              <span>{t('Add New Measurement', 'নতুন মাপ সংরক্ষণ করুন')}</span>
            </button>
          </div>

          {measurementProfiles.length === 0 ? (
            <div className="bg-cream-50 rounded-3xl border border-dashed border-cream-300 p-10 text-center space-y-3">
              <Ruler className="w-10 h-10 text-purple-950/50 mx-auto" />
              <h3 className="text-sm font-bold text-purple-950">{t('No saved measurement profiles yet', 'কোনো মাপ এখনো সংরক্ষিত নেই')}</h3>
              <button
                onClick={() => setShowMeasurementModal(true)}
                className="px-5 py-2.5 bg-purple-950 text-cream-50 rounded-xl text-xs font-bold cursor-pointer"
              >
                {t('Create First Profile', 'প্রথম মাপ যোগ করুন')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {measurementProfiles.map((prof: any) => (
                <div key={prof.id} className="bg-cream-50 rounded-2xl border border-cream-300 p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-purple-950">{prof.profileName}</h3>
                      <p className="text-[11px] text-purple-950/70">{prof.garmentName} • {prof.personName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-cream-200 text-[#0F172A]">
                        {prof.gender}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDeleteItem({
                            type: 'measurement',
                            id: prof.id,
                            label: prof.profileName || 'Measurement profile',
                          })
                        }
                        className="p-1.5 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title={t('Delete profile', 'মাপ মুছুন')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 py-2.5 border-y border-cream-300 text-xs text-center">
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Chest</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.chest || prof.measurements?.bust || 40}"</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Length</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.length || 42}"</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Shoulder</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.shoulder || 17.5}"</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Sleeve</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.sleeve || 24.5}"</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Waist</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.waist || 36}"</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-purple-950/70">Neck</span>
                      <span className="font-bold text-purple-950 font-mono">{prof.measurements?.neck || 16}"</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-purple-950/60">Updated: {prof.updatedAt || 'Recent'}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (loadSavedProfile) loadSavedProfile(prof);
                        toast.success(t(`Loaded "${prof.profileName}" for your tailoring order`, `"${prof.profileName}" মাপটি লোড করা হয়েছে`));
                        setActiveStep('catalog');
                        navigate('/catalog');
                      }}
                      className="px-3 py-1.5 bg-purple-950 hover:bg-purple-900 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      {t('Order with this Size', 'এই মাপে অর্ডার করুন')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Measurement Modal */}
          {showMeasurementModal && (
            <ModalShell
              onClose={() => setShowMeasurementModal(false)}
              onSubmit={handleSaveNewMeasurement}
              maxWidthClass="max-w-lg"
              panelClassName="bg-cream-50 border-cream-300 text-purple-950"
              headerClassName="border-cream-300 bg-cream-50"
              footerClassName="border-cream-300 bg-cream-100/70"
              closeButtonClassName="text-purple-950/60 hover:text-purple-950 hover:bg-cream-200"
              title={<span className="font-serif-title">{t('Save Body Measurement Profile (Inches)', 'শারীরিক মাপের নতুন প্রোফাইল সংরক্ষণ (ইঞ্চি)')}</span>}
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowMeasurementModal(false)}
                    className="px-4 py-2 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-purple-950 font-semibold cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingMeasurement}
                    className="px-5 py-2 rounded-xl bg-purple-950 hover:bg-purple-900 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingMeasurement ? t('Saving...', 'সেভ হচ্ছে...') : t('Save Profile', 'মাপ সংরক্ষণ করুন')}
                  </button>
                </div>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">{t('Profile Title *', 'প্রোফাইলের নাম *')}</label>
                  <input
                    type="text"
                    required
                    value={newProfileForm.profileName}
                    onChange={e => setNewProfileForm({ ...newProfileForm, profileName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">{t('Garment Type', 'পোশাকের ধরন')}</label>
                  <input
                    type="text"
                    required
                    value={newProfileForm.garmentName}
                    onChange={e => setNewProfileForm({ ...newProfileForm, garmentName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                {[
                  { key: 'chest', label: 'Chest (বুক)' },
                  { key: 'length', label: 'Length (ঝুল)' },
                  { key: 'shoulder', label: 'Shoulder (কাঁধ)' },
                  { key: 'sleeve', label: 'Sleeve (হাতা)' },
                  { key: 'waist', label: 'Waist (কোমর)' },
                  { key: 'neck', label: 'Neck (কলার)' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="block font-semibold text-purple-950 mb-1">{f.label}</label>
                    <NumericInput
                      min={0}
                      step="0.25"
                      required
                      value={(newProfileForm as any)[f.key]}
                      onValueChange={(val) => setNewProfileForm({ ...newProfileForm, [f.key]: val })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950 font-mono"
                    />
                  </div>
                ))}
              </div>
            </ModalShell>
          )}
        </div>
      )}

      {/* TAB 3: SAVED ADDRESSES (PERSISTED IN CENTRAL DB) */}
      {activeTab === 'addresses' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-purple-950 font-serif-title flex items-center gap-2">
                <MapPin className="w-5 h-5 text-purple-950" />
                <span>{t('Saved Pickup & Delivery Addresses', 'সংরক্ষিত পিকআপ ও ডেলিভারি ঠিকানা')}</span>
              </h2>
              <p className="text-xs text-purple-950/70">
                {t('Save multiple addresses for Oxygen 3km Fabric Pickup and Nationwide Courier Delivery.', 'অক্সিজেন ৩ কি.মি. কাপড় পিকআপ এবং সারাদেশে কুরিয়ার ডেলিভারির জন্য একাধিক ঠিকানা সংরক্ষণ করুন।')}
              </p>
            </div>
            <button
              onClick={() => setShowAddressModal(true)}
              className="px-4 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4 text-cream-50" />
              <span>{t('Add New Address', 'নতুন ঠিকানা যোগ করুন')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {addresses.map(addr => {
              const isChattogram = (addr.district || '').toLowerCase().includes('chattogram') || (addr.district || '').toLowerCase().includes('chittagong');
              return (
                <div key={addr.id} className="bg-cream-50 rounded-2xl border border-cream-300 p-5 shadow-xs space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Home className="w-4 h-4 text-purple-950" />
                        <h3 className="text-sm font-bold text-purple-950">{addr.label}</h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {addr.is_default ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-emerald-100 text-emerald-900 border border-emerald-300">
                            {t('Default', 'ডিফল্ট')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultAddress(addr.id)}
                            className="text-[11px] font-semibold text-purple-950 hover:underline cursor-pointer"
                          >
                            {t('Set Default', 'ডিফল্ট করুন')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeleteItem({
                              type: 'address',
                              id: addr.id,
                              label: addr.label || addr.area || 'Saved address',
                            })
                          }
                          className="p-1 text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title={t('Delete address', 'ঠিকানা মুছুন')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-purple-950 font-medium">
                      {(() => {
                        const geoFmt = formatDistrictThanaLabel(addr.district, addr.thana, lang);
                        const parts = [
                          addr.street,
                          addr.area && addr.area.toLowerCase() !== (geoFmt.thanaLabel || '').toLowerCase()
                            ? addr.area
                            : '',
                          geoFmt.thanaLabel || addr.thana,
                          geoFmt.districtLabel || addr.district,
                        ].filter(Boolean);
                        return parts.join(', ');
                      })()}
                    </p>
                    {addr.landmark && (
                      <p className="text-[11px] text-purple-950/70">Landmark: {addr.landmark}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-cream-300 flex items-center justify-between gap-2">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      isChattogram ? 'bg-emerald-100 text-emerald-900' : 'bg-cream-200 text-[#0F172A]'
                    }`}>
                      {isChattogram ? t('Chattogram Zone', 'চট্টগ্রাম জোন') : t('Nationwide Courier', 'সারাদেশে কুরিয়ার')}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleUseAddressForOrder(addr)}
                      className="px-3 py-1.5 bg-purple-950 hover:bg-purple-900 text-white rounded-lg text-xs font-bold cursor-pointer"
                    >
                      {t('Use for Order', 'এই ঠিকানায় অর্ডার করুন')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* New Address Modal */}
          {showAddressModal && (
            <ModalShell
              onClose={() => setShowAddressModal(false)}
              onSubmit={handleAddAddress}
              maxWidthClass="max-w-lg"
              panelClassName="bg-cream-50 border-cream-300 text-purple-950"
              headerClassName="border-cream-300 bg-cream-50"
              footerClassName="border-cream-300 bg-cream-100/70"
              closeButtonClassName="text-purple-950/60 hover:text-purple-950 hover:bg-cream-200"
              title={<span className="font-serif-title">{t('Add New Address', 'নতুন ঠিকানা যোগ করুন')}</span>}
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowAddressModal(false)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-purple-950 font-semibold cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingAddress}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-purple-950 hover:bg-purple-900 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingAddress ? t('Saving...', 'সেভ হচ্ছে...') : t('Save Address', 'ঠিকানা সংরক্ষণ করুন')}
                  </button>
                </div>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">
                    {t('Label (e.g. Home, Office) *', 'ঠিকানার নাম (যেমন: বাসা, অফিস) *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('e.g. Home', 'যেমন: বাসা')}
                    value={newAddress.label}
                    onChange={e => setNewAddress({ ...newAddress, label: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">
                    {t('Area / Neighborhood *', 'এলাকা / মহল্লা *')}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={t('e.g. Oxygen Moor, GEC Circle', 'যেমন: অক্সিজেন মোড়, জিইসি')}
                    value={newAddress.area}
                    onChange={e => setNewAddress({ ...newAddress, area: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">
                    {t('District *', 'জেলা *')}
                  </label>
                  <select
                    required
                    value={newAddress.district}
                    onChange={e =>
                      setNewAddress({ ...newAddress, district: e.target.value, thana: '' })
                    }
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  >
                    {BANGLADESH_64_DISTRICTS.map((dist) => (
                      <option key={dist.id} value={dist.nameEn}>
                        {lang === 'bn' ? `${dist.nameBn} (${dist.nameEn})` : dist.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">
                    {t('Thana / Upazila *', 'থানা / উপজেলা *')}
                  </label>
                  <select
                    required
                    value={newAddress.thana}
                    onChange={e => setNewAddress({ ...newAddress, thana: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                  >
                    <option value="">{t('Select Thana / Upazila', 'থানা / উপজেলা নির্বাচন করুন')}</option>
                    {availableThanas.map((th) => (
                      <option key={th.id} value={th.nameEn}>
                        {lang === 'bn' ? `${th.nameBn} (${th.nameEn})` : th.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-purple-950 mb-1">
                  {t('Street / House / Road *', 'বাসা, রোড ও ফ্ল্যাট নম্বর *')}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t('e.g. House 12, Road 2, Floor 3B', 'যেমন: বাসা ১২, রোড ২, ৩য় তলা')}
                  value={newAddress.street}
                  onChange={e => setNewAddress({ ...newAddress, street: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                />
              </div>

              <div>
                <label className="block font-semibold text-purple-950 mb-1">
                  {t('Landmark (Optional)', 'নিকটবর্তী পরিচিত স্থান (ঐচ্ছিক)')}
                </label>
                <input
                  type="text"
                  placeholder={t('e.g. Opposite mosque or main gate', 'যেমন: মসজিদের বিপরীতে')}
                  value={newAddress.landmark}
                  onChange={e => setNewAddress({ ...newAddress, landmark: e.target.value })}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-purple-950"
                />
              </div>
            </ModalShell>
          )}
        </div>
      )}

      {/* TAB 4: PROFILE, PASSWORD & ACCOUNT SAFETY */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Personal & Contact Details */}
            <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs">
              <h2 className="text-base font-bold text-purple-950 font-serif-title mb-1 flex items-center gap-2">
                <User className="w-5 h-5 text-purple-950" />
                <span>{t('Personal & Contact Information', 'ব্যক্তিগত ও যোগাযোগ তথ্য')}</span>
              </h2>
              <p className="text-xs text-purple-950/70 mb-5">
                {t('Keep your phone number and email updated for pickup calls, order receipts, and delivery updates.', 'পিকআপ কল, অর্ডার রসিদ এবং ডেলিভারি আপডেট পেতে আপনার ফোন ও ইমেইল হালনাগাদ রাখুন।')}
              </p>

              {profileSuccess && (
                <div className="mb-4 p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{t('Profile details updated successfully.', 'প্রোফাইল তথ্য সফলভাবে হালনাগাদ করা হয়েছে।')}</span>
                </div>
              )}
              {profileError && (
                <div className="mb-4 p-3 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl text-xs font-semibold flex items-center gap-2" role="alert">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-purple-950 mb-1">
                    {t('Full Name *', 'পূর্ণ নাম *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-purple-950 mb-1">
                      {t('Phone Number (11 Digits) *', 'মোবাইল নম্বর *')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-purple-950"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-purple-950 mb-1">
                      {t('Email Address', 'ইমেইল এড্রেস')}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                    />
                    {isOtpOnlyAccount && (
                      <p className="text-[11px] text-purple-950/60 mt-1">
                        {t('You signed in with Phone OTP. You can replace this with your personal email anytime.', 'আপনি মোবাইল ওটিপি দিয়ে লগইন করেছেন। চাইলে যেকোনো সময় আপনার ব্যক্তিগত ইমেইল যোগ করতে পারেন।')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন')}
                  </button>
                </div>
              </form>
            </div>

            {/* Change Password Card */}
            {!isOtpOnlyAccount && (
              <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs">
                <h2 className="text-base font-bold text-purple-950 font-serif-title mb-1 flex items-center gap-2">
                  <Lock className="w-5 h-5 text-purple-950" />
                  <span>{t('Change Password', 'পাসওয়ার্ড পরিবর্তন করুন')}</span>
                </h2>
                <p className="text-xs text-purple-950/70 mb-5">
                  {t('Use a strong password of at least 6 characters to keep your account safe.', 'অ্যাকাউন্ট সুরক্ষিত রাখতে কমপক্ষে ৬ অক্ষরের শক্তিশালী পাসওয়ার্ড ব্যবহার করুন।')}
                </p>

                {passwordSuccess && (
                  <div className="mb-4 p-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{t('Your password has been updated.', 'আপনার পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।')}</span>
                  </div>
                )}
                {passwordError && (
                  <div className="mb-4 p-3 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl text-xs font-semibold flex items-center gap-2" role="alert">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{passwordError}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-purple-950 mb-1">
                      {t('Current Password *', 'বর্তমান পাসওয়ার্ড *')}
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={e => setCurrentPassword(e.target.value)}
                        className="w-full min-h-[42px] pl-4 pr-10 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw(prev => !prev)}
                        className="absolute right-2.5 top-2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        aria-label={showCurrentPw ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                      >
                        {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-purple-950 mb-1">
                        {t('New Password (min. 6 chars) *', 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) *')}
                      </label>
                      <div className="relative">
                        <input
                          type={showNewPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={e => setNewPassword(e.target.value)}
                          className="w-full min-h-[42px] pl-4 pr-10 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPw(prev => !prev)}
                          className="absolute right-2.5 top-2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                          aria-label={showNewPw ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Show password', 'পাসওয়ার্ড দেখুন')}
                        >
                          {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-purple-950 mb-1">
                        {t('Confirm New Password *', 'নতুন পাসওয়ার্ড নিশ্চিত করুন *')}
                      </label>
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={e => setConfirmNewPassword(e.target.value)}
                        className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-xs text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingPassword ? t('Updating...', 'আপডেট হচ্ছে...') : t('Update Password', 'পাসওয়ার্ড আপডেট করুন')}
                  </button>
                </form>
              </div>
            )}

            {/* Danger Zone: Delete Account */}
            <div className="bg-rose-50/60 rounded-3xl border border-rose-200 p-6 sm:p-8 space-y-3">
              <h2 className="text-base font-bold text-rose-900 font-serif-title flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>{t('Delete Account', 'অ্যাকাউন্ট মুছে ফেলুন')}</span>
              </h2>
              <p className="text-xs text-rose-900/80 leading-relaxed">
                {t(
                  'Permanently delete your account, saved addresses, and body measurement profiles. If you have active orders in progress, you must wait until delivery or cancel eligible orders first. Completed order receipts are anonymized for accounting records.',
                  'আপনার অ্যাকাউন্ট, সংরক্ষিত ঠিকানা এবং মাপের প্রোফাইল স্থায়ীভাবে মুছে যাবে। চলমান অর্ডার থাকলে আগে ডেলিভারি সম্পন্ন অথবা বাতিল করতে হবে। পূর্বের সম্পন্ন অর্ডারের ব্যক্তিগত তথ্য মুছে ফেলা হবে।'
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeletePassword('');
                  setDeleteConfirmText('');
                  setDeleteAccountError('');
                  setBlockingActiveOrders([]);
                  setDeleteModalOpen(true);
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 font-bold text-xs transition-colors cursor-pointer"
              >
                {t('Delete My Account', 'আমার অ্যাকাউন্ট স্থায়ীভাবে মুছুন')}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-cream-100 rounded-3xl border border-cream-300 p-6 space-y-4">
              <h3 className="text-xs font-bold text-purple-950 uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>{t('Account Security & Support', 'অ্যাকাউন্ট নিরাপত্তা ও সহায়তা')}</span>
              </h3>
              <p className="text-xs text-purple-950/70 leading-relaxed">
                {t('Your measurements, saved addresses, and orders across Tailoring, Fabrics, and Ready-Made are kept together under your single account.', 'আপনার মাপ, একাধিক ঠিকানা এবং সকল বিভাগের অর্ডার ও পেমেন্ট হিসাব একটি অ্যাকাউন্টেই সুরক্ষিতভাবে সংরক্ষিত।')}
              </p>
              <div className="p-3.5 bg-cream-50 rounded-xl border border-cream-300 text-xs space-y-2">
                <p className="font-bold text-purple-950">
                  {shopSettings?.shopName
                    ? `${shopSettings.shopName} ${t('Helpline', 'হেল্পলাইন')}`
                    : t('Shop Helpline', 'শপ হেল্পলাইন')}
                </p>
                <a
                  href={`tel:${liveHotline.replace(/[^+\d]/g, '')}`}
                  className="block text-sm text-purple-950 font-bold font-mono tabular-nums hover:underline"
                >
                  {liveHotline}
                </a>
                {shopSettings?.address && (
                  <p className="text-[11px] text-purple-950/70 leading-relaxed">
                    {shopSettings.address}
                  </p>
                )}
                <a
                  href={liveWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('WhatsApp Support', 'হোয়াটসঅ্যাপ সাপোর্ট')}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Order Modal */}
      {cancelTargetOrder && (
        <CancelOrderModal
          isOpen={Boolean(cancelTargetOrder)}
          onClose={() => setCancelTargetOrder(null)}
          orderNumber={cancelTargetOrder.orderNumber}
          garmentLabel={t(
            cancelTargetOrder.garment?.nameEn || 'Order',
            cancelTargetOrder.garment?.nameBn || cancelTargetOrder.garment?.nameEn || 'অর্ডার'
          )}
          hasPaidOnline={evaluateCustomerCancelEligibility(cancelTargetOrder).hasPaidOnline}
          paidAmount={cancelTargetOrder.paidAmount || 0}
          lang={lang}
          onConfirmCancel={handleConfirmCancelOrder}
        />
      )}

      {/* Delete Address / Measurement Confirmation Modal */}
      {pendingDeleteItem && (
        <ModalShell
          onClose={() => setPendingDeleteItem(null)}
          maxWidthClass="max-w-sm"
          panelClassName="bg-cream-50 border-cream-300 text-purple-950"
          headerClassName="border-cream-300 bg-cream-50"
          footerClassName="border-cream-300 bg-cream-100/70"
          title={
            <span className="font-serif-title">
              {pendingDeleteItem.type === 'address'
                ? t('Delete Saved Address?', 'সংরক্ষিত ঠিকানা মুছবেন?')
                : t('Delete Measurement Profile?', 'মাপের প্রোফাইল মুছবেন?')}
            </span>
          }
          bodyClassName="p-5 text-xs text-purple-950/80 leading-relaxed"
          footer={
            <div className="flex items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteItem(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-purple-950 font-semibold cursor-pointer"
              >
                {t('Keep It', 'থাকুক')}
              </button>
              <button
                type="button"
                onClick={handleConfirmPendingDelete}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                {t('Yes, Delete', 'হ্যাঁ, মুছে ফেলুন')}
              </button>
            </div>
          }
        >
          <p>
            {t(
              `Are you sure you want to permanently remove "${pendingDeleteItem.label}" from your account?`,
              `আপনি কি নিশ্চিতভাবে আপনার অ্যাকাউন্ট থেকে "${pendingDeleteItem.label}" মুছে ফেলতে চান?`
            )}
          </p>
        </ModalShell>
      )}

      {/* Delete Account Confirmation Modal */}
      {deleteModalOpen && (
        <ModalShell
          onClose={() => !deletingAccount && setDeleteModalOpen(false)}
          onSubmit={handleConfirmDeleteAccount}
          maxWidthClass="max-w-md"
          panelClassName="bg-white border-rose-200 text-slate-900"
          headerClassName="border-rose-200 bg-rose-50/80"
          footerClassName="border-slate-200 bg-slate-50"
          title={
            <span className="font-serif-title text-rose-900">
              {t('Confirm Permanent Account Deletion', 'অ্যাকাউন্ট স্থায়ীভাবে মুছতে নিশ্চিত করুন')}
            </span>
          }
          bodyClassName="p-5 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setDeleteModalOpen(false)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={deletingAccount}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {deletingAccount ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('Deleting...', 'মুছে ফেলা হচ্ছে...')}</span>
                  </>
                ) : (
                  <span>{t('Permanently Delete Account', 'স্থায়ীভাবে মুছে ফেলুন')}</span>
                )}
              </button>
            </div>
          }
        >
          <p className="text-slate-700 leading-relaxed">
            {t(
              'This action cannot be undone. Your profile, saved addresses, and saved body measurements will be permanently removed, and closed order history will be anonymized.',
              'এই কাজটি আর ফেরত নেওয়া যাবে না। আপনার প্রোফাইল, সংরক্ষিত ঠিকানা ও মাপ স্থায়ীভাবে মুছে যাবে এবং সম্পন্ন অর্ডারের ব্যক্তিগত তথ্য গোপন করা হবে।'
            )}
          </p>

          {deleteAccountError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2" role="alert">
              <p className="font-semibold">{deleteAccountError}</p>
              {blockingActiveOrders.length > 0 && (
                <div className="pt-1 space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {blockingActiveOrders.map((ao) => (
                      <span
                        key={ao.orderNumber}
                        className="font-mono font-bold text-[11px] bg-white border border-rose-200 px-2 py-0.5 rounded-md text-rose-900"
                      >
                        #{ao.orderNumber}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      setActiveTab('orders');
                    }}
                    className="text-xs font-bold text-rose-800 underline cursor-pointer"
                  >
                    {t('View My Active Orders', 'আমার চলমান অর্ডার দেখুন')}
                  </button>
                </div>
              )}
            </div>
          )}

          {isOtpOnlyAccount ? (
            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                {t('Type DELETE to confirm *', 'নিশ্চিত করতে DELETE লিখুন *')}
              </label>
              <input
                type="text"
                required
                value={deleteConfirmText}
                onChange={e => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600"
              />
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-slate-800 mb-1.5">
                {t('Enter Your Current Password *', 'আপনার বর্তমান পাসওয়ার্ড দিন *')}
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={deletePassword}
                onChange={e => setDeletePassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-600"
              />
            </div>
          )}
        </ModalShell>
      )}
    </div>
  );
};
