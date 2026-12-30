import { Router, Response } from 'express';
import { db } from '../../db';
import { AuthenticatedRequest } from '../../auth';
import { requireAnyPermission, requirePermission, hasStaffCapability } from '../../lib/permissions';
import { isDeliveryStaffUser, isWorkshopStaffUser } from '../../../src/utils/permissions';
import { normalizePhoneDigits, generateId } from '../../lib/security';
import { appendAuditLog } from '../../lib/audit';
import { broadcastServerNotification } from '../realtime';
import { createAdminOrderNotification } from '../admin';
import { calculateDeliveryCharge } from '../../../src/config/deliveryFees';
import { canTransitionStage } from '../../../src/utils/orderTransitions';
import {
  resolveCanonicalOrderState,
  applyCanonicalStageFields,
  applyCanonicalPaymentFields,
} from '../../lib/orderIntegrity';
import {
  findDuplicateMeasurementProfile,
  normalizeMeasurementEntries,
} from '../../lib/measurementDedup';

const ALLOWED_BULK_STAGES = new Set([
  'order_placed',
  'pickup_scheduled',
  'deliveryman_enroute_pickup',
  'fabric_received_at_shop',
  'cutting_in_progress',
  'stitching_in_progress',
  'quality_and_ironing',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned',
]);

function mapStageToReadyMadeStatus(stage: string): string {
  switch (stage) {
    case 'order_placed':
    case 'pickup_scheduled':
    case 'deliveryman_enroute_pickup':
    case 'fabric_received_at_shop':
      return 'Confirmed';
    case 'cutting_in_progress':
    case 'stitching_in_progress':
    case 'quality_and_ironing':
      return 'Processing';
    case 'ready':
      return 'Ready';
    case 'out_for_delivery':
      return 'Shipped';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    case 'returned':
      return 'Returned';
    default:
      return 'Confirmed';
  }
}

export function registerAdminOperationsRoutes(adminRouter: Router) {
  /**
   * POST /api/admin/orders/manual
   * Create a Walk-In / Phone / WhatsApp order directly from the Admin Portal.
   * Supports both Custom Tailoring and Ready-Made / Accessories items.
   */
  adminRouter.post(
    '/orders/manual',
    requirePermission('orders', 'create'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body || {};
      const orderMode =
        body.orderMode === 'ready_made' || body.orderType === 'ready_made' ? 'ready_made' : 'bespoke';
      const customerName = String(body.customerName || '').trim();
      const customerPhoneRaw = String(body.customerPhone || '').trim();
      const normalizedDigits = normalizePhoneDigits(customerPhoneRaw);
      const customerPhone = normalizedDigits || customerPhoneRaw;
      const customerEmail = String(body.customerEmail || '').trim().toLowerCase();
      const customerAddress =
        String(body.address ?? body.customerAddress ?? '').trim() || 'Walk-in Shop Counter';
      const rawDeliveryZone = String(body.deliveryZone || '').trim().toLowerCase();
      const deliveryZone: 'chattogram' | 'dhaka' | 'outside' | 'pickup' =
        rawDeliveryZone === 'dhaka' || rawDeliveryZone === 'outside' || rawDeliveryZone === 'pickup' || rawDeliveryZone === 'chattogram'
          ? rawDeliveryZone
          : String(body.district || '').toLowerCase().includes('dhaka')
          ? 'dhaka'
          : String(body.district || '').toLowerCase().includes('chattogram') || String(body.district || '').toLowerCase().includes('chittagong')
          ? 'chattogram'
          : body.district
          ? 'outside'
          : 'chattogram';
      const customerDistrict =
        deliveryZone === 'dhaka'
          ? 'Dhaka'
          : deliveryZone === 'chattogram' || deliveryZone === 'pickup'
          ? 'Chattogram'
          : String(body.district || 'Outside Dhaka & Chattogram').trim();
      const customerArea = String(body.area || (deliveryZone === 'pickup' ? 'Shop Counter' : customerDistrict)).trim();
      const sourceChannel = ['walk_in', 'phone', 'whatsapp'].includes(String(body.sourceChannel || ''))
        ? String(body.sourceChannel)
        : 'walk_in';
      const paymentMethod = String(body.paymentMethod || 'cash').trim().toLowerCase();
      const advancePaidInput = Math.max(0, Number(body.advancePaid) || 0);
      const deliveryFeeOverridden = Boolean(body.deliveryFeeOverridden);
      const deliveryFeeOverrideReason = deliveryFeeOverridden
        ? String(body.deliveryFeeOverrideReason || '').trim().slice(0, 200)
        : '';
      const manualDeliveryChargeInput = Math.max(0, Number(body.deliveryCharge) || 0);
      const discountAmount = Math.max(0, Number(body.discountAmount) || 0);
      const notes = String(body.notes ?? body.tailorNotes ?? '').trim().slice(0, 800);

      const resolveManualDeliveryFee = (orderSubtotal: number, orderType: 'ready_made' | 'tailoring_shop_fabric' | 'tailoring_own_fabric', settings: any) => {
        if (deliveryZone === 'pickup') {
          const calculated = 0;
          const applied = deliveryFeeOverridden ? manualDeliveryChargeInput : 0;
          return { calculatedDeliveryFee: calculated, appliedDeliveryFee: applied };
        }
        const calc = calculateDeliveryCharge({
          district: deliveryZone === 'dhaka' ? 'Dhaka' : deliveryZone === 'chattogram' ? 'Chattogram' : 'Sylhet',
          subtotal: orderSubtotal,
          orderType,
          settings,
        });
        const calculated = calc.deliveryFee;
        const applied = deliveryFeeOverridden ? manualDeliveryChargeInput : calculated;
        return { calculatedDeliveryFee: calculated, appliedDeliveryFee: applied };
      };

      if (customerName.length < 2) {
        return res.status(400).json({ error: 'Customer name is required (at least 2 characters).' });
      }
      const phoneOnlyDigits = customerPhone.replace(/\D/g, '');
      const isValidBdMobile = /^(?:88)?01[3-9]\d{8}$/.test(phoneOnlyDigits);
      if (!phoneOnlyDigits || phoneOnlyDigits.length < 10 || phoneOnlyDigits.length > 15 || (phoneOnlyDigits.startsWith('01') && !isValidBdMobile)) {
        return res.status(400).json({ error: 'A valid customer phone number is required.' });
      }

      const nowIso = new Date().toISOString();
      const actorName = req.user?.name || req.user?.email || 'Admin';

      if (orderMode === 'ready_made') {
        const rawItems = Array.isArray(body.items) ? body.items : [];
        if (rawItems.length === 0) {
          return res.status(400).json({ error: 'Please add at least one ready-made product or accessory.' });
        }

        let createdRmOrder: any = null;
        let validationError = '';

        db.mutate((data) => {
          const products = data.ready_made_products || [];
          const variants = data.product_variants || [];
          const builtItems: any[] = [];
          let subtotal = 0;

          for (const reqItem of rawItems) {
            const product = products.find((p: any) => p.id === reqItem.productId);
            if (!product) {
              validationError = 'Selected ready-made product not found.';
              return;
            }
            const qty = Math.max(1, Math.min(50, Math.round(Number(reqItem.quantity) || 1)));
            const variant =
              variants.find((v: any) => v.id === reqItem.variantId && v.product_id === product.id) ||
              variants.find((v: any) => v.product_id === product.id && v.is_active !== false);

            if (variant && typeof variant.stock_quantity === 'number' && variant.stock_quantity < qty) {
              validationError = `Insufficient stock for ${product.name_en} (${variant.size || 'Standard'}): only ${variant.stock_quantity} left.`;
              return;
            }

            const baseUnit = Number(product.sale_price ?? product.base_price ?? 0);
            const variantAdj = Number(variant?.price_adjustment ?? 0);
            const unitPrice = Math.max(0, baseUnit + variantAdj);
            const lineTotal = unitPrice * qty;
            subtotal += lineTotal;

            if (variant && typeof variant.stock_quantity === 'number') {
              variant.stock_quantity = Math.max(0, variant.stock_quantity - qty);
            }

            const firstImg = (data.product_images || []).find((img: any) => img.product_id === product.id)?.image_url || '';
            builtItems.push({
              id: generateId('rmoi'),
              product_id: product.id,
              variant_id: variant?.id || null,
              product_name_en: product.name_en,
              product_name_bn: product.name_bn || product.name_en,
              product_image: firstImg,
              selected_size: variant?.size || reqItem.size || 'Standard',
              selected_color: variant?.color || reqItem.color || 'Default',
              quantity: qty,
              unit_price: unitPrice,
              line_total: lineTotal,
            });
          }

          const { calculatedDeliveryFee, appliedDeliveryFee } = resolveManualDeliveryFee(
            subtotal,
            'ready_made',
            data.settings
          );
          const total = Math.max(0, subtotal - discountAmount + appliedDeliveryFee);
          const clampedPaid = Math.min(total, advancePaidInput);
          const balanceDue = Math.max(0, total - clampedPaid);
          const paymentStatus: 'paid' | 'advance_paid' | 'cod_pending' | 'pending' =
            clampedPaid >= total && total > 0
              ? 'paid'
              : clampedPaid > 0
              ? 'advance_paid'
              : paymentMethod === 'cod'
              ? 'cod_pending'
              : 'pending';

          const orderNumber = `RM-${new Date().getFullYear().toString().slice(-2)}${String(
            Math.floor(10000 + Math.random() * 90000)
          )}`;
          const newOrder: any = {
            id: generateId('rmo'),
            order_number: orderNumber,
            customer_name: customerName,
            customer_phone: customerPhone,
            customer_email: customerEmail || undefined,
            delivery_address: customerAddress,
            shipping_address: {
              full_name: customerName,
              phone: customerPhone,
              district: customerDistrict,
              division: customerDistrict,
              area: customerArea,
              street: customerAddress,
              streetAddress: customerAddress,
            },
            items: builtItems,
            subtotal,
            discount: discountAmount,
            delivery_charge: appliedDeliveryFee,
            deliveryZone,
            calculatedDeliveryFee,
            deliveryFeeOverridden,
            ...(deliveryFeeOverridden && deliveryFeeOverrideReason
              ? { deliveryFeeOverrideReason }
              : {}),
            total,
            advance_paid: clampedPaid,
            balance_due: balanceDue,
            payment_method: paymentMethod,
            payment_status: paymentStatus,
            order_status: 'Confirmed',
            source_channel: sourceChannel,
            notes,
            created_by_staff: actorName,
            status_history: [
              {
                status: 'Confirmed',
                stage: 'confirmed',
                changedBy: actorName,
                timestamp: nowIso,
                note: `Manual ${sourceChannel.replace('_', ' ')} order created by ${actorName}${
                  deliveryFeeOverridden ? ` (Delivery fee manually overridden: ৳${calculatedDeliveryFee} → ৳${appliedDeliveryFee})` : ''
                }`,
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
          };

          applyCanonicalStageFields(newOrder, true, 'confirmed', data);
          applyCanonicalPaymentFields(
            newOrder,
            true,
            { paymentStatus, paidAmount: clampedPaid, dueAmount: balanceDue },
            data
          );

          if (!Array.isArray(data.ready_made_orders)) data.ready_made_orders = [];
          data.ready_made_orders.unshift(newOrder);
          createdRmOrder = newOrder;

          appendAuditLog(data, {
            category: 'order',
            action: 'manual_order_created',
            targetId: newOrder.id,
            targetLabel: orderNumber,
            orderNumber,
            summary: `Created manual Ready-Made order ${orderNumber} for ${customerName} (৳${total}, Delivery: ৳${appliedDeliveryFee}${deliveryFeeOverridden ? ' [OVERRIDE]' : ''}, Paid: ৳${clampedPaid})`,
            actorId: req.user?.id,
            actorName,
            actorRole: req.user?.role,
            after: {
              stage: 'confirmed',
              paymentStatus,
              total,
              paidAmount: clampedPaid,
              dueAmount: balanceDue,
              deliveryZone,
              deliveryCharge: appliedDeliveryFee,
              calculatedDeliveryFee,
              deliveryFeeOverridden,
            },
          });
        });

        if (validationError) {
          return res.status(400).json({ error: validationError });
        }

        return res.status(201).json({
          success: true,
          order: createdRmOrder,
          orderNumber: createdRmOrder.order_number,
        });
      }

      // BESPOKE CUSTOM TAILORING MANUAL ORDER
      const garmentId = String(body.garmentId || body.garment?.id || '').trim();
      const fabricSource =
        body.fabricSource === 'shop_fabric' || body.orderType === 'fabric_and_tailoring'
          ? 'shop_fabric'
          : 'own_fabric';
      const fabricId = String(body.fabricId || body.fabricDetails?.selectedShopFabricId || '').trim();
      const fabricGaz = Math.max(
        0.5,
        Math.min(50, Number(body.fabricGaz ?? body.fabricDetails?.lengthGaz) || 2.5)
      );
      const fabricColorName = String(body.fabricColor || body.fabricDetails?.colorName || '').trim().slice(0, 120);
      const fabricCustomNote = String(body.fabricNote || body.fabricDetails?.fabricType || '').trim().slice(0, 160);
      const urgency = ['standard', 'express', 'urgent'].includes(body.urgency) ? body.urgency : 'standard';
      const assignedTailor = String(body.assignedTailor || '').trim();
      const rawMeasurements = body.measurements && typeof body.measurements === 'object' ? body.measurements : {};
      const measurements: Record<string, number> = {};
      for (const [k, v] of Object.entries(rawMeasurements)) {
        const num = Number(v);
        if (k && Number.isFinite(num) && num > 0 && num < 500) {
          measurements[String(k).trim().slice(0, 40)] = num;
        }
      }

      let createdOrder: any = null;
      let errMsg = '';

      db.mutate((data) => {
        const garment = (data.garments_catalog || []).find((g: any) => g.id === garmentId);
        if (!garment) {
          errMsg = 'Please select a valid tailoring garment.';
          return;
        }

        const settings = data.settings || ({} as any);
        let fabricObj: any = null;
        let fabricCost = 0;

        if (fabricSource === 'shop_fabric') {
          fabricObj = (data.fabrics_catalog || []).find((f: any) => f.id === fabricId);
          if (!fabricObj) {
            errMsg = 'Please select a shop fabric when using Shop Fabric mode.';
            return;
          }
          if (typeof fabricObj.stockGaz === 'number' && fabricObj.stockGaz < fabricGaz) {
            errMsg = `Insufficient fabric stock for ${fabricObj.nameEn}: only ${fabricObj.stockGaz} gaz left.`;
            return;
          }
          const customFabricCharge =
            body.fabricCharge !== undefined && Number.isFinite(Number(body.fabricCharge)) && Number(body.fabricCharge) >= 0
              ? Number(body.fabricCharge)
              : null;
          fabricCost =
            customFabricCharge !== null && customFabricCharge > 0
              ? Math.round(customFabricCharge)
              : Math.round((Number(fabricObj.pricePerGaz) || 0) * fabricGaz);
          if (typeof fabricObj.stockGaz === 'number') {
            fabricObj.stockGaz = Math.max(0, Number((fabricObj.stockGaz - fabricGaz).toFixed(2)));
          }
        }

        const rawStitchPrice = body.customStitchingPrice ?? body.tailoringCharge;
        const stitchingBase =
          rawStitchPrice !== undefined && Number.isFinite(Number(rawStitchPrice))
            ? Math.max(0, Number(rawStitchPrice))
            : Number(garment.basePrice) || 0;

        const expressFlat = Number(settings.expressFee ?? 250);
        const urgentFlat = Number(settings.urgentFee ?? expressFlat * 2);
        const markupPct = Number(settings.expressMarkupPercent ?? 30);
        const urgencyFee =
          urgency === 'urgent'
            ? urgentFlat + Math.round(stitchingBase * (markupPct / 100))
            : urgency === 'express'
            ? expressFlat + Math.round(stitchingBase * (markupPct / 100))
            : 0;

        const subtotal = stitchingBase + fabricCost + urgencyFee;
        const { calculatedDeliveryFee, appliedDeliveryFee } = resolveManualDeliveryFee(
          subtotal,
          fabricSource === 'shop_fabric' ? 'tailoring_shop_fabric' : 'tailoring_own_fabric',
          settings
        );
        const grandTotal = Math.max(0, subtotal - discountAmount + appliedDeliveryFee);
        const clampedPaid = Math.min(grandTotal, advancePaidInput);
        const balanceDue = Math.max(0, grandTotal - clampedPaid);
        const paymentStatus: 'paid' | 'advance_paid' | 'cod_pending' | 'pending' =
          clampedPaid >= grandTotal && grandTotal > 0
            ? 'paid'
            : clampedPaid > 0
            ? 'advance_paid'
            : paymentMethod === 'cod'
            ? 'cod_pending'
            : 'pending';

        const estDays =
          urgency === 'urgent'
            ? Number(settings.urgentDays ?? 1)
            : urgency === 'express'
            ? Number(settings.expressDays ?? 2)
            : Number(garment.estimatedDays ?? settings.standardDays ?? 4);
        const estimatedDeliveryDate = new Date(Date.now() + Math.max(1, estDays) * 86400000).toISOString();

        const orderNumber = `DD-${new Date().getFullYear().toString().slice(-2)}${String(
          Math.floor(10000 + Math.random() * 90000)
        )}`;

        const initialStage =
          fabricSource === 'own_fabric' && sourceChannel !== 'walk_in'
            ? 'pickup_scheduled'
            : 'fabric_received_at_shop';

        // Link to existing customer userId if phone matches a registered customer
        const matchedUser = (data.users || []).find(
          (u: any) =>
            u.role === 'customer' &&
            normalizedDigits &&
            normalizePhoneDigits(u.phone) === normalizedDigits
        );

        const order: any = {
          id: generateId('ord'),
          orderNumber,
          userId: matchedUser?.id || undefined,
          orderType: fabricSource === 'shop_fabric' ? 'fabric_and_tailoring' : 'custom_own_fabric',
          sourceChannel,
          customerName,
          customerPhone,
          customerEmail: customerEmail || matchedUser?.email || undefined,
          garment: {
            id: garment.id,
            nameEn: garment.nameEn,
            nameBn: garment.nameBn || garment.nameEn,
            category: garment.category,
            basePrice: stitchingBase,
            image: garment.image,
          },
          fabricDetails: {
            fabricSource,
            fabricType: fabricObj ? fabricObj.nameEn : fabricCustomNote || 'Customer Own Fabric',
            colorName: fabricColorName || fabricObj?.colorName || '',
            lengthGaz: fabricGaz,
            ...(fabricObj
              ? {
                  selectedShopFabricId: fabricObj.id,
                  fabricId: fabricObj.id,
                  fabricNameEn: fabricObj.nameEn,
                  fabricNameBn: fabricObj.nameBn,
                  pricePerGaz: fabricObj.pricePerGaz,
                  gaz: fabricGaz,
                  fabricCost,
                }
              : { note: fabricCustomNote || 'Customer own fabric at shop' }),
          },
          measurements,
          measurementMethod: 'custom_manual',
          urgency,
          urgencyFee,
          deliverySpeedFee: urgencyFee,
          stitchingCharge: stitchingBase,
          fabricCost,
          deliveryCharge: appliedDeliveryFee,
          deliveryZone,
          calculatedDeliveryFee,
          deliveryFeeOverridden,
          ...(deliveryFeeOverridden && deliveryFeeOverrideReason
            ? { deliveryFeeOverrideReason }
            : {}),
          discount: discountAmount,
          subtotal,
          grandTotal,
          total: grandTotal,
          advancePaid: clampedPaid,
          paidAmount: clampedPaid,
          balanceDue,
          paymentMethod,
          paymentStatus,
          pickupAddress: {
            fullName: customerName,
            name: customerName,
            phone: customerPhone,
            street: customerAddress,
            streetAddress: customerAddress,
            area: customerArea,
            district: customerDistrict,
            division: customerDistrict,
          },
          deliveryAddress: {
            fullName: customerName,
            name: customerName,
            phone: customerPhone,
            street: customerAddress,
            streetAddress: customerAddress,
            area: customerArea,
            district: customerDistrict,
            division: customerDistrict,
          },
          assignedTailor: assignedTailor || undefined,
          masterTailorName: assignedTailor || undefined,
          tailorNotes: notes,
          currentStage: initialStage,
          status: initialStage,
          estimatedDeliveryDate,
          statusHistory: [
            {
              stage: initialStage,
              timestamp: nowIso,
              changedBy: actorName,
              noteEn: `Manual ${sourceChannel.replace('_', ' ')} order created by ${actorName}${
                deliveryFeeOverridden ? ` (Delivery fee manually overridden: ৳${calculatedDeliveryFee} → ৳${appliedDeliveryFee})` : ''
              }`,
              noteBn: `${actorName} কর্তৃক ম্যানুয়াল অর্ডার তৈরি করা হয়েছে`,
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        applyCanonicalStageFields(order, false, initialStage, data);
        applyCanonicalPaymentFields(
          order,
          false,
          { paymentStatus, paidAmount: clampedPaid, dueAmount: balanceDue },
          data
        );

        if (!Array.isArray(data.orders)) data.orders = [];
        data.orders.unshift(order);
        createdOrder = order;

        // Save customer measurements to vault using canonical SavedMeasurementProfile schema (deduplicated)
        if (body.saveMeasurementsToVault && Object.keys(measurements).length > 0) {
          if (!Array.isArray(data.savedMeasurements)) data.savedMeasurements = [];
          const normalizedMeas = normalizeMeasurementEntries(measurements);
          const resolvedProfileName = `${customerName} - ${garment.nameEn}`;
          const resolvedFit = body.fitPreference || 'regular';
          const existingProfile = findDuplicateMeasurementProfile(data.savedMeasurements, {
            userId: matchedUser?.id || undefined,
            phone: customerPhone,
            personName: customerName,
            profileName: resolvedProfileName,
            garmentId: garment.id,
            garmentName: garment.nameEn,
            fitPreference: resolvedFit,
            measurements: normalizedMeas,
          });
          if (existingProfile) {
            if (notes) existingProfile.notes = notes;
            existingProfile.updatedAt = nowIso;
          } else if (Object.keys(normalizedMeas).length > 0) {
            data.savedMeasurements.unshift({
              id: generateId('meas'),
              userId: matchedUser?.id || undefined,
              profileName: resolvedProfileName,
              personName: customerName,
              phone: customerPhone,
              garmentId: garment.id,
              garmentName: garment.nameEn,
              gender: garment.gender || garment.category || 'men',
              fitPreference: resolvedFit,
              measurements: normalizedMeas,
              notes,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }

        appendAuditLog(data, {
          category: 'order',
          action: 'manual_order_created',
          targetId: order.id,
          targetLabel: orderNumber,
          orderNumber,
          summary: `Created manual tailoring order ${orderNumber} (${garment.nameEn}) for ${customerName} — ৳${grandTotal} (Delivery: ৳${appliedDeliveryFee}${deliveryFeeOverridden ? ' [OVERRIDE]' : ''}, Paid: ৳${clampedPaid})`,
          actorId: req.user?.id,
          actorName,
          actorRole: req.user?.role,
          after: {
            stage: initialStage,
            paymentStatus,
            grandTotal,
            paidAmount: clampedPaid,
            dueAmount: balanceDue,
            deliveryZone,
            deliveryCharge: appliedDeliveryFee,
            calculatedDeliveryFee,
            deliveryFeeOverridden,
          },
        });
      });

      if (errMsg) {
        return res.status(400).json({ error: errMsg });
      }

      try {
        const notif = createAdminOrderNotification(createdOrder, createdOrder.currentStage);
        broadcastServerNotification(notif, createdOrder);
      } catch {
        // Non-blocking
      }

      return res.status(201).json({
        success: true,
        order: createdOrder,
        orderNumber: createdOrder.orderNumber,
      });
    }
  );

  /**
   * POST /api/admin/orders/bulk-update
   * Bulk update order status and/or assign tailor/rider across multiple selected orders.
   */
  adminRouter.post(
    '/orders/bulk-update',
    requirePermission('orders', 'edit'),
    (req: AuthenticatedRequest, res: Response) => {
      if (
        req.user?.role === 'staff' &&
        (isDeliveryStaffUser(req.user as any) || isWorkshopStaffUser(req.user as any))
      ) {
        return res.status(403).json({
          error: 'Permission denied: Workshop and delivery staff cannot perform bulk order updates.',
          code: 'BULK_UPDATE_FORBIDDEN',
        });
      }

      const { orderIds, status, assignedTailor, assignedRider, note } = req.body || {};

      if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one order to update.' });
      }
      if (orderIds.length > 100) {
        return res.status(400).json({ error: 'Cannot bulk update more than 100 orders at once.' });
      }
      if (status !== undefined && status !== '' && !ALLOWED_BULK_STAGES.has(String(status))) {
        return res.status(400).json({ error: 'Invalid order status provided for bulk update.' });
      }
      if (!status && !assignedTailor && !assignedRider) {
        return res.status(400).json({ error: 'Choose a status, tailor, or rider to apply.' });
      }

      if (
        (assignedTailor || assignedRider) &&
        req.user?.role !== 'admin' &&
        !hasStaffCapability(req.user as any, 'canAssignStaff')
      ) {
        return res.status(403).json({
          error: 'Permission denied: You do not have permission to assign tailors or delivery riders.',
          code: 'ASSIGN_STAFF_FORBIDDEN',
        });
      }

      const idSet = new Set(orderIds.map((x: any) => String(x)));
      const nowIso = new Date().toISOString();
      const actorName = req.user?.name || req.user?.email || 'Admin';
      const updatedOrderNumbers: string[] = [];
      const skippedOrders: Array<{ orderNumber: string; reason: string }> = [];

      db.mutate((data) => {
        const staffList = data.staff || [];
        const fallbackPhone = data.settings?.hotline || '';
        const fallbackCity = data.settings?.shopCity || 'Chattogram';
        const matchedRider =
          assignedRider && typeof assignedRider === 'string'
            ? staffList.find((s: any) => s.name === assignedRider.trim())
            : null;

        for (const order of data.orders || []) {
          if (!idSet.has(String(order.id)) && !idSet.has(String(order.orderNumber))) continue;
          const prevState = resolveCanonicalOrderState(order, false);
          const beforeSnapshot: Record<string, any> = {
            stage: prevState.canonicalStage,
            assignedTailor: order.assignedTailor || order.masterTailorName || '',
            assignedRider: order.assignedRider || order.assignedDeliveryMan?.name || '',
          };

          if (status) {
            const check = canTransitionStage(prevState.canonicalStage, String(status));
            if (!check.allowed) {
              skippedOrders.push({
                orderNumber: order.orderNumber || order.id,
                reason: check.reason || `Cannot transition from ${prevState.canonicalStage} to ${status}`,
              });
              continue;
            }
            applyCanonicalStageFields(order, false, String(status), data);
            if (status === 'delivered') {
              order.deliveredAt = order.deliveredAt || nowIso;
            }
            if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
            order.statusHistory.push({
              stage: status,
              timestamp: nowIso,
              changedBy: actorName,
              noteEn: note ? String(note).trim() : `Bulk status updated to ${status} by ${actorName}`,
            });
          }

          if (typeof assignedTailor === 'string' && assignedTailor.trim()) {
            order.assignedTailor = assignedTailor.trim();
            order.masterTailorName = assignedTailor.trim();
          }

          if (typeof assignedRider === 'string' && assignedRider.trim()) {
            order.assignedRider = assignedRider.trim();
            order.assignedDeliveryMan = {
              ...(order.assignedDeliveryMan || {}),
              name: assignedRider.trim(),
              phone: matchedRider?.phone || order.assignedDeliveryMan?.phone || fallbackPhone,
              vehicleNumber: order.assignedDeliveryMan?.vehicleNumber || fallbackCity,
            };
          }

          order.updatedAt = nowIso;
          updatedOrderNumbers.push(order.orderNumber || order.id);

          appendAuditLog(data, {
            category: 'order',
            action: 'bulk_order_update',
            targetId: order.id,
            targetLabel: order.orderNumber || order.id,
            orderNumber: order.orderNumber || order.id,
            summary: `Bulk updated ${order.orderNumber || order.id}`,
            actorId: req.user?.id,
            actorName,
            actorRole: req.user?.role,
            before: beforeSnapshot,
            after: {
              stage: order.currentStage,
              assignedTailor: order.assignedTailor || order.masterTailorName || '',
              assignedRider: order.assignedRider || order.assignedDeliveryMan?.name || '',
            },
          });
        }

        for (const rmOrder of data.ready_made_orders || []) {
          if (!idSet.has(String(rmOrder.id)) && !idSet.has(String(rmOrder.order_number))) continue;
          const prevState = resolveCanonicalOrderState(rmOrder, true);
          const beforeSnapshot: Record<string, any> = {
            stage: prevState.canonicalStage,
            assignedRider: (rmOrder as any).assignedRider || '',
          };

          if (status) {
            const check = canTransitionStage(prevState.canonicalStage, String(status));
            if (!check.allowed) {
              skippedOrders.push({
                orderNumber: rmOrder.order_number || rmOrder.id,
                reason: check.reason || `Cannot transition from ${prevState.canonicalStage} to ${status}`,
              });
              continue;
            }
            applyCanonicalStageFields(rmOrder, true, String(status), data);
            const mappedRm = mapStageToReadyMadeStatus(String(status));
            if (!Array.isArray(rmOrder.status_history)) rmOrder.status_history = [];
            rmOrder.status_history.push({
              status: mappedRm as any,
              stage: String(status),
              changedBy: actorName,
              timestamp: nowIso,
              note: note ? String(note).trim() : `Bulk updated to ${mappedRm} by ${actorName}`,
            } as any);
          }
          if (typeof assignedRider === 'string' && assignedRider.trim()) {
            (rmOrder as any).assignedRider = assignedRider.trim();
          }
          rmOrder.updated_at = nowIso;
          updatedOrderNumbers.push(rmOrder.order_number || rmOrder.id);

          appendAuditLog(data, {
            category: 'order',
            action: 'bulk_order_update',
            targetId: rmOrder.id,
            targetLabel: rmOrder.order_number || rmOrder.id,
            orderNumber: rmOrder.order_number || rmOrder.id,
            summary: `Bulk updated ${rmOrder.order_number || rmOrder.id}`,
            actorId: req.user?.id,
            actorName,
            actorRole: req.user?.role,
            before: beforeSnapshot,
            after: {
              stage: (rmOrder as any).currentStage || prevState.canonicalStage,
              assignedRider: (rmOrder as any).assignedRider || '',
            },
          });
        }
      });

      res.json({
        success: true,
        updatedCount: updatedOrderNumbers.length,
        updatedOrderNumbers,
        skippedOrders,
      });
    }
  );

  /**
   * GET /api/admin/audit-logs
   * Query recorded admin & staff activity logs (Settings/Reports view or Admin).
   */
  adminRouter.get(
    '/audit-logs',
    requireAnyPermission(['settings', 'reports', 'staff'], 'view'),
    (req: AuthenticatedRequest, res: Response) => {
      const category = String(req.query.category || 'all').toLowerCase();
      const search = String(req.query.search || '').trim().toLowerCase();
      const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

      const allLogs = db.getData().auditLogs || [];
      const filtered = allLogs.filter((entry) => {
        if (category !== 'all' && entry.category !== category) return false;
        if (!search) return true;
        return (
          entry.summary.toLowerCase().includes(search) ||
          entry.actorName.toLowerCase().includes(search) ||
          entry.targetLabel.toLowerCase().includes(search) ||
          entry.action.toLowerCase().includes(search)
        );
      });

      res.json({
        logs: filtered.slice(0, limit),
        total: filtered.length,
      });
    }
  );

  /**
   * GET /api/admin/assignees
   * Safe operational roster of active tailors & delivery riders for order assignment dropdowns.
   * Accessible to Managers, Order Coordinators, and Workshop Staff with orders:view (zero credentials/emails).
   */
  adminRouter.get(
    '/assignees',
    requirePermission('orders', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      const data = db.getData();
      const seenNames = new Set<string>();
      const assignees: Array<{
        id: string;
        name: string;
        role: string;
        phone: string;
        isDelivery: boolean;
        active: boolean;
      }> = [];

      for (const s of data.staff || []) {
        if (s.active === false) continue;
        const cleanName = String(s.name || '').trim();
        if (!cleanName) continue;
        const key = cleanName.toLowerCase();
        seenNames.add(key);
        const roleStr = String(s.role || 'Tailor');
        const lowerRole = roleStr.toLowerCase();
        assignees.push({
          id: s.id,
          name: cleanName,
          role: roleStr,
          phone: String(s.phone || ''),
          isDelivery: lowerRole.includes('delivery') || lowerRole.includes('rider') || lowerRole.includes('pickup'),
          active: true,
        });
      }

      for (const u of data.users || []) {
        if (u.active === false || u.role !== 'staff') continue;
        const cleanName = String(u.name || '').trim();
        if (!cleanName) continue;
        const key = cleanName.toLowerCase();
        if (seenNames.has(key)) continue;
        seenNames.add(key);
        const isDeliv = isDeliveryStaffUser(u as any);
        assignees.push({
          id: u.id,
          name: cleanName,
          role: u.title || (isDeliv ? 'Delivery Rider' : 'Workshop Staff'),
          phone: String(u.phone || ''),
          isDelivery: isDeliv,
          active: true,
        });
      }

      res.json({ assignees });
    }
  );

  /**
   * GET /api/admin/message-templates
   * Safe read-only projection of the 8 customer-facing SMS/WhatsApp templates for order follow-up.
   * Allows Managers and Staff with orders:view to use customized templates without requiring settings:view.
   */
  adminRouter.get(
    '/message-templates',
    requirePermission('orders', 'view'),
    (_req: AuthenticatedRequest, res: Response) => {
      const s: any = db.getData().settings || {};
      res.json({
        templates: {
          smsTemplateConfirmation: s.smsTemplateConfirmation || '',
          smsTemplateFabricPicked: s.smsTemplateFabricPicked || '',
          smsTemplateInStitching: s.smsTemplateInStitching || '',
          smsTemplateReadyForDelivery: s.smsTemplateReadyForDelivery || '',
          smsTemplateOutForDelivery: s.smsTemplateOutForDelivery || '',
          smsTemplateDelivered: s.smsTemplateDelivered || '',
          smsTemplateCancelled: s.smsTemplateCancelled || '',
          smsTemplateAlterationUpdate: s.smsTemplateAlterationUpdate || '',
        },
      });
    }
  );
}
