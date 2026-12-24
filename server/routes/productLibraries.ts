import { Router, Request, Response } from 'express';
import { db } from '../db';
import { requireAnyPermission } from '../lib/permissions';
import { AuthenticatedRequest } from '../auth';
import { buildDefaultLibraryAttributes, buildDefaultProductLibraries } from '../productLibrariesSeed';
import {
  LibraryAttributeGroup,
  LibraryUsageSummary,
  ProductLibraries,
  ProductLibraryAttribute,
  ProductLibraryCategory,
  ProductLibraryColor,
  ProductLibraryDesignTemplate,
  ProductLibrarySize
} from '../../src/types/productStudio';

export const productLibrariesRouter = Router();

const VALID_ATTR_GROUPS: LibraryAttributeGroup[] = [
  'fabric_pattern',
  'fabric_season',
  'fabric_opacity',
  'design_type',
  'color_family'
];

function ensureLibraries(data: any): ProductLibraries {
  if (!data.product_libraries) {
    data.product_libraries = buildDefaultProductLibraries();
  }
  if (!Array.isArray(data.product_libraries.attributes)) {
    data.product_libraries.attributes = buildDefaultLibraryAttributes();
  }
  return data.product_libraries;
}

function computeLibraryUsage(data: any): LibraryUsageSummary {
  const libs = ensureLibraries(data);
  const categories: Record<string, number> = {};
  const attributes: Record<string, number> = {};

  const rmProducts = Array.isArray(data.ready_made_products) ? data.ready_made_products : [];
  const garments = Array.isArray(data.garments_catalog) ? data.garments_catalog : [];
  const fabrics = Array.isArray(data.fabrics_catalog) ? data.fabrics_catalog : [];
  const designs = Array.isArray(libs.design_templates) ? libs.design_templates : [];
  const colors = Array.isArray(libs.colors) ? libs.colors : [];

  for (const cat of libs.categories || []) {
    const slugLower = String(cat.slug || '').toLowerCase();
    const nameLower = String(cat.name_en || '').toLowerCase();
    let count = 0;

    if (cat.scope === 'ready_made' || cat.scope === 'all') {
      count += rmProducts.filter((p: any) => {
        const dept = p.department === 'accessories' ? 'accessories' : 'ready_made';
        if (cat.scope === 'ready_made' && dept !== 'ready_made') return false;
        const c = String(p.category || '').toLowerCase();
        return c === nameLower || c === slugLower;
      }).length;
    }
    if (cat.scope === 'accessories') {
      count += rmProducts.filter((p: any) => {
        if (p.department !== 'accessories') return false;
        const c = String(p.category || '').toLowerCase();
        return c === nameLower || c === slugLower;
      }).length;
    }
    if (cat.scope === 'bespoke' || cat.scope === 'all') {
      count += garments.filter((g: any) => {
        const c = String(g.categoryEn || '').toLowerCase();
        return c === nameLower || c === slugLower;
      }).length;
    }
    if (cat.scope === 'fabric' || cat.scope === 'all') {
      count += fabrics.filter((f: any) => {
        const m = String(f.materialCategory || '').toLowerCase();
        return m === slugLower || m === nameLower;
      }).length;
    }
    categories[cat.id] = count;
  }

  for (const attr of libs.attributes || []) {
    const keyLower = String(attr.key || '').toLowerCase();
    const nameLower = String(attr.name_en || '').toLowerCase();
    let count = 0;

    if (attr.group === 'fabric_pattern') {
      count = fabrics.filter((f: any) => {
        const p = String(f.pattern || '').toLowerCase();
        return p === keyLower || p === nameLower;
      }).length;
    } else if (attr.group === 'fabric_season') {
      count = fabrics.filter((f: any) => {
        const s = String(f.season || '').toLowerCase();
        return s === keyLower || s === nameLower;
      }).length;
    } else if (attr.group === 'fabric_opacity') {
      count = fabrics.filter((f: any) => {
        const o = String(f.opacity || '').toLowerCase();
        return o === keyLower || o === nameLower;
      }).length;
    } else if (attr.group === 'design_type') {
      count = designs.filter((d: any) => String(d.type || '').toLowerCase() === keyLower).length;
    } else if (attr.group === 'color_family') {
      count = colors.filter((c: any) => {
        const fam = String(c.family || '').toLowerCase();
        return fam === keyLower || fam === nameLower;
      }).length;
    }

    attributes[attr.id] = count;
  }

  return { categories, attributes };
}

function syncReadyMadeCategoriesFromLibraries(data: any) {
  const libs = ensureLibraries(data);
  const rmCats = libs.categories
    .filter(
      (c: ProductLibraryCategory) =>
        c.active !== false &&
        (c.scope === 'ready_made' || c.scope === 'accessories' || c.scope === 'all')
    )
    .sort((a: ProductLibraryCategory, b: ProductLibraryCategory) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((c: ProductLibraryCategory) => ({
      id: c.id,
      slug: c.slug,
      department: c.scope === 'accessories' ? ('accessories' as const) : ('ready_made' as const),
      name_en: c.name_en,
      name_bn: c.name_bn,
      icon: c.icon,
      description_en: c.description_en || '',
      description_bn: c.description_bn || '',
      image_url: c.image_url
    }));
  if (rmCats.length > 0) {
    data.ready_made_categories = rmCats;
  }
}

function syncCustomizationGroupsFromLibraries(data: any) {
  const libs = ensureLibraries(data);
  const rmGroups = libs.design_templates
    .filter((g: ProductLibraryDesignTemplate) => g.scope === 'ready_made' || g.scope === 'all')
    .sort((a: ProductLibraryDesignTemplate, b: ProductLibraryDesignTemplate) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((g: ProductLibraryDesignTemplate) => ({
      id: g.id,
      name_en: g.name_en,
      name_bn: g.name_bn,
      type: g.type as any,
      required: Boolean(g.required),
      sort_order: g.sort_order || 1,
      options: (g.options || []).map((o) => ({
        id: o.id,
        group_id: g.id,
        label_en: o.label_en,
        label_bn: o.label_bn,
        price_adjustment: Number(o.price_adjustment) || 0,
        image_url: o.image_url,
        active: o.active !== false,
        is_default: Boolean(o.is_default)
      }))
    }));
  data.customization_groups = rmGroups;
}

function slugify(value: string, separator: '-' | '_' = '-'): string {
  const re = separator === '_' ? /[^a-z0-9]+/g : /[^a-z0-9]+/g;
  const trimRe = separator === '_' ? /(^_+|_+$)/g : /(^-+|-+$)/g;
  return (
    value
      .toLowerCase()
      .trim()
      .replace(re, separator)
      .replace(trimRe, '') || `item${separator}${Date.now().toString(36)}`
  );
}

// Public GET /api/catalog/libraries - Used by both Studio and Storefront
productLibrariesRouter.get('/', (_req: Request, res: Response) => {
  const data = db.getData();
  res.json({
    success: true,
    libraries: db.getProductLibraries(),
    usage: computeLibraryUsage(data)
  });
});

productLibrariesRouter.get(
  '/usage',
  requireAnyPermission(['catalog', 'readyMade'], 'view'),
  (_req: Request, res: Response) => {
    res.json({
      success: true,
      usage: computeLibraryUsage(db.getData())
    });
  }
);

// ==========================================
// CATEGORIES CRUD
// ==========================================
productLibrariesRouter.post(
  '/categories',
  requireAnyPermission(['catalog', 'readyMade'], 'create'),
  (req: AuthenticatedRequest, res: Response) => {
    const { name_en, name_bn, slug, scope, description_en, description_bn, icon, image_url, sort_order, active } = req.body || {};
    if (!name_en || !String(name_en).trim()) {
      return res.status(400).json({ error: 'Category English name is required' });
    }
    const cleanNameEn = String(name_en).trim();
    const validScope = ['all', 'ready_made', 'accessories', 'bespoke', 'fabric'].includes(scope) ? scope : 'all';
    const sep = validScope === 'fabric' ? '_' : '-';
    const cleanSlug = slug && String(slug).trim() ? slugify(String(slug), sep) : slugify(cleanNameEn, sep);

    let created: ProductLibraryCategory | null = null;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const uniqueSlug = libs.categories.some((c: ProductLibraryCategory) => c.slug === cleanSlug)
        ? `${cleanSlug}${sep}${Date.now().toString(36).slice(-3)}`
        : cleanSlug;
      created = {
        id: `cat-${Date.now().toString(36)}`,
        slug: uniqueSlug,
        name_en: cleanNameEn,
        name_bn: name_bn && String(name_bn).trim() ? String(name_bn).trim() : cleanNameEn,
        scope: validScope,
        description_en: description_en ? String(description_en).trim() : '',
        description_bn: description_bn ? String(description_bn).trim() : '',
        icon: icon ? String(icon).trim() : undefined,
        image_url: image_url ? String(image_url).trim() : undefined,
        sort_order: Number(sort_order) || libs.categories.length + 1,
        active: active !== false
      };
      libs.categories.push(created);
      syncReadyMadeCategoriesFromLibraries(data);
    });

    res.status(201).json({
      success: true,
      category: created,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.put(
  '/categories/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'edit'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    let updated: ProductLibraryCategory | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const item = libs.categories.find((c: ProductLibraryCategory) => c.id === id);
      if (!item) return;

      const oldSlug = item.slug;
      const oldNameEn = item.name_en;

      if (payload.name_en !== undefined && String(payload.name_en).trim()) item.name_en = String(payload.name_en).trim();
      if (payload.name_bn !== undefined && String(payload.name_bn).trim()) item.name_bn = String(payload.name_bn).trim();
      if (payload.scope !== undefined && ['all', 'ready_made', 'accessories', 'bespoke', 'fabric'].includes(payload.scope)) {
        item.scope = payload.scope;
      }
      if (payload.slug !== undefined && String(payload.slug).trim()) {
        const sep = item.scope === 'fabric' ? '_' : '-';
        const candidate = slugify(String(payload.slug), sep);
        const collision = libs.categories.some((c: ProductLibraryCategory) => c.id !== item.id && c.slug === candidate);
        if (!collision) {
          item.slug = candidate;
        }
      }
      if (payload.description_en !== undefined) item.description_en = String(payload.description_en).trim();
      if (payload.description_bn !== undefined) item.description_bn = String(payload.description_bn).trim();
      if (payload.icon !== undefined) item.icon = payload.icon ? String(payload.icon).trim() : undefined;
      if (payload.image_url !== undefined) item.image_url = payload.image_url ? String(payload.image_url).trim() : undefined;
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (payload.active !== undefined) item.active = Boolean(payload.active);

      if (payload.propagate !== false) {
        if (oldNameEn !== item.name_en || oldSlug !== item.slug) {
          if (Array.isArray(data.ready_made_products)) {
            data.ready_made_products.forEach((p: any) => {
              const pCat = String(p.category || '').toLowerCase();
              const pSlug = String(p.category_slug || '').toLowerCase();
              if (
                pCat === oldNameEn.toLowerCase() ||
                pCat === oldSlug.toLowerCase() ||
                pSlug === oldSlug.toLowerCase()
              ) {
                p.category = item.name_en;
                p.category_slug = item.slug;
              }
            });
          }
          if (Array.isArray(data.garments_catalog)) {
            data.garments_catalog.forEach((g: any) => {
              if (
                String(g.categoryEn || '').toLowerCase() === oldNameEn.toLowerCase() ||
                String(g.categoryEn || '').toLowerCase() === oldSlug.toLowerCase()
              ) {
                g.categoryEn = item.name_en;
                g.categoryBn = item.name_bn;
              }
            });
          }
        }
        if (oldSlug !== item.slug && Array.isArray(data.fabrics_catalog)) {
          data.fabrics_catalog.forEach((f: any) => {
            if (String(f.materialCategory || '').toLowerCase() === oldSlug.toLowerCase()) {
              f.materialCategory = item.slug;
            }
          });
        }
      }

      updated = item;
      syncReadyMadeCategoriesFromLibraries(data);
    });

    if (!updated) return res.status(404).json({ error: 'Category not found' });
    res.json({
      success: true,
      category: updated,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.delete(
  '/categories/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const reassignTo = String(req.body?.reassignTo ?? req.query?.reassignTo ?? '').trim();
    let removed = false;
    let errorMsg: string | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const target = libs.categories.find((c: ProductLibraryCategory) => c.id === id);
      if (!target) return;

      if (reassignTo && reassignTo !== '__keep__') {
        const replacement = libs.categories.find(
          (c: ProductLibraryCategory) =>
            c.id !== id && (c.id === reassignTo || c.slug === reassignTo || c.name_en === reassignTo)
        );
        if (!replacement) {
          errorMsg = 'Selected fallback category not found';
          return;
        }
        const oldNameLower = target.name_en.toLowerCase();
        const oldSlugLower = target.slug.toLowerCase();

        if (Array.isArray(data.ready_made_products)) {
          data.ready_made_products.forEach((p: any) => {
            const c = String(p.category || '').toLowerCase();
            const cs = String(p.category_slug || '').toLowerCase();
            if (c === oldNameLower || c === oldSlugLower || cs === oldSlugLower) {
              p.category = replacement.name_en;
              p.category_slug = replacement.slug;
            }
          });
        }
        if (Array.isArray(data.garments_catalog)) {
          data.garments_catalog.forEach((g: any) => {
            const c = String(g.categoryEn || '').toLowerCase();
            if (c === oldNameLower || c === oldSlugLower) {
              g.categoryEn = replacement.name_en;
              g.categoryBn = replacement.name_bn;
            }
          });
        }
        if (Array.isArray(data.fabrics_catalog)) {
          data.fabrics_catalog.forEach((f: any) => {
            const m = String(f.materialCategory || '').toLowerCase();
            if (m === oldSlugLower || m === oldNameLower) {
              f.materialCategory = replacement.slug;
            }
          });
        }
      }

      libs.categories = libs.categories.filter((c: ProductLibraryCategory) => c.id !== id);
      removed = true;
      syncReadyMadeCategoriesFromLibraries(data);
    });

    if (errorMsg) return res.status(400).json({ error: errorMsg });
    if (!removed) return res.status(404).json({ error: 'Category not found' });
    res.json({
      success: true,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

// ==========================================
// ATTRIBUTES CRUD (Patterns, Seasons, Opacity, Design Types, Color Families)
// ==========================================
productLibrariesRouter.post(
  '/attributes',
  requireAnyPermission(['catalog', 'readyMade'], 'create'),
  (req: AuthenticatedRequest, res: Response) => {
    const { group, key, name_en, name_bn, recommends_lining, sort_order, active } = req.body || {};
    if (!VALID_ATTR_GROUPS.includes(group)) {
      return res.status(400).json({ error: 'Invalid attribute group' });
    }
    if (!name_en || !String(name_en).trim()) {
      return res.status(400).json({ error: 'Option English name is required' });
    }

    const cleanNameEn = String(name_en).trim();
    const cleanNameBn = name_bn && String(name_bn).trim() ? String(name_bn).trim() : cleanNameEn;
    const rawKey =
      key && String(key).trim()
        ? group === 'design_type'
          ? slugify(String(key), '_')
          : String(key).trim()
        : group === 'design_type'
        ? slugify(cleanNameEn, '_')
        : cleanNameEn;

    let created: ProductLibraryAttribute | null = null;
    let duplicateError = false;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const exists = libs.attributes.some(
        (a: ProductLibraryAttribute) =>
          a.group === group &&
          (a.key.toLowerCase() === rawKey.toLowerCase() || a.name_en.toLowerCase() === cleanNameEn.toLowerCase())
      );
      if (exists) {
        duplicateError = true;
        return;
      }

      const groupCount = libs.attributes.filter((a: ProductLibraryAttribute) => a.group === group).length;
      created = {
        id: `attr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        group,
        key: rawKey,
        name_en: cleanNameEn,
        name_bn: cleanNameBn,
        ...(group === 'fabric_opacity' ? { recommends_lining: Boolean(recommends_lining) } : {}),
        sort_order: Number(sort_order) || groupCount + 1,
        active: active !== false
      };
      libs.attributes.push(created);
    });

    if (duplicateError) {
      return res.status(409).json({ error: 'An option with this name or key already exists in this list' });
    }

    res.status(201).json({
      success: true,
      attribute: created,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.put(
  '/attributes/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'edit'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    let updated: ProductLibraryAttribute | null = null;
    let duplicateError = false;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const item = libs.attributes.find((a: ProductLibraryAttribute) => a.id === id);
      if (!item) return;

      const oldKey = item.key;
      const oldNameEn = item.name_en;

      const nextNameEn = payload.name_en !== undefined && String(payload.name_en).trim() ? String(payload.name_en).trim() : item.name_en;
      const nextKey =
        payload.key !== undefined && String(payload.key).trim()
          ? item.group === 'design_type'
            ? slugify(String(payload.key), '_')
            : String(payload.key).trim()
          : item.group !== 'design_type' && payload.name_en !== undefined && String(payload.name_en).trim()
          ? nextNameEn
          : item.key;

      const collision = libs.attributes.some(
        (a: ProductLibraryAttribute) =>
          a.id !== id &&
          a.group === item.group &&
          (a.key.toLowerCase() === nextKey.toLowerCase() || a.name_en.toLowerCase() === nextNameEn.toLowerCase())
      );
      if (collision) {
        duplicateError = true;
        return;
      }

      item.name_en = nextNameEn;
      item.key = nextKey;
      if (payload.name_bn !== undefined && String(payload.name_bn).trim()) item.name_bn = String(payload.name_bn).trim();
      if (item.group === 'fabric_opacity' && payload.recommends_lining !== undefined) {
        item.recommends_lining = Boolean(payload.recommends_lining);
      }
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (payload.active !== undefined) item.active = Boolean(payload.active);

      if (payload.propagate !== false) {
        const fabrics = Array.isArray(data.fabrics_catalog) ? data.fabrics_catalog : [];
        if (item.group === 'fabric_pattern') {
          fabrics.forEach((f: any) => {
            if (f.pattern === oldKey || f.pattern === oldNameEn) {
              f.pattern = item.key;
              f.patternBn = item.name_bn;
            }
          });
        } else if (item.group === 'fabric_season') {
          fabrics.forEach((f: any) => {
            if (f.season === oldKey || f.season === oldNameEn) {
              f.season = item.key;
              f.seasonBn = item.name_bn;
            }
          });
        } else if (item.group === 'fabric_opacity') {
          fabrics.forEach((f: any) => {
            if (f.opacity === oldKey || f.opacity === oldNameEn) {
              f.opacity = item.key;
            }
          });
        } else if (item.group === 'design_type' && oldKey !== item.key) {
          (libs.design_templates || []).forEach((d: any) => {
            if (d.type === oldKey) d.type = item.key;
          });
          syncCustomizationGroupsFromLibraries(data);
        } else if (item.group === 'color_family') {
          (libs.colors || []).forEach((c: any) => {
            if (c.family === oldKey || c.family === oldNameEn) {
              c.family = item.key;
            }
          });
        }
      }

      updated = item;
    });

    if (duplicateError) return res.status(409).json({ error: 'Another option with this name or key already exists' });
    if (!updated) return res.status(404).json({ error: 'Attribute option not found' });
    res.json({
      success: true,
      attribute: updated,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.delete(
  '/attributes/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const reassignTo = String(req.body?.reassignTo ?? req.query?.reassignTo ?? '').trim();
    let removed = false;
    let errorMsg: string | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const target = libs.attributes.find((a: ProductLibraryAttribute) => a.id === id);
      if (!target) return;

      if (reassignTo && reassignTo !== '__keep__') {
        const replacement = libs.attributes.find(
          (a: ProductLibraryAttribute) =>
            a.id !== id && a.group === target.group && (a.id === reassignTo || a.key === reassignTo || a.name_en === reassignTo)
        );
        if (!replacement) {
          errorMsg = 'Selected fallback option not found';
          return;
        }

        const fabrics = Array.isArray(data.fabrics_catalog) ? data.fabrics_catalog : [];
        if (target.group === 'fabric_pattern') {
          fabrics.forEach((f: any) => {
            if (f.pattern === target.key || f.pattern === target.name_en) {
              f.pattern = replacement.key;
              f.patternBn = replacement.name_bn;
            }
          });
        } else if (target.group === 'fabric_season') {
          fabrics.forEach((f: any) => {
            if (f.season === target.key || f.season === target.name_en) {
              f.season = replacement.key;
              f.seasonBn = replacement.name_bn;
            }
          });
        } else if (target.group === 'fabric_opacity') {
          fabrics.forEach((f: any) => {
            if (f.opacity === target.key || f.opacity === target.name_en) {
              f.opacity = replacement.key;
            }
          });
        } else if (target.group === 'design_type') {
          (libs.design_templates || []).forEach((d: any) => {
            if (d.type === target.key) d.type = replacement.key;
          });
          syncCustomizationGroupsFromLibraries(data);
        } else if (target.group === 'color_family') {
          (libs.colors || []).forEach((c: any) => {
            if (c.family === target.key || c.family === target.name_en) {
              c.family = replacement.key;
            }
          });
        }
      }

      libs.attributes = libs.attributes.filter((a: ProductLibraryAttribute) => a.id !== id);
      removed = true;
    });

    if (errorMsg) return res.status(400).json({ error: errorMsg });
    if (!removed) return res.status(404).json({ error: 'Attribute option not found' });
    res.json({
      success: true,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

// ==========================================
// SIZES CRUD
// ==========================================
productLibrariesRouter.post(
  '/sizes',
  requireAnyPermission(['catalog', 'readyMade'], 'create'),
  (req: AuthenticatedRequest, res: Response) => {
    const { code, label_en, label_bn, group, default_measurements, sort_order, active } = req.body || {};
    if (!code || !String(code).trim()) {
      return res.status(400).json({ error: 'Size code is required (e.g., M, XL, 42)' });
    }
    const cleanCode = String(code).trim();
    const validGroup = ['adult', 'kids', 'numeric', 'custom'].includes(group) ? group : 'custom';

    let created: ProductLibrarySize | null = null;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      created = {
        id: `size-${Date.now().toString(36)}`,
        code: cleanCode,
        label_en: label_en && String(label_en).trim() ? String(label_en).trim() : cleanCode,
        label_bn: label_bn && String(label_bn).trim() ? String(label_bn).trim() : cleanCode,
        group: validGroup,
        default_measurements: default_measurements && typeof default_measurements === 'object' ? default_measurements : {},
        sort_order: Number(sort_order) || libs.sizes.length + 1,
        active: active !== false
      };
      libs.sizes.push(created);
    });

    res.status(201).json({
      success: true,
      size: created,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.put(
  '/sizes/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'edit'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    let updated: ProductLibrarySize | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const item = libs.sizes.find((s: ProductLibrarySize) => s.id === id);
      if (!item) return;
      if (payload.code !== undefined && String(payload.code).trim()) item.code = String(payload.code).trim();
      if (payload.label_en !== undefined && String(payload.label_en).trim()) item.label_en = String(payload.label_en).trim();
      if (payload.label_bn !== undefined && String(payload.label_bn).trim()) item.label_bn = String(payload.label_bn).trim();
      if (payload.group !== undefined && ['adult', 'kids', 'numeric', 'custom'].includes(payload.group)) {
        item.group = payload.group;
      }
      if (payload.default_measurements !== undefined && typeof payload.default_measurements === 'object') {
        item.default_measurements = payload.default_measurements;
      }
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (payload.active !== undefined) item.active = Boolean(payload.active);
      updated = item;
    });

    if (!updated) return res.status(404).json({ error: 'Size not found' });
    res.json({
      success: true,
      size: updated,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.delete(
  '/sizes/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const before = libs.sizes.length;
      libs.sizes = libs.sizes.filter((s: ProductLibrarySize) => s.id !== id);
      removed = libs.sizes.length < before;
    });
    if (!removed) return res.status(404).json({ error: 'Size not found' });
    res.json({
      success: true,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

// ==========================================
// COLORS CRUD
// ==========================================
productLibrariesRouter.post(
  '/colors',
  requireAnyPermission(['catalog', 'readyMade'], 'create'),
  (req: AuthenticatedRequest, res: Response) => {
    const { name_en, name_bn, hex, family, sort_order, active } = req.body || {};
    if (!name_en || !String(name_en).trim()) {
      return res.status(400).json({ error: 'Color name is required' });
    }
    const cleanName = String(name_en).trim();
    const cleanHex = /^#[0-9a-fA-F]{6}$/.test(String(hex || '').trim()) ? String(hex).trim().toUpperCase() : '#1E293B';

    let created: ProductLibraryColor | null = null;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      created = {
        id: `clr-${Date.now().toString(36)}`,
        name_en: cleanName,
        name_bn: name_bn && String(name_bn).trim() ? String(name_bn).trim() : cleanName,
        hex: cleanHex,
        family: family && String(family).trim() ? String(family).trim() : 'Custom',
        sort_order: Number(sort_order) || libs.colors.length + 1,
        active: active !== false
      };
      libs.colors.push(created);
    });

    res.status(201).json({
      success: true,
      color: created,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.put(
  '/colors/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'edit'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    let updated: ProductLibraryColor | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const item = libs.colors.find((c: ProductLibraryColor) => c.id === id);
      if (!item) return;
      if (payload.name_en !== undefined && String(payload.name_en).trim()) item.name_en = String(payload.name_en).trim();
      if (payload.name_bn !== undefined && String(payload.name_bn).trim()) item.name_bn = String(payload.name_bn).trim();
      if (payload.hex !== undefined && /^#[0-9a-fA-F]{6}$/.test(String(payload.hex).trim())) {
        item.hex = String(payload.hex).trim().toUpperCase();
      }
      if (payload.family !== undefined && String(payload.family).trim()) item.family = String(payload.family).trim();
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (payload.active !== undefined) item.active = Boolean(payload.active);
      updated = item;
    });

    if (!updated) return res.status(404).json({ error: 'Color not found' });
    res.json({
      success: true,
      color: updated,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.delete(
  '/colors/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const before = libs.colors.length;
      libs.colors = libs.colors.filter((c: ProductLibraryColor) => c.id !== id);
      removed = libs.colors.length < before;
    });
    if (!removed) return res.status(404).json({ error: 'Color not found' });
    res.json({
      success: true,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

// ==========================================
// DESIGN / CUSTOMIZATION TEMPLATES CRUD
// ==========================================
productLibrariesRouter.post(
  '/designs',
  requireAnyPermission(['catalog', 'readyMade'], 'create'),
  (req: AuthenticatedRequest, res: Response) => {
    const { name_en, name_bn, scope, type, required, sort_order, options } = req.body || {};
    if (!name_en || !String(name_en).trim()) {
      return res.status(400).json({ error: 'Design group name is required' });
    }
    const cleanName = String(name_en).trim();
    const validScope = ['all', 'ready_made', 'bespoke'].includes(scope) ? scope : 'all';

    let created: ProductLibraryDesignTemplate | null = null;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const id = `des-${Date.now().toString(36)}`;
      created = {
        id,
        name_en: cleanName,
        name_bn: name_bn && String(name_bn).trim() ? String(name_bn).trim() : cleanName,
        scope: validScope,
        type: type && String(type).trim() ? String(type).trim() : 'collar_style',
        required: Boolean(required),
        sort_order: Number(sort_order) || libs.design_templates.length + 1,
        options: Array.isArray(options)
          ? options
              .filter((o: any) => o && String(o.label_en || '').trim())
              .map((o: any, idx: number) => ({
                id: o.id || `opt-${Date.now().toString(36)}-${idx}`,
                label_en: String(o.label_en).trim(),
                label_bn: o.label_bn && String(o.label_bn).trim() ? String(o.label_bn).trim() : String(o.label_en).trim(),
                price_adjustment: Math.max(0, Number(o.price_adjustment) || 0),
                image_url: o.image_url ? String(o.image_url).trim() : undefined,
                is_default: Boolean(o.is_default),
                active: o.active !== false
              }))
          : []
      };
      libs.design_templates.push(created);
      syncCustomizationGroupsFromLibraries(data);
    });

    res.status(201).json({
      success: true,
      design: created,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.put(
  '/designs/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'edit'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    let updated: ProductLibraryDesignTemplate | null = null;

    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const item = libs.design_templates.find((d: ProductLibraryDesignTemplate) => d.id === id);
      if (!item) return;
      if (payload.name_en !== undefined && String(payload.name_en).trim()) item.name_en = String(payload.name_en).trim();
      if (payload.name_bn !== undefined && String(payload.name_bn).trim()) item.name_bn = String(payload.name_bn).trim();
      if (payload.scope !== undefined && ['all', 'ready_made', 'bespoke'].includes(payload.scope)) {
        item.scope = payload.scope;
      }
      if (payload.type !== undefined && String(payload.type).trim()) item.type = String(payload.type).trim();
      if (payload.required !== undefined) item.required = Boolean(payload.required);
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (Array.isArray(payload.options)) {
        item.options = payload.options
          .filter((o: any) => o && String(o.label_en || '').trim())
          .map((o: any, idx: number) => ({
            id: o.id || `opt-${Date.now().toString(36)}-${idx}`,
            label_en: String(o.label_en).trim(),
            label_bn: o.label_bn && String(o.label_bn).trim() ? String(o.label_bn).trim() : String(o.label_en).trim(),
            price_adjustment: Math.max(0, Number(o.price_adjustment) || 0),
            image_url: o.image_url ? String(o.image_url).trim() : undefined,
            is_default: Boolean(o.is_default),
            active: o.active !== false
          }));
      }
      updated = item;
      syncCustomizationGroupsFromLibraries(data);
    });

    if (!updated) return res.status(404).json({ error: 'Design template not found' });
    res.json({
      success: true,
      design: updated,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

productLibrariesRouter.delete(
  '/designs/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const before = libs.design_templates.length;
      libs.design_templates = libs.design_templates.filter((d: ProductLibraryDesignTemplate) => d.id !== id);
      removed = libs.design_templates.length < before;
      if (removed) {
        if (Array.isArray(data.ready_made_products)) {
          data.ready_made_products.forEach((p: any) => {
            if (Array.isArray(p.customization_group_ids)) {
              p.customization_group_ids = p.customization_group_ids.filter((gid: string) => gid !== id);
            }
          });
        }
        syncCustomizationGroupsFromLibraries(data);
      }
    });
    if (!removed) return res.status(404).json({ error: 'Design template not found' });
    res.json({
      success: true,
      libraries: db.getProductLibraries(),
      usage: computeLibraryUsage(db.getData())
    });
  }
);

