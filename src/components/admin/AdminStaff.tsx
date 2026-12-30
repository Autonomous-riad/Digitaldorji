import React, { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { toast } from 'sonner';
import { ModalShell } from '../common/ModalShell';
import { ViewportPortal } from '../common/ViewportPortal';
import {
  ShieldAlert,
  UserPlus,
  Phone,
  Scissors,
  Truck,
  RefreshCw,
  Users,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Check,
  X,
  Trash2,
  Edit2,
  Mail,
  Search,
  Eye,
  EyeOff,
  CheckCircle2,
  Copy,
  Navigation,
  ChevronDown,
  ChevronUp,
  KeyRound,
  RotateCcw,
  MessageCircle
} from 'lucide-react';
import { UserPermissions } from '../../types/auth';
import {
  StaffRoleTier,
  GranularPermissions,
  StaffCapabilities,
} from '../../types/permissions';
import {
  getStaffRoleTier,
  hasPermission,
  hasStaffCapability,
  DEFAULT_ROLE_PERMISSIONS,
  STAFF_ROLE_TEMPLATES,
  getDefaultCapabilitiesForSpecialty,
  isDeliveryStaffUser,
} from '../../utils/permissions';
import { buildWhatsAppOrderUrl } from '../../utils/orderMessageTemplates';
import { PermissionMatrixEditor } from './PermissionMatrixEditor';

interface WorkloadBreakdown {
  orders: number;
  readyMade: number;
  pickups: number;
  alterations: number;
}

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'staff' | 'customer';
  title?: string;
  phone?: string;
  avatar?: string;
  active?: boolean;
  permissions?: UserPermissions;
  linkedArtisanId?: string | null;
  linkedArtisanName?: string | null;
  mustChangePassword?: boolean;
  createdAt?: string;
  activeAssigned?: number;
  ordersCompleted?: number;
  workloadBreakdown?: WorkloadBreakdown;
}

interface OneTimeTempPassword {
  name: string;
  email: string;
  temporaryPassword: string;
  role: 'admin' | 'staff';
  isPasswordReset?: boolean;
}

type UserRoleFilter = 'all' | 'leadership' | 'admin' | 'manager' | 'workshop' | 'delivery' | 'viewer';

const ARTISAN_ROLES = [
  { value: 'Master Tailor', labelEn: 'Master Tailor', labelBn: 'মাস্টার টেইলর' },
  { value: 'Cutting Master', labelEn: 'Cutting Master', labelBn: 'কাটিং মাস্টার' },
  { value: 'Artisan Stitcher', labelEn: 'Artisan Stitcher', labelBn: 'সেলাই কারিগর' },
  { value: 'Quality Inspector', labelEn: 'Quality Inspector', labelBn: 'মান যাচাইকারী' },
  { value: 'Delivery Rider', labelEn: 'Delivery Rider', labelBn: 'ডেলিভারি রাইডার' },
] as const;

const cleanPhoneForTel = (phone?: string): string => (phone || '').replace(/[^+\d]/g, '');

const validatePhoneInput = (raw?: string): { valid: boolean; digits: string } => {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return { valid: false, digits: '' };
  const digits = cleaned.replace(/\D/g, '');
  const valid = /^[+\d\s\-()]+$/.test(cleaned) && digits.length >= 7 && digits.length <= 15;
  return { valid, digits };
};

const formatWorkloadBreakdown = (
  breakdown: WorkloadBreakdown | undefined,
  t: (en: string, bn: string) => string
): string => {
  if (!breakdown) return '';
  const parts: string[] = [];
  const totalOrders = Number(breakdown.orders || 0) + Number(breakdown.readyMade || 0);
  if (totalOrders > 0) parts.push(`${totalOrders} ${t('orders', 'অর্ডার')}`);
  if (Number(breakdown.pickups || 0) > 0) parts.push(`${breakdown.pickups} ${t('pickups', 'পিকআপ')}`);
  if (Number(breakdown.alterations || 0) > 0) parts.push(`${breakdown.alterations} ${t('alterations', 'অল্টারেশন')}`);
  return parts.join(' · ');
};

export const AdminStaff: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t, shopSettings } = useTailor();
  const { user: currentUser } = useAuth();
  const { search: routeSearch, currentPath, navigate, replaceUrl } = useRouter();
  const radiusKm = shopSettings?.pickupServiceRadiusKm || 3;

  // RBAC UI guards
  const canCreateStaff = hasPermission(currentUser, 'staff', 'create');
  const canEditStaff = hasPermission(currentUser, 'staff', 'edit');
  const canDeleteStaff = hasPermission(currentUser, 'staff', 'delete');
  const isMasterAdmin = currentUser?.role === 'admin';
  const isReadOnly = !canCreateStaff && !canEditStaff && !canDeleteStaff;

  // URL-Synced Tabs: 'users' or 'artisans'
  const resolveTab = (searchStr?: string): 'users' | 'artisans' => {
    const params = new URLSearchParams(searchStr || '');
    if (params.get('subtab') === 'artisans' || params.get('tab') === 'artisans') {
      return 'artisans';
    }
    return 'users';
  };

  const [activeTab, setActiveTab] = useState<'users' | 'artisans'>(() => resolveTab(routeSearch));

  useEffect(() => {
    if (!embedded) {
      setActiveTab(resolveTab(routeSearch));
    } else {
      const params = new URLSearchParams(routeSearch || '');
      const sub = params.get('subtab') || params.get('tab');
      if (sub === 'artisans') {
        setActiveTab('artisans');
      } else if (sub === 'users') {
        setActiveTab('users');
      }
    }
  }, [routeSearch, embedded]);

  const handleSwitchTab = (tab: 'users' | 'artisans') => {
    setActiveTab(tab);
    if (!embedded) {
      navigate(`/admin/staff?tab=${tab}`, { replace: true, scroll: false });
    } else {
      const basePath = (currentPath || '/admin/settings').split('?')[0];
      const params = new URLSearchParams(routeSearch || '');
      params.set('tab', 'team');
      params.set('subtab', tab);
      replaceUrl(`${basePath}?${params.toString()}`);
    }
  };

  // Artisans / Workshop Staff State
  const [staff, setStaff] = useState<any[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [artisanSearch, setArtisanSearch] = useState('');
  const [artisanRoleFilter, setArtisanRoleFilter] = useState<string>('all');
  const [showArtisanModal, setShowArtisanModal] = useState(false);
  const [editingArtisanId, setEditingArtisanId] = useState<string | null>(null);
  const [artisanName, setArtisanName] = useState('');
  const [artisanRole, setArtisanRole] = useState<string>('Master Tailor');
  const [artisanPhone, setArtisanPhone] = useState('');
  const [artisanExperience, setArtisanExperience] = useState('5');
  const [savingArtisan, setSavingArtisan] = useState(false);
  const [deleteArtisanConfirmId, setDeleteArtisanConfirmId] = useState<string | null>(null);

  // System Users State
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserRoleFilter>('all');
  const [activeOnlyFilter, setActiveOnlyFilter] = useState(false);

  // One-time temporary password reveal modal (never persisted, shown once only)
  const [oneTimeTempPassword, setOneTimeTempPassword] = useState<OneTimeTempPassword | null>(null);
  const [showTempPassword, setShowTempPassword] = useState(false);

  // User Add/Edit Modal State
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFormData, setUserFormData] = useState<{
    name: string;
    email: string;
    password: string;
    autoGeneratePassword: boolean;
    title: string;
    phone: string;
    linkedArtisanId: string;
    role: 'admin' | 'staff';
    active: boolean;
    staffRole: StaffRoleTier;
    staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
    modules: GranularPermissions;
    capabilities: StaffCapabilities;
    canFollowUpOrders: boolean;
    canManageCustomizations: boolean;
    canManageCatalog: boolean;
    canManageStaff: boolean;
  }>({
    name: '',
    email: '',
    password: '',
    autoGeneratePassword: true,
    title: STAFF_ROLE_TEMPLATES.workshop.defaultTitle,
    phone: '',
    linkedArtisanId: '',
    role: 'staff',
    active: true,
    staffRole: STAFF_ROLE_TEMPLATES.workshop.staffRole,
    staffSpecialty: STAFF_ROLE_TEMPLATES.workshop.staffSpecialty,
    modules: { ...STAFF_ROLE_TEMPLATES.workshop.modules },
    capabilities: { ...STAFF_ROLE_TEMPLATES.workshop.capabilities },
    canFollowUpOrders: true,
    canManageCustomizations: false,
    canManageCatalog: false,
    canManageStaff: false,
  });
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [showAdvancedPerms, setShowAdvancedPerms] = useState(false);
  const [selectedRoleCard, setSelectedRoleCard] = useState<'manager' | 'delivery' | 'followup' | 'editor' | 'viewer' | 'admin'>('editor');
  const [portalBarExpanded, setPortalBarExpanded] = useState(false);

  // Quick Password Reset Modal State (auto-generate one-time temp password OR masked manual input)
  const [resetPasswordUser, setResetPasswordUser] = useState<ManagedUser | null>(null);
  const [resetAutoGenerate, setResetAutoGenerate] = useState(true);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);

  const fetchStaff = async () => {
    setStaffLoading(true);
    try {
      const res = await adminApi.getStaff();
      setStaff(res.staff || []);
    } catch (err: any) {
      if (err?.status !== 401) {
        toast.error(err?.message || t('Failed to load workshop staff.', 'ওয়ার্কশপ কারিগর তালিকা লোড করা যায়নি।'));
      }
    } finally {
      setStaffLoading(false);
    }
  };

  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await adminApi.getUsers();
      const teamOnly = (res.users || []).filter(
        (u: ManagedUser) => u.role === 'admin' || u.role === 'staff'
      );
      setUsers(teamOnly);
    } catch (err: any) {
      if (err?.status !== 401) {
        toast.error(err?.message || t('Failed to load team accounts.', 'টিম অ্যাকাউন্ট লোড করা যায়নি।'));
      }
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (!currentUser?.id) return;
    fetchStaff();
    fetchUsers();
  }, [currentUser?.id]);

  // Role Preset Helper (Canonical Least-Privilege Staff Templates)
  const applyUserPreset = (preset: 'manager' | 'viewer' | 'editor' | 'admin' | 'followup' | 'delivery') => {
    const templateKey =
      preset === 'followup' ? 'orders' : preset === 'editor' ? 'workshop' : preset;
    const tpl = STAFF_ROLE_TEMPLATES[templateKey];
    setSelectedRoleCard(preset);
    setUserFormData(prev => ({
      ...prev,
      title:
        preset === 'delivery'
          ? `Local Delivery & Pickup Staff (${radiusKm}km Zone)`
          : tpl.defaultTitle,
      role: tpl.role,
      staffRole: tpl.staffRole,
      staffSpecialty: tpl.staffSpecialty,
      modules: {
        orders: { ...tpl.modules.orders },
        catalog: { ...tpl.modules.catalog },
        readyMade: { ...tpl.modules.readyMade },
        customers: { ...tpl.modules.customers },
        staff: { ...tpl.modules.staff },
        reports: { ...tpl.modules.reports },
        settings: { ...tpl.modules.settings },
      },
      capabilities: { ...tpl.capabilities },
      canFollowUpOrders: Boolean(tpl.modules.orders.edit),
      canManageCustomizations: Boolean(tpl.modules.catalog.edit),
      canManageCatalog: Boolean(
        tpl.modules.catalog.create || tpl.modules.readyMade.create || tpl.modules.readyMade.edit
      ),
      canManageStaff: Boolean(tpl.staffRole === 'admin' || tpl.modules.staff.manage),
    }));
  };

  const handleOpenAddUser = () => {
    if (!canCreateStaff) return;
    const tpl = STAFF_ROLE_TEMPLATES.workshop;
    setEditingUserId(null);
    setShowAdvancedPerms(false);
    setSelectedRoleCard('editor');
    setUserFormData({
      name: '',
      email: '',
      password: '',
      autoGeneratePassword: true,
      title: tpl.defaultTitle,
      phone: '',
      linkedArtisanId: '',
      role: 'staff',
      active: true,
      staffRole: tpl.staffRole,
      staffSpecialty: tpl.staffSpecialty,
      modules: { ...tpl.modules },
      capabilities: { ...tpl.capabilities },
      canFollowUpOrders: Boolean(tpl.modules.orders.edit),
      canManageCustomizations: Boolean(tpl.modules.catalog.edit),
      canManageCatalog: Boolean(tpl.modules.catalog.create || tpl.modules.readyMade.edit),
      canManageStaff: false,
    });
    setShowUserModal(true);
  };

  const openCreateLoginFromArtisan = (member: any) => {
    if (!canCreateStaff) return;
    const isRider = /rider|delivery|pickup/i.test(String(member.role || ''));
    const tpl = isRider ? STAFF_ROLE_TEMPLATES.delivery : STAFF_ROLE_TEMPLATES.workshop;

    setEditingUserId(null);
    setShowAdvancedPerms(false);
    setSelectedRoleCard(isRider ? 'delivery' : 'editor');
    setUserFormData({
      name: String(member.name || '').trim(),
      email: '',
      password: '',
      autoGeneratePassword: true,
      title: isRider
        ? `Local Delivery & Pickup Staff (${radiusKm}km Zone)`
        : String(member.role || tpl.defaultTitle),
      phone: String(member.phone || '').trim(),
      linkedArtisanId: String(member.id || ''),
      role: 'staff',
      active: member.active !== false,
      staffRole: tpl.staffRole,
      staffSpecialty: tpl.staffSpecialty,
      modules: { ...tpl.modules },
      capabilities: { ...tpl.capabilities },
      canFollowUpOrders: Boolean(tpl.modules.orders.edit),
      canManageCustomizations: Boolean(tpl.modules.catalog.edit),
      canManageCatalog: Boolean(tpl.modules.catalog.create || tpl.modules.readyMade.edit),
      canManageStaff: false,
    });
    setShowUserModal(true);
  };

  const openQuickPasswordReset = (u: ManagedUser) => {
    if (!canEditStaff) return;
    if (u.role === 'admin' && !isMasterAdmin) {
      toast.error(t('Only an Admin can reset an Admin password.', 'শুধুমাত্র অ্যাডমিন অন্য অ্যাডমিনের পাসওয়ার্ড পরিবর্তন করতে পারেন।'));
      return;
    }
    setResetPasswordUser(u);
    setResetAutoGenerate(true);
    setResetPasswordValue('');
  };

  const handleQuickPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser) return;
    if (!resetAutoGenerate && resetPasswordValue.trim().length < 6) {
      toast.error(t('Temporary password must be at least 6 characters.', 'অস্থায়ী পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    setResettingPassword(true);
    try {
      const res = await adminApi.resetUserPassword(
        resetPasswordUser.id,
        resetAutoGenerate ? { autoGenerate: true } : { password: resetPasswordValue.trim() }
      );
      if (res?.temporaryPassword) {
        setOneTimeTempPassword({
          name: resetPasswordUser.name,
          email: resetPasswordUser.email,
          temporaryPassword: res.temporaryPassword,
          role: resetPasswordUser.role === 'admin' ? 'admin' : 'staff',
          isPasswordReset: true,
        });
      }
      setResetPasswordUser(null);
      setResetPasswordValue('');
      setResetAutoGenerate(true);
      fetchUsers();
      toast.success(
        t(
          'Password reset. Previous sessions signed out; staff must change password on next sign-in.',
          'পাসওয়ার্ড রিসেট হয়েছে। আগের সব সেশন লগআউট হয়েছে এবং পরবর্তী লগইনে নতুন পাসওয়ার্ড দিতে হবে।'
        )
      );
    } catch (err: any) {
      toast.error(err?.message || t('Failed to reset password.', 'পাসওয়ার্ড রিসেট করা যায়নি।'));
    } finally {
      setResettingPassword(false);
    }
  };

  const handleOpenEditUser = (u: ManagedUser) => {
    if (!canEditStaff) return;
    if (u.role === 'admin' && !isMasterAdmin) {
      toast.error(t('Only an Admin can edit an Admin account.', 'শুধুমাত্র অ্যাডমিন অন্য অ্যাডমিন অ্যাকাউন্ট এডিট করতে পারেন।'));
      return;
    }
    setEditingUserId(u.id);
    setShowAdvancedPerms(false);
    const resolvedTier = getStaffRoleTier(u);
    const tierDefaults = DEFAULT_ROLE_PERMISSIONS[resolvedTier];
    const userMods: any = u.permissions?.modules;
    const existingModules: GranularPermissions = userMods
      ? {
          orders: { ...tierDefaults.orders, ...(userMods.orders || {}) },
          catalog: { ...tierDefaults.catalog, ...(userMods.catalog || {}) },
          readyMade: { ...tierDefaults.readyMade, ...(userMods.readyMade || {}) },
          customers: { ...tierDefaults.customers, ...(userMods.customers || {}) },
          staff: {
            ...tierDefaults.staff,
            ...(userMods.staff || {}),
            manage: Boolean(userMods.staff?.manage ?? tierDefaults.staff.manage)
          },
          reports: { ...tierDefaults.reports, ...(userMods.reports || {}) },
          settings: { ...tierDefaults.settings, ...(userMods.settings || {}) }
        }
      : { ...tierDefaults };

    const defaultCaps = getDefaultCapabilitiesForSpecialty(resolvedTier, u.permissions?.staffSpecialty);
    const existingCapabilities: StaffCapabilities = {
      canViewAllLocalStops:
        typeof u.permissions?.canViewAllLocalStops === 'boolean'
          ? u.permissions.canViewAllLocalStops
          : defaultCaps.canViewAllLocalStops,
      canViewCustomerContact:
        typeof u.permissions?.canViewCustomerContact === 'boolean'
          ? u.permissions.canViewCustomerContact
          : defaultCaps.canViewCustomerContact,
      canAssignStaff:
        typeof u.permissions?.canAssignStaff === 'boolean'
          ? u.permissions.canAssignStaff
          : defaultCaps.canAssignStaff,
      canManageAlterations:
        typeof u.permissions?.canManageAlterations === 'boolean'
          ? u.permissions.canManageAlterations
          : defaultCaps.canManageAlterations,
      canReversePayment:
        typeof u.permissions?.canReversePayment === 'boolean'
          ? u.permissions.canReversePayment
          : defaultCaps.canReversePayment,
    };

    if (resolvedTier === 'admin') {
      setSelectedRoleCard('admin');
    } else if (resolvedTier === 'manager' || u.permissions?.staffSpecialty === 'manager') {
      setSelectedRoleCard('manager');
    } else if (isDeliveryStaffUser(u)) {
      setSelectedRoleCard('delivery');
    } else if (resolvedTier === 'viewer') {
      setSelectedRoleCard('viewer');
    } else if (u.permissions?.staffSpecialty === 'orders') {
      setSelectedRoleCard('followup');
    } else {
      setSelectedRoleCard('editor');
    }

    setUserFormData({
      name: u.name || '',
      email: u.email || '',
      password: '',
      autoGeneratePassword: false,
      title: u.title || '',
      phone: u.phone || '',
      linkedArtisanId: u.linkedArtisanId || '',
      role: u.role === 'admin' ? 'admin' : 'staff',
      active: u.active !== false,
      staffRole: resolvedTier,
      staffSpecialty: u.permissions?.staffSpecialty,
      modules: existingModules,
      capabilities: existingCapabilities,
      canFollowUpOrders: existingModules.orders.edit,
      canManageCustomizations: existingModules.catalog.edit,
      canManageCatalog: Boolean(existingModules.catalog.create || existingModules.catalog.edit),
      canManageStaff: Boolean(existingModules.staff.manage || resolvedTier === 'admin')
    });
    setShowUserModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userFormData.name.trim() || !userFormData.email.trim()) {
      toast.error(t('Name and Email are required.', 'নাম ও ইমেইল আবশ্যক।'));
      return;
    }

    const trimmedPw = userFormData.password.trim();
    if (!editingUserId && !userFormData.autoGeneratePassword && trimmedPw.length < 6) {
      toast.error(t('Temporary password must be at least 6 characters.', 'অস্থায়ী পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }
    if (editingUserId && trimmedPw.length > 0 && trimmedPw.length < 6) {
      toast.error(t('New password must be at least 6 characters.', 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'));
      return;
    }

    if (userFormData.phone.trim() && !validatePhoneInput(userFormData.phone).valid) {
      toast.error(
        t(
          'Please enter a valid phone number (7–15 digits, numbers only).',
          'সঠিক মোবাইল নম্বর দিন (৭–১৫ সংখ্যার বৈধ নম্বর)।'
        )
      );
      return;
    }

    const isSelf = currentUser?.id === editingUserId;
    const isPrimaryOwner = editingUserId === 'usr-admin-01';

    if (isSelf && userFormData.role !== currentUser?.role) {
      toast.error(t('You cannot change your own role.', 'আপনি নিজের রোল পরিবর্তন করতে পারবেন না।'));
      return;
    }

    if (!isMasterAdmin) {
      if (userFormData.role === 'admin' || userFormData.staffRole === 'admin' || userFormData.modules.staff.manage) {
        toast.error(t('Only an Admin can assign Admin privileges.', 'শুধুমাত্র অ্যাডমিন নতুন অ্যাডমিন তৈরি করতে পারেন।'));
        return;
      }
    }

    setSavingUser(true);
    try {
      const payloadPermissions = {
        staffRole: userFormData.staffRole,
        staffSpecialty: userFormData.role === 'staff' ? userFormData.staffSpecialty : undefined,
        modules: userFormData.modules,
        canFollowUpOrders: Boolean(userFormData.modules.orders.edit),
        canManageCustomizations: Boolean(userFormData.modules.catalog.edit),
        canManageCatalog: Boolean(
          userFormData.modules.catalog.create ||
          userFormData.modules.readyMade.create ||
          userFormData.modules.readyMade.edit
        ),
        canManageStaff: Boolean(userFormData.staffRole === 'admin' || userFormData.modules.staff.manage),
        canViewAllLocalStops: Boolean(userFormData.capabilities.canViewAllLocalStops),
        canViewCustomerContact: Boolean(userFormData.capabilities.canViewCustomerContact),
        canAssignStaff: Boolean(userFormData.capabilities.canAssignStaff),
        canManageAlterations: Boolean(userFormData.capabilities.canManageAlterations),
        canReversePayment: Boolean(userFormData.capabilities.canReversePayment),
      };

      if (editingUserId) {
        const updatedPassword = userFormData.password.trim();
        await adminApi.updateUser(editingUserId, {
          name: userFormData.name.trim(),
          title: userFormData.title.trim(),
          phone: userFormData.phone.trim(),
          linkedArtisanId: userFormData.linkedArtisanId || null,
          role: isSelf || isPrimaryOwner ? undefined : userFormData.role,
          active: isSelf || isPrimaryOwner ? undefined : userFormData.active,
          ...(updatedPassword ? { password: updatedPassword } : {}),
          permissions: isSelf || isPrimaryOwner ? undefined : payloadPermissions
        });
        toast.success(
          updatedPassword
            ? t('Team member updated! They must change password on next sign-in.', 'স্টাফ আপডেট হয়েছে! পরবর্তী লগইনে নতুন পাসওয়ার্ড দিতে হবে।')
            : t('Team member updated!', 'স্টাফের তথ্য ও পারমিশন আপডেট হয়েছে!')
        );
      } else {
        const res = await adminApi.addUser({
          name: userFormData.name.trim(),
          email: userFormData.email.trim(),
          ...(userFormData.autoGeneratePassword
            ? { autoGeneratePassword: true }
            : { password: trimmedPw }),
          title: userFormData.title.trim(),
          phone: userFormData.phone.trim(),
          linkedArtisanId: userFormData.linkedArtisanId || null,
          role: userFormData.role,
          active: userFormData.active,
          permissions: payloadPermissions
        });
        if (res?.temporaryPassword) {
          setOneTimeTempPassword({
            name: userFormData.name.trim(),
            email: userFormData.email.trim().toLowerCase(),
            temporaryPassword: res.temporaryPassword,
            role: userFormData.role,
            isPasswordReset: false,
          });
        }
        toast.success(
          t(
            'Staff account created! Staff must set a personal password on first sign-in.',
            'নতুন স্টাফ অ্যাকাউন্ট তৈরি হয়েছে! প্রথম লগইনে পাসওয়ার্ড পরিবর্তন করতে হবে।'
          )
        );
      }

      setShowUserModal(false);
      setEditingUserId(null);
      fetchUsers();
      fetchStaff();
    } catch (err: any) {
      console.error('Save user failed:', err);
      toast.error(err?.message || t('Operation failed.', 'কাজটি সম্পন্ন করা যায়নি।'));
    } finally {
      setSavingUser(false);
    }
  };

  const handleCopyOneTimePassword = () => {
    if (!oneTimeTempPassword) return;
    navigator.clipboard?.writeText(oneTimeTempPassword.temporaryPassword);
    toast.success(
      t(
        'Temporary password copied. Share securely — it will not be shown again.',
        'অস্থায়ী পাসওয়ার্ড কপি হয়েছে। নিরাপদ মাধ্যমে দিন — এটি আর দেখানো হবে না।'
      )
    );
  };

  const handleToggleUserActive = async (targetUser: ManagedUser) => {
    if (!canEditStaff) return;
    if (targetUser.id === 'usr-admin-01' || targetUser.id === currentUser?.id) return;
    if (targetUser.role === 'admin' && !isMasterAdmin) return;

    const nextStatus = targetUser.active === false;
    try {
      await adminApi.updateUser(targetUser.id, { active: nextStatus });
      setUsers(prev =>
        prev.map(u => (u.id === targetUser.id ? { ...u, active: nextStatus } : u))
      );
      fetchStaff();
      toast.success(
        nextStatus
          ? t('Account activated', 'অ্যাকাউন্ট সচল করা হয়েছে')
          : t('Account suspended', 'অ্যাকাউন্ট সাময়িকভাবে বন্ধ করা হয়েছে')
      );
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update status', 'স্ট্যাটাস আপডেট করা যায়নি'));
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (!canDeleteStaff) return;
    try {
      await adminApi.deleteUser(id);
      setUsers(prev => prev.filter(u => u.id !== id));
      setDeleteConfirmId(null);
      fetchStaff();
      toast.success(t('Team account removed', 'টিম অ্যাকাউন্ট মুছে ফেলা হয়েছে'));
    } catch (err: any) {
      setDeleteConfirmId(null);
      toast.error(
        err?.message ||
          t(
            'Cannot remove account while active orders/tasks are assigned. Suspend instead.',
            'সক্রিয় কাজ চালু থাকায় অ্যাকাউন্ট মুছে ফেলা যায়নি। এর বদলে অ্যাকাউন্টটি বন্ধ (Suspend) করুন।'
          )
      );
    }
  };

  // Artisan Modal Handlers (Add & Edit)
  const openAddArtisan = () => {
    if (!canCreateStaff) return;
    setEditingArtisanId(null);
    setArtisanName('');
    setArtisanRole('Master Tailor');
    setArtisanPhone('');
    setArtisanExperience('5');
    setShowArtisanModal(true);
  };

  const openEditArtisan = (member: any) => {
    if (!canEditStaff) return;
    setEditingArtisanId(member.id);
    setArtisanName(member.name || '');
    setArtisanRole(member.role || 'Master Tailor');
    setArtisanPhone(member.phone || '');
    setArtisanExperience(String(member.experienceYears ?? 1));
    setShowArtisanModal(true);
  };

  const handleSaveArtisan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artisanName.trim() || !artisanPhone.trim()) {
      toast.error(t('Name and phone are required.', 'নাম ও ফোন নম্বর আবশ্যক।'));
      return;
    }
    if (!validatePhoneInput(artisanPhone).valid) {
      toast.error(
        t(
          'Please enter a valid phone number (7–15 digits, numbers only).',
          'সঠিক মোবাইল নম্বর দিন (৭–১৫ সংখ্যার বৈধ নম্বর)।'
        )
      );
      return;
    }
    setSavingArtisan(true);
    try {
      if (editingArtisanId) {
        await adminApi.updateStaff(editingArtisanId, {
          name: artisanName.trim(),
          role: artisanRole,
          phone: artisanPhone.trim(),
          experienceYears: Math.max(0, Number(artisanExperience) || 0)
        });
        toast.success(t('Artisan updated!', 'কারিগরের তথ্য আপডেট হয়েছে!'));
      } else {
        await adminApi.addStaff({
          name: artisanName.trim(),
          role: artisanRole,
          phone: artisanPhone.trim(),
          experienceYears: Math.max(0, Number(artisanExperience) || 1)
        });
        toast.success(t('Artisan added!', 'নতুন কারিগর যোগ করা হয়েছে!'));
      }
      setShowArtisanModal(false);
      setEditingArtisanId(null);
      fetchStaff();
      fetchUsers();
    } catch (err: any) {
      toast.error(err?.message || t('Could not save artisan.', 'কারিগরের তথ্য সংরক্ষণ করা যায়নি।'));
    } finally {
      setSavingArtisan(false);
    }
  };

  const toggleStaffActive = async (id: string, currentActive: boolean) => {
    if (!canEditStaff) return;
    try {
      await adminApi.updateStaff(id, { active: !currentActive });
      setStaff(prev => prev.map(s => (s.id === id ? { ...s, active: !currentActive } : s)));
      fetchUsers();
      toast.success(t('Duty status updated', 'ডিউটি স্ট্যাটাস আপডেট হয়েছে'));
    } catch (err: any) {
      toast.error(err?.message || t('Failed to update duty status', 'স্ট্যাটাস আপডেট করা যায়নি'));
    }
  };

  const handleDeleteArtisan = async (id: string) => {
    if (!canDeleteStaff) return;
    try {
      await adminApi.deleteStaff(id);
      setStaff(prev => prev.filter(s => s.id !== id));
      setDeleteArtisanConfirmId(null);
      toast.success(t('Artisan removed', 'কারিগর তালিকা থেকে সরানো হয়েছে'));
    } catch (err: any) {
      setDeleteArtisanConfirmId(null);
      toast.error(
        err?.message ||
          t(
            'Cannot remove artisan while active orders are assigned. Set On Leave instead.',
            'সক্রিয় অর্ডার চালু থাকায় কারিগর মুছে ফেলা যায়নি। এর বদলে ছুটিতে দিন।'
          )
      );
    }
  };

  const formatArtisanRole = (role: string) => {
    const found = ARTISAN_ROLES.find(r => r.value === role);
    return found ? t(found.labelEn, found.labelBn) : role;
  };

  // Team Counts & Filtering
  const teamMetrics = useMemo(() => {
    const adminsAndManagers = users.filter(u => {
      const tier = getStaffRoleTier(u);
      return tier === 'admin' || tier === 'manager';
    }).length;
    const deliveryCount = users.filter(u => isDeliveryStaffUser(u)).length;
    const activeCount = users.filter(u => u.active !== false).length;
    return {
      total: users.length,
      adminsAndManagers,
      deliveryCount,
      activeCount
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      if (activeOnlyFilter && u.active === false) return false;

      const q = userSearch.trim().toLowerCase();
      if (q) {
        const hit =
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.title || '').toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q);
        if (!hit) return false;
      }

      const tier = getStaffRoleTier(u);
      const isDelivery = isDeliveryStaffUser(u);

      if (userFilter === 'leadership') return tier === 'admin' || tier === 'manager';
      if (userFilter === 'admin') return tier === 'admin';
      if (userFilter === 'manager') return tier === 'manager';
      if (userFilter === 'delivery') return isDelivery;
      if (userFilter === 'workshop') return tier === 'editor' && !isDelivery;
      if (userFilter === 'viewer') return tier === 'viewer';
      return true;
    });
  }, [users, userSearch, userFilter, activeOnlyFilter]);

  const filteredArtisans = useMemo(() => {
    return staff.filter(member => {
      if (artisanRoleFilter !== 'all' && member.role !== artisanRoleFilter) return false;
      const q = artisanSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        (member.name || '').toLowerCase().includes(q) ||
        (member.phone || '').toLowerCase().includes(q) ||
        (member.role || '').toLowerCase().includes(q)
      );
    });
  }, [staff, artisanSearch, artisanRoleFilter]);

  const getRoleDisplay = (u: ManagedUser) => {
    const tier = getStaffRoleTier(u);
    if (u.id === 'usr-admin-01') return t('Shop Owner (Admin)', 'দোকানের মালিক (অ্যাডমিন)');
    if (tier === 'admin') return t('Admin', 'অ্যাডমিন');
    if (tier === 'manager') return t('Manager', 'ম্যানেজার');
    if (isDeliveryStaffUser(u)) return t('Delivery & Pickup', 'ডেলিভারি ও পিকআপ');
    if (tier === 'editor') return t('Workshop Staff', 'ওয়ার্কশপ স্টাফ');
    return t('View-Only', 'ভিউ-অনলি');
  };

  const getAccessSummary = (u: ManagedUser): string => {
    const tier = getStaffRoleTier(u);
    if (u.id === 'usr-admin-01') {
      return t('Full owner access (protected)', 'দোকানের মূল মালিক — পূর্ণ এক্সেস (সুরক্ষিত)');
    }
    if (tier === 'admin') {
      return t('Full access to all modules & settings', 'সব মডিউল ও সেটিংসে পূর্ণ এক্সেস');
    }
    if (isDeliveryStaffUser(u)) {
      const extras: string[] = [];
      if (hasStaffCapability(u, 'canViewAllLocalStops')) extras.push(t('Dispatch Cover', 'অল লোকাল'));
      if (hasStaffCapability(u, 'canManageAlterations')) extras.push(t('Alterations', 'অলটারেশন'));
      return extras.length > 0
        ? `${t('Assigned local stops', 'নির্ধারিত লোকাল স্টপ')} · ${extras.join(' · ')}`
        : t('Assigned local pickups & deliveries only', 'শুধু নির্ধারিত লোকাল পিকআপ ও ডেলিভারি');
    }
    if (tier === 'viewer') {
      return t('Read-only access to orders & catalog (contact redacted)', 'অর্ডার ও ক্যাটালগ শুধু দেখার অনুমতি (গ্রাহকের নম্বর গোপন)');
    }
    const items: string[] = [];
    const mods = u.permissions?.modules;
    if (mods?.orders?.view) {
      if (u.permissions?.staffSpecialty === 'workshop') {
        items.push(t('Own workshop jobs & measurements', 'নিজের ওয়ার্কশপ কাজ ও মাপ'));
      } else if (mods?.orders?.edit ?? u.permissions?.canFollowUpOrders) {
        items.push(t('Orders (View/Edit)', 'অর্ডার (দেখা/সম্পাদনা)'));
      } else {
        items.push(t('Orders (View)', 'অর্ডার (শুধু দেখা)'));
      }
    }
    if (mods?.customers?.view || mods?.customers?.create || mods?.customers?.edit) {
      items.push(t('Customers', 'গ্রাহক তালিকা'));
    }
    if (hasStaffCapability(u, 'canAssignStaff')) {
      items.push(t('Assign Staff', 'স্টাফ অ্যাসাইন'));
    }
    if (hasStaffCapability(u, 'canManageAlterations')) {
      items.push(t('Alterations', 'অলটারেশন'));
    }
    if (hasStaffCapability(u, 'canReversePayment')) {
      items.push(t('Reverse Payments', 'পেমেন্ট রিভার্স'));
    }
    if (
      mods?.catalog?.create ||
      mods?.catalog?.edit ||
      mods?.readyMade?.create ||
      mods?.readyMade?.edit ||
      u.permissions?.canManageCatalog
    ) {
      items.push(t('Products & Stock Edit', 'প্রোডাক্ট ও স্টক এডিট'));
    } else if (mods?.catalog?.view || mods?.readyMade?.view) {
      items.push(t('Catalog (View)', 'ক্যাটালগ (দেখা)'));
    }
    if (mods?.reports?.view) {
      items.push(t('Reports', 'রিপোর্ট'));
    }
    if (mods?.staff?.manage || u.permissions?.canManageStaff) {
      items.push(t('Team Admin', 'টিম ম্যানেজ'));
    }
    return items.length > 0
      ? items.join(' · ')
      : t('Standard staff view access', 'সাধারণ স্টাফ এক্সেস');
  };

  return (
    <div className="space-y-5 sm:space-y-6 w-full min-w-0">
      {/* Header & URL-Synced Tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        {!embedded ? (
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#1E293B] shrink-0" />
              <span>{t('Team, Permissions & Artisans', 'টিম, পারমিশন ও কারিগর তালিকা')}</span>
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              {t(
                'Manage staff login accounts, role permissions, and workshop tailors or riders.',
                'স্টাফ লগইন অ্যাকাউন্ট, পারমিশন ও ওয়ার্কশপের কারিগর-রাইডার তালিকা পরিচালনা করুন।'
              )}
            </p>
          </div>
        ) : (
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              {t('Team Accounts & Workshop Artisans', 'স্টাফ অ্যাকাউন্ট ও ওয়ার্কশপ কারিগর')}
            </h2>
            <p className="text-xs text-[#475569] mt-0.5">
              {t(
                'Control who can log in, what each staff member can do, and manage your tailors and riders.',
                'কারা লগইন করতে পারবে, কী কাজ করতে পারবে এবং কারিগর-রাইডার তালিকা পরিচালনা করুন।'
              )}
            </p>
          </div>
        )}

        <div className="flex items-center gap-1 bg-[#EFECE6] p-1 rounded-2xl border border-[#DCE0E6] text-xs shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => handleSwitchTab('users')}
            className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'users'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>{t('Team Accounts', 'টিম অ্যাকাউন্ট')}</span>
            <span className="font-mono tabular-nums text-[11px] opacity-85">({users.length})</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('artisans')}
            className={`flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              activeTab === 'artisans'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Scissors className="w-4 h-4 shrink-0" />
            <span>{t('Workshop Artisans', 'কারিগর তালিকা')}</span>
            <span className="font-mono tabular-nums text-[11px] opacity-85">({staff.length})</span>
          </button>
        </div>
      </div>

      {/* Read-Only RBAC Notice */}
      {isReadOnly && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-[#EFECE6] border border-[#DCE0E6] text-[#334155] text-xs">
          <ShieldAlert className="w-4 h-4 text-[#1E293B] shrink-0 mt-0.5" />
          <span>
            {t(
              'You have read-only access to Team & Permissions. Only administrators can add or modify staff accounts.',
              'আপনার শুধুমাত্র টিম তালিকা দেখার অনুমতি রয়েছে। স্টাফ যোগ বা পরিবর্তন করতে মালিকের অনুমতি প্রয়োজন।'
            )}
          </span>
        </div>
      )}

      {/* Security note: Temporary passwords are never shown in persistent banners or shared over WhatsApp. */}

      {/* ========================================================
          TAB 1: TEAM ACCOUNTS & PERMISSIONS
      ======================================================== */}
      {activeTab === 'users' && (
        <div className="space-y-3.5">
          {/* Compact Collapsible Staff Portal Link Bar (Saves Vertical Space on Mobile) */}
          <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden">
            <div className="px-3.5 py-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPortalBarExpanded(prev => !prev)}
                className="min-h-[44px] flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                aria-expanded={portalBarExpanded}
              >
                <Navigation className="w-4 h-4 text-[#1E293B] shrink-0" />
                <span className="text-xs font-bold text-[#0F172A] truncate">
                  {t('Staff Portal Link', 'স্টাফ পোর্টাল লিংক')}
                </span>
                <span className="hidden sm:inline text-[11px] font-mono text-[#64748B] truncate">
                  (/staff)
                </span>
                {portalBarExpanded ? (
                  <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const staffUrl = `${window.location.origin}/staff`;
                  navigator.clipboard?.writeText(staffUrl);
                  toast.success(t('Staff Portal URL copied!', 'স্টাফ পোর্টাল লিংক কপি হয়েছে!'));
                }}
                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copy Link', 'লিংক কপি')}</span>
              </button>
            </div>

            {portalBarExpanded && (
              <div className="px-3.5 pb-3 pt-2 border-t border-[#E5E2DC] bg-[#F6F4EF]/70 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <code className="min-w-0 flex-1 truncate px-2.5 py-2 rounded-xl bg-[#FCFBF8] border border-[#DCE0E6] text-[11px] font-mono text-[#334155]">
                  {typeof window !== 'undefined' ? `${window.location.origin}/staff` : '/staff'}
                </code>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `${shopSettings?.shopName || 'Digital Dorji'} - স্টাফ ও ডেলিভারি লগইন লিংক:\n${
                      typeof window !== 'undefined' ? `${window.location.origin}/staff` : '/staff'
                    }`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>{t('Share on WhatsApp', 'হোয়াটসঅ্যাপে শেয়ার')}</span>
                </a>
              </div>
            )}
          </div>

          {/* Compact 2x2 Mobile / 4-Col Desktop Clickable KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setUserFilter('all');
                setActiveOnlyFilter(false);
              }}
              className={`px-3 py-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer ${
                userFilter === 'all' && !activeOnlyFilter
                  ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:bg-[#F6F4EF] text-[#0F172A]'
              }`}
            >
              <span className={`text-[11px] font-semibold block truncate ${userFilter === 'all' && !activeOnlyFilter ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                {t('Total Team', 'মোট টিম')}
              </span>
              <span className="text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 block">
                {teamMetrics.total}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserFilter('leadership');
                setActiveOnlyFilter(false);
              }}
              className={`px-3 py-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer ${
                userFilter === 'leadership'
                  ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:bg-[#F6F4EF] text-[#0F172A]'
              }`}
            >
              <span className={`text-[11px] font-semibold block truncate ${userFilter === 'leadership' ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                {t('Admins & Managers', 'অ্যাডমিন ও ম্যানেজার')}
              </span>
              <span className="text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 block">
                {teamMetrics.adminsAndManagers}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserFilter('delivery');
                setActiveOnlyFilter(false);
              }}
              className={`px-3 py-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer ${
                userFilter === 'delivery'
                  ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:bg-[#F6F4EF] text-[#0F172A]'
              }`}
            >
              <span className={`text-[11px] font-semibold block truncate ${userFilter === 'delivery' ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                {t('Delivery Staff', 'ডেলিভারি স্টাফ')}
              </span>
              <span className="text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 block">
                {teamMetrics.deliveryCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUserFilter('all');
                setActiveOnlyFilter(prev => !prev);
              }}
              className={`px-3 py-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer ${
                activeOnlyFilter
                  ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                  : 'bg-[#FCFBF8] border-[#DCE0E6] hover:bg-[#F6F4EF] text-[#0F172A]'
              }`}
            >
              <span className={`text-[11px] font-semibold block truncate ${activeOnlyFilter ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                {t('Active Accounts', 'সচল অ্যাকাউন্ট')}
              </span>
              <span className="text-lg sm:text-xl font-bold font-mono tabular-nums mt-0.5 block">
                {teamMetrics.activeCount}
              </span>
            </button>
          </div>

          {/* Search, 6-Role Filter Strip & Add User Bar */}
          <div className="bg-[#FCFBF8] p-3.5 rounded-2xl border border-[#DCE0E6] space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  placeholder={t('Search team by name, email, phone, or title...', 'নাম, ইমেইল, ফোন বা পদবী দিয়ে খুঁজুন...')}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
                {userSearch && (
                  <button
                    type="button"
                    onClick={() => setUserSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    aria-label={t('Clear search', 'খোঁজা মুছুন')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canCreateStaff && (
                  <button
                    type="button"
                    onClick={handleOpenAddUser}
                    className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{t('Add Staff Account', 'নতুন স্টাফ যোগ করুন')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={fetchUsers}
                  className="min-h-[44px] min-w-[44px] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] flex items-center justify-center cursor-pointer"
                  title={t('Refresh', 'রিফ্রেশ')}
                  aria-label={t('Refresh', 'রিফ্রেশ')}
                >
                  <RefreshCw className={`w-4 h-4 ${usersLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Horizontally Scrollable 6-Role Filter Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {(
                [
                  { id: 'all', en: 'All', bn: 'সব' },
                  { id: 'admin', en: 'Admins', bn: 'অ্যাডমিন' },
                  { id: 'manager', en: 'Managers', bn: 'ম্যানেজার' },
                  { id: 'workshop', en: 'Workshop', bn: 'ওয়ার্কশপ' },
                  { id: 'delivery', en: 'Delivery', bn: 'ডেলিভারি' },
                  { id: 'viewer', en: 'View-Only', bn: 'ভিউ-অনলি' },
                ] as { id: UserRoleFilter; en: string; bn: string }[]
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setUserFilter(tab.id);
                    setActiveOnlyFilter(false);
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    userFilter === tab.id && !activeOnlyFilter
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#F6F4EF] text-[#334155] border border-[#DCE0E6] hover:bg-[#EFECE6]'
                  }`}
                >
                  {t(tab.en, tab.bn)}
                </button>
              ))}

              {(userSearch || userFilter !== 'all' || activeOnlyFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setUserSearch('');
                    setUserFilter('all');
                    setActiveOnlyFilter(false);
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#475569] hover:text-[#0F172A] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('Reset', 'রিসেট')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Team User Cards List */}
          <div className="space-y-3">
            {usersLoading ? (
              <div className="p-10 text-center bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] text-xs text-[#475569]">
                <RefreshCw className="w-6 h-6 animate-spin text-[#1E293B] mx-auto mb-2" />
                {t('Loading team accounts...', 'টিম অ্যাকাউন্ট লোড হচ্ছে...')}
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-8 text-center bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] space-y-2">
                <Users className="w-8 h-8 text-[#94A3B8] mx-auto" />
                <p className="text-xs text-[#475569] font-medium">
                  {t('No team accounts match your filter.', 'ফিল্টার অনুযায়ী কোনো টিম অ্যাকাউন্ট পাওয়া যায়নি।')}
                </p>
              </div>
            ) : (
              filteredUsers.map(u => {
                const isPrimaryAdmin = u.id === 'usr-admin-01';
                const isSelf = currentUser?.id === u.id;
                const isProtectedAdmin = u.role === 'admin' && !isMasterAdmin;
                const isActive = u.active !== false;
                const telHref = cleanPhoneForTel(u.phone);
                const whatsappHref = buildWhatsAppOrderUrl(u.phone);
                const canEditThisRow = canEditStaff && !isProtectedAdmin;
                const activeTaskCount = Number(u.activeAssigned ?? 0);
                const breakdownText = formatWorkloadBreakdown(u.workloadBreakdown, t);

                return (
                  <div
                    key={u.id}
                    className={`p-3.5 sm:p-4 bg-[#FCFBF8] rounded-2xl border transition-colors ${
                      isActive ? 'border-[#DCE0E6]' : 'border-rose-200 bg-rose-50/30'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
                      {/* Avatar & Clean Unboxed Metadata */}
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          aria-label={u.name}
                          className="w-10 h-10 rounded-full bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center text-sm font-bold font-serif-title shrink-0"
                        >
                          {(u.name || 'S').trim().charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm sm:text-base font-bold text-[#0F172A] font-serif-title">
                              {u.name}
                            </h3>
                            {isSelf && (
                              <span className="text-[11px] font-semibold text-emerald-800">
                                ({t('You', 'আপনি')})
                              </span>
                            )}
                            {activeTaskCount > 0 && (
                              <span className="text-[11px] font-semibold font-mono tabular-nums text-amber-800">
                                · {activeTaskCount} {t('active', 'চলমান')}
                              </span>
                            )}
                          </div>

                          {/* Clean zero-pill metadata line */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#475569] mt-0.5">
                            <span className="font-semibold text-[#1E293B]">{getRoleDisplay(u)}</span>
                            <span aria-hidden="true">·</span>
                            <span className={isActive ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                              {isActive ? t('Active', 'সচল') : t('Suspended', 'নিষ্ক্রিয়')}
                            </span>
                            {u.mustChangePassword && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-800 font-semibold">
                                  {t('Must change password', 'পাসওয়ার্ড পরিবর্তন বাকি')}
                                </span>
                              </>
                            )}
                            {u.role === 'staff' && (isDeliveryStaffUser(u) || u.permissions?.staffSpecialty === 'workshop' || getStaffRoleTier(u) === 'editor') && (
                              <>
                                <span aria-hidden="true">·</span>
                                {u.linkedArtisanId || u.linkedArtisanName ? (
                                  <span className="text-emerald-800 font-semibold">
                                    {t('Linked:', 'লিংকড:')} {u.linkedArtisanName || u.linkedArtisanId}
                                  </span>
                                ) : (
                                  <span className="text-amber-800 font-semibold">
                                    {t('Not linked to artisan/rider', 'কারিগর/রাইডার লিংক নেই')}
                                  </span>
                                )}
                              </>
                            )}
                            {u.title && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{u.title}</span>
                              </>
                            )}
                          </div>

                          {/* Contact Info Line */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569] mt-1">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] break-all">
                              <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                              {u.email}
                            </span>
                            {u.phone && (
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px]">
                                <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                                {u.phone}
                              </span>
                            )}
                          </div>

                          {/* Live Workload Breakdown (Orders · Pickups · Alterations) */}
                          {breakdownText && (
                            <p className="text-[11px] font-semibold text-amber-900 mt-1 font-mono tabular-nums">
                              {t('Active tasks:', 'চলমান কাজ:')} {breakdownText}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Organized Action Buttons (44px+ Mobile Touch Targets) */}
                      <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto lg:justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#ECE8E0]">
                        {telHref && (
                          <a
                            href={`tel:${telHref}`}
                            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            title={t('Call', 'কল করুন')}
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{t('Call', 'কল')}</span>
                          </a>
                        )}

                        {whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            title={t('Message on WhatsApp', 'হোয়াটসঅ্যাপ মেসেজ')}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{t('WhatsApp', 'হোয়াটসঅ্যাপ')}</span>
                          </a>
                        )}

                        {canEditThisRow && (
                          <button
                            type="button"
                            onClick={() => openQuickPasswordReset(u)}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#1E293B] border border-[#C5CBD4] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                            title={t('Quick Password Reset', 'দ্রুত পাসওয়ার্ড পরিবর্তন')}
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>{t('Password', 'পাসওয়ার্ড')}</span>
                          </button>
                        )}

                        {canEditThisRow && !isPrimaryAdmin && !isSelf && (
                          <button
                            type="button"
                            onClick={() => handleToggleUserActive(u)}
                            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                              isActive
                                ? 'bg-[#F6F4EF] hover:bg-rose-50 text-[#334155] hover:text-rose-800 border-[#C5CBD4]'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {isActive ? t('Suspend', 'বন্ধ করুন') : t('Activate', 'চালু করুন')}
                          </button>
                        )}

                        {canEditThisRow && (
                          <button
                            type="button"
                            onClick={() => handleOpenEditUser(u)}
                            className="min-h-[44px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>{t('Edit', 'এডিট')}</span>
                          </button>
                        )}

                        {canDeleteStaff && !isPrimaryAdmin && !isSelf && !isProtectedAdmin && (
                          deleteConfirmId === u.id ? (
                            <div className="flex items-center gap-1.5">
                              {activeTaskCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteConfirmId(null);
                                    handleToggleUserActive(u);
                                  }}
                                  className="min-h-[44px] px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {t('Suspend Instead', 'বন্ধ করুন')}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u.id)}
                                  className="min-h-[44px] px-3 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  {t('Confirm', 'হ্যাঁ, মুছুন')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(null)}
                                className="min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#334155] rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                {t('Cancel', 'না')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId(u.id)}
                              className="min-h-[44px] min-w-[44px] text-[#64748B] hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                              title={t('Remove account', 'অ্যাকাউন্ট মুছুন')}
                              aria-label={t('Remove account', 'অ্যাকাউন্ট মুছুন')}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Clean 1-Line Access Summary (Edit Permissions Safely Inside Edit Modal) */}
                    <div className="mt-2.5 pt-2.5 border-t border-[#E5E2DC] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                      <span>
                        <strong className="text-[#334155]">{t('Access:', 'এক্সেস:')}</strong>{' '}
                        {getAccessSummary(u)}
                      </span>
                      {deleteConfirmId === u.id && activeTaskCount > 0 && (
                        <span className="text-amber-800 font-semibold">
                          {t(
                            `${activeTaskCount} active task(s) assigned — suspend or reassign before deleting.`,
                            `${activeTaskCount}টি সক্রিয় কাজ চালু আছে — ডিলিট না করে বন্ধ (Suspend) করুন।`
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: WORKSHOP ARTISANS & TAILORS ROSTER
      ======================================================== */}
      {activeTab === 'artisans' && (
        <div className="space-y-4">
          {/* Search, Role Filter & Add Artisan Controls */}
          <div className="bg-[#FCFBF8] p-3.5 rounded-2xl border border-[#DCE0E6] space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={artisanSearch}
                  onChange={e => setArtisanSearch(e.target.value)}
                  placeholder={t('Search artisan by name or phone...', 'কারিগরের নাম বা ফোন দিয়ে খুঁজুন...')}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                />
                {artisanSearch && (
                  <button
                    type="button"
                    onClick={() => setArtisanSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    aria-label={t('Clear search', 'খোঁজা মুছুন')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canCreateStaff && (
                  <button
                    type="button"
                    onClick={openAddArtisan}
                    className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{t('Add Artisan', 'নতুন কারিগর যোগ করুন')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={fetchStaff}
                  className="min-h-[44px] min-w-[44px] bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] flex items-center justify-center cursor-pointer"
                  title={t('Refresh', 'রিফ্রেশ')}
                  aria-label={t('Refresh', 'রিফ্রেশ')}
                >
                  <RefreshCw className={`w-4 h-4 ${staffLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Bangla Role Filter Strip (44px Mobile Touch Targets) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => setArtisanRoleFilter('all')}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  artisanRoleFilter === 'all'
                    ? 'bg-[#1E293B] text-[#FCFBF8]'
                    : 'bg-[#F6F4EF] text-[#334155] border border-[#DCE0E6] hover:bg-[#EFECE6]'
                }`}
              >
                {t('All Roles', 'সব ভূমিকা')}
              </button>
              {ARTISAN_ROLES.map(r => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setArtisanRoleFilter(r.value)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    artisanRoleFilter === r.value
                      ? 'bg-[#1E293B] text-[#FCFBF8]'
                      : 'bg-[#F6F4EF] text-[#334155] border border-[#DCE0E6] hover:bg-[#EFECE6]'
                  }`}
                >
                  {t(r.labelEn, r.labelBn)}
                </button>
              ))}
            </div>
          </div>

          {staffLoading ? (
            <div className="p-10 text-center bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] text-xs text-[#475569]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#1E293B] mx-auto mb-2" />
              {t('Loading artisans...', 'কারিগর তালিকা লোড হচ্ছে...')}
            </div>
          ) : filteredArtisans.length === 0 ? (
            <div className="p-10 text-center bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] space-y-3">
              <Scissors className="w-8 h-8 text-[#94A3B8] mx-auto" />
              <p className="text-xs text-[#475569] font-medium">
                {staff.length === 0
                  ? t(
                      'No workshop tailors or riders added yet. Add your first artisan to assign orders.',
                      'এখনও কোনো কারিগর বা রাইডার যোগ করা হয়নি। অর্ডার অ্যাসাইন করতে প্রথম কারিগর যোগ করুন।'
                    )
                  : t('No artisans match your search or role filter.', 'আপনার খোঁজা বা ফিল্টার অনুযায়ী কোনো কারিগর পাওয়া যায়নি।')}
              </p>
              {staff.length === 0 && canCreateStaff && (
                <button
                  type="button"
                  onClick={openAddArtisan}
                  className="min-h-[44px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{t('Add First Artisan', 'প্রথম কারিগর যোগ করুন')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredArtisans.map(member => {
                const telHref = cleanPhoneForTel(member.phone);
                const whatsappHref = buildWhatsAppOrderUrl(member.phone);
                const activeCount = Number(member.activeAssigned ?? 0);
                const completedCount = Number(member.ordersCompleted ?? 0);
                const artisanBreakdown = formatWorkloadBreakdown(member.workloadBreakdown, t);

                return (
                  <div
                    key={member.id}
                    className={`bg-[#FCFBF8] rounded-2xl border p-4 space-y-3.5 flex flex-col justify-between ${
                      member.active ? 'border-[#DCE0E6]' : 'border-[#C5CBD4] bg-[#F6F4EF]/80'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-[#475569] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>{formatArtisanRole(member.role)}</span>
                            <span aria-hidden="true">·</span>
                            <span className={member.active ? 'text-emerald-700' : 'text-amber-700'}>
                              {member.active ? t('On Duty', 'ডিউটিতে আছেন') : t('On Leave', 'ছুটিতে আছেন')}
                            </span>
                            {member.isLinked || member.hasLoginAccount ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-800 font-semibold">
                                  {member.linkedUserName
                                    ? `${t('Linked:', 'লিংকড:')} ${member.linkedUserName}`
                                    : t('Login Linked', 'লগইন লিংকড')}
                                </span>
                              </>
                            ) : (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-800 font-semibold">
                                  {t('Not linked', 'লিংক করা নেই')}
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-[#0F172A] mt-0.5 truncate">
                            {member.name}
                          </h3>
                          <span className="text-xs text-[#475569] font-mono tabular-nums block mt-0.5">
                            {member.phone}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {telHref && (
                            <a
                              href={`tel:${telHref}`}
                              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] flex items-center justify-center"
                              title={t('Call artisan', 'কল করুন')}
                              aria-label={t('Call artisan', 'কল করুন')}
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          )}
                          {whatsappHref && (
                            <a
                              href={whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 flex items-center justify-center"
                              title={t('Message on WhatsApp', 'হোয়াটসঅ্যাপ মেসেজ')}
                              aria-label={t('Message on WhatsApp', 'হোয়াটসঅ্যাপ মেসেজ')}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Real Live Workload Metrics (Orders, Pickups, Deliveries & Alterations) */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                          <span className="text-[10px] text-[#475569] block font-semibold">
                            {t('Experience', 'অভিজ্ঞতা')}
                          </span>
                          <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums mt-0.5 block">
                            {member.experienceYears || 0} {t('yr', 'বছর')}
                          </span>
                        </div>
                        <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                          <span className="text-[10px] text-[#475569] block font-semibold">
                            {t('Active', 'চলমান')}
                          </span>
                          <span className={`text-sm font-bold font-mono tabular-nums mt-0.5 block ${activeCount > 0 ? 'text-amber-800' : 'text-[#0F172A]'}`}>
                            {activeCount}
                          </span>
                        </div>
                        <div className="p-2 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6]">
                          <span className="text-[10px] text-[#475569] block font-semibold">
                            {t('Completed', 'সম্পন্ন')}
                          </span>
                          <span className="text-sm font-bold text-emerald-700 font-mono tabular-nums mt-0.5 block">
                            {completedCount}
                          </span>
                        </div>
                      </div>

                      {artisanBreakdown && (
                        <p className="text-[11px] font-semibold text-amber-900 font-mono tabular-nums">
                          {t('Active split:', 'চলমান কাজ:')} {artisanBreakdown}
                        </p>
                      )}
                    </div>

                    {/* Artisan Action Footer */}
                    {(canCreateStaff || canEditStaff || canDeleteStaff) && (
                      <div className="pt-3 border-t border-[#E5E2DC] space-y-2">
                        {!member.hasLoginAccount && canCreateStaff && (
                          <button
                            type="button"
                            onClick={() => openCreateLoginFromArtisan(member)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{t('Create Login Account', 'লগইন অ্যাকাউন্ট তৈরি করুন')}</span>
                          </button>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {canEditStaff && (
                            <button
                              type="button"
                              onClick={() => toggleStaffActive(member.id, member.active)}
                              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-xs font-semibold text-[#0F172A] cursor-pointer whitespace-nowrap"
                            >
                              {member.active ? t('Set On Leave', 'ছুটিতে দিন') : t('Set On Duty', 'ডিউটিতে দিন')}
                            </button>
                          )}

                          <div className="flex items-center gap-1.5 ml-auto">
                            {canEditStaff && (
                              <button
                                type="button"
                                onClick={() => openEditArtisan(member)}
                                className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E2DFD7] text-[#0F172A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>{t('Edit', 'এডিট')}</span>
                              </button>
                            )}

                            {canDeleteStaff && (
                              deleteArtisanConfirmId === member.id ? (
                                <div className="flex items-center gap-1">
                                  {activeCount > 0 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteArtisanConfirmId(null);
                                        if (member.active) toggleStaffActive(member.id, true);
                                      }}
                                      className="min-h-[44px] px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      {t('Set On Leave', 'ছুটিতে দিন')}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArtisan(member.id)}
                                      className="min-h-[44px] px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-semibold cursor-pointer"
                                    >
                                      {t('Yes', 'হ্যাঁ')}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDeleteArtisanConfirmId(null)}
                                    className="min-h-[44px] px-2.5 py-1 bg-[#EFECE6] text-[#334155] rounded-xl text-xs font-semibold cursor-pointer"
                                  >
                                    {t('No', 'না')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDeleteArtisanConfirmId(member.id)}
                                  className="min-h-[44px] min-w-[44px] rounded-xl text-[#64748B] hover:text-rose-700 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                                  title={t('Remove artisan', 'কারিগর মুছুন')}
                                  aria-label={t('Remove artisan', 'কারিগর মুছুন')}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {deleteArtisanConfirmId === member.id && activeCount > 0 && (
                          <p className="text-[11px] font-semibold text-amber-800">
                            {t(
                              `${activeCount} active task(s) assigned — set On Leave or reassign tasks before deleting.`,
                              `${activeCount}টি সক্রিয় কাজ চালু আছে — ডিলিট না করে ছুটিতে দিন বা কাজ অন্যজনকে দিন।`
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================
          USER ADD / EDIT MODAL (Cream-Slate & Mobile Friendly)
      ======================================================== */}
      {showUserModal && (
        <ViewportPortal onClose={() => setShowUserModal(false)}>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-xs overscroll-contain animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowUserModal(false);
            }}
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-[#FCFBF8] border border-[#DCE0E6] rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl text-[#0F172A] animate-modalPop">
              {/* Fixed Modal Header */}
              <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-4 border-b border-[#DCE0E6] bg-[#FCFBF8]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#1E293B] text-[#FCFBF8] flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[#0F172A] font-serif-title truncate">
                      {editingUserId
                        ? t('Edit Staff & Access', 'স্টাফ ও পারমিশন এডিট')
                        : t('Add New Staff Account', 'নতুন স্টাফ অ্যাকাউন্ট তৈরি করুন')}
                    </h3>
                    <p className="text-[11px] text-[#475569] truncate">
                      {t(
                        'Pick a role, enter basic details, and save in seconds.',
                        'একটি দায়িত্ব বেছে নিন, সাধারণ তথ্য দিন এবং সেভ করুন।'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUserModal(false)}
                  className="min-h-[40px] min-w-[40px] text-[#475569] hover:text-[#0F172A] rounded-xl hover:bg-[#EFECE6] flex items-center justify-center cursor-pointer shrink-0"
                  aria-label={t('Close modal', 'বন্ধ করুন')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveUser} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 text-xs">
                  {/* STEP 1: 1-Click Role Selection */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#0F172A]">
                        {t('1. Choose Staff Role', '১. স্টাফের দায়িত্ব নির্বাচন করুন')}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        {t('Auto-configures access permissions', 'স্বয়ংক্রিয়ভাবে পারমিশন সেট হবে')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
                      {(
                        [
                          {
                            key: 'manager',
                            icon: ShieldCheck,
                            label: t('Manager', 'ম্যানেজার'),
                            desc: t('Products, prices & orders', 'প্রোডাক্ট, দাম ও অর্ডার'),
                          },
                          {
                            key: 'delivery',
                            icon: Truck,
                            label: t('Delivery', 'ডেলিভারি ও পিকআপ'),
                            desc: t(`Local ${radiusKm}km stops`, `${radiusKm} কি.মি. পিকআপ-ডেলিভারি`),
                          },
                          {
                            key: 'followup',
                            icon: ShoppingBag,
                            label: t('Order Follow-up', 'অর্ডার ফলো-আপ'),
                            desc: t('Orders & customer calls', 'অর্ডার ও গ্রাহক কল'),
                          },
                          {
                            key: 'editor',
                            icon: Scissors,
                            label: t('Workshop Staff', 'ওয়ার্কশপ স্টাফ'),
                            desc: t('Tailoring queue & designs', 'সেলাই কাজ ও ডিজাইন'),
                          },
                          {
                            key: 'viewer',
                            icon: Eye,
                            label: t('View-Only', 'ভিউ-অনলি'),
                            desc: t('Read-only, no edits', 'শুধু দেখা, এডিট নিষেধ'),
                          },
                          {
                            key: 'admin',
                            icon: ShieldCheck,
                            label: t('Shop Admin', 'শপ অ্যাডমিন'),
                            desc: t('Full shop & team control', 'সম্পূর্ণ দোকান ও টিম'),
                            disabled: !isMasterAdmin
                          }
                        ] as const
                      ).map(roleOption => {
                        const Icon = roleOption.icon;
                        const isSelected = selectedRoleCard === roleOption.key;
                        const isDisabled =
                          Boolean('disabled' in roleOption && roleOption.disabled) ||
                          Boolean(editingUserId && (currentUser?.id === editingUserId || editingUserId === 'usr-admin-01'));

                        return (
                          <button
                            key={roleOption.key}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => applyUserPreset(roleOption.key)}
                            className={`min-h-[58px] p-2.5 sm:p-3 rounded-xl border text-left transition-colors flex flex-col gap-0.5 ${
                              isSelected
                                ? 'bg-[#1E293B] border-[#1E293B] text-[#FCFBF8]'
                                : 'bg-[#F6F4EF] border-[#DCE0E6] hover:bg-[#EFECE6] text-[#0F172A]'
                            } ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${isSelected ? 'text-[#FCFBF8]' : 'text-[#1E293B]'}`} />
                                <span className="font-bold text-[11px] sm:text-xs truncate">{roleOption.label}</span>
                              </div>
                              {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                            <p className={`text-[10px] sm:text-[11px] leading-snug line-clamp-2 ${isSelected ? 'text-[#CBD5E1]' : 'text-[#475569]'}`}>
                              {roleOption.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* STEP 2: Account Details */}
                  <div className="space-y-3 pt-4 border-t border-[#E5E2DC]">
                    <span className="text-xs font-bold text-[#0F172A] block">
                      {t('2. Staff Details & Login Credentials', '২. স্টাফের তথ্য ও লগইন বিবরণ')}
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[#0F172A] font-semibold mb-1.5">
                          {t('Full Name', 'পুরো নাম')} <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={userFormData.name}
                          onChange={e => setUserFormData({ ...userFormData, name: e.target.value })}
                          placeholder={t('e.g. Rahim Uddin', 'যেমন: রহিম উদ্দিন')}
                          className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[#0F172A] font-semibold mb-1.5">
                          {t('Phone Number', 'মোবাইল নম্বর')}
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={userFormData.phone}
                          onChange={e => setUserFormData({ ...userFormData, phone: e.target.value })}
                          placeholder="01711-XXXXXX"
                          className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[#0F172A] font-semibold mb-1.5">
                          {t('Login Email', 'লগইন ইমেইল')} <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="email"
                          required
                          disabled={Boolean(editingUserId)}
                          value={userFormData.email}
                          onChange={e => setUserFormData({ ...userFormData, email: e.target.value })}
                          placeholder="staff@company.com"
                          className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B] disabled:opacity-60"
                        />
                      </div>

                      <div>
                        <label className="block text-[#0F172A] font-semibold mb-1.5">
                          {editingUserId
                            ? t('Reset Temporary Password (optional)', 'অস্থায়ী পাসওয়ার্ড পরিবর্তন (ঐচ্ছিক)')
                            : t('Temporary Password', 'অস্থায়ী পাসওয়ার্ড')}{' '}
                          {!editingUserId && <span className="text-rose-600">*</span>}
                        </label>
                        {!editingUserId && (
                          <div className="flex items-center gap-2 mb-2 text-[11px]">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#1E293B]">
                              <input
                                type="radio"
                                name="pwMode"
                                checked={userFormData.autoGeneratePassword}
                                onChange={() =>
                                  setUserFormData((prev) => ({
                                    ...prev,
                                    autoGeneratePassword: true,
                                    password: '',
                                  }))
                                }
                                className="accent-[#1E293B]"
                              />
                              <span>{t('Auto-generate one-time (Recommended)', 'অটো-জেনারেট ওয়ান-টাইম (প্রস্তাবিত)')}</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#475569]">
                              <input
                                type="radio"
                                name="pwMode"
                                checked={!userFormData.autoGeneratePassword}
                                onChange={() =>
                                  setUserFormData((prev) => ({
                                    ...prev,
                                    autoGeneratePassword: false,
                                  }))
                                }
                                className="accent-[#1E293B]"
                              />
                              <span>{t('Enter manually', 'নিজে লিখুন')}</span>
                            </label>
                          </div>
                        )}
                        {!editingUserId && userFormData.autoGeneratePassword ? (
                          <div className="min-h-[44px] px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-medium">
                            {t(
                              'A strong temporary password will be generated and shown once after creation. Staff must change it on first sign-in.',
                              'তৈরির পর একবারের জন্য একটি শক্তিশালী অস্থায়ী পাসওয়ার্ড দেখানো হবে। প্রথম লগইনে স্টাফকে এটি পরিবর্তন করতে হবে।'
                            )}
                          </div>
                        ) : (
                          <input
                            type="password"
                            autoComplete="new-password"
                            required={!editingUserId && !userFormData.autoGeneratePassword}
                            minLength={editingUserId ? undefined : 6}
                            value={userFormData.password}
                            onChange={e => setUserFormData({ ...userFormData, password: e.target.value })}
                            placeholder={
                              editingUserId
                                ? t('Leave blank to keep current password', 'অপরিবর্তিত রাখতে খালি রাখুন')
                                : t('Min 6 characters (masked)', 'কমপক্ষে ৬ অক্ষর লিখুন')
                            }
                            className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                          />
                        )}
                      </div>

                      <div>
                        <label className="block text-[#0F172A] font-semibold mb-1.5">
                          {t('Designation / Job Title', 'পদবী / দায়িত্ব')}
                        </label>
                        <input
                          type="text"
                          value={userFormData.title}
                          onChange={e => setUserFormData({ ...userFormData, title: e.target.value })}
                          placeholder={t('Auto-filled from selected role', 'রোল অনুযায়ী স্বয়ংক্রিয়ভাবে পূরণ হবে')}
                          className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                        />
                      </div>

                      {userFormData.role === 'staff' && (
                        <div>
                          <label className="block text-[#0F172A] font-semibold mb-1.5">
                            {t('Linked Workshop Artisan / Rider', 'লিংকড ওয়ার্কশপ কারিগর / রাইডার')}
                          </label>
                          <select
                            value={userFormData.linkedArtisanId}
                            onChange={(e) => setUserFormData({ ...userFormData, linkedArtisanId: e.target.value })}
                            className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-medium focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
                          >
                            <option value="">
                              {t('Not linked (no workshop artisan record)', 'লিংক করা নেই')}
                            </option>
                            {staff.map((artisan) => (
                              <option key={artisan.id} value={artisan.id}>
                                {artisan.name} ({formatArtisanRole(artisan.role)})
                              </option>
                            ))}
                          </select>
                          <p className="text-[10.5px] text-[#64748B] mt-1">
                            {t(
                              'Links orders/stops assigned to that artisan or rider directly to this staff login.',
                              'এই কারিগর বা রাইডারের নামে অ্যাসাইন করা অর্ডার/স্টপ সরাসরি এই লগইনে দেখাবে।'
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* STEP 3: Optional Collapsible Granular Permissions */}
                  <div className="rounded-2xl border border-[#DCE0E6] bg-[#F6F4EF] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedPerms(prev => !prev)}
                      className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#EFECE6] transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Sliders className="w-4 h-4 text-[#1E293B] shrink-0" />
                        <div className="min-w-0">
                          <span className="font-bold text-[#0F172A] block">
                            {t('Customize Individual Permissions (Optional)', 'আলাদা পারমিশন কাস্টমাইজ করুন (ঐচ্ছিক)')}
                          </span>
                          <span className="text-[11px] text-[#475569] block truncate">
                            {userFormData.role === 'admin'
                              ? t('Full access across all modules', 'সব মডিউলে সম্পূর্ণ এক্সেস')
                              : userFormData.staffSpecialty === 'delivery'
                              ? t('Assigned local pickups & deliveries only (override below if needed)', 'শুধু নির্ধারিত লোকাল পিকআপ ও ডেলিভারি (প্রয়োজনে নিচে পরিবর্তন করুন)')
                              : t('Tap to fine-tune module rights and operational safety controls', 'প্রতিটি মডিউল ও নিরাপত্তা নিয়ন্ত্রণ আলাদাভাবে সেট করুন')}
                          </span>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1E293B] shrink-0">
                        <span>{showAdvancedPerms ? t('Hide', 'লুকান') : t('Customize', 'কাস্টমাইজ')}</span>
                        {showAdvancedPerms ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {showAdvancedPerms && (
                      <div className="p-3.5 sm:p-4 border-t border-[#DCE0E6] bg-[#FCFBF8]">
                        <PermissionMatrixEditor
                          hideRoleTierPicker
                          roleTier={userFormData.staffRole}
                          onRoleTierChange={(newTier) => {
                            setUserFormData(prev => ({
                              ...prev,
                              staffRole: newTier,
                              role: newTier === 'admin' ? 'admin' : 'staff'
                            }));
                          }}
                          modules={userFormData.modules}
                          onModulesChange={(newModules) => {
                            setUserFormData(prev => ({
                              ...prev,
                              modules: newModules,
                              canFollowUpOrders: Boolean(newModules.orders.edit),
                              canManageCustomizations: Boolean(newModules.catalog.edit),
                              canManageCatalog: Boolean(
                                newModules.catalog.create ||
                                newModules.readyMade.create ||
                                newModules.readyMade.edit
                              ),
                              canManageStaff: Boolean(newModules.staff.manage || prev.staffRole === 'admin')
                            }));
                          }}
                          capabilities={userFormData.capabilities}
                          onCapabilitiesChange={(newCaps) => {
                            setUserFormData(prev => ({
                              ...prev,
                              capabilities: newCaps,
                            }));
                          }}
                          isSelf={Boolean(editingUserId && (currentUser?.id === editingUserId || editingUserId === 'usr-admin-01'))}
                          canAssignAdmin={isMasterAdmin}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Fixed Modal Footer */}
                <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-[#DCE0E6] bg-[#F6F4EF] text-xs">
                  <span className="text-[11px] text-[#475569]">
                    {userFormData.role === 'staff'
                      ? t('Staff signs in at /staff with this email & password.', 'স্টাফ এই ইমেইল ও পাসওয়ার্ড দিয়ে /staff পোর্টালে লগইন করবে।')
                      : t('Admin account has full Shop Master privileges.', 'অ্যাডমিন অ্যাকাউন্টের সম্পূর্ণ শপ মাস্টার এক্সেস থাকবে।')}
                  </span>
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowUserModal(false)}
                      className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] border border-[#C5CBD4] rounded-xl font-semibold cursor-pointer whitespace-nowrap"
                    >
                      {t('Cancel', 'বাতিল')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingUser}
                      className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-semibold cursor-pointer flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
                    >
                      {savingUser ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                      <span>{editingUserId ? t('Save Changes', 'সংরক্ষণ করুন') : t('Create Staff Account', 'স্টাফ তৈরি করুন')}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* ========================================================
          ADD / EDIT WORKSHOP ARTISAN MODAL (Cream-Slate + Bangla)
      ======================================================== */}
      {showArtisanModal && (
        <ModalShell
          onClose={() => {
            setShowArtisanModal(false);
            setEditingArtisanId(null);
          }}
          onSubmit={handleSaveArtisan}
          maxWidthClass="max-w-lg"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
          title={
            <span className="font-serif-title">
              {editingArtisanId
                ? t('Edit Workshop Artisan', 'কারিগরের তথ্য এডিট করুন')
                : t('Add New Workshop Artisan', 'নতুন কারিগর যোগ করুন')}
            </span>
          }
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setShowArtisanModal(false);
                  setEditingArtisanId(null);
                }}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] border border-[#C5CBD4] rounded-xl font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={savingArtisan}
                className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingArtisan
                  ? t('Saving...', 'সংরক্ষণ হচ্ছে...')
                  : editingArtisanId
                  ? t('Save Changes', 'পরিবর্তন সংরক্ষণ')
                  : t('Save Artisan', 'কারিগর সংরক্ষণ করুন')}
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[#0F172A] font-semibold mb-1.5">
                {t('Full Name', 'পুরো নাম')} <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={artisanName}
                onChange={e => setArtisanName(e.target.value)}
                placeholder={t('e.g. Master Rafiqul Islam', 'যেমন: মাস্টার রফিকুল ইসলাম')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1.5">
                {t('Role', 'ভূমিকা / পদবী')}
              </label>
              <select
                value={artisanRole}
                onChange={e => setArtisanRole(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-[#0F172A] font-medium focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              >
                {ARTISAN_ROLES.map(r => (
                  <option key={r.value} value={r.value}>
                    {t(r.labelEn, r.labelBn)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1.5">
                {t('Phone Number', 'মোবাইল নম্বর')} <span className="text-rose-600">*</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                required
                value={artisanPhone}
                onChange={e => setArtisanPhone(e.target.value)}
                placeholder="01711-XXXXXX"
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label className="block text-[#0F172A] font-semibold mb-1.5">
                {t('Experience (Years)', 'অভিজ্ঞতা (বছর)')}
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={artisanExperience}
                onChange={e => setArtisanExperience(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono tabular-nums focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            </div>
          </div>
        </ModalShell>
      )}

      {/* ========================================================
          SECURE PASSWORD RESET MODAL (Revokes Sessions + Forces Change)
      ======================================================== */}
      {resetPasswordUser && (
        <ModalShell
          onClose={() => {
            setResetPasswordUser(null);
            setResetPasswordValue('');
            setResetAutoGenerate(true);
          }}
          onSubmit={handleQuickPasswordReset}
          maxWidthClass="max-w-md"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
          title={
            <span className="font-serif-title flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1E293B]" />
              <span>{t('Reset Staff Password', 'স্টাফ পাসওয়ার্ড রিসেট')}</span>
            </span>
          }
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setResetPasswordUser(null);
                  setResetPasswordValue('');
                  setResetAutoGenerate(true);
                }}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#334155] border border-[#C5CBD4] rounded-xl font-semibold cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="submit"
                disabled={resettingPassword}
                className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {resettingPassword ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{t('Reset Password', 'রিসেট করুন')}</span>
              </button>
            </div>
          }
        >
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-0.5">
            <p className="font-bold text-[#0F172A] text-sm">{resetPasswordUser.name}</p>
            <p className="text-[11px] font-mono text-[#475569] break-all">{resetPasswordUser.email}</p>
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-[#0F172A]">
              <input
                type="radio"
                name="resetPwMode"
                checked={resetAutoGenerate}
                onChange={() => {
                  setResetAutoGenerate(true);
                  setResetPasswordValue('');
                }}
                className="accent-[#1E293B]"
              />
              <span>{t('Auto-generate one-time temporary password (Recommended)', 'ওয়ান-টাইম অস্থায়ী পাসওয়ার্ড তৈরি করুন (প্রস্তাবিত)')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-[#475569]">
              <input
                type="radio"
                name="resetPwMode"
                checked={!resetAutoGenerate}
                onChange={() => setResetAutoGenerate(false)}
                className="accent-[#1E293B]"
              />
              <span>{t('Enter temporary password manually (masked)', 'নিজে অস্থায়ী পাসওয়ার্ড লিখুন')}</span>
            </label>

            {!resetAutoGenerate && (
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={resetPasswordValue}
                onChange={e => setResetPasswordValue(e.target.value)}
                placeholder={t('Minimum 6 characters', 'কমপক্ষে ৬ অক্ষর লিখুন')}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-sm sm:text-xs text-[#0F172A] font-mono focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
              />
            )}

            <p className="text-[11px] text-[#475569] leading-relaxed">
              {t(
                'Resetting immediately signs out all existing sessions and requires the staff member to set a new personal password on next sign-in.',
                'রিসেট করলে আগের সব সেশন সাথে সাথে লগআউট হয়ে যাবে এবং পরবর্তী লগইনে নতুন পাসওয়ার্ড সেট করতে হবে।'
              )}
            </p>
          </div>
        </ModalShell>
      )}

      {/* ========================================================
          ONE-TIME TEMPORARY PASSWORD REVEAL MODAL (Shown Once Only)
      ======================================================== */}
      {oneTimeTempPassword && (
        <ModalShell
          onClose={() => setOneTimeTempPassword(null)}
          maxWidthClass="max-w-md"
          panelClassName="bg-[#FCFBF8] border-[#DCE0E6] text-[#0F172A]"
          headerClassName="border-[#DCE0E6] bg-[#FCFBF8]"
          footerClassName="border-[#DCE0E6] bg-[#F6F4EF]"
          closeButtonClassName="text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6]"
          title={
            <span className="font-serif-title flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-700" />
              <span>
                {oneTimeTempPassword.isPasswordReset
                  ? t('One-Time Temporary Password', 'ওয়ান-টাইম অস্থায়ী পাসওয়ার্ড')
                  : t('Temporary Password Created', 'অস্থায়ী পাসওয়ার্ড তৈরি হয়েছে')}
              </span>
            </span>
          }
          bodyClassName="p-4 sm:p-6 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={handleCopyOneTimePassword}
                className="min-h-[44px] px-4 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copy Password', 'পাসওয়ার্ড কপি')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTempPassword(false);
                  setOneTimeTempPassword(null);
                }}
                className="min-h-[44px] px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl font-semibold cursor-pointer"
              >
                {t('Done & Hide', 'সম্পন্ন ও বন্ধ করুন')}
              </button>
            </div>
          }
        >
          <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-1">
            <p className="font-bold text-[#0F172A] text-sm">{oneTimeTempPassword.name}</p>
            <p className="text-[11px] font-mono text-[#475569] break-all">{oneTimeTempPassword.email}</p>
            <p className="text-[11px] font-mono text-[#475569]">
              {t('Portal:', 'পোর্টাল:')}{' '}
              {oneTimeTempPassword.role === 'admin' ? '/Autonomous' : '/staff'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#0F172A] text-[#FCFBF8] flex items-center justify-between gap-2">
            <code className="text-sm font-mono font-bold tracking-wide break-all">
              {showTempPassword ? oneTimeTempPassword.temporaryPassword : '••••••••••••'}
            </code>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowTempPassword((v) => !v)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#FCFBF8]/15 hover:bg-[#FCFBF8]/25 text-[#FCFBF8] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                aria-label={showTempPassword ? t('Hide password', 'পাসওয়ার্ড লুকান') : t('Reveal password', 'পাসওয়ার্ড দেখুন')}
              >
                {showTempPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span>{showTempPassword ? t('Hide', 'লুকান') : t('Reveal', 'দেখুন')}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyOneTimePassword}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#FCFBF8]/15 hover:bg-[#FCFBF8]/25 text-[#FCFBF8] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copy', 'কপি')}</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 leading-relaxed text-[11px]">
            {t(
              'Shown once only — this temporary password will not be viewable again once you close this window. The staff member must change it on first sign-in. Hand it over securely (never send passwords via plain WhatsApp or SMS).',
              'এই পাসওয়ার্ডটি শুধুমাত্র একবারই দেখানো হচ্ছে — বন্ধ করার পর আর দেখা যাবে না। প্রথম লগইনে স্টাফকে এটি পরিবর্তন করতে হবে। সরাসরি নিরাপদ মাধ্যমে হস্তান্তর করুন (হোয়াটসঅ্যাপ বা এসএমএস-এ পাসওয়ার্ড পাঠাবেন না)।'
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
};
