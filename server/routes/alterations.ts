import { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db';
import {
  AuthenticatedRequest,
  optionalAuth,
  requireCustomer,
  requireStaffOrAdmin,
} from '../auth';
import {
  ALTERATION_FIT_ISSUES,
  ALTERATION_STAGE_META,
  AlterationIssueKey,
  AlterationRequest,
  AlterationStatus,
  evaluateAlterationEligibility,
  getAlterationStageMeta,
} from '../../src/utils/alterationRules';
import { broadcastServerNotification } from './realtime';
import {
  hasPermission,
  hasStaffCapability,
  isDeliveryStaffUser,
  RIDER_ALLOWED_ALTERATION_STAGES,
} from '../../src/utils/permissions';
import { renderSmsTemplate } from '../lib/smsTemplates';
import { normalizePhoneDigits as normalizeBdPhone, generateId } from '../lib/security';
import { appendAuditLog } from '../lib/audit';

export const alterationsRouter = Router();

const ALLOWED_ISSUE_KEYS = new Set<string>(ALTERATION_FIT_ISSUES.map((i) => i.key));
const ALLOWED_STATUSES = new Set<string>(ALTERATION_STAGE_META.map((s) => s.key));

function isSafePhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function generateTicketNumber(existing: AlterationRequest[]): string {
  const year = new Date().getFullYear();
  let ticket = '';
  for (let i = 0; i < 10; i++) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    ticket = `ALT-${year}-${suffix}`;
    if (!existing.some((r) => r.ticketNumber === ticket)) {
      return ticket;
    }
  }
  return `ALT-${year}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

function findBespokeOrder(orderIdOrNumber: string) {
  const q = orderIdOrNumber.trim().toLowerCase();
  return (db.getData().orders || []).find(
    (o: any) =>
      String(o.id || '').toLowerCase() === q ||
      String(o.orderNumber || '').toLowerCase() === q
  );
}

function customerOwnsOrder(user: AuthenticatedRequest['user'], order: any): boolean {
  if (!user || !order) return false;
  if (user.role === 'admin' || user.role === 'staff') return true;
  if (order.customerId && order.customerId === user.id) return true;
  if (order.userId && order.userId === user.id) return true;
  const userPhone = normalizeBdPhone(user.phone);
  const orderPhone = normalizeBdPhone(order.customerPhone || order.phone);
  if (userPhone && orderPhone && userPhone === orderPhone) return true;
  if (
    user.email &&
    order.customerEmail &&
    String(user.email).toLowerCase() === String(order.customerEmail).toLowerCase()
  ) {
    return true;
  }
  return false;
}

function formatOrderAddress(order: any): string {
  if (!order) return '';
  if (typeof order.deliveryAddress === 'string' && order.deliveryAddress.trim()) {
    return order.deliveryAddress.trim();
  }
  const addr = order.deliveryAddress || order.pickupAddress || order.address;
  if (!addr || typeof addr !== 'object') return '';
  return [addr.street || addr.addressLine, addr.area, addr.thana, addr.district || addr.city]
    .filter(Boolean)
    .join(', ');
}

const CreateAlterationSchema = z.object({
  orderId: z.string().trim().min(1).max(120).optional(),
  orderNumber: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  issues: z.array(z.string().trim()).max(12).optional().default([]),
  note: z.string().trim().max(1000).optional().default(''),
  photoUrls: z.array(z.string().trim().max(500)).max(3).optional().default([]),
  pickupAddress: z.string().trim().max(400).optional().default(''),
  preferredPickupDate: z.string().trim().max(40).optional().default(''),
  preferredTimeSlot: z.string().trim().max(40).optional().default(''),
});

const AdminUpdateAlterationSchema = z.object({
  status: z.string().trim().optional(),
  assignedRiderId: z.string().trim().max(120).nullable().optional(),
  assignedRiderName: z.string().trim().max(150).nullable().optional(),
  scheduledPickupAt: z.string().trim().max(60).nullable().optional(),
  adminNote: z.string().trim().max(600).optional(),
});

/**
 * POST /api/alterations/request
 * Logged-in customer or phone-verified guest submits a 7-day free alteration request
 * for a delivered custom tailoring order.
 */
alterationsRouter.post('/request', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = CreateAlterationSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid alteration request details.',
      errorBn: 'অলটারেশন আবেদনের তথ্য সঠিক নয়।',
      code: 'INVALID_PAYLOAD',
    });
  }

  const input = parsed.data;
  const orderRef = input.orderId || input.orderNumber || '';
  if (!orderRef) {
    return res.status(400).json({
      error: 'Order number is required.',
      errorBn: 'অর্ডার নম্বর আবশ্যক।',
      code: 'ORDER_REQUIRED',
    });
  }

  const order = findBespokeOrder(orderRef);
  if (!order) {
    return res.status(404).json({
      error: 'Custom tailoring order not found. Free alteration applies to custom tailoring orders only.',
      errorBn: 'কাস্টম সেলাই অর্ডারটি পাওয়া যায়নি। ফ্রি অলটারেশন শুধুমাত্র কাস্টম সেলাই অর্ডারের জন্য প্রযোজ্য।',
      code: 'ORDER_NOT_FOUND',
    });
  }

  // Ownership / guest phone verification
  const isOwner = req.user ? customerOwnsOrder(req.user, order) : false;
  if (!isOwner) {
    const providedPhone = normalizeBdPhone(input.phone);
    const orderPhone = normalizeBdPhone(order.customerPhone || order.phone);
    if (!providedPhone || !orderPhone || providedPhone !== orderPhone) {
      return res.status(403).json({
        error: 'Matching customer phone number is required to request an alteration for this order.',
        errorBn: 'এই অর্ডারের অলটারেশনের জন্য অর্ডারের সঠিক ফোন নম্বর দিন।',
        code: 'PHONE_MISMATCH',
      });
    }
  }

  const validIssues = input.issues.filter((k): k is AlterationIssueKey => ALLOWED_ISSUE_KEYS.has(k));
  const cleanNote = input.note.trim();

  if (validIssues.length === 0 && !cleanNote) {
    return res.status(400).json({
      error: 'Please select at least one fit issue or add a short note for our tailor.',
      errorBn: 'অন্তত একটি ফিটিং সমস্যা নির্বাচন করুন অথবা সংক্ষিপ্ত নোট লিখুন।',
      code: 'ISSUE_OR_NOTE_REQUIRED',
    });
  }

  // Only signed-in users may attach uploaded image URLs
  const safePhotos = req.user
    ? input.photoUrls.filter(isSafePhotoUrl).slice(0, 3)
    : [];

  let created: AlterationRequest | null = null;
  let eligibilityFail: ReturnType<typeof evaluateAlterationEligibility> | null = null;

  db.mutate((data) => {
    if (!Array.isArray(data.alteration_requests)) {
      data.alteration_requests = [];
    }
    const alterationOpts = {
      windowDays: data.settings?.alterationWindowDays,
      enabled: data.settings?.alterationEnabled,
    };
    const eligibility = evaluateAlterationEligibility(order, data.alteration_requests, Date.now(), alterationOpts);
    if (!eligibility.eligible) {
      eligibilityFail = eligibility;
      return;
    }

    const nowIso = new Date().toISOString();
    const ticketNumber = generateTicketNumber(data.alteration_requests);
    const garmentName =
      order.garment?.nameEn || order.garmentName || order.garmentType || 'Custom Tailored Garment';
    const garmentNameBn = order.garment?.nameBn || order.garmentNameBn || garmentName;

    const newTicket: AlterationRequest = {
      id: 'alt-' + crypto.randomBytes(6).toString('hex'),
      ticketNumber,
      orderId: order.id,
      orderNumber: order.orderNumber || order.id,
      customerId: order.customerId || order.userId || req.user?.id || null,
      customerName: order.customerName || req.user?.name || 'Customer',
      customerPhone: order.customerPhone || order.phone || input.phone || '',
      garmentName,
      garmentNameBn,
      issues: validIssues,
      note: cleanNote,
      photoUrls: safePhotos,
      pickupAddress: input.pickupAddress.trim() || formatOrderAddress(order),
      preferredPickupDate: input.preferredPickupDate.trim() || undefined,
      preferredTimeSlot: input.preferredTimeSlot.trim() || undefined,
      status: 'requested',
      assignedRiderId: null,
      assignedRiderName: null,
      scheduledPickupAt: null,
      adminNote: '',
      isFreeService: true,
      statusHistory: [
        {
          id: generateId('alh'),
          status: 'requested',
          timestamp: nowIso,
          changedBy: req.user?.name || order.customerName || 'Customer',
          noteEn: `Free alteration request submitted (${ticketNumber})`,
          noteBn: `ফ্রি অলটারেশনের আবেদন জমা হয়েছে (${ticketNumber})`,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
      completedAt: null,
    };

    data.alteration_requests.unshift(newTicket);
    created = newTicket;

    if (!Array.isArray(data.notifications)) data.notifications = [];
    const notifId = generateId('notif-alt');
    data.notifications.unshift({
      id: notifId,
      order_id: order.id,
      order_number: order.orderNumber,
      channel: 'realtime',
      recipient: order.customerPhone || 'N/A',
      template: `New alteration request ${ticketNumber} for order #${order.orderNumber}`,
      status: 'delivered',
      sent_at: nowIso,
      notification: {
        id: notifId,
        type: 'alteration_requested',
        titleEn: `Alteration Requested · ${ticketNumber}`,
        titleBn: `অলটারেশন আবেদন · ${ticketNumber}`,
        messageEn: `Customer requested a 7-day free alteration for #${order.orderNumber}.`,
        messageBn: `গ্রাহক অর্ডার #${order.orderNumber}-এর জন্য ৭ দিনের ফ্রি অলটারেশনের আবেদন করেছেন।`,
        orderNumber: order.orderNumber,
        createdAt: nowIso,
      },
    });
  });

  if (eligibilityFail) {
    const f = eligibilityFail as ReturnType<typeof evaluateAlterationEligibility>;
    return res.status(f.reasonCode === 'ACTIVE_REQUEST_EXISTS' ? 409 : 400).json({
      error: f.messageEn,
      errorBn: f.messageBn,
      code: f.reasonCode || 'NOT_ELIGIBLE',
      activeRequest: f.activeRequest || null,
    });
  }

  if (created) {
    broadcastServerNotification(
      {
        id: generateId('alt-evt'),
        type: 'alteration_requested',
        titleEn: `Alteration Requested · ${(created as AlterationRequest).ticketNumber}`,
        titleBn: `অলটারেশন আবেদন · ${(created as AlterationRequest).ticketNumber}`,
        messageEn: `7-day free alteration requested for order #${(created as AlterationRequest).orderNumber}.`,
        messageBn: `অর্ডার #${(created as AlterationRequest).orderNumber}-এর জন্য ফ্রি অলটারেশন আবেদন এসেছে।`,
        orderNumber: (created as AlterationRequest).orderNumber,
        createdAt: (created as AlterationRequest).createdAt,
      },
      order
    );
  }

  return res.status(201).json({
    success: true,
    message: 'Alteration request submitted successfully.',
    request: created,
  });
});

/**
 * GET /api/alterations/my
 * Returns alteration requests belonging to the signed-in customer.
 */
alterationsRouter.get('/my', requireCustomer, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  const userPhone = normalizeBdPhone(user.phone);
  const all = db.getData().alteration_requests || [];
  const ordersById = new Map<string, any>();
  for (const o of db.getData().orders || []) {
    ordersById.set(o.id, o);
    if (o.orderNumber) ordersById.set(o.orderNumber, o);
  }

  const mine = all.filter((r) => {
    if (r.customerId && r.customerId === user.id) return true;
    const rPhone = normalizeBdPhone(r.customerPhone);
    if (userPhone && rPhone && userPhone === rPhone) return true;
    const ord = ordersById.get(r.orderId) || ordersById.get(r.orderNumber);
    return ord ? customerOwnsOrder(user, ord) : false;
  });

  res.json({ success: true, requests: mine });
});

/**
 * GET /api/alterations/by-order?orderNumber=...&phone=...
 * Returns alteration tickets for a tracked tailoring order (owner, staff/admin, or matching phone).
 */
alterationsRouter.get('/by-order', optionalAuth, (req: AuthenticatedRequest, res: Response) => {
  const orderRef = String(req.query.orderNumber || req.query.orderId || '').trim();
  const phone = normalizeBdPhone(String(req.query.phone || ''));
  if (!orderRef) {
    return res.status(400).json({ error: 'orderNumber is required', code: 'ORDER_REQUIRED' });
  }

  const order = findBespokeOrder(orderRef);
  if (!order) {
    return res.json({ success: true, requests: [] });
  }

  const isAuthorized = req.user
    ? customerOwnsOrder(req.user, order)
    : false;
  const orderPhone = normalizeBdPhone(order.customerPhone || order.phone);

  if (!isAuthorized && (!phone || !orderPhone || phone !== orderPhone)) {
    return res.status(403).json({
      error: 'Matching customer phone number is required.',
      code: 'PHONE_MISMATCH',
    });
  }

  const matches = (db.getData().alteration_requests || []).filter(
    (r) => r.orderId === order.id || r.orderNumber === order.orderNumber
  );

  res.json({ success: true, requests: matches });
});

/**
 * GET /api/alterations/admin
 * Lists all alteration tickets for Admin/Manager/Workshop/Delivery staff.
 */
alterationsRouter.get('/admin', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const data = db.getData();
  const user = req.user!;
  const isDelivery = user.role === 'staff' && isDeliveryStaffUser(user);

  if (user.role !== 'admin' && !hasStaffCapability(user as any, 'canManageAlterations')) {
    return res.status(403).json({
      error: 'Permission denied: You do not have permission to access the Alterations module.',
      code: 'ALTERATIONS_FORBIDDEN',
    });
  }

  const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
  const search = String(req.query.search || '').trim().toLowerCase();

  let list = [...(data.alteration_requests || [])];

  // Delivery riders (when explicitly granted canManageAlterations) see only their assigned alteration tasks
  if (isDelivery) {
    const allowUnassigned = hasStaffCapability(user as any, 'canViewAllLocalStops');
    list = list.filter(
      (r) =>
        r.assignedRiderId === user.id ||
        (allowUnassigned && !r.assignedRiderId && (r.status === 'pickup_scheduled' || r.status === 'ready'))
    );
  }

  const counts = {
    all: list.length,
    requested: list.filter((r) => r.status === 'requested').length,
    pickup_scheduled: list.filter((r) => r.status === 'pickup_scheduled').length,
    picked_up: list.filter((r) => r.status === 'picked_up').length,
    in_alteration: list.filter((r) => r.status === 'in_alteration').length,
    ready: list.filter((r) => r.status === 'ready').length,
    out_for_delivery: list.filter((r) => r.status === 'out_for_delivery').length,
    completed: list.filter((r) => r.status === 'completed').length,
    closed: list.filter((r) => r.status === 'closed').length,
  };

  let filtered = list;
  if (statusFilter && statusFilter !== 'all') {
    filtered = filtered.filter((r) => r.status === statusFilter);
  }
  if (search) {
    filtered = filtered.filter(
      (r) =>
        r.ticketNumber.toLowerCase().includes(search) ||
        r.orderNumber.toLowerCase().includes(search) ||
        r.customerName.toLowerCase().includes(search) ||
        r.customerPhone.toLowerCase().includes(search) ||
        r.garmentName.toLowerCase().includes(search)
    );
  }

  // Provide unified active staff & directory riders for assignment dropdown (deduplicated by name)
  const seenRiderNames = new Set<string>();
  const riders: Array<{ id: string; name: string; phone: string; title: string; isDelivery: boolean }> = [];

  for (const u of data.users || []) {
    if (u.active === false || (u.role !== 'staff' && u.role !== 'admin')) continue;
    const cleanName = String(u.name || '').trim();
    if (!cleanName) continue;
    seenRiderNames.add(cleanName.toLowerCase());
    riders.push({
      id: u.id,
      name: cleanName,
      phone: u.phone || '',
      title: u.title || (u.role === 'admin' ? 'Owner' : 'Staff'),
      isDelivery: isDeliveryStaffUser(u),
    });
  }

  for (const s of data.staff || []) {
    if (s.active === false || !/rider|delivery|pickup/i.test(String(s.role || ''))) continue;
    const cleanName = String(s.name || '').trim();
    if (!cleanName || seenRiderNames.has(cleanName.toLowerCase())) continue;
    seenRiderNames.add(cleanName.toLowerCase());
    riders.push({
      id: s.id,
      name: cleanName,
      phone: s.phone || '',
      title: s.role || 'Delivery Rider',
      isDelivery: true,
    });
  }

  res.json({
    success: true,
    requests: filtered,
    counts,
    riders,
  });
});

/**
 * PATCH /api/alterations/admin/:id
 * Advances alteration stage, assigns rider, schedules pickup, or updates admin notes.
 */
alterationsRouter.patch('/admin/:id', requireStaffOrAdmin, (req: AuthenticatedRequest, res: Response) => {
  const parsed = AdminUpdateAlterationSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid update payload', code: 'INVALID_PAYLOAD' });
  }

  const { id } = req.params;
  const payload = parsed.data;
  const actor = req.user!;
  const isDeliveryOnly = actor.role === 'staff' && isDeliveryStaffUser(actor);

  // Enforce canManageAlterations and orders:edit so unauthorized / view-only staff cannot mutate alteration tickets
  if (actor.role !== 'admin' && !hasStaffCapability(actor as any, 'canManageAlterations')) {
    return res.status(403).json({
      error: 'Permission denied: You do not have permission to manage alteration requests.',
      code: 'ALTERATIONS_FORBIDDEN',
    });
  }
  if (actor.role !== 'admin' && !hasPermission(actor as any, 'orders', 'edit')) {
    return res.status(403).json({
      error: 'Permission denied: View-only staff cannot modify alteration requests.',
      code: 'PERMISSION_DENIED',
    });
  }

  if (payload.status && !ALLOWED_STATUSES.has(payload.status)) {
    return res.status(400).json({ error: 'Invalid alteration status', code: 'INVALID_STATUS' });
  }

  let updatedTicket: AlterationRequest | null = null;
  let parentOrder: any = null;
  let forbiddenError = false;
  let riderStageError = false;

  db.mutate((data) => {
    const list = data.alteration_requests || [];
    const ticket = list.find((r) => r.id === id || r.ticketNumber === id);
    if (!ticket) return;

    if (isDeliveryOnly && ticket.assignedRiderId && ticket.assignedRiderId !== actor.id) {
      forbiddenError = true;
      return;
    }

    const nowIso = new Date().toISOString();
    const prevStatus = ticket.status;

    // Restrict delivery riders strictly to pickup/delivery transit stages
    if (
      isDeliveryOnly &&
      payload.status &&
      payload.status !== prevStatus &&
      !(RIDER_ALLOWED_ALTERATION_STAGES as readonly string[]).includes(payload.status)
    ) {
      riderStageError = true;
      return;
    }

    if (isDeliveryOnly && !ticket.assignedRiderId && payload.status && payload.status !== prevStatus) {
      ticket.assignedRiderId = actor.id;
      ticket.assignedRiderName = actor.name || 'Rider';
    }

    if (payload.assignedRiderId !== undefined && !isDeliveryOnly) {
      ticket.assignedRiderId = payload.assignedRiderId || null;
      if (payload.assignedRiderId) {
        const riderUser = (data.users || []).find((u: any) => u.id === payload.assignedRiderId);
        const riderStaff = !riderUser ? (data.staff || []).find((s: any) => s.id === payload.assignedRiderId) : null;
        ticket.assignedRiderName = payload.assignedRiderName || riderUser?.name || riderStaff?.name || 'Rider';
      } else {
        ticket.assignedRiderName = null;
      }
    }

    if (payload.scheduledPickupAt !== undefined && !isDeliveryOnly) {
      ticket.scheduledPickupAt = payload.scheduledPickupAt || null;
    }

    if (payload.adminNote !== undefined) {
      ticket.adminNote = payload.adminNote;
    }

    if (payload.status && payload.status !== prevStatus) {
      const nextStatus = payload.status as AlterationStatus;
      ticket.status = nextStatus;
      if (nextStatus === 'completed') {
        ticket.completedAt = nowIso;
      }
      const meta = getAlterationStageMeta(nextStatus);
      ticket.statusHistory.push({
        id: generateId('alh'),
        status: nextStatus,
        timestamp: nowIso,
        changedBy: actor.name || 'Staff',
        noteEn: payload.adminNote?.trim()
          ? `Status updated to ${meta.labelEn} — ${payload.adminNote.trim()}`
          : `Status updated to ${meta.labelEn}`,
        noteBn: payload.adminNote?.trim()
          ? `স্ট্যাটাস পরিবর্তিত হয়েছে: ${meta.labelBn} — ${payload.adminNote.trim()}`
          : `স্ট্যাটাস পরিবর্তিত হয়েছে: ${meta.labelBn}`,
      });
    }

    ticket.updatedAt = nowIso;
    updatedTicket = ticket;
    parentOrder = (data.orders || []).find(
      (o: any) => o.id === ticket.orderId || o.orderNumber === ticket.orderNumber
    );

    let renderedAlterationSms = '';
    if (payload.status && payload.status !== prevStatus) {
      const meta = getAlterationStageMeta(payload.status);
      renderedAlterationSms = renderSmsTemplate(data.settings, 'alteration_update', {
        customerName: ticket.customerName,
        orderNumber: ticket.orderNumber,
        amount: parentOrder?.grandTotal || parentOrder?.total || 0,
        stageLabel: meta.labelBn,
      });
      if (!Array.isArray(data.notifications)) data.notifications = [];
      const notifId = generateId('notif-alt');
      data.notifications.unshift({
        id: notifId,
        order_id: ticket.orderId,
        order_number: ticket.orderNumber,
        channel: 'realtime_and_sms',
        recipient: ticket.customerPhone || 'N/A',
        template: renderedAlterationSms,
        status: 'delivered',
        sent_at: nowIso,
        notification: {
          id: notifId,
          type: 'alteration_updated',
          titleEn: `Alteration ${ticket.ticketNumber}: ${meta.labelEn}`,
          titleBn: `অলটারেশন ${ticket.ticketNumber}: ${meta.labelBn}`,
          messageEn: `Your free alteration for order #${ticket.orderNumber} is now ${meta.labelEn}.`,
          messageBn: renderedAlterationSms,
          orderNumber: ticket.orderNumber,
          createdAt: nowIso,
        },
      });
    }

    appendAuditLog(data, {
      category: 'alteration',
      action: 'alteration_updated',
      targetId: ticket.id,
      targetLabel: ticket.ticketNumber,
      summary: `Updated alteration ${ticket.ticketNumber} (${prevStatus} → ${ticket.status})${ticket.assignedRiderName ? ` · Rider: ${ticket.assignedRiderName}` : ''}`,
      actorId: actor.id,
      actorName: actor.name || actor.email,
      actorRole: actor.role,
    });
  });

  if (forbiddenError) {
    return res.status(403).json({
      error: 'You can only update alteration tasks assigned to you.',
      code: 'FORBIDDEN',
    });
  }

  if (riderStageError) {
    return res.status(403).json({
      error: 'Delivery riders can only update pickup and delivery transit stages.',
      code: 'RIDER_STAGE_RESTRICTED',
    });
  }

  if (!updatedTicket) {
    return res.status(404).json({ error: 'Alteration request not found', code: 'NOT_FOUND' });
  }

  const finalTicket = updatedTicket as AlterationRequest;
  const meta = getAlterationStageMeta(finalTicket.status);
  const broadcastAltBn = renderSmsTemplate(db.getData().settings, 'alteration_update', {
    customerName: finalTicket.customerName,
    orderNumber: finalTicket.orderNumber,
    amount: parentOrder?.grandTotal || parentOrder?.total || 0,
    stageLabel: meta.labelBn,
  });
  broadcastServerNotification(
    {
      id: generateId('alt-upd'),
      type: 'alteration_updated',
      titleEn: `Alteration ${finalTicket.ticketNumber}: ${meta.labelEn}`,
      titleBn: `অলটারেশন ${finalTicket.ticketNumber}: ${meta.labelBn}`,
      messageEn: `Free alteration for order #${finalTicket.orderNumber} is now ${meta.labelEn}.`,
      messageBn: broadcastAltBn,
      orderNumber: finalTicket.orderNumber,
      createdAt: finalTicket.updatedAt,
    },
    parentOrder || { id: finalTicket.orderId, orderNumber: finalTicket.orderNumber, customerPhone: finalTicket.customerPhone }
  );

  return res.json({
    success: true,
    message: 'Alteration request updated.',
    request: finalTicket,
  });
});
