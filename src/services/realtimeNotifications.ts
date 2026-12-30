import { OrderNotification } from '../types/notifications';
import { getStoredToken } from './api';

type NotificationListener = (notification: OrderNotification, order?: any) => void;
type ConnectionStatusListener = (connected: boolean, source: 'server_sse' | 'local_broadcast') => void;

class RealtimeNotificationService {
  private localBroadcastChannel: BroadcastChannel | null = null;
  private eventSource: EventSource | null = null;
  private listeners: Set<NotificationListener> = new Set();
  private statusListeners: Set<ConnectionStatusListener> = new Set();
  private processedIds: Set<string> = new Set();
  private isConnected: boolean = false;
  private connectionSource: 'server_sse' | 'local_broadcast' = 'local_broadcast';
  private trackedOrder: { orderNumber: string; phone: string } | null = null;

  constructor() {
    this.initLocalBroadcast();
    this.initServerEvents();
  }

  /**
   * Cross-tab synchronization via standard browser BroadcastChannel
   */
  private initLocalBroadcast() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.localBroadcastChannel = new BroadcastChannel('digitaldorji_order_notifications');
        this.localBroadcastChannel.onmessage = (event) => {
          const data = event.data;
          if (data && data.type === 'order_status_update' && data.notification) {
            // Never accept admin-only or customer-inquiry PII events via unscoped BroadcastChannel
            if (data.notification.adminOnly || data.notification.type === 'customer_inquiry') {
              return;
            }
            this.handleIncoming(data.notification, data.order, 'local_broadcast');
          }
        };
      } catch (err) {
        console.warn('[Realtime] BroadcastChannel init error:', err);
      }
    }
  }

  private connectionSeq = 0;

  private async fetchSseTicket(): Promise<string | null> {
    const token = getStoredToken();
    if (!token) return null;
    try {
      const res = await fetch('/api/realtime/ticket', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const json = await res.json();
      return typeof json?.ticket === 'string' && json.ticket ? json.ticket : null;
    } catch {
      return null;
    }
  }

  private buildEventsUrl(ticket?: string | null): string {
    const params = new URLSearchParams();
    if (ticket) {
      params.set('ticket', ticket);
    }
    if (this.trackedOrder?.orderNumber && this.trackedOrder?.phone) {
      params.set('orderNumber', this.trackedOrder.orderNumber);
      params.set('phone', this.trackedOrder.phone);
    }
    const qs = params.toString();
    return qs ? `/api/realtime/events?${qs}` : '/api/realtime/events';
  }

  /**
   * Connect to server-sent events (SSE) for scoped server-side push
   */
  private initServerEvents() {
    if (typeof window === 'undefined') return;
    const seq = ++this.connectionSeq;

    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    void this.fetchSseTicket().then((ticket) => {
      // Abort if a newer reconnect() or setTrackedOrder() superseded this attempt
      if (seq !== this.connectionSeq) return;
      try {
        const es = new EventSource(this.buildEventsUrl(ticket));
        this.eventSource = es;

        es.onopen = () => {
          if (seq !== this.connectionSeq) return;
          this.isConnected = true;
          this.connectionSource = 'server_sse';
          this.notifyStatus(true, 'server_sse');
        };

        es.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data && data.type === 'order_status_update' && data.notification) {
              this.handleIncoming(data.notification, data.order, 'server_sse');
            }
          } catch {
            // Ignore keepalive or parse errors
          }
        };

        es.onerror = () => {
          if (seq !== this.connectionSeq) return;
          this.isConnected = true;
          this.connectionSource = 'local_broadcast';
          this.notifyStatus(true, 'local_broadcast');
        };
      } catch {
        // Fallback
      }
    });
  }

  /**
   * Re-establish SSE stream after login/logout so server applies updated auth scope
   */
  public reconnect() {
    this.initServerEvents();
  }

  /**
   * Scope guest SSE stream to a verified tracked order
   */
  public setTrackedOrder(orderNumber?: string, phone?: string) {
    if (orderNumber && phone) {
      this.trackedOrder = { orderNumber: orderNumber.trim(), phone: phone.trim() };
    } else {
      this.trackedOrder = null;
    }
    this.initServerEvents();
  }

  /**
   * Handle incoming notification with de-duplication
   */
  private handleIncoming(
    notification: OrderNotification,
    order?: any,
    _source?: 'server_sse' | 'local_broadcast'
  ) {
    if (!notification || !notification.id) return;

    const timestampSlice = typeof notification.timestamp === 'string' ? notification.timestamp.slice(0, 16) : '';
    const dedupeKey = `${notification.orderId || notification.id}-${notification.stage || notification.type || 'evt'}-${timestampSlice}`;
    if (this.processedIds.has(notification.id) || this.processedIds.has(dedupeKey)) {
      return;
    }

    this.processedIds.add(notification.id);
    this.processedIds.add(dedupeKey);
    if (this.processedIds.size > 200) {
      const arr = Array.from(this.processedIds);
      this.processedIds = new Set(arr.slice(100));
    }

    this.listeners.forEach((listener) => {
      try {
        listener(notification, order);
      } catch (err) {
        console.error('[Realtime] Error in notification listener:', err);
      }
    });
  }

  /**
   * Broadcast an order status update to authorized connected clients & tabs
   */
  public async broadcast(notification: OrderNotification, order?: any): Promise<void> {
    this.processedIds.add(notification.id);

    const isAdminOnly = Boolean(notification.adminOnly || notification.type === 'customer_inquiry');
    if (this.localBroadcastChannel && !isAdminOnly) {
      try {
        this.localBroadcastChannel.postMessage({
          type: 'order_status_update',
          notification,
          order
        });
      } catch (err) {
        console.warn('[Realtime] BroadcastChannel post error:', err);
      }
    }

    const token = getStoredToken();
    if (token) {
      try {
        fetch('/api/realtime/broadcast', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ notification, order })
        }).catch(() => {});
      } catch {
        // Offline fallback
      }
    }

    this.listeners.forEach((listener) => {
      try {
        listener(notification, order);
      } catch (err) {
        console.error('[Realtime] Error in self listener:', err);
      }
    });
  }

  public subscribe(listener: NotificationListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onStatusChange(listener: ConnectionStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.isConnected, this.connectionSource);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyStatus(connected: boolean, source: 'server_sse' | 'local_broadcast') {
    this.statusListeners.forEach((fn) => {
      try {
        fn(connected, source);
      } catch {}
    });
  }

  public getConnectionStatus() {
    return {
      connected: this.isConnected,
      source: this.connectionSource
    };
  }
}

export const realtimeNotificationService = new RealtimeNotificationService();
