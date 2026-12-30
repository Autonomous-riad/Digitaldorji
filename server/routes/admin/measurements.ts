import { Router, Response } from 'express';
import { db } from '../../db';
import { AuthenticatedRequest } from '../../auth';
import { requireAnyPermission } from '../../lib/permissions';
import { normalizePhoneDigits, generateId } from '../../lib/security';
import {
  findDuplicateMeasurementProfile,
  normalizeMeasurementEntries,
} from '../../lib/measurementDedup';

const hasValidMeasurementEntries = (m: any): boolean => {
  if (!m || typeof m !== 'object') return false;
  return Object.values(m).some(
    (v) => v !== null && v !== undefined && v !== '' && Number(v) > 0
  );
};

export function registerAdminMeasurementRoutes(adminRouter: Router) {
  // GET /api/admin/measurements - Customer saved measurements & order-attached tailoring specs
  adminRouter.get('/measurements', requireAnyPermission(['customers', 'orders'], 'view'), (_req: AuthenticatedRequest, res: Response) => {
    const data = db.getData();
    const usersById = new Map((data.users || []).map((u) => [u.id, u]));

    const measurements = (data.savedMeasurements || []).map((m: any) => {
      const linkedUser = m.userId ? usersById.get(m.userId) : undefined;
      return {
        ...m,
        phone: m.phone || linkedUser?.phone || '',
        customerPhone: m.phone || linkedUser?.phone || '',
        personName: m.personName || linkedUser?.name || 'Customer',
      };
    });

    const ordersMeasurements = (data.orders || [])
      .filter((o) => hasValidMeasurementEntries(o.measurements))
      .map((o) => ({
        orderId: o.id,
        orderNumber: o.orderNumber,
        userId: o.userId || '',
        customerName: o.customerName || o.pickupAddress?.fullName || 'Customer',
        customerPhone: o.customerPhone || o.pickupAddress?.phone || '',
        garment: o.garment?.nameEn || 'Custom Garment',
        garmentBn: o.garment?.nameBn || o.garment?.nameEn || 'কাস্টম পোশাক',
        gender: o.gender || o.garment?.gender || 'men',
        fitPreference: o.fitPreference || '',
        measurementMethod: o.measurementMethod || 'manual',
        createdAt: o.createdAt || '',
        measurements: o.measurements,
      }));

    res.json({
      measurements,
      ordersMeasurements,
    });
  });

  // POST /api/admin/measurements - Admin/Tailor creates a saved measurement profile
  adminRouter.post('/measurements', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const {
      userId,
      phone,
      personName,
      profileName,
      gender,
      garmentId,
      garmentName,
      fitPreference,
      notes,
      measurements,
    } = req.body || {};

    if (!String(profileName || '').trim()) {
      return res.status(400).json({ error: 'Profile name is required.' });
    }
    if (!hasValidMeasurementEntries(measurements)) {
      return res.status(400).json({ error: 'Please provide at least one valid measurement value.' });
    }

    const sanitizedMeasurements = normalizeMeasurementEntries(measurements);

    let savedProfile: any = null;
    let deduplicated = false;
    db.mutate((data) => {
      if (!Array.isArray(data.savedMeasurements)) data.savedMeasurements = [];
      const cleanPhone = String(phone || '').trim();
      const targetPhoneDigits = normalizePhoneDigits(cleanPhone);
      const matchedUser =
        (userId ? (data.users || []).find((u) => u.id === userId) : undefined) ||
        (targetPhoneDigits
          ? (data.users || []).find((u) => u.role === 'customer' && normalizePhoneDigits(u.phone) === targetPhoneDigits)
          : undefined);

      const resolvedUserId = matchedUser?.id || userId || '';
      const resolvedPhone = cleanPhone || matchedUser?.phone || '';
      const resolvedProfileName = String(profileName).trim();
      const resolvedPersonName = String(personName || matchedUser?.name || 'Customer').trim();
      const resolvedGarmentId = String(garmentId || 'general');
      const resolvedGarmentName = String(garmentName || 'Bespoke Garment').trim();
      const resolvedFit = String(fitPreference || 'regular');

      const existing = findDuplicateMeasurementProfile(data.savedMeasurements, {
        userId: resolvedUserId,
        phone: resolvedPhone,
        personName: resolvedPersonName,
        profileName: resolvedProfileName,
        garmentId: resolvedGarmentId,
        garmentName: resolvedGarmentName,
        fitPreference: resolvedFit,
        measurements: sanitizedMeasurements,
      });

      if (existing) {
        if (notes !== undefined && String(notes).trim()) {
          existing.notes = String(notes).trim();
        }
        existing.updatedBy = req.user?.name || 'Tailor Staff';
        existing.updatedAt = new Date().toISOString().split('T')[0];
        savedProfile = existing;
        deduplicated = true;
        return;
      }

      savedProfile = {
        id: generateId('prof'),
        userId: resolvedUserId,
        phone: resolvedPhone,
        profileName: resolvedProfileName,
        personName: resolvedPersonName,
        gender: String(gender || matchedUser?.gender || 'men'),
        garmentId: resolvedGarmentId,
        garmentName: resolvedGarmentName,
        fitPreference: resolvedFit,
        notes: String(notes || '').trim(),
        measurements: sanitizedMeasurements,
        updatedBy: req.user?.name || 'Tailor Staff',
        updatedAt: new Date().toISOString().split('T')[0],
      };

      data.savedMeasurements.unshift(savedProfile);
    });

    res.status(deduplicated ? 200 : 201).json({
      message: deduplicated
        ? 'Identical measurement profile already exists; updated existing record.'
        : 'Measurement profile saved to vault.',
      profile: savedProfile,
      deduplicated,
    });
  });

  // PUT /api/admin/measurements/:id - Admin/Tailor updates a saved measurement profile
  adminRouter.put('/measurements/:id', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const {
      userId,
      phone,
      personName,
      profileName,
      gender,
      garmentName,
      fitPreference,
      notes,
      measurements,
    } = req.body || {};

    let updatedProfile: any = null;
    db.mutate((data) => {
      const existing = (data.savedMeasurements || []).find((m: any) => m.id === id);
      if (!existing) return;

      if (profileName !== undefined && String(profileName).trim()) {
        existing.profileName = String(profileName).trim();
      }
      if (personName !== undefined && String(personName).trim()) {
        existing.personName = String(personName).trim();
      }
      if (phone !== undefined) existing.phone = String(phone).trim();
      if (userId !== undefined) existing.userId = String(userId).trim();
      if (gender !== undefined) existing.gender = String(gender);
      if (garmentName !== undefined && String(garmentName).trim()) {
        existing.garmentName = String(garmentName).trim();
      }
      if (fitPreference !== undefined) existing.fitPreference = String(fitPreference);
      if (notes !== undefined) existing.notes = String(notes).trim();

      if (measurements && typeof measurements === 'object') {
        const sanitized: Record<string, number> = {};
        for (const [k, v] of Object.entries(measurements)) {
          const num = Number(v);
          if (k.trim() && Number.isFinite(num) && num > 0) {
            sanitized[k.trim()] = Number(num.toFixed(2));
          }
        }
        if (Object.keys(sanitized).length > 0) {
          existing.measurements = sanitized;
        }
      }

      existing.updatedBy = req.user?.name || 'Tailor Staff';
      existing.updatedAt = new Date().toISOString().split('T')[0];
      updatedProfile = existing;
    });

    if (!updatedProfile) {
      return res.status(404).json({ error: 'Measurement profile not found.' });
    }

    res.json({
      message: 'Measurement profile updated.',
      profile: updatedProfile,
    });
  });

  // DELETE /api/admin/measurements/:id - Admin/Tailor deletes a saved measurement profile
  adminRouter.delete('/measurements/:id', requireAnyPermission(['customers', 'orders'], 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const before = (data.savedMeasurements || []).length;
      data.savedMeasurements = (data.savedMeasurements || []).filter((m: any) => m.id !== id);
      removed = data.savedMeasurements.length < before;
    });

    if (!removed) {
      return res.status(404).json({ error: 'Measurement profile not found.' });
    }

    res.json({ message: 'Measurement profile removed.' });
  });
}
