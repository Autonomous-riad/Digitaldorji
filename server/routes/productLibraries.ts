import { Router, Request, Response } from 'express';
import { db } from '../db';
import { requireAnyPermission } from '../lib/permissions';
import { AuthenticatedRequest } from '../auth';
import { buildDefaultProductLibraries } from '../productLibrariesSeed';
import {
  ProductLibraryCategory,
  ProductLibraryColor,
  ProductLibraryDesignTemplate,
  ProductLibrarySize
} from '../../src/types/productStudio';

export const productLibrariesRouter = Router();

function ensureLibraries(data: any) {
  if (!data.product_libraries) {
    data.product_libraries = buildDefaultProductLibraries();
  }
  return data.product_libraries;
}

function syncReadyMadeCategoriesFromLibraries(data: any) {
  const libs = ensureLibraries(data);
  const rmCats = libs.categories
    .filter((c: ProductLibraryCategory) => c.active !== false && (c.scope === 'ready_made' || c.scope === 'all'))
    .sort((a: ProductLibraryCategory, b: ProductLibraryCategory) => (a.sort_order || 0) - (b.sort_order || 0))
    .map((c: ProductLibraryCategory) => ({
      id: c.id,
      slug: c.slug,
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

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || `item-${Date.now().toString(36)}`;
}

// Public GET /api/catalog/libraries - Used by both Studio and Storefront
productLibrariesRouter.get('/', (_req: Request, res: Response) => {
  res.json({ success: true, libraries: db.getProductLibraries() });
});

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
    const cleanSlug = slug && String(slug).trim() ? slugify(String(slug)) : slugify(cleanNameEn);
    const validScope = ['all', 'ready_made', 'bespoke', 'fabric'].includes(scope) ? scope : 'all';

    let created: ProductLibraryCategory | null = null;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const uniqueSlug = libs.categories.some((c: ProductLibraryCategory) => c.slug === cleanSlug)
        ? `${cleanSlug}-${Date.now().toString(36).slice(-3)}`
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

    res.status(201).json({ success: true, category: created, libraries: db.getProductLibraries() });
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
      if (payload.name_en !== undefined && String(payload.name_en).trim()) item.name_en = String(payload.name_en).trim();
      if (payload.name_bn !== undefined && String(payload.name_bn).trim()) item.name_bn = String(payload.name_bn).trim();
      if (payload.slug !== undefined && String(payload.slug).trim()) item.slug = slugify(String(payload.slug));
      if (payload.scope !== undefined && ['all', 'ready_made', 'bespoke', 'fabric'].includes(payload.scope)) {
        item.scope = payload.scope;
      }
      if (payload.description_en !== undefined) item.description_en = String(payload.description_en).trim();
      if (payload.description_bn !== undefined) item.description_bn = String(payload.description_bn).trim();
      if (payload.icon !== undefined) item.icon = payload.icon ? String(payload.icon).trim() : undefined;
      if (payload.image_url !== undefined) item.image_url = payload.image_url ? String(payload.image_url).trim() : undefined;
      if (payload.sort_order !== undefined) item.sort_order = Number(payload.sort_order) || item.sort_order;
      if (payload.active !== undefined) item.active = Boolean(payload.active);
      updated = item;
      syncReadyMadeCategoriesFromLibraries(data);
    });

    if (!updated) return res.status(404).json({ error: 'Category not found' });
    res.json({ success: true, category: updated, libraries: db.getProductLibraries() });
  }
);

productLibrariesRouter.delete(
  '/categories/:id',
  requireAnyPermission(['catalog', 'readyMade'], 'delete'),
  (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const libs = ensureLibraries(data);
      const before = libs.categories.length;
      libs.categories = libs.categories.filter((c: ProductLibraryCategory) => c.id !== id);
      removed = libs.categories.length < before;
      if (removed) syncReadyMadeCategoriesFromLibraries(data);
    });
    if (!removed) return res.status(404).json({ error: 'Category not found' });
    res.json({ success: true, libraries: db.getProductLibraries() });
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

    res.status(201).json({ success: true, size: created, libraries: db.getProductLibraries() });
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
    res.json({ success: true, size: updated, libraries: db.getProductLibraries() });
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
    res.json({ success: true, libraries: db.getProductLibraries() });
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

    res.status(201).json({ success: true, color: created, libraries: db.getProductLibraries() });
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
    res.json({ success: true, color: updated, libraries: db.getProductLibraries() });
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
    res.json({ success: true, libraries: db.getProductLibraries() });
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

    res.status(201).json({ success: true, design: created, libraries: db.getProductLibraries() });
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
    res.json({ success: true, design: updated, libraries: db.getProductLibraries() });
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
      if (removed) syncCustomizationGroupsFromLibraries(data);
    });
    if (!removed) return res.status(404).json({ error: 'Design template not found' });
    res.json({ success: true, libraries: db.getProductLibraries() });
  }
);
