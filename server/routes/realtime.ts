import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { extractToken, getSession, requireStaffOrAdmin, requireAuth, AuthenticatedRequest } from '../auth';
import { db } from '../db';
import { normalizePhoneDigits, phonesMatchStrict as phonesMatch } from '../lib/security';

export const realtimeRouter = Router();

interface ScopedSSEClient {
  res: Response;
  userId?: string;
  role?: 'admin' | 'staff' | 'customer';
  userPhone?: string;
  userEmail?: string;
  trackedOrderNumber?: string;
}

interface SseTicketEntry {
  userId: string;
  role: 'admin' | 'staff' | 'customer';
  userPhone: string;
  userEmail: string;
  expiresAt: number;
}

const SSE_TICKET_TTL_MS = 60 * 1000; // 60 seconds, single-use
const sseTickets = new Map<string, SseTicketEntry>();

function pruneExpiredSseTickets() {
  const now = Date.now();
  for (const [k, v] of sseTickets.entries()) {
    if (v.expiresAt <= now) sseTickets.delete(k);
  }
}

// Store active scoped Server-Sent Event client connections
const clients: Set<ScopedSSEClient> = new Set();

/**
 * POST /api/realtime/ticket
 * Issues a single-use 60-second opaque ticket for EventSource connections so
 * long-lived session tokens never appear in URL query strings or proxy logs.
 */
realtimeRouter.post('/ticket', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  pruneExpiredSseTickets();
  const ticket = crypto.randomBytes(20).toString('base64url');
  sseTickets.set(ticket, {
    userId: user.id,
    role: user.role,
    userPhone: normalizePhoneDigits(user.phone),
    userEmail: (user.email || '').trim().toLowerCase(),
    expiresAt: Date.now() + SSE_TICKET_TTL_MS,
  });
  return res.json({ ticket, expiresInMs: SSE_TICKET_TTL_MS });
});

/**
 * GET /api/realtime/events
 * Scoped real-time SSE channel for live order updates.
 * - Authenticated admin/staff receive all workshop order updates.
 * - Authenticated customers receive only updates matching their account/phone/email.
 * - Verified guest trackers (?orderNumber=...&phone=...) receive only updates for that specific order.
 * - Unauthenticated/unverified visitors receive heartbeats only (zero customer PII leaked).
 */
realtimeRouter.get('/events', (req: Request, res: Response) => {
  const client: ScopedSSEClient = { res };

  // 1. Preferred: consume single-use opaque SSE ticket issued via POST /api/realtime/ticket
  const queryTicket = typeof req.query.ticket === 'string' ? req.query.ticket.trim() : '';
  if (queryTicket) {
    pruneExpiredSseTickets();
    const ticketEntry = sseTickets.get(queryTicket);
    if (ticketEntry && ticketEntry.expiresAt > Date.now()) {
      sseTickets.delete(queryTicket); // single-use
      client.userId = ticketEntry.userId;
      client.role = ticketEntry.role;
      client.userPhone = ticketEntry.userPhone;
      client.userEmail = ticketEntry.userEmail;
    }
  }

  // 2. Fallback: Authorization header (never accept long-lived bearer session tokens in URL query strings)
  if (!client.role) {
    const headerToken = extractToken(req) || '';
    if (headerToken) {
      const session = getSession(headerToken);
      if (session) {
        const user = db.getData().users.find((u) => u.id === session.userId);
        if (user && user.active !== false) {
          client.userId = user.id;
          client.role = user.role;
          client.userPhone = normalizePhoneDigits(user.phone);
          client.userEmail = (user.email || '').trim().toLowerCase();
        }
      }
    }
  }

  // Optional guest verification for OrderTracker live updates
  const queryOrderNum = typeof req.query.orderNumber === 'string' ? req.query.orderNumber.trim().toLowerCase() : '';
  const queryPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
  if (!client.role && queryOrderNum && queryPhone) {
    const bespoke = db.getData().orders.find(
      (o) =>
        (o.orderNumber && o.orderNumber.toLowerCase() === queryOrderNum) ||
        (o.id && o.id.toLowerCase() === queryOrderNum)
    );
    const readyMade = !bespoke
      ? db.getReadyMadeOrders().find(
          (ro) =>
            ro.order_number.toLowerCase() === queryOrderNum ||
            ro.id.toLowerCase() === queryOrderNum
        )
      : null;

    if (bespoke && (phonesMatch(bespoke.customerPhone, queryPhone) || phonesMatch(bespoke.pickupAddress?.phone, queryPhone))) {
      client.trackedOrderNumber = String(bespoke.orderNumber || bespoke.id).toLowerCase();
    } else if (readyMade && phonesMatch(readyMade.customer_phone, queryPhone)) {
      client.trackedOrderNumber = String(readyMade.order_number || readyMade.id).toLowerCase();
    }
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  // Initial handshake
  res.write(
    `data: ${JSON.stringify({
      type: 'connected',
      scoped: Boolean(client.role || client.trackedOrderNumber),
      timestamp: new Date().toISOString(),
    })}\n\n`
  );

  clients.add(client);

  // Keep-alive heartbeat every 20s
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
});

/**
 * POST /api/realtime/broadcast
 * Broadcast notification payload to authorized scoped clients
 */
realtimeRouter.post('/broadcast', requireStaffOrAdmin, (req: Request, res: Response) => {
  const { notification, order } = req.body;
  if (!notification) {
    return res.status(400).json({ error: 'Notification payload required' });
  }

  const delivered = broadcastServerNotification(notification, order);
  res.json({ success: true, clientCount: delivered });
});

function canClientReceiveEvent(client: ScopedSSEClient, notification: any, order?: any): boolean {
  const isAdminOrStaff = client.role === 'admin' || client.role === 'staff';
  const isAdminOnlyEvent = Boolean(
    notification?.adminOnly ||
      notification?.type === 'customer_inquiry' ||
      notification?.type === 'catalog_updated'
  );

  // 0. Admin-only events (including contact-form inquiries) MUST NEVER reach non-admin/staff clients
  if (isAdminOnlyEvent) {
    return isAdminOrStaff;
  }

  // 1. Staff and Admin receive all workshop status updates
  if (isAdminOrStaff) {
    return true;
  }

  const orderId = String(order?.id || notification?.orderId || '').trim().toLowerCase();
  const orderNumber = String(
    order?.orderNumber || order?.order_number || notification?.orderNumber || ''
  )
    .trim()
    .toLowerCase();
  const orderUserId = order?.userId || order?.customer_id;
  const orderPhone =
    order?.customerPhone || order?.pickupAddress?.phone || order?.customer_phone || notification?.customerPhone;
  const orderEmail = (
    order?.customerEmail || order?.customer_email || notification?.customerEmail || ''
  )
    .trim()
    .toLowerCase();

  // 2. Authenticated customer: only orders explicitly belonging to them
  if (client.role === 'customer') {
    if (client.userId && orderUserId && client.userId === orderUserId) return true;
    if (client.userPhone && orderPhone && phonesMatch(client.userPhone, orderPhone)) return true;
    if (client.userEmail && orderEmail && client.userEmail === orderEmail) return true;
    return false;
  }

  // 3. Verified guest tracker: only the exact verified tracked order
  if (client.trackedOrderNumber && (orderNumber || orderId)) {
    return (
      (Boolean(orderNumber) && client.trackedOrderNumber === orderNumber) ||
      (Boolean(orderId) && client.trackedOrderNumber === orderId)
    );
  }

  return false;
}

/**
 * Internal helper to broadcast to authorized matching web clients only
 */
export function broadcastServerNotification(notification: any, order?: any): number {
  let deliveredCount = 0;

  clients.forEach((client) => {
    if (!canClientReceiveEvent(client, notification, order)) {
      return;
    }

    const isPrivileged = client.role === 'admin' || client.role === 'staff';
    const payload = JSON.stringify({
      type: 'order_status_update',
      notification: isPrivileged
        ? notification
        : {
            ...notification,
            adminOnly: false,
          },
      order,
    });

    try {
      if (!client.res.writableEnded) {
        client.res.write(`data: ${payload}\n\n`);
        deliveredCount += 1;
      }
    } catch {
      clients.delete(client);
    }
  });

  return deliveredCount;
}
