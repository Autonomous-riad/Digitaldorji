import { Router, Request, Response } from 'express';
import { requireAuth, AuthenticatedRequest } from '../auth';

export const uploadRouter = Router();

// Allowed MIME types
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * POST /api/upload
 * Validates base64 data URLs or uploaded payload for avatar / measurement photos / fabric samples
 */
uploadRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { dataUrl, filename, mimeType, size } = req.body;

    const rawImage = dataUrl ?? req.body.image;
    if (typeof rawImage !== 'string' || !rawImage.trim()) {
      return res.status(400).json({ error: 'Valid base64 image string is required', code: 'INVALID_IMAGE_DATA' });
    }

    const imageContent = rawImage.trim();

    // Detect MIME from header or dataUrl prefix
    let detectedMime = typeof mimeType === 'string' && mimeType.trim() ? mimeType.trim() : 'image/jpeg';
    if (imageContent.startsWith('data:')) {
      const match = imageContent.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,/);
      if (match) {
        detectedMime = match[1];
      }
    }

    if (!ALLOWED_MIME_TYPES.includes(detectedMime.toLowerCase())) {
      return res.status(400).json({
        error: 'Invalid file type. Only JPG, PNG, and WebP images are allowed.',
        code: 'INVALID_MIME_TYPE',
        allowedTypes: ALLOWED_MIME_TYPES,
      });
    }

    // Estimate base64 byte size
    const base64Length = imageContent.length - (imageContent.indexOf(',') + 1);
    const estimatedSizeBytes = (base64Length * 3) / 4;

    if (estimatedSizeBytes > MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({
        error: 'File size exceeds maximum allowed limit of 5MB.',
        code: 'FILE_TOO_LARGE',
        maxSizeMb: 5,
      });
    }

    // Return sanitized dataUrl or mock storage URL
    const sanitizedFilename = (typeof filename === 'string' && filename.trim() ? filename.trim() : 'upload.webp').replace(/[^a-zA-Z0-9.-]/g, '_');
    const safeUrl = imageContent.startsWith('data:') ? imageContent : `data:${detectedMime};base64,${imageContent}`;

    res.json({
      success: true,
      url: safeUrl,
      filename: sanitizedFilename,
      mimeType: detectedMime,
      sizeBytes: Math.round(estimatedSizeBytes),
    });
  } catch (err: any) {
    console.error('File upload error:', err);
    res.status(500).json({ error: 'Failed to process file upload' });
  }
});
