import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { OrderNotification } from '../types/notifications';
import { realtimeNotificationService } from '../services/realtimeNotifications';
import { playRealtimeNotificationChime } from '../utils/audioChime';
import { createNotificationFromOrder } from '../utils/orderStageMeta';
import { useAuth } from './AuthContext';

interface NotificationContextType {
  notifications: OrderNotification[];
  unreadCount: number;
  activeToast: OrderNotification | null;
  isRealtimeConnected: boolean;
  connectionSource: 'server_sse' | 'local_broadcast';
  audioEnabled: boolean;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearNotifications: () => void;
  dismissToast: () => void;
  toggleAudio: () => void;
  triggerTestNotification: (stage?: string) => Promise<void>;
  broadcastOrderStatus: (order: any, stage: string, note?: string) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const STORAGE_KEY_PREFIX = 'digitaldorji_notifications_v2';
const LEGACY_STORAGE_KEY = 'digitaldorji_notifications_v1';
const AUDIO_KEY = 'digitaldorji_notification_audio';

function getNotificationStorageKey(userId: string): string {
  return userId ? `${STORAGE_KEY_PREFIX}_${userId}` : `${STORAGE_KEY_PREFIX}_guest`;
}

function readStoredNotifications(storageKey: string): OrderNotification[] {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter((n: any) => !String(n?.id || '').startsWith('demo-notif-'));
      }
    }
  } catch {}
  return [];
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userIdKey = user?.id || '';
  const storageKey = getNotificationStorageKey(userIdKey);

  const [notifications, setNotifications] = useState<OrderNotification[]>(() => {
    try {
      // Remove legacy global unscoped key so shared devices never leak previous users' alerts
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {}
    return readStoredNotifications(storageKey);
  });

  const [activeToast, setActiveToast] = useState<OrderNotification | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(true);
  const [connectionSource, setConnectionSource] = useState<'server_sse' | 'local_broadcast'>('server_sse');
  const [audioEnabled, setAudioEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUDIO_KEY);
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });

  const audioEnabledRef = useRef(audioEnabled);
  audioEnabledRef.current = audioEnabled;
  const activeStorageKeyRef = useRef(storageKey);
  const userRef = useRef(user);
  userRef.current = user;

  // Isolate notification feed and refresh SSE scope whenever user signs in, switches account, or logs out
  useEffect(() => {
    activeStorageKeyRef.current = storageKey;
    setActiveToast(null);
    setNotifications(readStoredNotifications(storageKey));
    realtimeNotificationService.reconnect();
  }, [storageKey]);

  // Save notifications strictly under the active user's scoped key
  useEffect(() => {
    if (activeStorageKeyRef.current !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(notifications.slice(0, 50)));
    } catch {}
  }, [notifications, storageKey]);

  // Save audio preference
  useEffect(() => {
    try {
      localStorage.setItem(AUDIO_KEY, JSON.stringify(audioEnabled));
    } catch {}
  }, [audioEnabled]);

  // Auto-dismiss active toast after 8 seconds
  useEffect(() => {
    if (!activeToast) return;
    const timer = setTimeout(() => {
      setActiveToast(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [activeToast]);

  // Subscribe to real-time events once on mount
  useEffect(() => {
    const unsubscribeStatus = realtimeNotificationService.onStatusChange((connected, source) => {
      setIsRealtimeConnected(connected);
      setConnectionSource(source);
    });

    const unsubscribeNotification = realtimeNotificationService.subscribe((incomingNotif, updatedOrder) => {
      const currentUser = userRef.current;
      const isAdminOrStaff = currentUser?.role === 'admin' || currentUser?.role === 'staff';
      const isAdminOnlyEvent = Boolean(
        incomingNotif.adminOnly ||
          incomingNotif.type === 'customer_inquiry' ||
          incomingNotif.type === 'catalog_updated'
      );

      // Privacy gate: non-admin/staff sessions must never store or display admin-only / inquiry events
      if (isAdminOnlyEvent && !isAdminOrStaff) {
        return;
      }

      const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
      const isAdminRoute = currentPath.startsWith('/admin') || currentPath.startsWith('/staff');

      // Always keep admin live views updated via custom event when authenticated as admin/staff
      setNotifications(prev => {
        const exists = prev.some(
          n =>
            n.id === incomingNotif.id ||
            (Boolean(n.orderId && incomingNotif.orderId) &&
              n.orderId === incomingNotif.orderId &&
              n.stage === incomingNotif.stage &&
              Math.abs(new Date(n.timestamp).getTime() - new Date(incomingNotif.timestamp).getTime()) < 3000)
        );
        if (exists) return prev;
        return [incomingNotif, ...prev];
      });

      // Determine whether a popup toast should appear on the current route:
      // - Admin-only / inquiry notifications NEVER pop up on public storefront routes (e.g. /contact)
      // - Admin/staff browsing public storefront routes should not get popups for other customers' orders
      const shouldShowPopupToast = isAdminOnlyEvent
        ? isAdminOrStaff && isAdminRoute
        : isAdminOrStaff
        ? isAdminRoute
        : true;

      if (shouldShowPopupToast) {
        if (audioEnabledRef.current) {
          playRealtimeNotificationChime(0.18);
        }
        setActiveToast(incomingNotif);
      }

      if (typeof window !== 'undefined') {
        const event = new CustomEvent('digitaldorji:order_updated', {
          detail: {
            orderId: incomingNotif.orderId,
            orderNumber: incomingNotif.orderNumber,
            stage: incomingNotif.stage,
            type: incomingNotif.type,
            order: updatedOrder,
            notification: incomingNotif
          }
        });
        window.dispatchEvent(event);
      }
    });

    return () => {
      unsubscribeStatus();
      unsubscribeNotification();
    };
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications]
  );

  const markAsRead = useCallback((id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const dismissToast = useCallback(() => {
    setActiveToast(null);
  }, []);

  const toggleAudio = useCallback(() => {
    setAudioEnabled(prev => !prev);
  }, []);

  const broadcastOrderStatus = useCallback(async (order: any, stage: string, note?: string) => {
    const notif = createNotificationFromOrder(order, stage, note);
    await realtimeNotificationService.broadcast(notif, order);
  }, []);

  const triggerTestNotification = useCallback(async (customStage?: string) => {
    const testStages = [
      'fabric_received_at_shop',
      'stitching_in_progress',
      'quality_and_ironing',
      'out_for_delivery'
    ];
    const stage = customStage || testStages[Math.floor(Math.random() * testStages.length)];

    const mockOrder = {
      id: 'ord-demo-01',
      orderNumber: 'DB-2026-9812',
      customerName: 'Rafiqul Islam',
      customerPhone: '01819-554433',
      garment: {
        id: 'mens-panjabi-semi-fitted',
        nameEn: 'Semi-Fitted Premium Panjabi',
        nameBn: 'সেমি-ফিটেড প্রিমিয়াম পাঞ্জাবি'
      },
      currentStage: stage,
      masterTailorName: 'Ustad Jalal Master',
      assignedDeliveryMan: { name: 'Md. Kamrul Hasan', phone: '01711-223344' }
    };

    const notif = createNotificationFromOrder(mockOrder, stage);
    await realtimeNotificationService.broadcast(notif, mockOrder);
  }, []);

  const contextValue = useMemo(
    () => ({
      notifications,
      unreadCount,
      activeToast,
      isRealtimeConnected,
      connectionSource,
      audioEnabled,
      markAsRead,
      markAllAsRead,
      clearNotifications,
      dismissToast,
      toggleAudio,
      triggerTestNotification,
      broadcastOrderStatus
    }),
    [
      notifications,
      unreadCount,
      activeToast,
      isRealtimeConnected,
      connectionSource,
      audioEnabled,
      markAsRead,
      markAllAsRead,
      clearNotifications,
      dismissToast,
      toggleAudio,
      triggerTestNotification,
      broadcastOrderStatus
    ]
  );

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = (): NotificationContextType => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
