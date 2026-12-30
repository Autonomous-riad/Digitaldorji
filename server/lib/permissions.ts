import { Response, NextFunction } from 'express';
import { AuthenticatedRequest, requireAuth } from '../auth';
import { User } from '../db';
import {
  StaffRoleTier,
  PermissionModule,
  PermissionAction,
  GranularPermissions,
  StaffCapability,
  StaffCapabilities,
  StaffTemplateKey
} from '../../src/types/permissions';
import {
  DEFAULT_ROLE_PERMISSIONS,
  STAFF_ROLE_TEMPLATES,
  getStaffRoleTier,
  hasPermission,
  hasStaffCapability,
  isDeliveryStaffUser,
  isWorkshopStaffUser,
  isOrderCoordinatorUser,
  isManagerUser,
  buildUserPermissions,
  buildStaffTemplatePermissions,
  getDefaultCapabilitiesForSpecialty
} from '../../src/utils/permissions';

export type {
  StaffRoleTier,
  PermissionModule,
  PermissionAction,
  GranularPermissions,
  StaffCapability,
  StaffCapabilities,
  StaffTemplateKey
};
export {
  DEFAULT_ROLE_PERMISSIONS,
  STAFF_ROLE_TEMPLATES,
  getStaffRoleTier,
  hasPermission,
  hasStaffCapability,
  isDeliveryStaffUser,
  isWorkshopStaffUser,
  isOrderCoordinatorUser,
  isManagerUser,
  buildUserPermissions,
  buildStaffTemplatePermissions,
  getDefaultCapabilitiesForSpecialty
};

/**
 * Express middleware to enforce granular role-based permissions on backend endpoints.
 * Returns 403 Forbidden with structured code if unauthorized.
 */
export function requirePermission(module: PermissionModule, action: PermissionAction) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // Shop Master Super-Admin always has full bypass
      if (user.role === 'admin') {
        return next();
      }

      // Check granular permission
      if (hasPermission(user as any, module, action)) {
        return next();
      }

      return res.status(403).json({
        error: `Permission denied: You do not have ${action.toUpperCase()} privileges for the ${module.toUpperCase()} module.`,
        code: 'PERMISSION_DENIED',
        module,
        action,
        userRole: user.role,
        userTier: getStaffRoleTier(user as any)
      });
    });
  };
}

/**
 * Express middleware to enforce a fine-grained staff operational capability.
 */
export function requireCapability(capability: StaffCapability, errorCode = 'CAPABILITY_DENIED') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (user.role === 'admin' || hasStaffCapability(user as any, capability)) {
        return next();
      }
      return res.status(403).json({
        error: `Permission denied: Missing required operational capability (${capability}).`,
        code: errorCode,
        capability,
        userRole: user.role,
        userTier: getStaffRoleTier(user as any)
      });
    });
  };
}

/**
 * Express middleware that permits access if user has the requested action on ANY of the provided modules
 * (e.g., Owner or Manager editing shared Product Studio libraries for catalog or readyMade).
 */
export function requireAnyPermission(modules: PermissionModule[], action: PermissionAction) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (user.role === 'admin') {
        return next();
      }
      if (modules.some((mod) => hasPermission(user as any, mod, action))) {
        return next();
      }
      return res.status(403).json({
        error: `Permission denied: Owner or Manager ${action.toUpperCase()} privileges required.`,
        code: 'PERMISSION_DENIED',
        modules,
        action,
        userRole: user.role,
        userTier: getStaffRoleTier(user as any)
      });
    });
  };
}

/**
 * Express middleware restricting sensitive financial controls (refunds & manual payment settlement)
 * strictly to Shop Master Admin and Manager tier accounts (or explicit canReversePayment).
 */
export function requireAdminOrManager(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (
      user.role === 'admin' ||
      (user.role === 'staff' && (getStaffRoleTier(user as any) === 'manager' || hasStaffCapability(user as any, 'canReversePayment')))
    ) {
      return next();
    }
    return res.status(403).json({
      error: 'Permission denied: Only Shop Admin or Managers can perform refunds or manual payment overrides.',
      code: 'FINANCE_MANAGER_REQUIRED',
      userRole: user.role,
      userTier: getStaffRoleTier(user as any),
    });
  });
}

/**
 * Enforce strict anti-self-escalation and role boundary rules
 */
export function validateStaffMutation(
  actingUser: User,
  targetUserId: string | null,
  mutationData: {
    role?: string;
    permissions?: any;
    active?: boolean;
  }
): { allowed: boolean; error?: string } {
  const isSuperAdmin = actingUser.role === 'admin';

  // 1. SELF-ESCALATION PREVENTION:
  // Staff cannot escalate their own permissions, change their own role, or toggle their own status.
  if (targetUserId && actingUser.id === targetUserId) {
    if (mutationData.role !== undefined && mutationData.role !== actingUser.role) {
      return {
        allowed: false,
        error: 'Self-escalation forbidden: You cannot change your own role.'
      };
    }

    if (mutationData.permissions !== undefined) {
      return {
        allowed: false,
        error: 'Self-escalation forbidden: You cannot alter your own permissions.'
      };
    }

    if (mutationData.active !== undefined && mutationData.active !== actingUser.active) {
      return {
        allowed: false,
        error: 'Self-escalation forbidden: You cannot alter your own active state.'
      };
    }
  }

  // 2. PRIVILEGE BOUNDARIES:
  // Non-super-admins cannot assign the 'admin' role or assign super-admin permissions to anyone
  if (!isSuperAdmin) {
    if (mutationData.role === 'admin') {
      return {
        allowed: false,
        error: 'Privilege escalation forbidden: Only an existing Shop Master Administrator can assign the Admin role.'
      };
    }

    if (mutationData.permissions?.staffRole === 'admin') {
      return {
        allowed: false,
        error: 'Privilege escalation forbidden: Only an Admin can assign Admin tier permissions.'
      };
    }

    if (mutationData.permissions?.canManageStaff === true) {
      return {
        allowed: false,
        error: 'Privilege escalation forbidden: Only an Admin can grant Staff Management permissions.'
      };
    }

    if (mutationData.permissions?.canReversePayment === true) {
      return {
        allowed: false,
        error: 'Privilege escalation forbidden: Only an Admin can grant Payment Reversal permissions.'
      };
    }
  }

  return { allowed: true };
}
