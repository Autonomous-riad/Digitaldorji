import { Router, Request, Response } from 'express';
import { extractToken, getSession, requireStaffOrAdmin } from '../auth';
import { db } from '../db';

export const realtimeRouter = Router();

interface ScopedSSEClient {
  res: Response;
  userId?: string;
  role?: 'admin' | 'staff' | 'customer';
  userPhone?: string;
  userEmail?: string;
  trackedOrderNumber?: string;
}

// Store active scoped Server-Sent Event client connections
const clients: Set<ScopedSSEClient> = new Set();

function normalizePhoneDigits(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2);
  return digits;
}

function phonesMatch(a?: string, b?: string): boolean {
  const na = normalizePhoneDigits(a);
  const nb = normalizePhoneDigits(b);
  if (!na || !nb) return false;
  return na === nb || na.endsWith(nb) || nb.endsWith(na);
}

/**
 * GET /api/realtime/events
 * Scoped real-time SSE channel for live order updates.
 * - Authenticated admin/staff receive all workshop order updates.
 * - Authenticated customers receive only updates matching their account/phone/email.
 * - Verified guest trackers (?orderNumber=...&phone=...) receive only updates for that specific order.
 * - Unauthenticated/unverified visitors receive heartbeats only (zero customer PII leaked).
 */
realtimeRouter.get('/events', (req: Request, res: Response) => {
  const token =
    (typeof req.query.token === 'string' && req.query.token.trim()) ||
    extractToken(req) ||
    '';

  const client: ScopedSSEClient = { res };

  if (token) {
    const session = getSession(token);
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
  // 1. Staff and Admin receive all workshop status updates
  if (client.role === 'admin' || client.role === 'staff') {
    return true;
  }

  const orderId = String(order?.id || notification?.orderId || '').toLowerCase();
  const orderNumber = String(order?.orderNumber || order?.order_number || notification?.orderNumber || '').toLowerCase();
  const orderUserId = order?.userId || order?.customer_id;
  const orderPhone = order?.customerPhone || order?.pickupAddress?.phone || order?.customer_phone || notification?.customerPhone;
  const orderEmail = (order?.customerEmail || order?.customer_email || notification?.customerEmail || '').trim().toLowerCase();

  // 2. Authenticated customer: only orders belonging to them
  if (client.role === 'customer') {
    if (client.userId && orderUserId && client.userId === orderUserId) return true;
    if (client.userPhone && phonesMatch(client.userPhone, orderPhone)) return true;
    if (client.userEmail && orderEmail && client.userEmail === orderEmail) return true;
    return false;
  }

  // 3. Verified guest tracker: only the tracked order
  if (client.trackedOrderNumber) {
    return client.trackedOrderNumber === orderNumber || client.trackedOrderNumber === orderId;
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

    const payload = JSON.stringify({
      type: 'order_status_update',
      notification,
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
