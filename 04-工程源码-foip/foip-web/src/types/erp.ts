/** ERP adapter configuration types */

export type ErpType = 'yonyou_nc' | 'yonyou_u8c' | 'kingdee_cloud' | 'sap_s4';

export interface ErpConfig {
  id: number;
  tenant_id: number;
  name: string;
  erp_type: ErpType;
  endpoint: string;
  auth_config: ErpAuthConfig;
  extra_config: Record<string, unknown>;
  is_active: boolean;
  last_test_at: string | null;
  test_result: unknown;
  created_at: string;
  updated_at: string;
}

export interface ErpAuthConfig {
  username?: string;
  password?: string;
  client?: string;
  app_id?: string;
  app_secret?: string;
  token_url?: string;
}

export interface ErpHealthStatus {
  ok: boolean;
  message: string;
  latency_ms: number;
}
