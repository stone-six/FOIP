import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { message } from 'antd';
import { useAuthStore } from '@/stores/useAuthStore';
import authService from '@/services/auth';
import type { LoginRequest } from '@/types/api';

/**
 * Authentication hook that provides login/logout actions.
 * 
 * DATA FLOW:
 * 1. request.post('/api/v1/auth/login', ...) 
 * 2. Axios sends: POST http://localhost:3000/api/v1/auth/login
 * 3. Backend returns: { code: 0, message: "登录成功", data: { access_token, refresh_token, user } }
 * 4. Axios response interceptor strips the HTTP envelope: returns response.data = { code, message, data }
 * 5. So `result` = { code: 0, message: "登录成功", data: { access_token, refresh_token, user } }
 * 6. result.data = { access_token, refresh_token, user } = LoginResponse
 * 7. storeLogin(result.data) saves tokens + user to Zustand + localStorage
 */
export function useAuth() {
  const navigate = useNavigate();
  const { login: storeLogin, logout: storeLogout, isAuthenticated, user, roles, permissions } = useAuthStore();

  /** Login with username and password */
  const login = useCallback(
    async (credentials: LoginRequest) => {
      try {
        // After interceptor: result = { code, message, data: { access_token, refresh_token, user } }
        const result = await authService.login(credentials);

        // Defensive: check structure
        if (!result || result.code !== 0 || !result.data || !result.data.access_token) {
          message.error(result?.message || '登录失败，请检查用户名和密码');
          return;
        }

        // result.data = { access_token, refresh_token, user }
        storeLogin(result.data);
        message.success('登录成功');
        
        // Use window.location for a hard navigation to guarantee route change
        window.location.href = '/dashboard';
      } catch (error: unknown) {
        console.error('[FOIP] Login error:', error);
        const err = error as { response?: { data?: { message?: string } }; message?: string };
        const errMsg = err?.response?.data?.message || err?.message || '登录失败，请重试';
        message.error(errMsg);
      }
    },
    [storeLogin],
  );

  /** Logout and redirect to login page */
  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch (err) {
      console.error('[FOIP] 退出登录API调用失败:', err);
      // Logout API best-effort; proceed with local cleanup regardless
    }
    storeLogout();
    message.success('已退出登录');
    navigate('/login');
  }, [storeLogout, navigate]);

  /** Check if user has a specific permission */
  const hasPermission = useCallback(
    (permission: string) => {
      return permissions.includes(permission);
    },
    [permissions],
  );

  /** Check if user has any of the specified roles */
  const hasRole = useCallback(
    (role: string) => {
      return roles.includes(role);
    },
    [roles],
  );

  return {
    isAuthenticated,
    user,
    roles,
    permissions,
    login,
    logout,
    hasPermission,
    hasRole,
  };
}
