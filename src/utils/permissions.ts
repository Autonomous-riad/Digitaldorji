import { StaffRoleTier, PermissionModule, PermissionAction, GranularPermissions } from '../types/permissions';
import { UserPermissions, UserProfile } from '../types/auth';

/**
 * Standard Granular Permission Defaults for each role tier:
 * - admin: Unrestricted access across all modules and actions (Owner)
 * - manager: Full product customization (catalog + readyMade CRUD) plus order/customer operations; no staff/settings mutations
 * - editor: Can view, create, and edit operations (orders, catalog, ready-made, customers), but cannot delete or manage staff
 * - viewer: View-only access, cannot create, edit, delete, or manage staff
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
    staff: { view: false, create: false, edit: false, delete: false, manage: false },
    reports: { view: true, create: false, edit: false, delete: false },
    settings: { view: false, create: false, edit: false, delete: false }
  },
  editor: {
    orders: { view: true, create: true, edit: true, delete: false },
    catalog: { view: true, create: true, edit: true, delete: false },
    readyMade: { view: true, create: true, edit: true, delete: false },
    customers: { view: true, create: true, edit: true, delete: false },
    staff: { view: false, create: false, edit: false, delete: false, manage: false },
    reports: { view: false, create: false, edit: false, delete: false },
    settings: { view: false, create: false, edit: false, delete: false }
  },
  viewer: {
    orders: { view: true, create: false, edit: false, delete: false },
    catalog: { view: true, create: false, edit: false, delete: false },
    readyMade: { view: true, create: false, edit: false, delete: false },
    customers: { view: true, create: false, edit: false, delete: false },
    staff: { view: false, create: false, edit: false, delete: false, manage: false },
    reports: { view: true, create: false, edit: false, delete: false },
    settings: { view: false, create: false, edit: false, delete: false }
  }
};

/**
 * Build complete UserPermissions object based on role tier and optional overrides
 */
export function buildUserPermissions(
  roleTier: StaffRoleTier,
  customModules?: Partial<GranularPermissions>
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

  return {
    staffRole: roleTier,
    canFollowUpOrders: mergedModules.orders.edit,
    canManageCustomizations: mergedModules.catalog.edit,
    canManageCatalog: mergedModules.catalog.create || mergedModules.catalog.edit,
    canManageStaff: mergedModules.staff.manage || roleTier === 'admin',
    modules: mergedModules
  };
}

/**
 * Determine the effective role tier of a user (admin, editor, or viewer)
 */
export function getStaffRoleTier(user: Partial<UserProfile> | null | undefined): StaffRoleTier {
  if (!user) return 'viewer';
  if (user.role === 'admin') return 'admin';
  if (user.permissions?.staffRole) return user.permissions.staffRole;
  if (user.permissions?.canManageStaff) return 'admin';
  if (
    user.permissions?.canFollowUpOrders !== false ||
    user.permissions?.canManageCustomizations ||
    user.permissions?.canManageCatalog
  ) {
    return 'editor';
  }
  return 'viewer';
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

  // Fallback to legacy permission flags if module matches
  if (module === 'orders' && (action === 'edit' || action === 'create')) {
    if (user.permissions?.canFollowUpOrders === false) return false;
    return true;
  }
  if (module === 'catalog' && (action === 'edit' || action === 'create')) {
    if (user.permissions?.canManageCatalog === false && user.permissions?.canManageCustomizations === false) {
      return false;
    }
  }
  if (module === 'staff' && (action === 'manage' || action === 'create' || action === 'delete' || action === 'edit')) {
    return Boolean(user.permissions?.canManageStaff);
  }

  // Fallback to standard role tier defaults
  const tierDefaults = DEFAULT_ROLE_PERMISSIONS[roleTier];
  const modDefaults: any = tierDefaults[module];
  if (modDefaults && modDefaults[action] !== undefined) {
    return Boolean(modDefaults[action]);
  }

  // Default secure fallback: deny
  return false;
}

/**
 * Route protection mapping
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

  // Allow sub-routes that relate to production / logistics / delivery / pickups if order access is allowed
  if (
    cleanPath.startsWith('/admin/production') ||
    cleanPath.startsWith('/admin/logistics') ||
    cleanPath.startsWith('/admin/delivery') ||
    cleanPath.startsWith('/admin/pickups') ||
    cleanPath.startsWith('/admin/measurements') ||
    cleanPath.startsWith('/admin/payments') ||
    cleanPath.startsWith('/admin/alterations') ||
    cleanPath.startsWith('/admin/inquiries')
  ) {
    return hasPermission(user, 'orders', 'view');
  }

  return true;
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
 * Alteration stages a Delivery Rider is permitted to transition into (transit legs only).
 */
export const RIDER_ALLOWED_ALTERATION_STAGES = [
  'picked_up',
  'out_for_delivery',
  'completed',
] as const;

/**
 * Staff Portal (/staff/*) route protection mapping.
 * Strictly blocks Admin-only modules (settings, staff management, reports, database).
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

  if (
    cleanPath.startsWith('/staff/local-logistics') ||
    cleanPath.startsWith('/staff/pickups') ||
    cleanPath.startsWith('/staff/delivery') ||
    cleanPath.startsWith('/staff/alterations')
  ) {
    return isDelivery || hasPermission(user, 'orders', 'view');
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
 * Only Shop Admin and Manager tier accounts can issue refunds or manually settle/override payments.
 */
export function canManageOrderFinance(user?: UserProfile | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'staff') return false;
  return getStaffRoleTier(user) === 'manager';
}


