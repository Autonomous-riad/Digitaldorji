import { Router, Response } from 'express';
import { db } from '../../db';
import { AuthenticatedRequest } from '../../auth';
import { requirePermission } from '../../lib/permissions';
import { broadcastServerNotification } from '../realtime';
import { syncMeasurementPromptsToFields } from '../../../src/utils/measurementPromptSync';
import { computeFabricCostFields } from '../../lib/costAccounting';
import { generateId } from '../../lib/security';
import { appendAuditLog } from '../../lib/audit';

export function registerAdminCatalogRoutes(adminRouter: Router) {
  // GET /api/admin/catalog - Dynamic Garments & Fabrics catalog
  adminRouter.get('/catalog', requirePermission('catalog', 'view'), (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      garments: db.getGarmentsCatalog(),
      fabrics: db.getFabricsCatalog(),
    });
  });

  // POST /api/admin/catalog/garments - Create new bespoke garment style
  adminRouter.post('/catalog/garments', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
    const {
      nameEn,
      nameBn,
      descriptionEn,
      descriptionBn,
      categoryEn,
      categoryBn,
      gender,
      basePrice,
      recommendedFabricGaz,
      standardDays,
      expressDays,
      expressPriceExtra,
      image,
      galleryImages,
      availableSizes,
      availableColors,
      popular,
      active,
      measurementSchema,
      measurementFields,
      customizationGroups,
      tags,
    } = req.body;

    if (!nameEn || !String(nameEn).trim()) {
      return res.status(400).json({ error: 'Garment English name is required' });
    }

    const priceNum = Number(basePrice);
    const gazNum = Number(recommendedFabricGaz ?? 2.5);
    const daysNum = Number(standardDays ?? 5);

    if (isNaN(priceNum) || priceNum < 0) {
      return res.status(400).json({ error: 'Base price must be a positive number' });
    }
    if (isNaN(gazNum) || gazNum < 0) {
      return res.status(400).json({ error: 'Recommended fabric gaz must be a positive number' });
    }
    if (isNaN(daysNum) || daysNum < 1) {
      return res.status(400).json({ error: 'Standard days must be at least 1' });
    }

    const cleanNameEn = String(nameEn).trim();
    const defaultPrompts = ['Chest / বুকে', 'Waist / কোমর', 'Length / দৈর্ঘ্য', 'Shoulder / কাঁধ', 'Sleeve / হাতা'];
    const promptsToSync = Array.isArray(measurementSchema)
      ? measurementSchema.map((s: any) => String(s || '').trim()).filter(Boolean)
      : defaultPrompts;
    const syncedMeasurements = syncMeasurementPromptsToFields(
      promptsToSync,
      Array.isArray(measurementFields) ? measurementFields : undefined,
      req.body?.measurement_schema
    );

    const newGarment = {
      id: generateId('g'),
      nameEn: cleanNameEn,
      nameBn: nameBn && String(nameBn).trim() ? String(nameBn).trim() : cleanNameEn,
      descriptionEn: descriptionEn ? String(descriptionEn).trim() : '',
      descriptionBn: descriptionBn ? String(descriptionBn).trim() : '',
      categoryEn: categoryEn || 'Traditional',
      categoryBn: categoryBn || categoryEn || 'ঐতিহ্যবাহী',
      gender: gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men',
      basePrice: priceNum,
      recommendedFabricGaz: gazNum,
      standardDays: daysNum,
      expressDays: Number(expressDays) || Math.max(2, daysNum - 2),
      expressPriceExtra: Number(expressPriceExtra) || 500,
      image: image && String(image).trim() ? String(image).trim() : '/images/garments/panjabi-kurta.jpg',
      galleryImages: Array.isArray(galleryImages) ? galleryImages.filter((u: any) => typeof u === 'string' && u.trim()) : [],
      availableSizes: Array.isArray(availableSizes) ? availableSizes : [],
      availableColors: Array.isArray(availableColors) ? availableColors : [],
      popular: popular !== false,
      active: active !== false,
      measurementSchema: syncedMeasurements.measurementSchema,
      measurementFields: syncedMeasurements.measurementFields,
      measurement_schema: syncedMeasurements.measurement_schema,
      customizationGroups: Array.isArray(customizationGroups) ? customizationGroups : [],
      tags: Array.isArray(tags) ? tags : [],
    };

    db.mutate((data) => {
      if (!Array.isArray(data.garments_catalog)) data.garments_catalog = [];
      data.garments_catalog.unshift(newGarment);
      appendAuditLog(data, {
        category: 'catalog',
        action: 'garment_created',
        targetId: newGarment.id,
        targetLabel: newGarment.nameEn,
        summary: `Created tailoring garment "${newGarment.nameEn}" (৳${newGarment.basePrice})`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        after: { nameEn: newGarment.nameEn, basePrice: newGarment.basePrice, active: newGarment.active },
      });
    });

    res.status(201).json({ message: 'Garment style created successfully', garment: newGarment });
  });

  // PUT /api/admin/catalog/garments/:id - Update dynamic garment catalog item
  adminRouter.put('/catalog/garments/:id', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const {
      nameEn,
      nameBn,
      descriptionEn,
      descriptionBn,
      categoryEn,
      categoryBn,
      gender,
      basePrice,
      standardDays,
      expressDays,
      expressPriceExtra,
      recommendedFabricGaz,
      popular,
      active,
      image,
      galleryImages,
      availableSizes,
      availableColors,
      customizationGroups,
      measurementSchema,
      measurementFields,
      tags,
    } = req.body;

    if (basePrice !== undefined && (isNaN(Number(basePrice)) || Number(basePrice) < 0)) {
      return res.status(400).json({ error: 'Base price must be a positive number' });
    }
    if (standardDays !== undefined && (isNaN(Number(standardDays)) || Number(standardDays) < 1)) {
      return res.status(400).json({ error: 'Standard days must be at least 1' });
    }
    if (recommendedFabricGaz !== undefined && (isNaN(Number(recommendedFabricGaz)) || Number(recommendedFabricGaz) < 0)) {
      return res.status(400).json({ error: 'Recommended fabric gaz must be a positive number' });
    }

    let updatedGarment: any = null;
    db.mutate((data) => {
      const list = data.garments_catalog || [];
      const item = list.find((g) => g.id === id);
      if (item) {
        const beforeSnap = {
          nameEn: item.nameEn,
          basePrice: item.basePrice,
          standardDays: item.standardDays,
          active: item.active,
        };
        if (nameEn !== undefined && String(nameEn).trim()) item.nameEn = String(nameEn).trim();
        if (nameBn !== undefined && String(nameBn).trim()) item.nameBn = String(nameBn).trim();
        if (descriptionEn !== undefined) item.descriptionEn = String(descriptionEn).trim();
        if (descriptionBn !== undefined) item.descriptionBn = String(descriptionBn).trim();
        if (categoryEn !== undefined && String(categoryEn).trim()) item.categoryEn = String(categoryEn).trim();
        if (categoryBn !== undefined && String(categoryBn).trim()) item.categoryBn = String(categoryBn).trim();
        if (gender !== undefined) item.gender = gender === 'women' ? 'women' : gender === 'kids' ? 'kids' : 'men';
        if (basePrice !== undefined) item.basePrice = Number(basePrice);
        if (standardDays !== undefined) item.standardDays = Number(standardDays);
        if (expressDays !== undefined) item.expressDays = Math.max(1, Number(expressDays));
        if (expressPriceExtra !== undefined) item.expressPriceExtra = Math.max(0, Number(expressPriceExtra));
        if (recommendedFabricGaz !== undefined) item.recommendedFabricGaz = Number(recommendedFabricGaz);
        if (popular !== undefined) item.popular = Boolean(popular);
        if (active !== undefined) item.active = Boolean(active);
        if (image !== undefined && typeof image === 'string' && image.trim()) item.image = image.trim();
        if (galleryImages !== undefined && Array.isArray(galleryImages)) {
          item.galleryImages = galleryImages.filter((u: any) => typeof u === 'string' && u.trim());
        }
        if (availableSizes !== undefined && Array.isArray(availableSizes)) item.availableSizes = availableSizes;
        if (availableColors !== undefined && Array.isArray(availableColors)) item.availableColors = availableColors;
        if (customizationGroups !== undefined && Array.isArray(customizationGroups)) item.customizationGroups = customizationGroups;
        if (Array.isArray(measurementSchema)) {
          const synced = syncMeasurementPromptsToFields(
            measurementSchema,
            Array.isArray(measurementFields) ? measurementFields : item.measurementFields,
            req.body?.measurement_schema ?? item.measurement_schema
          );
          item.measurementSchema = synced.measurementSchema;
          item.measurementFields = synced.measurementFields;
          item.measurement_schema = synced.measurement_schema;
        } else {
          if (measurementFields !== undefined && Array.isArray(measurementFields)) item.measurementFields = measurementFields;
          if (req.body?.measurement_schema !== undefined && req.body.measurement_schema) {
            item.measurement_schema = req.body.measurement_schema;
          }
        }
        if (tags !== undefined && Array.isArray(tags)) item.tags = tags;
        updatedGarment = item;
        appendAuditLog(data, {
          category: 'catalog',
          action: 'garment_updated',
          targetId: item.id,
          targetLabel: item.nameEn,
          summary: `Updated tailoring garment "${item.nameEn}"`,
          actorId: req.user?.id,
          actorName: req.user?.name || req.user?.email || 'Admin',
          actorRole: req.user?.role,
          before: beforeSnap,
          after: {
            nameEn: item.nameEn,
            basePrice: item.basePrice,
            standardDays: item.standardDays,
            active: item.active,
          },
        });
      }
    });

    if (!updatedGarment) {
      return res.status(404).json({ error: 'Garment style not found' });
    }

    res.json({ message: 'Garment updated successfully', garment: updatedGarment });
  });

  // DELETE /api/admin/catalog/garments/:id - Remove bespoke garment style
  adminRouter.delete('/catalog/garments/:id', requirePermission('catalog', 'delete'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const target = (data.garments_catalog || []).find((g: any) => g.id === id);
      if (!target) return;
      data.garments_catalog = (data.garments_catalog || []).filter((g: any) => g.id !== id);
      removed = true;
      appendAuditLog(data, {
        category: 'catalog',
        action: 'garment_deleted',
        targetId: id,
        targetLabel: target.nameEn || id,
        summary: `Deleted tailoring garment "${target.nameEn || id}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        before: { nameEn: target.nameEn, basePrice: target.basePrice },
      });
    });
    if (!removed) {
      return res.status(404).json({ error: 'Garment style not found' });
    }
    res.json({ message: 'Garment style removed from catalog' });
  });

  // POST /api/admin/catalog/garments/:id/duplicate - Clone bespoke garment style
  adminRouter.post('/catalog/garments/:id/duplicate', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let cloned: any = null;
    db.mutate((data) => {
      const list = data.garments_catalog || [];
      const source = list.find((g: any) => g.id === id);
      if (!source) return;
      cloned = {
        ...JSON.parse(JSON.stringify(source)),
        id: generateId('g'),
        nameEn: `${source.nameEn} (Copy)`,
        nameBn: `${source.nameBn || source.nameEn} (কপি)`,
        active: false,
      };
      list.unshift(cloned);
      appendAuditLog(data, {
        category: 'catalog',
        action: 'garment_duplicated',
        targetId: cloned.id,
        targetLabel: cloned.nameEn,
        summary: `Duplicated garment "${source.nameEn}" → "${cloned.nameEn}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        after: { id: cloned.id, nameEn: cloned.nameEn, sourceId: id },
      });
    });
    if (!cloned) {
      return res.status(404).json({ error: 'Garment style not found' });
    }
    res.status(201).json({ message: 'Garment duplicated successfully', garment: cloned });
  });

  // PUT /api/admin/catalog/garments/:garmentId/options/:optionId/image - Update customization option picture
  adminRouter.put('/catalog/garments/:garmentId/options/:optionId/image', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const { garmentId, optionId } = req.params;
    const { image } = req.body;

    let found = false;
    let updatedOption: any = null;
    let updatedGarment: any = null;

    db.mutate((data) => {
      const list = data.garments_catalog || [];
      const garment = list.find((g) => g.id === garmentId);
      if (garment && garment.customizationGroups) {
        for (const group of garment.customizationGroups) {
          const opt = group.options.find((o: any) => o.id === optionId);
          if (opt) {
            opt.image = image && typeof image === 'string' && image.trim() ? image.trim() : null;
            updatedOption = opt;
            updatedGarment = garment;
            found = true;
            break;
          }
        }
      }
    });

    if (!found) {
      return res.status(404).json({ error: 'Garment or customization option not found' });
    }

    broadcastServerNotification({
      type: 'catalog_updated',
      titleEn: 'Style Option Picture Updated',
      titleBn: 'কাস্টমাইজেশন অপশনের ছবি আপডেট',
      messageEn: `Picture for ${updatedOption.labelEn || optionId} updated by admin`,
      messageBn: `অ্যাডমিন দ্বারা ${updatedOption.labelBn || optionId}-এর ছবি পরিবর্তন করা হয়েছে`,
      data: { garmentId, optionId, image: updatedOption.image },
    });

    res.json({
      message: 'Customization option picture updated successfully',
      option: updatedOption,
      garment: updatedGarment,
    });
  });

  // POST /api/admin/catalog/fabrics - Create new fabric in catalog
  adminRouter.post('/catalog/fabrics', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
    const payload = req.body || {};
    if (!payload.nameEn || payload.pricePerGaz === undefined) {
      return res.status(400).json({ error: 'Fabric English name and pricePerGaz are required' });
    }
    const parsedPrice = Number(payload.pricePerGaz);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ error: 'Price per gaz must be a non-negative number' });
    }
    const pricePerGaz = parsedPrice;
    const parsedStock = payload.stockGaz !== undefined ? Number(payload.stockGaz) : 60;
    if (isNaN(parsedStock) || parsedStock < 0) {
      return res.status(400).json({ error: 'Stock Gaz must be a non-negative number' });
    }
    const stockGaz = Number(parsedStock.toFixed(2));
    if (stockGaz <= 0 && payload.inStock === true) {
      return res.status(400).json({ error: 'Cannot mark a fabric In Stock when yardage is 0 Gaz. Restock yardage first.' });
    }
    const lowStockThresholdGaz = payload.lowStockThresholdGaz !== undefined ? Math.max(0, Number(payload.lowStockThresholdGaz)) : 15;
    const id = payload.id || generateId('fab');
    const sku = payload.sku || `FAB-${Math.floor(100 + Math.random() * 900)}`;
    const normalizedGender =
      payload.gender === 'women' || payload.gender === 'kids' ? payload.gender : 'men';

    const fabricCostValidation = computeFabricCostFields(payload);
    if (!fabricCostValidation.ok) {
      return res.status(400).json({ error: fabricCostValidation.error });
    }

    const newFabric = {
      id,
      sku,
      nameEn: String(payload.nameEn).trim(),
      nameBn: String(payload.nameBn || payload.nameEn).trim(),
      gender: normalizedGender,
      materialComposition: payload.materialComposition || '100% Premium Woven Fabric',
      materialCategory: payload.materialCategory || 'cotton',
      pattern: payload.pattern || 'Solid',
      patternBn: payload.patternBn || 'এক রঙা সলিড',
      colorName: payload.colorName || 'Classic White',
      colorNameBn: payload.colorNameBn || payload.colorName || 'ক্লাসিক সাদা',
      colorHex: payload.colorHex || '#E2E8F0',
      pricePerGaz,
      pricePerMeter: Math.round(pricePerGaz * 1.0936),
      ...fabricCostValidation.fields,
      weightGsm: Number(payload.weightGsm) || 140,
      yarnCount: payload.yarnCount || '60s Compact Yarn',
      season: payload.season || 'All-Season',
      seasonBn: payload.seasonBn || 'সব ঋতুর উপযোগী',
      opacity: payload.opacity || 'Opaque (No lining needed)',
      tactileRating: Number(payload.tactileRating) || 4.8,
      drapeRating: Number(payload.drapeRating) || 4.5,
      image: payload.image || '/images/fabrics/giza-egyptian-cotton.jpg',
      swatchImage: payload.swatchImage || payload.image || '/images/fabrics/giza-egyptian-cotton.jpg',
      descriptionEn: payload.descriptionEn || 'Premium bespoke fabric curated by Digital Dorji Atelier.',
      descriptionBn: payload.descriptionBn || 'ডিজিটাল দর্জি ওয়ার্কশপের প্রিমিয়াম মানের কাপড়।',
      washCareEn: payload.washCareEn || 'Gentle machine wash cool, warm steam iron.',
      washCareBn: payload.washCareBn || 'হালকা ঠান্ডা পানিতে ধৌত করুন এবং স্টিম আয়রন করুন।',
      suitableGarmentIds: Array.isArray(payload.suitableGarmentIds)
        ? payload.suitableGarmentIds
        : ['men-formal-shirt', 'men-panjabi-kurta', 'women-three-piece'],
      stockGaz,
      lowStockThresholdGaz,
      inStock: stockGaz > 0 && payload.inStock !== false,
      featured: Boolean(payload.featured),
      tags: Array.isArray(payload.tags) ? payload.tags : ['Bespoke Fabric', 'Atelier Selection'],
    };

    db.mutate((data) => {
      if (!data.fabrics_catalog) data.fabrics_catalog = [];
      data.fabrics_catalog.unshift(newFabric);
      appendAuditLog(data, {
        category: 'catalog',
        action: 'fabric_created',
        targetId: newFabric.id,
        targetLabel: newFabric.nameEn,
        summary: `Added fabric "${newFabric.nameEn}" (৳${newFabric.pricePerGaz}/gaz, ${newFabric.stockGaz} gaz)`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        after: { nameEn: newFabric.nameEn, pricePerGaz: newFabric.pricePerGaz, stockGaz: newFabric.stockGaz },
      });
    });

    res.status(201).json({ message: 'Fabric added to catalog', fabric: newFabric });
  });

  // PUT /api/admin/catalog/fabrics/:id - Update dynamic fabric catalog item & yardage stock
  adminRouter.put('/catalog/fabrics/:id', requirePermission('catalog', 'edit'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    const payload = req.body || {};
    const {
      pricePerGaz,
      stockGaz,
      lowStockThresholdGaz,
      inStock,
      featured,
      image,
      swatchImage,
      nameEn,
      nameBn,
      gender,
      sku,
      materialComposition,
      colorName,
      colorNameBn,
      colorHex,
      materialCategory,
      pattern,
      patternBn,
      weightGsm,
      yarnCount,
      season,
      seasonBn,
      opacity,
      descriptionEn,
      descriptionBn,
      washCareEn,
      washCareBn,
      suitableGarmentIds,
      tags,
    } = payload;

    if (gender !== undefined && gender !== 'men' && gender !== 'women' && gender !== 'kids') {
      return res.status(400).json({ error: 'Invalid fabric audience. Must be men, women, or kids' });
    }

    if (pricePerGaz !== undefined && (isNaN(Number(pricePerGaz)) || Number(pricePerGaz) < 0)) {
      return res.status(400).json({ error: 'Price per gaz must be a positive number' });
    }
    if (stockGaz !== undefined && (isNaN(Number(stockGaz)) || Number(stockGaz) < 0)) {
      return res.status(400).json({ error: 'Stock Gaz must be a non-negative number' });
    }

    const existingFabricForCost = (db.getFabricsCatalog() || []).find((f: any) => f.id === id);
    const fabricCostValidation = computeFabricCostFields(payload, existingFabricForCost);
    if (!fabricCostValidation.ok) {
      return res.status(400).json({ error: fabricCostValidation.error });
    }

    let updatedFabric: any = null;
    let zeroStockError = false;
    db.mutate((data) => {
      const list = data.fabrics_catalog || [];
      const item = list.find((f) => f.id === id);
      if (item) {
        const beforeFab = {
          nameEn: item.nameEn,
          pricePerGaz: item.pricePerGaz,
          stockGaz: item.stockGaz,
          inStock: item.inStock,
        };
        const effectiveGaz =
          stockGaz !== undefined
            ? Number(Number(stockGaz).toFixed(2))
            : typeof item.stockGaz === 'number'
            ? item.stockGaz
            : 0;
        if (inStock === true && effectiveGaz <= 0) {
          zeroStockError = true;
          return;
        }
        if (pricePerGaz !== undefined) {
          item.pricePerGaz = Number(pricePerGaz);
          item.pricePerMeter = Math.round(Number(pricePerGaz) * 1.0936);
        }
        if (stockGaz !== undefined) {
          const prevGaz = typeof item.stockGaz === 'number' ? item.stockGaz : 0;
          const nextGaz = effectiveGaz;
          item.stockGaz = nextGaz;
          if (nextGaz === 0) {
            item.inStock = false;
          } else if (inStock === undefined && prevGaz === 0 && nextGaz > 0) {
            item.inStock = true;
          }
          if (nextGaz !== prevGaz) {
            if (!data.inventory_transactions) data.inventory_transactions = [];
            data.inventory_transactions.unshift({
              id: generateId('inv-fab-adj'),
              variant_id: item.id,
              product_id: item.id,
              sku: item.sku || item.id,
              product_name: `${item.nameEn} (Gaz)`,
              transaction_type: nextGaz > prevGaz ? 'restock' : 'manual_adjustment',
              quantity_change: Number((nextGaz - prevGaz).toFixed(2)),
              previous_stock: prevGaz,
              new_stock: nextGaz,
              reason: 'Product Studio Fabric Stock Update',
              created_at: new Date().toISOString(),
            });
          }
        }
        if (lowStockThresholdGaz !== undefined) item.lowStockThresholdGaz = Math.max(0, Number(lowStockThresholdGaz));
        if (inStock !== undefined) {
          item.inStock = effectiveGaz > 0 && Boolean(inStock);
        }
        if (featured !== undefined) item.featured = Boolean(featured);
        if (image !== undefined && typeof image === 'string' && image.trim()) {
          item.image = image.trim();
          if (!swatchImage) item.swatchImage = item.swatchImage || image.trim();
        }
        if (swatchImage !== undefined && typeof swatchImage === 'string' && swatchImage.trim()) {
          item.swatchImage = swatchImage.trim();
        }
        if (sku !== undefined && typeof sku === 'string' && sku.trim()) item.sku = sku.trim();
        if (nameEn !== undefined && typeof nameEn === 'string' && nameEn.trim()) item.nameEn = nameEn.trim();
        if (nameBn !== undefined && typeof nameBn === 'string' && nameBn.trim()) item.nameBn = nameBn.trim();
        if (gender === 'men' || gender === 'women' || gender === 'kids') item.gender = gender;
        if (materialComposition !== undefined && typeof materialComposition === 'string') item.materialComposition = materialComposition.trim();
        if (colorName !== undefined && typeof colorName === 'string') item.colorName = colorName.trim();
        if (colorNameBn !== undefined && typeof colorNameBn === 'string') item.colorNameBn = colorNameBn.trim();
        if (colorHex !== undefined && typeof colorHex === 'string' && colorHex.trim()) item.colorHex = colorHex.trim();
        if (materialCategory !== undefined && typeof materialCategory === 'string') item.materialCategory = materialCategory.trim();
        if (pattern !== undefined && typeof pattern === 'string') item.pattern = pattern.trim();
        if (patternBn !== undefined && typeof patternBn === 'string') item.patternBn = patternBn.trim();
        if (weightGsm !== undefined && !isNaN(Number(weightGsm))) item.weightGsm = Math.max(0, Number(weightGsm));
        if (yarnCount !== undefined && typeof yarnCount === 'string') item.yarnCount = yarnCount.trim();
        if (season !== undefined && typeof season === 'string') item.season = season.trim();
        if (seasonBn !== undefined && typeof seasonBn === 'string') item.seasonBn = seasonBn.trim();
        if (opacity !== undefined && typeof opacity === 'string') item.opacity = opacity.trim();
        if (descriptionEn !== undefined && typeof descriptionEn === 'string') item.descriptionEn = descriptionEn.trim();
        if (descriptionBn !== undefined && typeof descriptionBn === 'string') item.descriptionBn = descriptionBn.trim();
        if (washCareEn !== undefined && typeof washCareEn === 'string') item.washCareEn = washCareEn.trim();
        if (washCareBn !== undefined && typeof washCareBn === 'string') item.washCareBn = washCareBn.trim();
        if (Array.isArray(suitableGarmentIds)) item.suitableGarmentIds = suitableGarmentIds;
        if (Array.isArray(tags)) item.tags = tags;
        Object.assign(item, fabricCostValidation.fields);
        updatedFabric = item;
        appendAuditLog(data, {
          category: 'catalog',
          action: 'fabric_updated',
          targetId: item.id,
          targetLabel: item.nameEn,
          summary: `Updated fabric "${item.nameEn}"`,
          actorId: req.user?.id,
          actorName: req.user?.name || req.user?.email || 'Admin',
          actorRole: req.user?.role,
          before: beforeFab,
          after: {
            nameEn: item.nameEn,
            pricePerGaz: item.pricePerGaz,
            stockGaz: item.stockGaz,
            inStock: item.inStock,
          },
        });
      }
    });

    if (zeroStockError) {
      return res.status(400).json({ error: 'Cannot mark a fabric In Stock when yardage is 0 Gaz. Restock yardage first.' });
    }
    if (!updatedFabric) {
      return res.status(404).json({ error: 'Fabric not found' });
    }

    res.json({ message: 'Fabric updated successfully', fabric: updatedFabric });
  });

  // POST /api/admin/catalog/fabrics/:id/duplicate - Clone fabric
  adminRouter.post('/catalog/fabrics/:id/duplicate', requirePermission('catalog', 'create'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let cloned: any = null;
    db.mutate((data) => {
      const list = data.fabrics_catalog || [];
      const source = list.find((f: any) => f.id === id);
      if (!source) return;
      cloned = {
        ...JSON.parse(JSON.stringify(source)),
        id: generateId('fab'),
        sku: `${source.sku || 'FAB'}-CPY`,
        nameEn: `${source.nameEn} (Copy)`,
        nameBn: `${source.nameBn || source.nameEn} (কপি)`,
        featured: false,
      };
      list.unshift(cloned);
      appendAuditLog(data, {
        category: 'catalog',
        action: 'fabric_duplicated',
        targetId: cloned.id,
        targetLabel: cloned.nameEn,
        summary: `Duplicated fabric "${source.nameEn}" → "${cloned.nameEn}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        after: { id: cloned.id, nameEn: cloned.nameEn, sourceId: id },
      });
    });
    if (!cloned) {
      return res.status(404).json({ error: 'Fabric not found' });
    }
    res.status(201).json({ message: 'Fabric duplicated successfully', fabric: cloned });
  });

  // DELETE /api/admin/catalog/fabrics/:id - Remove fabric from catalog
  adminRouter.delete('/catalog/fabrics/:id', requirePermission('catalog', 'delete'), (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    let removed = false;
    db.mutate((data) => {
      const target = (data.fabrics_catalog || []).find((f: any) => f.id === id);
      if (!target) return;
      data.fabrics_catalog = (data.fabrics_catalog || []).filter((f: any) => f.id !== id);
      removed = true;
      appendAuditLog(data, {
        category: 'catalog',
        action: 'fabric_deleted',
        targetId: id,
        targetLabel: target.nameEn || id,
        summary: `Deleted fabric "${target.nameEn || id}"`,
        actorId: req.user?.id,
        actorName: req.user?.name || req.user?.email || 'Admin',
        actorRole: req.user?.role,
        before: { nameEn: target.nameEn, pricePerGaz: target.pricePerGaz, stockGaz: target.stockGaz },
      });
    });
    if (!removed) {
      return res.status(404).json({ error: 'Fabric not found' });
    }
    res.json({ message: 'Fabric removed from catalog' });
  });
}
