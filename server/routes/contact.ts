import { Router, Request, Response } from 'express';
import { db, ContactInquiry } from '../db';
import { requirePermission } from '../lib/permissions';
import { AuthenticatedRequest } from '../auth';
import { broadcastServerNotification } from './realtime';

export const contactRouter = Router();

const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizePhoneDigits(raw: string): string {
  const ascii = String(raw || '').replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  const digits = ascii.replace(/\D/g, '');
  if (digits.startsWith('880') && digits.length >= 13) return digits.slice(2, 13);
  if (digits.startsWith('1') && digits.length === 10) return '0' + digits;
  return digits;
}

// POST /api/contact - Public customer inquiry submission
contactRouter.post('/', (req: Request, res: Response) => {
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
    id: 'inq-' + Date.now().toString(36),
    ticketNumber,
    name: trimmedName,
    phone: phoneDigits,
    email: trimmedEmail || undefined,
    subject: trimmedSubject || 'General Inquiry',
    message: trimmedMessage,
    status: 'new',
    createdAt: nowIso,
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
      id: 'notif-inq-' + Date.now().toString(36),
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
      id: 'rt-inq-' + Date.now().toString(36),
      type: 'customer_inquiry',
      titleEn: `New Inquiry: ${trimmedSubject}`,
      titleBn: `নতুন গ্রাহক বার্তা: ${trimmedSubject}`,
      messageEn: `${trimmedName} (${phoneDigits}): ${trimmedMessage.slice(0, 120)}`,
      messageBn: `${trimmedName} (${phoneDigits}): ${trimmedMessage.slice(0, 120)}`,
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
  res.json({ inquiries });
});
