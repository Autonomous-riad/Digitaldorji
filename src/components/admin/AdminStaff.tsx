import React, { useEffect, useState } from 'react';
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
  Award,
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
  Lock,
  Layers,
  Sparkles,
  HelpCircle,
  Eye,
  CheckCircle2,
  Copy,
  Navigation,
  ChevronDown,
  ChevronUp,
  KeyRound
} from 'lucide-react';
import { UserPermissions } from '../../types/auth';
import {
  StaffRoleTier,
  PermissionModule,
  PermissionAction,
  GranularPermissions
} from '../../types/permissions';
import {
  getStaffRoleTier,
  hasPermission,
  buildUserPermissions,
  DEFAULT_ROLE_PERMISSIONS,
  isDeliveryStaffUser
} from '../../utils/permissions';
import { PermissionMatrixEditor } from './PermissionMatrixEditor';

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
  createdAt?: string;
}

export const AdminStaff: React.FC = () => {
  const { t, shopSettings } = useTailor();
  const { user: currentUser } = useAuth();
  const { search: routeSearch } = useRouter();
  const radiusKm = shopSettings?.pickupServiceRadiusKm || 3;

  // Tabs: 'users' (Login accounts & permissions) or 'artisans' (Workshop tailors/riders)
  const [activeTab, setActiveTab] = useState<'users' | 'artisans'>(() => {
    return new URLSearchParams(routeSearch || '').get('tab') === 'artisans' ? 'artisans' : 'users';
  });

  // Artisans / Workshop Staff
  const [staff, setStaff] = useState<any[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [showAddArtisanModal, setShowAddArtisanModal] = useState(false);
  const [artisanName, setArtisanName] = useState('');
  const [artisanRole, setArtisanRole] = useState('Master Tailor');
  const [artisanPhone, setArtisanPhone] = useState('');
  const [artisanExperience, setArtisanExperience] = useState('5');

  // System Users
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'admin' | 'editor' | 'viewer'>('all');
  
  // User Add/Edit Modal
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userFormData, setUserFormData] = useState<{
    name: string;
    email: string;
    password: string;
    title: string;
    phone: string;
    role: 'admin' | 'staff' | 'customer';
    active: boolean;
    staffRole: StaffRoleTier;
    staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
    modules: GranularPermissions;
    canFollowUpOrders: boolean;
    canManageCustomizations: boolean;
    canManageCatalog: boolean;
    canManageStaff: boolean;
  }>({
    name: '',
    email: '',
    password: '',
    title: 'Workshop Production Editor',
    phone: '017',
    role: 'staff',
    active: true,
    staffRole: 'editor',
    staffSpecialty: 'workshop',
    modules: { ...DEFAULT_ROLE_PERMISSIONS.editor },
    canFollowUpOrders: true,
    canManageCustomizations: true,
    canManageCatalog: true,
    canManageStaff: false
  });
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);
  const [showAdvancedPerms, setShowAdvancedPerms] = useState(false);
  const [selectedRoleCard, setSelectedRoleCard] = useState<'manager' | 'delivery' | 'followup' | 'editor' | 'viewer' | 'admin'>('manager');

  useEffect(() => {
    if (!showUserModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowUserModal(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showUserModal]);

  const generateQuickPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) {
      suffix += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const generated = `Dorji@${suffix}`;
    setUserFormData(prev => ({ ...prev, password: generated }));
  };

  // Fetch Artisans
  const fetchStaff = async () => {
    setStaffLoading(true);
    try {
      const res = await adminApi.getStaff();
      setStaff(res.staff || []);
    } catch (err: any) {
      if (err?.status !== 401) {
        toast.error(err?.message || t('Failed to load workshop staff.', 'ওয়ার্কশপ স্টাফ লোড করতে সমস্যা হয়েছে।'));
      }
    } finally {
      setStaffLoading(false);
    }
  };

  // Fetch System Users
  const fetchUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await adminApi.getUsers();
      setUsers(res.users || []);
    } catch (err: any) {
      if (err?.status !== 401) {
        toast.error(err?.message || t('Failed to load user accounts.', 'ইউজার অ্যাকাউন্ট লোড করতে সমস্যা হয়েছে।'));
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

  // Quick Preset Helper
  const applyUserPreset = (preset: 'manager' | 'viewer' | 'editor' | 'admin' | 'followup' | 'customizer' | 'delivery') => {
    if (preset === 'manager') {
      setSelectedRoleCard('manager');
      const managerMods = { ...DEFAULT_ROLE_PERMISSIONS.manager };
      setUserFormData(prev => ({
        ...prev,
        title: 'Product & Store Manager',
        role: 'staff',
        staffRole: 'manager',
        staffSpecialty: 'manager',
        modules: managerMods,
        canFollowUpOrders: true,
        canManageCustomizations: true,
        canManageCatalog: true,
        canManageStaff: false
      }));
    } else if (preset === 'delivery') {
      setSelectedRoleCard('delivery');
      const deliveryMods: GranularPermissions = {
        orders: { view: true, create: false, edit: true, delete: false },
        catalog: { view: false, create: false, edit: false, delete: false },
        readyMade: { view: false, create: false, edit: false, delete: false },
        customers: { view: false, create: false, edit: false, delete: false },
        staff: { view: false, create: false, edit: false, delete: false, manage: false },
        reports: { view: false, create: false, edit: false, delete: false },
        settings: { view: false, create: false, edit: false, delete: false }
      };
      setUserFormData(prev => ({
        ...prev,
        title: `Local Delivery & Pickup Staff (${radiusKm}km Zone)`,
        role: 'staff',
        staffRole: 'editor',
        staffSpecialty: 'delivery',
        modules: deliveryMods,
        canFollowUpOrders: true,
        canManageCustomizations: false,
        canManageCatalog: false,
        canManageStaff: false
      }));
    } else if (preset === 'viewer') {
      setSelectedRoleCard('viewer');
      const viewerMods = { ...DEFAULT_ROLE_PERMISSIONS.viewer };
      setUserFormData(prev => ({
        ...prev,
        title: 'Auditor & Floor Observer (View-Only)',
        role: 'staff',
        staffRole: 'viewer',
        staffSpecialty: 'auditor',
        modules: viewerMods,
        canFollowUpOrders: false,
        canManageCustomizations: false,
        canManageCatalog: false,
        canManageStaff: false
      }));
    } else if (preset === 'editor') {
      setSelectedRoleCard('editor');
      const editorMods = { ...DEFAULT_ROLE_PERMISSIONS.editor };
      setUserFormData(prev => ({
        ...prev,
        title: 'Workshop Production Staff',
        role: 'staff',
        staffRole: 'editor',
        staffSpecialty: 'workshop',
        modules: editorMods,
        canFollowUpOrders: true,
        canManageCustomizations: true,
        canManageCatalog: true,
        canManageStaff: false
      }));
    } else if (preset === 'followup') {
      setSelectedRoleCard('followup');
      const followupMods = {
        ...DEFAULT_ROLE_PERMISSIONS.editor,
        catalog: { view: true, create: false, edit: false, delete: false },
        readyMade: { view: true, create: false, edit: false, delete: false }
      };
      setUserFormData(prev => ({
        ...prev,
        title: 'Order Follow-up Coordinator',
        role: 'staff',
        staffRole: 'editor',
        staffSpecialty: 'orders',
        modules: followupMods,
        canFollowUpOrders: true,
        canManageCustomizations: false,
        canManageCatalog: false,
        canManageStaff: false
      }));
    } else if (preset === 'customizer') {
      setSelectedRoleCard('editor');
      const customizerMods = {
        ...DEFAULT_ROLE_PERMISSIONS.editor
      };
      setUserFormData(prev => ({
        ...prev,
        title: 'Customization & Tailoring Specialist',
        role: 'staff',
        staffRole: 'editor',
        staffSpecialty: 'workshop',
        modules: customizerMods,
        canFollowUpOrders: true,
        canManageCustomizations: true,
        canManageCatalog: false,
        canManageStaff: false
      }));
    } else if (preset === 'admin') {
      setSelectedRoleCard('admin');
      const adminMods = { ...DEFAULT_ROLE_PERMISSIONS.admin };
      setUserFormData(prev => ({
        ...prev,
        title: 'Workshop Admin & Manager',
        role: 'admin',
        staffRole: 'admin',
        staffSpecialty: undefined,
        modules: adminMods,
        canFollowUpOrders: true,
        canManageCustomizations: true,
        canManageCatalog: true,
        canManageStaff: true
      }));
    }
  };

  const handleOpenAddUser = () => {
    setEditingUserId(null);
    setShowAdvancedPerms(false);
    setSelectedRoleCard('editor');
    setUserFormData({
      name: '',
      email: '',
      password: '',
      title: 'Workshop Production Staff',
      phone: '',
      role: 'staff',
      active: true,
      staffRole: 'editor',
      staffSpecialty: 'workshop',
      modules: { ...DEFAULT_ROLE_PERMISSIONS.editor },
      canFollowUpOrders: true,
      canManageCustomizations: true,
      canManageCatalog: true,
      canManageStaff: false
    });
    setShowUserModal(true);
  };

  const handleOpenEditUser = (u: ManagedUser) => {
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
      title: u.title || '',
      phone: u.phone || '',
      role: u.role,
      active: u.active !== false,
      staffRole: resolvedTier,
      staffSpecialty: u.permissions?.staffSpecialty,
      modules: existingModules,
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
      toast.error('Name and Email are required');
      return;
    }

    if (!editingUserId && !userFormData.password.trim()) {
      toast.error('Password is required for new users');
      return;
    }

    // Anti-self-escalation safeguard
    const isSelf = currentUser?.id === editingUserId;
    if (isSelf) {
      if (userFormData.role !== currentUser?.role) {
        toast.error(t('Self-escalation forbidden: You cannot change your own role.', 'আপনি নিজের রোল পরিবর্তন করতে পারবেন না।'));
        return;
      }
    }

    // Role boundary safeguard: only admins can grant admin tier or staff management
    if (currentUser?.role !== 'admin') {
      if (userFormData.role === 'admin' || userFormData.staffRole === 'admin' || userFormData.modules.staff.manage) {
        toast.error(t('Only an existing Shop Master Administrator can assign Admin privileges.', 'শুধুমাত্র অ্যাডমিন নতুন অ্যাডমিন তৈরি করতে পারেন।'));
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
        canManageCatalog: Boolean(userFormData.modules.catalog.create || userFormData.modules.catalog.edit),
        canManageStaff: Boolean(userFormData.staffRole === 'admin' || userFormData.modules.staff.manage)
      };

      if (editingUserId) {
        await adminApi.updateUser(editingUserId, {
          name: userFormData.name.trim(),
          title: userFormData.title.trim(),
          phone: userFormData.phone.trim(),
          role: isSelf ? currentUser?.role : userFormData.role,
          active: isSelf ? true : userFormData.active,
          ...(userFormData.password.trim() ? { password: userFormData.password.trim() } : {}),
          permissions: isSelf ? undefined : payloadPermissions
        });
        toast.success(t('User updated successfully!', 'ব্যবহারকারীর তথ্য ও এক্সেস আপডেট হয়েছে!'));
      } else {
        await adminApi.addUser({
          name: userFormData.name.trim(),
          email: userFormData.email.trim(),
          password: userFormData.password.trim(),
          title: userFormData.title.trim(),
          phone: userFormData.phone.trim(),
          role: userFormData.role,
          active: userFormData.active,
          permissions: payloadPermissions
        });
        toast.success(t('New user created with granular permissions!', 'নতুন ব্যবহারকারী সফলভাবে তৈরি হয়েছে!'));
      }

      setShowUserModal(false);
      setEditingUserId(null);
      fetchUsers();
    } catch (err: any) {
      console.error('Save user failed:', err);
      toast.error(err.message || 'Operation failed');
    } finally {
      setSavingUser(false);
    }
  };

  const handleToggleInstantPermission = async (
    targetUser: ManagedUser,
    permKey: keyof UserPermissions
  ) => {
    // Anti-self-escalation check
    if (currentUser?.id === targetUser.id) {
      toast.error(t('Self-escalation forbidden: You cannot modify your own permissions.', 'আপনি নিজের পারমিশন পরিবর্তন করতে পারবেন না।'));
      return;
    }

    if (currentUser?.role !== 'admin' && permKey === 'canManageStaff') {
      toast.error(t('Only an Administrator can alter staff management privileges.', 'শুধুমাত্র অ্যাডমিন স্টাফ পারমিশন পরিবর্তন করতে পারেন।'));
      return;
    }

    const currentVal = targetUser.permissions?.[permKey] ?? (permKey === 'canFollowUpOrders' || permKey === 'canManageCustomizations');
    const newVal = !currentVal;

    try {
      const targetTier = getStaffRoleTier(targetUser);
      const baseModules = targetUser.permissions?.modules || DEFAULT_ROLE_PERMISSIONS[targetTier];
      const updatedModules = { ...baseModules };

      if (permKey === 'canFollowUpOrders') {
        updatedModules.orders = { ...updatedModules.orders, edit: newVal };
      } else if (permKey === 'canManageCustomizations') {
        updatedModules.catalog = { ...updatedModules.catalog, edit: newVal };
      } else if (permKey === 'canManageCatalog') {
        updatedModules.catalog = { ...updatedModules.catalog, create: newVal, edit: newVal };
        updatedModules.readyMade = { ...updatedModules.readyMade, create: newVal, edit: newVal };
      } else if (permKey === 'canManageStaff') {
        updatedModules.staff = { ...updatedModules.staff, manage: newVal, edit: newVal };
      }

      const updatedPermissions: UserPermissions = {
        staffRole: targetTier,
        staffSpecialty: targetUser.permissions?.staffSpecialty,
        modules: updatedModules,
        canFollowUpOrders: targetUser.permissions?.canFollowUpOrders ?? true,
        canManageCustomizations: targetUser.permissions?.canManageCustomizations ?? true,
        canManageCatalog: Boolean(targetUser.permissions?.canManageCatalog),
        canManageStaff: Boolean(targetUser.permissions?.canManageStaff),
        [permKey]: newVal
      };

      await adminApi.updateUser(targetUser.id, {
        permissions: updatedPermissions
      });

      setUsers(prev =>
        prev.map(u =>
          u.id === targetUser.id ? { ...u, permissions: updatedPermissions } : u
        )
      );

      toast.success(
        t(
          `Permission ${permKey} updated to ${newVal ? 'ENABLED' : 'DISABLED'}`,
          `পারমিশন ${newVal ? 'চালু' : 'বন্ধ'} করা হয়েছে`
        )
      );
    } catch (err: any) {
      console.error('Failed to toggle permission:', err);
      toast.error(err.message || 'Failed to update permission');
    }
  };

  const handleToggleUserActive = async (targetUser: ManagedUser) => {
    const nextStatus = targetUser.active === false;
    try {
      await adminApi.updateUser(targetUser.id, { active: nextStatus });
      setUsers(prev =>
        prev.map(u => (u.id === targetUser.id ? { ...u, active: nextStatus } : u))
      );
      toast.success(
        nextStatus
          ? t('Account activated', 'একাউন্ট সচল করা হয়েছে')
          : t('Account suspended', 'একাউন্ট সাময়িকভাবে বন্ধ করা হয়েছে')
      );
    } catch (err: any) {
      toast.error(err.message || 'Failed to update user status');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await adminApi.deleteUser(id);
      setUsers(prev => prev.filter(u => u.id !== id));
      setDeleteConfirmId(null);
      toast.success(t('User removed successfully', 'ব্যবহারকারী রিমুভ করা হয়েছে'));
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove user');
    }
  };

  // Artisan actions
  const handleAddArtisan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await adminApi.addStaff({
        name: artisanName,
        role: artisanRole,
        phone: artisanPhone,
        experienceYears: Number(artisanExperience)
      });
      setShowAddArtisanModal(false);
      setArtisanName('');
      setArtisanPhone('');
      fetchStaff();
      toast.success(t('Artisan added successfully', 'কারিগর যোগ করা হয়েছে'));
    } catch (err) {
      console.error('Failed to add artisan:', err);
      toast.error('Failed to add artisan');
    }
  };

  const toggleStaffActive = async (id: string, currentActive: boolean) => {
    try {
      await adminApi.updateStaff(id, { active: !currentActive });
      setStaff(prev => prev.map(s => s.id === id ? { ...s, active: !currentActive } : s));
      toast.success(t('Duty status updated', 'ডিউটি স্ট্যাটাস আপডেট হয়েছে'));
    } catch (err) {
      console.error('Failed to update staff:', err);
    }
  };

  // Filter users
  const filteredUsers = users.filter(u => {
    const matches =
      u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      (u.title && u.title.toLowerCase().includes(userSearch.toLowerCase())) ||
      (u.phone && u.phone.includes(userSearch));

    if (!matches) return false;

    const tier = getStaffRoleTier(u);
    if (userFilter === 'admin') return tier === 'admin';
    if (userFilter === 'editor') return tier === 'editor';
    if (userFilter === 'viewer') return tier === 'viewer';

    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner / Heading */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold font-serif-title text-[#0F172A] flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#1E293B]" />
            <span>{t('Team, Permissions & Staff', 'টিম, পারমিশন ও কারিগর তালিকা')}</span>
          </h1>
          <p className="text-xs text-[#475569] mt-1">
            {t(
              'Add or remove staff accounts, configure access permissions, and manage workshop artisans.',
              'স্টাফ অ্যাকাউন্ট যোগ বা পরিবর্তন করুন, কাজের অনুমতি নির্ধারণ করুন এবং কারিগরদের তালিকা পরিচালনা করুন।'
            )}
          </p>
        </div>

        {/* Tab switchers */}
        <div className="flex items-center bg-[#EFECE6] p-1 rounded-xl border border-[#DCE0E6] text-xs shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'users'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{t('System Users', 'ইউজার ও এক্সেস')}</span>
            <span className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-mono ${activeTab === 'users' ? 'bg-[#334155] text-[#FCFBF8]' : 'bg-[#DCE0E6] text-[#0F172A]'}`}>
              {users.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('artisans')}
            className={`flex-1 sm:flex-initial min-h-[40px] px-3.5 py-1.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'artisans'
                ? 'bg-[#1E293B] text-[#FCFBF8]'
                : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>{t('Workshop Artisans', 'কারিগর তালিকা')}</span>
            <span className={`ml-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-mono ${activeTab === 'artisans' ? 'bg-[#334155] text-[#FCFBF8]' : 'bg-[#DCE0E6] text-[#0F172A]'}`}>
              {staff.length}
            </span>
          </button>
        </div>
      </div>

      {/* ========================================================
          TAB 1: SYSTEM USERS & ACCESS PERMISSIONS
      ======================================================== */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Dedicated Staff Portal Link Banner */}
          <div className="p-3.5 sm:p-4 bg-teal-50/80 rounded-2xl border border-teal-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#115E59] text-white flex items-center justify-center shrink-0 mt-0.5">
                <Navigation className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-teal-950">
                  {t('Dedicated Staff & Delivery Portal URL', 'আলাদা স্টাফ ও ডেলিভারি পোর্টাল লিংক')}
                </div>
                <p className="text-[11px] text-teal-900/80 mt-0.5">
                  {t(
                    'Share this direct link with Workshop Staff and Local Delivery & Pickup staff to open the /staff portal.',
                    'ওয়ার্কশপ স্টাফ এবং লোকাল ডেলিভারি ও পিকআপ স্টাফদের সাথে /staff পোর্টালের এই লিংক শেয়ার করুন।'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <code className="px-2.5 py-1.5 rounded-lg bg-white border border-teal-200 text-xs font-mono font-bold text-teal-950">
                {typeof window !== 'undefined' ? `${window.location.origin}/staff` : '/staff'}
              </code>
              <button
                type="button"
                onClick={() => {
                  const staffUrl = `${window.location.origin}/staff`;
                  navigator.clipboard?.writeText(staffUrl);
                  toast.success(t('Staff Portal URL copied!', 'স্টাফ পোর্টাল লিংক কপি হয়েছে!'));
                }}
                className="px-3 py-1.5 rounded-lg bg-[#115E59] hover:bg-[#0F4C48] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('Copy', 'কপি')}</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-white rounded-xl border border-cream-300 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-purple-900/70 block">
                {t('Total Team Accounts', 'মোট একাউন্ট')}
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xl font-bold font-mono text-purple-950">{users.length}</span>
                <Users className="w-4 h-4 text-purple-600" />
              </div>
            </div>

            <div className="p-3.5 bg-white rounded-xl border border-cream-300 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-amber-900/80 block">
                {t('Order Follow-up Leads', 'অর্ডার ফলো-আপ')}
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xl font-bold font-mono text-amber-800">
                  {users.filter(u => u.permissions?.canFollowUpOrders !== false).length}
                </span>
                <ShoppingBag className="w-4 h-4 text-amber-600" />
              </div>
            </div>

            <div className="p-3.5 bg-white rounded-xl border border-cream-300 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-indigo-900/80 block">
                {t('Customization Access', 'কাস্টমাইজেশন অ্যাক্সেস')}
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xl font-bold font-mono text-indigo-800">
                  {users.filter(u => u.permissions?.canManageCustomizations !== false).length}
                </span>
                <Scissors className="w-4 h-4 text-indigo-600" />
              </div>
            </div>

            <div className="p-3.5 bg-white rounded-xl border border-cream-300 shadow-2xs">
              <span className="text-[10px] uppercase font-bold text-emerald-900/80 block">
                {t('Active On Duty', 'সচল একাউন্ট')}
              </span>
              <div className="flex items-center justify-between mt-1">
                <span className="text-xl font-bold font-mono text-emerald-800">
                  {users.filter(u => u.active !== false).length}
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
            </div>
          </div>

          {/* Search, Filter & Action Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-cream-300 shadow-2xs">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-purple-900/50 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  placeholder={t('Search users by name, email, or role...', 'নাম বা ইমেইল দিয়ে খুঁজুন...')}
                  className="w-full pl-9 pr-3 py-2 bg-cream-50 border border-cream-300 rounded-xl text-xs text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
                />
              </div>

              {/* Filter tabs */}
              <div className="flex items-center bg-cream-200 p-0.5 rounded-xl border border-cream-300 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setUserFilter('all')}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    userFilter === 'all' ? 'bg-white text-purple-950 shadow-2xs' : 'text-purple-900/70 hover:text-purple-950'
                  }`}
                >
                  {t('All', 'সব')}
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilter('admin')}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    userFilter === 'admin' ? 'bg-white text-emerald-950 shadow-2xs' : 'text-purple-900/70 hover:text-purple-950'
                  }`}
                >
                  {t('Admins', 'অ্যাডমিন')}
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilter('editor')}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    userFilter === 'editor' ? 'bg-white text-indigo-950 shadow-2xs' : 'text-purple-900/70 hover:text-purple-950'
                  }`}
                >
                  {t('Editors', 'এডিটর')}
                </button>
                <button
                  type="button"
                  onClick={() => setUserFilter('viewer')}
                  className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer ${
                    userFilter === 'viewer' ? 'bg-white text-amber-950 shadow-2xs' : 'text-purple-900/70 hover:text-purple-950'
                  }`}
                >
                  {t('View-Only', 'ভিউ-অনলি')}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenAddUser}
                className="px-3.5 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 text-white" />
                <span>{t('Add New User / Staff', 'নতুন ইউজার যোগ করুন')}</span>
              </button>
              <button
                type="button"
                onClick={fetchUsers}
                className="p-2 bg-cream-50 hover:bg-cream-100 text-purple-950 rounded-xl border border-cream-300 cursor-pointer shadow-2xs"
                title={t('Refresh', 'রিফ্রেশ')}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* User Cards Grid */}
          <div className="space-y-3">
            {filteredUsers.length === 0 ? (
              <div className="p-8 text-center bg-white rounded-2xl border border-cream-300">
                <Users className="w-8 h-8 text-purple-900/40 mx-auto mb-2" />
                <p className="text-xs text-purple-900/70 font-medium">
                  {t('No users found matching your search.', 'কোনো ব্যবহারকারী পাওয়া যায়নি।')}
                </p>
              </div>
            ) : (
              filteredUsers.map(u => {
                const isPrimaryAdmin = u.id === 'usr-admin-01';
                const isSelf = currentUser?.id === u.id;
                const roleTier = getStaffRoleTier(u);
                const canFollowUp = u.permissions?.canFollowUpOrders !== false;
                const canCustomize = u.permissions?.canManageCustomizations !== false;
                const canCatalog = Boolean(u.permissions?.canManageCatalog);
                const canStaff = Boolean(u.permissions?.canManageStaff || roleTier === 'admin');
                const isActive = u.active !== false;

                return (
                  <div
                    key={u.id}
                    className={`p-4 sm:p-5 bg-white rounded-2xl border transition-all ${
                      isActive ? 'border-cream-300 shadow-xs' : 'border-rose-200 bg-rose-50/20 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      {/* Avatar & details */}
                      <div className="flex items-start gap-3">
                        {u.avatar ? (
                          <img
                            src={u.avatar}
                            alt={u.name}
                            className="w-11 h-11 rounded-full object-cover border border-cream-300 shrink-0"
                          />
                        ) : (
                          <div
                            aria-label={u.name}
                            className="w-11 h-11 rounded-full bg-purple-950 text-cream-100 border border-purple-900 flex items-center justify-center text-sm font-bold font-serif-title shrink-0"
                          >
                            {(u.name || 'A').trim().charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-sm sm:text-base font-bold text-purple-950 font-serif-title">
                              {u.name}
                            </h3>
                            {roleTier === 'admin' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-950 border border-emerald-300 flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3 text-emerald-700" />
                                <span>{isPrimaryAdmin ? t('Owner (Admin)', 'মালিক (অ্যাডমিন)') : t('Admin', 'অ্যাডমিন')}</span>
                              </span>
                            ) : roleTier === 'manager' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-950 border border-purple-300 flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3 text-purple-700" />
                                <span>{t('Manager (Full Products)', 'ম্যানেজার')}</span>
                              </span>
                            ) : isDeliveryStaffUser(u) ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-950 border border-teal-300 flex items-center gap-1">
                                <Truck className="w-3 h-3 text-teal-700" />
                                <span>{t('Delivery & Pickup Staff', 'ডেলিভারি ও পিকআপ স্টাফ')}</span>
                              </span>
                            ) : roleTier === 'editor' ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-950 border border-indigo-300 flex items-center gap-1">
                                <Edit2 className="w-3 h-3 text-indigo-700" />
                                <span>{t('Editor (Production)', 'এডিটর')}</span>
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300 flex items-center gap-1">
                                <Eye className="w-3 h-3 text-amber-700" />
                                <span>{t('View-Only (Auditor)', 'ভিউ-অনলি')}</span>
                              </span>
                            )}
                            {isPrimaryAdmin && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                {t('App Owner', 'অ্যাপ মালিক')}
                              </span>
                            )}
                            {isSelf && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-900">
                                {t('You', 'আপনি')}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => !isPrimaryAdmin && handleToggleUserActive(u)}
                              disabled={isPrimaryAdmin}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer border ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                              }`}
                              title={t('Click to activate or suspend account', 'সচল বা নিষ্ক্রিয় করতে ক্লিক করুন')}
                            >
                              {isActive ? t('● Active', '● সচল') : t('○ Suspended', '○ নিষ্ক্রিয়')}
                            </button>
                          </div>

                          <div className="flex items-center gap-3 text-xs text-purple-900/70 mt-1 flex-wrap">
                            <span className="font-medium text-purple-900/90">{u.title || (isPrimaryAdmin ? t('Owner', 'মালিক') : t('Staff Member', 'স্টাফ'))}</span>
                            <span className="flex items-center gap-1 font-mono text-[11px]">
                              <Mail className="w-3 h-3 text-purple-900/50" />
                              {u.email}
                            </span>
                            {u.phone && (
                              <span className="flex items-center gap-1 font-mono text-[11px]">
                                <Phone className="w-3 h-3 text-purple-900/50" />
                                {u.phone}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleOpenEditUser(u)}
                          className="px-3 py-1.5 bg-cream-100 hover:bg-cream-200 text-purple-950 rounded-xl text-xs font-semibold flex items-center gap-1 border border-cream-300 transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>{t('Edit Permissions', 'পারমিশন এডিট')}</span>
                        </button>

                        {!isPrimaryAdmin && !isSelf && (
                          <>
                            {deleteConfirmId === u.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u.id)}
                                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                                >
                                  {t('Confirm', 'হ্যাঁ')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="px-2 py-1 bg-cream-200 hover:bg-cream-300 text-purple-950 rounded-lg text-xs cursor-pointer"
                                >
                                  {t('No', 'না')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(u.id)}
                                className="p-1.5 text-purple-900/60 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                                title={t('Remove user', 'ইউজার রিমুভ')}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Permissions badges & instant toggle row */}
                    <div className="mt-3 pt-3 border-t border-cream-200 flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase text-purple-900/60 mr-1">
                        {t('Assigned Access (Click to Toggle):', 'পারমিশন (টগল করতে ক্লিক করুন):')}
                      </span>

                      {/* Follow-up toggle badge */}
                      <button
                        type="button"
                        onClick={() => handleToggleInstantPermission(u, 'canFollowUpOrders')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          canFollowUp
                            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                            : 'bg-cream-100 text-purple-900/40 border-cream-300 hover:bg-cream-200'
                        }`}
                        title={t('Toggle Order Follow-up access', 'অর্ডার ফলো-আপ টগল')}
                      >
                        <ShoppingBag className="w-3 h-3" />
                        <span>{t('Follow Up Orders', 'অর্ডার ফলো-আপ')}</span>
                        {canFollowUp ? (
                          <Check className="w-3 h-3 text-amber-800" />
                        ) : (
                          <X className="w-3 h-3 text-purple-900/40" />
                        )}
                      </button>

                      {/* Customization toggle badge */}
                      <button
                        type="button"
                        onClick={() => handleToggleInstantPermission(u, 'canManageCustomizations')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          canCustomize
                            ? 'bg-indigo-50 text-indigo-900 border-indigo-300 hover:bg-indigo-100'
                            : 'bg-cream-100 text-purple-900/40 border-cream-300 hover:bg-cream-200'
                        }`}
                        title={t('Toggle Customization & Pictures access', 'কাস্টমাইজেশন টগল')}
                      >
                        <Scissors className="w-3 h-3" />
                        <span>{t('Customizations & Pictures', 'কাস্টমাইজেশন ও ছবি')}</span>
                        {canCustomize ? (
                          <Check className="w-3 h-3 text-indigo-800" />
                        ) : (
                          <X className="w-3 h-3 text-purple-900/40" />
                        )}
                      </button>

                      {/* Catalog toggle badge */}
                      <button
                        type="button"
                        onClick={() => handleToggleInstantPermission(u, 'canManageCatalog')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          canCatalog
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                            : 'bg-cream-100 text-purple-900/40 border-cream-300 hover:bg-cream-200'
                        }`}
                        title={t('Toggle Catalog access', 'ক্যাটালগ টগল')}
                      >
                        <Layers className="w-3 h-3" />
                        <span>{t('Ready-Made Catalog', 'ক্যাটালগ')}</span>
                        {canCatalog ? (
                          <Check className="w-3 h-3 text-emerald-800" />
                        ) : (
                          <X className="w-3 h-3 text-purple-900/40" />
                        )}
                      </button>

                      {/* Staff Admin badge */}
                      <button
                        type="button"
                        onClick={() => handleToggleInstantPermission(u, 'canManageStaff')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          canStaff
                            ? 'bg-purple-100 text-purple-950 border-purple-300 hover:bg-purple-200'
                            : 'bg-cream-100 text-purple-900/40 border-cream-300 hover:bg-cream-200'
                        }`}
                        title={t('Toggle Staff Admin access', 'ইউজার অ্যাডমিন টগল')}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{t('User Administration', 'ইউজার অ্যাডমিন')}</span>
                        {canStaff ? (
                          <Check className="w-3 h-3 text-purple-900" />
                        ) : (
                          <X className="w-3 h-3 text-purple-900/40" />
                        )}
                      </button>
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
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-purple-950 uppercase tracking-wider">
              {t('Physical Workshop Personnel', 'ওয়ার্কশপ কারিগর ও ডেলিভারি রাইডার')}
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAddArtisanModal(true)}
                className="px-3.5 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <UserPlus className="w-3.5 h-3.5 text-white" />
                <span>{t('Add New Artisan', 'নতুন কারিগর যোগ করুন')}</span>
              </button>
              <button
                onClick={fetchStaff}
                className="p-2 bg-white hover:bg-cream-100 text-purple-950 rounded-xl border border-cream-300 cursor-pointer shadow-2xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${staffLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {staff.map((member) => (
              <div key={member.id} className="bg-white rounded-2xl border border-cream-300 p-5 space-y-4 shadow-xs">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-purple-900 tracking-wider">
                      {member.role}
                    </span>
                    <h3 className="text-base font-bold text-purple-950 mt-0.5">{member.name}</h3>
                    <span className="text-xs text-purple-900/70 font-mono block">{member.phone}</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                    member.active ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-cream-100 text-purple-900/60 border-cream-300'
                  }`}>
                    {member.active ? 'Active on Duty' : 'On Leave'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center text-xs">
                  <div className="p-2 bg-cream-50 rounded-xl border border-cream-200">
                    <span className="text-[10px] text-purple-900/70 block font-semibold">Experience</span>
                    <span className="text-sm font-bold text-purple-950 font-mono">{member.experienceYears} Years</span>
                  </div>
                  <div className="p-2 bg-cream-50 rounded-xl border border-cream-200">
                    <span className="text-[10px] text-purple-900/70 block font-semibold">Assigned Orders</span>
                    <span className="text-sm font-bold text-purple-950 font-mono">{member.assignedOrdersCount}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-cream-200 flex justify-end">
                  <button
                    onClick={() => toggleStaffActive(member.id, member.active)}
                    className="text-xs text-purple-900 hover:text-purple-950 font-semibold cursor-pointer hover:underline"
                  >
                    {member.active ? 'Set On Leave' : 'Set Active on Duty'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================
          USER ADD / EDIT MODAL (Viewport-Fitted 3-Part Layout)
      ======================================================== */}
      {showUserModal && (
        <ViewportPortal>
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs overscroll-contain animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowUserModal(false);
            }}
            role="dialog"
            aria-modal="true"
          >
            <div className="bg-white border border-cream-300 rounded-2xl max-w-2xl w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl text-purple-950 animate-modalPop">
            {/* Fixed Modal Header */}
            <div className="shrink-0 flex items-center justify-between px-5 sm:px-6 py-4 border-b border-cream-200 bg-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-950 text-cream-50 flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-purple-950 font-serif-title truncate">
                    {editingUserId
                      ? t('Edit Staff & Access', 'স্টাফ ও পারমিশন এডিট')
                      : t('Add New Staff Account', 'নতুন স্টাফ অ্যাকাউন্ট তৈরি করুন')}
                  </h3>
                  <p className="text-[11px] text-purple-900/60 truncate">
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
                className="p-1.5 text-purple-900/70 hover:text-purple-950 rounded-lg hover:bg-cream-100 cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form wraps Scrollable Body + Sticky Footer */}
            <form onSubmit={handleSaveUser} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 text-xs">
                {/* STEP 1: 1-Click Role Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-950">
                      {t('1. Choose Staff Role', '১. স্টাফের দায়িত্ব নির্বাচন করুন')}
                    </span>
                    <span className="text-[11px] text-purple-900/60">
                      {t('Auto-configures access & portal permissions', 'স্বয়ংক্রিয়ভাবে পারমিশন সেট হবে')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          key: 'manager',
                          icon: ShieldCheck,
                          label: t('Manager (Product Studio)', 'ম্যানেজার (প্রোডাক্ট স্টুডিও)'),
                          desc: t('Full customization of all products, libraries, prices & orders', 'সকল প্রোডাক্ট, ক্যাটাগরি, দাম, ডিজাইন ও অর্ডার কন্ট্রোল'),
                          activeClass: 'bg-purple-50 border-purple-600 ring-2 ring-purple-500/20 text-purple-950',
                          iconClass: 'text-purple-700'
                        },
                        {
                          key: 'delivery',
                          icon: Truck,
                          label: t('Delivery & Pickup', 'ডেলিভারি ও পিকআপ'),
                          desc: t(`Local ${radiusKm}km pickups & doorstep deliveries`, `${radiusKm} কি.মি. লোকাল পিকআপ ও ডেলিভারি`),
                          activeClass: 'bg-teal-50 border-teal-500 ring-2 ring-teal-500/20 text-teal-950',
                          iconClass: 'text-teal-700'
                        },
                        {
                          key: 'followup',
                          icon: ShoppingBag,
                          label: t('Order Follow-up', 'অর্ডার ফলো-আপ'),
                          desc: t('Manage orders, pickups & customer calls', 'অর্ডার, পিকআপ ও কাস্টমার ফলো-আপ'),
                          activeClass: 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20 text-amber-950',
                          iconClass: 'text-amber-700'
                        },
                        {
                          key: 'editor',
                          icon: Scissors,
                          label: t('Workshop Staff', 'ওয়ার্কশপ স্টাফ'),
                          desc: t('Tailoring queue, designs & ready-made', 'দর্জিদের কাজ, ডিজাইন ও রেডিমেড'),
                          activeClass: 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-500/20 text-indigo-950',
                          iconClass: 'text-indigo-700'
                        },
                        {
                          key: 'viewer',
                          icon: Eye,
                          label: t('View-Only Auditor', 'ভিউ-অনলি অডিটর'),
                          desc: t('Read-only inspection, no edits allowed', 'শুধুমাত্র দেখা যাবে, এডিট নিষেধ'),
                          activeClass: 'bg-slate-100 border-slate-500 ring-2 ring-slate-500/20 text-slate-950',
                          iconClass: 'text-slate-700'
                        },
                        {
                          key: 'admin',
                          icon: ShieldCheck,
                          label: t('Shop Master Admin', 'শপ মাস্টার অ্যাডমিন'),
                          desc: t('Full control over shop, reports & staff', 'শপ, রিপোর্ট ও স্টাফের সম্পূর্ণ নিয়ন্ত্রণ'),
                          activeClass: 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950',
                          iconClass: 'text-emerald-700',
                          disabled: currentUser?.role !== 'admin'
                        }
                      ] as const
                    ).map((roleOption) => {
                      const Icon = roleOption.icon;
                      const isSelected = selectedRoleCard === roleOption.key;
                      const isDisabled =
                        Boolean('disabled' in roleOption && roleOption.disabled) ||
                        Boolean(editingUserId && currentUser?.id === editingUserId);

                      return (
                        <button
                          key={roleOption.key}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => applyUserPreset(roleOption.key)}
                          className={`p-3 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                            isSelected
                              ? roleOption.activeClass
                              : 'bg-cream-50/60 border-cream-300 hover:bg-cream-100 text-purple-950'
                          } ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${roleOption.iconClass}`} />
                              <span className="font-bold text-xs truncate">{roleOption.label}</span>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </div>
                          <p className="text-[10px] opacity-75 leading-snug">{roleOption.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* STEP 2: Essential Account Details */}
                <div className="space-y-3 pt-4 border-t border-cream-200">
                  <span className="text-xs font-bold text-purple-950 block">
                    {t('2. Staff Details & Login Credentials', '২. স্টাফের তথ্য ও লগইন বিবরণ')}
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-purple-950 font-semibold mb-1">
                        {t('Full Name', 'পুরো নাম')} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={userFormData.name}
                        onChange={e => setUserFormData({ ...userFormData, name: e.target.value })}
                        placeholder={t('e.g. Rahim Uddin', 'যেমন: রহিম উদ্দিন')}
                        className="w-full px-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
                      />
                    </div>

                    <div>
                      <label className="block text-purple-950 font-semibold mb-1">
                        {t('Phone Number', 'মোবাইল নম্বর')}
                      </label>
                      <input
                        type="text"
                        value={userFormData.phone}
                        onChange={e => setUserFormData({ ...userFormData, phone: e.target.value })}
                        placeholder="01711-XXXXXX"
                        className="w-full px-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
                      />
                    </div>

                    <div>
                      <label className="block text-purple-950 font-semibold mb-1">
                        {t('Login Email', 'লগইন ইমেইল')} <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        disabled={Boolean(editingUserId)}
                        value={userFormData.email}
                        onChange={e => setUserFormData({ ...userFormData, email: e.target.value })}
                        placeholder="staff@company.com"
                        className="w-full px-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900 disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-purple-950 font-semibold">
                          {editingUserId
                            ? t('New Password (optional)', 'নতুন পাসওয়ার্ড (ঐচ্ছিক)')
                            : t('Password', 'পাসওয়ার্ড')} {!editingUserId && <span className="text-rose-600">*</span>}
                        </label>
                        <button
                          type="button"
                          onClick={generateQuickPassword}
                          className="text-[10px] font-bold text-teal-800 hover:text-teal-950 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{t('Auto-Generate', 'অটো তৈরি')}</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        required={!editingUserId}
                        value={userFormData.password}
                        onChange={e => setUserFormData({ ...userFormData, password: e.target.value })}
                        placeholder={
                          editingUserId
                            ? t('Leave blank to keep unchanged', 'অপরিবর্তিত রাখতে খালি রাখুন')
                            : t('Enter or auto-generate password', 'পাসওয়ার্ড লিখুন বা তৈরি করুন')
                        }
                        className="w-full px-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900 font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-purple-950 font-semibold mb-1">
                        {t('Designation / Job Title', 'পদবী / দায়িত্ব')}
                      </label>
                      <input
                        type="text"
                        value={userFormData.title}
                        onChange={e => setUserFormData({ ...userFormData, title: e.target.value })}
                        placeholder={t('Auto-filled from selected role (editable)', 'রোল অনুযায়ী অটো পূরণ হবে')}
                        className="w-full px-3 py-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
                      />
                    </div>
                  </div>
                </div>

                {/* STEP 3: Optional Collapsible Advanced Permissions */}
                <div className="rounded-xl border border-cream-300 bg-cream-50/50 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedPerms(prev => !prev)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-cream-100/70 transition-colors cursor-pointer text-left"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Sliders className="w-4 h-4 text-purple-900 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-bold text-purple-950 block">
                          {t('Customize Individual Permissions (Optional)', 'আলাদা পারমিশন কাস্টমাইজ করুন (ঐচ্ছিক)')}
                        </span>
                        <span className="text-[11px] text-purple-900/65 block truncate">
                          {userFormData.role === 'admin'
                            ? t('Full access across all modules', 'সব মডিউলে সম্পূর্ণ এক্সেস')
                            : userFormData.staffSpecialty === 'delivery'
                            ? t('Local pickups & doorstep deliveries only', 'শুধুমাত্র লোকাল পিকআপ ও ডেলিভারি')
                            : t(
                                `Orders: ${userFormData.modules.orders.edit ? 'Edit' : 'View'} • Catalog: ${
                                  userFormData.modules.catalog.edit ? 'Edit' : userFormData.modules.catalog.view ? 'View' : 'Off'
                                } • Ready-Made: ${
                                  userFormData.modules.readyMade.edit ? 'Edit' : userFormData.modules.readyMade.view ? 'View' : 'Off'
                                }`,
                                `অর্ডার: ${userFormData.modules.orders.edit ? 'এডিট' : 'ভিউ'} • ক্যাটালগ: ${
                                  userFormData.modules.catalog.edit ? 'এডিট' : userFormData.modules.catalog.view ? 'ভিউ' : 'বন্ধ'
                                }`
                              )}
                        </span>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-900 shrink-0">
                      <span>{showAdvancedPerms ? t('Hide', 'লুকান') : t('Advanced', 'অ্যাডভান্সড')}</span>
                      {showAdvancedPerms ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {showAdvancedPerms && (
                    <div className="p-4 border-t border-cream-200 bg-white">
                      <PermissionMatrixEditor
                        roleTier={userFormData.staffRole}
                        onRoleTierChange={(newTier) => {
                          setUserFormData(prev => ({
                            ...prev,
                            staffRole: newTier,
                            role: newTier === 'admin' ? 'admin' : (prev.role === 'customer' ? 'customer' : 'staff')
                          }));
                        }}
                        modules={userFormData.modules}
                        onModulesChange={(newModules) => {
                          setUserFormData(prev => ({
                            ...prev,
                            modules: newModules,
                            canFollowUpOrders: Boolean(newModules.orders.edit),
                            canManageCustomizations: Boolean(newModules.catalog.edit),
                            canManageCatalog: Boolean(newModules.catalog.create || newModules.catalog.edit),
                            canManageStaff: Boolean(newModules.staff.manage || prev.staffRole === 'admin')
                          }));
                        }}
                        isSelf={Boolean(editingUserId && currentUser?.id === editingUserId)}
                        canAssignAdmin={currentUser?.role === 'admin'}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Fixed Modal Footer */}
              <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-3.5 border-t border-cream-200 bg-cream-50/80 text-xs">
                <span className="text-[11px] text-purple-900/70">
                  {userFormData.role === 'staff'
                    ? t('Staff signs in at /staff with this email & password.', 'স্টাফ এই ইমেইল ও পাসওয়ার্ড দিয়ে /staff পোর্টালে লগইন করবে।')
                    : t('Admin account has full Shop Master privileges.', 'অ্যাডমিন অ্যাকাউন্টের সম্পূর্ণ শপ মাস্টার এক্সেস থাকবে।')}
                </span>
                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowUserModal(false)}
                    className="px-4 py-2 bg-white hover:bg-cream-100 text-purple-950 border border-cream-300 rounded-xl font-semibold cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                  <button
                    type="submit"
                    disabled={savingUser}
                    className="px-5 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl font-semibold shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {savingUser ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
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
          ADD ARTISAN MODAL
      ======================================================== */}
      {showAddArtisanModal && (
        <ModalShell
          onClose={() => setShowAddArtisanModal(false)}
          onSubmit={handleAddArtisan}
          maxWidthClass="max-w-lg"
          panelClassName="bg-white border-cream-300 text-purple-950"
          headerClassName="border-cream-200 bg-cream-50/60"
          footerClassName="border-cream-200 bg-cream-50/80"
          closeButtonClassName="text-purple-950/60 hover:text-purple-950 hover:bg-cream-200"
          title={<span className="font-serif-title">{t('Add New Workshop Artisan', 'নতুন কারিগর যোগ করুন')}</span>}
          bodyClassName="p-5 sm:p-6 space-y-3.5 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setShowAddArtisanModal(false)}
                className="px-3.5 py-2 bg-cream-100 hover:bg-cream-200 text-purple-950 rounded-xl font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-purple-950 hover:bg-purple-900 text-cream-50 rounded-xl font-semibold cursor-pointer"
              >
                Save Artisan
              </button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-purple-950 font-semibold mb-1">Full Name</label>
              <input
                type="text"
                required
                value={artisanName}
                onChange={(e) => setArtisanName(e.target.value)}
                placeholder="e.g. Master Rafiqul Islam"
                className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
              />
            </div>
            <div>
              <label className="block text-purple-950 font-semibold mb-1">Role</label>
              <select
                value={artisanRole}
                onChange={(e) => setArtisanRole(e.target.value)}
                className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 font-medium focus:outline-none"
              >
                <option value="Master Tailor">Master Tailor</option>
                <option value="Cutting Master">Cutting Master</option>
                <option value="Artisan Stitcher">Artisan Stitcher</option>
                <option value="Quality Inspector">Quality Inspector</option>
                <option value="Delivery Rider">Delivery Rider</option>
              </select>
            </div>
            <div>
              <label className="block text-purple-950 font-semibold mb-1">Phone</label>
              <input
                type="text"
                required
                value={artisanPhone}
                onChange={(e) => setArtisanPhone(e.target.value)}
                placeholder="01711-XXXXXX"
                className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 placeholder:text-purple-900/40 focus:outline-none focus:ring-2 focus:ring-purple-900"
              />
            </div>
            <div>
              <label className="block text-purple-950 font-semibold mb-1">Experience (Years)</label>
              <input
                type="number"
                value={artisanExperience}
                onChange={(e) => setArtisanExperience(e.target.value)}
                className="w-full p-2.5 bg-cream-50 border border-cream-300 rounded-xl text-purple-950 focus:outline-none focus:ring-2 focus:ring-purple-900"
              />
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
};
