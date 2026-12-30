import React, { useEffect, useState, useRef } from 'react';
import { adminApi, paymentApi } from '../../services/api';
import { useTailor } from '../../context/TailorContext';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../context/RouterContext';
import { toast } from 'sonner';
import { ModalShell } from '../common/ModalShell';
import { ViewportPortal } from '../common/ViewportPortal';
import { formatBDT, safeFormatCount } from '../../utils/currency';
import { getStageMeta } from '../../utils/orderStageMeta';
import {
  canCollectCodAtStage,
  getAllowedNextStages,
  isCancelledStage,
  isTerminalStage,
} from '../../utils/orderTransitions';
import { AdminActionConfirmModal } from './AdminActionConfirmModal';
import { AdminOrdersHubBar } from './AdminOrdersHubBar';
import {
  canManageOrderFinance,
  hasPermission,
  hasStaffCapability,
  isDeliveryStaffUser,
  isWorkshopStaffUser,
} from '../../utils/permissions';
import { ErrorBoundary } from '../common/ErrorBoundary';
import {
  ShoppingBag,
  Search,
  Printer,
  Scissors,
  Phone,
  MapPin,
  FileText,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Edit3,
  ExternalLink,
  DollarSign,
  Upload,
  Truck,
  Shirt,
  Navigation,
  X,
  SlidersHorizontal,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Image as ImageIcon,
  RotateCcw,
  MessageCircle,
  Copy,
  Check,
  Plus,
  Download,
  CheckSquare,
  ZoomIn,
  AlertTriangle,
  ShieldCheck
} from 'lucide-react';
import { AdminManualOrderModal, ManualOrderCustomerPrefill } from './AdminManualOrderModal';
import { AdminJobSlipPrint } from './AdminJobSlipPrint';
import { OrderCustomDesignSection } from './OrderCustomDesignSection';
import { resolveOrderCustomDesign } from '../../utils/orderCustomDesign';
import {
  PickupPhotoLightbox,
  PickupPhotoLightboxState,
} from '../staff/PickupManifestBlock';
import { downloadCsvFile } from '../../utils/csvExport';
import {
  buildWhatsAppOrderUrl,
  OrderMessageTemplateKey,
  renderCustomerOrderMessage
} from '../../utils/orderMessageTemplates';
import { OrderRouteMap } from '../maps/OrderRouteMap';
import {
  LOGISTICS_STATUS_STEPS,
  deriveLogisticsStatus,
  getLogisticsStatusMeta,
} from '../../utils/googleMapsLinks';
import type { LogisticsStatus, RouteMetricsSummary } from '../../types/tailor';

const MEASUREMENT_LABELS: Record<string, { en: string; bn: string }> = {
  chest: { en: 'Chest', bn: 'বুক' },
  waist: { en: 'Waist', bn: 'কোমর' },
  shoulder: { en: 'Shoulder', bn: 'কাঁধ' },
  sleeve: { en: 'Sleeve', bn: 'হাতা' },
  sleeve_length: { en: 'Sleeve Length', bn: 'হাতার লম্বা' },
  length: { en: 'Length', bn: 'লম্বা' },
  body_length: { en: 'Body Length', bn: 'বডির লম্বা' },
  neck: { en: 'Neck', bn: 'গলা' },
  collar: { en: 'Collar', bn: 'কলার' },
  cuff: { en: 'Cuff', bn: 'কাফ' },
  armhole: { en: 'Armhole', bn: 'বগল' },
  hip: { en: 'Hip', bn: 'হিপ' },
  pant_length: { en: 'Pant Length', bn: 'প্যান্টের লম্বা' },
  thigh: { en: 'Thigh', bn: 'থাই' },
  knee: { en: 'Knee', bn: 'হাঁটু' },
  bottom_flare: { en: 'Bottom Flare', bn: 'মুহুরি' },
  hem: { en: 'Hem', bn: 'নিচের ঘের' },
  inseam: { en: 'Inseam', bn: 'ইনসিম' },
  back_width: { en: 'Back Width', bn: 'পিঠের চওড়া' },
  bicep: { en: 'Bicep', bn: 'বাহু' },
  wrist: { en: 'Wrist', bn: 'কবজি' },
  bust: { en: 'Bust', bn: 'বুক' },
  kameez_length: { en: 'Kameez Length', bn: 'কামিজের লম্বা' },
  salwar_length: { en: 'Salwar Length', bn: 'সালোয়ারের লম্বা' },
  blouse_length: { en: 'Blouse Length', bn: 'ব্লাউজের লম্বা' }
};

function normalizeStageKey(stage?: string): string {
  const s = String(stage || 'new').toLowerCase();
  if (s === 'cutting_in_progress') return 'cutting';
  if (s === 'stitching_in_progress') return 'sewing';
  if (s === 'quality_and_ironing') return 'quality_check';
  if (s === 'fabric_received_at_shop') return 'fabric_received';
  if (s === 'deliveryman_enroute_pickup') return 'pickup_scheduled';
  if (s === 'confirmed' || s === 'pending') return 'fabric_received';
  if (s === 'processing') return 'quality_check';
  if (s === 'shipped') return 'out_for_delivery';
  return s;
}

function isPaymentSettled(status?: string): boolean {
  const s = String(status || '').toLowerCase();
  return ['paid', 'cod_collected', 'verified', 'completed'].includes(s);
}

export const AdminOrders: React.FC = () => {
  const { lang, t, shopSettings, garments } = useTailor();
  const { user } = useAuth();
  const { currentPath, search: routeSearch, navigate } = useRouter();
  const canFollowUp = user?.role === 'admin' || hasPermission(user, 'orders', 'edit');
  const canManageFinance = canManageOrderFinance(user);
  const isStaffPortal = currentPath.startsWith('/staff');
  const ordersBasePath = isStaffPortal ? '/staff/orders' : '/admin/orders';
  const isWorkshopStaff = isWorkshopStaffUser(user);
  const isDeliveryStaff = isDeliveryStaffUser(user);
  const canAssignStaff = hasStaffCapability(user, 'canAssignStaff');
  const canReversePayment = hasStaffCapability(user, 'canReversePayment');
  const canViewCustomerContact = hasStaffCapability(user, 'canViewCustomerContact');
  const canExportOrders =
    user?.role === 'admin' || (hasPermission(user, 'customers', 'view') && canViewCustomerContact);
  const canBulkUpdate = canFollowUp && !isWorkshopStaff && !isDeliveryStaff;

  const isBn = lang === 'bn';
  const fmtNum = (val: number | string | null | undefined) => safeFormatCount(val, isBn);
  const fmtMoney = (val: number | string | null | undefined) => formatBDT(val, { useBanglaNumerals: isBn });
  const radiusKm = shopSettings?.pickupServiceRadiusKm || 3;

  const resolveQueryParam = (queryStr: string, key: string): string => {
    return new URLSearchParams(queryStr || '').get(key) || '';
  };

  const extractOrderKeyFromPath = (path: string): string => {
    const clean = (path || '').split('?')[0];
    const prefix = clean.startsWith('/staff/orders/')
      ? '/staff/orders/'
      : clean.startsWith('/admin/orders/')
      ? '/admin/orders/'
      : '';
    if (!prefix) return '';
    const rest = clean.slice(prefix.length).split('/')[0] || '';
    try {
      return decodeURIComponent(rest).trim();
    } catch {
      return rest.trim();
    }
  };

  const resolveOrderTypeFromSearch = (queryStr: string): 'all' | 'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made' => {
    const typeParam = resolveQueryParam(queryStr, 'type');
    if (typeParam === 'custom_own_fabric' || typeParam === 'fabric_and_tailoring' || typeParam === 'ready_made') {
      return typeParam;
    }
    return 'all';
  };

  const resolveDateRangeFromSearch = (queryStr: string): string => {
    const dateParam = resolveQueryParam(queryStr, 'date');
    if (dateParam === 'today' || dateParam === 'week' || dateParam === 'month') {
      return dateParam;
    }
    return 'all';
  };

  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [search, setSearch] = useState(
    () => resolveQueryParam(routeSearch, 'order') || resolveQueryParam(routeSearch, 'search')
  );
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedDateRange, setSelectedDateRange] = useState(() => resolveDateRangeFromSearch(routeSearch));
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState('all');
  const [selectedOrderType, setSelectedOrderType] = useState<'all' | 'custom_own_fabric' | 'fabric_and_tailoring' | 'ready_made'>(() =>
    resolveOrderTypeFromSearch(routeSearch)
  );
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const openOrderWithUrl = (order: any, openMobile = false) => {
    setSelectedOrder(order);
    setEditingNotes(false);
    setMapSectionOpen(false);
    if (openMobile && typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDrawerOpen(true);
    }
    const orderKey = String(order?.orderNumber || order?.id || '').trim();
    if (orderKey) {
      const nextUrl = `${ordersBasePath}/${encodeURIComponent(orderKey)}${routeSearch || ''}`;
      const currentFull = `${currentPath.split('?')[0]}${routeSearch || ''}`;
      if (currentFull !== nextUrl) {
        navigate(nextUrl, { replace: true, scroll: false });
      }
    }
  };

  const closeMobileDrawer = () => {
    setMobileDrawerOpen(false);
    if (extractOrderKeyFromPath(currentPath)) {
      navigate(`${ordersBasePath}${routeSearch || ''}`, { replace: true, scroll: false });
    }
  };

  // Collapsible UI sections for mobile clarity
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mapSectionOpen, setMapSectionOpen] = useState(false);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [assigningStaff, setAssigningStaff] = useState(false);
  const [updatingLogistics, setUpdatingLogistics] = useState(false);
  const [processingRefund, setProcessingRefund] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [reconcilingPayment, setReconcilingPayment] = useState(false);
  const [checkingRefundStatus, setCheckingRefundStatus] = useState(false);
  const [clearingRiskFlag, setClearingRiskFlag] = useState(false);

  // Staged stage selection (never commits on dropdown change / arrow keys)
  const [stagedStage, setStagedStage] = useState<string>('');
  const [confirmAction, setConfirmAction] = useState<{
    type: 'stage_change' | 'mark_paid' | 'collect_cod' | 'reverse_payment';
    order: any;
    fromStage?: string;
    toStage?: string;
    fromLabel?: string;
    toLabel?: string;
    amount?: number;
  } | null>(null);

  const [manualOrderPrefill, setManualOrderPrefill] = useState<ManualOrderCustomerPrefill | null>(null);
  const canCreateOrder = user?.role === 'admin' || hasPermission(user, 'orders', 'create');

  useEffect(() => {
    const params = new URLSearchParams(routeSearch || '');
    const nextType = resolveOrderTypeFromSearch(routeSearch);
    if (nextType !== 'all') setSelectedOrderType(nextType);
    const nextDate = resolveDateRangeFromSearch(routeSearch);
    if (nextDate !== 'all') setSelectedDateRange(nextDate);

    if (params.get('newOrder') === '1' && canCreateOrder) {
      const sourceParam = params.get('source');
      setManualOrderPrefill({
        name: params.get('name') || '',
        phone: params.get('phone') || '',
        address: params.get('address') || '',
        sourceChannel:
          sourceParam === 'phone' || sourceParam === 'whatsapp' || sourceParam === 'walk_in'
            ? sourceParam
            : 'walk_in',
      });
      setShowManualOrderModal(true);
      navigate(currentPath.split('?')[0], { replace: true, scroll: false });
      return;
    }

    const targetOrder = params.get('order') || params.get('search') || '';
    if (targetOrder) {
      setSearch(targetOrder);
      fetchOrdersRef.current({ search: targetOrder });
    }
  }, [routeSearch, canCreateOrder]);

  // Note editing state
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesInput, setNotesInput] = useState('');

  // Refund modal state
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState('');
  const [refundReasonInput, setRefundReasonInput] = useState('');

  // Proof photo modal state (supports direct file upload + URL paste)
  const [showProofModal, setShowProofModal] = useState(false);
  const [proofUrlInput, setProofUrlInput] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const proofUrlInputRef = useRef<HTMLInputElement>(null);
  const proofFileInputRef = useRef<HTMLInputElement>(null);

  // Staff lists for assignment & custom customer update message templates
  const [staffList, setStaffList] = useState<any[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<
    Partial<Record<OrderMessageTemplateKey, string>>
  >({});
  const [copiedMsgOrderId, setCopiedMsgOrderId] = useState<string | null>(null);

  // Walk-in manual order modal, Price-free Job Slip modal & Bulk selection state
  const [showManualOrderModal, setShowManualOrderModal] = useState(false);
  const [jobSlipOrder, setJobSlipOrder] = useState<any | null>(null);
  const [photoLightbox, setPhotoLightbox] = useState<PickupPhotoLightboxState | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkTailor, setBulkTailor] = useState('');
  const [bulkRider, setBulkRider] = useState('');
  const [applyingBulk, setApplyingBulk] = useState(false);

  useEffect(() => {
    let active = true;
    adminApi
      .getMessageTemplates()
      .then((res) => {
        if (!active || !res?.templates) return;
        setMessageTemplates(res.templates);
      })
      .catch(() => {
        // Silently fall back to built-in templates if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const fetchOrders = async (
    overrides?:
      | string
      | {
          search?: string;
          status?: string;
          dateRange?: string;
          paymentStatus?: string;
          orderType?: string;
        },
    silent = false
  ) => {
    if (!silent) setLoading(true);
    try {
      const ov = typeof overrides === 'string' ? { search: overrides } : overrides || {};
      const effectiveSearch = ov.search !== undefined ? ov.search : search;
      const effectiveStatus = ov.status !== undefined ? ov.status : selectedStatus;
      const effectiveDateRange = ov.dateRange !== undefined ? ov.dateRange : selectedDateRange;
      const effectivePay = ov.paymentStatus !== undefined ? ov.paymentStatus : selectedPaymentStatus;
      const effectiveType = ov.orderType !== undefined ? ov.orderType : selectedOrderType;

      const res = await adminApi.getOrders({
        status: effectiveStatus !== 'all' ? effectiveStatus : undefined,
        dateRange: effectiveDateRange !== 'all' ? effectiveDateRange : undefined,
        paymentStatus: effectivePay !== 'all' ? effectivePay : undefined,
        orderType: effectiveType !== 'all' ? effectiveType : undefined,
        search: effectiveSearch.trim() || undefined
      });
      const loaded = res.orders || [];
      setOrders(loaded);

      const pathOrderKey = extractOrderKeyFromPath(currentPath);
      const targetOrderParam =
        pathOrderKey ||
        resolveQueryParam(routeSearch, 'order') ||
        (ov.search ? ov.search.trim() : '');

      if (targetOrderParam) {
        const matched = loaded.find(
          (o: any) => o.orderNumber === targetOrderParam || o.id === targetOrderParam
        );
        if (matched) {
          setSelectedOrder(matched);
          if (typeof window !== 'undefined' && window.innerWidth < 1024 && !silent) {
            setMobileDrawerOpen(true);
          }
          return;
        }
        // Deep-linked order not in current filtered list: fetch directly by ID/orderNumber so refresh preserves it
        try {
          const singleRes = await adminApi.getOrderById(targetOrderParam);
          if (singleRes?.order) {
            setSelectedOrder(singleRes.order);
            if (typeof window !== 'undefined' && window.innerWidth < 1024 && !silent) {
              setMobileDrawerOpen(true);
            }
            return;
          }
        } catch {
          // Fall through to standard selection if order no longer exists
        }
      }

      if (loaded.length > 0 && !selectedOrder) {
        setSelectedOrder(loaded[0]);
      } else if (selectedOrder) {
        const refreshed = loaded.find((o: any) => o.id === selectedOrder.id);
        if (refreshed) {
          setSelectedOrder(refreshed);
        } else if (loaded.length > 0) {
          setSelectedOrder(loaded[0]);
        } else {
          setSelectedOrder(null);
        }
      }
    } catch (err) {
      console.error('Failed to fetch orders:', err);
      if (!silent) {
        toast.error(t('Could not load orders list.', 'অর্ডার তালিকা লোড করা যায়নি।'));
      }
    } finally {
      setHasLoadedOnce(true);
      if (!silent) setLoading(false);
    }
  };

  const fetchAssignees = async () => {
    try {
      const res = await adminApi.getAssignees();
      setStaffList(res.assignees || []);
    } catch (err) {
      console.error('Failed to fetch assignees:', err);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchAssignees();
  }, [selectedStatus, selectedDateRange, selectedPaymentStatus, selectedOrderType]);

  // Keep stagedStage in sync when switching orders or after a confirmed update
  useEffect(() => {
    if (selectedOrder) {
      setStagedStage(normalizeStageKey(selectedOrder.currentStage || selectedOrder.status));
    } else {
      setStagedStage('');
    }
  }, [selectedOrder?.id, selectedOrder?.currentStage, selectedOrder?.status]);

  const fetchOrdersRef = useRef(fetchOrders);
  fetchOrdersRef.current = fetchOrders;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleOrderUpdated = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        fetchOrdersRef.current(undefined, true);
      }, 700);
    };
    window.addEventListener('digitaldorji:order_updated', handleOrderUpdated);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('digitaldorji:order_updated', handleOrderUpdated);
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOrders();
  };

  const handleResetFilters = () => {
    const filtersWillTriggerEffect =
      selectedStatus !== 'all' ||
      selectedDateRange !== 'all' ||
      selectedPaymentStatus !== 'all' ||
      selectedOrderType !== 'all';
    setSearch('');
    setSelectedStatus('all');
    setSelectedDateRange('all');
    setSelectedPaymentStatus('all');
    setSelectedOrderType('all');
    setMobileFiltersOpen(false);
    if (!filtersWillTriggerEffect) {
      fetchOrders({
        search: '',
        status: 'all',
        dateRange: 'all',
        paymentStatus: 'all',
        orderType: 'all',
      });
    }
  };

  const activeFilterCount =
    (selectedStatus !== 'all' ? 1 : 0) +
    (selectedDateRange !== 'all' ? 1 : 0) +
    (selectedPaymentStatus !== 'all' ? 1 : 0);

  const hasAnyActiveFilter =
    activeFilterCount > 0 || selectedOrderType !== 'all' || search.trim().length > 0;

  const mergeUpdatedOrder = (orderId: string, updated: any, fallbackPatch?: Record<string, any>) => {
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? (updated ? { ...o, ...updated } : { ...o, ...(fallbackPatch || {}) }) : o
      )
    );
    if (selectedOrder?.id === orderId) {
      setSelectedOrder((prev: any) =>
        updated ? { ...prev, ...updated } : { ...prev, ...(fallbackPatch || {}) }
      );
    }
  };

  const executeStatusChange = async (orderId: string, newStatus: string) => {
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot change order stages.', 'অনুমতি নেই: অর্ডারের ধাপ পরিবর্তন করার অনুমতি আপনার নেই।'));
      return;
    }
    setUpdatingStatus(true);
    try {
      const res = await adminApi.updateOrderStatus(orderId, newStatus);
      mergeUpdatedOrder(orderId, res.order, { currentStage: newStatus, status: newStatus });
      setConfirmAction(null);
      toast.success(t('Order stage updated successfully', 'অর্ডারের ধাপ সফলভাবে আপডেট করা হয়েছে'));
      await fetchOrders(undefined, true);
    } catch (err: any) {
      console.error('Failed to update order status:', err);
      toast.error(err.message || t('Could not update order stage.', 'অর্ডারের ধাপ আপডেট করা যায়নি।'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const executeMarkAsPaid = async (order: any) => {
    if (!canManageFinance) {
      toast.error(
        t(
          'Permission denied: Only Shop Admin or Managers can manually mark payments as paid.',
          'অনুমতি নেই: শুধুমাত্র অ্যাডমিন বা ম্যানেজার পেমেন্ট পরিশোধিত চিহ্নিত করতে পারবেন।'
        )
      );
      return;
    }
    setMarkingPaid(true);
    try {
      const trxId = order.paymentTrxId || order.transactionId || `PAID-${order.orderNumber}`;
      const res: any = await adminApi.verifyPayment(order.id, 'paid', trxId);
      const totalAmt = Number(order.grandTotal ?? order.total) || 0;
      mergeUpdatedOrder(order.id, res?.order || null, {
        paymentStatus: 'paid',
        paidAmount: totalAmt,
        advancePaid: totalAmt,
        balanceDue: 0,
        dueAmount: 0,
        paymentTrxId: trxId
      });
      setConfirmAction(null);
      toast.success(t('Payment marked as paid', 'পেমেন্ট পরিশোধিত হিসেবে সংরক্ষিত হয়েছে'));
      await fetchOrders(undefined, true);
    } catch (err: any) {
      console.error('Failed to verify payment:', err);
      toast.error(err.message || t('Could not update payment status.', 'পেমেন্ট স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setMarkingPaid(false);
    }
  };

  const executeCollectCod = async (order: any, dueAmount: number) => {
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot collect COD.', 'অনুমতি নেই।'));
      return;
    }
    setMarkingPaid(true);
    try {
      const res = await paymentApi.markCodCollected(order.id, {
        amountCollected: dueAmount,
        notes: 'Collected via Admin Orders detail',
      });
      mergeUpdatedOrder(order.id, res?.order || null);
      setConfirmAction(null);
      toast.success(
        t(
          `Collected ${formatBDT(dueAmount)} COD for ${order.orderNumber}`,
          `${order.orderNumber}-এর ${fmtMoney(dueAmount)} সিওডি আদায় হয়েছে`
        )
      );
      await fetchOrders(undefined, true);
    } catch (err: any) {
      toast.error(err?.message || t('Could not record COD collection.', 'সিওডি আদায় সংরক্ষণ করা যায়নি।'));
    } finally {
      setMarkingPaid(false);
    }
  };

  const executeReversePayment = async (order: any, reason?: string) => {
    if (!canManageFinance && !canFollowUp) return;
    setMarkingPaid(true);
    try {
      const res = await paymentApi.reversePayment(order.id, reason);
      mergeUpdatedOrder(order.id, res?.order || null);
      setConfirmAction(null);
      toast.success(
        t(
          res?.message || `Reversed payment collection for ${order.orderNumber}`,
          res?.messageBn || `${order.orderNumber}-এর পেমেন্ট আদায় রিভার্স হয়েছে`
        )
      );
      await fetchOrders(undefined, true);
    } catch (err: any) {
      toast.error(err?.message || t('Could not reverse payment collection.', 'পেমেন্ট রিভার্স করা যায়নি।'));
    } finally {
      setMarkingPaid(false);
    }
  };

  const handleLogisticsStatusChange = async (orderId: string, nextStatus: LogisticsStatus) => {
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot update logistics status.', 'অনুমতি নেই।'));
      return;
    }
    setUpdatingLogistics(true);
    try {
      const res = await adminApi.updateLogisticsStatus(orderId, { logisticsStatus: nextStatus });
      const updated = res.order;
      mergeUpdatedOrder(orderId, updated, { logisticsStatus: nextStatus });
      const meta = getLogisticsStatusMeta(nextStatus);
      toast.success(t(`Logistics status updated to ${meta.labelEn}`, `লজিস্টিকস স্ট্যাটাস "${meta.labelBn}" হয়েছে`));
    } catch (err) {
      console.error('Failed to update logistics status:', err);
      toast.error(t('Could not update logistics status.', 'লজিস্টিকস স্ট্যাটাস আপডেট করা যায়নি।'));
    } finally {
      setUpdatingLogistics(false);
    }
  };

  const savedRouteOrderIdsRef = useRef<Set<string>>(new Set());
  const handlePersistOrderRoutes = (
    orderId: string,
    result: { pickupRoute?: RouteMetricsSummary; deliveryRoute?: RouteMetricsSummary }
  ) => {
    if (!canFollowUp) return;
    const key = `${orderId}:${result.pickupRoute?.distanceMeters || 0}:${result.deliveryRoute?.distanceMeters || 0}`;
    if (savedRouteOrderIdsRef.current.has(key)) return;
    if (!result.pickupRoute && !result.deliveryRoute) return;
    savedRouteOrderIdsRef.current.add(key);
    adminApi
      .saveOrderRouteMetrics(orderId, {
        pickupRouteSummary: result.pickupRoute
          ? { distanceMeters: result.pickupRoute.distanceMeters, durationSeconds: result.pickupRoute.durationSeconds }
          : undefined,
        deliveryRouteSummary: result.deliveryRoute
          ? { distanceMeters: result.deliveryRoute.distanceMeters, durationSeconds: result.deliveryRoute.durationSeconds }
          : undefined,
      })
      .catch(() => {});
  };

  const handleAssignStaff = async (orderId: string, assignedTailor?: string, assignedRider?: string) => {
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot assign staff to orders.', 'অনুমতি নেই: স্টাফ নিয়োগ করার অনুমতি আপনার নেই।'));
      return;
    }
    setAssigningStaff(true);
    try {
      const res = await adminApi.assignOrderStaff(orderId, { assignedTailor, assignedRider });
      mergeUpdatedOrder(orderId, res.order, { assignedTailor, assignedRider });
      toast.success(t('Staff assigned successfully', 'স্টাফ সফলভাবে নিয়োগ করা হয়েছে'));
    } catch (err: any) {
      console.error('Failed to assign staff:', err);
      toast.error(err.message || t('Could not assign staff.', 'স্টাফ নিয়োগ করা যায়নি।'));
    } finally {
      setAssigningStaff(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selectedOrder) return;
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot update notes.', 'অনুমতি নেই: নোট আপডেট করার অনুমতি আপনার নেই।'));
      return;
    }
    try {
      const res: any = await adminApi.updateOrderNotes(selectedOrder.id, notesInput);
      mergeUpdatedOrder(selectedOrder.id, res?.order, { tailorNotes: notesInput });
      setEditingNotes(false);
      toast.success(t('Notes saved', 'নোট সংরক্ষণ করা হয়েছে'));
    } catch (err: any) {
      console.error('Failed to save note:', err);
      toast.error(err.message || t('Could not save note.', 'নোট সংরক্ষণ করা যায়নি।'));
    }
  };

  const handleProofFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('Please select an image file (JPG, PNG, WebP).', 'অনুগ্রহ করে ছবি ফাইল (JPG, PNG, WebP) নির্বাচন করুন।'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('Image size must be under 5MB.', 'ছবির আকার ৫ মেগাবাইটের কম হতে হবে।'));
      return;
    }
    setUploadingProof(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const uploadRes = await adminApi.uploadImage({
          dataUrl,
          filename: file.name,
          mimeType: file.type
        });
        if (uploadRes?.url) {
          setProofUrlInput(uploadRes.url);
          toast.success(t('Photo ready to save', 'ছবি আপলোডের জন্য প্রস্তুত'));
        }
      } catch (err: any) {
        console.error('Proof image upload error:', err);
        toast.error(err.message || t('Could not upload image.', 'ছবি আপলোড করা যায়নি।'));
      } finally {
        setUploadingProof(false);
        if (proofFileInputRef.current) proofFileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setUploadingProof(false);
      toast.error(t('Could not read the selected image.', 'নির্বাচিত ছবি পড়া যায়নি।'));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProofPhoto = async () => {
    if (!selectedOrder) return;
    if (!proofUrlInput.trim()) {
      proofUrlInputRef.current?.focus();
      toast.error(t('Please upload a photo or paste an image URL first.', 'সংরক্ষণ করার আগে ছবি আপলোড করুন অথবা ছবির লিংক দিন।'));
      return;
    }
    if (!canFollowUp) {
      toast.error(t('Permission denied: You cannot upload proof photos.', 'অনুমতি নেই: প্রুফ ফটো যুক্ত করার অনুমতি নেই।'));
      return;
    }
    try {
      const res = await adminApi.updateOrderProof(selectedOrder.id, { proofPhotoUrl: proofUrlInput.trim() });
      mergeUpdatedOrder(selectedOrder.id, res?.order, { proofPhotoUrl: proofUrlInput.trim() });
      setShowProofModal(false);
      setProofUrlInput('');
      toast.success(t('Proof photo saved', 'প্রুফ ছবি সংরক্ষণ করা হয়েছে'));
    } catch (err: any) {
      console.error('Failed to save proof photo:', err);
      toast.error(err.message || t('Could not save proof photo.', 'প্রুফ ফটো সংরক্ষণ করা যায়নি।'));
    }
  };

  const handleReconcilePayment = async (order: any) => {
    if (!order || !canManageFinance) return;
    setReconcilingPayment(true);
    try {
      const res = await paymentApi.reconcileOrder(order.id);
      if (res.status === 'reconciled') {
        await fetchOrders();
        if (res.riskFlagged) {
          toast.warning(
            t(
              res.message || 'Payment reconciled, but SSLCommerz flagged it for risk review.',
              res.messageBn || 'পেমেন্ট পাওয়া গেছে, তবে ঝুঁকিপূর্ণ হিসেবে চিহ্নিত হয়েছে।'
            )
          );
        } else {
          toast.success(
            t(
              res.message || 'Payment verified and reconciled from SSLCommerz.',
              res.messageBn || 'SSLCommerz থেকে পেমেন্ট যাচাই ও আপডেট সম্পন্ন হয়েছে।'
            )
          );
        }
      } else if (res.status === 'already_paid') {
        await fetchOrders();
        toast.info(t(res.message || 'Order is already paid.', res.messageBn || 'এই অর্ডারের পেমেন্ট ইতিমধ্যেই সম্পন্ন।'));
      } else {
        toast.info(
          t(
            res.message || `SSLCommerz status: ${res.gatewayStatus || 'Not Paid'}`,
            res.messageBn || `SSLCommerz স্ট্যাটাস: ${res.gatewayStatus || 'অপরিশোধিত'}`
          )
        );
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('Could not verify payment with SSLCommerz.', 'SSLCommerz থেকে পেমেন্ট যাচাই করা যায়নি।')
      );
    } finally {
      setReconcilingPayment(false);
    }
  };

  const handleClearRiskFlag = async (order: any) => {
    if (!order || !canManageFinance) return;
    setClearingRiskFlag(true);
    try {
      const res = await paymentApi.clearRiskFlag(order.id);
      mergeUpdatedOrder(order.id, undefined, {
        paymentRiskReviewedAt: res.reviewedAt,
        paymentRiskReviewedBy: res.reviewedBy,
      });
      toast.success(
        t('High-risk payment marked as reviewed and safe.', 'ঝুঁকিপূর্ণ পেমেন্ট যাচাইকৃত ও নিরাপদ হিসেবে চিহ্নিত হয়েছে।')
      );
    } catch (err: any) {
      toast.error(err?.message || t('Could not clear risk flag.', 'রিস্ক ফ্ল্যাগ আপডেট করা যায়নি।'));
    } finally {
      setClearingRiskFlag(false);
    }
  };

  const handleCheckRefundStatus = async (order: any) => {
    if (!order || !canManageFinance) return;
    setCheckingRefundStatus(true);
    try {
      const res = await paymentApi.checkRefundStatus(order.id);
      mergeUpdatedOrder(order.id, undefined, {
        refundStatus: res.status,
        refundStatusCheckedAt: res.checkedAt,
        refundRefId: res.refundRefId || order.refundRefId,
      });
      const labelMap: Record<string, { en: string; bn: string }> = {
        refunded: { en: 'Refund settled at bank.', bn: 'ব্যাংক থেকে রিফান্ড সম্পন্ন হয়েছে।' },
        processing: { en: 'Refund is currently processing at bank.', bn: 'ব্যাংকে রিফান্ড প্রক্রিয়াধীন আছে।' },
        initiated: { en: 'Refund initiated with SSLCommerz.', bn: 'SSLCommerz-এ রিফান্ড শুরু হয়েছে।' },
        cancelled: { en: 'Refund was cancelled by gateway.', bn: 'গেটওয়ে রিফান্ডটি বাতিল করেছে।' },
        unknown: { en: res.errorReason || 'Refund status could not be confirmed yet.', bn: 'রিফান্ড স্ট্যাটাস এখনো নিশ্চিত করা যায়নি।' },
      };
      const msg = labelMap[res.status] || labelMap.unknown;
      if (res.status === 'refunded') {
        toast.success(t(msg.en, msg.bn));
      } else if (res.status === 'cancelled' || res.status === 'unknown') {
        toast.warning(t(msg.en, msg.bn));
      } else {
        toast.info(t(msg.en, msg.bn));
      }
    } catch (err: any) {
      toast.error(
        err?.message ||
          t('Could not check SSLCommerz refund status.', 'SSLCommerz রিফান্ড স্ট্যাটাস যাচাই করা যায়নি।')
      );
    } finally {
      setCheckingRefundStatus(false);
    }
  };

  const handleTriggerRefund = async () => {
    if (!selectedOrder) return;
    if (!canManageFinance) {
      toast.error(
        t(
          'Permission denied: Only Shop Admin or Managers can issue refunds.',
          'অনুমতি নেই: শুধুমাত্র অ্যাডমিন বা ম্যানেজার রিফান্ড করতে পারবেন।'
        )
      );
      return;
    }

    const paySummary = getPaymentAmounts(selectedOrder);
    const maxRefundable = paySummary.paid;
    const requestedAmount = Number(refundAmountInput);
    const cleanReason = refundReasonInput.trim();

    if (maxRefundable <= 0) {
      toast.error(t('Cannot refund an unpaid order.', 'অপরিশোধিত অর্ডারে রিফান্ড করা যাবে না।'));
      return;
    }
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > maxRefundable + 0.01) {
      toast.error(
        t(
          `Refund amount must be between ৳1 and ${fmtMoney(maxRefundable)}.`,
          `রিফান্ডের পরিমাণ ৳১ থেকে ${fmtMoney(maxRefundable)}-এর মধ্যে হতে হবে।`
        )
      );
      return;
    }
    if (cleanReason.length < 3) {
      toast.error(
        t('Please enter a refund reason (at least 3 characters).', 'অনুগ্রহ করে কমপক্ষে ৩ অক্ষরের রিফান্ডের কারণ লিখুন।')
      );
      return;
    }

    setProcessingRefund(true);
    try {
      const res = await paymentApi.refund({
        orderId: selectedOrder.id,
        amount: requestedAmount,
        reason: cleanReason,
      });
      mergeUpdatedOrder(selectedOrder.id, res?.order || undefined, {
        paymentStatus: 'refunded',
        currentStage: 'cancelled',
        status: 'cancelled',
        balanceDue: 0,
        dueAmount: 0,
        refundAmount: res.refundAmount ?? requestedAmount,
        refundRefId: res.refundRefId || '',
        refundStatus: res.refundStatus || 'initiated',
        refundChannel: res.refundChannel || 'manual_offline',
      });
      setShowRefundModal(false);
      setRefundAmountInput('');
      setRefundReasonInput('');
      toast.success(
        t(
          res.message || 'Refund processed successfully',
          res.messageBn || 'রিফান্ড সফলভাবে সম্পন্ন হয়েছে'
        )
      );
      fetchOrders();
    } catch (err: any) {
      console.error('Failed to trigger refund:', err);
      toast.error(err.message || t('Could not issue refund.', 'রিফান্ড প্রক্রিয়া ব্যর্থ হয়েছে।'));
    } finally {
      setProcessingRefund(false);
    }
  };

  const handlePrintSlip = () => {
    if (!selectedOrder) return;
    window.print();
  };

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = orders.map((o) => o.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(visibleIds);
    }
  };

  const handleBulkUpdate = async () => {
    if (selectedOrderIds.length === 0) return;
    if (!bulkStatus && !bulkTailor && !bulkRider) {
      toast.error(
        t(
          'Select at least one change (stage, tailor, or rider) to apply.',
          'আপডেট করতে কমপক্ষে একটি ধাপ, কারিগর বা রাইডার নির্বাচন করুন।'
        )
      );
      return;
    }
    setApplyingBulk(true);
    try {
      const res = await adminApi.bulkUpdateOrders({
        orderIds: selectedOrderIds,
        status: bulkStatus || undefined,
        assignedTailor: bulkTailor || undefined,
        assignedRider: bulkRider || undefined
      });
      toast.success(
        t(
          `Updated ${res.updatedCount} orders successfully`,
          `${fmtNum(res.updatedCount)}টি অর্ডার সফলভাবে আপডেট হয়েছে`
        )
      );
      setSelectedOrderIds([]);
      setBulkStatus('');
      setBulkTailor('');
      setBulkRider('');
      await fetchOrders();
    } catch (err: any) {
      toast.error(err?.message || t('Bulk update failed', 'বাল্ক আপডেট করা যায়নি'));
    } finally {
      setApplyingBulk(false);
    }
  };

  const handleExportOrdersCsv = () => {
    if (orders.length === 0) {
      toast.info(t('No orders to export', 'এক্সপোর্ট করার মতো কোনো অর্ডার নেই'));
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`digital-dorji-orders-${today}.csv`, orders, [
      { header: 'Order Number', value: (o) => o.orderNumber },
      { header: 'Order Date', value: (o) => (o.createdAt ? new Date(o.createdAt).toLocaleString('en-GB') : '') },
      { header: 'Order Type', value: (o) => o.orderType || 'custom_own_fabric' },
      { header: 'Customer Name', value: (o) => o.customerName },
      { header: 'Phone', value: (o) => o.customerPhone },
      { header: 'Garment / Item', value: (o) => o.garment?.nameEn || o.garment?.nameBn || '' },
      { header: 'Stage', value: (o) => o.currentStage || o.status || '' },
      { header: 'Urgency', value: (o) => o.urgency || 'standard' },
      { header: 'Assigned Tailor', value: (o) => o.assignedTailor || '' },
      { header: 'Assigned Rider', value: (o) => o.assignedRider || '' },
      { header: 'Grand Total (BDT)', value: (o) => Number(o.grandTotal ?? o.total ?? 0) },
      { header: 'Paid (BDT)', value: (o) => getPaymentAmounts(o).paid },
      { header: 'Due (BDT)', value: (o) => getPaymentAmounts(o).due },
      { header: 'Payment Method', value: (o) => o.paymentMethod || 'cod' },
      { header: 'Payment Status', value: (o) => o.paymentStatus || 'pending' }
    ]);
    toast.success(t(`Exported ${orders.length} orders to CSV`, `${fmtNum(orders.length)}টি অর্ডার CSV ফাইল হিসেবে ডাউনলোড হয়েছে`));
  };

  const allPipelineStages = [
    { key: 'all', labelEn: 'All Stages', labelBn: 'সব ধাপ' },
    { key: 'new', labelEn: 'New Order', labelBn: 'নতুন অর্ডার' },
    { key: 'pickup_scheduled', labelEn: 'Pickup Scheduled', labelBn: 'পিকআপ নির্ধারিত' },
    { key: 'fabric_picked', labelEn: 'Fabric Picked', labelBn: 'কাপড় সংগ্রহ সম্পন্ন' },
    { key: 'fabric_received', labelEn: 'Confirmed / Fabric Received', labelBn: 'নিশ্চিত / কারখানায় প্রাপ্ত' },
    { key: 'cutting', labelEn: 'Cutting Table', labelBn: 'কাটিং চলছে' },
    { key: 'sewing', labelEn: 'Stitching', labelBn: 'সেলাই চলছে' },
    { key: 'quality_check', labelEn: 'QC & Packaging', labelBn: 'মান যাচাই ও প্যাকেজিং' },
    { key: 'ready', labelEn: 'Ready for Delivery', labelBn: 'ডেলিভারির জন্য প্রস্তুত' },
    { key: 'out_for_delivery', labelEn: 'Out for Delivery', labelBn: 'ডেলিভারি পথে' },
    { key: 'delivered', labelEn: 'Delivered', labelBn: 'ডেলিভারি সম্পন্ন' },
    { key: 'cancelled', labelEn: 'Cancelled', labelBn: 'বাতিল' },
    { key: 'returned', labelEn: 'Returned', labelBn: 'ফেরত' }
  ];

  const getStagesForOrder = (order: any) => {
    if (order?.isReadyMade || order?.orderType === 'ready_made') {
      return [
        { key: 'fabric_received', labelEn: 'Confirmed', labelBn: 'অর্ডার নিশ্চিত' },
        { key: 'quality_check', labelEn: 'Packing / Processing', labelBn: 'প্যাকেজিং চলছে' },
        { key: 'ready', labelEn: 'Ready for Delivery', labelBn: 'ডেলিভারির জন্য প্রস্তুত' },
        { key: 'out_for_delivery', labelEn: 'Out for Delivery', labelBn: 'ডেলিভারি পথে' },
        { key: 'delivered', labelEn: 'Delivered', labelBn: 'ডেলিভারি সম্পন্ন' },
        { key: 'cancelled', labelEn: 'Cancelled', labelBn: 'বাতিল' },
        { key: 'returned', labelEn: 'Returned', labelBn: 'ফেরত' }
      ];
    }
    if (order?.orderType === 'fabric_and_tailoring') {
      return [
        { key: 'fabric_received', labelEn: 'Fabric Ready at Atelier', labelBn: 'কাপড় কারখানায় প্রস্তুত' },
        { key: 'cutting', labelEn: 'Cutting Table', labelBn: 'কাটিং চলছে' },
        { key: 'sewing', labelEn: 'Stitching', labelBn: 'সেলাই চলছে' },
        { key: 'quality_check', labelEn: 'QC & Ironing', labelBn: 'মান যাচাই ও ইস্ত্রি' },
        { key: 'ready', labelEn: 'Ready for Delivery', labelBn: 'ডেলিভারির জন্য প্রস্তুত' },
        { key: 'out_for_delivery', labelEn: 'Out for Delivery', labelBn: 'ডেলিভারি পথে' },
        { key: 'delivered', labelEn: 'Delivered', labelBn: 'ডেলিভারি সম্পন্ন' },
        { key: 'cancelled', labelEn: 'Cancelled', labelBn: 'বাতিল' },
        { key: 'returned', labelEn: 'Returned', labelBn: 'ফেরত' }
      ];
    }
    return allPipelineStages.filter((s) => s.key !== 'all');
  };

  const getNextLinearStage = (order: any): { key: string; labelEn: string; labelBn: string } | null => {
    const current = normalizeStageKey(order?.currentStage || order?.status);
    if (current === 'delivered' || current === 'cancelled' || current === 'returned') return null;
    const stages = getStagesForOrder(order).filter((s) => s.key !== 'cancelled' && s.key !== 'returned');
    const idx = stages.findIndex((s) => s.key === current);
    if (idx === -1) return stages[0] || null;
    return stages[idx + 1] || null;
  };

  const getOrderTypeLabel = (orderType?: string) => {
    if (orderType === 'ready_made') return t('Ready-Made', 'রেডিমেড');
    if (orderType === 'fabric_and_tailoring') return t('Shop Fabric + Tailor', 'দোকানের কাপড় + সেলাই');
    return t(`Own Fabric (${radiusKm}km)`, `নিজস্ব কাপড় (${fmtNum(radiusKm)} কি.মি.)`);
  };

  const getPaymentStatusLabel = (status?: string, orderObj?: any) => {
    const s = String(status || 'pending').toLowerCase();
    const cancelled = orderObj ? isCancelledStage(orderObj.currentStage || orderObj.status) : false;
    if (s === 'refunded') return t('Refunded', 'রিফান্ড');
    if (cancelled) return t('Cancelled · No Due', 'বাতিল · বকেয়া নেই');
    if (isPaymentSettled(s)) return t('Paid', 'পরিশোধিত');
    if (s === 'cod_pending') return t('COD Due', 'সিওডি বকেয়া');
    if (s === 'advance_paid') return t('Partial', 'আংশিক পরিশোধিত');
    if (s === 'advance_verification_pending') return t('Verifying Advance', 'অগ্রিম যাচাই চলছে');
    return t('Pending', 'বকেয়া');
  };

  const humanizeTimelineActor = (actor?: string) => {
    const raw = String(actor || '').trim();
    if (!raw || raw.toLowerCase() === 'system' || raw.toLowerCase() === 'auto') {
      return t('System (Auto)', 'সিস্টেম (স্বয়ংক্রিয়)');
    }
    if (raw.toLowerCase() === 'admin') return t('Admin', 'অ্যাডমিন');
    return raw;
  };

  const humanizeTimelineText = (text?: string) => {
    const raw = String(text || '').trim();
    if (!raw) return '';
    return raw
      .replace(/\bready_for_delivery\b/gi, t('Ready for Delivery', 'ডেলিভারির জন্য প্রস্তুত'))
      .replace(/\bout_for_delivery\b/gi, t('Out for Delivery', 'ডেলিভারির পথে'))
      .replace(/\bcod_collected\b/gi, t('COD Collected', 'সিওডি আদায় হয়েছে'))
      .replace(/\bcod_paid\b/gi, t('COD Paid', 'সিওডি পরিশোধিত'))
      .replace(/\bcod_pending\b/gi, t('COD Due', 'সিওডি বকেয়া'))
      .replace(/\bpayment_verified\b/gi, t('Payment Verified', 'পেমেন্ট যাচাইকৃত'))
      .replace(/\bpayment_reversed\b/gi, t('Payment Reversed', 'পেমেন্ট রিভার্স হয়েছে'))
      .replace(/\badvance_paid\b/gi, t('Advance Paid', 'অগ্রিম পরিশোধিত'))
      .replace(/\badvance_verification_pending\b/gi, t('Advance Verification Pending', 'অগ্রিম যাচাই চলছে'))
      .replace(/\bfabric_received_at_shop\b/gi, t('Fabric Received', 'কাপড় গ্রহণ হয়েছে'))
      .replace(/\bcutting_in_progress\b/gi, t('Cutting', 'কাটিং চলছে'))
      .replace(/\bstitching_in_progress\b/gi, t('Stitching', 'সেলাই চলছে'))
      .replace(/\bquality_and_ironing\b/gi, t('QC & Ironing', 'কোয়ালিটি চেক ও আয়রন'));
  };

  const getMeasurementLabel = (key: string) => {
    const normalized = key.toLowerCase().replace(/[\s-]+/g, '_');
    const match = MEASUREMENT_LABELS[normalized];
    if (match) return isBn ? match.bn : match.en;
    return key.replace(/_/g, ' ');
  };

  const extractStyleEntries = (order: any): Array<{ label: string; value: string }> => {
    const resolved = resolveOrderCustomDesign(order, garments, lang);
    const entries: Array<{ label: string; value: string }> = resolved.designOptions.map((opt) => ({
      label: opt.groupLabel,
      value: opt.optionLabel,
    }));
    resolved.stitchingSpecItems.forEach((spec) => {
      entries.push({ label: spec.label, value: spec.value });
    });
    if (resolved.monogram) {
      entries.push({
        label: t('Monogram', 'মনোগ্রাম'),
        value: [
          `"${resolved.monogram.text}"`,
          resolved.monogram.placementLabel,
          resolved.monogram.fontLabel,
          resolved.monogram.color,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }
    return entries;
  };

  const getPaymentAmounts = (order: any) => {
    const total = Number(order?.grandTotal ?? order?.total) || 0;
    const paySt = String(order?.paymentStatus || 'pending').toLowerCase();
    if (paySt === 'refunded') {
      return { total, paid: 0, due: 0, refunded: Number(order?.refundAmount) || total };
    }
    if (isPaymentSettled(paySt)) {
      return { total, paid: total, due: 0, refunded: 0 };
    }
    const paid = Number(order?.paidAmount ?? order?.advancePaid ?? 0) || 0;
    const due = order?.balanceDue !== undefined ? Math.max(0, Number(order.balanceDue) || 0) : Math.max(0, total - paid);
    return { total, paid, due, refunded: 0 };
  };

  const tailorsList = staffList.filter(
    (s) =>
      !s.isDelivery &&
      (s.role === 'Master Tailor' ||
        s.role === 'Cutting Master' ||
        s.role === 'Artisan Stitcher' ||
        /tailor|stitch|cut|workshop|artisan/i.test(String(s.role || '')))
  );
  const ridersList = staffList.filter(
    (s) => Boolean(s.isDelivery) || /delivery|rider|pickup/i.test(String(s.role || ''))
  );

  const renderOrderInspectorBody = (order: any) => {
    const isRM = Boolean(order.isReadyMade || order.orderType === 'ready_made');
    const rawCurrentStage = order.currentStage || order.status || 'new';
    const normalizedCurrentStage = normalizeStageKey(rawCurrentStage);
    const orderIsCancelled = isCancelledStage(rawCurrentStage);
    const orderIsTerminal = isTerminalStage(rawCurrentStage);
    const availableStages = getStagesForOrder(order);
    const allowedTargets = new Set(
      getAllowedNextStages(rawCurrentStage, isRM ? 'ready_made' : order.orderType)
        .map((k) => normalizeStageKey(k))
    );
    const currentStageMetaForOrder = getStageMeta(rawCurrentStage);
    const nextStage = orderIsTerminal ? null : getNextLinearStage(order);
    const designSummary = resolveOrderCustomDesign(order, garments, lang);
    const paySummary = getPaymentAmounts(order);
    const settled = isPaymentSettled(order.paymentStatus);
    const isRefunded = String(order.paymentStatus || '').toLowerCase() === 'refunded';
    const codAllowedNow = canCollectCodAtStage(rawCurrentStage);
    const garmentLabel = isBn
      ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
      : order.garment?.nameEn || 'Custom Garment';
    const proofPhoto = order.proofPhotoUrl || order.fabricDetails?.fabricPhotoUrl || '';
    const historyItems = Array.isArray(order.statusHistory) ? [...order.statusHistory].reverse() : [];
    const showPickupAddress =
      !isRM && (order.orderType === 'custom_own_fabric' || designSummary.isSampleMeasurement);
    const contactHidden = Boolean(order.contactRedacted) || (!canViewCustomerContact && isStaffPortal);
    const canEditThisOrder = canFollowUp && (!isWorkshopStaff || order.isAssignedToMe === true);
    const canCollectCodHere = canFollowUp && !isWorkshopStaff;
    const workshopAllowedTargets = new Set([
      'fabric_received',
      'cutting',
      'sewing',
      'quality_check',
      'ready',
    ]);
    const nextStageAllowedForUser =
      nextStage && (!isWorkshopStaff || workshopAllowedTargets.has(normalizeStageKey(nextStage.key)));

    return (
      <div className="space-y-4">
        {/* Cancelled / Terminal Order Lock Banner */}
        {orderIsCancelled && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{t('Order Cancelled / Locked', 'অর্ডার বাতিল ও লক করা হয়েছে')}</p>
              <p className="text-[11px] text-rose-800/90 mt-0.5">
                {t(
                  'Stage changes and payment actions are disabled. Excluded from revenue, payments, and active counts.',
                  'ধাপ পরিবর্তন ও পেমেন্ট কার্যক্রম বন্ধ রাখা হয়েছে। এটি রাজস্ব ও সক্রিয় হিসাব থেকে বাদ দেওয়া হয়েছে।'
                )}
              </p>
            </div>
          </div>
        )}

        {/* 1-Tap Quick Stage Advance Banner (Always Opens Confirmation Modal) */}
        {canEditThisOrder && nextStageAllowedForUser && nextStage && !orderIsTerminal && (
          <button
            type="button"
            disabled={updatingStatus}
            onClick={() =>
              setConfirmAction({
                type: 'stage_change',
                order,
                fromStage: rawCurrentStage,
                toStage: nextStage.key,
                fromLabel: t(currentStageMetaForOrder.stageTitleEn, currentStageMetaForOrder.stageTitleBn),
                toLabel: t(nextStage.labelEn, nextStage.labelBn),
              })
            }
            className="w-full min-h-[46px] px-4 py-2.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-50"
          >
            <span className="truncate">
              {t('Advance to:', 'পরবর্তী ধাপে নিন:')} {t(nextStage.labelEn, nextStage.labelBn)}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        )}

        {/* Garment, Fabric & Customization Summary */}
        <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5 text-xs">
          <div className="flex items-start gap-3">
            {order.garment?.image && (
              <img
                src={order.garment.image}
                alt={garmentLabel}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl object-cover border border-[#DCE0E6] bg-[#FCFBF8] shrink-0"
              />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[11px] font-semibold text-[#475569]">
                {getOrderTypeLabel(order.orderType)}
              </div>
              <div className="text-sm font-bold text-[#0F172A] leading-snug">{garmentLabel}</div>
              {order.createdAt && (
                <div className="text-[11px] text-[#475569] font-mono tabular-nums">
                  {new Date(order.createdAt).toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Ready-Made Line Items */}
          {isRM && Array.isArray(order.readyMadeItems) && order.readyMadeItems.length > 0 && (
            <div className="pt-2 border-t border-[#DCE0E6] space-y-1.5">
              <span className="text-[11px] font-semibold text-[#475569] block">
                {t('Ordered Items', 'অর্ডারকৃত পণ্যসমূহ')}
              </span>
              {order.readyMadeItems.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 bg-[#FCFBF8] px-2.5 py-2 rounded-lg border border-[#DCE0E6]"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#0F172A] truncate">
                      {isBn ? item.product_name_bn || item.product_name_en : item.product_name_en}
                    </div>
                    <div className="text-[11px] text-[#475569]">
                      {item.selected_size ? `${t('Size', 'সাইজ')}: ${item.selected_size}` : ''}
                      {item.selected_color ? ` · ${item.selected_color}` : ''}
                      {` · ${fmtNum(item.quantity || 1)} ${t('pcs', 'টি')}`}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-[#0F172A] shrink-0">
                    {fmtMoney(item.line_total || (Number(item.unit_price || item.price) || 0) * (Number(item.quantity) || 1))}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Bespoke Fabric Summary */}
          {!isRM && order.fabricDetails && (
            <div className="pt-2 border-t border-[#DCE0E6] grid grid-cols-2 gap-2 text-[11px]">
              {order.fabricDetails.fabricType && (
                <div className="bg-[#FCFBF8] p-2 rounded-lg border border-[#DCE0E6]">
                  <span className="text-[#64748B] block">{t('Fabric', 'কাপড়')}</span>
                  <span className="font-semibold text-[#0F172A]">{order.fabricDetails.fabricType}</span>
                </div>
              )}
              {(order.fabricDetails.colorName || order.fabricDetails.lengthGaz > 0) && (
                <div className="bg-[#FCFBF8] p-2 rounded-lg border border-[#DCE0E6]">
                  <span className="text-[#64748B] block">{t('Color / Length', 'রঙ / পরিমাণ')}</span>
                  <span className="font-semibold text-[#0F172A] font-mono tabular-nums">
                    {[
                      order.fabricDetails.colorName,
                      order.fabricDetails.lengthGaz > 0 ? `${fmtNum(order.fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')}` : ''
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Customer's Chosen Custom Design, Stitching Specs & Own-Fabric Photos (Promoted Above Addresses) */}
        {!isRM && (
          <OrderCustomDesignSection
            order={order}
            onOpenPhoto={setPhotoLightbox}
          />
        )}

        {/* Measurements Snapshot (Promoted Above Addresses) */}
        {!isRM && Object.keys(order.measurements || {}).length > 0 && (
          <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0F172A]">
                {t('Measurements (Inches)', 'পরিমাপের মাপ (ইঞ্চি)')}
              </span>
              {order.measurementMethod && (
                <span className="text-[11px] font-medium text-[#475569]">
                  {order.measurementMethod === 'reference_sample'
                    ? t('Reference Sample', 'নমুনা পোশাক')
                    : order.measurementMethod === 'size_preset'
                    ? t('Standard Size', 'স্ট্যান্ডার্ড সাইজ')
                    : t('Manual / Saved', 'কাস্টম মাপ')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {Object.entries(order.measurements || {}).map(([key, val]) => (
                <div key={key} className="p-2 bg-[#FCFBF8] rounded-lg border border-[#DCE0E6]">
                  <span className="text-[11px] text-[#475569] block truncate font-medium">
                    {getMeasurementLabel(key)}
                  </span>
                  <span className="text-sm font-bold text-[#0F172A] font-mono tabular-nums">
                    {fmtNum(val as number)}&quot;
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sample Garment Pickup & Photos (Strictly shown ONLY when measurementMethod === 'reference_sample') */}
        {!isRM && designSummary.isSampleMeasurement && (
          <div className="p-3.5 bg-emerald-50 rounded-xl border border-emerald-200 text-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-emerald-700" />
                <span>{t('Sample Pickup & Photos', 'স্যাম্পল পিকআপ ও ছবি')}</span>
              </span>
              {order.referenceClothDetails?.tagNumber && (
                <span className="font-mono tabular-nums text-[11px] font-bold text-emerald-900">
                  #{order.referenceClothDetails.tagNumber}
                </span>
              )}
            </div>
            {designSummary.samplePhotos.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {designSummary.samplePhotos.map((photo, idx) => (
                  <button
                    key={`${photo.src}-${idx}`}
                    type="button"
                    onClick={() =>
                      setPhotoLightbox({
                        orderNumber: String(order.orderNumber || order.id || ''),
                        photos: designSummary.samplePhotos,
                        index: idx,
                      })
                    }
                    aria-label={`${t('View sample photo', 'স্যাম্পল ছবি দেখুন')}: ${photo.label}`}
                    className="group relative w-14 h-14 rounded-lg overflow-hidden border border-emerald-300 bg-[#FCFBF8] shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  >
                    <img
                      src={photo.src}
                      referrerPolicy="no-referrer"
                      alt={photo.label}
                      className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-1 w-4 h-4 rounded bg-[#0F172A]/75 text-[#FCFBF8] flex items-center justify-center"
                    >
                      <ZoomIn className="w-2.5 h-2.5" />
                    </span>
                  </button>
                ))}
              </div>
            )}
            {order.referenceClothDetails?.description && (
              <p className="text-[#1E293B]">
                <strong>{t('Note', 'নোট')}:</strong> {order.referenceClothDetails.description}
              </p>
            )}
          </div>
        )}

        {/* Payment Summary Card */}
        <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#334155]" />
              <span>{t('Payment Summary', 'পেমেন্ট সারাংশ')}</span>
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${
                orderIsCancelled
                  ? 'text-slate-700 bg-slate-100 border-slate-300'
                  : settled
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                  : isRefunded
                  ? 'text-rose-800 bg-rose-50 border-rose-200'
                  : 'text-[#92400E] bg-[#FEF3C7] border-[#FDE68A]'
              }`}
            >
              {orderIsCancelled
                ? getPaymentStatusLabel(order.paymentStatus, order)
                : `${(order.paymentMethod || 'COD').toUpperCase()} · ${getPaymentStatusLabel(order.paymentStatus, order)}`}
            </span>
          </div>
          {order.parentCartOrderNumber && (
            <p className="text-[11px] text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1 font-medium">
              {t(
                `Split part of parent order ${order.parentCartOrderNumber} (combined amounts tracked on parent order).`,
                `এটি মূল অর্ডার ${order.parentCartOrderNumber}-এর অংশ (সমন্বিত হিসাব মূল অর্ডারে সংরক্ষিত)।`
              )}
            </p>
          )}

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#FCFBF8] p-2 rounded-xl border border-[#DCE0E6]">
              <span className="text-[11px] text-[#475569] block">{t('Total', 'মোট বিল')}</span>
              <span className="font-mono tabular-nums font-bold text-[#0F172A]">
                {fmtMoney(paySummary.total)}
              </span>
            </div>
            <div className="bg-[#FCFBF8] p-2 rounded-xl border border-[#DCE0E6]">
              <span className="text-[11px] text-[#475569] block">{t('Paid', 'পরিশোধিত')}</span>
              <span className="font-mono tabular-nums font-bold text-emerald-700">
                {fmtMoney(paySummary.paid)}
              </span>
            </div>
            <div className="bg-[#FCFBF8] p-2 rounded-xl border border-[#DCE0E6]">
              <span className="text-[11px] text-[#475569] block">
                {isRefunded ? t('Refunded', 'রিফান্ড') : t('Due', 'বকেয়া')}
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  isRefunded ? 'text-rose-700' : paySummary.due > 0 ? 'text-[#B45309]' : 'text-[#0F172A]'
                }`}
              >
                {fmtMoney(isRefunded ? paySummary.refunded : paySummary.due)}
              </span>
            </div>
          </div>

          {!orderIsCancelled &&
            !isRefunded &&
            !settled &&
            paySummary.paid === 0 &&
            typeof order.payableAmount === 'number' &&
            order.payableAmount > 0 &&
            order.payableAmount < paySummary.total && (
              <div className="space-y-1 text-[11px] px-2.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>{t('Advance Payable Now', 'এখন প্রদেয় অগ্রিম')}</span>
                  <span className="font-mono tabular-nums">{fmtMoney(order.payableAmount)}</span>
                </div>
                <div className="flex items-center justify-between gap-2 font-semibold text-amber-900/90">
                  <span>{t('COD Due on Delivery', 'ডেলিভারিতে বাকি (COD)')}</span>
                  <span className="font-mono tabular-nums">
                    {fmtMoney(Math.max(0, paySummary.total - order.payableAmount))}
                  </span>
                </div>
              </div>
            )}

          {(order.paymentTrxId || order.transactionId) && (
            <div className="text-[11px] text-[#475569] font-mono tabular-nums truncate">
              TrxID: {order.paymentTrxId || order.transactionId}
            </div>
          )}

          {/* High-Risk Payment Review Banner (SSLCommerz risk_level === '1') */}
          {String(order.paymentRiskLevel || '0') === '1' && !order.paymentRiskReviewedAt && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2 text-rose-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold text-xs">
                    {t('High-Risk SSLCommerz Payment — Review Before Dispatch', 'ঝুঁকিপূর্ণ SSLCommerz পেমেন্ট — ডেলিভারির আগে যাচাই করুন')}
                  </p>
                  {order.paymentRiskTitle && (
                    <p className="text-[11px] text-rose-800/90 mt-0.5 break-words">
                      {order.paymentRiskTitle}
                    </p>
                  )}
                </div>
              </div>
              {canManageFinance && (
                <button
                  type="button"
                  disabled={clearingRiskFlag}
                  onClick={() => handleClearRiskFlag(order)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FCFBF8] hover:bg-rose-100/70 border border-rose-300 text-rose-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {clearingRiskFlag
                      ? t('Updating...', 'আপডেট হচ্ছে...')
                      : t('Approve & Clear Risk Flag', 'যাচাই সম্পন্ন ও রিস্ক ফ্ল্যাগ মুছুন')}
                  </span>
                </button>
              )}
            </div>
          )}

          {String(order.paymentRiskLevel || '0') === '1' && order.paymentRiskReviewedAt && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t(
                  `Risk flag reviewed by ${order.paymentRiskReviewedBy || 'Admin'}`,
                  `${order.paymentRiskReviewedBy || 'অ্যাডমিন'} দ্বারা রিস্ক ফ্ল্যাগ যাচাইকৃত`
                )}
              </span>
            </div>
          )}

          {/* Refund Reference & Live Bank Refund Status Polling */}
          {isRefunded && (order.refundRefId || order.refundStatus) && (
            <div className="rounded-xl border border-[#DCE0E6] bg-[#FCFBF8] p-3 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#334155]">
                  {order.refundChannel === 'manual_offline'
                    ? t('Offline / Manual Refund', 'অফলাইন / ম্যানুয়াল রিফান্ড')
                    : t('SSLCommerz Refund Status', 'SSLCommerz রিফান্ড স্ট্যাটাস')}
                </span>
                <span
                  className={`font-bold ${
                    order.refundStatus === 'refunded'
                      ? 'text-emerald-700'
                      : order.refundStatus === 'cancelled'
                      ? 'text-rose-700'
                      : 'text-amber-800'
                  }`}
                >
                  {order.refundStatus === 'refunded'
                    ? t('Settled at Bank', 'ব্যাংকে সম্পন্ন')
                    : order.refundStatus === 'processing'
                    ? t('Processing at Bank', 'ব্যাংকে প্রক্রিয়াধীন')
                    : order.refundStatus === 'cancelled'
                    ? t('Cancelled', 'বাতিল')
                    : t('Initiated', 'শুরু হয়েছে')}
                </span>
              </div>
              {order.refundRefId && (
                <p className="font-mono tabular-nums text-[#475569] break-all">
                  Ref: {order.refundRefId}
                </p>
              )}
              {canManageFinance && order.refundRefId && (
                <button
                  type="button"
                  disabled={checkingRefundStatus}
                  onClick={() => handleCheckRefundStatus(order)}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F6F4EF] hover:bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingRefundStatus ? 'animate-spin' : ''}`} />
                  <span>
                    {checkingRefundStatus
                      ? t('Checking Bank Status...', 'স্ট্যাটাস যাচাই হচ্ছে...')
                      : t('Check Refund Status', 'রিফান্ড স্ট্যাটাস দেখুন')}
                  </span>
                </button>
              )}
            </div>
          )}

          {order.deliveryFeeOverridden && (
            <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
              {t(
                `Delivery fee manually overridden to ${fmtMoney(order.deliveryCharge ?? order.shippingCost ?? 0)}`,
                `ডেলিভারি ফি ম্যানুয়াল ওভাররাইড করা হয়েছে: ${fmtMoney(order.deliveryCharge ?? order.shippingCost ?? 0)}`
              )}
              {order.deliveryFeeOverrideReason ? ` · ${order.deliveryFeeOverrideReason}` : ''}
            </div>
          )}

          {/* Admin Finance Actions (Disabled for Cancelled / Returned Orders) */}
          {!orderIsCancelled && !isRefunded && (
            <div className="space-y-2">
              {!settled && canCollectCodHere && codAllowedNow && paySummary.due > 0 && (
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() =>
                    setConfirmAction({
                      type: 'collect_cod',
                      order,
                      amount: paySummary.due,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {markingPaid
                      ? t('Updating...', 'আপডেট হচ্ছে...')
                      : t(`Collect COD (${fmtMoney(paySummary.due)})`, `সিওডি আদায় (${fmtMoney(paySummary.due)})`)}
                  </span>
                </button>
              )}

              {canManageFinance && !settled && (
                <>
                  {order.latestTranId && (
                    <button
                      type="button"
                      disabled={reconcilingPayment}
                      onClick={() => handleReconcilePayment(order)}
                      className="w-full min-h-[40px] px-3 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${reconcilingPayment ? 'animate-spin' : ''}`} />
                      <span>
                        {reconcilingPayment
                          ? t('Verifying with SSLCommerz...', 'SSLCommerz-এ যাচাই হচ্ছে...')
                          : t('Re-Verify Payment with SSLCommerz', 'SSLCommerz থেকে পেমেন্ট যাচাই করুন')}
                      </span>
                    </button>
                  )}

                  {codAllowedNow ? (
                    <button
                      type="button"
                      disabled={markingPaid}
                      onClick={() =>
                        setConfirmAction({
                          type: 'mark_paid',
                          order,
                          amount: paySummary.total,
                        })
                      }
                      className="w-full min-h-[40px] px-3 py-2 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                      <span>
                        {markingPaid
                          ? t('Updating...', 'আপডেট হচ্ছে...')
                          : t('Mark Payment as Paid', 'পেমেন্ট পরিশোধিত চিহ্নিত করুন')}
                      </span>
                    </button>
                  ) : (
                    <p className="text-[11px] text-[#64748B] bg-[#EFECE6]/70 border border-[#DCE0E6] rounded-lg px-2.5 py-1.5">
                      {t(
                        'Manual payment collection (Mark Paid / Collect COD) unlocks once the order is Out for Delivery.',
                        'ম্যানুয়াল পেমেন্ট আদায় (পরিশোধিত / সিওডি আদায়) অর্ডার ডেলিভারির পথে গেলে চালু হবে।'
                      )}
                    </p>
                  )}
                </>
              )}

              {canReversePayment && paySummary.paid > 0 && (
                <button
                  type="button"
                  disabled={markingPaid}
                  onClick={() =>
                    setConfirmAction({
                      type: 'reverse_payment',
                      order,
                      amount: paySummary.paid,
                    })
                  }
                  className="w-full min-h-[40px] px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-800" />
                  <span>{t('Reverse collection', 'পেমেন্ট আদায় রিভার্স করুন')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Customer Info with Click-to-Call (Redacted for roles without customer contact permission) */}
        <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2 text-xs">
          <span className="text-[11px] text-[#475569] font-semibold block">
            {t('Customer Contact', 'গ্রাহকের যোগাযোগ')}
          </span>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-[#0F172A] text-sm truncate">{order.customerName}</p>
              {!contactHidden && order.customerPhone ? (
                <a
                  href={`tel:${order.customerPhone}`}
                  className="text-[#1E293B] font-mono font-semibold flex items-center gap-1 mt-0.5 hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{order.customerPhone}</span>
                </a>
              ) : (
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  {t('Phone & street address hidden for your role', 'আপনার ভূমিকার জন্য ফোন ও ঠিকানা গোপন রাখা হয়েছে')}
                </p>
              )}
            </div>
            {!contactHidden && order.customerPhone && (
              <a
                href={`tel:${order.customerPhone}`}
                className="min-h-[40px] px-3.5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs rounded-xl flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{t('Call', 'কল করুন')}</span>
              </a>
            )}
          </div>
        </div>

        {/* Addresses (Pickup only shown when relevant) */}
        <div className="space-y-2.5 text-xs">
          {showPickupAddress && (
            <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#475569] font-semibold">
                  {t('Pickup Address', 'পিকআপ ঠিকানা')}
                </span>
                {!contactHidden && (
                  <a
                    href={
                      typeof order.pickupAddress?.customerLat === 'number' &&
                      typeof order.pickupAddress?.customerLng === 'number'
                        ? `https://www.google.com/maps/search/?api=1&query=${order.pickupAddress.customerLat},${order.pickupAddress.customerLng}`
                        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                            [order.pickupAddress?.streetAddress, order.pickupAddress?.area, order.pickupAddress?.division]
                              .filter(Boolean)
                              .join(', ')
                          )}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#1E293B] font-semibold hover:underline flex items-center gap-1"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>{t('Map', 'ম্যাপ')}</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
              <p className="text-[#0F172A] font-semibold">
                {contactHidden
                  ? [order.pickupAddress?.area, order.pickupAddress?.division].filter(Boolean).join(', ') ||
                    t('Area restricted', 'এলাকা সীমাবদ্ধ')
                  : [
                      order.pickupAddress?.streetAddress || t('Not specified', 'উল্লেখ নেই'),
                      order.pickupAddress?.apartmentFloor,
                      order.pickupAddress?.area,
                      order.pickupAddress?.division,
                    ]
                      .filter(Boolean)
                      .join(', ')}
              </p>
              {!contactHidden &&
                ((order as any).pinQuality === 'needs_review' ||
                  (order as any).pinQuality === 'approximate') && (
                <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                  {t(
                    'Approximate / off-road map pin — call customer to verify exact spot before dispatch.',
                    'আনুমানিক / রাস্তার বাইরের ম্যাপ পিন — রাইডার পাঠানোর আগে গ্রাহককে কল করে সঠিক অবস্থান যাচাই করুন।'
                  )}
                </p>
              )}
              {!contactHidden && order.pickupAddress?.fullName && (
                <p className="text-[11px] text-[#475569] font-mono tabular-nums">
                  {order.pickupAddress.fullName} · {order.pickupAddress.phone}
                </p>
              )}
            </div>
          )}

          {(() => {
            const deliv = order.deliveryAddress || order.pickupAddress;
            const isSeparate = !isRM && order.deliverySameAsPickup === false && Boolean(order.deliveryAddress);
            return (
              <div className="p-3.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#475569] font-semibold">
                    {t('Delivery Address', 'ডেলিভারি ঠিকানা')}
                    {showPickupAddress && (
                      <> · {isSeparate ? t('Separate', 'আলাদা') : t('Same as Pickup', 'পিকআপের মতোই')}</>
                    )}
                  </span>
                  {!contactHidden && (
                    <a
                      href={
                        typeof deliv?.customerLat === 'number' && typeof deliv?.customerLng === 'number'
                          ? `https://www.google.com/maps/search/?api=1&query=${deliv.customerLat},${deliv.customerLng}`
                          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              [deliv?.streetAddress, deliv?.area, deliv?.division].filter(Boolean).join(', ')
                            )}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#1E293B] font-semibold hover:underline flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>{t('Map', 'ম্যাপ')}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
                <p className="text-[#0F172A] font-semibold">
                  {contactHidden
                    ? [deliv?.area, deliv?.division].filter(Boolean).join(', ') ||
                      t('Area restricted', 'এলাকা সীমাবদ্ধ')
                    : [
                        deliv?.streetAddress || t('Doorstep Address', 'বাসার ঠিকানা'),
                        deliv?.apartmentFloor,
                        deliv?.area,
                        deliv?.division,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                </p>
                {!contactHidden && deliv?.fullName && (
                  <p className="text-[11px] text-[#475569] font-mono tabular-nums">
                    {deliv.fullName} · {deliv.phone}
                  </p>
                )}
              </div>
            );
          })()}

          {/* Collapsible Route Map & Logistics Status (Hidden when customer address is redacted; disabled on cancelled orders) */}
          {!contactHidden && (
          <div className={`bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] overflow-hidden ${orderIsCancelled ? 'opacity-60' : ''}`}>
            <button
              type="button"
              disabled={orderIsCancelled}
              onClick={() => {
                if (!orderIsCancelled) setMapSectionOpen((prev) => !prev);
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A] hover:bg-[#EFECE6] cursor-pointer transition-colors disabled:cursor-not-allowed disabled:hover:bg-[#F6F4EF]"
            >
              <span className="flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {orderIsCancelled
                    ? t('Route Map (Disabled — Order Cancelled)', 'রুট ম্যাপ (বন্ধ — অর্ডার বাতিল)')
                    : t('Route Map & Rider Tracking', 'রুট ম্যাপ ও লজিস্টিকস স্ট্যাটাস')}
                </span>
              </span>
              {!orderIsCancelled && (mapSectionOpen ? <ChevronUp className="w-4 h-4 text-[#475569]" /> : <ChevronDown className="w-4 h-4 text-[#475569]" />)}
            </button>

            {mapSectionOpen && !orderIsCancelled && (
              <div className="p-3.5 pt-1 space-y-3 border-t border-[#DCE0E6]">
                {(() => {
                  const sampleAddr = order.referenceClothDetails?.samplePickupAddress;
                  const pickupSource =
                    typeof sampleAddr?.customerLat === 'number' && typeof sampleAddr?.customerLng === 'number'
                      ? sampleAddr
                      : order.pickupAddress;
                  const deliverySource = order.deliveryAddress || order.pickupAddress;
                  const stageKey = String(order.currentStage || '').toLowerCase();
                  const activeDefaultLeg: 'pickup' | 'delivery' =
                    stageKey === 'pickup_scheduled' ||
                    stageKey === 'deliveryman_enroute_pickup' ||
                    stageKey === 'collected'
                      ? 'pickup'
                      : 'delivery';

                  return (
                    <ErrorBoundary
                      resetKey={order.id}
                      fallbackTitle={t('Location not available', 'লোকেশন পাওয়া যায়নি')}
                      fallbackMessage={t(
                        'No map pin or coordinates are saved for this order.',
                        'এই অর্ডারের জন্য কোনো ম্যাপ পিন বা লোকেশন সংরক্ষিত নেই।'
                      )}
                    >
                      <OrderRouteMap
                        key={`admin-route-${order.id}`}
                        defaultLeg={activeDefaultLeg}
                        workshop={{
                          lat: shopSettings?.shopLat,
                          lng: shopSettings?.shopLng,
                          radiusKm: shopSettings?.pickupServiceRadiusKm,
                          name: shopSettings?.shopName || 'Digital Dorji Workshop',
                        }}
                        pickup={{
                          lat: pickupSource?.customerLat,
                          lng: pickupSource?.customerLng,
                          label: t('Pickup Location', 'পিকআপ লোকেশন'),
                          formattedAddress:
                            pickupSource?.formattedAddress ||
                            [pickupSource?.streetAddress, pickupSource?.area, pickupSource?.division]
                              .filter(Boolean)
                              .join(', '),
                          streetAddress: pickupSource?.streetAddress,
                          routeSummary: order.pickupRouteSummary || pickupSource?.routeSummary,
                        }}
                        delivery={{
                          lat: deliverySource?.customerLat,
                          lng: deliverySource?.customerLng,
                          label: t('Delivery Location', 'ডেলিভারি লোকেশন'),
                          formattedAddress:
                            deliverySource?.formattedAddress ||
                            [deliverySource?.streetAddress, deliverySource?.area, deliverySource?.division]
                              .filter(Boolean)
                              .join(', '),
                          streetAddress: deliverySource?.streetAddress,
                          routeSummary: order.deliveryRouteSummary || deliverySource?.routeSummary,
                        }}
                        heightClass="h-[200px]"
                        onRoutesComputed={(metrics) => handlePersistOrderRoutes(order.id, metrics)}
                      />
                    </ErrorBoundary>
                  );
                })()}

                {(() => {
                  const currentLogistics = deriveLogisticsStatus(order);
                  const latestLog = Array.isArray(order.logisticsStatusHistory) ? order.logisticsStatusHistory[0] : null;
                  const currentMeta = getLogisticsStatusMeta(currentLogistics);
                  return (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#334155]">
                          {t('Logistics Status', 'লজিস্টিকস স্ট্যাটাস')}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${currentMeta.badgeClass}`}>
                          {t(currentMeta.labelEn, currentMeta.labelBn)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {LOGISTICS_STATUS_STEPS.map((step) => {
                          const isActive = currentLogistics === step.value;
                          return (
                            <button
                              key={step.value}
                              type="button"
                              disabled={updatingLogistics || !canEditThisOrder || isWorkshopStaff}
                              onClick={() => handleLogisticsStatusChange(order.id, step.value)}
                              className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                isActive
                                  ? 'bg-[#1E293B] text-[#FCFBF8] border-[#0F172A]'
                                  : 'bg-[#FCFBF8] text-[#1E293B] border-[#DCE0E6] hover:bg-[#EFECE6]'
                              }`}
                            >
                              {t(step.labelEn, step.labelBn)}
                            </button>
                          );
                        })}
                      </div>

                      {latestLog && (
                        <p className="text-[11px] text-[#475569]">
                          {t('Updated by', 'আপডেট করেছেন')}{' '}
                          <strong className="text-[#0F172A]">{latestLog.updatedBy || t('Staff', 'স্টাফ')}</strong> ·{' '}
                          {new Date(latestLog.timestamp).toLocaleString()}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
          )}
        </div>

        {/* Stage Change Selector (Staged Locally — Never Commits on Change/Arrow Keys) */}
        <div className="space-y-2.5 pt-2 border-t border-[#DCE0E6]">
          <label className="text-xs font-bold text-[#0F172A] block">
            {t('Update Order Stage', 'অর্ডারের ধাপ পরিবর্তন করুন')}
          </label>
          {(() => {
            const currentDropdownValue = availableStages.some((s) => s.key === normalizedCurrentStage)
              ? normalizedCurrentStage
              : availableStages[0]?.key || 'fabric_received';
            const effectiveStaged = availableStages.some((s) => s.key === stagedStage)
              ? stagedStage
              : currentDropdownValue;
            const stageDirty = effectiveStaged !== currentDropdownValue;
            const targetStageObj = availableStages.find((s) => s.key === effectiveStaged);

            return (
              <div className="space-y-2">
                <select
                  value={effectiveStaged}
                  disabled={updatingStatus || !canEditThisOrder || orderIsTerminal}
                  onChange={(e) => setStagedStage(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#1E293B] disabled:opacity-50"
                >
                  {availableStages.map((s) => {
                    const isCurrent = s.key === currentDropdownValue;
                    const isAllowed =
                      isCurrent ||
                      (allowedTargets.has(s.key) &&
                        (!isWorkshopStaff || workshopAllowedTargets.has(s.key)));
                    return (
                      <option key={s.key} value={s.key} disabled={!isAllowed}>
                        {t(s.labelEn, s.labelBn)}
                        {isCurrent ? ` (${t('Current', 'বর্তমান')})` : ''}
                      </option>
                    );
                  })}
                </select>

                {isWorkshopStaff && !order.isAssignedToMe && !orderIsTerminal && (
                  <p className="text-[11px] text-[#64748B]">
                    {t(
                      'Read-only: this job is assigned to another tailor.',
                      'শুধুমাত্র দেখার জন্য: এই কাজটি অন্য কারিগরের নামে বরাদ্দ।'
                    )}
                  </p>
                )}

                {orderIsTerminal && (
                  <p className="text-[11px] text-[#64748B]">
                    {t(
                      'This order is in a final stage and cannot be moved to another stage.',
                      'এই অর্ডারটি চূড়ান্ত ধাপে রয়েছে এবং পরিবর্তন করা যাবে না।'
                    )}
                  </p>
                )}

                {!orderIsTerminal && canEditThisOrder && stageDirty && targetStageObj && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => setStagedStage(currentDropdownValue)}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#EFECE6] hover:bg-[#E4E1DA] border border-[#C5CBD4] text-[#0F172A] text-xs font-semibold cursor-pointer"
                    >
                      {t('Reset', 'রিসেট')}
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() =>
                        setConfirmAction({
                          type: 'stage_change',
                          order,
                          fromStage: rawCurrentStage,
                          toStage: targetStageObj.key,
                          fromLabel: t(currentStageMetaForOrder.stageTitleEn, currentStageMetaForOrder.stageTitleBn),
                          toLabel: t(targetStageObj.labelEn, targetStageObj.labelBn),
                        })
                      }
                      className="flex-1 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {t('Confirm Stage Change', 'ধাপ পরিবর্তন নিশ্চিত করুন')}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {/* 1-Click Customer Update via WhatsApp or Copy (Hidden when customer contact is restricted) */}
          {!contactHidden && (() => {
            const currentStageMeta = availableStages.find((s) => s.key === normalizedCurrentStage);
            const renderedUpdateMessage = renderCustomerOrderMessage(
              messageTemplates,
              normalizedCurrentStage,
              {
                customerName: order.customerName,
                orderNumber: order.orderNumber,
                amount: paySummary.total,
                stageLabel: currentStageMeta?.labelBn,
                isReadyMade: isRM,
              }
            );
            const waUrl = buildWhatsAppOrderUrl(order.customerPhone, renderedUpdateMessage);
            const isCopied = copiedMsgOrderId === order.id;

            const handleCopyMessage = async () => {
              try {
                await navigator.clipboard.writeText(renderedUpdateMessage);
                setCopiedMsgOrderId(order.id);
                toast.success(t('Update message copied', 'আপডেট বার্তা কপি হয়েছে'));
                setTimeout(() => {
                  setCopiedMsgOrderId((prev) => (prev === order.id ? null : prev));
                }, 2000);
              } catch {
                toast.error(t('Could not copy message', 'বার্তা কপি করা যায়নি'));
              }
            };

            return (
              <div className="p-3 rounded-xl bg-[#F6F4EF] border border-[#DCE0E6] space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>{t('Send Stage Update to Customer', 'গ্রাহককে ধাপ আপডেট পাঠান')}</span>
                  </span>
                </div>
                <p className="text-[11px] text-[#334155] leading-relaxed bg-[#FCFBF8] px-2.5 py-2 rounded-lg border border-[#E5E2DC]">
                  {renderedUpdateMessage}
                </p>
                <div className="flex items-center gap-2">
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('WhatsApp Update', 'হোয়াটসঅ্যাপে পাঠান')}</span>
                    </a>
                  ) : (
                    <span className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#EFECE6] text-[#64748B] text-xs font-semibold flex items-center justify-center gap-1.5">
                      {t('No phone number', 'ফোন নম্বর নেই')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyMessage}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t('Copied', 'কপি হয়েছে')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#334155]" />
                        <span>{t('Copy Text', 'কপি করুন')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Staff Assignments (Hide Tailor for Ready-Made; gated by canAssignStaff) */}
        <div className={`grid grid-cols-1 ${isRM ? '' : 'sm:grid-cols-2'} gap-2.5 text-xs pt-2 border-t border-[#DCE0E6]`}>
          {!isRM && (
            <div>
              <label className="text-[11px] text-[#475569] font-semibold block mb-1">
                {t('Assign Tailor', 'কারিগর নিয়োগ')}
              </label>
              <select
                value={order.assignedTailor || ''}
                disabled={assigningStaff || !canAssignStaff || orderIsCancelled}
                onChange={(e) => handleAssignStaff(order.id, e.target.value, order.assignedRider)}
                className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] font-medium disabled:opacity-50"
              >
                <option value="">{t('Unassigned', 'নিয়োগ হয়নি')}</option>
                {tailorsList.map((st) => (
                  <option key={st.id} value={st.name}>
                    {st.name} ({st.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="text-[11px] text-[#475569] font-semibold block mb-1">
              {t('Assign Rider', 'রাইডার নিয়োগ')}
            </label>
            <select
              value={order.assignedRider || ''}
              disabled={assigningStaff || !canAssignStaff || orderIsCancelled}
              onChange={(e) => handleAssignStaff(order.id, order.assignedTailor, e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] font-medium disabled:opacity-50"
            >
              <option value="">{t('Unassigned', 'নিয়োগ হয়নি')}</option>
              {ridersList.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Attached Proof Photo Preview */}
        {proofPhoto && (
          <div className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#334155]" />
                <span>{t('Attached Proof Photo', 'যুক্ত প্রুফ ছবি')}</span>
              </span>
              {canEditThisOrder && (
                <button
                  type="button"
                  onClick={() => {
                    setProofUrlInput(proofPhoto);
                    setShowProofModal(true);
                  }}
                  className="text-[11px] font-semibold text-[#1E293B] hover:underline cursor-pointer"
                >
                  {t('Replace', 'পরিবর্তন')}
                </button>
              )}
            </div>
            <img
              src={proofPhoto}
              alt={t('Order Proof', 'অর্ডার প্রুফ ছবি')}
              referrerPolicy="no-referrer"
              className="w-full max-h-44 object-cover rounded-lg border border-[#DCE0E6] bg-[#FCFBF8]"
            />
          </div>
        )}

        {/* Proof Photo & Refund Actions */}
        {(canEditThisOrder || canManageFinance) && (
          <div className="flex items-center gap-2 pt-2 border-t border-[#DCE0E6]">
            {canEditThisOrder && (
              <button
                type="button"
                onClick={() => {
                  setProofUrlInput(proofPhoto);
                  setShowProofModal(true);
                }}
                className="flex-1 min-h-[44px] px-3 py-2 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-[#334155]" />
                <span>{proofPhoto ? t('Update Proof', 'ছবি পরিবর্তন') : t('Proof Photo', 'প্রুফ ছবি')}</span>
              </button>
            )}

            {canManageFinance && (
              <button
                type="button"
                disabled={isRefunded || orderIsCancelled || paySummary.paid <= 0}
                onClick={() => {
                  setRefundAmountInput(String(paySummary.paid || ''));
                  setRefundReasonInput('');
                  setShowRefundModal(true);
                }}
                className="flex-1 min-h-[44px] px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl border border-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <DollarSign className="w-3.5 h-3.5 text-rose-700" />
                <span>{isRefunded ? t('Refunded', 'রিফান্ড সম্পন্ন') : t('Issue Refund', 'রিফান্ড করুন')}</span>
              </button>
            )}
          </div>
        )}

        {/* Internal Notes */}
        <div className="space-y-2 pt-2 border-t border-[#DCE0E6] text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#0F172A]">
              {isRM ? t('Internal Order Notes', 'অভ্যন্তরীণ অর্ডার নোট') : t('Internal Tailor Notes', 'দর্জির অভ্যন্তরীণ নোট')}
            </span>
            {canEditThisOrder && (
              <button
                type="button"
                onClick={() => {
                  setEditingNotes(true);
                  setNotesInput(order.tailorNotes || '');
                }}
                className="text-xs text-[#1E293B] font-semibold hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                <span>{t('Edit', 'সম্পাদনা')}</span>
              </button>
            )}
          </div>

          {editingNotes ? (
            <div className="space-y-2">
              <textarea
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                rows={3}
                className="w-full p-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNotes(false)}
                  className="min-h-[38px] px-3 py-1.5 bg-[#EFECE6] text-[#0F172A] font-semibold rounded-xl cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="button"
                  onClick={handleSaveNotes}
                  className="min-h-[38px] px-3.5 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold rounded-xl cursor-pointer"
                >
                  {t('Save Note', 'নোট সংরক্ষণ')}
                </button>
              </div>
            </div>
          ) : (
            <p className="p-3 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] text-[#475569] italic">
              {order.tailorNotes || t('No internal instructions yet.', 'এখনো কোনো বিশেষ নির্দেশনা যুক্ত করা হয়নি।')}
            </p>
          )}
        </div>

        {/* Status History Timeline */}
        {historyItems.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[#DCE0E6] text-xs">
            <span className="font-bold text-[#0F172A] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#334155]" />
              <span>{t('Status Timeline', 'স্ট্যাটাস ইতিহাস')}</span>
            </span>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {historyItems.map((h: any, idx: number) => {
                const hMeta = getStageMeta(h.eventType || h.stage || h.status || 'new');
                return (
                  <div
                    key={h.id || idx}
                    className="p-2.5 bg-[#F6F4EF] rounded-xl border border-[#DCE0E6] space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F172A]">
                        {t(hMeta.stageTitleEn, hMeta.stageTitleBn)}
                      </span>
                      {h.timestamp && (
                        <span className="text-[10px] text-[#64748B] font-mono tabular-nums shrink-0">
                          {new Date(h.timestamp).toLocaleString(isBn ? 'bn-BD' : 'en-GB', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </span>
                      )}
                    </div>
                    {(h.noteBn || h.noteEn || h.note) && (
                      <p className="text-[11px] text-[#475569]">
                        {humanizeTimelineText(isBn ? h.noteBn || h.noteEn || h.note : h.noteEn || h.note || h.noteBn)}
                      </p>
                    )}
                    <p className="text-[10px] text-[#64748B] font-medium">
                      {t('By', 'আপডেটকারী')}: {humanizeTimelineActor(h.changedBy)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 w-full min-w-0">
      <AdminOrdersHubBar />
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl lg:text-[26px] font-bold font-serif-title text-[#0F172A] flex items-center gap-2 tracking-tight">
            <ShoppingBag className="w-5 h-5 lg:w-6 lg:h-6 text-[#1E293B]" />
            <span>{t('All Orders', 'সকল অর্ডার')}</span>
          </h1>
          <p className="text-xs lg:text-[13.5px] text-[#475569] mt-1">
            {t(
              'Filter orders, assign tailors or riders, update stages, and inspect customer measurements.',
              'অর্ডার খুঁজুন, কারিগর ও রাইডার নিয়োগ দিন, ধাপ আপডেট করুন এবং মাপের বিবরণ দেখুন।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {!canFollowUp && (
            <span className="px-3 py-1.5 bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] rounded-xl text-xs font-semibold">
              {t('View Only', 'শুধুমাত্র দেখার অনুমতি')}
            </span>
          )}
          {canCreateOrder && (
            <button
              type="button"
              onClick={() => {
                setManualOrderPrefill(null);
                setShowManualOrderModal(true);
              }}
              className="flex-1 sm:flex-initial min-h-[44px] lg:min-h-[38px] px-3.5 py-2 lg:py-1.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl cursor-pointer flex items-center justify-center gap-1.5 text-xs lg:text-[13px] font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t('New Walk-In Order', 'নতুন ওয়াক-ইন অর্ডার')}</span>
            </button>
          )}
          {canExportOrders && (
            <button
              type="button"
              onClick={handleExportOrdersCsv}
              className="min-h-[44px] lg:min-h-[38px] px-3.5 py-2 lg:py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs lg:text-[13px] font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Export CSV', 'CSV ডাউনলোড')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchOrders()}
            aria-label={t('Refresh', 'রিফ্রেশ')}
            className="min-h-[44px] lg:min-h-[38px] px-3.5 py-2 lg:py-1.5 bg-[#FCFBF8] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] cursor-pointer flex items-center gap-1.5 text-xs lg:text-[13px] font-semibold transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t('Refresh', 'রিফ্রেশ')}</span>
          </button>
        </div>
      </div>

      {/* 3 Business Divisions Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[#FCFBF8] p-1.5 lg:p-1 rounded-2xl lg:rounded-xl border border-[#DCE0E6] text-xs lg:text-[13px]">
        {[
          { id: 'all', labelEn: 'All Orders', labelBn: 'সকল অর্ডার', icon: ShoppingBag },
          { id: 'custom_own_fabric', labelEn: 'Own Fabric Tailoring', labelBn: 'নিজস্ব কাপড়ে সেলাই', icon: Scissors },
          { id: 'fabric_and_tailoring', labelEn: 'Shop Fabric + Tailor', labelBn: 'দোকানের কাপড় + সেলাই', icon: FileText },
          { id: 'ready_made', labelEn: 'Ready-Made', labelBn: 'রেডিমেড পোশাক', icon: Shirt },
        ].map((tab) => {
          const TabIcon = tab.icon;
          const active = selectedOrderType === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedOrderType(tab.id as any)}
              className={`min-h-[40px] lg:min-h-[36px] px-3.5 lg:px-4 py-2 lg:py-1.5 rounded-xl lg:rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active ? 'bg-[#1E293B] text-[#FCFBF8]' : 'text-[#334155] hover:bg-[#EFECE6]'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
              <span>{t(tab.labelEn, tab.labelBn)}</span>
            </button>
          );
        })}
      </div>

      {/* Search & Collapsible Filter Bar */}
      <div className="bg-[#FCFBF8] p-3.5 sm:p-4 rounded-2xl border border-[#DCE0E6] space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                'Order #, customer, phone or garment...',
                'অর্ডার নং, নাম, ফোন বা বাংলা পোশাক খুঁজুন...'
              )}
              className="w-full min-h-[44px] pl-10 pr-9 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs sm:text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:bg-[#FCFBF8] focus:border-[#1E293B]"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  fetchOrders('');
                }}
                aria-label={t('Clear search', 'সার্চ মুছুন')}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#EFECE6] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            className="min-h-[44px] px-4 sm:px-5 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] font-semibold text-xs sm:text-sm rounded-xl cursor-pointer transition-colors shrink-0"
          >
            {t('Search', 'খুঁজুন')}
          </button>
        </form>

        {/* Mobile Filter Toggle Row */}
        <div className="flex sm:hidden items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="min-h-[40px] px-3.5 py-2 bg-[#F6F4EF] hover:bg-[#EFECE6] text-[#0F172A] rounded-xl border border-[#C5CBD4] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#334155]" />
            <span>
              {t('Filters', 'ফিল্টার')}
              {activeFilterCount > 0 ? ` (${fmtNum(activeFilterCount)})` : ''}
            </span>
            {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {hasAnyActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-3 py-2 text-xs font-semibold text-[#1E293B] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Clear Filters', 'ফিল্টার মুছুন')}</span>
            </button>
          )}
        </div>

        {/* Filter Dropdowns (Collapsible on Mobile, Inline on Desktop) */}
        <div
          className={`${mobileFiltersOpen ? 'grid' : 'hidden'} sm:grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2.5 border-t border-[#DCE0E6] text-xs`}
        >
          <div className="flex items-center gap-2">
            <span className="text-[#475569] text-xs font-semibold shrink-0">{t('Stage', 'ধাপ')}:</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="flex-1 min-h-[40px] bg-[#F6F4EF] text-[#0F172A] px-2.5 py-1.5 rounded-xl border border-[#C5CBD4] font-medium focus:outline-none focus:border-[#1E293B]"
            >
              {allPipelineStages.map((s) => (
                <option key={s.key} value={s.key}>
                  {t(s.labelEn, s.labelBn)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[#475569] text-xs font-semibold shrink-0">{t('Date', 'সময়')}:</span>
            <select
              value={selectedDateRange}
              onChange={(e) => setSelectedDateRange(e.target.value)}
              className="flex-1 min-h-[40px] bg-[#F6F4EF] text-[#0F172A] px-2.5 py-1.5 rounded-xl border border-[#C5CBD4] font-medium focus:outline-none focus:border-[#1E293B]"
            >
              <option value="all">{t('All Time', 'সব সময়')}</option>
              <option value="today">{t('Today', 'আজকের')}</option>
              <option value="week">{t('This Week', 'এই সপ্তাহ')}</option>
              <option value="month">{t('This Month', 'এই মাস')}</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[#475569] text-xs font-semibold shrink-0">{t('Payment', 'পেমেন্ট')}:</span>
            <select
              value={selectedPaymentStatus}
              onChange={(e) => setSelectedPaymentStatus(e.target.value)}
              className="flex-1 min-h-[40px] bg-[#F6F4EF] text-[#0F172A] px-2.5 py-1.5 rounded-xl border border-[#C5CBD4] font-medium focus:outline-none focus:border-[#1E293B]"
            >
              <option value="all">{t('All Payments', 'সব পেমেন্ট')}</option>
              <option value="pending">{t('Pending / COD Due', 'বকেয়া / সিওডি')}</option>
              <option value="paid">{t('Paid', 'পরিশোধিত')}</option>
              <option value="refunded">{t('Refunded', 'রিফান্ড')}</option>
            </select>
          </div>
        </div>

        {/* Desktop Clear Filters Link */}
        {hasAnyActiveFilter && (
          <div className="hidden sm:flex justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-[#1E293B] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('Reset all filters', 'সব ফিল্টার মুছুন')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Bulk Actions Bar (appears when 1+ orders selected) */}
      {canBulkUpdate && selectedOrderIds.length > 0 && (
        <div className="bg-[#1E293B] text-[#FCFBF8] rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-md">
          <div className="flex items-center justify-between lg:justify-start gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="tabular-nums">
                {fmtNum(selectedOrderIds.length)} {t('orders selected', 'টি অর্ডার নির্বাচিত')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedOrderIds([])}
              className="min-h-[36px] px-2 underline text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              {t('Clear', 'মুছুন')}
            </button>
          </div>
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 text-xs">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="min-h-[44px] lg:min-h-[38px] px-2.5 py-2 rounded-xl bg-[#FCFBF8] text-[#0F172A] font-medium"
            >
              <option value="">{t('Change Stage...', 'ধাপ পরিবর্তন...')}</option>
              {allPipelineStages
                .filter((s) => s.key !== 'all')
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {t(s.labelEn, s.labelBn)}
                  </option>
                ))}
            </select>
            {canAssignStaff && (
              <>
                <select
                  value={bulkTailor}
                  onChange={(e) => setBulkTailor(e.target.value)}
                  className="min-h-[44px] lg:min-h-[38px] px-2.5 py-2 rounded-xl bg-[#FCFBF8] text-[#0F172A] font-medium"
                >
                  <option value="">{t('Assign Tailor...', 'কারিগর নিয়োগ...')}</option>
                  {tailorsList.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name}
                    </option>
                  ))}
                </select>
                <select
                  value={bulkRider}
                  onChange={(e) => setBulkRider(e.target.value)}
                  className="min-h-[44px] lg:min-h-[38px] px-2.5 py-2 rounded-xl bg-[#FCFBF8] text-[#0F172A] font-medium"
                >
                  <option value="">{t('Assign Rider...', 'রাইডার নিয়োগ...')}</option>
                  {ridersList.map((st) => (
                    <option key={st.id} value={st.name}>
                      {st.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            <button
              type="button"
              disabled={applyingBulk}
              onClick={handleBulkUpdate}
              className="min-h-[44px] lg:min-h-[38px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0F172A] font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {applyingBulk ? t('Applying...', 'আপডেট হচ্ছে...') : t('Apply Update', 'একসাথে আপডেট')}
            </button>
          </div>
        </div>
      )}

      {/* Main Grid: Orders List + Desktop Inspector Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 xl:col-span-8 bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] overflow-hidden min-w-0">
          <div className="px-4 py-3 border-b border-[#DCE0E6] flex items-center justify-between text-xs lg:text-[13px] font-semibold text-[#334155] bg-[#F6F4EF]">
            <div className="flex items-center gap-2.5">
              {canBulkUpdate && orders.length > 0 && (
                <input
                  type="checkbox"
                  checked={orders.length > 0 && orders.every((o) => selectedOrderIds.includes(o.id))}
                  onChange={toggleSelectAllVisible}
                  aria-label={t('Select all visible orders', 'সব অর্ডার নির্বাচন করুন')}
                  className="w-4 h-4 accent-[#1E293B] rounded cursor-pointer"
                />
              )}
              <span>
                {loading && !hasLoadedOnce
                  ? t('Loading orders...', 'অর্ডার লোড হচ্ছে...')
                  : `${fmtNum(orders.length)} ${t('Orders Found', 'টি অর্ডার পাওয়া গেছে')}`}
              </span>
            </div>
            <span className="text-[11px] text-[#475569] lg:hidden">
              {t('Tap an order to inspect', 'বিস্তারিত দেখতে অর্ডারে ট্যাপ করুন')}
            </span>
          </div>

          <div className="divide-y divide-[#DCE0E6] lg:max-h-[calc(100vh-280px)] lg:overflow-y-auto">
            {loading && !hasLoadedOnce ? (
              <div className="p-8 space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-16 rounded-xl bg-[#EFECE6] animate-pulse border border-[#DCE0E6]"
                  />
                ))}
              </div>
            ) : orders.length === 0 ? (
              <div className="p-10 text-center text-xs sm:text-sm text-[#475569] space-y-3">
                <p>{t('No orders match your current filter.', 'এই ফিল্টারে কোনো অর্ডার খুঁজে পাওয়া যায়নি।')}</p>
                {hasAnyActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="min-h-[40px] px-4 py-2 bg-[#1E293B] text-[#FCFBF8] rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {t('Show All Orders', 'সকল অর্ডার দেখুন')}
                  </button>
                )}
              </div>
            ) : (
              orders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const isChecked = selectedOrderIds.includes(order.id);
                const stageMeta = getStageMeta(order.currentStage || order.status || 'pickup_scheduled');
                const garmentName = isBn
                  ? order.garment?.nameBn || order.garment?.nameEn || 'কাস্টম পোশাক'
                  : order.garment?.nameEn || 'Custom Garment';
                const settled = isPaymentSettled(order.paymentStatus);
                const rowContactHidden =
                  Boolean(order.contactRedacted) || (!canViewCustomerContact && isStaffPortal);

                return (
                  <div
                    key={order.id}
                    onClick={() => openOrderWithUrl(order, true)}
                    className={`p-4 transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                      isSelected ? 'bg-[#EFECE6]' : 'hover:bg-[#F6F4EF]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        {canBulkUpdate && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleOrderSelection(order.id)}
                            aria-label={order.orderNumber}
                            className="w-4 h-4 accent-[#1E293B] rounded cursor-pointer shrink-0"
                          />
                        )}
                        <span className="font-mono font-bold text-[#1E293B]">{order.orderNumber}</span>
                        <span className="text-[#94A3B8]">·</span>
                        <span className="text-[#475569] font-medium">{getOrderTypeLabel(order.orderType)}</span>
                        {isWorkshopStaff && order.isAssignedToMe && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                            {t('Assigned to me', 'আমার কাজ')}
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-bold text-[#0F172A] truncate">{garmentName}</div>

                      <div className="text-xs text-[#475569] flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[#1E293B]">{order.customerName}</span>
                        {!rowContactHidden && order.customerPhone && (
                          <>
                            <span>·</span>
                            <a
                              href={`tel:${order.customerPhone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-mono hover:underline text-[#1E293B] font-semibold"
                            >
                              {order.customerPhone}
                            </a>
                          </>
                        )}
                      </div>

                      <div className="text-[11px] font-semibold text-[#334155] pt-0.5">
                        {t(stageMeta.stageTitleEn, stageMeta.stageTitleBn)}
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#DCE0E6]/60">
                      <div className="text-sm font-bold font-mono tabular-nums text-[#0F172A]">
                        {fmtMoney(order.grandTotal || order.total || 0)}
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${
                            isCancelledStage(order.currentStage || order.status)
                              ? 'text-slate-700 bg-slate-100 border-slate-300'
                              : settled
                              ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                              : order.paymentStatus === 'refunded'
                              ? 'text-rose-800 bg-rose-50 border-rose-200'
                              : 'text-[#92400E] bg-[#FEF3C7] border-[#FDE68A]'
                          }`}
                        >
                          {isCancelledStage(order.currentStage || order.status)
                            ? getPaymentStatusLabel(order.paymentStatus, order)
                            : `${(order.paymentMethod || 'COD').toUpperCase()} · ${getPaymentStatusLabel(order.paymentStatus, order)}`}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[#64748B] lg:hidden shrink-0" />
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Desktop Side-by-Side Order Detail Inspector */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-0 min-w-0">
          {selectedOrder ? (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-5 space-y-4 min-w-0 lg:max-h-[calc(100vh-140px)] lg:overflow-y-auto">
              <div className="flex items-center justify-between border-b border-[#DCE0E6] pb-3.5 gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] text-[#475569] block font-medium">
                    {t('Order Details', 'অর্ডার বিবরণ')}
                  </span>
                  <h3 className="text-base font-bold text-[#0F172A] font-mono truncate">
                    {selectedOrder.orderNumber}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!(selectedOrder.isReadyMade || selectedOrder.orderType === 'ready_made') && (
                    <button
                      type="button"
                      onClick={() => setJobSlipOrder(selectedOrder)}
                      className="min-h-[38px] px-3 py-1.5 bg-[#EFECE6] hover:bg-[#DCE0E6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      title={t('Workshop Tailor Job Slip (No Prices)', 'মূল্যবিহীন দর্জি জব স্লিপ')}
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>{t('Job Slip', 'জব স্লিপ')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePrintSlip}
                    className="min-h-[38px] px-3 py-1.5 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t('Invoice', 'ইনভয়েস')}</span>
                  </button>
                </div>
              </div>
              {renderOrderInspectorBody(selectedOrder)}
            </div>
          ) : (
            <div className="bg-[#FCFBF8] rounded-2xl border border-[#DCE0E6] p-8 text-center text-xs text-[#475569]">
              {t('Select an order from the list to view full details.', 'বিস্তারিত দেখতে তালিকা থেকে একটি অর্ডার নির্বাচন করুন।')}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Slide-Up Order Detail Sheet */}
      {mobileDrawerOpen && selectedOrder && (
        <ViewportPortal onClose={closeMobileDrawer}>
          <div className="fixed inset-0 z-[60] lg:hidden flex flex-col justify-end" role="dialog" aria-modal="true">
            <div
              className="fixed inset-0 bg-[#0F172A]/50 backdrop-blur-xs animate-fadeIn"
              onClick={closeMobileDrawer}
            />
            <div className="relative z-10 bg-[#FCFBF8] rounded-t-3xl border-t border-[#DCE0E6] max-h-[90vh] flex flex-col shadow-2xl">
              <div className="pt-2.5 pb-1 flex justify-center shrink-0">
                <div className="w-10 h-1.5 rounded-full bg-[#C5CBD4]" />
              </div>

              <div className="px-4 py-3 border-b border-[#DCE0E6] flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <span className="text-[11px] text-[#475569] block">
                    {t('Order Details', 'অর্ডার বিবরণ')}
                  </span>
                  <h3 className="text-base font-bold text-[#0F172A] font-mono truncate">
                    {selectedOrder.orderNumber}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!(selectedOrder.isReadyMade || selectedOrder.orderType === 'ready_made') && (
                    <button
                      type="button"
                      onClick={() => setJobSlipOrder(selectedOrder)}
                      className="min-h-[40px] px-2.5 py-2 bg-[#EFECE6] text-[#0F172A] border border-[#C5CBD4] rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>{t('Job Slip', 'জব স্লিপ')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePrintSlip}
                    className="min-h-[40px] px-3 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{t('Print', 'প্রিন্ট')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={closeMobileDrawer}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#EFECE6] text-[#0F172A] cursor-pointer"
                    aria-label={t('Close order details', 'বন্ধ করুন')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="p-4 overflow-y-auto pb-safe">
                {renderOrderInspectorBody(selectedOrder)}
              </div>
            </div>
          </div>
        </ViewportPortal>
      )}

      {/* Proof Photo Upload Modal (Direct Camera/Gallery Upload + URL Fallback) */}
      {showProofModal && (
        <ModalShell
          onClose={() => setShowProofModal(false)}
          maxWidthClass="max-w-md"
          title={t('Attach Fabric or Delivery Proof Photo', 'কাপড় বা ডেলিভারির প্রুফ ছবি যুক্ত করুন')}
          bodyClassName="p-5 space-y-4 text-xs"
          footer={
            <div className="flex justify-end gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setShowProofModal(false)}
                className="min-h-[40px] px-4 py-2 bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl cursor-pointer"
              >
                {t('Cancel', 'বাতিল')}
              </button>
              <button
                type="button"
                disabled={uploadingProof}
                onClick={handleSaveProofPhoto}
                className="min-h-[40px] px-4 py-2 bg-[#1E293B] hover:bg-[#0F172A] text-[#FCFBF8] rounded-xl cursor-pointer disabled:opacity-50"
              >
                {t('Save Photo', 'ছবি সংরক্ষণ')}
              </button>
            </div>
          }
        >
          <div>
            <input
              ref={proofFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleProofFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingProof}
              onClick={() => proofFileInputRef.current?.click()}
              className="w-full min-h-[48px] px-4 py-3 bg-[#F6F4EF] hover:bg-[#EFECE6] border border-dashed border-[#94A3B8] rounded-xl text-[#0F172A] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-[#1E293B]" />
              <span>
                {uploadingProof
                  ? t('Uploading photo...', 'ছবি আপলোড হচ্ছে...')
                  : t('Choose Photo from Phone / Camera', 'ফোন বা ক্যামেরা থেকে ছবি বেছে নিন')}
              </span>
            </button>
          </div>

          {proofUrlInput && (
            <div className="rounded-xl overflow-hidden border border-[#DCE0E6] bg-[#F6F4EF]">
              <img
                src={proofUrlInput}
                alt={t('Proof preview', 'ছবির প্রিভিউ')}
                referrerPolicy="no-referrer"
                className="w-full max-h-48 object-cover"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[#475569] block">
              {t('Or paste image link (optional)', 'অথবা ছবির লিংক পেস্ট করুন (ঐচ্ছিক)')}
            </label>
            <input
              ref={proofUrlInputRef}
              type="text"
              value={proofUrlInput}
              onChange={(e) => setProofUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveProofPhoto();
                }
              }}
              placeholder="https://..."
              className="w-full min-h-[44px] px-3 py-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-[#1E293B]"
            />
          </div>
        </ModalShell>
      )}

      {/* Refund Trigger Modal */}
      {showRefundModal && selectedOrder && (() => {
        const refundPaySummary = getPaymentAmounts(selectedOrder);
        const maxRefundable = refundPaySummary.paid;
        const payMethodLower = String(selectedOrder.paymentMethod || '').toLowerCase();
        const trxLower = String(selectedOrder.paymentTrxId || selectedOrder.transactionId || '');
        const willUseSslGateway =
          ['sslcommerz', 'bkash', 'nagad', 'rocket', 'card'].includes(payMethodLower) &&
          Boolean(trxLower) &&
          !trxLower.startsWith('COD-') &&
          !trxLower.startsWith('PAID-');
        return (
          <ModalShell
            onClose={() => setShowRefundModal(false)}
            maxWidthClass="max-w-md"
            title={
              <span className="text-rose-700">
                {t(`Issue Refund for #${selectedOrder.orderNumber}`, `অর্ডার #${selectedOrder.orderNumber}-এর রিফান্ড`)}
              </span>
            }
            bodyClassName="p-5 space-y-3.5 text-xs"
            footer={
              <div className="flex justify-end gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setShowRefundModal(false)}
                  className="min-h-[42px] px-4 py-2 bg-[#EFECE6] border border-[#C5CBD4] text-[#0F172A] rounded-xl cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="button"
                  disabled={
                    processingRefund ||
                    maxRefundable <= 0 ||
                    !(Number(refundAmountInput) > 0) ||
                    refundReasonInput.trim().length < 3
                  }
                  onClick={handleTriggerRefund}
                  className="min-h-[42px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl cursor-pointer disabled:opacity-50"
                >
                  {processingRefund
                    ? t('Processing...', 'প্রক্রিয়াকরণ চলছে...')
                    : willUseSslGateway
                    ? t('Refund via SSLCommerz', 'SSLCommerz রিফান্ড নিশ্চিত করুন')
                    : t('Record Offline Refund', 'অফলাইন রিফান্ড নিশ্চিত করুন')}
                </button>
              </div>
            }
          >
            <div className="rounded-xl border border-[#DCE0E6] bg-[#F6F4EF] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[#475569]">
                <span>{t('Refund Channel', 'রিফান্ড মাধ্যম')}</span>
                <span className="font-bold text-[#0F172A]">
                  {willUseSslGateway
                    ? t('SSLCommerz Refund API', 'SSLCommerz রিফান্ড API')
                    : t('Manual / Offline Refund', 'ম্যানুয়াল / অফলাইন রিফান্ড')}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#475569]">
                <span>{t('Verified Paid Amount (Max)', 'পরিশোধিত সর্বোচ্চ সীমা')}</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700">
                  {fmtMoney(maxRefundable)}
                </span>
              </div>
            </div>

            <div>
              <label className="text-[#334155] font-semibold block mb-1">
                {t('Refund Amount (BDT)', 'রিফান্ডের পরিমাণ (টাকা)')}
              </label>
              <input
                type="number"
                min={1}
                max={maxRefundable}
                value={refundAmountInput}
                onChange={(e) => setRefundAmountInput(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs font-mono tabular-nums font-bold text-[#0F172A] focus:outline-none focus:border-rose-600"
              />
            </div>

            <div>
              <label className="text-[#334155] font-semibold block mb-1">
                {t('Reason for Refund', 'রিফান্ডের কারণ')}
              </label>
              <textarea
                value={refundReasonInput}
                onChange={(e) => setRefundReasonInput(e.target.value)}
                placeholder={t('e.g. Fabric unavailable or customer cancelled', 'যেমন: কাপড় পাওয়া যায়নি বা গ্রাহক বাতিল করেছেন')}
                rows={3}
                className="w-full p-2.5 bg-[#F6F4EF] border border-[#C5CBD4] rounded-xl text-xs text-[#0F172A] focus:outline-none focus:border-rose-600"
              />
            </div>
          </ModalShell>
        );
      })()}

      {/* Clean Printable Order & Tailor Slip (Hidden on screen, isolated via @media print #printable-tailor-slip) */}
      {selectedOrder && (
        <ViewportPortal lockScroll={false}>
          <div id="printable-tailor-slip" className="hidden print:block text-black bg-white text-sm space-y-4">
            <div className="flex items-start justify-between border-b-2 border-black pb-3">
              <div>
                <h1 className="text-xl font-bold">{shopSettings?.shopName || 'Digital Dorji'}</h1>
                <p className="text-xs font-medium">{t('Order & Atelier Work Slip', 'অর্ডার ও ওয়ার্কশপ স্লিপ')}</p>
                {shopSettings?.address && (
                  <p className="text-[11px] text-gray-700 mt-0.5">{shopSettings.address}</p>
                )}
                {(shopSettings?.hotline || shopSettings?.businessHoursBn || shopSettings?.businessHoursEn) && (
                  <p className="text-[11px] text-gray-700">
                    {[
                      shopSettings?.hotline ? `${t('Hotline', 'হটলাইন')}: ${shopSettings.hotline}` : '',
                      t(
                        shopSettings?.businessHoursEn || shopSettings?.businessHoursBn || '',
                        shopSettings?.businessHoursBn || shopSettings?.businessHoursEn || ''
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <div className="text-right">
                <div className="font-mono font-bold text-base">{selectedOrder.orderNumber}</div>
                <div className="text-xs">{getOrderTypeLabel(selectedOrder.orderType)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs border-b border-gray-300 pb-3">
              <div>
                <div className="font-bold uppercase mb-1">{t('Customer', 'গ্রাহক')}</div>
                <div className="font-semibold">{selectedOrder.customerName}</div>
                {!(selectedOrder.contactRedacted || (!canViewCustomerContact && isStaffPortal)) &&
                  selectedOrder.customerPhone && <div>{selectedOrder.customerPhone}</div>}
              </div>
              <div>
                <div className="font-bold uppercase mb-1">{t('Delivery Address', 'ডেলিভারি ঠিকানা')}</div>
                <div>
                  {(() => {
                    const addr = selectedOrder.deliveryAddress || selectedOrder.pickupAddress || {};
                    const hideAddr =
                      Boolean(selectedOrder.contactRedacted) || (!canViewCustomerContact && isStaffPortal);
                    const parts = hideAddr
                      ? [addr.area, addr.division || addr.district].filter(Boolean)
                      : [
                          addr.streetAddress || addr.street || addr.formattedAddress,
                          addr.area,
                          addr.division || addr.district,
                        ].filter(Boolean);
                    return parts.length > 0 ? parts.join(', ') : shopSettings?.address || t('Shop Counter', 'দোকানের কাউন্টার');
                  })()}
                </div>
              </div>
            </div>

            <div className="text-xs border-b border-gray-300 pb-3 space-y-1.5">
              <div className="font-bold uppercase">{t('Garment & Order Details', 'পোশাক ও অর্ডারের বিবরণ')}</div>
              <div className="font-semibold text-sm">
                {isBn
                  ? selectedOrder.garment?.nameBn || selectedOrder.garment?.nameEn
                  : selectedOrder.garment?.nameEn}
              </div>
              {selectedOrder.fabricDetails?.fabricType && (
                <div>
                  {t('Fabric', 'কাপড়')}: {selectedOrder.fabricDetails.fabricType}
                  {selectedOrder.fabricDetails.colorName ? ` · ${selectedOrder.fabricDetails.colorName}` : ''}
                  {selectedOrder.fabricDetails.lengthGaz > 0
                    ? ` · ${fmtNum(selectedOrder.fabricDetails.lengthGaz)} ${t('Gaz', 'গজ')}`
                    : ''}
                </div>
              )}
              {extractStyleEntries(selectedOrder).length > 0 && (
                <div className="pt-1">
                  {extractStyleEntries(selectedOrder)
                    .map((s) => `${s.label}: ${s.value}`)
                    .join(' | ')}
                </div>
              )}
            </div>

            {Object.keys(selectedOrder.measurements || {}).length > 0 && (
              <div className="text-xs border-b border-gray-300 pb-3">
                <div className="font-bold uppercase mb-2">{t('Measurements (Inches)', 'পরিমাপের মাপ (ইঞ্চি)')}</div>
                <div className="grid grid-cols-4 gap-2">
                  {Object.entries(selectedOrder.measurements || {}).map(([key, val]) => (
                    <div key={key} className="border border-gray-300 p-2">
                      <div className="text-[11px]">{getMeasurementLabel(key)}</div>
                      <div className="font-mono font-bold text-sm">{fmtNum(val as number)}"</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOrder.tailorNotes && (
              <div className="text-xs border-b border-gray-300 pb-3">
                <div className="font-bold uppercase mb-1">{t('Tailor / Order Notes', 'বিশেষ নির্দেশনা')}</div>
                <div>{selectedOrder.tailorNotes}</div>
              </div>
            )}

            {(() => {
              const p = getPaymentAmounts(selectedOrder);
              return (
                <div className="flex items-center justify-between text-xs pt-1">
                  <div>
                    <strong>{t('Payment', 'পেমেন্ট')}:</strong> {(selectedOrder.paymentMethod || 'COD').toUpperCase()} (
                    {getPaymentStatusLabel(selectedOrder.paymentStatus)})
                  </div>
                  <div className="text-right font-mono space-x-4">
                    <span>
                      {t('Total', 'মোট')}: <strong>{fmtMoney(p.total)}</strong>
                    </span>
                    <span>
                      {t('Paid', 'পরিশোধিত')}: <strong>{fmtMoney(p.paid)}</strong>
                    </span>
                    <span>
                      {t('Due', 'বকেয়া')}: <strong>{fmtMoney(p.due)}</strong>
                    </span>
                  </div>
                </div>
              );
            })()}
          </div>
        </ViewportPortal>
      )}

      {/* Walk-In / Phone Manual Order Creator Modal */}
      {showManualOrderModal && (
        <AdminManualOrderModal
          staffList={staffList}
          initialCustomer={manualOrderPrefill}
          onClose={() => {
            setShowManualOrderModal(false);
            setManualOrderPrefill(null);
          }}
          onOrderCreated={(newOrder) => {
            const targetNo = newOrder?.orderNumber || newOrder?.order_number || '';
            fetchOrders({ search: '' });
            if (targetNo) {
              setSelectedOrder(newOrder);
            }
          }}
        />
      )}

      {/* Price-Free Workshop Tailor Job Slip Modal */}
      {jobSlipOrder && (
        <AdminJobSlipPrint
          order={jobSlipOrder}
          onClose={() => setJobSlipOrder(null)}
        />
      )}

      {/* Full-Screen Zoom Lightbox for Own-Fabric, Sample & Custom Design Photos */}
      <PickupPhotoLightbox
        state={photoLightbox}
        onClose={() => setPhotoLightbox(null)}
        onChangeIndex={(nextIndex) =>
          setPhotoLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
        }
      />

      {/* Shared Confirmation Modal for Stage Changes, COD Collection, Mark Paid & Reversal */}
      <AdminActionConfirmModal
        open={Boolean(confirmAction)}
        loading={updatingStatus || markingPaid}
        orderNumber={confirmAction?.order?.orderNumber}
        tone={
          confirmAction?.type === 'stage_change' &&
          (confirmAction.toStage === 'cancelled' || confirmAction.toStage === 'returned')
            ? 'danger'
            : confirmAction?.type === 'reverse_payment'
            ? 'warning'
            : 'primary'
        }
        title={
          confirmAction?.type === 'stage_change'
            ? t('Confirm Stage Change', 'ধাপ পরিবর্তন নিশ্চিত করুন')
            : confirmAction?.type === 'collect_cod'
            ? t('Confirm COD Collection', 'সিওডি আদায় নিশ্চিত করুন')
            : confirmAction?.type === 'mark_paid'
            ? t('Confirm Mark Payment as Paid', 'পেমেন্ট পরিশোধিত নিশ্চিত করুন')
            : t('Reverse Payment Collection', 'পেমেন্ট আদায় রিভার্স করুন')
        }
        highlightLabel={
          confirmAction?.type === 'stage_change'
            ? `${confirmAction.fromLabel || confirmAction.fromStage} → ${confirmAction.toLabel || confirmAction.toStage}`
            : confirmAction?.type === 'collect_cod'
            ? `${t('Collect COD Amount', 'আদায়কৃত সিওডি')}: ${fmtMoney(confirmAction.amount || 0)}`
            : confirmAction?.type === 'mark_paid'
            ? `${t('Mark Paid in Full', 'সম্পূর্ণ পরিশোধিত')}: ${fmtMoney(confirmAction.amount || 0)}`
            : `${t('Reverse Collected Amount', 'রিভার্সের পরিমাণ')}: ${fmtMoney(confirmAction?.amount || 0)}`
        }
        description={
          confirmAction?.type === 'stage_change' &&
          (confirmAction.toStage === 'cancelled' || confirmAction.toStage === 'returned')
            ? t(
                'Cancelling/returning locks stage and payment controls and excludes this order from revenue, payments, and active counts.',
                'অর্ডারটি বাতিল/ফেরত হলে ধাপ ও পেমেন্ট পরিবর্তন লক হবে এবং রাজস্ব হিসাব থেকে বাদ যাবে।'
              )
            : confirmAction?.type === 'reverse_payment'
            ? t(
                'Restores prior payment status and recalculates paid/due totals across every admin view.',
                'পূর্বের পেমেন্ট অবস্থা এবং সকল ড্যাশবোর্ড ও রিপোর্টের হিসাব আগের অবস্থায় ফিরিয়ে আনবে।'
              )
            : t(
                'This change will be recorded in the order timeline and admin audit log.',
                'এই পরিবর্তন অর্ডার টাইমলাইন এবং অ্যাডমিন অডিট লগে লিপিবদ্ধ হবে।'
              )
        }
        showOptionalReason={confirmAction?.type === 'reverse_payment'}
        confirmLabel={
          confirmAction?.type === 'stage_change'
            ? t('Confirm Stage Change', 'ধাপ পরিবর্তন নিশ্চিত করুন')
            : confirmAction?.type === 'collect_cod'
            ? t('Confirm COD Collected', 'সিওডি আদায় নিশ্চিত করুন')
            : confirmAction?.type === 'mark_paid'
            ? t('Confirm Mark Paid', 'পরিশোধিত নিশ্চিত করুন')
            : t('Confirm Reversal', 'রিভার্স নিশ্চিত করুন')
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={async (reason) => {
          if (!confirmAction) return;
          if (confirmAction.type === 'stage_change' && confirmAction.toStage) {
            await executeStatusChange(confirmAction.order.id, confirmAction.toStage);
          } else if (confirmAction.type === 'mark_paid') {
            await executeMarkAsPaid(confirmAction.order);
          } else if (confirmAction.type === 'collect_cod') {
            await executeCollectCod(confirmAction.order, confirmAction.amount || 0);
          } else if (confirmAction.type === 'reverse_payment') {
            await executeReversePayment(confirmAction.order, reason);
          }
        }}
      />
    </div>
  );
};
