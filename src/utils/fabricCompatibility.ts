import { FabricProduct, GarmentItem } from '../types/tailor';

export interface FabricCompatibilityResult {
  garments: GarmentItem[];
  /** True when the admin explicitly assigned at least one valid cloth type for this fabric. */
  isRestricted: boolean;
  /** Number of valid assigned cloth types (0 means unrestricted fallback to all garments). */
  assignedCount: number;
}

/**
 * Resolves the tailoring cloth types permitted for a given fabric.
 * If the administrator has assigned one or more valid garment IDs, only those
 * garments are returned. If none are assigned (or none match live garments),
 * falls back safely to all garments so customers are never blocked.
 */
export function getCompatibleGarmentsForFabric(
  fabric: FabricProduct | null | undefined,
  allGarments: GarmentItem[]
): FabricCompatibilityResult {
  if (!fabric) {
    return { garments: [], isRestricted: false, assignedCount: 0 };
  }

  const assignedIds = Array.isArray(fabric.suitableGarmentIds)
    ? fabric.suitableGarmentIds.filter(Boolean)
    : [];

  if (assignedIds.length === 0) {
    return {
      garments: allGarments,
      isRestricted: false,
      assignedCount: 0,
    };
  }

  const assignedSet = new Set(assignedIds);
  const matched = allGarments.filter((g) => assignedSet.has(g.id));

  if (matched.length === 0) {
    return {
      garments: allGarments,
      isRestricted: false,
      assignedCount: 0,
    };
  }

  return {
    garments: matched,
    isRestricted: true,
    assignedCount: matched.length,
  };
}

/**
 * Checks whether a fabric can be tailored into a specific garment.
 * Matches when:
 *  - The fabric explicitly includes `garmentId` in `suitableGarmentIds`, OR
 *  - The fabric has no valid assigned garment IDs (unrestricted safe fallback).
 */
export function isFabricCompatibleWithGarment(
  fabric: FabricProduct,
  garmentId: string,
  liveGarmentIds?: Set<string>
): boolean {
  const rawIds = Array.isArray(fabric.suitableGarmentIds)
    ? fabric.suitableGarmentIds.filter(Boolean)
    : [];

  const validIds = liveGarmentIds
    ? rawIds.filter((id) => liveGarmentIds.has(id))
    : rawIds;

  if (validIds.length === 0) {
    return true;
  }

  return validIds.includes(garmentId);
}

/**
 * Counts how many valid tailoring cloth types are assigned to a fabric.
 * Returns 0 when unrestricted (safe fallback to all garments).
 */
export function countAssignedGarmentsForFabric(
  fabric: FabricProduct,
  liveGarmentIds?: Set<string>
): number {
  const rawIds = Array.isArray(fabric.suitableGarmentIds)
    ? fabric.suitableGarmentIds.filter(Boolean)
    : [];
  if (!liveGarmentIds) return rawIds.length;
  return rawIds.filter((id) => liveGarmentIds.has(id)).length;
}
