/** System types: Approval, Code Rules, Business Types, Config */

export interface ApprovalTemplate {
  id: number;
  tenant_id: number;
  name: string;
  biz_type: string;
  flow_definition: unknown; // JSONB — React Flow nodes/edges
  status: 'active' | 'inactive';
  version: number;
}

export interface ApprovalInstance {
  id: number;
  tenant_id: number;
  template_id: number;
  biz_type: string;
  biz_id: number;
  applicant_id: number;
  current_step: number;
  node_states: unknown; // JSONB
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  result: string;
  completed_at: string | null;
}

export interface CodeRule {
  id: number;
  tenant_id: number;
  biz_type: string;
  prefix: string;
  date_format: string;
  seq_length: number;
  current_seq: number;
  reset_cycle: 'daily' | 'monthly' | 'yearly' | 'none';
  status: 'active' | 'inactive';
}

export interface BusinessType {
  id: number;
  tenant_id: number;
  name: string;
  category: 'project' | 'product' | 'mixed';
  require_timesheet: boolean;
  wbs_template: unknown; // JSONB
  accounting_rules: unknown; // JSONB
  status: 'active' | 'inactive';
}

export interface SystemConfig {
  id: number;
  tenant_id: number;
  key: string;
  value: string;
  description: string;
}
