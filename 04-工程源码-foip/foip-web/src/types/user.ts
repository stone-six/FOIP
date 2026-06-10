/** User, Role, and Permission types */

export interface User {
  id: number;
  tenant_id: number;
  username: string;
  real_name: string;
  email: string;
  phone: string;
  avatar: string;
  status: 'active' | 'inactive' | 'locked';
  last_login_at: string;
  org_id: number;
  roles?: Role[];
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: number;
  tenant_id: number;
  name: string;
  code: string;
  description: string;
  status: 'active' | 'inactive';
  permissions?: Permission[];
}

export interface Permission {
  id: number;
  tenant_id: number;
  name: string;
  code: string;
  resource: string;
  action: string;
  description: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: UserInfo;
}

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

export interface RefreshTokenRequest {
  refresh_token: string;
}

export interface RefreshTokenResponse {
  access_token: string;
  expires_in: number;
}

export interface Organization {
  id: number;
  tenant_id: number;
  parent_id: number | null;
  name: string;
  code: string;
  org_type: 'company' | 'dept' | 'team';
  sort_order: number;
  status: string;
  manager_id: number | null;
  children?: Organization[];
}
