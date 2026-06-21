/** OTC (Order-to-Cash) 回款管理类型定义 */

// ---- 账期模板 ----
export type TermsTemplateType = 'one_shot' | 'installment' | 'milestone_linked' | 'custom';

export interface TermsInstallment {
  ratio: number;
  offset_days: number;
  name: string;
  trigger?: string;
}

export interface PaymentTermsTemplate {
  id: string;
  code: string;
  name: string;
  type: TermsTemplateType;
  installments: TermsInstallment[];
  description: string;
  is_system: boolean;
  is_active: boolean;
}

// ---- 回款计划 ----
export type PaymentPlanStatus = 'active' | 'paused' | 'closed' | 'cancelled';
export type PlanItemStatus = 'pending' | 'partial' | 'received' | 'overdue' | 'bad_debt' | 'cancelled';
export type PlanItemTriggerType = 'date' | 'milestone' | 'delivery' | 'acceptance';

export interface PaymentPlan {
  id: string;
  code: string;
  name: string;
  source_type: string;
  source_id: string;
  customer_id: string;
  customer_name?: string;
  total_amount: number;
  currency: string;
  terms_template_code: string;
  installment_count: number;
  status: PaymentPlanStatus;
  start_date: string;
  end_date: string;
  owner_id: string;
  remark: string;
  created_at: string;
  items?: PaymentPlanItem[];
}

export interface PaymentPlanItem {
  id: string;
  plan_id: string;
  sequence_num: number;
  name: string;
  amount: number;
  due_date: string;
  trigger_type: PlanItemTriggerType;
  trigger_ref_id: string;
  received_amount: number;
  status: PlanItemStatus;
  overdue_days: number;
  last_remind_at: string;
  created_at: string;
}

// ---- 回款记录 ----
export type PaymentRecordStatus = 'pending_match' | 'partial' | 'matched' | 'reversed';
export type PaymentSource = 'manual' | 'bank_import' | 'erp_sync';

export interface PaymentRecord {
  id: string;
  code: string;
  contract_id: string;
  contract_code?: string;
  contract_name?: string;
  plan_item_id: string;
  customer_id: string;
  customer_name?: string;
  amount: number;
  currency: string;
  payment_date: string;
  received_at: string;
  payment_method: string;
  bank_account: string;
  payer: string;
  matched_amount: number;
  unmatched_amount: number;
  source: PaymentSource;
  source_ref: string;
  status: PaymentRecordStatus;
  remark: string;
  created_by: string;
  created_at: string;
  matches?: PaymentMatch[];
}

// ---- 回款核销 ----
export type MatchTargetType = 'plan_item' | 'voucher' | 'contract';
export type MatchType = 'manual' | 'auto_amount' | 'auto_tolerance' | 'rule';

export interface PaymentMatch {
  id: string;
  record_id: string;
  record_code?: string;
  record_amount?: number;
  target_type: MatchTargetType;
  target_id: string;
  amount: number;
  match_type: MatchType;
  match_rule_id: string;
  matched_by: string;
  matched_at: string;
  remark: string;
}

export interface MatchRequestItem {
  target_type: MatchTargetType;
  target_id: string;
  amount: number;
}

// ---- 逾期规则 ----
export type OverdueRuleScope = 'global' | 'customer' | 'contract';

export interface PaymentOverdueRule {
  id: string;
  scope: OverdueRuleScope;
  scope_id: string;
  priority: number;
  pre_due_days: number[];
  overdue_intervals: number[];
  notify_channels: string[];
  notify_recipients: string[];
  is_active: boolean;
}

// ---- 预警 ----
export interface PaymentAlert {
  plan_item_id: string;
  plan_code: string;
  plan_name: string;
  customer_id: string;
  customer_name: string;
  sequence_num: number;
  name: string;
  amount: number;
  received_amount: number;
  due_date: string;
  status: PlanItemStatus;
  overdue_days: number;
}

// ---- 账龄分析 ----
export interface AgingCustomerBucket {
  customer_id: string;
  customer_name: string;
  buckets: Record<string, number>;
  total_overdue: number;
  items: AgingItem[];
}

export interface AgingItem {
  plan_item_id: string;
  plan_code: string;
  amount: number;
  unpaid: number;
  due_date: string;
  days_overdue: number;
  bucket: string;
}

export interface AgingBucketSummary {
  current: number;
  '1_30': number;
  '31_60': number;
  '61_90': number;
  '91_120': number;
  '120_plus': number;
  grand_total: number;
}

export interface AgingSnapshot {
  id: string;
  snapshot_date: string;
  customer_id: string;
  customer_name?: string;
  currency: string;
  bucket_current: number;
  bucket_1_30: number;
  bucket_31_60: number;
  bucket_61_90: number;
  bucket_91_120: number;
  bucket_120_plus: number;
  total_overdue: number;
  bad_debt_candidate_amount: number;
  plan_item_count: number;
  created_at: string;
}

// ---- 状态显示配置 ----
export const PLAN_ITEM_STATUS_CONFIG: Record<PlanItemStatus, { label: string; color: string }> = {
  pending: { label: '待回款', color: 'default' },
  partial: { label: '部分回款', color: 'blue' },
  received: { label: '已回款', color: 'green' },
  overdue: { label: '逾期', color: 'red' },
  bad_debt: { label: '坏账', color: '#ff4d4f' },
  cancelled: { label: '已作废', color: '#d9d9d9' },
};

export const RECORD_STATUS_CONFIG: Record<PaymentRecordStatus, { label: string; color: string }> = {
  pending_match: { label: '待核销', color: 'orange' },
  partial: { label: '部分核销', color: 'blue' },
  matched: { label: '已核销', color: 'green' },
  reversed: { label: '已作废', color: '#d9d9d9' },
};

export const PLAN_STATUS_CONFIG: Record<PaymentPlanStatus, { label: string; color: string }> = {
  active: { label: '活跃', color: 'green' },
  paused: { label: '暂停', color: 'orange' },
  closed: { label: '已关闭', color: 'default' },
  cancelled: { label: '已作废', color: '#d9d9d9' },
};

export const AGING_BUCKET_LABELS: Record<string, string> = {
  current: '未到期',
  '1_30': '1-30天',
  '31_60': '31-60天',
  '61_90': '61-90天',
  '91_120': '91-120天',
  '120_plus': '120天以上',
};

export const AGING_BUCKET_COLORS: Record<string, string> = {
  current: '#52c41a',
  '1_30': '#faad14',
  '31_60': '#fa8c16',
  '61_90': '#fa541c',
  '91_120': '#f5222d',
  '120_plus': '#8c1c1c',
};
