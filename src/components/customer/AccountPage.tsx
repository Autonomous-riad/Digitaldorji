import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { useTailor } from '../../context/TailorContext';
import { authApi, customerApi, alterationsApi } from '../../services/api';
import { formatBDT } from '../../utils/currency';
import { normalizeCanonicalStage, getStageMeta } from '../../utils/orderStageMeta';
import { evaluateCustomerCancelEligibility } from '../../utils/orderCancelRules';
import {
  AlterationRequest,
  buildAlterationWhatsAppUrl,
  evaluateAlterationEligibility,
  getAlterationStageMeta,
} from '../../utils/alterationRules';
import { BANGLADESH_64_DISTRICTS } from '../../data/bangladeshGeo';
import {
  validateDistrictAndThana,
  formatDistrictThanaLabel,
} from '../../utils/bangladeshGeoResolver';
import { OptimizedImage } from '../common/OptimizedImage';
import { ModalShell } from '../common/ModalShell';
import { NumericInput } from '../common/NumericInput';
import { CancelOrderModal } from '../common/CancelOrderModal';
import { RequestAlterationModal } from '../common/RequestAlterationModal';
import { resolveShopContact } from '../../config/contactInfo';
import { buildTrackingUrl, storePendingTrackContext } from '../../utils/trackingNavigation';
import {
  DEFAULT_SHOP_LAT,
  DEFAULT_SHOP_LNG,
  DEFAULT_SERVICE_RADIUS_KM,
  resolveConfiguredFreePickupZones,
} from '../../utils/geoDistance';
import { StoreFreeZoneMap, type StoreFreeZoneSelection } from '../maps/StoreFreeZoneMap';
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
  AlertCircle,
  XCircle,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Loader2,
  MessageCircle,
  Pencil,
  Bell,
  MessageSquare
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

  const handleTabChange = (tab: 'orders' | 'measurements' | 'addresses' | 'profile') => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (tab === 'orders') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tab);
      }
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const formatPaymentStatus = (status?: string) => {
    switch ((status || 'unpaid').toLowerCase()) {
      case 'paid':
        return t('Paid', 'পরিশোধিত');
      case 'advance_paid':
        return t('Advance Paid', 'অগ্রিম পরিশোধিত');
      case 'refunded':
        return t('Refunded', 'রিফান্ড সম্পন্ন');
      case 'failed':
        return t('Failed', 'ব্যর্থ');
      case 'pending':
        return t('Pending', 'অপেক্ষমাণ');
      case 'unpaid':
      default:
        return t('Unpaid', 'অপরিশোধিত');
    }
  };

  const formatMeasurementValue = (val: unknown) => {
    const num = Number(val);
    return val !== undefined && val !== null && val !== '' && Number.isFinite(num) && num > 0
      ? `${num}"`
      : '—';
  };

  const formatUpdatedDate = (raw?: string) => {
    if (!raw) return t('Recent', 'সাম্প্রতিক');
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return raw;
    return parsed.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };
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

  // 7-Day Free Alteration State
  const [alterationRequests, setAlterationRequests] = useState<AlterationRequest[]>([]);
  const [alterationTargetOrder, setAlterationTargetOrder] = useState<any | null>(null);

  // Delete Confirmation Modal (for addresses & measurements — never window.confirm)
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    type: 'address' | 'measurement';
    id: string;
    label: string;
  } | null>(null);

  // Saved Addresses State (with create + edit + optional map pin)
  const [addresses, setAddresses] = useState<any[]>([]);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [savingAddress, setSavingAddress] = useState(false);
  const [newAddress, setNewAddress] = useState<{
    label: string;
    district: string;
    thana: string;
    area: string;
    street: string;
    landmark: string;
    is_default: boolean;
    lat?: number;
    lng?: number;
    formatted_address?: string;
    pin_quality?: string;
  }>({
    label: 'Home',
    district: 'Chattogram',
    thana: '',
    area: '',
    street: '',
    landmark: '',
    is_default: true,
  });

  // Measurement Profile Modal State (create + edit)
  const [showMeasurementModal, setShowMeasurementModal] = useState(false);
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);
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

  // Customer Inquiry History & Notification Preferences
  const [inquiries, setInquiries] = useState<any[]>([]);
  const [notifPrefs, setNotifPrefs] = useState({
    orderUpdatesSms: (user as any)?.notificationPreferences?.orderUpdatesSms !== false,
    orderUpdatesEmail: (user as any)?.notificationPreferences?.orderUpdatesEmail !== false,
    promoOffers: Boolean((user as any)?.notificationPreferences?.promoOffers),
  });
  const [savingNotifPrefs, setSavingNotifPrefs] = useState(false);

  const isOtpOnlyAccount = Boolean(
    user?.id?.startsWith('usr-otp-') && user?.email?.toLowerCase().endsWith('@digitaldorji.client')
  );

  const selectedDistrictObj =
    BANGLADESH_64_DISTRICTS.find(
      (d) => d.nameEn.toLowerCase() === (newAddress.district || '').toLowerCase()
    ) || BANGLADESH_64_DISTRICTS.find((d) => d.id === 'chattogram');
  const availableThanas = selectedDistrictObj?.thanas || [];

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [res, altRes, inqRes] = await Promise.all([
        customerApi.getDashboard(),
        alterationsApi.getMyRequests().catch(() => ({ success: false, requests: [] })),
        customerApi.getInquiries().catch(() => ({ inquiries: [] })),
      ]);
      setDashboardData(res);
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
      if (Array.isArray(altRes?.requests)) {
        setAlterationRequests(altRes.requests);
      }
      if (Array.isArray(inqRes?.inquiries)) {
        setInquiries(inqRes.inquiries);
      }
    } catch (err: any) {
      setLoadError(
        err?.message ||
          t(
            'Taking longer than usual — tap to retry.',
            'তথ্য লোড হতে বেশি সময় লাগছে — আবার চেষ্টা করুন।'
          )
      );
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

  const openEditAddressModal = (addr: any) => {
    setEditingAddressId(addr.id);
    setNewAddress({
      label: addr.label || 'Home',
      district: addr.district || 'Chattogram',
      thana: addr.thana || '',
      area: addr.area || '',
      street: addr.street || '',
      landmark: addr.landmark || '',
      is_default: Boolean(addr.is_default),
      lat: typeof addr.lat === 'number' ? addr.lat : undefined,
      lng: typeof addr.lng === 'number' ? addr.lng : undefined,
      formatted_address: addr.formatted_address || undefined,
      pin_quality: addr.pin_quality || undefined,
    });
    setShowAddressModal(true);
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
      const payload = {
        label: newAddress.label,
        district: geoCheck.district.nameEn,
        thana: geoCheck.thana.nameEn,
        area: newAddress.area,
        street: newAddress.street,
        landmark: newAddress.landmark,
        is_default: newAddress.is_default,
        ...(typeof newAddress.lat === 'number' && typeof newAddress.lng === 'number'
          ? {
              lat: newAddress.lat,
              lng: newAddress.lng,
              formatted_address: newAddress.formatted_address,
              pin_quality: newAddress.pin_quality,
            }
          : {}),
      };
      const res = editingAddressId
        ? await customerApi.updateAddress(editingAddressId, payload)
        : await customerApi.addAddress(payload);
      if (Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
      }
      setShowAddressModal(false);
      setEditingAddressId(null);
      setNewAddress({
        label: 'Home',
        district: 'Chattogram',
        thana: '',
        area: '',
        street: '',
        landmark: '',
        is_default: false,
      });
      toast.success(
        editingAddressId
          ? t('Address updated successfully', 'ঠিকানা সফলভাবে হালনাগাদ হয়েছে')
          : t('Address saved successfully', 'নতুন ঠিকানা সংরক্ষিত হয়েছে')
      );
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

  const openEditMeasurementModal = (prof: any) => {
    setEditingMeasurementId(prof.id);
    setNewProfileForm({
      profileName: prof.profileName || '',
      personName: prof.personName || user?.name || '',
      gender: (prof.gender === 'women' ? 'women' : 'men') as 'men' | 'women',
      garmentName: prof.garmentName || 'Panjabi / Shirt',
      chest: Number(prof.measurements?.chest ?? prof.measurements?.bust ?? 0) || 40,
      length: Number(prof.measurements?.length ?? 0) || 42,
      shoulder: Number(prof.measurements?.shoulder ?? 0) || 17.5,
      sleeve: Number(prof.measurements?.sleeve ?? 0) || 24.5,
      waist: Number(prof.measurements?.waist ?? 0) || 36,
      neck: Number(prof.measurements?.neck ?? 0) || 16,
    });
    setShowMeasurementModal(true);
  };

  const handleSaveNotifPrefs = async (next: typeof notifPrefs) => {
    setNotifPrefs(next);
    setSavingNotifPrefs(true);
    try {
      await customerApi.updateProfile({ notificationPreferences: next });
      toast.success(t('Notification preferences saved.', 'নোটিফিকেশন পছন্দ সংরক্ষিত হয়েছে।'));
    } catch (err: any) {
      toast.error(err?.message || t('Failed to save preferences.', 'পছন্দ সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingNotifPrefs(false);
    }
  };

  const handleSaveNewMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = String(newProfileForm.profileName || '').trim();
    if (!cleanName) {
      toast.error(t('Please enter a profile name.', 'অনুগ্রহ করে প্রোফাইলের নাম লিখুন।'));
      return;
    }
    const fieldChecks: Array<{ key: string; labelEn: string; labelBn: string; val: number | string; min: number; max: number }> = [
      { key: 'chest', labelEn: 'Chest', labelBn: 'বুক', val: newProfileForm.chest, min: 20, max: 70 },
      { key: 'length', labelEn: 'Length', labelBn: 'লম্বা', val: newProfileForm.length, min: 15, max: 65 },
      { key: 'shoulder', labelEn: 'Shoulder', labelBn: 'কাঁধ', val: newProfileForm.shoulder, min: 10, max: 30 },
      { key: 'sleeve', labelEn: 'Sleeve', labelBn: 'হাতা', val: newProfileForm.sleeve, min: 5, max: 40 },
      { key: 'waist', labelEn: 'Waist', labelBn: 'কোমর', val: newProfileForm.waist, min: 18, max: 70 },
      { key: 'neck', labelEn: 'Neck', labelBn: 'গলা', val: newProfileForm.neck, min: 10, max: 26 },
    ];
    for (const f of fieldChecks) {
      const raw = String(f.val ?? '').trim();
      const num = Number(raw);
      if (raw === '' || !Number.isFinite(num) || num <= 0) {
        toast.error(
          t(
            `${f.labelEn} measurement must be a valid positive number (cannot be 0 or empty).`,
            `${f.labelBn}-এর মাপ অবশ্যই ০-এর বেশি সঠিক সংখ্যা হতে হবে।`
          )
        );
        return;
      }
      if (num < f.min || num > f.max) {
        toast.error(
          t(
            `${f.labelEn} must be between ${f.min}" and ${f.max}".`,
            `${f.labelBn}-এর মাপ ${f.min}" থেকে ${f.max}" এর মধ্যে হতে হবে।`
          )
        );
        return;
      }
    }
    const existingProfiles: any[] = dashboardData?.measurementProfiles || [];
    const duplicate = existingProfiles.some(
      (m: any) =>
        m.id !== editingMeasurementId &&
        String(m.profileName || '').trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      toast.warning(
        t(
          `A profile named "${cleanName}" already exists. Consider choosing a distinct name.`,
          `"${cleanName}" নামে আগে থেকেই একটি প্রোফাইল আছে। ভিন্ন নাম ব্যবহার করা ভালো।`
        )
      );
    }
    setSavingMeasurement(true);
    try {
      const payload = {
        profileName: cleanName,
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
      };
      if (editingMeasurementId) {
        await customerApi.updateMeasurement(editingMeasurementId, payload);
      } else {
        await customerApi.saveMeasurement(payload);
      }
      setShowMeasurementModal(false);
      setEditingMeasurementId(null);
      toast.success(
        editingMeasurementId
          ? t('Measurement profile updated!', 'মাপের প্রোফাইল হালনাগাদ হয়েছে!')
          : t('Measurement profile saved!', 'আপনার মাপ সফলভাবে সংরক্ষিত হয়েছে!')
      );
      await loadData();
    } catch (err: any) {
      toast.error(err.message || t('Failed to save measurement profile', 'মাপের প্রোফাইল সেভ করা যায়নি'));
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
  const measurementProfiles: any[] = dashboardData?.measurementProfiles || [];
  const stats = dashboardData?.stats || {};

  const getStageStepper = (ord: any) => {
    const pStatus = String(ord.paymentStatus || '').toLowerCase();
    const pMethod = String(ord.paymentMethod || 'cod').toLowerCase();
    const canonical = normalizeCanonicalStage(ord.currentStage);
    const isPaymentPending =
      canonical !== 'cancelled' &&
      pMethod !== 'cod' &&
      (pStatus === 'pending' || pStatus === 'payment_pending' || pStatus === 'unpaid' || pStatus === 'failed' || pStatus === 'advance_verification_pending') &&
      (!canonical || canonical === 'order_placed');

    if (ord.orderType === 'ready_made' || ord.orderType === 'combined_order') {
      const rmStages = [
        { key: 'fabric_received_at_shop', labelBn: 'কনফার্মড', labelEn: 'Confirmed' },
        { key: 'quality_and_ironing', labelBn: 'প্যাকিং ও কিউসি', labelEn: 'Packing & QC' },
        { key: 'out_for_delivery', labelBn: 'কুরিয়ারে প্রেরিত', labelEn: 'Dispatched' },
        { key: 'delivered', labelBn: 'ডেলিভার্ড', labelEn: 'Delivered' },
      ];
      if (canonical === 'cancelled') {
        return { stages: rmStages, currentIdx: -1, isCancelled: true, isPaymentPending: false };
      }
      if (isPaymentPending) {
        return { stages: rmStages, currentIdx: -1, isCancelled: false, isPaymentPending: true };
      }
      const idx = rmStages.findIndex(s => s.key === canonical);
      return { stages: rmStages, currentIdx: idx === -1 ? -1 : idx, isCancelled: false, isPaymentPending: false };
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
    if (canonical === 'cancelled') {
      return { stages: bespokeStages, currentIdx: -1, isCancelled: true, isPaymentPending: false };
    }
    if (isPaymentPending) {
      return { stages: bespokeStages, currentIdx: -1, isCancelled: false, isPaymentPending: true };
    }
    const mappedKey = canonical === 'deliveryman_enroute_pickup' ? 'pickup_scheduled' : canonical;
    const idx = bespokeStages.findIndex(s => s.key === mappedKey);
    return { stages: bespokeStages, currentIdx: idx === -1 ? -1 : idx, isCancelled: false, isPaymentPending: false };
  };

  return (
    <div className="max-w-5xl lg:max-w-6xl mx-auto px-4 lg:px-8 py-5 sm:py-8 lg:py-8 space-y-5 lg:space-y-6">
      {/* Compact Light Account Header */}
      <div className="bg-cream-50 rounded-2xl p-4 sm:p-5 lg:px-6 lg:py-5 border border-cream-200 flex items-center justify-between gap-3.5 sm:gap-4 lg:gap-6">
        <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#0F172A] text-cream-50 flex items-center justify-center font-bold text-xl shrink-0">
            {user?.name ? user.name[0].toUpperCase() : 'C'}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold font-serif-title text-[#0F172A] truncate leading-tight">
              {user?.name || t('Customer Account', 'গ্রাহক অ্যাকাউন্ট')}
            </h1>
            <div className="text-xs text-[#334155] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {user?.phone && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Phone className="w-3.5 h-3.5 shrink-0 text-[#475569]" />
                  <span>{user.phone}</span>
                </span>
              )}
              {user?.phone && user?.email && (
                <span aria-hidden="true" className="text-[#94A3B8]">·</span>
              )}
              {user?.email && (
                <span className="inline-flex items-center gap-1 min-w-0">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-[#475569]" />
                  <span className="truncate">{user.email}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={logout}
          className="min-h-[42px] lg:min-h-[38px] px-3.5 sm:px-4 py-2 lg:py-1.5 rounded-xl border border-cream-300 bg-white text-[#334155] hover:text-rose-700 hover:bg-rose-50 hover:border-rose-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{t('Logout', 'লগআউট')}</span>
        </button>
      </div>

      {/* 3 Compact Summary Stats (skeleton while loading to avoid false-zero flash) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:gap-4">
        <div className="bg-cream-50 px-4 py-3.5 lg:px-5 lg:py-4 rounded-2xl border border-cream-200">
          <span className="text-xs font-semibold text-[#475569] block">
            {t('Total Orders', 'মোট অর্ডার')}
          </span>
          {loading && !dashboardData ? (
            <div className="mt-2 h-6 w-28 rounded-md bg-cream-200 animate-pulse" />
          ) : (
            <div className="mt-1 flex items-baseline gap-2 flex-wrap">
              <span className="text-xl lg:text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
                {stats.totalOrders || 0}
              </span>
              <span className="text-xs text-[#334155]">
                <span aria-hidden="true" className="mr-1.5 text-[#94A3B8]">·</span>
                {stats.activeOrders || 0}{' '}{t('active', 'চলমান')}
              </span>
            </div>
          )}
        </div>

        <div className="bg-cream-50 px-4 py-3.5 lg:px-5 lg:py-4 rounded-2xl border border-cream-200">
          <span className="text-xs font-semibold text-[#475569] block">
            {t('Due Balance', 'বকেয়া বিল')}
          </span>
          {loading && !dashboardData ? (
            <div className="mt-2 h-6 w-32 rounded-md bg-cream-200 animate-pulse" />
          ) : (
            <div className="mt-1 flex items-baseline gap-2 flex-wrap">
              <span className="text-xl lg:text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
                {formatBDT(stats.totalDue || 0, { useBanglaNumerals: lang === 'bn' })}
              </span>
              <span className="text-xs text-[#334155] tabular-nums">
                <span aria-hidden="true" className="mr-1.5 text-[#94A3B8]">·</span>
                {t('Paid', 'পরিশোধিত')} {formatBDT(stats.totalPaid || 0, { useBanglaNumerals: lang === 'bn' })}
              </span>
            </div>
          )}
        </div>

        <div className="bg-cream-50 px-4 py-3.5 lg:px-5 lg:py-4 rounded-2xl border border-cream-200">
          <span className="text-xs font-semibold text-[#475569] block">
            {t('Saved Info', 'সংরক্ষিত তথ্য')}
          </span>
          {loading && !dashboardData ? (
            <div className="mt-2 h-6 w-36 rounded-md bg-cream-200 animate-pulse" />
          ) : (
            <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
              <span className="text-xl lg:text-2xl font-bold font-mono tabular-nums text-[#0F172A]">
                {measurementProfiles.length}
              </span>
              <span className="text-xs text-[#334155]">
                {t('Sizes', 'মাপ')}
              </span>
              <span aria-hidden="true" className="text-[#94A3B8]">·</span>
              <span className="text-xl font-bold font-mono tabular-nums text-[#0F172A]">
                {addresses.length}
              </span>
              <span className="text-xs text-[#334155]">
                {t('Addresses', 'ঠিকানা')}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Even 4-Tab Segmented Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-cream-100 border border-cream-200">
        <button
          type="button"
          onClick={() => handleTabChange('orders')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'orders'
              ? 'bg-[#0F172A] text-cream-50 shadow-2xs'
              : 'text-[#334155] hover:bg-cream-50 hover:text-[#0F172A]'
          }`}
        >
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {t('Orders', 'অর্ডার')}
            {dashboardData ? ` (${allOrders.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('measurements')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'measurements'
              ? 'bg-[#0F172A] text-cream-50 shadow-2xs'
              : 'text-[#334155] hover:bg-cream-50 hover:text-[#0F172A]'
          }`}
        >
          <Ruler className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {t('Measurements', 'মাপ')}
            {dashboardData ? ` (${measurementProfiles.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('addresses')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'addresses'
              ? 'bg-[#0F172A] text-cream-50 shadow-2xs'
              : 'text-[#334155] hover:bg-cream-50 hover:text-[#0F172A]'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {t('Addresses', 'ঠিকানা')}
            {dashboardData ? ` (${addresses.length})` : ''}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('profile')}
          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition-colors duration-150 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'profile'
              ? 'bg-[#0F172A] text-cream-50 shadow-2xs'
              : 'text-[#334155] hover:bg-cream-50 hover:text-[#0F172A]'
          }`}
        >
          <User className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('Profile', 'প্রোফাইল')}</span>
        </button>
      </div>

      {loadError && !dashboardData && (
        <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="break-words">{loadError}</span>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            {t('Tap to Retry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}

      {/* TAB 1: ORDERS */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] font-serif-title flex items-center gap-2">
              <Package className="w-5 h-5 text-[#0F172A] shrink-0" />
              <span>{t('Your Orders', 'আপনার অর্ডারসমূহ')}</span>
            </h2>
          </div>

          {loading && allOrders.length === 0 ? (
            <div className="bg-cream-50 rounded-2xl border border-cream-200 p-8 flex items-center justify-center gap-2 text-xs font-semibold text-[#334155]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0F172A]" />
              <span>{t('Loading your orders...', 'আপনার অর্ডার লোড হচ্ছে...')}</span>
            </div>
          ) : loadError && !dashboardData ? null : allOrders.length === 0 ? (
            <div className="bg-cream-50 rounded-2xl border border-dashed border-cream-300 p-8 sm:p-10 text-center space-y-4">
              <ShoppingBag className="w-10 h-10 text-[#475569] mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {t('No orders yet', 'এখনো কোনো অর্ডার নেই')}
                </h3>
                <p className="text-xs text-[#334155] max-w-md mx-auto">
                  {t(
                    'Start your first order below — choose custom tailoring, shop fabrics, or ready-made outfits.',
                    'নিচের যেকোনো একটি সেবা বেছে নিয়ে আপনার প্রথম অর্ডার শুরু করুন।'
                  )}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:inline-grid sm:grid-cols-3 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleStartService('own_fabric')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-cream-50 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Scissors className="w-4 h-4 shrink-0" />
                  <span>{t('Custom Tailoring', 'কাস্টম সেলাই')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartService('shop_fabric')}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>{t('Shop Fabrics', 'দোকানের কাপড়')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartService('ready_made')}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-cream-300 bg-white hover:bg-cream-100 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <Shirt className="w-4 h-4 shrink-0" />
                  <span>{t('Ready-Made', 'রেডিমেড পোশাক')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {allOrders.map((ord: any) => {
                const { stages, currentIdx, isCancelled, isPaymentPending } = getStageStepper(ord);
                const hasSeparateDelivery = ord.deliverySameAsPickup === false && Boolean(ord.deliveryAddress?.streetAddress);
                const ordTotal = Number(ord.grandTotal || 0);
                const ordPaid = Number(ord.paidAmount || 0);
                const ordPayableNow = Number(ord.payableAmount ?? 0);
                const ordHasSplitAdvance =
                  !isCancelled &&
                  ordPaid === 0 &&
                  String(ord.paymentMethod || 'cod').toLowerCase() !== 'cod' &&
                  ordPayableNow > 0 &&
                  ordPayableNow < ordTotal;
                return (
                  <div key={ord.id} className="bg-cream-50 rounded-2xl border border-cream-200 p-4 sm:p-5 space-y-4">
                    {/* Top Row: Clean Unboxed Order Metadata */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cream-200 pb-3 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                          #{ord.orderNumber}
                        </span>
                        <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                        <span className="font-medium text-[#334155]">
                          {t(ord.orderTypeLabelEn || 'Tailoring Order', ord.orderTypeLabelBn || 'সেলাই অর্ডার')}
                        </span>
                        <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                        <span className="text-[#475569] tabular-nums">
                          {new Date(ord.createdAt).toLocaleDateString()}
                        </span>
                      </div>

                      <div className={`text-xs font-semibold whitespace-nowrap ${
                        ord.paymentStatus === 'paid' ? 'text-emerald-800' : 'text-[#334155]'
                      }`}>
                        {formatPaymentStatus(ord.paymentStatus)} · {(ord.paymentMethod || 'COD').toUpperCase()}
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
                            <div className="space-y-1 text-xs text-[#434C5E]">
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
                            <p className="text-xs text-[#434C5E] flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#2C3A52] shrink-0" />
                              <span>{ord.pickupAddress?.streetAddress}, {ord.pickupAddress?.area}</span>
                            </p>
                          )}
                          {ord.courierName && (
                            <p className="text-xs font-mono font-bold text-emerald-800">
                              {t('Courier:', 'কুরিয়ার:')} {ord.courierName} {ord.courierTrackingNumber ? `(#${ord.courierTrackingNumber})` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Payment Ledger Card (3-number consistency for advance-pending orders) */}
                      <div className="bg-cream-100 rounded-xl p-3 border border-cream-300 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2 text-purple-950/80">
                          <span className="flex items-center gap-1 min-w-0"><CreditCard className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{t('Total:', 'মোট মূল্য:')}</span></span>
                          <span className="font-mono tabular-nums font-bold text-purple-950 shrink-0 whitespace-nowrap">{formatBDT(ordTotal, { useBanglaNumerals: lang === 'bn' })}</span>
                        </div>
                        {ordHasSplitAdvance ? (
                          <>
                            <div className="flex items-center justify-between gap-2 text-[#92400E] font-bold">
                              <span className="min-w-0 truncate">{t('Advance Payable Now:', 'এখন প্রদেয় অগ্রিম:')}</span>
                              <span className="font-mono tabular-nums shrink-0 whitespace-nowrap">{formatBDT(ordPayableNow, { useBanglaNumerals: lang === 'bn' })}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2 border-t border-cream-300 pt-1 font-semibold text-purple-950">
                              <span className="min-w-0 truncate">{t('COD Due on Delivery:', 'ডেলিভারিতে বাকি (COD):')}</span>
                              <span className="font-mono tabular-nums shrink-0 whitespace-nowrap">{formatBDT(Math.max(0, ordTotal - ordPayableNow), { useBanglaNumerals: lang === 'bn' })}</span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2 text-emerald-800">
                              <span className="min-w-0 truncate">{t('Paid Amount:', 'পরিশোধিত:')}</span>
                              <span className="font-mono tabular-nums font-bold shrink-0 whitespace-nowrap">{formatBDT(ordPaid, { useBanglaNumerals: lang === 'bn' })}</span>
                            </div>
                            <div className="flex items-center justify-between gap-2 border-t border-cream-300 pt-1 font-bold text-purple-950">
                              <span className="min-w-0 truncate">{t('COD Due on Delivery:', 'ডেলিভারিতে বাকি (COD):')}</span>
                              <span className="font-mono tabular-nums shrink-0 whitespace-nowrap">{formatBDT(isCancelled ? 0 : (ord.dueAmount ?? 0), { useBanglaNumerals: lang === 'bn' })}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Combined / Multi-item Breakdown & Child Workshop Stages */}
                    {Array.isArray(ord.items) && ord.items.length > 0 && (
                      <div className="p-3 bg-[#FCFBF8] rounded-xl border border-[#DCE0E6] space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[#1E2530]">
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
                                  <p className="text-xs text-[#434C5E] truncate">
                                    {isTailored
                                      ? isOwnFab
                                        ? t('Own Fabric Stitching', 'নিজস্ব কাপড়ে সেলাই')
                                        : t('Store Fabric Stitching', 'স্টোর কাপড়ে সেলাই')
                                      : t('Ready-Made', 'রেডিমেড পোশাক')}{' '}
                                    · {item.selected_size}
                                  </p>
                                </div>
                                <div className="text-right shrink-0 flex flex-col items-end">
                                  <span className="text-xs font-bold text-[#1E2530] font-mono tabular-nums whitespace-nowrap">
                                    {formatBDT(item.total_price || 0, { useBanglaNumerals: lang === 'bn' })}
                                  </span>
                                  {stageMeta && (
                                    <span className="text-xs font-semibold text-[#2C3A52] whitespace-nowrap">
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
                        <div className="flex flex-wrap items-center gap-3 shrink-0">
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
                          {evaluateAlterationEligibility(ord, alterationRequests).eligible && (
                            <button
                              type="button"
                              onClick={() => setAlterationTargetOrder(ord)}
                              className="text-xs font-bold text-[#1E293B] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <Scissors className="w-3.5 h-3.5 shrink-0" />
                              <span>{t('Request Alteration', 'অলটারেশন আবেদন')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const phoneVal = ord.customerPhone || ord.pickupAddress?.phone || user?.phone || '';
                              storePendingTrackContext({
                                orderId: ord.orderNumber,
                                phone: phoneVal || undefined,
                                trackToken: (ord as any).trackToken || undefined,
                              });
                              navigate(buildTrackingUrl(ord.orderNumber, (ord as any).trackToken));
                            }}
                            className="text-xs font-bold text-[#2C3A52] hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>{t('Full Tracker', 'বিস্তারিত ট্র্যাকার')}</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>

                      {/* 7-Day Free Alteration Eligibility & Active Ticket Summary (Custom Tailoring Only) */}
                      {(() => {
                        const altElig = evaluateAlterationEligibility(ord, alterationRequests);
                        const orderTickets = alterationRequests.filter(
                          (r) => r.orderId === ord.id || r.orderNumber === ord.orderNumber
                        );
                        const latestTicket = orderTickets[0];
                        if (altElig.reasonCode === 'NOT_TAILORING' || altElig.reasonCode === 'NOT_DELIVERED') {
                          return null;
                        }
                        const shopWa = resolveShopContact(shopSettings, lang).whatsappDisplay;
                        const waExpiredUrl = buildAlterationWhatsAppUrl(shopWa, {
                          orderNumber: ord.orderNumber,
                          garmentName: t(ord.garment?.nameEn || 'Custom Garment', ord.garment?.nameBn || ord.garment?.nameEn || 'কাস্টম পোশাক'),
                          lang,
                          isExpired: altElig.reasonCode === 'WINDOW_EXPIRED',
                        });

                        if (latestTicket) {
                          const stageMeta = getAlterationStageMeta(latestTicket.status);
                          return (
                            <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#334155]">
                                <span className="font-semibold text-[#0F172A] tabular-nums">
                                  {latestTicket.ticketNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className={`font-semibold ${stageMeta.toneClass}`}>
                                  {t(stageMeta.labelEn, stageMeta.labelBn)}
                                </span>
                                {latestTicket.assignedRiderName && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>{t(`Rider: ${latestTicket.assignedRiderName}`, `রাইডার: ${latestTicket.assignedRiderName}`)}</span>
                                  </>
                                )}
                              </div>
                              {waExpiredUrl && (
                                <a
                                  href={waExpiredUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                                </a>
                              )}
                            </div>
                          );
                        }

                        if (altElig.eligible) {
                          return (
                            <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#334155]">
                              <span>{t(altElig.messageEn, altElig.messageBn)}</span>
                              {waExpiredUrl && (
                                <a
                                  href={waExpiredUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                                </a>
                              )}
                            </div>
                          );
                        }

                        if (altElig.reasonCode === 'WINDOW_EXPIRED') {
                          return (
                            <div className="pt-2 border-t border-[#DCE0E6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                              <span>
                                {t(
                                  '7-day free alteration period ended.',
                                  '৭ দিনের ফ্রি অলটারেশনের সময় শেষ হয়েছে।'
                                )}
                              </span>
                              {waExpiredUrl && (
                                <a
                                  href={waExpiredUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E293B] hover:underline whitespace-nowrap"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>{t('Ask on WhatsApp', 'হোয়াটসঅ্যাপে জানুন')}</span>
                                </a>
                              )}
                            </div>
                          );
                        }
                        return null;
                      })()}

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
                      ) : isPaymentPending ? (
                        <div className="p-3 rounded-lg bg-[#FFF8EB] border border-[#EBC685] text-[#7A4704] text-xs font-semibold flex items-center gap-2">
                          <Clock className="w-4 h-4 text-[#9A5B06] shrink-0" />
                          <span>
                            {String(ord.paymentStatus || '').toLowerCase() === 'advance_verification_pending'
                              ? t(
                                  'Advance Verification Pending — pickup and production begin after our team confirms your payment.',
                                  'অগ্রিম পেমেন্ট যাচাই চলছে — নিশ্চিত হওয়ার পর পিকআপ ও কাজ শুরু হবে।'
                                )
                              : t(
                                  'Payment Pending — nothing has been picked up or started in production yet.',
                                  'পেমেন্ট বাকি আছে — এখনও কোনো কাপড় সংগ্রহ বা কারখানার কাজ শুরু হয়নি।'
                                )}
                          </span>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                          {stages.map((st, idx) => {
                            const isDone = currentIdx >= 0 && idx <= currentIdx;
                            const isCurrent = currentIdx >= 0 && idx === currentIdx;
                            return (
                              <div
                                key={st.key}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                                  isCurrent
                                    ? 'bg-[#2C3A52] text-[#FCFBF8] border-[#2C3A52] shadow-2xs'
                                    : isDone
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                    : 'bg-[#FCFBF8] text-[#64748B] border-[#DCE0E6]'
                                }`}
                              >
                                <span className={`w-4 h-4 rounded-full text-xs flex items-center justify-center shrink-0 ${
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] font-serif-title flex items-center gap-2">
                <Ruler className="w-5 h-5 text-[#0F172A] shrink-0" />
                <span>{t('Saved Measurements', 'সংরক্ষিত মাপ')}</span>
              </h2>
              <p className="text-xs text-[#475569]">
                {t('Save your measurements once and reuse them on any tailoring order.', 'একবার মাপ সংরক্ষণ করে যেকোনো সেলাই অর্ডারে ব্যবহার করুন।')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMeasurementModal(true)}
              className="min-h-[42px] px-4 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-cream-50 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4 text-cream-50 shrink-0" />
              <span>{t('Add Measurement', 'নতুন মাপ যোগ করুন')}</span>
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
                      <p className="text-xs text-purple-950/70">{prof.garmentName} • {prof.personName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase bg-cream-200 text-[#0F172A]">
                        {prof.gender}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditMeasurementModal(prof)}
                        className="p-1.5 text-slate-700 hover:bg-cream-200 rounded-lg cursor-pointer"
                        title={t('Edit profile', 'মাপ সম্পাদনা')}
                        aria-label={t('Edit measurement profile', 'মাপ সম্পাদনা করুন')}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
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
                      <span className="block text-xs text-purple-950/70">{t('Chest', 'বুক')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.chest ?? prof.measurements?.bust)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-purple-950/70">{t('Length', 'ঝুল')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.length)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-purple-950/70">{t('Shoulder', 'কাঁধ')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.shoulder)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-purple-950/70">{t('Sleeve', 'হাতা')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.sleeve)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-purple-950/70">{t('Waist', 'কোমর')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.waist)}</span>
                    </div>
                    <div>
                      <span className="block text-xs text-purple-950/70">{t('Neck', 'কলার')}</span>
                      <span className="font-bold text-purple-950 font-mono tabular-nums">{formatMeasurementValue(prof.measurements?.neck)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 gap-2">
                    <span className="text-xs text-purple-950/60">{t('Updated:', 'হালনাগাদ:')} {formatUpdatedDate(prof.updatedAt)}</span>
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

          {/* Add / Edit Measurement Modal */}
          {showMeasurementModal && (
            <ModalShell
              onClose={() => {
                setShowMeasurementModal(false);
                setEditingMeasurementId(null);
              }}
              onSubmit={handleSaveNewMeasurement}
              maxWidthClass="max-w-lg"
              panelClassName="bg-cream-50 border-cream-300 text-purple-950"
              headerClassName="border-cream-300 bg-cream-50"
              footerClassName="border-cream-300 bg-cream-100/70"
              closeButtonClassName="text-purple-950/60 hover:text-purple-950 hover:bg-cream-200"
              title={
                <span className="font-serif-title">
                  {editingMeasurementId
                    ? t('Edit Measurement Profile (Inches)', 'মাপের প্রোফাইল সম্পাদনা (ইঞ্চি)')
                    : t('Save Body Measurement Profile (Inches)', 'শারীরিক মাপের নতুন প্রোফাইল সংরক্ষণ (ইঞ্চি)')}
                </span>
              }
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-sm">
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
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-purple-950 mb-1">{t('Garment Type', 'পোশাকের ধরন')}</label>
                  <input
                    type="text"
                    required
                    value={newProfileForm.garmentName}
                    onChange={e => setNewProfileForm({ ...newProfileForm, garmentName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                {[
                  { key: 'chest', labelEn: 'Chest', labelBn: 'বুক' },
                  { key: 'length', labelEn: 'Length', labelBn: 'ঝুল' },
                  { key: 'shoulder', labelEn: 'Shoulder', labelBn: 'কাঁধ' },
                  { key: 'sleeve', labelEn: 'Sleeve', labelBn: 'হাতা' },
                  { key: 'waist', labelEn: 'Waist', labelBn: 'কোমর' },
                  { key: 'neck', labelEn: 'Neck', labelBn: 'কলার' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="block font-semibold text-purple-950 mb-1">{t(f.labelEn, f.labelBn)}</label>
                    <NumericInput
                      min={0}
                      step="0.25"
                      required
                      value={(newProfileForm as any)[f.key]}
                      onValueChange={(val) => setNewProfileForm({ ...newProfileForm, [f.key]: val })}
                      className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 font-mono"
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] font-serif-title flex items-center gap-2">
                <MapPin className="w-5 h-5 text-[#0F172A] shrink-0" />
                <span>{t('Saved Addresses', 'সংরক্ষিত ঠিকানা')}</span>
              </h2>
              <p className="text-xs text-[#475569]">
                {t('Save addresses for faster pickup and courier delivery.', 'দ্রুত পিকআপ ও কুরিয়ার ডেলিভারির জন্য ঠিকানা সংরক্ষণ করুন।')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddressModal(true)}
              className="min-h-[42px] px-4 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-cream-50 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4 text-cream-50 shrink-0" />
              <span>{t('Add Address', 'নতুন ঠিকানা যোগ করুন')}</span>
            </button>
          </div>

          {addresses.length === 0 ? (
            <div className="bg-cream-50 rounded-2xl border border-dashed border-cream-300 p-8 sm:p-10 text-center space-y-3">
              <MapPin className="w-10 h-10 text-[#475569] mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {t('No saved addresses yet', 'কোনো ঠিকানা এখনো সংরক্ষিত নেই')}
                </h3>
                <p className="text-xs text-[#334155]">
                  {t('Add your home or office address for faster checkout.', 'দ্রুত চেকআউটের জন্য বাসা বা অফিসের ঠিকানা যোগ করুন।')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddressModal(true)}
                className="min-h-[42px] px-5 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-cream-50 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t('Add First Address', 'প্রথম ঠিকানা যোগ করুন')}</span>
              </button>
            </div>
          ) : (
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
                          <span className="px-2 py-0.5 rounded-md text-xs font-bold uppercase bg-emerald-100 text-emerald-900 border border-emerald-300">
                            {t('Default', 'ডিফল্ট')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultAddress(addr.id)}
                            className="text-xs font-semibold text-purple-950 hover:underline cursor-pointer"
                          >
                            {t('Set Default', 'ডিফল্ট করুন')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditAddressModal(addr)}
                          className="p-1 text-slate-700 hover:bg-cream-200 rounded-lg cursor-pointer"
                          title={t('Edit address', 'ঠিকানা সম্পাদনা')}
                          aria-label={t('Edit saved address', 'ঠিকানা সম্পাদনা করুন')}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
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
                      <p className="text-xs text-purple-950/70">{t('Landmark:', 'পরিচিত স্থান:')} {addr.landmark}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-cream-300 flex items-center justify-between gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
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
          )}

          {/* New / Edit Address Modal (with optional Map Pin) */}
          {showAddressModal && (
            <ModalShell
              onClose={() => {
                setShowAddressModal(false);
                setEditingAddressId(null);
              }}
              onSubmit={handleAddAddress}
              maxWidthClass="max-w-lg"
              panelClassName="bg-cream-50 border-cream-300 text-purple-950"
              headerClassName="border-cream-300 bg-cream-50"
              footerClassName="border-cream-300 bg-cream-100/70"
              closeButtonClassName="text-purple-950/60 hover:text-purple-950 hover:bg-cream-200"
              title={
                <span className="font-serif-title">
                  {editingAddressId
                    ? t('Edit Saved Address', 'সংরক্ষিত ঠিকানা সম্পাদনা করুন')
                    : t('Add New Address', 'নতুন ঠিকানা যোগ করুন')}
                </span>
              }
              bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
              footer={
                <div className="flex items-center justify-end gap-2 text-sm">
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
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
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
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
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
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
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
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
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
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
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
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm text-purple-950"
                />
              </div>

              <div className="pt-2 space-y-1.5">
                <span className="block font-semibold text-purple-950">
                  {t('Map Pin Location (Optional)', 'ম্যাপে অবস্থান পিন করুন (ঐচ্ছিক)')}
                </span>
                <StoreFreeZoneMap
                  mode="customer"
                  shopLat={
                    typeof shopSettings?.shopLat === 'number' && Number.isFinite(shopSettings.shopLat)
                      ? shopSettings.shopLat
                      : DEFAULT_SHOP_LAT
                  }
                  shopLng={
                    typeof shopSettings?.shopLng === 'number' && Number.isFinite(shopSettings.shopLng)
                      ? shopSettings.shopLng
                      : DEFAULT_SHOP_LNG
                  }
                  shopName={shopSettings?.shopName || 'Digital Dorji Workshop'}
                  radiusKm={
                    typeof shopSettings?.pickupServiceRadiusKm === 'number' && shopSettings.pickupServiceRadiusKm > 0
                      ? shopSettings.pickupServiceRadiusKm
                      : DEFAULT_SERVICE_RADIUS_KM
                  }
                  zones={resolveConfiguredFreePickupZones(shopSettings?.freePickupZones).filter((z) => z.enabled !== false)}
                  selectedLat={newAddress.lat}
                  selectedLng={newAddress.lng}
                  selectedFormattedAddress={newAddress.formatted_address}
                  onSelectLocation={(sel: StoreFreeZoneSelection) => {
                    setNewAddress((prev) => ({
                      ...prev,
                      lat: sel.lat,
                      lng: sel.lng,
                      formatted_address: sel.formattedAddress || sel.displayName || undefined,
                      pin_quality: sel.pinQuality || 'verified',
                    }));
                  }}
                  t={t}
                  required={false}
                  blockOutOfZoneConfirm={false}
                  locationTitleEn="Pin exact home/office location"
                  locationTitleBn="বাসা বা অফিসের সঠিক অবস্থান পিন করুন"
                  pinTooltipEn="Saved address location"
                  pinTooltipBn="সংরক্ষিত ঠিকানার অবস্থান"
                  confirmButtonLabelEn="Confirm Pin"
                  confirmButtonLabelBn="পিন নিশ্চিত করুন"
                />
              </div>
            </ModalShell>
          )}
        </div>
      )}

      {/* TAB 4: PROFILE, PASSWORD & ACCOUNT SAFETY */}
      {activeTab === 'profile' && (
        <div className="space-y-6">
            {/* Personal & Contact Details */}
            <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs">
              <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title mb-1 flex items-center gap-2">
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
                    className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-purple-950 mb-1">
                      {t('Mobile Number (01XXXXXXXXX or +880…) *', 'মোবাইল নম্বর (০১XXXXXXXXX বা +880…) *')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-purple-950"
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
                      className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                    />
                    {isOtpOnlyAccount && (
                      <p className="text-xs text-purple-950/60 mt-1">
                        {t('This placeholder email was created for your account. You can replace it with your personal email anytime.', 'এটি আপনার অ্যাকাউন্টের অস্থায়ী ইমেইল। চাইলে যেকোনো সময় আপনার ব্যক্তিগত ইমেইল যোগ করতে পারেন।')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 font-bold text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile ? t('Saving...', 'সংরক্ষণ হচ্ছে...') : t('Save Changes', 'পরিবর্তন সংরক্ষণ করুন')}
                  </button>
                </div>
              </form>
            </div>

            {/* Change Password Card */}
            {!isOtpOnlyAccount && (
              <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs">
                <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title mb-1 flex items-center gap-2">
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
                        className="w-full min-h-[42px] pl-4 pr-10 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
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
                          className="w-full min-h-[42px] pl-4 pr-10 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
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
                        className="w-full min-h-[42px] px-4 py-2.5 rounded-xl border border-cream-300 bg-white text-sm text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-950"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="min-h-[44px] px-6 py-2.5 rounded-xl bg-purple-950 hover:bg-purple-900 text-cream-50 font-bold text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {savingPassword ? t('Updating...', 'আপডেট হচ্ছে...') : t('Update Password', 'পাসওয়ার্ড আপডেট করুন')}
                  </button>
                </form>
              </div>
            )}

            {/* Notification Preferences Card */}
            <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title flex items-center gap-2">
                  <Bell className="w-5 h-5 text-purple-950" />
                  <span>{t('Notification Preferences', 'নোটিফিকেশন পছন্দ')}</span>
                </h2>
                <p className="text-xs text-purple-950/70 mt-0.5">
                  {t('Choose how you want to receive order updates and offers.', 'অর্ডার আপডেট ও অফার কীভাবে পেতে চান তা নির্বাচন করুন।')}
                </p>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  { key: 'orderUpdatesSms' as const, en: 'SMS updates for pickup, tailoring & delivery stages', bn: 'পিকআপ, সেলাই ও ডেলিভারির SMS আপডেট' },
                  { key: 'orderUpdatesEmail' as const, en: 'Email receipts & order status alerts', bn: 'ইমেইল রসিদ ও অর্ডার স্ট্যাটাস আপডেট' },
                  { key: 'promoOffers' as const, en: 'Seasonal offers & coupon notifications', bn: 'মৌসুমি অফার ও কুপন নোটিফিকেশন' },
                ].map((pref) => (
                  <label key={pref.key} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-cream-300 bg-white cursor-pointer">
                    <span className="font-semibold text-purple-950">{t(pref.en, pref.bn)}</span>
                    <input
                      type="checkbox"
                      disabled={savingNotifPrefs}
                      checked={Boolean(notifPrefs[pref.key])}
                      onChange={(e) => {
                        void handleSaveNotifPrefs({ ...notifPrefs, [pref.key]: e.target.checked });
                      }}
                      className="w-4 h-4 accent-purple-950 cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Inquiry History Card */}
            <div className="bg-cream-50 rounded-3xl border border-cream-300 p-6 sm:p-8 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-purple-950 font-serif-title flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-purple-950" />
                  <span>{t('Inquiry History', 'যোগাযোগ ও বার্তার ইতিহাস')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/contact')}
                  className="text-xs font-bold text-purple-950 hover:underline cursor-pointer"
                >
                  {t('Send New Message', 'নতুন বার্তা পাঠান')}
                </button>
              </div>
              {inquiries.length === 0 ? (
                <p className="text-xs text-purple-950/70">
                  {t('You have not submitted any support inquiries yet.', 'আপনি এখনো কোনো বার্তা পাঠাননি।')}
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {inquiries.map((inq: any) => (
                    <div key={inq.id} className="p-3.5 rounded-xl border border-cream-300 bg-white space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-purple-950">{inq.subject || t('General Inquiry', 'সাধারণ প্রশ্ন')}</span>
                        <span className="px-2 py-0.5 rounded-full bg-cream-200 text-[#0F172A] font-semibold capitalize">
                          {String(inq.status || 'new').replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-purple-950/80">{inq.message}</p>
                      {inq.adminReply && (
                        <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                          <span className="font-bold block">{t('Shop Reply:', 'দোকানের উত্তর:')}</span>
                          <span>{inq.adminReply}</span>
                        </div>
                      )}
                      <p className="text-[11px] font-mono text-purple-950/60">
                        {inq.ticketNumber} · {formatUpdatedDate(inq.createdAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Danger Zone: Delete Account */}
            <div className="bg-rose-50/60 rounded-3xl border border-rose-200 p-6 sm:p-8 space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-rose-900 font-serif-title flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>{t('Delete Account', 'অ্যাকাউন্ট মুছে ফেলুন')}</span>
              </h2>
              <p className="text-xs text-rose-900/80 leading-relaxed">
                {t(
                  'Permanently delete your account, saved addresses, and body measurement profiles. If you have active orders in progress, you must wait until delivery or cancel eligible orders first. Completed order receipts are anonymized for accounting records — phone-based guest tracking for past orders will stop working (keep your order tracking links if you still need them).',
                  'আপনার অ্যাকাউন্ট, সংরক্ষিত ঠিকানা এবং মাপের প্রোফাইল স্থায়ীভাবে মুছে যাবে। চলমান অর্ডার থাকলে আগে ডেলিভারি সম্পন্ন অথবা বাতিল করতে হবে। পূর্বের সম্পন্ন অর্ডারের ফোন নম্বর মুছে ফেলা হবে — তাই ফোন নম্বর দিয়ে ট্র্যাকিং বন্ধ হয়ে যাবে (প্রয়োজনে আগের ট্র্যাকিং লিংক সংরক্ষণ করুন)।'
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
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-300 font-bold text-sm transition-colors cursor-pointer"
              >
                {t('Delete My Account', 'আমার অ্যাকাউন্ট স্থায়ীভাবে মুছুন')}
              </button>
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

      {/* 7-Day Free Alteration Request Modal */}
      {alterationTargetOrder && (
        <RequestAlterationModal
          isOpen={Boolean(alterationTargetOrder)}
          onClose={() => setAlterationTargetOrder(null)}
          order={alterationTargetOrder}
          lang={lang}
          isAuthenticatedCustomer={Boolean(user && user.role === 'customer')}
          shopWhatsappPhone={resolveShopContact(shopSettings, lang).whatsappDisplay}
          daysRemaining={evaluateAlterationEligibility(alterationTargetOrder, alterationRequests).daysRemaining}
          onSubmitted={(created) => {
            setAlterationRequests((prev) => [created, ...prev]);
            toast.success(
              t(
                `Alteration request ${created.ticketNumber} submitted!`,
                `অলটারেশন আবেদন ${created.ticketNumber} সফলভাবে জমা হয়েছে!`
              )
            );
          }}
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
            <div className="flex items-center justify-end gap-2 text-sm">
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
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 text-sm">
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
                        className="font-mono font-bold text-xs bg-white border border-rose-200 px-2 py-0.5 rounded-md text-rose-900"
                      >
                        #{ao.orderNumber}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      handleTabChange('orders');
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
