import { Router, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { requireAuth, AuthenticatedRequest } from '../auth';

export const uploadRouter = Router();

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Verifies actual file magic bytes so spoofed MIME headers cannot bypass image validation.
 */
function detectMagicMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // GIF: GIF87a or GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * POST /api/upload
 * Validates base64 image payloads, verifies magic bytes, writes to public/uploads/,
 * and returns a compact /uploads/... URL suitable for Hostinger MySQL storage.
 */
uploadRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { dataUrl, mimeType } = req.body;

    const rawImage = dataUrl ?? req.body.image;
    if (typeof rawImage !== 'string' || !rawImage.trim()) {
      return res.status(400).json({ error: 'Valid base64 image string is required', code: 'INVALID_IMAGE_DATA' });
    }

    const imageContent = rawImage.trim();

    let declaredMime = typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim().toLowerCase() : 'image/jpeg';
    let base64Body = imageContent;

    if (imageContent.startsWith('data:')) {
      const match = imageContent.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,([\s\S]+)$/);
      if (!match) {
        return res.status(400).json({ error: 'Malformed base64 data URL', code: 'INVALID_IMAGE_DATA' });
      }
      declaredMime = match[1].toLowerCase();
      base64Body = match[2];
    }

    if (declaredMime === 'image/jpg') {
      declaredMime = 'image/jpeg';
    }

    if (!ALLOWED_MIME_TYPES.includes(declaredMime)) {
      return res.status(400).json({
        error: 'Invalid file type. Only JPG, PNG, WebP, and GIF images are allowed.',
        code: 'INVALID_MIME_TYPE',
        allowedTypes: ALLOWED_MIME_TYPES,
      });
    }

    const cleanedBase64 = base64Body.replace(/\s+/g, '');
    const buffer = Buffer.from(cleanedBase64, 'base64');

    if (buffer.length === 0) {
      return res.status(400).json({ error: 'Empty image payload', code: 'INVALID_IMAGE_DATA' });
    }

    if (buffer.length > MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({
        error: 'File size exceeds maximum allowed limit of 5MB.',
        code: 'FILE_TOO_LARGE',
        maxSizeMb: 5,
      });
    }

    const verifiedMime = detectMagicMime(buffer);
    if (!verifiedMime || !ALLOWED_MIME_TYPES.includes(verifiedMime)) {
      return res.status(400).json({
        error: 'Uploaded content is not a valid JPG, PNG, WebP, or GIF image.',
        code: 'INVALID_IMAGE_SIGNATURE',
      });
    }

    const ext = MIME_TO_EXT[verifiedMime] || 'jpg';
    const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
    await fs.promises.mkdir(uploadsDir, { recursive: true });

    const safeFilename = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
    const targetPath = path.resolve(uploadsDir, safeFilename);

    // Strict path confinement check
    if (!targetPath.startsWith(uploadsDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid upload destination path', code: 'INVALID_PATH' });
    }

    await fs.promises.writeFile(targetPath, buffer);

    res.json({
      success: true,
      url: `/uploads/${safeFilename}`,
      filename: safeFilename,
      mimeType: verifiedMime,
      sizeBytes: buffer.length,
    });
  } catch (err: any) {
    console.error('File upload error:', err);
    res.status(500).json({ error: 'Failed to process file upload' });
  }
});
