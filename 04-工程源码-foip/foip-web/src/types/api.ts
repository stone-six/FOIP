/** Standard API response wrapper */
export interface ApiResponse<T = unknown> {
  code: number;
  data: T;
  message: string;
}

/** Paginated list response data */
export interface PageData<T> {
  list: T[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

/** Pagination request parameters */
export interface PageParams {
  page: number;
  page_size: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
}

/** Login request */
export interface LoginRequest {
  username: string;
  password: string;
}

/** Login response */
export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: UserInfo;
}

/** User information */
export interface UserInfo {
  id: number;
  username: string;
  display_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  roles: string[];
  permissions: string[];
  tenant_id: number;
}

/** Refresh token request */
export interface RefreshTokenRequest {
  refresh_token: string;
}

/** Refresh token response */
export interface RefreshTokenResponse {
  access_token: string;
  expires_in: number;
}

/** License information */
export interface LicenseInfo {
  customer_id: string;
  customer_name: string;
  issued_at: string;
  expires_at: string;
  max_users: number;
  modules: string[];
  features: LicenseFeatures;
}

/** License feature flags */
export interface LicenseFeatures {
  erp_adapter: string[];
  multi_org: boolean;
  timesheet: boolean;
}

/** License activation request */
export interface LicenseActivateRequest {
  license_data: string;
}
