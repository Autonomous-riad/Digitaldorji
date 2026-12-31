import { Router, Request, Response } from 'express';
import { createRateLimiter } from '../lib/security';
import { optionalAuth, requireAdmin, type AuthenticatedRequest } from '../auth';

export interface ClientErrorRecord {
  id: string;
  timestamp: string;
  surface: string;
  page: string;
  error: string;
  userRole: string;
  userId?: string;
}

const MAX_STORED_ERRORS = 200;
const clientErrorBuffer: ClientErrorRecord[] = [];

const REDACT_PATTERNS: RegExp[] = [
  /(?:SSLCOMMERZ|GEMINI|API_KEY|SECRET|PASSWD|PASSWORD|TOKEN|DB_PASS|MYSQL)[^\s,;]{0,80}/gi,
  /Bearer\s+[A-Za-z0-9._-]+/gi,
  /\b(?:\+?88)?01[3-9]\d{8}\b/g,
];

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  let out = input.replace(/[\r\n\t]+/g, ' ').replace(/[<>]/g, '').trim();
  for (const re of REDACT_PATTERNS) {
    out = out.replace(re, '[redacted]');
  }
  if (out.length > maxLen) out = `${out.slice(0, maxLen)}…`;
  return out;
}

export const clientErrorRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 25,
  message: 'Too many error reports submitted. Please try again shortly.',
});

export const clientErrorsRouter = Router();

/**
 * POST /api/logs/client-error
 * Accepts sanitized client rendering/crash reports from ErrorBoundary.
 * Role is resolved strictly from authenticated session (never trusted from request body).
 */
clientErrorsRouter.post(
  '/client-error',
  clientErrorRateLimiter,
  optionalAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const rawPage = req.body?.page;
    const rawSurface = req.body?.surface;
    const rawError = req.body?.error ?? req.body?.message;

    const errorMessage = sanitizeText(rawError, 320);
    if (!errorMessage) {
      return res.status(400).json({ success: false, error: 'Error description required.' });
    }

    const record: ClientErrorRecord = {
      id: `ce-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      surface: sanitizeText(rawSurface || 'app', 64) || 'app',
      page: sanitizeText(rawPage || '/', 180) || '/',
      error: errorMessage,
      userRole: req.user?.role || 'guest',
      ...(req.user?.id ? { userId: req.user.id } : {}),
    };

    clientErrorBuffer.unshift(record);
    if (clientErrorBuffer.length > MAX_STORED_ERRORS) {
      clientErrorBuffer.length = MAX_STORED_ERRORS;
    }

    return res.status(201).json({ success: true, id: record.id });
  }
);

export const adminClientErrorsRouter = Router();

/**
 * GET /api/admin/client-errors
 * Admin-only viewer for recent client rendering errors.
 */
adminClientErrorsRouter.get('/', requireAdmin, (req: Request, res: Response) => {
  const limitRaw = Number.parseInt(String(req.query.limit ?? '50'), 10);
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(200, limitRaw) : 50;
  return res.json({
    success: true,
    total: clientErrorBuffer.length,
    errors: clientErrorBuffer.slice(0, limit),
  });
});

/**
 * DELETE /api/admin/client-errors
 * Admin-only clear buffer.
 */
adminClientErrorsRouter.delete('/', requireAdmin, (_req: Request, res: Response) => {
  clientErrorBuffer.length = 0;
  return res.json({ success: true, total: 0 });
});
