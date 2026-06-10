import request from './request';
import type { ApiResponse } from '@/types/api';
import type { LoginRequest, LoginResponse, UserInfo, RefreshTokenRequest, RefreshTokenResponse } from '@/types/user';

/** Authentication API service */
const authService = {
  /** Login with username and password */
  login: (data: LoginRequest) =>
    request.post<ApiResponse<LoginResponse>>('/api/v1/auth/login', data),

  /** Logout current user */
  logout: () =>
    request.post<ApiResponse<null>>('/api/v1/auth/logout'),

  /** Refresh access token */
  refresh: (data: RefreshTokenRequest) =>
    request.post<ApiResponse<RefreshTokenResponse>>('/api/v1/auth/refresh', data),

  /** Get current user info */
  me: () =>
    request.get<ApiResponse<UserInfo>>('/api/v1/auth/me'),
};

export default authService;
