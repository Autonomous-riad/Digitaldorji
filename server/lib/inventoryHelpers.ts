import { generateId } from './security';

/**
 * Restores fabric yardage (Gaz) stock for a cancelled/failed/refunded bespoke order.
 * Guarded by `order.inventoryRestocked` to prevent duplicate restoration.
 */
export function restoreBespokeOrderInventory(data: any, order: any, reasonLabel: string = 'Order Cancelled / Refunded') {
  if (!order || order.inventoryRestocked) return;
  const fabricSource = order.fabricSource || order.fabricDetails?.fabricSource;
  if (fabricSource !== 'shop_fabric') {
    order.inventoryRestocked = true;
    return;
  }

  const shopFabricId =
    order.fabricDetails?.selectedShopFabricId ||
    order.fabricDetails?.selectedShopFabric?.id ||
    order.selectedShopFabric?.id;
  const gazUsed = Number(
    order.fabricQuantityGaz ||
      order.fabricDetails?.lengthGaz ||
      order.garment?.recommendedFabricGaz ||
      0
  );

  if (shopFabricId && gazUsed > 0 && Array.isArray(data.fabrics_catalog)) {
    const fabItem = data.fabrics_catalog.find((f: any) => f.id === shopFabricId || f.sku === shopFabricId);
    if (fabItem) {
      const prevGaz = typeof fabItem.stockGaz === 'number' ? fabItem.stockGaz : 0;
      const nextGaz = Number((prevGaz + gazUsed).toFixed(2));
      fabItem.stockGaz = nextGaz;
      if (nextGaz > 0) fabItem.inStock = true;

      if (!data.inventory_transactions) data.inventory_transactions = [];
      data.inventory_transactions.unshift({
        id: generateId('inv-fab-restock'),
        variant_id: fabItem.id,
        product_id: fabItem.id,
        sku: fabItem.sku || fabItem.id,
        product_name: `${fabItem.nameEn} (Gaz)`,
        transaction_type: 'order_cancelled',
        quantity_change: gazUsed,
        previous_stock: prevGaz,
        new_stock: nextGaz,
        reason: `${reasonLabel} (#${order.orderNumber || order.id})`,
        created_at: new Date().toISOString()
      });
    }
  }

  order.inventoryRestocked = true;
}

/**
 * Restores ready-made variant stock and/or fabric Gaz stock for a cancelled/failed/refunded ReadyMadeOrder (including mixed cart items).
 * Guarded by `rmOrder.inventoryRestocked` to prevent duplicate restoration.
 */
export function restoreReadyMadeOrderInventory(data: any, rmOrder: any, reasonLabel: string = 'Order Cancelled / Refunded') {
  if (!rmOrder || rmOrder.inventoryRestocked) return;
  const items = Array.isArray(rmOrder.items) && rmOrder.items.length > 0
    ? rmOrder.items
    : (data.ready_made_order_items || []).filter((i: any) => i.order_id === rmOrder.id);
  const nowIso = new Date().toISOString();

  for (const item of items) {
    const itemType = item.item_type || 'ready_made';
    const qty = Number(item.quantity) || 1;

    if (itemType === 'fabric' || itemType === 'fabric_only') {
      const fabId = item.fabric_details?.fabricId || item.fabric_id || item.product_id || item.variant_id;
      const fab = (data.fabrics_catalog || []).find(
        (f: any) => f.id === fabId || f.id === item.product_id || f.id === item.variant_id || f.sku === item.sku
      );
      const parsedSizeGaz = typeof item.selected_size === 'string' ? parseFloat(item.selected_size) : NaN;
      const yardsPerUnit = Number(item.fabric_details?.gaz || item.fabric_details?.yards || item.yards || item.gaz) || (Number.isFinite(parsedSizeGaz) && parsedSizeGaz > 0 ? parsedSizeGaz : 1);
      const restoreGaz = Number((yardsPerUnit * qty).toFixed(2));
      if (fab && restoreGaz > 0) {
        const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 0;
        const nextGaz = Number((prevGaz + restoreGaz).toFixed(2));
        fab.stockGaz = nextGaz;
        if (nextGaz > 0) fab.inStock = true;

        if (!data.inventory_transactions) data.inventory_transactions = [];
        data.inventory_transactions.unshift({
          id: generateId('inv-fab-restock'),
          variant_id: fab.id,
          product_id: fab.id,
          sku: fab.sku || fab.id,
          product_name: `${fab.nameEn} (Gaz)`,
          transaction_type: 'order_cancelled',
          quantity_change: restoreGaz,
          previous_stock: prevGaz,
          new_stock: nextGaz,
          reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
          created_at: nowIso
        });
      }
    } else if (itemType === 'tailored') {
      const tDetails = item.tailor_details || {};
      const isShopFab = tDetails.fabricSource === 'shop_fabric' || tDetails.fabric_source === 'shop_fabric';
      const shopFabId = tDetails.selectedShopFabricId || tDetails.fabricId || tDetails.fabric_id;
      const usedGaz = Number(tDetails.lengthGaz || tDetails.fabric_gaz || 3.0) * qty;

      if (isShopFab && shopFabId && usedGaz > 0) {
        const fab = (data.fabrics_catalog || []).find((f: any) => f.id === shopFabId || f.sku === shopFabId);
        if (fab) {
          const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 0;
          const nextGaz = Number((prevGaz + usedGaz).toFixed(2));
          fab.stockGaz = nextGaz;
          if (nextGaz > 0) fab.inStock = true;

          if (!data.inventory_transactions) data.inventory_transactions = [];
          data.inventory_transactions.unshift({
            id: generateId('inv-fab-restock'),
            variant_id: fab.id,
            product_id: fab.id,
            sku: fab.sku || fab.id,
            product_name: `${fab.nameEn} (Gaz)`,
            transaction_type: 'order_cancelled',
            quantity_change: usedGaz,
            previous_stock: prevGaz,
            new_stock: nextGaz,
            reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
            created_at: nowIso
          });
        }
      }
    } else {
      const variant = (data.product_variants || []).find((v: any) => v.id === item.variant_id);
      if (variant && qty > 0) {
        const prevStock = variant.stock_quantity;
        const nextStock = prevStock + qty;
        variant.stock_quantity = nextStock;

        if (!data.inventory_transactions) data.inventory_transactions = [];
        data.inventory_transactions.unshift({
          id: generateId('inv-rm-restock'),
          variant_id: variant.id,
          product_id: variant.product_id,
          sku: variant.sku,
          product_name: item.product_name_en || 'Ready-Made Product',
          transaction_type: 'order_cancelled',
          quantity_change: qty,
          previous_stock: prevStock,
          new_stock: nextStock,
          reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
          created_at: nowIso
        });
      }
    }
  }

  // Also mark any linked child workshop orders as restocked and cancelled so they cannot be double-restocked
  if (Array.isArray(data.orders) && rmOrder.order_number) {
    for (const childOrder of data.orders) {
      if (childOrder.parentCartOrderNumber === rmOrder.order_number) {
        childOrder.inventoryRestocked = true;
        childOrder.currentStage = 'cancelled';
        childOrder.status = 'cancelled';
      }
    }
  }

  rmOrder.inventoryRestocked = true;
}

/**
 * Read-only availability check for a previously restocked bespoke order before initiating retry payment.
 */
export function checkBespokeOrderInventoryAvailability(
  data: any,
  order: any
): { ok: boolean; error?: string; errorBn?: string } {
  if (!order || !order.inventoryRestocked) return { ok: true };
  const fabricSource = order.fabricSource || order.fabricDetails?.fabricSource;
  if (fabricSource !== 'shop_fabric') return { ok: true };

  const shopFabricId =
    order.fabricDetails?.selectedShopFabricId ||
    order.fabricDetails?.selectedShopFabric?.id ||
    order.selectedShopFabric?.id;
  const gazUsed = Number(
    order.fabricQuantityGaz ||
      order.fabricDetails?.lengthGaz ||
      order.garment?.recommendedFabricGaz ||
      0
  );

  if (shopFabricId && gazUsed > 0 && Array.isArray(data.fabrics_catalog)) {
    const fabItem = data.fabrics_catalog.find((f: any) => f.id === shopFabricId || f.sku === shopFabricId);
    if (fabItem) {
      const prevGaz = typeof fabItem.stockGaz === 'number' ? fabItem.stockGaz : 0;
      if (prevGaz < gazUsed) {
        return {
          ok: false,
          error: `Insufficient stock for fabric "${fabItem.nameEn}" (${prevGaz} Gaz left, ${gazUsed} Gaz required).`,
          errorBn: `"${fabItem.nameBn || fabItem.nameEn}" কাপড়ের পর্যাপ্ত স্টক নেই (বাকি ${prevGaz} গজ, প্রয়োজন ${gazUsed} গজ)।`,
        };
      }
    }
  }
  return { ok: true };
}

/**
 * Re-deducts fabric yardage (Gaz) stock if a previously cancelled/restocked bespoke order
 * is reactivated (e.g. customer retries online payment or switches to COD).
 */
export function redeductBespokeOrderInventory(
  data: any,
  order: any,
  reasonLabel: string = 'Order Reactivated on Payment Retry'
): { ok: boolean; error?: string } {
  if (!order || !order.inventoryRestocked) return { ok: true };
  const fabricSource = order.fabricSource || order.fabricDetails?.fabricSource;
  if (fabricSource !== 'shop_fabric') {
    order.inventoryRestocked = false;
    return { ok: true };
  }

  const shopFabricId =
    order.fabricDetails?.selectedShopFabricId ||
    order.fabricDetails?.selectedShopFabric?.id ||
    order.selectedShopFabric?.id;
  const gazUsed = Number(
    order.fabricQuantityGaz ||
      order.fabricDetails?.lengthGaz ||
      order.garment?.recommendedFabricGaz ||
      0
  );

  if (shopFabricId && gazUsed > 0 && Array.isArray(data.fabrics_catalog)) {
    const fabItem = data.fabrics_catalog.find((f: any) => f.id === shopFabricId || f.sku === shopFabricId);
    if (fabItem) {
      const prevGaz = typeof fabItem.stockGaz === 'number' ? fabItem.stockGaz : 0;
      if (prevGaz < gazUsed) {
        return {
          ok: false,
          error: `Insufficient stock for fabric "${fabItem.nameEn}" (${prevGaz} Gaz left, ${gazUsed} Gaz required).`
        };
      }
      const nextGaz = Math.max(0, Number((prevGaz - gazUsed).toFixed(2)));
      fabItem.stockGaz = nextGaz;
      fabItem.inStock = nextGaz > 0;

      if (!data.inventory_transactions) data.inventory_transactions = [];
      data.inventory_transactions.unshift({
        id: generateId('inv-fab-rededuct'),
        variant_id: fabItem.id,
        product_id: fabItem.id,
        sku: fabItem.sku || fabItem.id,
        product_name: `${fabItem.nameEn} (Gaz)`,
        transaction_type: 'order_placed',
        quantity_change: -gazUsed,
        previous_stock: prevGaz,
        new_stock: nextGaz,
        reason: `${reasonLabel} (#${order.orderNumber || order.id})`,
        created_at: new Date().toISOString()
      });
    }
  }

  order.inventoryRestocked = false;
  return { ok: true };
}

/**
 * Read-only availability check for a previously restocked ReadyMadeOrder before initiating retry payment.
 */
export function checkReadyMadeOrderInventoryAvailability(
  data: any,
  rmOrder: any
): { ok: boolean; error?: string; errorBn?: string } {
  if (!rmOrder || !rmOrder.inventoryRestocked) return { ok: true };
  const items =
    Array.isArray(rmOrder.items) && rmOrder.items.length > 0
      ? rmOrder.items
      : (data.ready_made_order_items || []).filter((i: any) => i.order_id === rmOrder.id);

  const requiredFabGaz = new Map<string, number>();
  const requiredVarQty = new Map<string, number>();

  for (const item of items) {
    const itemType = item.item_type || 'ready_made';
    const qty = Number(item.quantity) || 1;
    if (itemType === 'fabric' || itemType === 'fabric_only') {
      const fabId = item.fabric_details?.fabricId || item.fabric_id || item.product_id || item.variant_id;
      const parsedSizeGaz = typeof item.selected_size === 'string' ? parseFloat(item.selected_size) : NaN;
      const yardsPerUnit =
        Number(item.fabric_details?.gaz || item.fabric_details?.yards || item.yards || item.gaz) ||
        (Number.isFinite(parsedSizeGaz) && parsedSizeGaz > 0 ? parsedSizeGaz : 1);
      const gazNeeded = Number((yardsPerUnit * qty).toFixed(2));
      if (fabId && gazNeeded > 0) {
        requiredFabGaz.set(fabId, Number(((requiredFabGaz.get(fabId) || 0) + gazNeeded).toFixed(2)));
      }
    } else if (itemType === 'tailored') {
      const tDetails = item.tailor_details || {};
      const isShopFab = tDetails.fabricSource === 'shop_fabric' || tDetails.fabric_source === 'shop_fabric';
      const shopFabId = tDetails.selectedShopFabricId || tDetails.fabricId || tDetails.fabric_id;
      const usedGaz = Number(tDetails.lengthGaz || tDetails.fabric_gaz || 3.0) * qty;
      if (isShopFab && shopFabId && usedGaz > 0) {
        requiredFabGaz.set(shopFabId, Number(((requiredFabGaz.get(shopFabId) || 0) + usedGaz).toFixed(2)));
      }
    } else if (item.variant_id && qty > 0) {
      requiredVarQty.set(item.variant_id, (requiredVarQty.get(item.variant_id) || 0) + qty);
    }
  }

  for (const [fabId, needed] of requiredFabGaz.entries()) {
    const fab = (data.fabrics_catalog || []).find((f: any) => f.id === fabId || f.sku === fabId);
    if (fab && (typeof fab.stockGaz === 'number' ? fab.stockGaz : 0) < needed) {
      return {
        ok: false,
        error: `Insufficient stock for fabric "${fab.nameEn}" (${fab.stockGaz} Gaz left, ${needed} Gaz required).`,
        errorBn: `"${fab.nameBn || fab.nameEn}" কাপড়ের পর্যাপ্ত স্টক নেই (বাকি ${fab.stockGaz} গজ, প্রয়োজন ${needed} গজ)।`,
      };
    }
  }
  for (const [varId, needed] of requiredVarQty.entries()) {
    const variant = (data.product_variants || []).find((v: any) => v.id === varId);
    if (variant && variant.stock_quantity < needed) {
      return {
        ok: false,
        error: `Insufficient stock for SKU ${variant.sku} (${variant.stock_quantity} left, ${needed} required).`,
        errorBn: `পণ্য ${variant.sku}-এর পর্যাপ্ত স্টক নেই (বাকি ${variant.stock_quantity} টি, প্রয়োজন ${needed} টি)।`,
      };
    }
  }
  return { ok: true };
}

/**
 * Re-deducts variant and/or fabric Gaz stock if a previously cancelled/restocked ReadyMadeOrder
 * is reactivated (e.g. payment retry succeeds or switched to COD).
 */
export function redeductReadyMadeOrderInventory(
  data: any,
  rmOrder: any,
  reasonLabel: string = 'Order Reactivated on Payment Retry'
): { ok: boolean; error?: string } {
  if (!rmOrder || !rmOrder.inventoryRestocked) return { ok: true };
  const items = Array.isArray(rmOrder.items) && rmOrder.items.length > 0
    ? rmOrder.items
    : (data.ready_made_order_items || []).filter((i: any) => i.order_id === rmOrder.id);
  const nowIso = new Date().toISOString();

  // First pass: validate availability for all items before mutating
  const availability = checkReadyMadeOrderInventoryAvailability(data, rmOrder);
  if (!availability.ok) {
    return { ok: false, error: availability.error };
  }

  // Second pass: apply deductions and log inventory transactions
  for (const item of items) {
    const itemType = item.item_type || 'ready_made';
    const qty = Number(item.quantity) || 1;
    if (itemType === 'fabric' || itemType === 'fabric_only') {
      const fabId = item.fabric_details?.fabricId || item.fabric_id || item.product_id || item.variant_id;
      const fab = (data.fabrics_catalog || []).find(
        (f: any) => f.id === fabId || f.id === item.product_id || f.id === item.variant_id || f.sku === item.sku
      );
      const parsedSizeGaz = typeof item.selected_size === 'string' ? parseFloat(item.selected_size) : NaN;
      const yardsPerUnit = Number(item.fabric_details?.gaz || item.fabric_details?.yards || item.yards || item.gaz) || (Number.isFinite(parsedSizeGaz) && parsedSizeGaz > 0 ? parsedSizeGaz : 1);
      const deductGaz = Number((yardsPerUnit * qty).toFixed(2));
      if (fab && deductGaz > 0) {
        const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 0;
        const nextGaz = Math.max(0, Number((prevGaz - deductGaz).toFixed(2)));
        fab.stockGaz = nextGaz;
        fab.inStock = nextGaz > 0;
        if (!data.inventory_transactions) data.inventory_transactions = [];
        data.inventory_transactions.unshift({
          id: generateId('inv-fab-rededuct'),
          variant_id: fab.id,
          product_id: fab.id,
          sku: fab.sku || fab.id,
          product_name: `${fab.nameEn} (Gaz)`,
          transaction_type: 'order_placed',
          quantity_change: -deductGaz,
          previous_stock: prevGaz,
          new_stock: nextGaz,
          reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
          created_at: nowIso
        });
      }
    } else if (itemType === 'tailored') {
      const tDetails = item.tailor_details || {};
      const isShopFab = tDetails.fabricSource === 'shop_fabric' || tDetails.fabric_source === 'shop_fabric';
      const shopFabId = tDetails.selectedShopFabricId || tDetails.fabricId || tDetails.fabric_id;
      const usedGaz = Number(tDetails.lengthGaz || tDetails.fabric_gaz || 3.0) * qty;
      if (isShopFab && shopFabId && usedGaz > 0) {
        const fab = (data.fabrics_catalog || []).find((f: any) => f.id === shopFabId || f.sku === shopFabId);
        if (fab) {
          const prevGaz = typeof fab.stockGaz === 'number' ? fab.stockGaz : 0;
          const nextGaz = Math.max(0, Number((prevGaz - usedGaz).toFixed(2)));
          fab.stockGaz = nextGaz;
          fab.inStock = nextGaz > 0;
          if (!data.inventory_transactions) data.inventory_transactions = [];
          data.inventory_transactions.unshift({
            id: generateId('inv-fab-rededuct'),
            variant_id: fab.id,
            product_id: fab.id,
            sku: fab.sku || fab.id,
            product_name: `${fab.nameEn} (Gaz)`,
            transaction_type: 'order_placed',
            quantity_change: -usedGaz,
            previous_stock: prevGaz,
            new_stock: nextGaz,
            reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
            created_at: nowIso
          });
        }
      }
    } else {
      const variant = (data.product_variants || []).find((v: any) => v.id === item.variant_id);
      if (variant && qty > 0) {
        const prevStock = variant.stock_quantity;
        const nextStock = Math.max(0, prevStock - qty);
        variant.stock_quantity = nextStock;
        if (!data.inventory_transactions) data.inventory_transactions = [];
        data.inventory_transactions.unshift({
          id: generateId('inv-rm-rededuct'),
          variant_id: variant.id,
          product_id: variant.product_id,
          sku: variant.sku,
          product_name: item.product_name_en || 'Ready-Made Product',
          transaction_type: 'order_placed',
          quantity_change: -qty,
          previous_stock: prevStock,
          new_stock: nextStock,
          reason: `${reasonLabel} (#${rmOrder.order_number || rmOrder.id})`,
          created_at: nowIso
        });
      }
    }
  }

  if (Array.isArray(data.orders) && rmOrder.order_number) {
    for (const childOrder of data.orders) {
      if (childOrder.parentCartOrderNumber === rmOrder.order_number) {
        childOrder.inventoryRestocked = false;
      }
    }
  }

  rmOrder.inventoryRestocked = false;
  return { ok: true };
}
