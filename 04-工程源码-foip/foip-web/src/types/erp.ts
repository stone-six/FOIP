/** ERP adapter configuration types */

export type ErpType = 'yonyou_nc' | 'yonyou_u8c' | 'kingdee_cloud' | 'sap_s4';

export interface ErpConfig {
  id: number;
  tenant_id: number;
  name: string;
  vendor: ErpType;
  config: ErpConfigData;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ErpConfigData {
  base_url?: string;
  username?: string;
  password?: string;
  client_id?: string;
  app_id?: string;
  app_secret?: string;
  timeout?: number;
}

export interface ErpHealthStatus {
  ok: boolean;
  message: string;
  latency_ms: number;
}
