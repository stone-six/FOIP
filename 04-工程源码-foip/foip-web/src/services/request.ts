import axios, { type AxiosInstance, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { message } from 'antd';
import {
  API_BASE_URL,
  API_TIMEOUT,
  TOKEN_KEY,
  REFRESH_TOKEN_KEY,
} from '@/config/constants';

/** Create Axios instance with default configuration */
const request: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
  },
});

/** Flag to prevent multiple simultaneous refresh token requests */
let isRefreshing = false;
let refreshSubscribers: ((token: string) => void)[] = [];

/**
 * Subscribe to token refresh.
 * When the token is refreshed, all queued requests will be retried.
 */
function subscribeTokenRefresh(callback: (token: string) => void): void {
  refreshSubscribers.push(callback);
}

/**
 * Notify all subscribers that the token has been refreshed.
 */
function onTokenRefreshed(newToken: string): void {
  refreshSubscribers.forEach((callback) => callback(newToken));
  refreshSubscribers = [];
}

/**
 * Reject all pending subscribers when token refresh fails.
 */
function rejectTokenSubscribers(error: Error): void {
  refreshSubscribers.forEach((callback) => {
    // Callbacks expect a token string; we trigger rejection via the subscriber's catch
    // by immediately calling with empty string, which causes the retry to fail
    try { callback(''); } catch (_) { /* subscriber handles rejection */ }
  });
  refreshSubscribers = [];
}

/**
 * Request interceptor: inject Bearer token
 */
request.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  },
);

/**
 * Response interceptor: handle 401 token refresh and unified error messages
 */
request.interceptors.response.use(
  (response) => {
    // Axios wraps the HTTP response; we want the JSON body directly.
    // The backend returns { code: 0, message: "ok", data: {...} }
    const res = response.data;
    if (res && typeof res.code === 'number' && res.code !== 0) {
      // Business error — use a special marker property to distinguish from HTTP errors
      const err: any = new Error(res.message || 'Business error');
      err._isBusinessError = true;
      err._businessCode = res.code;
      err._businessMessage = res.message;
      err._businessData = res;
      return Promise.reject(err);
    }
    return res;
  },
  async (error: AxiosError<{ code?: number; message?: string }> & { _isBusinessError?: boolean }) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Handle business errors (backend returned HTTP 200 with code != 0)
    if ((error as any)._isBusinessError) {
      const msg = (error as any)._businessMessage || '操作失败';
      message.error(msg);
      return Promise.reject(error);
    }

    // Handle 401 — try token refresh
    if (error.response?.status === 401 && !originalRequest._retry) {
      const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);

      if (refreshToken && !isRefreshing) {
        isRefreshing = true;
        originalRequest._retry = true;

        try {
          const response = await axios.post(`${API_BASE_URL}/api/v1/auth/refresh`, {
            refresh_token: refreshToken,
          });

          const data = response.data as { data?: { access_token?: string } };
          const newToken = data?.data?.access_token;
          if (!newToken) {
            throw new Error('Token refresh response missing access_token');
          }

          localStorage.setItem(TOKEN_KEY, newToken);
          isRefreshing = false;
          onTokenRefreshed(newToken);

          // Retry the original request with new token
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
          }
          return request(originalRequest);
        } catch (refreshError) {
          isRefreshing = false;
          // Reject all queued subscribers so their Promises don't hang forever
          rejectTokenSubscribers(new Error('Token refresh failed'));
          // Refresh failed — clear tokens and redirect to login
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(REFRESH_TOKEN_KEY);
          window.location.href = '/login';
          return Promise.reject(refreshError);
        }
      }

      // If already refreshing, queue this request
      if (isRefreshing) {
        return new Promise((resolve) => {
          subscribeTokenRefresh((token: string) => {
            if (originalRequest.headers) {
              originalRequest.headers.Authorization = `Bearer ${token}`;
            }
            resolve(request(originalRequest));
          });
        });
      }

      // No refresh token available — redirect to login
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REFRESH_TOKEN_KEY);
      window.location.href = '/login';
      return Promise.reject(error);
    }

    // Handle 403 — License errors
    if (error.response?.status === 403) {
      const code = error.response?.data?.code;
      if (code === 10002) {
        message.error('License 已过期，系统进入只读模式，请联系管理员续费');
      } else if (code === 10004) {
        message.error('该模块未授权，请联系管理员');
      }
    }

    // Handle other errors
    const errorMessage =
      error.response?.data?.message ||
      error.message ||
      '网络错误，请稍后重试';

    if (error.response?.status === 500) {
      message.error('服务器内部错误，请联系管理员');
    } else if (error.response?.status === 404) {
      message.error('请求的资源不存在');
    } else if (error.response?.status === 400) {
      message.error(errorMessage);
    } else if (!error.response) {
      message.error('网络连接失败，请检查网络');
    }

    return Promise.reject(error);
  },
);

export default request;
