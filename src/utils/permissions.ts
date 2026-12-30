import {
  StaffRoleTier,
  PermissionModule,
  PermissionAction,
  GranularPermissions,
  StaffCapability,
  StaffCapabilities,
  StaffTemplateKey
} from '../types/permissions';
import { UserPermissions, UserProfile } from '../types/auth';

/**
 * Standard least-privilege Granular Permission Defaults for each role tier:
 * - admin: Unrestricted access across all modules and actions (Owner)
 * - manager: Full Product Studio CRUD, orders & customer operations, read-only reports/staff/settings; can reverse payments & assign staff
 * - editor: Least-privilege operational default (view & edit orders only — NO customer export, NO catalog/readyMade edits, NO walk-in order creation unless explicitly enabled by template/matrix)
 * - viewer: Least-privilege read-only access to orders & product catalog (NO customer PII, NO reports, NO mutations)
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<StaffRoleTier, GranularPermissions> = {
  admin: {
    orders: { view: true, create: true, edit: true, delete: true },
    catalog: { view: true, create: true, edit: true, delete: true },
    readyMade: { view: true, create: true, edit: true, delete: true },
    customers: { view: true, create: true, edit: true, delete: true },
    staff: { view: true, create: true, edit: true, delete: true, manage: true },
    reports: { view: true, create: true, edit: true, delete: true },
    settings: { view: true, create: true, edit: true, delete: true }
  },
  manager: {
    orders: { view: true, create: true, edit: true, delete: false },
    catalog: { view: true, create: true, edit: true, delete: true },
    readyMade: { view: true, create: true, edit: true, delete: true },
    customers: { view: true, create: true, edit: true, delete: false },
    staff: { view: true, create: false, edit: false, delete: false, manage: false },
    reports: { view: true, create: false, edit: false, delete: false },
    settings: { view: true, create: false, edit: false, delete: false }
  },
  editor: {
    orders: { view: true, create: false, edit: true, delete: false },
    catalog: { view: false, create: false, edit: false, delete: false },
    readyMade: { view: false, create: false, edit: false, delete: false },
    customers: { view: false, create: false, edit: false, delete: false },
    staff: { view: false, create: false, edit: false, delete: false, manage: false },
    reports: { view: false, create: false, edit: false, delete: false },
    settings: { view: false, create: false, edit: false, delete: false }
  },
  viewer: {
    orders: { view: true, create: false, edit: false, delete: false },
    catalog: { view: true, create: false, edit: false, delete: false },
    readyMade: { view: true, create: false, edit: false, delete: false },
    customers: { view: false, create: false, edit: false, delete: false },
    staff: { view: false, create: false, edit: false, delete: false, manage: false },
    reports: { view: false, create: false, edit: false, delete: false },
    settings: { view: false, create: false, edit: false, delete: false }
  }
};

export interface StaffTemplateDefinition {
  key: StaffTemplateKey;
  role: 'admin' | 'staff';
  staffRole: StaffRoleTier;
  staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
  defaultTitle: string;
  modules: GranularPermissions;
  capabilities: StaffCapabilities;
}

/**
 * Canonical least-privilege role templates for staff accounts.
 * Shop Admin can still grant extra permissions via the permission matrix & capability toggles.
 */
export const STAFF_ROLE_TEMPLATES: Record<StaffTemplateKey, StaffTemplateDefinition> = {
  delivery: {
    key: 'delivery',
    role: 'staff',
    staffRole: 'editor',
    staffSpecialty: 'delivery',
    defaultTitle: 'Local Delivery & Pickup Staff',
    modules: {
      orders: { view: true, create: false, edit: true, delete: false },
      catalog: { view: false, create: false, edit: false, delete: false },
      readyMade: { view: false, create: false, edit: false, delete: false },
      customers: { view: false, create: false, edit: false, delete: false },
      staff: { view: false, create: false, edit: false, delete: false, manage: false },
      reports: { view: false, create: false, edit: false, delete: false },
      settings: { view: false, create: false, edit: false, delete: false }
    },
    capabilities: {
      canViewAllLocalStops: false,
      canViewCustomerContact: false, // Contact is only shown on stops assigned to the rider themselves
      canAssignStaff: false,
      canManageAlterations: false,
      canReversePayment: false
    }
  },
  workshop: {
    key: 'workshop',
    role: 'staff',
    staffRole: 'editor',
    staffSpecialty: 'workshop',
    defaultTitle: 'Workshop Tailor',
    modules: {
      orders: { view: true, create: false, edit: true, delete: false },
      catalog: { view: false, create: false, edit: false, delete: false },
      readyMade: { view: false, create: false, edit: false, delete: false },
      customers: { view: false, create: false, edit: false, delete: false },
      staff: { view: false, create: false, edit: false, delete: false, manage: false },
      reports: { view: false, create: false, edit: false, delete: false },
      settings: { view: false, create: false, edit: false, delete: false }
    },
    capabilities: {
      canViewAllLocalStops: false,
      canViewCustomerContact: false,
      canAssignStaff: false,
      canManageAlterations: false,
      canReversePayment: false
    }
  },
  orders: {
    key: 'orders',
    role: 'staff',
    staffRole: 'editor',
    staffSpecialty: 'orders',
    defaultTitle: 'Order Follow-up Coordinator',
    modules: {
      orders: { view: true, create: true, edit: true, delete: false },
      catalog: { view: true, create: false, edit: false, delete: false },
      readyMade: { view: true, create: false, edit: false, delete: false },
      customers: { view: true, create: true, edit: true, delete: false },
      staff: { view: false, create: false, edit: false, delete: false, manage: false },
      reports: { view: false, create: false, edit: false, delete: false },
      settings: { view: false, create: false, edit: false, delete: false }
    },
    capabilities: {
      canViewAllLocalStops: true,
      canViewCustomerContact: true,
      canAssignStaff: true,
      canManageAlterations: true,
      canReversePayment: false
    }
  },
  viewer: {
    key: 'viewer',
    role: 'staff',
    staffRole: 'viewer',
    staffSpecialty: 'auditor',
    defaultTitle: 'View-Only Auditor',
    modules: {
      orders: { view: true, create: false, edit: false, delete: false },
      catalog: { view: true, create: false, edit: false, delete: false },
      readyMade: { view: true, create: false, edit: false, delete: false },
      customers: { view: false, create: false, edit: false, delete: false },
      staff: { view: false, create: false, edit: false, delete: false, manage: false },
      reports: { view: false, create: false, edit: false, delete: false },
      settings: { view: false, create: false, edit: false, delete: false }
    },
    capabilities: {
      canViewAllLocalStops: false,
      canViewCustomerContact: false,
      canAssignStaff: false,
      canManageAlterations: false,
      canReversePayment: false
    }
  },
  manager: {
    key: 'manager',
    role: 'staff',
    staffRole: 'manager',
    staffSpecialty: 'manager',
    defaultTitle: 'Product & Operations Manager',
    modules: {
      orders: { view: true, create: true, edit: true, delete: false },
      catalog: { view: true, create: true, edit: true, delete: true },
      readyMade: { view: true, create: true, edit: true, delete: true },
      customers: { view: true, create: true, edit: true, delete: false },
      staff: { view: true, create: false, edit: false, delete: false, manage: false },
      reports: { view: true, create: false, edit: false, delete: false },
      settings: { view: true, create: false, edit: false, delete: false }
    },
    capabilities: {
      canViewAllLocalStops: true,
      canViewCustomerContact: true,
      canAssignStaff: true,
      canManageAlterations: true,
      canReversePayment: true
    }
  },
  admin: {
    key: 'admin',
    role: 'admin',
    staffRole: 'admin',
    defaultTitle: 'Shop Administrator',
    modules: { ...DEFAULT_ROLE_PERMISSIONS.admin },
    capabilities: {
      canViewAllLocalStops: true,
      canViewCustomerContact: true,
      canAssignStaff: true,
      canManageAlterations: true,
      canReversePayment: true
    }
  }
};

export function getDefaultCapabilitiesForSpecialty(
  roleTier: StaffRoleTier,
  specialty?: UserPermissions['staffSpecialty']
): StaffCapabilities {
  if (roleTier === 'admin') return { ...STAFF_ROLE_TEMPLATES.admin.capabilities };
  if (roleTier === 'manager' || specialty === 'manager') return { ...STAFF_ROLE_TEMPLATES.manager.capabilities };
  if (specialty === 'orders') return { ...STAFF_ROLE_TEMPLATES.orders.capabilities };
  if (specialty === 'delivery') return { ...STAFF_ROLE_TEMPLATES.delivery.capabilities };
  if (specialty === 'workshop') return { ...STAFF_ROLE_TEMPLATES.workshop.capabilities };
  if (roleTier === 'viewer' || specialty === 'auditor') return { ...STAFF_ROLE_TEMPLATES.viewer.capabilities };
  return {
    canViewAllLocalStops: false,
    canViewCustomerContact: false,
    canAssignStaff: false,
    canManageAlterations: false,
    canReversePayment: false
  };
}

/**
 * Build complete UserPermissions object based on role tier, optional module overrides, specialty, and capabilities
 */
export function buildUserPermissions(
  roleTier: StaffRoleTier,
  customModules?: Partial<GranularPermissions>,
  options?: {
    staffSpecialty?: UserPermissions['staffSpecialty'];
    capabilities?: Partial<StaffCapabilities>;
  }
): UserPermissions {
  const baseDefaults = DEFAULT_ROLE_PERMISSIONS[roleTier];
  const mergedModules = {
    orders: { ...baseDefaults.orders, ...(customModules?.orders || {}) },
    catalog: { ...baseDefaults.catalog, ...(customModules?.catalog || {}) },
    readyMade: { ...baseDefaults.readyMade, ...(customModules?.readyMade || {}) },
    customers: { ...baseDefaults.customers, ...(customModules?.customers || {}) },
    staff: { ...baseDefaults.staff, ...(customModules?.staff || {}) },
    reports: { ...baseDefaults.reports, ...(customModules?.reports || {}) },
    settings: { ...baseDefaults.settings, ...(customModules?.settings || {}) }
  };

  const defaultCaps = getDefaultCapabilitiesForSpecialty(roleTier, options?.staffSpecialty);
  const mergedCaps: StaffCapabilities = {
    canViewAllLocalStops:
      options?.capabilities?.canViewAllLocalStops !== undefined
        ? Boolean(options.capabilities.canViewAllLocalStops)
        : defaultCaps.canViewAllLocalStops,
    canViewCustomerContact:
      options?.capabilities?.canViewCustomerContact !== undefined
        ? Boolean(options.capabilities.canViewCustomerContact)
        : defaultCaps.canViewCustomerContact,
    canAssignStaff:
      options?.capabilities?.canAssignStaff !== undefined
        ? Boolean(options.capabilities.canAssignStaff)
        : defaultCaps.canAssignStaff,
    canManageAlterations:
      options?.capabilities?.canManageAlterations !== undefined
        ? Boolean(options.capabilities.canManageAlterations)
        : defaultCaps.canManageAlterations,
    canReversePayment:
      options?.capabilities?.canReversePayment !== undefined
        ? Boolean(options.capabilities.canReversePayment)
        : defaultCaps.canReversePayment
  };

  return {
    staffRole: roleTier,
    ...(options?.staffSpecialty ? { staffSpecialty: options.staffSpecialty } : {}),
    canFollowUpOrders: mergedModules.orders.edit,
    canManageCustomizations: mergedModules.catalog.edit,
    canManageCatalog: mergedModules.catalog.create || mergedModules.catalog.edit,
    canManageStaff: mergedModules.staff.manage || roleTier === 'admin',
    ...mergedCaps,
    modules: mergedModules
  };
}

export function buildStaffTemplatePermissions(templateKey: StaffTemplateKey): UserPermissions {
  const tpl = STAFF_ROLE_TEMPLATES[templateKey];
  return buildUserPermissions(tpl.staffRole, tpl.modules, {
    staffSpecialty: tpl.staffSpecialty,
    capabilities: tpl.capabilities
  });
}

/**
 * Determine the effective role tier of a user (admin, manager, editor, or viewer)
 */
export function getStaffRoleTier(user: Partial<UserProfile> | null | undefined): StaffRoleTier {
  if (!user) return 'viewer';
  if (user.role === 'admin') return 'admin';
  if (user.permissions?.staffRole) return user.permissions.staffRole;
  if (user.permissions?.canManageStaff) return 'admin';
  if (
    user.permissions?.canFollowUpOrders ||
    user.permissions?.canManageCustomizations ||
    user.permissions?.canManageCatalog
  ) {
    return 'editor';
  }
  return 'viewer';
}

/**
 * Identify whether a staff account is a Product & Operations Manager
 */
export function isManagerUser(user: Partial<UserProfile> | null | undefined): boolean {
  if (!user || user.role !== 'staff') return false;
  return (
    user.permissions?.staffRole === 'manager' ||
    user.permissions?.staffSpecialty === 'manager'
  );
}

/**
 * Identify whether a staff account is a dedicated Local Delivery & Pickup Staff member
 */
export function isDeliveryStaffUser(user: Partial<UserProfile> | null | undefined): boolean {
  if (!user || user.role !== 'staff') return false;
  if (user.permissions?.staffSpecialty === 'delivery') return true;
  if (user.permissions?.staffSpecialty) return false;
  const title = (user.title || '').toLowerCase();
  return title.includes('delivery') || title.includes('rider') || title.includes('pickup');
}

/**
 * Identify whether a staff account is an Order Follow-up Coordinator
 */
export function isOrderCoordinatorUser(user: Partial<UserProfile> | null | undefined): boolean {
  if (!user || user.role !== 'staff') return false;
  return user.permissions?.staffSpecialty === 'orders';
}

/**
 * Identify whether a staff account is a Workshop Tailor / Production artisan account
 */
export function isWorkshopStaffUser(user: Partial<UserProfile> | null | undefined): boolean {
  if (!user || user.role !== 'staff') return false;
  if (isManagerUser(user) || isDeliveryStaffUser(user) || isOrderCoordinatorUser(user)) return false;
  if (user.permissions?.staffSpecialty === 'workshop') return true;
  if (user.permissions?.staffSpecialty === 'auditor' || getStaffRoleTier(user) === 'viewer') return false;
  const title = (user.title || '').toLowerCase();
  return (
    title.includes('tailor') ||
    title.includes('workshop') ||
    title.includes('cutter') ||
    title.includes('cutting') ||
    title.includes('stitch') ||
    title.includes('artisan') ||
    title.includes('inspector') ||
    getStaffRoleTier(user) === 'editor'
  );
}

/**
 * Check a fine-grained operational capability on a user account.
 * Respects explicit boolean overrides stored on user.permissions, falling back to least-privilege specialty defaults.
 */
export function hasStaffCapability(
  user: Partial<UserProfile> | null | undefined,
  capability: StaffCapability
): boolean {
  if (!user) return false;
  if (user.role === 'customer') return false;
  if (user.role === 'admin') return true;

  const roleTier = getStaffRoleTier(user);
  if (roleTier === 'admin') return true;

  const explicit = user.permissions?.[capability];
  if (typeof explicit === 'boolean') {
    return explicit;
  }

  const specialty =
    user.permissions?.staffSpecialty ||
    (isDeliveryStaffUser(user)
      ? 'delivery'
      : isManagerUser(user)
      ? 'manager'
      : isOrderCoordinatorUser(user)
      ? 'orders'
      : isWorkshopStaffUser(user)
      ? 'workshop'
      : roleTier === 'viewer'
      ? 'auditor'
      : undefined);

  return getDefaultCapabilitiesForSpecialty(roleTier, specialty)[capability];
}

/**
 * Check if a user has a specific granular permission for a module and action
 */
export function hasPermission(
  user: Partial<UserProfile> | null | undefined,
  module: PermissionModule,
  action: PermissionAction
): boolean {
  if (!user) return false;
  if (user.role === 'customer') return false;

  // Primary super-admin check
  if (user.role === 'admin') return true;

  const roleTier = getStaffRoleTier(user);
  if (roleTier === 'admin') return true;

  // Check explicit module override if present on user profile
  const userModules: any = user.permissions?.modules;
  if (userModules && userModules[module] && userModules[module][action] !== undefined) {
    return Boolean(userModules[module][action]);
  }

  // Fallback to specialty template defaults when a specialty is known
  const specialty = user.permissions?.staffSpecialty;
  if (specialty === 'delivery' || specialty === 'workshop' || specialty === 'orders' || specialty === 'manager') {
    const tplKey: StaffTemplateKey = specialty;
    const tplMod: any = STAFF_ROLE_TEMPLATES[tplKey].modules[module];
    if (tplMod && tplMod[action] !== undefined) {
      return Boolean(tplMod[action]);
    }
  }
  if (specialty === 'auditor') {
    const tplMod: any = STAFF_ROLE_TEMPLATES.viewer.modules[module];
    if (tplMod && tplMod[action] !== undefined) {
      return Boolean(tplMod[action]);
    }
  }

  // Legacy flag fallback (only for edit/manage when no explicit modules object exists)
  if (module === 'orders' && action === 'edit') {
    return Boolean(user.permissions?.canFollowUpOrders);
  }
  if (module === 'catalog' && (action === 'edit' || action === 'create')) {
    return Boolean(user.permissions?.canManageCatalog || user.permissions?.canManageCustomizations);
  }
  if (module === 'staff' && (action === 'manage' || action === 'create' || action === 'delete' || action === 'edit')) {
    return Boolean(user.permissions?.canManageStaff);
  }

  // Fallback to standard least-privilege role tier defaults
  const tierDefaults = DEFAULT_ROLE_PERMISSIONS[roleTier];
  const modDefaults: any = tierDefaults[module];
  if (modDefaults && modDefaults[action] !== undefined) {
    return Boolean(modDefaults[action]);
  }

  // Default secure fallback: deny
  return false;
}

/**
 * Route protection mapping for Admin Portal (/admin/*)
 */
export function canAccessRoute(
  user: Partial<UserProfile> | null | undefined,
  path: string
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;

  const cleanPath = path.split('?')[0].replace(/\/+$/, '');

  if (cleanPath === '/admin' || cleanPath === '/admin/dashboard') {
    return hasPermission(user, 'reports', 'view') || hasPermission(user, 'orders', 'view');
  }
  if (cleanPath.startsWith('/admin/orders')) {
    return hasPermission(user, 'orders', 'view');
  }
  if (cleanPath.startsWith('/admin/ready-made')) {
    return hasPermission(user, 'readyMade', 'view');
  }
  if (cleanPath.startsWith('/admin/customers')) {
    return hasPermission(user, 'customers', 'view');
  }
  if (cleanPath.startsWith('/admin/staff') || cleanPath.startsWith('/admin/users')) {
    return hasPermission(user, 'staff', 'view');
  }
  if (cleanPath.startsWith('/admin/products') || cleanPath.startsWith('/admin/catalog') || cleanPath.startsWith('/admin/ready-made')) {
    return hasPermission(user, 'catalog', 'view') || hasPermission(user, 'readyMade', 'view');
  }
  if (cleanPath.startsWith('/admin/reports')) {
    return hasPermission(user, 'reports', 'view');
  }
  if (cleanPath.startsWith('/admin/settings') || cleanPath.startsWith('/admin/database')) {
    return hasPermission(user, 'settings', 'view');
  }
  if (cleanPath.startsWith('/admin/alterations')) {
    return hasStaffCapability(user, 'canManageAlterations');
  }

  // Allow sub-routes that relate to production / logistics / delivery / pickups if order access is allowed
  if (
    cleanPath.startsWith('/admin/production') ||
    cleanPath.startsWith('/admin/logistics') ||
    cleanPath.startsWith('/admin/delivery') ||
    cleanPath.startsWith('/admin/pickups') ||
    cleanPath.startsWith('/admin/measurements') ||
    cleanPath.startsWith('/admin/payments') ||
    cleanPath.startsWith('/admin/inquiries')
  ) {
    return hasPermission(user, 'orders', 'view');
  }

  return true;
}

/**
 * Alteration stages a Delivery Rider is permitted to transition into (transit legs only)
 * IF explicitly granted the `canManageAlterations` capability.
 */
export const RIDER_ALLOWED_ALTERATION_STAGES = [
  'picked_up',
  'out_for_delivery',
  'completed',
] as const;

/**
 * Staff Portal (/staff/*) route protection mapping.
 * Strictly blocks Admin-only modules and enforces role-scoped modules & capabilities.
 */
export function canAccessStaffRoute(
  user: Partial<UserProfile> | null | undefined,
  path: string
): boolean {
  if (!user || user.role !== 'staff') return false;

  const cleanPath = path.split('?')[0].replace(/\/+$/, '');
  const isDelivery = isDeliveryStaffUser(user);

  if (cleanPath === '/staff' || cleanPath === '/staff/dashboard' || cleanPath === '/staff/profile') {
    return true;
  }

  if (cleanPath.startsWith('/staff/alterations')) {
    return hasStaffCapability(user, 'canManageAlterations');
  }

  if (
    cleanPath.startsWith('/staff/local-logistics') ||
    cleanPath.startsWith('/staff/pickups') ||
    cleanPath.startsWith('/staff/delivery')
  ) {
    return isDelivery || hasStaffCapability(user, 'canViewAllLocalStops');
  }

  if (cleanPath.startsWith('/staff/orders') || cleanPath.startsWith('/staff/production')) {
    return !isDelivery && hasPermission(user, 'orders', 'view');
  }

  if (cleanPath.startsWith('/staff/products')) {
    return hasPermission(user, 'catalog', 'view') || hasPermission(user, 'readyMade', 'view');
  }

  if (cleanPath.startsWith('/staff/ready-made')) {
    return hasPermission(user, 'readyMade', 'view');
  }

  if (cleanPath.startsWith('/staff/catalog')) {
    return hasPermission(user, 'catalog', 'view');
  }

  if (cleanPath.startsWith('/staff/customers')) {
    return hasPermission(user, 'customers', 'view');
  }

  return false;
}

/**
 * Only Shop Admin, Manager tier accounts, or accounts explicitly granted `canReversePayment`
 * can issue refunds, reverse collections, or manually override payments.
 */
export function canManageOrderFinance(user?: UserProfile | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'staff') return false;
  return getStaffRoleTier(user) === 'manager' || hasStaffCapability(user, 'canReversePayment');
}
