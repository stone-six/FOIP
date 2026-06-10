import { create } from 'zustand';
import { TOKEN_KEY, REFRESH_TOKEN_KEY } from '@/config/constants';
import type { UserInfo } from '@/types/api';

/** Login response data shape from backend */
export interface LoginResponseData {
  access_token: string;
  refresh_token: string;
  user: UserInfo;
}

/** Authentication state managed by Zustand */
interface AuthState {
  token: string | null;
  refreshToken: string | null;
  user: UserInfo | null;
  isAuthenticated: boolean;
  roles: string[];
  permissions: string[];

  login: (data: LoginResponseData) => void;
  logout: () => void;
  setUser: (user: UserInfo) => void;
  setToken: (token: string) => void;
  restore: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  refreshToken: null,
  user: null,
  isAuthenticated: false,
  roles: [],
  permissions: [],

  login: (data: LoginResponseData) => {
    localStorage.setItem(TOKEN_KEY, data.access_token);
    localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh_token);
    // Also cache user info for fast restore
    if (data.user) {
      localStorage.setItem('foip_user', JSON.stringify(data.user));
    }
    set({
      token: data.access_token,
      refreshToken: data.refresh_token,
      user: data.user || null,
      isAuthenticated: true,
      roles: data.user?.roles || [],
      permissions: data.user?.permissions || [],
    });
  },

  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem('foip_user');
    set({
      token: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      roles: [],
      permissions: [],
    });
  },

  setUser: (user: UserInfo) => {
    localStorage.setItem('foip_user', JSON.stringify(user));
    set({
      user,
      roles: user.roles || [],
      permissions: user.permissions || [],
    });
  },

  setToken: (token: string) => {
    localStorage.setItem(TOKEN_KEY, token);
    set({ token });
  },

  restore: () => {
    const token = localStorage.getItem(TOKEN_KEY);
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    const userStr = localStorage.getItem('foip_user');
    let user: UserInfo | null = null;
    if (userStr) {
      try { user = JSON.parse(userStr); } catch { /* ignore */ }
    }
    if (token) {
      set({
        token,
        refreshToken,
        user,
        isAuthenticated: true,
        roles: user?.roles || [],
        permissions: user?.permissions || [],
      });
    }
  },
}));
