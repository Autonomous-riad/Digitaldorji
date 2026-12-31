import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import {
  ReadyMadeCartItem,
  ReadyMadeProduct,
  ProductVariant,
  SelectedCustomization,
  Coupon,
  TailoredCartDetails
} from '../types/readyMade';
import {
  GarmentItem,
  FabricProduct,
  FabricDetails,
  StitchingSpecifications,
  PickupAddress,
  DeliveryUrgency,
  MeasurementMethod,
  ReferenceClothDetails
} from '../types/tailor';
import { useTailor } from './TailorContext';
import { resolveDeliveryPricing } from '../utils/geoDistance';
import { fetchWithTimeout } from '../services/api';

const MAX_UNTRACKED_ITEM_QTY = 10;

export interface TailoredCartInput {
  garment: GarmentItem;
  fabricDetails: FabricDetails;
  shopFabric?: FabricProduct | null;
  measurements: Record<string, number>;
  measurementMethod: MeasurementMethod;
  selectedSizePreset?: string;
  referenceClothDetails?: ReferenceClothDetails;
  selectedCustomizations: Record<string, string>;
  stitchingSpecs: StitchingSpecifications;
  pickupAddress?: PickupAddress;
  deliveryUrgency?: DeliveryUrgency;
  pricing: {
    basePrice: number;
    customizationTotal: number;
    fabricCost: number;
    liningFee: number;
    grandTotal: number;
  };
  fullTailorOrder?: any;
  replaceCartItemId?: string | null;
  openDrawer?: boolean;
}

interface ReadyMadeCartContextType {
  cart: ReadyMadeCartItem[];
  cartCount: number;
  hasReadyMadeItems: boolean;
  hasTailoredItems: boolean;
  hasOwnFabricOrSampleInCart: boolean;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  addToCart: (
    product: ReadyMadeProduct,
    variant: ProductVariant,
    selectedCustomizations: SelectedCustomization[],
    quantity?: number,
    openDrawer?: boolean
  ) => { success: boolean; message?: string };
  addTailoredGarmentToCart: (
    input: TailoredCartInput
  ) => { success: boolean; message?: string; itemId?: string };
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, newQuantity: number) => { success: boolean; message?: string };
  clearCart: () => void;
  appliedCoupon: Coupon | null;
  couponDiscount: number;
  couponError: string | null;
  applyCoupon: (code: string) => Promise<boolean>;
  removeCoupon: () => void;
  clearCouponError: () => void;
  subtotal: number;
  customizationSubtotal: number;
  getDeliveryFee: (
    district: string,
    isExpress: boolean,
    isLocalZone?: boolean,
    locationDetails?: {
      thana?: string;
      area?: string;
      freePickupZoneId?: string;
      oxygenZoneId?: string;
      customerLat?: number;
      customerLng?: number;
    }
  ) => number;
  getGrandTotal: (
    district: string,
    isExpress: boolean,
    isLocalZone?: boolean,
    locationDetails?: {
      thana?: string;
      area?: string;
      freePickupZoneId?: string;
      oxygenZoneId?: string;
      customerLat?: number;
      customerLng?: number;
    }
  ) => number;
}

const ReadyMadeCartContext = createContext<ReadyMadeCartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'digital_dorji_ready_made_cart';
const COUPON_STORAGE_KEY = 'digital_dorji_ready_made_coupon';

export const ReadyMadeCartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { shopSettings, fabrics, lang } = useTailor();
  const [cart, setCart] = useState<ReadyMadeCartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(() => {
    try {
      const saved = localStorage.getItem(COUPON_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [couponError, setCouponError] = useState<string | null>(null);
  const cartRef = React.useRef<ReadyMadeCartItem[]>(cart);
  cartRef.current = cart;

  useEffect(() => {
    cartRef.current = cart;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch (e) {
      console.error('Failed to save cart to localStorage', e);
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (appliedCoupon) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(appliedCoupon));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch (e) {
      console.error('Failed to save coupon to localStorage', e);
    }
  }, [appliedCoupon]);

  // Cross-tab cart & coupon synchronization so header badges update live across tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === CART_STORAGE_KEY) {
        try {
          setCart(e.newValue ? JSON.parse(e.newValue) : []);
        } catch {
          setCart([]);
        }
      } else if (e.key === COUPON_STORAGE_KEY) {
        try {
          setAppliedCoupon(e.newValue ? JSON.parse(e.newValue) : null);
        } catch {
          setAppliedCoupon(null);
        }
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const cartCount = useMemo(
    () => cart.reduce((total, item) => total + item.quantity, 0),
    [cart]
  );

  const hasReadyMadeItems = useMemo(
    () => cart.some(item => item.item_type !== 'tailored' && !item.tailor_details),
    [cart]
  );

  const hasTailoredItems = useMemo(
    () => cart.some(item => item.item_type === 'tailored' || Boolean(item.tailor_details)),
    [cart]
  );

  const hasOwnFabricOrSampleInCart = useMemo(
    () =>
      cart.some(item => {
        if (item.item_type !== 'tailored' && !item.tailor_details) return false;
        const td = item.tailor_details;
        const isOwnFabric =
          td?.fabricSource === 'customer_provided' ||
          td?.fabricSource === 'customer_own' ||
          (td as any)?.fabric_source === 'customer_provided';
        const isSamplePickup =
          td?.measurementMethod === 'reference_sample' &&
          td?.referenceClothDetails?.pickupMode !== 'photo_only' &&
          !td?.referenceClothDetails?.usePhotoAndDimensionsOnly;
        return Boolean(isOwnFabric || isSamplePickup);
      }),
    [cart]
  );

  const subtotal = useMemo(
    () => cart.reduce((total, item) => total + item.unit_price * item.quantity, 0),
    [cart]
  );

  const customizationSubtotal = useMemo(
    () => cart.reduce((total, item) => total + item.customization_total * item.quantity, 0),
    [cart]
  );

  // Calculate coupon discount (always clamped to items subtotal so delivery fees are never discounted)
  const couponDiscount = useMemo(() => {
    if (!appliedCoupon) return 0;
    const rawTotal = subtotal + customizationSubtotal;
    if (rawTotal < appliedCoupon.min_order_amount) return 0;
    let discount = 0;
    if (appliedCoupon.discount_type === 'percentage') {
      discount = Math.round((rawTotal * appliedCoupon.discount_value) / 100);
      if (appliedCoupon.max_discount && discount > appliedCoupon.max_discount) {
        discount = appliedCoupon.max_discount;
      }
    } else {
      discount = appliedCoupon.discount_value;
    }
    return Math.max(0, Math.min(rawTotal, discount));
  }, [appliedCoupon, subtotal, customizationSubtotal]);

  // Auto-remove coupon immediately if cart items drop below its minimum subtotal
  useEffect(() => {
    if (!appliedCoupon) return;
    const rawTotal = subtotal + customizationSubtotal;
    if (rawTotal < (Number(appliedCoupon.min_order_amount) || 0)) {
      const removedCode = appliedCoupon.code;
      const minAmt = Number(appliedCoupon.min_order_amount) || 0;
      const msgEn = `Coupon "${removedCode}" was removed because your item subtotal dropped below ৳${minAmt} (excluding delivery fee).`;
      const msgBn = `ডেলিভারি ফি ছাড়া পণ্যের সাবটোটাল ৳${minAmt}-এর নিচে নেমে যাওয়ায় "${removedCode}" কুপনটি সরিয়ে দেওয়া হয়েছে।`;
      setAppliedCoupon(null);
      setCouponError(lang === 'bn' ? msgBn : msgEn);
      if (rawTotal > 0) {
        toast.info(lang === 'bn' ? msgBn : msgEn);
      }
      try {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
    }
  }, [appliedCoupon, subtotal, customizationSubtotal, lang]);

  const getDeliveryFee = (
    district: string,
    isExpress: boolean,
    isLocalZone?: boolean,
    locationDetails?: {
      thana?: string;
      area?: string;
      freePickupZoneId?: string;
      oxygenZoneId?: string;
      customerLat?: number;
      customerLng?: number;
    }
  ) => {
    const itemsSubtotal = subtotal + customizationSubtotal;
    const orderType =
      hasReadyMadeItems && hasTailoredItems
        ? 'mixed'
        : hasOwnFabricOrSampleInCart
        ? 'tailoring_own_fabric'
        : hasTailoredItems
        ? 'tailoring_shop_fabric'
        : 'ready_made';

    const resolved = resolveDeliveryPricing({
      district,
      thana: locationDetails?.thana,
      area: locationDetails?.area,
      freePickupZoneId:
        locationDetails?.freePickupZoneId ?? (isLocalZone === false ? '__outside_local__' : undefined),
      oxygenZoneId:
        locationDetails?.oxygenZoneId ?? (isLocalZone === false ? '__outside_local__' : undefined),
      customerLat: locationDetails?.customerLat,
      customerLng: locationDetails?.customerLng,
      orderSubtotal: itemsSubtotal,
      orderType,
      needsTailoringPickup: hasOwnFabricOrSampleInCart,
      settings: shopSettings,
    });

    return resolved.fee;
  };

  const getGrandTotal = (
    district: string,
    isExpress: boolean,
    isLocalZone?: boolean,
    locationDetails?: {
      thana?: string;
      area?: string;
      freePickupZoneId?: string;
      oxygenZoneId?: string;
      customerLat?: number;
      customerLng?: number;
    }
  ) => {
    const delivery = getDeliveryFee(district, isExpress, isLocalZone, locationDetails);
    const total = subtotal + customizationSubtotal + delivery - couponDiscount;
    return Math.max(0, total);
  };

  const getCartUsedFabricGaz = (fabricId: string, excludeCartItemId?: string | null) => {
    return cart.reduce((sum, item) => {
      if (excludeCartItemId && item.id === excludeCartItemId) return sum;
      const td = item.tailor_details;
      const itemFabId = td?.selectedShopFabricId || td?.fabricId;
      if (td?.fabricSource === 'shop_fabric' && itemFabId === fabricId) {
        return sum + (Number(td.lengthGaz) || 2.5) * (Number(item.quantity) || 1);
      }
      return sum;
    }, 0);
  };

  const addToCart = (
    product: ReadyMadeProduct,
    variant: ProductVariant,
    selectedCustomizations: SelectedCustomization[],
    quantity: number = 1,
    openDrawer: boolean = true
  ): { success: boolean; message?: string } => {
    const maxStock = Math.max(0, variant.stock_quantity - (variant.reserved_quantity || 0));
    if (maxStock <= 0) {
      return { success: false, message: 'This variant is currently out of stock.' };
    }

    // Check aggregate stock across all cart items sharing the same variant_id
    const totalVariantQtyInCart = cart
      .filter(i => i.item_type !== 'tailored' && i.variant_id === variant.id)
      .reduce((acc, i) => acc + i.quantity, 0);

    if (totalVariantQtyInCart + quantity > maxStock) {
      return {
        success: false,
        message: 'Cannot add more. Maximum available quantity for this item is already in your cart.'
      };
    }

    const sortedCustomizations = [...selectedCustomizations].sort((a, b) => a.group_id.localeCompare(b.group_id));
    const customHash = sortedCustomizations.map(c => `${c.group_id}:${c.option_id}`).join('|');
    const existingIndex = cart.findIndex(
      item =>
        item.item_type !== 'tailored' &&
        item.variant_id === variant.id &&
        item.selected_options.map(c => `${c.group_id}:${c.option_id}`).join('|') === customHash
    );

    const unitPrice = (product.sale_price ?? product.base_price) + variant.price_adjustment;
    const customPriceTotal = sortedCustomizations.reduce((acc, c) => acc + c.price_adjustment, 0);

    if (existingIndex >= 0) {
      const existing = cart[existingIndex];
      const newQty = existing.quantity + quantity;
      const updatedCart = [...cart];
      updatedCart[existingIndex] = {
        ...existing,
        quantity: newQty,
        total_price: (unitPrice + customPriceTotal) * newQty
      };
      setCart(updatedCart);
    } else {
      const department = product.department === 'accessories' ? 'accessories' : 'ready_made';
      const fallbackImg =
        department === 'accessories'
          ? '/images/accessories/wallet.jpg'
          : '/images/ready-made/panjabi-front.jpg';
      const variantImg =
        variant.image_url ||
        (variant.image_id
          ? product.images?.find(i => i.id === variant.image_id)?.image_url
          : undefined);
      const primaryImg =
        variantImg ||
        product.images?.find(i => i.is_primary)?.image_url ||
        product.primary_image ||
        fallbackImg;

      const newItem: ReadyMadeCartItem = {
        id: `rm-cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        cart_id: 'active_cart',
        item_type: 'ready_made',
        department,
        product_id: product.id,
        variant_id: variant.id,
        sku: variant.sku,
        product_name_en: product.name_en,
        product_name_bn: product.name_bn,
        product_slug: product.slug,
        product_image: primaryImg,
        category: product.category,
        selected_size: variant.size,
        selected_color: variant.color,
        selected_color_code: variant.color_code,
        selected_options: sortedCustomizations,
        unit_price: unitPrice,
        customization_total: customPriceTotal,
        total_price: (unitPrice + customPriceTotal) * quantity,
        quantity,
        stock_available: maxStock
      };

      setCart(prev => [newItem, ...prev]);
    }

    if (openDrawer) {
      setIsCartOpen(true);
    }
    return { success: true };
  };

  const addTailoredGarmentToCart = (
    input: TailoredCartInput
  ): { success: boolean; message?: string; itemId?: string } => {
    const {
      garment,
      fabricDetails,
      shopFabric,
      measurements,
      measurementMethod,
      selectedSizePreset,
      referenceClothDetails,
      selectedCustomizations,
      stitchingSpecs,
      pickupAddress,
      deliveryUrgency,
      pricing,
      fullTailorOrder,
      replaceCartItemId,
      openDrawer = false
    } = input;

    const isShopFabric = fabricDetails.fabricSource === 'shop_fabric' && Boolean(shopFabric);
    const lengthGaz = Number(fabricDetails.lengthGaz) || garment.recommendedFabricGaz || 2.5;

    // Preserve existing quantity when editing in place
    const existingItem = replaceCartItemId ? cart.find(i => i.id === replaceCartItemId) : null;
    const itemQuantity = existingItem ? existingItem.quantity : 1;

    // Validate aggregated fabric yardage for store fabric
    if (isShopFabric && shopFabric) {
      const liveFab = fabrics.find(f => f.id === shopFabric.id) || shopFabric;
      const availableGaz = typeof liveFab.stockGaz === 'number' ? liveFab.stockGaz : 100;
      const alreadyUsedGaz = getCartUsedFabricGaz(shopFabric.id, replaceCartItemId);
      const neededGaz = lengthGaz * itemQuantity;
      if (!liveFab.inStock || availableGaz < alreadyUsedGaz + neededGaz) {
        return {
          success: false,
          message: `Insufficient stock for ${shopFabric.nameEn}. Available: ${Math.max(0, Number((availableGaz - alreadyUsedGaz).toFixed(1)))} Gaz.`
        };
      }
    }

    const fabricName = isShopFabric && shopFabric
      ? `${shopFabric.nameEn} (${lengthGaz} Gaz)`
      : 'Customer-Provided Fabric';
    const fabricNameBn = isShopFabric && shopFabric
      ? `${shopFabric.nameBn} (${lengthGaz} গজ)`
      : 'গ্রাহকের নিজস্ব কাপড়';

    const customizationLabels: {
      group: string;
      groupBn?: string;
      option: string;
      optionBn?: string;
      priceDelta?: number;
    }[] = [];

    garment.customizationGroups?.forEach(grp => {
      const selectedOptId = selectedCustomizations[grp.id];
      if (selectedOptId) {
        const opt = grp.options.find(o => o.id === selectedOptId);
        if (opt) {
          customizationLabels.push({
            group: grp.titleEn,
            groupBn: grp.titleBn,
            option: opt.labelEn,
            optionBn: opt.labelBn,
            priceDelta: opt.priceDelta
          });
        }
      }
    });

    let sizeLabel = 'Custom Tape Fit';
    if (measurementMethod === 'preset_size' && selectedSizePreset) {
      sizeLabel = `Standard ${selectedSizePreset.toUpperCase()}`;
    } else if (measurementMethod === 'reference_sample') {
      sizeLabel = referenceClothDetails?.pickupMode === 'photo_only'
        ? 'Photo Reference Fit'
        : 'Sample Garment Pickup';
    } else if (measurementMethod === 'home_technician') {
      sizeLabel = 'Master Home Visit';
    }

    const resolvedFabricCost = isShopFabric ? pricing.fabricCost : 0;
    const resolvedLiningFee = fabricDetails.needLiningAstra ? (pricing.liningFee || 150) : 0;

    const tailorCartDetails: TailoredCartDetails = {
      garmentId: garment.id,
      garmentNameEn: garment.nameEn,
      garmentNameBn: garment.nameBn,
      garmentCategory: garment.categoryEn,
      garmentImage: garment.image,
      gender: garment.gender,
      fabricSource: isShopFabric ? 'shop_fabric' : 'customer_provided',
      fabricId: isShopFabric ? shopFabric?.id : undefined,
      selectedShopFabricId: isShopFabric ? shopFabric?.id : undefined,
      fabricType: isShopFabric && shopFabric ? shopFabric.nameEn : (fabricDetails.fabricType || 'Own Fabric'),
      colorName: isShopFabric && shopFabric ? shopFabric.colorName : (fabricDetails.colorName || 'Own Cloth'),
      fabricName,
      fabricNameBn,
      fabricImage: isShopFabric ? shopFabric?.image : undefined,
      fabricComposition: isShopFabric ? shopFabric?.materialComposition : undefined,
      lengthGaz,
      fabricPricePerGaz: isShopFabric ? shopFabric?.pricePerGaz : 0,
      fabricCost: resolvedFabricCost,
      needLiningAstra: Boolean(fabricDetails.needLiningAstra),
      specialInstructions: fabricDetails.specialInstructions || '',
      stitchingBasePrice: pricing.basePrice,
      customizationTotal: pricing.customizationTotal,
      liningFee: resolvedLiningFee,
      measurementMethod,
      sizePreset: selectedSizePreset,
      selectedSizePreset,
      measurements: { ...measurements },
      referenceClothDetails:
        measurementMethod === 'reference_sample' && referenceClothDetails
          ? { ...referenceClothDetails }
          : undefined,
      selectedCustomizations: { ...selectedCustomizations },
      customizationLabels,
      stitchingSpecs: { ...stitchingSpecs },
      pickupAddress,
      deliveryUrgency,
      fullTailorOrder
    };

    const unitPrice = pricing.basePrice + resolvedFabricCost + resolvedLiningFee;
    const customTotal = pricing.customizationTotal;
    const itemId = existingItem
      ? existingItem.id
      : `tailor-cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const maxTailorQty = isShopFabric && shopFabric
      ? Math.max(1, Math.floor(((fabrics.find(f => f.id === shopFabric.id)?.stockGaz ?? shopFabric.stockGaz ?? 20)) / lengthGaz))
      : 10;

    const newItem: ReadyMadeCartItem = {
      id: itemId,
      cart_id: 'active_cart',
      item_type: 'tailored',
      product_id: garment.id,
      variant_id: existingItem?.variant_id || `tailor-${garment.id}-${Date.now()}`,
      sku: `CUSTOM-${garment.id.toUpperCase()}`,
      product_name_en: garment.nameEn,
      product_name_bn: garment.nameBn,
      product_slug: `tailored-${garment.id}`,
      product_image: (isShopFabric && shopFabric?.image) ? shopFabric.image : (garment.image || '/images/garments/panjabi-kurta.jpg'),
      category: garment.categoryEn || 'Bespoke Tailoring',
      selected_size: sizeLabel,
      selected_color: isShopFabric && shopFabric ? shopFabric.colorName : 'Own Fabric',
      selected_color_code: isShopFabric && shopFabric ? (shopFabric.colorHex || '#2C3A52') : '#2C3A52',
      selected_options: customizationLabels.map(cl => ({
        group_id: cl.group,
        group_name_en: cl.group,
        group_name_bn: cl.groupBn || cl.group,
        option_id: cl.option,
        label_en: `${cl.group}: ${cl.option}`,
        label_bn: `${cl.groupBn || cl.group}: ${cl.optionBn || cl.option}`,
        price_adjustment: cl.priceDelta || 0
      })),
      unit_price: unitPrice,
      customization_total: customTotal,
      total_price: (unitPrice + customTotal) * itemQuantity,
      quantity: itemQuantity,
      stock_available: Math.min(20, maxTailorQty),
      tailor_details: tailorCartDetails
    };

    if (existingItem) {
      setCart(prev => prev.map(i => (i.id === existingItem.id ? newItem : i)));
    } else {
      setCart(prev => [newItem, ...prev]);
    }

    if (openDrawer) {
      setIsCartOpen(true);
    }
    return { success: true, itemId };
  };

  const removeFromCart = (cartItemId: string) => {
    setCart(prev => prev.filter(item => item.id !== cartItemId));
  };

  const updateQuantity = (cartItemId: string, newQuantity: number): { success: boolean; message?: string } => {
    if (newQuantity <= 0) {
      removeFromCart(cartItemId);
      return { success: true };
    }

    const currentCart = cartRef.current;
    const item = currentCart.find(i => i.id === cartItemId);
    if (!item) return { success: false, message: lang === 'bn' ? 'পণ্যটি কার্টে পাওয়া যায়নি।' : 'Item not found in cart.' };

    const effectiveMaxStock =
      typeof item.stock_available === 'number' && Number.isFinite(item.stock_available) && item.stock_available > 0
        ? item.stock_available
        : MAX_UNTRACKED_ITEM_QTY;

    // Aggregated stock check for store-fabric tailored items
    if (item.item_type === 'tailored' && item.tailor_details?.fabricSource === 'shop_fabric') {
      const fabId = item.tailor_details.selectedShopFabricId || item.tailor_details.fabricId;
      if (fabId) {
        const fab = fabrics.find(f => f.id === fabId);
        if (fab && typeof fab.stockGaz === 'number') {
          const otherUsed = currentCart.reduce((sum, ci) => {
            if (ci.id === item.id) return sum;
            const td = ci.tailor_details;
            const itemFabId = td?.selectedShopFabricId || td?.fabricId;
            if (td?.fabricSource === 'shop_fabric' && itemFabId === fabId) {
              return sum + (Number(td.lengthGaz) || 2.5) * (Number(ci.quantity) || 1);
            }
            return sum;
          }, 0);
          const nextNeeded = (Number(item.tailor_details.lengthGaz) || 2.5) * newQuantity;
          if (otherUsed + nextNeeded > fab.stockGaz) {
            return {
              success: false,
              message: lang === 'bn'
                ? `${fab.nameBn || fab.nameEn} কাপড় ${newQuantity} পিসের জন্য পর্যাপ্ত স্টকে নেই।`
                : `Not enough ${fab.nameEn} fabric in stock for ${newQuantity} pieces.`
            };
          }
        }
      }
    }

    // Aggregated stock check across all ready-made cart rows sharing the same variant_id
    if (item.item_type !== 'tailored' && !item.tailor_details) {
      const otherSameVariantQty = currentCart.reduce((sum, i) => {
        if (i.id !== item.id && i.item_type !== 'tailored' && !i.tailor_details && i.variant_id === item.variant_id) {
          return sum + i.quantity;
        }
        return sum;
      }, 0);

      if (otherSameVariantQty + newQuantity > effectiveMaxStock) {
        const remainingForRow = Math.max(0, effectiveMaxStock - otherSameVariantQty);
        return {
          success: false,
          message:
            otherSameVariantQty > 0
              ? lang === 'bn'
                ? `এই সাইজ/রঙের আর মাত্র ${remainingForRow}টি পাওয়া যাবে।`
                : `Only ${remainingForRow} more available for this size/color (counting other customized items in your cart).`
              : lang === 'bn'
                ? `সর্বোচ্চ ${effectiveMaxStock}টি নেওয়া যাবে (বর্তমান স্টক সীমা)।`
                : `Maximum ${effectiveMaxStock} available for this item.`
        };
      }
    } else if (newQuantity > effectiveMaxStock) {
      return {
        success: false,
        message: lang === 'bn'
          ? `সর্বোচ্চ ${effectiveMaxStock}টি অর্ডার করা যাবে।`
          : `Maximum ${effectiveMaxStock} pieces allowed per item.`
      };
    }

    const nextCart = currentCart.map(i => {
      if (i.id === cartItemId) {
        const total_price = (i.unit_price + i.customization_total) * newQuantity;
        return { ...i, quantity: newQuantity, total_price };
      }
      return i;
    });
    cartRef.current = nextCart;
    setCart(nextCart);

    return { success: true };
  };

  const clearCart = () => {
    cartRef.current = [];
    setCart([]);
    setAppliedCoupon(null);
    setCouponError(null);
  };

  const applyCoupon = async (code: string): Promise<boolean> => {
    setCouponError(null);
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setCouponError(lang === 'bn' ? 'অনুগ্রহ করে একটি কুপন কোড লিখুন।' : 'Please enter a coupon code.');
      return false;
    }
    try {
      const currentTotal = subtotal + customizationSubtotal;
      const res = await fetchWithTimeout('/api/ready-made/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: trimmed, amount: currentTotal, subtotal: currentTotal }),
        timeoutMs: 12000,
      });
      const data = await res.json();

      if (!res.ok || !data.success || !data.data) {
        const errMsg =
          (lang === 'bn' ? data.messageBn : data.message) ||
          data.message ||
          (lang === 'bn' ? 'কুপন কোডটি সঠিক নয়।' : 'Invalid coupon code.');
        setCouponError(errMsg);
        return false;
      }

      setAppliedCoupon({
        id: data.data.code,
        code: data.data.code,
        discount_type: data.data.discount_type,
        discount_value: data.data.discount_value,
        min_order_amount: Number(data.data.min_order_amount) || 0,
        max_discount: typeof data.data.max_discount === 'number' ? data.data.max_discount : undefined,
        active: true,
        expires_at: data.data.expires_at || ''
      });
      return true;
    } catch {
      setCouponError(
        lang === 'bn'
          ? 'এই মুহূর্তে কুপন যাচাই করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Could not validate coupon right now. Please try again.'
      );
      return false;
    }
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponError(null);
  };

  const clearCouponError = () => {
    setCouponError(null);
  };

  const contextValue = useMemo(
    () => ({
      cart,
      cartCount,
      hasReadyMadeItems,
      hasTailoredItems,
      hasOwnFabricOrSampleInCart,
      isCartOpen,
      setIsCartOpen,
      isCheckoutOpen,
      setIsCheckoutOpen,
      addToCart,
      addTailoredGarmentToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      appliedCoupon,
      couponDiscount,
      couponError,
      applyCoupon,
      removeCoupon,
      clearCouponError,
      subtotal,
      customizationSubtotal,
      getDeliveryFee,
      getGrandTotal
    }),
    [
      cart,
      cartCount,
      hasReadyMadeItems,
      hasTailoredItems,
      hasOwnFabricOrSampleInCart,
      isCartOpen,
      isCheckoutOpen,
      appliedCoupon,
      couponDiscount,
      couponError,
      subtotal,
      customizationSubtotal,
      fabrics,
      shopSettings
    ]
  );

  return (
    <ReadyMadeCartContext.Provider value={contextValue}>
      {children}
    </ReadyMadeCartContext.Provider>
  );
};

export const useReadyMadeCart = () => {
  const context = useContext(ReadyMadeCartContext);
  if (!context) {
    throw new Error('useReadyMadeCart must be used within a ReadyMadeCartProvider');
  }
  return context;
};
