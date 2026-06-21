import { create } from 'zustand';
import notificationService from '@/services/notification';

/** SSE 重连配置 */
const SSE_RECONNECT_DELAY_MS = 5000;
const SSE_MAX_RECONNECT_ATTEMPTS = 5;

/** 通知消息 */
export interface NotificationItem {
  id: number;
  tenant_id: number;
  user_id: number;
  title: string;
  content: string;
  event_type: string;
  biz_type: string;
  biz_id: string;
  is_read: boolean;
  created_at: string;
}

/** 通知 Store — 管理未读数、通知列表、SSE 连接 */
interface NotificationState {
  /** 未读数量 */
  unreadCount: number;

  /** 通知列表（内存缓存，供全局消费） */
  notifications: NotificationItem[];

  /** 是否正在加载通知列表 */
  loading: boolean;

  /** SSE 连接状态 */
  sseConnected: boolean;

  // ---- 同步方法 ----
  setUnreadCount: (count: number) => void;
  incrementUnread: () => void;
  decrementUnread: (by?: number) => void;
  setNotifications: (list: NotificationItem[]) => void;
  appendNotification: (item: NotificationItem) => void;
  setLoading: (v: boolean) => void;
  setSseConnected: (v: boolean) => void;

  // ---- 异步方法 ----
  /** 拉取未读数量 */
  fetchUnreadCount: () => Promise<void>;

  /** 分页拉取通知列表 */
  fetchNotifications: (page?: number, pageSize?: number) => Promise<{ list: NotificationItem[]; total: number }>;

  /** 标记单条已读 */
  markRead: (id: number) => Promise<void>;

  /** 全部标记已读 */
  markAllRead: () => Promise<void>;

  /** 建立 SSE 连接（带自动重连） */
  connectSSE: (token: string) => EventSource;

  /** 关闭 SSE 连接 */
  disconnectSSE: (es: EventSource) => void;
}

export const useNotificationStore = create<NotificationState>((set, get) => ({
  unreadCount: 0,
  notifications: [],
  loading: false,
  sseConnected: false,

  // ---- 同步 ----
  setUnreadCount: (count) => set({ unreadCount: count }),
  incrementUnread: () => set((s) => ({ unreadCount: s.unreadCount + 1 })),
  decrementUnread: (by = 1) => set((s) => ({ unreadCount: Math.max(0, s.unreadCount - by) })),
  setNotifications: (list) => set({ notifications: list }),
  appendNotification: (item) =>
    set((s) => ({ notifications: [item, ...s.notifications], unreadCount: s.unreadCount + 1 })),
  setLoading: (v) => set({ loading: v }),
  setSseConnected: (v) => set({ sseConnected: v }),

  // ---- 异步 ----
  fetchUnreadCount: async () => {
    try {
      const res = await notificationService.getUnreadCount();
      set({ unreadCount: res.data?.count || 0 });
    } catch { console.error('[FOIP] Failed to fetch unread count'); }
  },

  fetchNotifications: async (page = 1, pageSize = 20) => {
    set({ loading: true });
    try {
      const res = await notificationService.list({ page, page_size: pageSize });
      const list = (res.data?.list || []) as NotificationItem[];
      const total = (res.data?.total || 0) as number;
      set({ notifications: page === 1 ? list : [...get().notifications, ...list] });
      return { list, total };
    } catch (err) {
      console.error('[FOIP] Failed to fetch notifications:', err);
      return { list: [], total: 0 };
    } finally {
      set({ loading: false });
    }
  },

  markRead: async (id) => {
    try {
      await notificationService.markRead(id);
      set((s) => ({
        notifications: s.notifications.map((n) =>
          n.id === id ? { ...n, is_read: true } : n,
        ),
        unreadCount: Math.max(0, s.unreadCount - 1),
      }));
    } catch (err) {
      console.error('[FOIP] Failed to mark notification as read:', err);
    }
  },

  markAllRead: async () => {
    try {
      await notificationService.markAllRead();
      set((s) => ({
        notifications: s.notifications.map((n) => ({ ...n, is_read: true })),
        unreadCount: 0,
      }));
    } catch (err) {
      console.error('[FOIP] Failed to mark all notifications as read:', err);
    }
  },

  connectSSE: (token) => {
    // Use fetch+ReadableStream for SSE to pass Authorization header securely.
    // EventSource API does not support custom headers, so we implement SSE manually
    // to avoid leaking the JWT token via URL query parameter.
    const controller = new AbortController();
    let connected = false;
    let reconnectAttempts = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const startStream = () => {
      fetch('/api/v1/system/notifications/stream', {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok || !response.body) {
            console.error('[FOIP SSE] Connection failed', response.status);
            attemptReconnect();
            return;
          }
          set({ sseConnected: true });
          connected = true;
          reconnectAttempts = 0; // reset on successful connection

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            let eventType = '';
            let eventData = '';

            for (const line of lines) {
              if (line.startsWith('event: ')) {
                eventType = line.slice(7).trim();
              } else if (line.startsWith('data: ')) {
                eventData = line.slice(6).trim();
              } else if (line === '' && eventType && eventData) {
                // Dispatch parsed event
                try {
                  const data = JSON.parse(eventData);
                  if (eventType === 'notification') {
                    const item: NotificationItem = {
                      id: data.raw?.id || 0,
                      tenant_id: data.raw?.tenant_id || 0,
                      user_id: data.raw?.user_id || 0,
                      title: data.title || '',
                      content: data.content || '',
                      event_type: data.event_type || '',
                      biz_type: data.raw?.biz_type || '',
                      biz_id: data.raw?.biz_id || '',
                      is_read: false,
                      created_at: new Date().toISOString(),
                    };
                    get().appendNotification(item);
                  } else if (eventType === 'unread-count') {
                    set({ unreadCount: data.count || 0 });
                  }
                } catch { /* ignore malformed SSE events */ }
                eventType = '';
                eventData = '';
              }
            }
          }
          // Stream ended gracefully — reconnect
          attemptReconnect();
        })
        .catch((err) => {
          if (err.name !== 'AbortError') {
            console.error('[FOIP SSE] Stream error:', err);
            attemptReconnect();
          }
        })
        .finally(() => {
          if (connected) set({ sseConnected: false });
        });
    };

    const attemptReconnect = () => {
      if (controller.signal.aborted) return;
      if (reconnectAttempts >= SSE_MAX_RECONNECT_ATTEMPTS) {
        console.error('[FOIP SSE] Max reconnect attempts reached, giving up');
        set({ sseConnected: false });
        return;
      }
      reconnectAttempts++;
      console.warn(`[FOIP SSE] Reconnecting in ${SSE_RECONNECT_DELAY_MS}ms (attempt ${reconnectAttempts}/${SSE_MAX_RECONNECT_ATTEMPTS})`);
      cleanup();
      reconnectTimer = setTimeout(() => {
        startStream();
      }, SSE_RECONNECT_DELAY_MS);
    };

    startStream();

    // Return an EventSource-compatible object for disconnectSSE
    return {
      close: () => {
        controller.abort();
        cleanup();
      },
    } as unknown as EventSource;
  },

  disconnectSSE: (es) => {
    es.close();
    set({ sseConnected: false });
  },
}));
