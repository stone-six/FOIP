import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';

export interface NotificationItem {
  id: number;
  title: string;
  content: string;
  type: string;
  event_type: string;
  channel: string;
  biz_type: string;
  biz_id: string;
  is_read: boolean;
  send_status: string;
  created_at: string;
}

export interface SubscriptionEvent {
  event_type: string;
  name: string;
  module: string;
  channels: string[];
}

export interface Subscription {
  id?: number;
  event_type: string;
  channels: string;
  enabled: boolean;
}

export interface QuietHours {
  start_time: string;
  end_time: string;
  weekdays?: string;
  timezone: string;
  enabled: boolean;
}

const notificationService = {
  /** Notifications */
  list: (params: PageParams & { is_read?: boolean }) =>
    request.get<ApiResponse<PageData<NotificationItem>>>('/api/v1/system/notifications', { params }),

  markRead: (id: number) =>
    request.put<ApiResponse<null>>(`/api/v1/system/notifications/${id}/read`),

  markAllRead: () =>
    request.put<ApiResponse<null>>('/api/v1/system/notifications/read-all'),

  getUnreadCount: () =>
    request.get<ApiResponse<{ count: number }>>('/api/v1/system/notifications/unread-count'),

  deleteNotification: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/notifications/${id}`),

  /** Subscriptions */
  listSubscriptions: () =>
    request.get<ApiResponse<Subscription[]>>('/api/v1/system/notification-subscriptions'),

  listSubscriptionEvents: () =>
    request.get<ApiResponse<SubscriptionEvent[]>>('/api/v1/system/notification-subscriptions/events'),

  upsertSubscription: (data: { event_type: string; channels: string; enabled: boolean }) =>
    request.put<ApiResponse<{ message: string }>>('/api/v1/system/notification-subscriptions', data),

  /** Quiet Hours */
  getQuietHours: () =>
    request.get<ApiResponse<QuietHours>>('/api/v1/system/notification-quiet-hours'),

  updateQuietHours: (data: { start_time: string; end_time: string; enabled: boolean; weekdays?: string }) =>
    request.put<ApiResponse<QuietHours>>('/api/v1/system/notification-quiet-hours', data),
};

export default notificationService;
