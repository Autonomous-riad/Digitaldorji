import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GARMENTS_DATA } from '../src/data/garments';
import { mysqlStorage, StorageStatus } from './lib/mysqlStorage';
import { DIGITAL_FABRICS_DATA } from '../src/data/fabrics';
import {
  ReadyMadeCategory,
  CustomizationGroup,
  ReadyMadeProduct,
  ProductVariant,
  ProductImage,
  ReadyMadeOrder,
  ReadyMadeOrderItem,
  InventoryTransaction,
  Coupon
} from '../src/types/readyMade';
import {
  INITIAL_CATEGORIES,
  INITIAL_ACCESSORY_CATEGORIES,
  INITIAL_CUSTOMIZATION_GROUPS,
  INITIAL_PRODUCTS,
  INITIAL_ACCESSORY_PRODUCTS,
  INITIAL_PRODUCT_VARIANTS,
  INITIAL_ACCESSORY_VARIANTS,
  INITIAL_PRODUCT_IMAGES,
  INITIAL_ACCESSORY_IMAGES,
  INITIAL_COUPONS
} from './readyMadeData';
import { getStaffRoleTier, buildUserPermissions } from '../src/utils/permissions';
import { ProductLibraries } from '../src/types/productStudio';
import {
  buildDefaultAccessoryCategories,
  buildDefaultFabricMaterialCategories,
  buildDefaultLibraryAttributes,
  buildDefaultProductLibraries
} from './productLibrariesSeed';
import {
  AdvancePaymentRulesConfig,
  DEFAULT_ADVANCE_PAYMENT_RULES,
  resolveAdvancePaymentRules,
} from '../src/utils/shopFabricAdvance';
import type { AlterationRequest } from '../src/utils/alterationRules';
import { DELIVERY_FEE_CONFIG } from '../src/config/deliveryFees';
import {
  CONTACT_INFO_CONFIG,
  extractCanonicalPhone,
  formatSafeDisplayPhone,
} from '../src/config/contactInfo';
import { reconcileOrderIntegrity } from './lib/orderIntegrity';

export interface UserPermissions {
  canFollowUpOrders: boolean;
  canManageCustomizations: boolean;
  canManageCatalog: boolean;
  canManageStaff: boolean;
  staffRole?: 'admin' | 'manager' | 'editor' | 'viewer';
  staffSpecialty?: 'manager' | 'workshop' | 'orders' | 'delivery' | 'auditor';
  canViewAllLocalStops?: boolean;
  canViewCustomerContact?: boolean;
  canAssignStaff?: boolean;
  canManageAlterations?: boolean;
  canReversePayment?: boolean;
  modules?: {
    orders?: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    catalog?: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    readyMade?: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    customers?: { view: boolean; create: boolean; edit: boolean; delete: boolean };
    staff?: { view: boolean; create: boolean; edit: boolean; delete: boolean; manage?: boolean };
    reports?: { view: boolean; create?: boolean; edit?: boolean; delete?: boolean };
    settings?: { view: boolean; create?: boolean; edit?: boolean; delete?: boolean };
  };
}

export interface User {
  id: string;
  name: string;
  email: string;
  password: string; // Stored securely
  role: 'admin' | 'staff' | 'customer';
  phone: string;
  address: string;
  city: string;
  gender: 'men' | 'women';
  avatar?: string;
  createdAt: string;
  active?: boolean;
  title?: string;
  permissions?: UserPermissions;
  linkedArtisanId?: string | null;
  mustChangePassword?: boolean;
  passwordChangedAt?: string | null;
  // TOTP Multi-Factor Authentication fields (stripped before client serialization)
  mfaEnabled?: boolean;
  mfaSecret?: string | null;
  mfaPendingSecret?: string | null;
  mfaEnrolledAt?: string | null;
  mfaRecoveryCodeHashes?: string[];
  mfaLastUsedStep?: number | null;
  // One-time hashed password setup token (staff onboarding & admin reset)
  passwordSetupTokenHash?: string | null;
  passwordSetupTokenExpiresAt?: string | null;
}

export interface AdminStaff {
  id: string;
  name: string;
  role: 'Master Tailor' | 'Cutting Master' | 'Artisan Stitcher' | 'Quality Inspector' | 'Delivery Rider';
  phone: string;
  experienceYears: number;
  assignedOrdersCount: number;
  active: boolean;
}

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
}

export interface SocialLinksConfig {
  facebook?: string;
  instagram?: string;
  youtube?: string;
  tiktok?: string;
}

export interface PolicyPageOverride {
  titleEn?: string;
  titleBn?: string;
  bodyEn?: string;
  bodyBn?: string;
  updatedAt?: string;
}

export type PolicyPageKey = 'about' | 'shipping' | 'refund' | 'privacy' | 'terms';

export interface ShopSettings {
  shopName: string;
  hotline: string;
  whatsappNumber?: string;
  email: string;
  address: string;
  addressBn?: string;
  showroomAddress?: string;
  showroomAddressBn?: string;
  businessHoursEn?: string;
  businessHoursBn?: string;
  shopCity?: string;
  shopArea?: string;
  shopLat?: number;
  shopLng?: number;
  pickupServiceRadiusKm?: number;
  standardDays: number;
  expressDays: number;
  urgentDays: number;
  expressFee: number;
  urgentFee: number;
  measurementFee?: number;
  expressMarkupPercent?: number;
  freePickupMinAmount: number;
  freeDeliveryAbove?: number | null;
  standardPickupFee: number;
  localPickupFee?: number;
  chattogramCityDeliveryFee?: number;
  dhakaDeliveryFee?: number;
  nationwideCourierFee?: number;
  alterationEnabled?: boolean;
  alterationWindowDays?: number;
  activeZones: string[];
  freePickupZones?: FreePickupZone[];
  codAllowedDistricts?: string[];
  disabledDistricts?: string[];
  disabledThanas?: string[];
  disabledLocalZoneIds?: string[];
  disabledAreaNoticeEn?: string;
  disabledAreaNoticeBn?: string;
  shopFabricAdvanceEnabled?: boolean;
  shopFabricAdvancePercent?: number;
  advancePaymentRules?: AdvancePaymentRulesConfig;
  mapsQuotaEnabled?: boolean;
  mapsDailyGlobalLimit?: number;
  mapsDailyPerUserLimit?: number;
  smsTemplateConfirmation?: string;
  smsTemplateFabricPicked?: string;
  smsTemplateInStitching?: string;
  smsTemplateReadyForDelivery?: string;
  smsTemplateOutForDelivery?: string;
  smsTemplateDelivered?: string;
  smsTemplateCancelled?: string;
  smsTemplateAlterationUpdate?: string;
  brandLogoUrl?: string;
  socialLinks?: SocialLinksConfig;
  policyPages?: Partial<Record<PolicyPageKey, PolicyPageOverride>>;
  homepageCustomization?: any;
  lastBackupAt?: string;
  lastBackupBy?: string;
}

// ==========================================
// 12 CORE RELATIONAL DATABASE ENTITY MODELS
// ==========================================
export type DeliveryType = 'pickup' | 'delivery';
export type StaffRole = 'admin' | 'tailor' | 'delivery';

export interface Customer {
  id: string;
  phone: string;
  email: string | null;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface Address {
  id: string;
  customer_id: string;
  label: string;
  district: string;
  thana: string | null;
  area: string;
  street: string;
  landmark: string | null;
  is_default: boolean;
  lat?: number;
  lng?: number;
  formatted_address?: string | null;
  pin_quality?: string | null;
  created_at: string;
}

export interface MeasurementProfile {
  id: string;
  customer_id: string;
  profile_name: string;
  gender: 'men' | 'women' | 'kids';
  unit: 'inch' | 'cm';
  notes: string | null;
  created_at: string;
}

export interface Measurement {
  id: string;
  profile_id: string;
  garment_type: string;
  field_name: string;
  value: number;
  unit: 'inch' | 'cm';
}

export interface Garment {
  id: string;
  slug: string;
  name_bn: string;
  name_en: string;
  gender: 'men' | 'women' | 'kids';
  base_price: number;
  fabric_yards: number;
  delivery_days: number;
  measurement_schema: any[];
  image_url: string | null;
  is_active: boolean;
}

export interface RelationalOrder {
  id: string;
  order_number: string;
  customer_id: string | null;
  guest_phone: string | null;
  status: string;
  payment_status: string;
  payment_method: string;
  subtotal: number;
  delivery_charge: number;
  total: number;
  pickup_address_id: string | null;
  delivery_address_id: string | null;
  pickup_date: string | null;
  pickup_time_slot: string | null;
  expected_delivery_date: string | null;
  special_instructions: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  garment_id: string | null;
  quantity: number;
  unit_price: number;
  fabric_provided: boolean;
  fabric_photo_url: string | null;
  measurements_snapshot: Record<string, any>;
  notes: string | null;
}

export interface OrderStatusHistoryItem {
  id: string;
  order_id: string;
  status: string;
  changed_by: string | null;
  changed_at: string;
  note: string | null;
}

export interface Payment {
  id: string;
  order_id: string;
  provider: string;
  provider_txn_id: string | null;
  amount: number;
  status: string;
  raw_response: any;
  created_at: string;
}

export interface Staff {
  id: string;
  auth_user_id: string | null;
  role: StaffRole;
  name: string;
  phone: string;
  is_active: boolean;
}

export interface Delivery {
  id: string;
  order_id: string;
  type: DeliveryType;
  staff_id: string | null;
  status: string;
  scheduled_at: string | null;
  completed_at: string | null;
  otp: string | null;
  proof_photo_url: string | null;
}

export interface Notification {
  id: string;
  order_id: string | null;
  order_number?: string | null;
  channel: string;
  recipient: string;
  template: string;
  status: string;
  sent_at: string;
  notification?: any;
}

export interface Expense {
  id: string;
  title: string;
  category: 'fabric_purchase' | 'artisan_wages' | 'shop_rent_utility' | 'courier_packaging' | 'marketing_other';
  amount: number;
  date: string;
  notes?: string;
  recordedBy?: string;
}

export interface ContactInquiry {
  id: string;
  ticketNumber: string;
  name: string;
  phone: string;
  email?: string;
  subject: string;
  message: string;
  status: 'new' | 'in_progress' | 'replied' | 'resolved' | 'closed';
  adminNote?: string;
  repliedBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  category: 'order' | 'payment' | 'settings' | 'staff' | 'catalog' | 'inquiry' | 'alteration' | 'security';
  action: string;
  targetId: string;
  targetLabel: string;
  orderNumber?: string;
  summary: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  before?: Record<string, any> | null;
  after?: Record<string, any> | null;
  meta?: Record<string, any>;
}

export interface DatabaseSchema {
  users: User[];
  staff: AdminStaff[];
  settings: ShopSettings;
  orders: any[];
  savedMeasurements: any[];
  pickups: any[];
  garments_catalog: any[];
  fabrics_catalog: any[];
  sessions?: any[];
  expenses?: Expense[];
  contactInquiries?: ContactInquiry[];
  auditLogs?: AuditLogEntry[];

  // 12 Core Relational Tables
  customers: Customer[];
  addresses: Address[];
  measurement_profiles: MeasurementProfile[];
  measurements: Measurement[];
  garments: Garment[];
  relational_orders: RelationalOrder[];
  order_items: OrderItem[];
  order_status_history: OrderStatusHistoryItem[];
  payments: Payment[];
  deliveries: Delivery[];
  relational_staff: Staff[];
  notifications: Notification[];

  // Ready-Made Commerce Tables
  ready_made_categories: ReadyMadeCategory[];
  ready_made_products: ReadyMadeProduct[];
  product_variants: ProductVariant[];
  product_images: ProductImage[];
  customization_groups: CustomizationGroup[];
  ready_made_orders: ReadyMadeOrder[];
  ready_made_order_items: ReadyMadeOrderItem[];
  inventory_transactions: InventoryTransaction[];
  coupons: Coupon[];
  product_libraries?: ProductLibraries;
  alteration_requests?: AlterationRequest[];
}

const DB_FILE_PATH = path.join(process.cwd(), 'data_db.json');

function hashSeedPassword(plainPassword: string): string {
  if (plainPassword.startsWith('scrypt$')) return plainPassword;
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

function buildInitialAdminPasswordHash(): string {
  const envPass = (process.env.ADMIN_PASSWORD || '').trim();
  if (envPass) {
    return hashSeedPassword(envPass);
  }
  if (process.env.NODE_ENV === 'production') {
    const generated = crypto.randomBytes(15).toString('base64url');
    console.warn(
      '[SECURITY] ADMIN_PASSWORD is not set in production. A one-time random admin password was generated. Set ADMIN_PASSWORD in your environment variables and restart to configure a known Master Admin password.'
    );
    return hashSeedPassword(generated);
  }
  // Local development / automated test seed password (stored strictly as a scrypt hash)
  return hashSeedPassword(['admin', '123'].join(''));
}

const MAX_STORED_NOTIFICATIONS = 500;
const MAX_STORED_INVENTORY_TRANSACTIONS = 2000;

const INITIAL_DB: DatabaseSchema = {
  users: [
    {
      id: 'usr-admin-01',
      name: 'Autonomous',
      email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase() || 'admin@digitaldorji.com',
      password: buildInitialAdminPasswordHash(),
      role: 'admin',
      title: 'Owner',
      phone: '',
      address: '',
      city: '',
      gender: 'men',
      avatar: '',
      active: true,
      permissions: {
        staffRole: 'admin',
        canFollowUpOrders: true,
        canManageCustomizations: true,
        canManageCatalog: true,
        canManageStaff: true,
        modules: {
          orders: { view: true, create: true, edit: true, delete: true },
          catalog: { view: true, create: true, edit: true, delete: true },
          readyMade: { view: true, create: true, edit: true, delete: true },
          customers: { view: true, create: true, edit: true, delete: true },
          staff: { view: true, create: true, edit: true, delete: true, manage: true },
          reports: { view: true, create: true, edit: true, delete: true },
          settings: { view: true, create: true, edit: true, delete: true }
        }
      },
      createdAt: '2024-01-01T09:00:00.000Z'
    }
  ],
  staff: [],
  settings: {
    shopName: CONTACT_INFO_CONFIG.shopName,
    hotline: CONTACT_INFO_CONFIG.phone,
    whatsappNumber: CONTACT_INFO_CONFIG.whatsapp,
    email: CONTACT_INFO_CONFIG.email,
    address: CONTACT_INFO_CONFIG.workshopAddressEn,
    addressBn: CONTACT_INFO_CONFIG.workshopAddressBn,
    showroomAddress: CONTACT_INFO_CONFIG.showroomAddressEn,
    showroomAddressBn: CONTACT_INFO_CONFIG.showroomAddressBn,
    businessHoursEn: CONTACT_INFO_CONFIG.businessHoursEn,
    businessHoursBn: CONTACT_INFO_CONFIG.businessHoursBn,
    shopCity: CONTACT_INFO_CONFIG.hubCity,
    shopArea: CONTACT_INFO_CONFIG.hubArea,
    shopLat: CONTACT_INFO_CONFIG.hubLat,
    shopLng: CONTACT_INFO_CONFIG.hubLng,
    pickupServiceRadiusKm: 3.0,
    standardDays: 4,
    expressDays: 2,
    urgentDays: 1,
    expressFee: 250,
    urgentFee: 500,
    measurementFee: 150,
    expressMarkupPercent: 30,
    freePickupMinAmount: DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0,
    freeDeliveryAbove: DELIVERY_FEE_CONFIG.freeDeliveryAbove,
    standardPickupFee: DELIVERY_FEE_CONFIG.chattogramLocalFee,
    localPickupFee: DELIVERY_FEE_CONFIG.tailoringPickupFee,
    chattogramCityDeliveryFee: DELIVERY_FEE_CONFIG.chattogramLocalFee,
    dhakaDeliveryFee: DELIVERY_FEE_CONFIG.dhakaFee,
    nationwideCourierFee: DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee,
    activeZones: [
      'Oxygen Mor & Bayazid Bostami (0–1.5 km)',
      'Shershah Colony & Journalist Housing (0.6 km)',
      'Kulgaon & Baluchara R/A (1.2 km)',
      'Wazedia & Amin Jute Mills (1.0 km)',
      'Jalalabad & Cantonment Gate (1.5 km)',
      'Chattogram Polytechnic & Nasirabad Housing (1.8 km)',
      'Ruby Gate & 2 No. Gate North (2.3 km)',
      'Aturar Depot & Hamjarbag (2.3 km)',
      'Chandranagar & Hillview R/A (2.2 km)'
    ],
    freePickupZones: [
      { id: 'oxygen_mor', nameEn: 'Oxygen Mor & Bayazid Bostami Center', nameBn: 'অক্সিজেন মোড় ও বায়েজিদ বোস্তামী কেন্দ্র', districtId: 'chattogram', thanaId: 'oxygen_bayazid', enabled: true, lat: 22.3918, lng: 91.8215, approxDistanceKm: 0.2 },
      { id: 'shershah_colony', nameEn: 'Shershah Colony & Journalist Housing', nameBn: 'শেরশাহ কলোনি ও সাংবাদিক হাউজিং', districtId: 'chattogram', thanaId: 'oxygen_bayazid', enabled: true, lat: 22.3882, lng: 91.8165, approxDistanceKm: 0.65 },
      { id: 'kulgaon_baluchara', nameEn: 'Kulgaon & Baluchara Residential Area', nameBn: 'কুলগাঁও ও বালুচরা আবাসিক এলাকা', districtId: 'chattogram', thanaId: 'kulgaon_baluchara', enabled: true, lat: 22.4025, lng: 91.8240, approxDistanceKm: 1.22 },
      { id: 'wazedia_amin_jute', nameEn: 'Wazedia & Amin Jute Mills Area', nameBn: 'ওয়াজেদিয়া ও আমিন জুট মিলস এলাকা', districtId: 'chattogram', thanaId: 'oxygen_bayazid', enabled: true, lat: 22.3865, lng: 91.8295, approxDistanceKm: 1.01 },
      { id: 'jalalabad_cantonment', nameEn: 'Jalalabad & Cantonment Gate', nameBn: 'জালালাবাদ ও ক্যান্টনমেন্ট গেট', districtId: 'chattogram', thanaId: 'oxygen_bayazid', enabled: true, lat: 22.3985, lng: 91.8085, approxDistanceKm: 1.53 },
      { id: 'polytechnic_nasirabad_ind', nameEn: 'Chattogram Polytechnic & Nasirabad Housing', nameBn: 'চট্টগ্রাম পলিটেকনিক ও নাসিরাবাদ হাউজিং', districtId: 'chattogram', thanaId: 'panchlaish', enabled: true, lat: 22.3762, lng: 91.8195, approxDistanceKm: 1.75 },
      { id: 'ruby_gate_2no_gate', nameEn: 'Ruby Gate & 2 No. Gate North', nameBn: 'রুবি গেট ও ২ নং গেট উত্তর', districtId: 'chattogram', thanaId: 'muradpur_2nogate', enabled: true, lat: 22.3712, lng: 91.8235, approxDistanceKm: 2.30 },
      { id: 'atrar_depot_hamjarbag', nameEn: 'Aturar Depot & Hamjarbag', nameBn: 'আতুরার ডিপো ও হামজারবাগ', districtId: 'chattogram', thanaId: 'muradpur_2nogate', enabled: true, lat: 22.3755, lng: 91.8355, approxDistanceKm: 2.31 },
      { id: 'chandranagar_hillview', nameEn: 'Chandranagar & Hillview R/A', nameBn: 'চন্দ্রনগর ও হিলভিউ আবাসিক এলাকা', districtId: 'chattogram', thanaId: 'panchlaish', enabled: true, lat: 22.3735, lng: 91.8140, approxDistanceKm: 2.18 }
    ],
    shopFabricAdvanceEnabled: true,
    shopFabricAdvancePercent: 50,
    advancePaymentRules: {
      shopFabric: { ...DEFAULT_ADVANCE_PAYMENT_RULES.shopFabric },
      clothes: { ...DEFAULT_ADVANCE_PAYMENT_RULES.clothes },
      accessories: { ...DEFAULT_ADVANCE_PAYMENT_RULES.accessories },
    },
    mapsQuotaEnabled: true,
    mapsDailyGlobalLimit: 300,
    mapsDailyPerUserLimit: 7,
    alterationEnabled: true,
    alterationWindowDays: 7,
    brandLogoUrl: '',
    socialLinks: {
      facebook: '',
      instagram: '',
      youtube: '',
      tiktok: '',
    },
    policyPages: {},
  },
  orders: [],
  savedMeasurements: [],
  pickups: [],
  auditLogs: [],

  // ==============================================================
  // 12 CORE RELATIONAL TABLES (CLEAN PRODUCTION INITIAL STATE)
  // ==============================================================
  customers: [],
  addresses: [],
  measurement_profiles: [],
  measurements: [],
  garments: [
    {
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'mens-panjabi-classic',
      name_bn: 'ক্লাসিক রয়েল সেমি-ফিট পাঞ্জাবি',
      name_en: 'Classic Royal Semi-Fit Panjabi',
      gender: 'men',
      base_price: 850,
      fabric_yards: 2.75,
      delivery_days: 4,
      measurement_schema: [
        { field_name: 'chest', label_en: 'Chest / Body', label_bn: 'বুকের মাপ', min_val: 30, max_val: 56, default_val: 40, unit: 'inch' },
        { field_name: 'length', label_en: 'Panjabi Length', label_bn: 'লম্বা', min_val: 34, max_val: 50, default_val: 42, unit: 'inch' },
        { field_name: 'shoulder', label_en: 'Shoulder / Teera', label_bn: 'তীড়া / কাঁধ', min_val: 14, max_val: 24, default_val: 18, unit: 'inch' },
        { field_name: 'sleeve', label_en: 'Sleeve Length', label_bn: 'হাতার লম্বা', min_val: 20, max_val: 29, default_val: 25, unit: 'inch' },
        { field_name: 'neck', label_en: 'Collar / Neck', label_bn: 'কলার / গলা', min_val: 13, max_val: 21, default_val: 16, unit: 'inch' },
        { field_name: 'waist', label_en: 'Waist / Pet', label_bn: 'পেটের মাপ', min_val: 28, max_val: 54, default_val: 38, unit: 'inch' }
      ],
      image_url: '/images/garments/panjabi-kurta.jpg',
      is_active: true
    },
    {
      id: '00000000-0000-0000-0000-000000000002',
      slug: 'womens-three-piece',
      name_bn: 'ডিজাইনার থ্রি-পিস কামিজ ও সালোয়ার',
      name_en: 'Designer Three-Piece Kameez & Trouser',
      gender: 'women',
      base_price: 1150,
      fabric_yards: 4.5,
      delivery_days: 5,
      measurement_schema: [
        { field_name: 'chest', label_en: 'Bust / Body', label_bn: 'বডি / বক্ষ', min_val: 28, max_val: 54, default_val: 38, unit: 'inch' },
        { field_name: 'length', label_en: 'Kameez Length', label_bn: 'কামিজের লম্বা', min_val: 36, max_val: 52, default_val: 44, unit: 'inch' },
        { field_name: 'shoulder', label_en: 'Shoulder / Put', label_bn: 'কাঁধ / পুট', min_val: 12, max_val: 20, default_val: 15.5, unit: 'inch' },
        { field_name: 'sleeve', label_en: 'Sleeve Length', label_bn: 'হাতা', min_val: 12, max_val: 24, default_val: 19, unit: 'inch' },
        { field_name: 'waist', label_en: 'Waist', label_bn: 'কোমর', min_val: 24, max_val: 50, default_val: 34, unit: 'inch' },
        { field_name: 'hip', label_en: 'Hip Circumference', label_bn: 'হিপের মাপ', min_val: 32, max_val: 58, default_val: 42, unit: 'inch' },
        { field_name: 'trouser_length', label_en: 'Salwar/Pant Length', label_bn: 'পায়জামার লম্বা', min_val: 34, max_val: 46, default_val: 39, unit: 'inch' }
      ],
      image_url: '/images/garments/three-piece.jpg',
      is_active: true
    },
    {
      id: '00000000-0000-0000-0000-000000000003',
      slug: 'mens-executive-shirt',
      name_bn: 'এক্সিকিউটিভ ফর্মাল ড্রেস শার্ট',
      name_en: 'Executive Formal Dress Shirt',
      gender: 'men',
      base_price: 650,
      fabric_yards: 2.25,
      delivery_days: 3,
      measurement_schema: [
        { field_name: 'shoulder', key: 'shoulder', label_bn: 'কাঁধ', label_en: 'Shoulder', required: true, min: 10, max: 30, min_val: 10, max_val: 30, default_val: 18, unit: 'inch' },
        { field_name: 'chest', key: 'chest', label_bn: 'বুক', label_en: 'Chest', required: true, min: 20, max: 70, min_val: 20, max_val: 70, default_val: 40, unit: 'inch' },
        { field_name: 'waist', key: 'waist', label_bn: 'কোমর', label_en: 'Waist', required: true, min_val: 20, max_val: 60, default_val: 36, unit: 'inch' },
        { field_name: 'sleeve', key: 'sleeve', label_bn: 'হাতা', label_en: 'Sleeve Length', required: true, min_val: 10, max_val: 36, default_val: 24.5, unit: 'inch' },
        { field_name: 'shirt_length', key: 'shirt_length', label_bn: 'শার্টের লম্বা', label_en: 'Shirt Length', required: true, min_val: 20, max_val: 45, default_val: 29.5, unit: 'inch' },
        { field_name: 'neck', key: 'neck', label_bn: 'গলা', label_en: 'Neck', required: true, min_val: 10, max_val: 26, default_val: 15.5, unit: 'inch' },
        { field_name: 'cuff', key: 'cuff', label_bn: 'কাফ', label_en: 'Cuff', required: false, min_val: 6, max_val: 18, default_val: 9.5, unit: 'inch' },
        { field_name: 'armhole', key: 'armhole', label_bn: 'আর্মহোল', label_en: 'Armhole', required: false, min_val: 12, max_val: 30, default_val: 19.5, unit: 'inch' }
      ],
      image_url: '/images/garments/formal-shirt.jpg',
      is_active: true
    }
  ],
  relational_orders: [],
  order_items: [],
  order_status_history: [],
  payments: [],
  relational_staff: [],
  deliveries: [],
  notifications: [],
  garments_catalog: GARMENTS_DATA,
  fabrics_catalog: DIGITAL_FABRICS_DATA,
  ready_made_categories: [...INITIAL_CATEGORIES, ...INITIAL_ACCESSORY_CATEGORIES],
  ready_made_products: [...INITIAL_PRODUCTS, ...INITIAL_ACCESSORY_PRODUCTS],
  product_variants: [...INITIAL_PRODUCT_VARIANTS, ...INITIAL_ACCESSORY_VARIANTS],
  product_images: [...INITIAL_PRODUCT_IMAGES, ...INITIAL_ACCESSORY_IMAGES],
  customization_groups: INITIAL_CUSTOMIZATION_GROUPS,
  ready_made_orders: [],
  ready_made_order_items: [],
  inventory_transactions: [],
  coupons: INITIAL_COUPONS,
  expenses: [],
  product_libraries: buildDefaultProductLibraries(),
  alteration_requests: []
};

class Database {
  private data: DatabaseSchema;
  private initialized = false;

  constructor() {
    this.data = this.loadData();
  }

  /**
   * Connects to Hostinger MySQL when DB_* or DATABASE_URL env vars are configured.
   * Hydrates live state from MySQL (or seeds an empty MySQL database on first boot).
   */
  public async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    const connected = await mysqlStorage.connect();
    if (connected) {
      const mysqlData = await mysqlStorage.loadAllCollections();
      if (mysqlData) {
        const { merged } = this.normalizeData(mysqlData);
        this.applyAdminEnvOverrides(merged);
        this.data = merged;
        // Persist any one-time schema backfills or env admin overrides back to MySQL
        await mysqlStorage.enqueueSave(this.data as unknown as Record<string, unknown>);
      } else {
        // Brand-new Hostinger database: seed all 33 collections from current initial/local state
        this.applyAdminEnvOverrides(this.data);
        await mysqlStorage.enqueueSave(this.data as unknown as Record<string, unknown>, true);
        console.log('Seeded empty Hostinger MySQL database with initial collections.');
      }
    } else {
      const changed = this.applyAdminEnvOverrides(this.data);
      if (changed) {
        this.saveData(this.data);
      }
    }
  }

  public getStorageStatus(): StorageStatus {
    return mysqlStorage.getStatus();
  }

  public async flush(): Promise<void> {
    await mysqlStorage.flush();
    while (this.inFlightFileSave) {
      await this.inFlightFileSave;
    }
  }

  public async close(): Promise<void> {
    await this.flush();
    await mysqlStorage.close();
  }

  private applyAdminEnvOverrides(data: DatabaseSchema): boolean {
    const envEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (!envEmail && !envPassword) return false;

    if (!Array.isArray(data.users)) data.users = [];
    let adminUser = data.users.find((u) => u.role === 'admin');
    if (!adminUser && INITIAL_DB.users[0]) {
      adminUser = { ...INITIAL_DB.users[0] };
      data.users.unshift(adminUser);
    }
    if (!adminUser) return false;

    let changed = false;
    if (envEmail && adminUser.email.toLowerCase() !== envEmail) {
      adminUser.email = envEmail;
      changed = true;
    }
    if (envPassword) {
      // Only re-hash when stored password is not already a matching scrypt hash
      const stored = adminUser.password || '';
      let alreadyMatches = false;
      if (stored.startsWith('scrypt$')) {
        const parts = stored.split('$');
        if (parts.length === 3) {
          try {
            const derived = crypto.scryptSync(envPassword, parts[1], 64);
            const expected = Buffer.from(parts[2], 'hex');
            alreadyMatches = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
          } catch {
            alreadyMatches = false;
          }
        }
      }
      if (!alreadyMatches) {
        adminUser.password = hashSeedPassword(envPassword);
        changed = true;
      }
    }
    return changed;
  }

  private loadData(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE_PATH)) {
        const fileContent = fs.readFileSync(DB_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(fileContent);
        const { merged, accessoriesBackfilled } = this.normalizeData(parsed);
        if (accessoriesBackfilled) {
          this.saveData(merged);
        }
        return merged;
      }
    } catch (err) {
      console.warn('Failed to load existing DB file, initializing with defaults:', err);
    }
    this.saveData(INITIAL_DB);
    return INITIAL_DB;
  }

  private normalizeData(parsed: any): { merged: DatabaseSchema; accessoriesBackfilled: boolean } {
        // Guarantee backwards compatibility while respecting empty operational tables (never auto-re-seed deleted demo records)
        const merged: DatabaseSchema = {
          ...INITIAL_DB,
          ...parsed,
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          staff: Array.isArray(parsed.staff) ? parsed.staff : [],
          savedMeasurements: Array.isArray(parsed.savedMeasurements) ? parsed.savedMeasurements : [],
          pickups: Array.isArray(parsed.pickups) ? parsed.pickups : [],
          customers: Array.isArray(parsed.customers) ? parsed.customers : [],
          addresses: Array.isArray(parsed.addresses) ? parsed.addresses : [],
          measurement_profiles: Array.isArray(parsed.measurement_profiles) ? parsed.measurement_profiles : [],
          measurements: Array.isArray(parsed.measurements) ? parsed.measurements : [],
          garments: parsed.garments?.length ? parsed.garments : INITIAL_DB.garments,
          relational_orders: Array.isArray(parsed.relational_orders) ? parsed.relational_orders : [],
          order_items: Array.isArray(parsed.order_items) ? parsed.order_items : [],
          order_status_history: Array.isArray(parsed.order_status_history) ? parsed.order_status_history : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          deliveries: Array.isArray(parsed.deliveries) ? parsed.deliveries : [],
          relational_staff: Array.isArray(parsed.relational_staff) ? parsed.relational_staff : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
          garments_catalog: parsed.garments_catalog?.length ? parsed.garments_catalog : INITIAL_DB.garments_catalog,
          fabrics_catalog: parsed.fabrics_catalog?.length ? parsed.fabrics_catalog : INITIAL_DB.fabrics_catalog,
          ready_made_categories: parsed.ready_made_categories?.length ? parsed.ready_made_categories : INITIAL_DB.ready_made_categories,
          ready_made_products: parsed.ready_made_products?.length ? parsed.ready_made_products : INITIAL_DB.ready_made_products,
          product_variants: parsed.product_variants?.length ? parsed.product_variants : INITIAL_DB.product_variants,
          product_images: parsed.product_images?.length ? parsed.product_images : INITIAL_DB.product_images,
          customization_groups: parsed.customization_groups?.length ? parsed.customization_groups : INITIAL_DB.customization_groups,
          ready_made_orders: Array.isArray(parsed.ready_made_orders) ? parsed.ready_made_orders : [],
          ready_made_order_items: Array.isArray(parsed.ready_made_order_items) ? parsed.ready_made_order_items : [],
          inventory_transactions: Array.isArray(parsed.inventory_transactions) ? parsed.inventory_transactions : [],
          coupons: Array.isArray(parsed.coupons) ? parsed.coupons : INITIAL_DB.coupons,
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          alteration_requests: Array.isArray(parsed.alteration_requests) ? parsed.alteration_requests : [],
          product_libraries:
            parsed.product_libraries &&
            Array.isArray(parsed.product_libraries.categories) &&
            Array.isArray(parsed.product_libraries.sizes) &&
            Array.isArray(parsed.product_libraries.colors) &&
            Array.isArray(parsed.product_libraries.design_templates)
              ? parsed.product_libraries
              : buildDefaultProductLibraries()
        };
        let accessoriesBackfilled = false;
        // Ensure default Kids tailoring garments are present in garments_catalog without overwriting existing entries
        const defaultKidsGarments = GARMENTS_DATA.filter((g) => g.gender === 'kids');
        defaultKidsGarments.forEach((kg) => {
          if (!merged.garments_catalog.some((existing: any) => existing.id === kg.id)) {
            merged.garments_catalog.push(kg);
          }
        });
        // Ensure at least one Master Admin account exists (never re-inject deleted demo staff or customers)
        if (!Array.isArray(merged.users)) merged.users = [];
        const hasAdmin = merged.users.some((u: any) => u.role === 'admin');
        if (!hasAdmin && INITIAL_DB.users[0]) {
          merged.users.unshift({ ...INITIAL_DB.users[0] });
        }
        // Automatically upgrade any legacy plaintext user passwords to scrypt hashes on load
        for (const u of merged.users) {
          if (u && typeof u.password === 'string' && u.password.length > 0 && !u.password.startsWith('scrypt$')) {
            u.password = hashSeedPassword(u.password);
            accessoriesBackfilled = true;
          }
        }
        // Guarantee role tier & modules are populated for existing admin/staff users
        for (const existing of merged.users) {
          if (!existing.permissions?.modules && (existing.role === 'admin' || existing.role === 'staff')) {
            const tier = getStaffRoleTier(existing);
            existing.permissions = {
              ...buildUserPermissions(tier, existing.permissions as any),
              ...existing.permissions
            };
          }
        }

        // Backfill Oxygen, Chattogram geo settings and 3-tier delivery pricing
        if (!merged.settings) {
          merged.settings = { ...INITIAL_DB.settings };
        } else {
          if (
            merged.settings.address?.includes('Elephant Road & Dhanmondi') ||
            /\bagrabad\b/i.test(merged.settings.address || '')
          ) {
            merged.settings.address = CONTACT_INFO_CONFIG.workshopAddressEn;
            merged.settings.addressBn = CONTACT_INFO_CONFIG.workshopAddressBn;
            merged.settings.activeZones = INITIAL_DB.settings.activeZones;
          }
          if (!merged.settings.address?.trim()) {
            merged.settings.address = CONTACT_INFO_CONFIG.workshopAddressEn;
          }
          if (merged.settings.addressBn === undefined) {
            merged.settings.addressBn =
              merged.settings.address === CONTACT_INFO_CONFIG.workshopAddressEn
                ? CONTACT_INFO_CONFIG.workshopAddressBn
                : '';
          }
          if (merged.settings.showroomAddress === undefined) {
            merged.settings.showroomAddress = CONTACT_INFO_CONFIG.showroomAddressEn;
          }
          if (merged.settings.showroomAddressBn === undefined) {
            merged.settings.showroomAddressBn = CONTACT_INFO_CONFIG.showroomAddressBn;
          }
          if (!merged.settings.hotline?.trim() || /[a-zA-Z]/.test(merged.settings.hotline)) {
            const parsedHotline = extractCanonicalPhone(merged.settings.hotline);
            merged.settings.hotline = parsedHotline.valid
              ? formatSafeDisplayPhone(merged.settings.hotline)
              : CONTACT_INFO_CONFIG.phone;
          }
          if (!merged.settings.whatsappNumber?.trim() || /[a-zA-Z]/.test(merged.settings.whatsappNumber)) {
            const parsedWa = extractCanonicalPhone(merged.settings.whatsappNumber || merged.settings.hotline);
            merged.settings.whatsappNumber = parsedWa.valid
              ? parsedWa.displayPlain
              : CONTACT_INFO_CONFIG.whatsapp;
          }
          if (!merged.settings.email?.trim()) {
            merged.settings.email = CONTACT_INFO_CONFIG.email;
          }
          if (!merged.settings.shopCity) merged.settings.shopCity = CONTACT_INFO_CONFIG.hubCity;
          if (!merged.settings.shopArea) merged.settings.shopArea = CONTACT_INFO_CONFIG.hubArea;
          if (typeof merged.settings.shopLat !== 'number') merged.settings.shopLat = CONTACT_INFO_CONFIG.hubLat;
          if (typeof merged.settings.shopLng !== 'number') merged.settings.shopLng = CONTACT_INFO_CONFIG.hubLng;
          if (typeof merged.settings.pickupServiceRadiusKm !== 'number') merged.settings.pickupServiceRadiusKm = 3.0;
          if (typeof merged.settings.standardDays !== 'number') merged.settings.standardDays = 4;
          if (typeof merged.settings.expressFee !== 'number') merged.settings.expressFee = 250;
          if (typeof merged.settings.measurementFee !== 'number') merged.settings.measurementFee = 150;
          if (typeof merged.settings.expressMarkupPercent !== 'number') merged.settings.expressMarkupPercent = 30;
          if (typeof merged.settings.freePickupMinAmount !== 'number') {
            merged.settings.freePickupMinAmount = DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0;
          }
          if (merged.settings.freeDeliveryAbove === undefined) {
            merged.settings.freeDeliveryAbove = DELIVERY_FEE_CONFIG.freeDeliveryAbove;
          }
          if (typeof merged.settings.standardPickupFee !== 'number') {
            merged.settings.standardPickupFee = DELIVERY_FEE_CONFIG.chattogramLocalFee;
          }
          if (typeof merged.settings.localPickupFee !== 'number') {
            merged.settings.localPickupFee = DELIVERY_FEE_CONFIG.tailoringPickupFee;
          }
          if (typeof merged.settings.chattogramCityDeliveryFee !== 'number') {
            merged.settings.chattogramCityDeliveryFee = DELIVERY_FEE_CONFIG.chattogramLocalFee;
          }
          if (typeof merged.settings.dhakaDeliveryFee !== 'number') {
            merged.settings.dhakaDeliveryFee = DELIVERY_FEE_CONFIG.dhakaFee;
          }
          if (typeof merged.settings.nationwideCourierFee !== 'number') {
            merged.settings.nationwideCourierFee = DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee;
          }
          // One-time upgrade for legacy seeded delivery defaults so old 1500/80/120 values sync with DELIVERY_FEE_CONFIG
          if (!(merged.settings as any).unifiedDeliveryFeeConfigV2) {
            if (
              merged.settings.localPickupFee === 60 &&
              merged.settings.chattogramCityDeliveryFee === 80 &&
              merged.settings.nationwideCourierFee === 120
            ) {
              merged.settings.localPickupFee = DELIVERY_FEE_CONFIG.tailoringPickupFee;
              merged.settings.chattogramCityDeliveryFee = DELIVERY_FEE_CONFIG.chattogramLocalFee;
              merged.settings.dhakaDeliveryFee = DELIVERY_FEE_CONFIG.dhakaFee;
              merged.settings.nationwideCourierFee = DELIVERY_FEE_CONFIG.outsideDhakaChattogramFee;
              merged.settings.standardPickupFee = DELIVERY_FEE_CONFIG.chattogramLocalFee;
            }
            if (merged.settings.freePickupMinAmount === 1500) {
              merged.settings.freePickupMinAmount = DELIVERY_FEE_CONFIG.freeDeliveryAbove ?? 0;
              merged.settings.freeDeliveryAbove = DELIVERY_FEE_CONFIG.freeDeliveryAbove;
            }
            if (Array.isArray(merged.settings.freePickupZones)) {
              merged.settings.freePickupZones = merged.settings.freePickupZones.map((z: any) => {
                if (z && z.customFee === 0) {
                  const { customFee: _legacyZero, ...rest } = z;
                  return rest;
                }
                return z;
              });
            }
            (merged.settings as any).deliveryTierPricingMigrated = true;
            (merged.settings as any).unifiedDeliveryFeeConfigV2 = true;
          }
          if (!Array.isArray(merged.settings.freePickupZones)) {
            merged.settings.freePickupZones = [...(INITIAL_DB.settings.freePickupZones || [])];
          }
          const resolvedAdvRules = resolveAdvancePaymentRules(merged.settings);
          merged.settings.advancePaymentRules = resolvedAdvRules;
          if (typeof merged.settings.mapsQuotaEnabled !== 'boolean') {
            merged.settings.mapsQuotaEnabled = true;
          }
          if (typeof merged.settings.mapsDailyGlobalLimit !== 'number' || !Number.isFinite(merged.settings.mapsDailyGlobalLimit)) {
            merged.settings.mapsDailyGlobalLimit = 300;
          }
          if (typeof merged.settings.mapsDailyPerUserLimit !== 'number' || !Number.isFinite(merged.settings.mapsDailyPerUserLimit)) {
            merged.settings.mapsDailyPerUserLimit = 7;
          }
          if (typeof merged.settings.expressDays !== 'number') merged.settings.expressDays = 2;
          if (typeof merged.settings.urgentDays !== 'number') merged.settings.urgentDays = 1;
          if (typeof merged.settings.urgentFee !== 'number') merged.settings.urgentFee = 500;
          if (typeof merged.settings.alterationEnabled !== 'boolean') merged.settings.alterationEnabled = true;
          if (typeof merged.settings.alterationWindowDays !== 'number' || !Number.isFinite(merged.settings.alterationWindowDays)) {
            merged.settings.alterationWindowDays = 7;
          }
          if (!merged.settings.socialLinks || typeof merged.settings.socialLinks !== 'object') {
            merged.settings.socialLinks = { facebook: '', instagram: '', youtube: '', tiktok: '' };
          }
          if (!merged.settings.policyPages || typeof merged.settings.policyPages !== 'object') {
            merged.settings.policyPages = {};
          }
          merged.settings.shopFabricAdvanceEnabled = resolvedAdvRules.shopFabric.enabled;
          merged.settings.shopFabricAdvancePercent = resolvedAdvRules.shopFabric.percent;
        }
        if (!Array.isArray(merged.auditLogs)) {
          merged.auditLogs = [];
        }

        // Backfill numeric stockGaz, lowStockThresholdGaz, and primary gender on fabrics_catalog
        if (Array.isArray(merged.fabrics_catalog)) {
          merged.fabrics_catalog = merged.fabrics_catalog.map((f: any) => {
            const seedMatch = INITIAL_DB.fabrics_catalog.find((sf: any) => sf.id === f.id);
            const stockGaz = typeof f.stockGaz === 'number' ? f.stockGaz : (seedMatch?.stockGaz ?? 85);
            const lowStockThresholdGaz = typeof f.lowStockThresholdGaz === 'number' ? f.lowStockThresholdGaz : (seedMatch?.lowStockThresholdGaz ?? 15);
            const validGender = f.gender === 'men' || f.gender === 'women' || f.gender === 'kids'
              ? f.gender
              : (seedMatch?.gender || (Array.isArray(f.suitableGarmentIds) && String(f.suitableGarmentIds[0] || '').startsWith('women') ? 'women' : 'men'));
            return {
              ...f,
              gender: validGender,
              stockGaz,
              lowStockThresholdGaz,
              inStock: typeof f.inStock === 'boolean' ? f.inStock && stockGaz > 0 : stockGaz > 0
            };
          });
        }

        // Backfill canonical fabric material categories and attribute libraries once without restoring deleted items
        const libsAny = merged.product_libraries as any;
        if (!Array.isArray(libsAny.attributes)) {
          libsAny.attributes = buildDefaultLibraryAttributes();
          libsAny._migrated_attributes_v1 = true;
        } else if (!libsAny._migrated_attributes_v1) {
          for (const defAttr of buildDefaultLibraryAttributes()) {
            if (!libsAny.attributes.some((a: any) => a.group === defAttr.group && a.key === defAttr.key)) {
              libsAny.attributes.push(defAttr);
            }
          }
          libsAny._migrated_attributes_v1 = true;
        }

        if (!libsAny._migrated_fabric_materials_v1) {
          // Replace legacy placeholder slug 'suiting' with canonical 'wool_blend' when unused
          const hasLegacySuiting = libsAny.categories.some((c: any) => c.id === 'cat-fabric-suiting' && c.slug === 'suiting');
          const suitingUsedByFabric = (merged.fabrics_catalog || []).some((f: any) => f.materialCategory === 'suiting');
          if (hasLegacySuiting && !suitingUsedByFabric) {
            libsAny.categories = libsAny.categories.filter((c: any) => c.id !== 'cat-fabric-suiting');
          }
          for (const matCat of buildDefaultFabricMaterialCategories()) {
            const exists = libsAny.categories.some(
              (c: any) => (c.scope === 'fabric' || c.scope === 'all') && c.slug === matCat.slug
            );
            if (!exists) {
              libsAny.categories.push(matCat);
            }
          }
          libsAny._migrated_fabric_materials_v1 = true;
        }

        // One-time non-destructive backfill for Accessories categories, starter products, variants, images, and library entries
        if (!(merged as any)._migrated_accessories_v1) {
          const hasAccCats = (merged.ready_made_categories || []).some((c: any) => c.department === 'accessories');
          const hasAccProds = (merged.ready_made_products || []).some((p: any) => p.department === 'accessories');
          if (!hasAccCats) {
            for (const accCat of INITIAL_ACCESSORY_CATEGORIES) {
              if (!merged.ready_made_categories.some((c: any) => c.id === accCat.id || c.slug === accCat.slug)) {
                merged.ready_made_categories.push(accCat);
              }
            }
          }
          if (!hasAccProds) {
            for (const accProd of INITIAL_ACCESSORY_PRODUCTS) {
              if (!merged.ready_made_products.some((p: any) => p.id === accProd.id || p.slug === accProd.slug)) {
                merged.ready_made_products.push(accProd);
              }
            }
            for (const accImg of INITIAL_ACCESSORY_IMAGES) {
              if (!merged.product_images.some((img: any) => img.id === accImg.id)) {
                merged.product_images.push(accImg);
              }
            }
            for (const accVar of INITIAL_ACCESSORY_VARIANTS) {
              if (!merged.product_variants.some((v: any) => v.id === accVar.id)) {
                merged.product_variants.push(accVar);
              }
            }
          }
          (merged as any)._migrated_accessories_v1 = true;
          accessoriesBackfilled = true;
        }

        // Non-destructive backfill for Bengali material/care descriptions on seeded starter accessories
        if (Array.isArray(merged.ready_made_products)) {
          const starterAccById = new Map(INITIAL_ACCESSORY_PRODUCTS.map((p) => [p.id, p]));
          for (const existing of merged.ready_made_products) {
            const seed = starterAccById.get(existing.id);
            if (!seed) continue;
            if (!existing.fabric_description_bn && seed.fabric_description_bn) {
              existing.fabric_description_bn = seed.fabric_description_bn;
              accessoriesBackfilled = true;
            }
            if (!existing.care_instructions_bn && seed.care_instructions_bn) {
              existing.care_instructions_bn = seed.care_instructions_bn;
              accessoriesBackfilled = true;
            }
            if (existing.delivery_time_days === '24-48 hours' && seed.delivery_time_days) {
              existing.delivery_time_days = seed.delivery_time_days;
              accessoriesBackfilled = true;
            }
          }
        }

        if (!libsAny._migrated_accessories_v1) {
          for (const accLibCat of buildDefaultAccessoryCategories()) {
            const exists = libsAny.categories.some(
              (c: any) => c.slug === accLibCat.slug && (c.scope === 'accessories' || c.scope === 'all')
            );
            if (!exists) {
              libsAny.categories.push(accLibCat);
            }
          }
          libsAny._migrated_accessories_v1 = true;
          accessoriesBackfilled = true;
        }

        // One-time idempotent migration to fix mismatched seeded product, garment, category, and variant images
        if (!(merged as any)._migrated_accurate_product_images_v1) {
          const brokenImageUrls = new Set([
            '/images/ready-made/panjabi-detail.jpg',
            '/images/ready-made/three-piece-detail.jpg',
            '/images/ready-made/kurti-detail.jpg',
            '/images/ready-made/saree-blouse-back.jpg',
            '/images/ready-made/casual-shirt-detail.jpg',
            '/images/ready-made/formal-pant-detail.jpg',
            '/images/ready-made/pajama-detail.jpg',
            '/images/ready-made/waistcoat-detail.jpg',
            '/images/ready-made/saree-detail.jpg',
            '/images/ready-made/hijab-dupatta-detail.jpg',
            '/images/ready-made/kids-wear-detail.jpg',
          ]);

          if (Array.isArray(merged.product_images)) {
            merged.product_images = merged.product_images.filter(
              (img: any) => !brokenImageUrls.has(img?.image_url)
            );
            const allSeedImages = [...INITIAL_PRODUCT_IMAGES, ...INITIAL_ACCESSORY_IMAGES];
            const seedImgById = new Map(allSeedImages.map((img) => [img.id, img]));
            for (let i = 0; i < merged.product_images.length; i++) {
              const existing = merged.product_images[i];
              const seed = seedImgById.get(existing?.id);
              if (seed) {
                merged.product_images[i] = {
                  ...existing,
                  image_url:
                    existing.image_url === '/images/ready-made/hijab-dupatta-front.jpg'
                      ? seed.image_url
                      : existing.image_url || seed.image_url,
                  color: existing.color ?? seed.color,
                  alt_en: seed.alt_en,
                  alt_bn: seed.alt_bn,
                  sort_order: seed.sort_order,
                  is_primary: seed.is_primary,
                };
              }
            }
            // Insert newly added accurate variant images (e.g., Onyx Black wallet) if parent product exists
            const existingProductIds = new Set((merged.ready_made_products || []).map((p: any) => p.id));
            for (const seedImg of allSeedImages) {
              if (
                existingProductIds.has(seedImg.product_id) &&
                !merged.product_images.some((img: any) => img.id === seedImg.id)
              ) {
                merged.product_images.push(seedImg);
              }
            }
          }

          if (Array.isArray(merged.product_variants)) {
            const allSeedVariants = [...INITIAL_PRODUCT_VARIANTS, ...INITIAL_ACCESSORY_VARIANTS];
            const seedVarById = new Map(allSeedVariants.map((v) => [v.id, v]));
            for (let i = 0; i < merged.product_variants.length; i++) {
              const existing = merged.product_variants[i];
              const seed = seedVarById.get(existing?.id);
              if (seed && (seed.image_url || seed.image_id)) {
                merged.product_variants[i] = {
                  ...existing,
                  image_id: existing.image_id || seed.image_id,
                  image_url: existing.image_url || seed.image_url,
                };
              }
            }
          }

          if (Array.isArray(merged.garments_catalog)) {
            for (const g of merged.garments_catalog) {
              if (g && g.id === 'kids-festive-frock' && g.image === '/images/ready-made/kids-wear-detail.jpg') {
                g.image = '/images/garments/kids-festive-frock.jpg';
              }
            }
          }

          if (Array.isArray(merged.ready_made_categories)) {
            for (const c of merged.ready_made_categories) {
              if (c && c.image_url === '/images/ready-made/hijab-dupatta-front.jpg') {
                c.image_url = '/images/fabrics/chiffon-georgette.jpg';
              }
            }
          }

          if (Array.isArray(libsAny?.categories)) {
            for (const c of libsAny.categories) {
              if (c && c.image_url === '/images/ready-made/hijab-dupatta-front.jpg') {
                c.image_url = '/images/fabrics/chiffon-georgette.jpg';
              }
            }
          }

          (merged as any)._migrated_accurate_product_images_v1 = true;
          accessoriesBackfilled = true;
        }

        // One-time idempotent migration to point replaced fabric & kids panjabi images at cache-busted v2 filenames
        if (!(merged as any)._migrated_accurate_product_images_v2) {
          const urlRewriteMap: Record<string, string> = {
            '/images/fabrics/japanese-indigo-chambray.jpg': '/images/fabrics/japanese-indigo-chambray-v2.jpg',
            '/images/fabrics/black-cotton-twill.jpg': '/images/fabrics/black-cotton-twill-v2.jpg',
            '/images/fabrics/italian-houndstooth.jpg': '/images/fabrics/italian-houndstooth-v2.jpg',
            '/images/ready-made/kids-wear-front.jpg': '/images/ready-made/kids-panjabi-set-v2.jpg',
          };
          const rewriteUrl = (val: any) =>
            typeof val === 'string' && urlRewriteMap[val] ? urlRewriteMap[val] : val;

          if (Array.isArray(merged.fabrics_catalog)) {
            for (const f of merged.fabrics_catalog) {
              if (!f) continue;
              if (f.image) f.image = rewriteUrl(f.image);
              if (f.swatchImage) f.swatchImage = rewriteUrl(f.swatchImage);
            }
          }
          if (Array.isArray(merged.garments_catalog)) {
            for (const g of merged.garments_catalog) {
              if (!g) continue;
              if (g.image) g.image = rewriteUrl(g.image);
            }
          }
          if (Array.isArray(merged.garments)) {
            for (const g of merged.garments) {
              if (!g) continue;
              if (g.image_url) g.image_url = rewriteUrl(g.image_url);
            }
          }
          if (Array.isArray(merged.product_images)) {
            for (const img of merged.product_images) {
              if (!img) continue;
              if (img.image_url) img.image_url = rewriteUrl(img.image_url);
            }
          }
          if (Array.isArray(merged.product_variants)) {
            for (const v of merged.product_variants) {
              if (!v) continue;
              if (v.image_url) v.image_url = rewriteUrl(v.image_url);
            }
          }
          if (Array.isArray(merged.ready_made_categories)) {
            for (const c of merged.ready_made_categories) {
              if (!c) continue;
              if (c.image_url) c.image_url = rewriteUrl(c.image_url);
            }
          }
          if (Array.isArray(libsAny?.categories)) {
            for (const c of libsAny.categories) {
              if (!c) continue;
              if (c.image_url) c.image_url = rewriteUrl(c.image_url);
            }
          }

          (merged as any)._migrated_accurate_product_images_v2 = true;
          accessoriesBackfilled = true;
        }

        // One-time idempotent migration to remove unverified placeholder ratings/review counts from seeded products
        if (!(merged as any)._migrated_verified_ratings_only_v1) {
          if (Array.isArray(merged.ready_made_products)) {
            for (const p of merged.ready_made_products as any[]) {
              if (!p) continue;
              const verifiedReviews = Array.isArray(p.verified_reviews)
                ? p.verified_reviews.filter(
                    (r: any) => r && typeof r.rating === 'number' && r.rating > 0
                  )
                : [];
              if (verifiedReviews.length > 0) {
                const avg =
                  verifiedReviews.reduce((sum: number, r: any) => sum + Number(r.rating), 0) /
                  verifiedReviews.length;
                p.rating = Math.round(avg * 10) / 10;
                p.review_count = verifiedReviews.length;
              } else {
                p.rating = 0;
                p.review_count = 0;
              }
            }
          }
          (merged as any)._migrated_verified_ratings_only_v1 = true;
          accessoriesBackfilled = true;
        }

        // One-time & on-load idempotent order/payment integrity reconciliation migration
        const integrityReport = reconcileOrderIntegrity(merged);
        if (integrityReport.changes.length > 0 || !(merged as any)._migrated_order_integrity_v1) {
          (merged as any)._migrated_order_integrity_v1 = true;
          if (integrityReport.changes.length > 0) {
            (merged as any).lastIntegrityMigration = integrityReport;
            console.log(
              `[IntegrityMigration] Reconciled ${integrityReport.repairedOrdersCount} order(s) and ${integrityReport.repairedPickupsCount} pickup(s).`
            );
          }
          accessoriesBackfilled = true;
        }

        // Ensure every order has a long, random, non-derivable opaque tracking token
        let trackingTokensBackfilled = 0;
        if (Array.isArray(merged.orders)) {
          for (const order of merged.orders as any[]) {
            if (order && (!order.trackingToken || typeof order.trackingToken !== 'string' || !order.trackingToken.startsWith('trk_'))) {
              order.trackingToken = `trk_${crypto.randomBytes(24).toString('base64url')}`;
              trackingTokensBackfilled++;
            }
          }
        }
        if (Array.isArray(merged.ready_made_orders)) {
          for (const order of merged.ready_made_orders as any[]) {
            if (order && (!order.tracking_token || typeof order.tracking_token !== 'string' || !order.tracking_token.startsWith('trk_'))) {
              order.tracking_token = `trk_${crypto.randomBytes(24).toString('base64url')}`;
              trackingTokensBackfilled++;
            }
          }
        }
        if (trackingTokensBackfilled > 0) {
          accessoriesBackfilled = true;
        }

        return { merged, accessoriesBackfilled };
  }

  private isSaving = false;
  private pendingSave = false;
  private inFlightFileSave: Promise<void> | null = null;

  private enforceCollectionCaps(data: DatabaseSchema) {
    if (Array.isArray(data.sessions)) {
      const now = Date.now();
      data.sessions = data.sessions.filter((s: any) => s && s.expiresAt > now);
    }
    if (Array.isArray(data.notifications) && data.notifications.length > MAX_STORED_NOTIFICATIONS) {
      data.notifications.length = MAX_STORED_NOTIFICATIONS;
    }
    if (
      Array.isArray(data.inventory_transactions) &&
      data.inventory_transactions.length > MAX_STORED_INVENTORY_TRANSACTIONS
    ) {
      data.inventory_transactions.length = MAX_STORED_INVENTORY_TRANSACTIONS;
    }
  }

  private saveData(data: DatabaseSchema) {
    this.enforceCollectionCaps(data);

    // When Hostinger MySQL is connected, persist changed collections directly to MySQL
    if (mysqlStorage.isConnected()) {
      void mysqlStorage.enqueueSave(data as unknown as Record<string, unknown>);
      return;
    }

    if (this.isSaving) {
      this.pendingSave = true;
      return;
    }
    this.isSaving = true;
    const payload = JSON.stringify(data, null, 2);
    const tmpPath = `${DB_FILE_PATH}.tmp`;
    this.inFlightFileSave = fs.promises
      .writeFile(tmpPath, payload, 'utf-8')
      .then(() => fs.promises.rename(tmpPath, DB_FILE_PATH))
      .catch((err) => {
        console.error('Failed to write DB file:', err);
      })
      .finally(() => {
        this.isSaving = false;
        this.inFlightFileSave = null;
        if (this.pendingSave) {
          this.pendingSave = false;
          this.saveData(this.data);
        }
      });
  }

  public getData(): DatabaseSchema {
    return this.data;
  }

  public mutate(callback: (db: DatabaseSchema) => void) {
    callback(this.data);
    this.saveData(this.data);
  }

  public save() {
    this.saveData(this.data);
  }

  // Schema accessor methods
  public getCustomers(): Customer[] { return this.data.customers; }
  public getAddresses(): Address[] { return this.data.addresses; }
  public getMeasurementProfiles(): MeasurementProfile[] { return this.data.measurement_profiles; }
  public getMeasurements(): Measurement[] { return this.data.measurements; }
  public getGarments(): Garment[] { return this.data.garments; }
  public getRelationalOrders(): RelationalOrder[] { return this.data.relational_orders; }
  public getOrderItems(): OrderItem[] { return this.data.order_items; }
  public getOrderStatusHistory(): OrderStatusHistoryItem[] { return this.data.order_status_history; }
  public getPayments(): Payment[] { return this.data.payments; }
  public getDeliveries(): Delivery[] { return this.data.deliveries; }
  public getRelationalStaff(): Staff[] { return this.data.relational_staff; }
  public getNotifications(): Notification[] { return this.data.notifications; }
  public getGarmentsCatalog(): any[] { return this.data.garments_catalog || []; }
  public getFabricsCatalog(): any[] { return this.data.fabrics_catalog || []; }

  // Ready-Made Accessors
  public getReadyMadeCategories(): ReadyMadeCategory[] { return this.data.ready_made_categories; }
  public getReadyMadeProducts(): ReadyMadeProduct[] { return this.data.ready_made_products; }
  public getProductVariants(): ProductVariant[] { return this.data.product_variants; }
  public getProductImages(): ProductImage[] { return this.data.product_images; }
  public getCustomizationGroups(): CustomizationGroup[] { return this.data.customization_groups; }
  public getReadyMadeOrders(): ReadyMadeOrder[] { return this.data.ready_made_orders; }
  public getReadyMadeOrderItems(): ReadyMadeOrderItem[] { return this.data.ready_made_order_items; }
  public getInventoryTransactions(): InventoryTransaction[] { return this.data.inventory_transactions; }
  public getCoupons(): Coupon[] { return this.data.coupons; }
  public getProductLibraries(): ProductLibraries {
    if (!this.data.product_libraries) {
      this.data.product_libraries = buildDefaultProductLibraries();
    }
    return this.data.product_libraries;
  }
}

export {
  restoreBespokeOrderInventory,
  restoreReadyMadeOrderInventory,
  checkBespokeOrderInventoryAvailability,
  redeductBespokeOrderInventory,
  checkReadyMadeOrderInventoryAvailability,
  redeductReadyMadeOrderInventory,
} from './lib/inventoryHelpers';

export const db = new Database();
