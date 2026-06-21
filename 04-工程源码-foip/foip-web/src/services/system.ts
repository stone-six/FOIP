import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';

export interface Role {
  id: number;
  tenant_id: number;
  name: string;
  code: string;
  description: string;
  permissions: string[];
  created_at: string;
  updated_at: string;
}

export interface ErpConfig {
  id: number;
  tenant_id: number;
  name: string;
  vendor: string;
  config: Record<string, unknown>;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface BusinessType {
  id: number;
  tenant_id: number;
  code: string;
  name: string;
  module: string;
  description: string;
  is_active: boolean;
}

export interface CodeRule {
  id: number;
  tenant_id: number;
  biz_type: string;
  name: string;
  prefix: string;
  date_format: string;
  seq_length: number;
  seq_start: number;
  is_active: boolean;
}

export interface ApprovalTemplate {
  id: number;
  tenant_id: number;
  name: string;
  biz_type: string;
  steps: unknown[];
  is_active: boolean;
}

export interface LicenseInfo {
  id: number;
  tenant_id: number;
  license_key: string;
  company: string;
  expired_at: string;
  max_users: number;
  modules: string[];
  status: string;
  days_left: number;
}

const systemService = {
  /** Roles */
  listRoles: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Role>>>('/api/v1/system/roles', { params }),

  createRole: (data: Partial<Role>) =>
    request.post<ApiResponse<Role>>('/api/v1/system/roles', data),

  updateRole: (id: number, data: Partial<Role>) =>
    request.put<ApiResponse<Role>>(`/api/v1/system/roles/${id}`, data),

  deleteRole: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/roles/${id}`),

  /** ERP Configs */
  listErpConfigs: () =>
    request.get<ApiResponse<PageData<ErpConfig>>>('/api/v1/system/erp-configs'),

  createErpConfig: (data: Partial<ErpConfig>) =>
    request.post<ApiResponse<ErpConfig>>('/api/v1/system/erp-configs', data),

  updateErpConfig: (id: number, data: Partial<ErpConfig>) =>
    request.put<ApiResponse<ErpConfig>>(`/api/v1/system/erp-configs/${id}`, data),

  deleteErpConfig: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/erp-configs/${id}`),

  testErpConnection: (id: number) =>
    request.post<ApiResponse<{ ok: boolean; message: string; latency_ms: number }>>(`/api/v1/system/erp-configs/${id}/test`),

  /** Business Types */
  listBusinessTypes: (params?: PageParams) =>
    request.get<ApiResponse<PageData<BusinessType>>>('/api/v1/system/business-types', { params }),

  createBusinessType: (data: Partial<BusinessType>) =>
    request.post<ApiResponse<BusinessType>>('/api/v1/system/business-types', data),

  updateBusinessType: (id: number, data: Partial<BusinessType>) =>
    request.put<ApiResponse<BusinessType>>(`/api/v1/system/business-types/${id}`, data),

  deleteBusinessType: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/business-types/${id}`),

  /** Code Rules */
  listCodeRules: (params?: PageParams) =>
    request.get<ApiResponse<PageData<CodeRule>>>('/api/v1/system/code-rules', { params }),

  createCodeRule: (data: Partial<CodeRule>) =>
    request.post<ApiResponse<CodeRule>>('/api/v1/system/code-rules', data),

  updateCodeRule: (id: number, data: Partial<CodeRule>) =>
    request.put<ApiResponse<CodeRule>>(`/api/v1/system/code-rules/${id}`, data),

  deleteCodeRule: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/code-rules/${id}`),

  /** Approval Templates */
  listApprovalTemplates: (params?: PageParams) =>
    request.get<ApiResponse<PageData<ApprovalTemplate>>>('/api/v1/system/approval-templates', { params }),

  createApprovalTemplate: (data: Partial<ApprovalTemplate>) =>
    request.post<ApiResponse<ApprovalTemplate>>('/api/v1/system/approval-templates', data),

  updateApprovalTemplate: (id: number, data: Partial<ApprovalTemplate>) =>
    request.put<ApiResponse<ApprovalTemplate>>(`/api/v1/system/approval-templates/${id}`, data),

  deleteApprovalTemplate: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/system/approval-templates/${id}`),

  /** License */
  getLicense: () =>
    request.get<ApiResponse<LicenseInfo>>('/api/v1/system/license'),

  activateLicense: (licenseText: string) =>
    request.post<ApiResponse<LicenseInfo>>('/api/v1/system/license/activate', { license_text: licenseText }),
};

export default systemService;
