import { Router, Request, Response } from 'express';
import { db, ContactInquiry } from '../db';
import { requirePermission } from '../lib/permissions';
import { AuthenticatedRequest } from '../auth';
import { broadcastServerNotification } from './realtime';
import { normalizePhoneDigits, generateId, contactRateLimiter } from '../lib/security';
import {
  isHoneypotTriggered,
  verifySecurityChallenge,
  issueSecurityChallenge,
} from '../lib/securityChallenge';
import { appendAuditLog } from '../lib/audit';

export const contactRouter = Router();

const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_INQUIRY_STATUSES = new Set<ContactInquiry['status']>([
  'new',
  'in_progress',
  'replied',
  'resolved',
  'closed',
]);

// POST /api/contact - Public customer inquiry submission (rate-limited + CAPTCHA + honeypot + timing check)
contactRouter.post('/', contactRateLimiter, (req: Request, res: Response) => {
  if (isHoneypotTriggered(req.body)) {
    return res.status(400).json({
      error: 'Unable to submit your message. Please try again.',
      errorBn: 'আপনার বার্তাটি পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
      code: 'INVALID_SUBMISSION',
    });
  }

  const captchaCheck = verifySecurityChallenge({
    scope: 'contact',
    challengeToken: req.body?.challengeToken,
    captchaAnswer: req.body?.captchaAnswer,
    minElapsedMs: 1200,
  });
  if (!captchaCheck.ok) {
    return res.status(400).json({
      error: captchaCheck.errorEn || 'Please complete the security check before submitting.',
      errorBn: captchaCheck.errorBn || 'সাবমিট করার আগে অনুগ্রহ করে নিরাপত্তা যাচাইটি সম্পন্ন করুন।',
      code: captchaCheck.code || 'CAPTCHA_REQUIRED',
      challenge: issueSecurityChallenge('contact'),
    });
  }

  const { name, phone, email, subject, message } = req.body || {};

  const trimmedName = String(name || '').trim();
  const phoneDigits = normalizePhoneDigits(String(phone || ''));
  const trimmedEmail = String(email || '').trim().toLowerCase();
  const trimmedSubject = String(subject || 'General Inquiry').trim().slice(0, 120);
  const trimmedMessage = String(message || '').trim();

  if (trimmedName.length < 2 || trimmedName.length > 100) {
    return res.status(400).json({ error: 'Please enter your full name (2–100 characters).' });
  }
  if (!BD_MOBILE_REGEX.test(phoneDigits)) {
    return res.status(400).json({ error: 'Please enter a valid 11-digit Bangladeshi mobile number (013–019).' });
  }
  if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
  }
  if (trimmedMessage.length < 5 || trimmedMessage.length > 2000) {
    return res.status(400).json({ error: 'Please write a message between 5 and 2,000 characters.' });
  }

  const nowIso = new Date().toISOString();
  const ticketNumber = `INQ-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;

  const inquiry: ContactInquiry = {
    id: generateId('inq'),
    ticketNumber,
    name: trimmedName,
    phone: phoneDigits,
    email: trimmedEmail || undefined,
    subject: trimmedSubject || 'General Inquiry',
    message: trimmedMessage,
    status: 'new',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  db.mutate((data) => {
    if (!Array.isArray(data.contactInquiries)) {
      data.contactInquiries = [];
    }
    data.contactInquiries.unshift(inquiry);
    if (!Array.isArray(data.notifications)) {
      data.notifications = [];
    }
    data.notifications.unshift({
      id: generateId('notif-inq'),
      order_id: null,
      order_number: ticketNumber,
      channel: 'contact_form',
      recipient: 'shop_admin',
      template: 'customer_inquiry',
      status: 'unread',
      sent_at: nowIso,
      notification: {
        titleEn: `New Customer Inquiry (${ticketNumber})`,
        titleBn: `নতুন গ্রাহক বার্তা (${ticketNumber})`,
        messageEn: `${trimmedName} (${phoneDigits}) — ${trimmedSubject}`,
        messageBn: `${trimmedName} (${phoneDigits}) — ${trimmedSubject}`,
      },
    });
  });

  try {
    broadcastServerNotification({
      id: generateId('rt-inq'),
      type: 'customer_inquiry',
      orderId: inquiry.id,
      orderNumber: ticketNumber,
      stage: 'customer_inquiry',
      stageTitleEn: `New Inquiry: ${trimmedSubject}`,
      stageTitleBn: `নতুন গ্রাহক বার্তা: ${trimmedSubject}`,
      titleEn: `New Inquiry: ${trimmedSubject}`,
      titleBn: `নতুন গ্রাহক বার্তা: ${trimmedSubject}`,
      messageEn: `${trimmedName} (${phoneDigits}): ${trimmedMessage.slice(0, 120)}`,
      messageBn: `${trimmedName} (${phoneDigits}): ${trimmedMessage.slice(0, 120)}`,
      iconType: 'info',
      read: false,
      timestamp: nowIso,
      adminOnly: true,
    });
  } catch {
    // Non-blocking
  }

  res.status(201).json({
    success: true,
    message: 'Your inquiry has been received by our team.',
    ticketNumber,
    inquiry,
  });
});

// GET /api/contact - Staff/Admin view of submitted inquiries
contactRouter.get('/', requirePermission('orders', 'view'), (_req: AuthenticatedRequest, res: Response) => {
  const inquiries = db.getData().contactInquiries || [];
  const resolvedCount = inquiries.filter((i) => i.status === 'resolved').length;
  const closedCount = inquiries.filter((i) => i.status === 'closed').length;
  const counts = {
    all: inquiries.length,
    total: inquiries.length,
    new: inquiries.filter((i) => i.status === 'new').length,
    in_progress: inquiries.filter((i) => i.status === 'in_progress').length,
    replied: inquiries.filter((i) => i.status === 'replied').length,
    resolved: resolvedCount,
    closed: closedCount,
    resolvedTotal: resolvedCount + closedCount,
  };
  res.json({ inquiries, counts });
});

// PATCH /api/contact/:id - Update inquiry status and internal note
contactRouter.patch('/:id', requirePermission('orders', 'edit'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  const { status, adminNote } = req.body || {};

  if (status !== undefined && !ALLOWED_INQUIRY_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid inquiry status.' });
  }

  let updated: ContactInquiry | null = null;
  const nowIso = new Date().toISOString();

  db.mutate((data) => {
    if (!Array.isArray(data.contactInquiries)) return;
    const item = data.contactInquiries.find((q) => q.id === id || q.ticketNumber === id);
    if (!item) return;

    const prevStatus = item.status;
    if (status !== undefined) {
      item.status = status;
    }
    if (adminNote !== undefined) {
      item.adminNote = String(adminNote || '').trim().slice(0, 1000);
    }
    item.repliedBy = req.user?.name || req.user?.email || 'Admin';
    item.updatedAt = nowIso;
    updated = { ...item };

    appendAuditLog(data, {
      category: 'inquiry',
      action: 'inquiry_updated',
      targetId: item.id,
      targetLabel: item.ticketNumber,
      summary: `Updated inquiry ${item.ticketNumber} (${prevStatus} → ${item.status})`,
      actorId: req.user?.id,
      actorName: req.user?.name || req.user?.email,
      actorRole: req.user?.role,
    });
  });

  if (!updated) {
    return res.status(404).json({ error: 'Inquiry not found.' });
  }

  res.json({ success: true, inquiry: updated });
});

// DELETE /api/contact/:id - Delete an inquiry record
contactRouter.delete('/:id', requirePermission('orders', 'delete'), (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;
  let removed: ContactInquiry | null = null;

  db.mutate((data) => {
    if (!Array.isArray(data.contactInquiries)) return;
    const idx = data.contactInquiries.findIndex((q) => q.id === id || q.ticketNumber === id);
    if (idx === -1) return;
    removed = data.contactInquiries.splice(idx, 1)[0];
    appendAuditLog(data, {
      category: 'inquiry',
      action: 'inquiry_deleted',
      targetId: removed.id,
      targetLabel: removed.ticketNumber,
      summary: `Deleted customer inquiry ${removed.ticketNumber} (${removed.name})`,
      actorId: req.user?.id,
      actorName: req.user?.name || req.user?.email,
      actorRole: req.user?.role,
    });
  });

  if (!removed) {
    return res.status(404).json({ error: 'Inquiry not found.' });
  }

  res.json({ success: true, message: 'Inquiry deleted.' });
});
