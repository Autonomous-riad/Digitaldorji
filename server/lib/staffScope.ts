import crypto from 'crypto';
import { User, AdminStaff } from '../db';
import {
  isDeliveryStaffUser,
  isWorkshopStaffUser,
  hasStaffCapability
} from './permissions';

export interface StaffLinkedIdentifiers {
  userId: string;
  linkedArtisanId: string | null;
  linkedArtisanName: string | null;
  linkedArtisanRole: AdminStaff['role'] | null;
  canonicalNames: Set<string>;
}

function normName(val: unknown): string {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Resolves the explicit Workshop Artisan / Rider linkage for a staff account,
 * while also including user.name for backward-compatible matching on legacy records.
 */
export function resolveStaffLinkedIdentifiers(
  user: User | undefined | null,
  data: { staff?: AdminStaff[] }
): StaffLinkedIdentifiers {
  const canonicalNames = new Set<string>();
  if (!user) {
    return {
      userId: '',
      linkedArtisanId: null,
      linkedArtisanName: null,
      linkedArtisanRole: null,
      canonicalNames
    };
  }

  const userNameNorm = normName(user.name);
  if (userNameNorm) canonicalNames.add(userNameNorm);

  let linkedArtisan: AdminStaff | undefined;
  if (user.linkedArtisanId && Array.isArray(data.staff)) {
    linkedArtisan = data.staff.find((s) => s.id === user.linkedArtisanId);
  }

  if (linkedArtisan) {
    const artisanNorm = normName(linkedArtisan.name);
    if (artisanNorm) canonicalNames.add(artisanNorm);
  }

  return {
    userId: user.id,
    linkedArtisanId: linkedArtisan?.id || user.linkedArtisanId || null,
    linkedArtisanName: linkedArtisan?.name || null,
    linkedArtisanRole: linkedArtisan?.role || null,
    canonicalNames
  };
}

/**
 * Strip password, MFA secrets, recovery hashes, and setup token hashes,
 * and enrich User with live linkedArtisanId / linkedArtisanName + safe MFA flags
 */
export function sanitizeUserForClient(
  user: User,
  data: { staff?: AdminStaff[] }
): Omit<
  User,
  | 'password'
  | 'mfaSecret'
  | 'mfaPendingSecret'
  | 'mfaRecoveryCodeHashes'
  | 'mfaLastUsedStep'
  | 'passwordSetupTokenHash'
  | 'passwordSetupTokenExpiresAt'
> & {
  linkedArtisanId: string | null;
  linkedArtisanName: string | null;
  mfaEnabled: boolean;
  mfaEnrolledAt: string | null;
  hasMfaRecoveryCodes: boolean;
} {
  const {
    password: _password,
    mfaSecret: _mfaSecret,
    mfaPendingSecret: _mfaPendingSecret,
    mfaRecoveryCodeHashes,
    mfaLastUsedStep: _mfaLastUsedStep,
    passwordSetupTokenHash: _passwordSetupTokenHash,
    passwordSetupTokenExpiresAt: _passwordSetupTokenExpiresAt,
    ...safe
  } = user;
  const linked = resolveStaffLinkedIdentifiers(user, data);
  return {
    ...safe,
    linkedArtisanId: linked.linkedArtisanId,
    linkedArtisanName: linked.linkedArtisanName,
    mustChangePassword: Boolean(user.mustChangePassword),
    passwordChangedAt: user.passwordChangedAt || null,
    mfaEnabled: Boolean(user.mfaEnabled && user.mfaSecret),
    mfaEnrolledAt: user.mfaEnrolledAt || null,
    hasMfaRecoveryCodes: Array.isArray(mfaRecoveryCodeHashes) && mfaRecoveryCodeHashes.length > 0
  };
}

/**
 * Checks whether an order is assigned to the given workshop tailor
 * via explicit linkedArtisanId OR canonical name match.
 */
export function isOrderAssignedToTailor(
  order: any,
  user: User | undefined | null,
  data: { staff?: AdminStaff[] }
): boolean {
  if (!order || !user) return false;
  const ids = resolveStaffLinkedIdentifiers(user, data);

  const orderTailorId = String(order.assignedTailorId || '').trim();
  if (orderTailorId) {
    if (ids.linkedArtisanId && orderTailorId === ids.linkedArtisanId) return true;
    if (orderTailorId === ids.userId) return true;
  }

  const orderTailorName = normName(order.assignedTailor);
  if (orderTailorName && ids.canonicalNames.has(orderTailorName)) {
    return true;
  }

  const orderInspectorName = normName(order.assignedInspector);
  if (orderInspectorName && ids.canonicalNames.has(orderInspectorName)) {
    return true;
  }

  return false;
}

/**
 * Checks whether a pickup/delivery stop or order is assigned to the given delivery rider
 * via explicit userId / linkedArtisanId OR canonical name match.
 */
export function isStopAssignedToRider(
  stopOrOrder: any,
  user: User | undefined | null,
  data: { staff?: AdminStaff[] }
): boolean {
  if (!stopOrOrder || !user) return false;
  const ids = resolveStaffLinkedIdentifiers(user, data);

  const riderId = String(
    stopOrOrder.assignedRiderId ||
      stopOrOrder.assigned_rider_id ||
      stopOrOrder.riderId ||
      ''
  ).trim();
  if (riderId) {
    if (riderId === ids.userId) return true;
    if (ids.linkedArtisanId && riderId === ids.linkedArtisanId) return true;
  }

  const riderName = normName(
    stopOrOrder.assignedRider ||
      stopOrOrder.assigned_rider ||
      stopOrOrder.riderName ||
      stopOrOrder.assignedRiderName
  );
  if (riderName && ids.canonicalNames.has(riderName)) {
    return true;
  }

  return false;
}

/**
 * Returns true if the stop/order has ANY rider assigned (either self or someone else).
 */
export function hasAssignedRider(stopOrOrder: any): boolean {
  if (!stopOrOrder) return false;
  const riderId = String(
    stopOrOrder.assignedRiderId ||
      stopOrOrder.assigned_rider_id ||
      stopOrOrder.riderId ||
      ''
  ).trim();
  const riderName = String(
    stopOrOrder.assignedRider ||
      stopOrOrder.assigned_rider ||
      stopOrOrder.riderName ||
      stopOrOrder.assignedRiderName ||
      ''
  ).trim();
  return Boolean(riderId || riderName);
}

/**
 * Checks if a user should have customer contact PII redacted on general order listings/details.
 */
export function shouldRedactOrderContactForUser(user: User | undefined | null): boolean {
  if (!user) return true;
  if (user.role === 'admin') return false;
  if (user.role !== 'staff') return true;
  return !hasStaffCapability(user as any, 'canViewCustomerContact');
}

/**
 * Redacts customer phone, email, exact street address, and map coordinates from an order object,
 * while retaining customer name, area/thana/district, garment, measurements, and workflow fields.
 */
export function redactOrderCustomerPii<T extends Record<string, any>>(order: T): T {
  if (!order || typeof order !== 'object') return order;
  const clone: any = { ...order, contactRedacted: true };

  if ('customerPhone' in clone) clone.customerPhone = '';
  if ('customer_phone' in clone) clone.customer_phone = '';
  if ('phone' in clone) clone.phone = '';
  if ('customerEmail' in clone) clone.customerEmail = '';
  if ('customer_email' in clone) clone.customer_email = '';
  if ('delivery_address' in clone) {
    clone.delivery_address = clone.area || clone.district || 'Area hidden';
  }
  if ('delivery_lat' in clone) clone.delivery_lat = null;
  if ('delivery_lng' in clone) clone.delivery_lng = null;
  if ('customerLat' in clone) clone.customerLat = null;
  if ('customerLng' in clone) clone.customerLng = null;

  if (clone.pickupAddress && typeof clone.pickupAddress === 'object') {
    clone.pickupAddress = {
      ...clone.pickupAddress,
      phone: '',
      streetAddress: '',
      apartmentFloor: '',
      landmark: '',
      formattedAddress: clone.pickupAddress.area || clone.pickupAddress.district || '',
      lat: null,
      lng: null
    };
  }
  if (clone.deliveryAddress && typeof clone.deliveryAddress === 'object') {
    clone.deliveryAddress = {
      ...clone.deliveryAddress,
      phone: '',
      streetAddress: '',
      apartmentFloor: '',
      landmark: '',
      formattedAddress: clone.deliveryAddress.area || clone.deliveryAddress.district || '',
      lat: null,
      lng: null
    };
  }

  return clone as T;
}

/**
 * Redacts customer contact PII & exact coordinates from a local pickup/delivery stop card
 * (used when a rider has `canViewAllLocalStops` and views stops not assigned to themselves).
 */
export function redactStopPii<T extends Record<string, any>>(stop: T): T {
  if (!stop || typeof stop !== 'object') return stop;
  return {
    ...stop,
    contactRedacted: true,
    customerPhone: '',
    address: stop.area || stop.district || 'Claim stop to view address',
    formattedAddress: '',
    landmark: '',
    customerLat: null,
    customerLng: null,
    pickupRouteSummary: stop.pickupRouteSummary
      ? {
          ...stop.pickupRouteSummary,
          destinationLat: null,
          destinationLng: null
        }
      : null,
    deliveryRouteSummary: stop.deliveryRouteSummary
      ? {
          ...stop.deliveryRouteSummary,
          destinationLat: null,
          destinationLng: null
        }
      : null
  } as T;
}

/**
 * Allowed workshop stages a Workshop Tailor can advance their own assigned job through.
 */
export const WORKSHOP_TAILOR_ALLOWED_STAGES = new Set<string>([
  'fabric_received_at_shop',
  'cutting_in_progress',
  'stitching_in_progress',
  'quality_and_ironing',
  'ready'
]);

/**
 * Cryptographically random temporary password generator (12 chars, avoids ambiguous characters).
 */
export function generateTemporaryPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;

  const chars: string[] = [
    upper[crypto.randomInt(upper.length)],
    lower[crypto.randomInt(lower.length)],
    digits[crypto.randomInt(digits.length)],
    symbols[crypto.randomInt(symbols.length)]
  ];
  while (chars.length < length) {
    chars.push(all[crypto.randomInt(all.length)]);
  }
  // Fisher-Yates shuffle using crypto.randomInt
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export { isDeliveryStaffUser, isWorkshopStaffUser, hasStaffCapability };
