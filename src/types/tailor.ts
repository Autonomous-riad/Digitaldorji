export type GenderCategory = 'men' | 'women' | 'kids';

export type MeasurementMethod = 'custom_manual' | 'preset_size' | 'reference_sample' | 'home_technician';

export interface FreePickupZone {
  id: string;
  nameEn: string;
  nameBn: string;
  districtId: string;
  thanaId: string;
  enabled: boolean;
  lat?: number;
  lng?: number;
  approxDistanceKm?: number;
  customFee?: number;
  zoneRadiusKm?: number;
}

export type LogisticsStatus = 'assigned' | 'picked_up' | 'on_the_way' | 'delivered';

export interface LogisticsStatusHistoryItem {
  status: LogisticsStatus;
  timestamp: string;
  updatedBy?: string;
  note?: string;
  leg?: 'pickup' | 'delivery';
}

export interface RouteMetricsSummary {
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  calculatedAt: string;
  travelMode?: 'DRIVING';
}

export interface SamplePickupAddress {
  fullName: string;
  phone: string;
  division: string;
  district: string;
  thana: string;
  area: string;
  freePickupZoneId?: string;
  streetAddress: string;
  apartmentFloor?: string;
  pickupDate: string;
  pickupSlot: 'morning' | 'afternoon' | 'evening';
  customerLat?: number;
  customerLng?: number;
  formattedAddress?: string;
  distanceFromShopKm?: number;
  routeSummary?: RouteMetricsSummary;
}

export interface ReferenceClothDetails {
  itemType: string;
  description: string;
  pickupMode: 'runner_pickup' | 'customer_dropoff' | 'courier' | 'photo_only';
  pickupAddressNote?: string;
  adjustmentNotes?: string;
  fitPreference?: 'exact_sample' | 'slightly_slimmer' | 'slightly_looser' | 'custom_adjustments';
  samplePhotoUrl?: string;
  samplePhotos?: string[];
  tagNumber?: string;
  brandOrSizeTag?: string;
  approxDimensions?: Record<string, number>;
  usePhotoAndDimensionsOnly?: boolean;
  selectedPickupZoneId?: string;
  selectedPickupZoneName?: string;
  selectedPickupZoneNameBn?: string;
  samplePickupAddress?: SamplePickupAddress;
  useAsDefaultDelivery?: boolean;
}

export interface MeasurementSchemaField {
  key: string;
  label_bn: string;
  label_en: string;
  required: boolean;
  min: number;
  max: number;
  default?: number;
  diagram?: string;
  image?: string;
  hint_en?: string;
  hint_bn?: string;
  description?: string;
  step?: number;
}

export interface MeasurementSchema {
  fields: MeasurementSchemaField[];
  default_unit?: 'inch' | 'cm';
}

export interface MeasurementField {
  id: string;
  key?: string;
  nameEn: string;
  nameBn: string;
  description: string;
  minInch: number;
  maxInch: number;
  defaultInch: number;
  required?: boolean;
  unit?: string;
  step?: number;
  diagram?: string;
  image?: string;
  category: 'upper' | 'lower' | 'full';
  hintEn: string;
  hintBn: string;
}

export interface GarmentCustomizationOption {
  id: string;
  labelEn: string;
  labelBn: string;
  priceDelta: number; // in BDT ৳
  iconName?: string;
  image?: string;
}

export interface GarmentCustomizationGroup {
  id: string;
  titleEn: string;
  titleBn: string;
  options: GarmentCustomizationOption[];
  defaultOptionId: string;
}

export interface GarmentItem {
  id: string;
  slug?: string;
  nameEn: string;
  nameBn: string;
  gender: GenderCategory;
  categoryEn: string;
  categoryBn: string;
  basePrice: number; // in BDT ৳
  standardDays: number;
  recommendedFabricGaz: number; // in Gaz (গজ)
  image: string;
  popular?: boolean;
  descriptionEn: string;
  descriptionBn: string;
  measurement_schema?: MeasurementSchema;
  measurementFields: MeasurementField[];
  customizationGroups: GarmentCustomizationGroup[];
  sizePresets: {
    [sizeKey: string]: { [fieldId: string]: number };
  };
}

export interface FabricProduct {
  id: string;
  sku: string;
  nameEn: string;
  nameBn: string;
  gender: GenderCategory;
  materialComposition: string; // e.g., '100% Giza Egyptian Long-Staple Cotton'
  materialCategory: string;
  pattern: string;
  patternBn: string;
  colorName: string;
  colorNameBn: string;
  colorHex: string;
  pricePerGaz: number; // in BDT ৳ (1 Gaz = 0.9144 Meters / 1 Yard)
  pricePerMeter: number; // in BDT ৳
  // Admin-only landed cost breakdown per Gaz (stripped from public storefront API responses)
  buyingCostPerGaz?: number;
  transportCostPerGaz?: number;
  packagingCostPerGaz?: number;
  otherCostPerGaz?: number;
  totalUnitCostPerGaz?: number;
  costNotes?: string;
  weightGsm: number; // grams per square meter (e.g. 130 GSM)
  yarnCount: string; // e.g. '80/2 Compact Yarn'
  season: string;
  seasonBn: string;
  opacity: string;
  tactileRating: number; // 1-5 (softness/feel)
  drapeRating: number; // 1-5 (fluidity)
  image: string;
  swatchImage: string;
  descriptionEn: string;
  descriptionBn: string;
  washCareEn: string;
  washCareBn: string;
  suitableGarmentIds: string[];
  inStock: boolean;
  stockGaz?: number; // Available length in Gaz (yards)
  lowStockThresholdGaz?: number;
  featured?: boolean;
  tags: string[];
}

export type OrderType = 'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made' | 'combined_order';

export interface StitchingSpecifications {
  threadColor: string;
  threadColorLabelEn: string;
  threadColorLabelBn: string;
  stitchingType: 'standard_single' | 'double_heavy_duty' | 'amf_pick_stitch' | 'french_seam' | string;
  stitchingTypeLabelEn: string;
  stitchingTypeLabelBn: string;
  buttonType: 'classic_resin' | 'mother_of_pearl' | 'horn_finish' | 'antique_brass' | 'natural_coconut_wood' | 'fabric_potli' | 'matching_resin' | string;
  buttonTypeLabelEn: string;
  buttonTypeLabelBn: string;
  hasMonogram: boolean;
  monogramText?: string;
  monogramPlacement?: 'left_cuff' | 'chest_pocket' | 'waistband' | 'collar_back' | 'collar_inner' | 'shirt_tail' | 'kameez_slit' | string;
  monogramFont?: 'classic_serif' | 'modern_sans' | 'modern_script' | 'script_cursive' | 'bold_block' | 'block_bold' | string;
  monogramColor?: string;
  fitSilhouette?: 'slim' | 'regular' | 'comfort';
}

export interface FabricDetails {
  fabricSource: 'shop_fabric' | 'customer_provided';
  hasFabricAtHome: boolean;
  fabricType: string;
  colorName: string;
  lengthGaz: number;
  needLiningAstra: boolean;
  liningType?: string;
  specialInstructions?: string;
  fabricPhotoUrl?: string;
  fabricPhotos?: string[];
  
  // When chosen from shop catalog:
  selectedShopFabricId?: string;
  selectedShopFabric?: FabricProduct;
  fabricCost?: number;
  
  // Advanced stitching details
  stitchingSpecs?: StitchingSpecifications;
}

export interface PickupAddress {
  fullName: string;
  phone: string;
  division: string;
  district: string;
  thana: string;
  area: string;
  streetAddress: string;
  apartmentFloor: string;
  landmark?: string;
  pickupDate: string;
  pickupSlot: 'morning' | 'afternoon' | 'evening';
  oxygenZoneId?: string;
  freePickupZoneId?: string;
  customerLat?: number;
  customerLng?: number;
  formattedAddress?: string;
  distanceFromShopKm?: number;
  routeSummary?: RouteMetricsSummary;
  pinQuality?: 'verified' | 'approximate' | 'needs_review';
  pinWarningNote?: string;
  mapFallbackAccepted?: boolean;
}

export interface DeliveryAddress {
  fullName: string;
  phone: string;
  division: string;
  district: string;
  thana: string;
  area: string;
  streetAddress: string;
  apartmentFloor: string;
  landmark?: string;
  oxygenZoneId?: string;
  freePickupZoneId?: string;
  customerLat?: number;
  customerLng?: number;
  formattedAddress?: string;
  distanceFromShopKm?: number;
  routeSummary?: RouteMetricsSummary;
  pinQuality?: 'verified' | 'approximate' | 'needs_review';
  pinWarningNote?: string;
  mapFallbackAccepted?: boolean;
}

export type DeliveryUrgency = 'standard' | 'express' | 'urgent';

export interface DeliverySpeedOption {
  id: DeliveryUrgency;
  titleEn: string;
  titleBn: string;
  days: number;
  extraFee: number;
  badge?: string;
}

export type PaymentMethod = 'sslcommerz' | 'bkash' | 'nagad' | 'rocket' | 'manual_mfs' | 'cod' | 'pay_after_pickup';

export type OrderStage = 
  | 'pickup_scheduled'
  | 'deliveryman_enroute_pickup'
  | 'fabric_received_at_shop'
  | 'cutting_in_progress'
  | 'stitching_in_progress'
  | 'quality_and_ironing'
  | 'out_for_delivery'
  | 'delivered';

export interface OrderStatusHistory {
  stage: OrderStage;
  timestamp: string;
  noteEn: string;
  noteBn: string;
}

export interface TailorOrder {
  id: string;
  orderNumber: string;
  orderType?: OrderType;
  orderTypeLabelEn?: string;
  orderTypeLabelBn?: string;
  hasAccessories?: boolean;
  isAccessoriesOnly?: boolean;
  userId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  isGuest?: boolean;
  isDemo?: boolean;
  isFictionalDemo?: boolean;
  createdAt: string;
  updatedAt?: string;
  garment: GarmentItem;
  gender: GenderCategory;
  measurementMethod: MeasurementMethod;
  measurements: { [fieldId: string]: number };
  selectedSizePreset?: string;
  referenceClothDetails?: ReferenceClothDetails;
  selectedCustomizations: { [groupId: string]: string };
  fabricDetails: FabricDetails;
  pickupAddress: PickupAddress;
  deliverySameAsPickup?: boolean;
  deliveryAddress?: DeliveryAddress;
  deliveryUrgency: DeliveryUrgency;
  estimatedDeliveryDate: string;
  estimatedDeliveryLabelEn?: string;
  estimatedDeliveryLabelBn?: string;
  deliveryTier?: 'local_zone' | 'chattogram_district' | 'outside_chattogram';
  distanceFromShopKm?: number;
  deliveryMode?: 'local_rider' | 'nationwide_courier';
  courierName?: string;
  courierTrackingNumber?: string;
  
  // Pricing breakdown (in BDT ৳)
  basePrice: number;
  customizationTotal: number;
  fabricCost?: number;
  liningFee: number;
  deliverySpeedFee: number;
  doorstepPickupFee: number;
  deliveryFee?: number;
  discountAmount: number;
  appliedPromoCode?: string;
  grandTotal: number;
  
  paymentMethod: PaymentMethod;
  paymentStatus: 'pending' | 'paid' | 'advance_paid' | 'pay_on_delivery' | 'cod_pending' | 'cod_collected' | 'failed' | 'cancelled' | 'refunded' | string;
  paymentTrxId?: string;
  advanceOption?: 'full' | 'advance';
  advancePercent?: number;
  advancePaid?: number;
  paidAmount?: number;
  balanceDue?: number;
  dueAmount?: number;
  payableAmount?: number;
  latestTranId?: string;
  refundedAmount?: number;
  cardType?: string;
  cardIssuer?: string;
  
  currentStage: OrderStage;
  statusHistory: OrderStatusHistory[];
  logisticsStatus?: LogisticsStatus;
  logisticsStatusHistory?: LogisticsStatusHistoryItem[];
  pickupRouteSummary?: RouteMetricsSummary;
  deliveryRouteSummary?: RouteMetricsSummary;
  
  assignedDeliveryMan?: {
    name: string;
    phone: string;
    vehicleNumber: string;
    photoUrl?: string;
  };
  masterTailorName?: string;
  tailorNotes?: string;
  measurements_snapshot?: any;
  idempotencyKey?: string;
  isReadyMade?: boolean;
  items?: any[];
  deliveryPreference?: 'combined' | 'split';
  pickupSchedule?: {
    pickupDate: string;
    pickupSlot: 'morning' | 'afternoon' | 'evening';
    differentPickupAddress?: boolean;
    pickupAddress?: string;
    pickupDistrict?: string;
    pickupArea?: string;
    pickupZoneId?: string;
  } | null;
  childTailoringOrders?: Array<{
    id: string;
    orderNumber: string;
    orderType: string;
    garmentNameEn: string;
    garmentNameBn: string;
    garmentImage: string;
    fabricSource: 'shop_fabric' | 'customer_provided';
    fabricName?: string;
    currentStage: string;
    estimatedDeliveryDate?: string;
    grandTotal: number;
  }>;
}

export interface SavedMeasurementProfile {
  id: string;
  profileName: string;
  personName: string;
  gender: GenderCategory;
  garmentId: string;
  garmentName: string;
  measurements: { [fieldId: string]: number };
  unit?: 'inch' | 'cm';
  isDefault?: boolean;
  notes?: string;
  updatedAt: string;
  createdAt?: string;
}
