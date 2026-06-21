/** FOIP 验收管理类型定义 */

// 验收类型
export type AcceptanceType = 'goods' | 'service' | 'phase' | 'one_time' | 'custom';

// 验收状态（9 状态机）
export type AcceptanceStatus =
  | 'draft'
  | 'submitted'
  | 'reviewing'
  | 'customer_confirming'
  | 'passed'
  | 'partial_passed'
  | 'failed'
  | 'archived'
  | 'cancelled';

// 明细类型
export type ItemType = 'quantity' | 'spec' | 'sla' | 'subjective';

// 明细结果
export type ItemResult = 'pending' | 'passed' | 'failed' | 'waived';

// 签署方角色
export type SignRole = 'customer' | 'internal_sales' | 'internal_pm' | 'internal_qa';

// 签署状态
export type SignStatus = 'pending' | 'signed' | 'rejected';

// 签署方式
export type SignMethod = 'esign' | 'receipt' | 'email_link' | 'wechat';

// 动作类型
export type ActionType =
  | 'final_invoice'
  | 'close_project'
  | 'rectify_ticket'
  | 'rollback_execution'
  | 'customer_reconcile'
  | 'retrospective'
  | 'archive'
  | 'state_change';

// 动作状态
export type ActionStatus = 'pending' | 'triggered' | 'completed' | 'failed' | 'skipped' | 'cancelled';

// 通过规则
export type PassRule = 'all_required' | 'weighted' | 'hybrid';

// 整体结果
export type OverallResult = 'passed' | 'partial_passed' | 'failed';

// 验收单
export interface Acceptance {
  id: string;
  code: string;
  title: string;
  acceptance_type: AcceptanceType;
  status: AcceptanceStatus;
  contract_id: string;
  project_id: string;
  milestone_id: string;
  customer_id: string;
  planned_date: string;
  submitted_at: string;
  customer_sent_at: string;
  customer_signed_at: string;
  finalized_at: string;
  archived_at: string;
  amount: number;
  currency: string;
  description: string;
  internal_remark: string;
  rejection_reason: string;
  criterion_tpl_id: string;
  sign_method: SignMethod;
  trigger_config: TriggerConfig;
  i18n_overrides: Record<string, unknown>;
  attachment_ids: string[];
  owner_id: string;
  created_by: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
  // 聚合字段
  items?: AcceptanceItem[];
  signatures?: AcceptanceSignature[];
  result?: AcceptanceResult;
  followups?: AcceptanceFollowup[];
}

// 验收明细
export interface AcceptanceItem {
  id: string;
  acceptance_id: string;
  name: string;
  item_type: ItemType;
  expected_value: string;
  actual_value: string;
  item_result: ItemResult;
  score: number;
  comment: string;
  weight: number;
  is_required: number;
  sort_order: number;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

// 验收标准模板
export interface AcceptanceCriterionTpl {
  id: string;
  name: string;
  apply_to: AcceptanceType | 'all';
  criteria_def: CriterionDef[];
  pass_rule: PassRule;
  pass_threshold: number;
  is_system: number;
  is_active: number;
  created_by: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

// 标准项定义
export interface CriterionDef {
  name: string;
  type: ItemType;
  expected: string;
  weight: number;
  required: boolean;
  ref_field?: string;
}

// 签署记录
export interface AcceptanceSignature {
  id: string;
  acceptance_id: string;
  sign_role: SignRole;
  signer_name: string;
  signer_contact: string;
  signer_user_id: string;
  sign_method: SignMethod;
  sign_status: SignStatus;
  signature_image_url: string;
  signature_hash: string;
  signed_at: string;
  comment: string;
  sent_at: string;
  viewed_at: string;
  expired_at: string;
  tenant_id: string;
  created_at: string;
  updated_at: string;
}

// 验收结果
export interface AcceptanceResult {
  id: string;
  acceptance_id: string;
  overall_result: OverallResult;
  total_items: number;
  passed_items: number;
  failed_items: number;
  waived_items: number;
  weighted_score: number;
  triggered_events: string[];
  final_comment: string;
  decided_by: string;
  decided_at: string;
  tenant_id: string;
  created_at: string;
}

// 后续动作追踪
export interface AcceptanceFollowup {
  id: string;
  acceptance_id: string;
  action_type: ActionType;
  target_module: string;
  target_id: string;
  action_status: ActionStatus;
  triggered_at: string;
  completed_at: string;
  error_message: string;
  skip_reason: string;
  retry_count: number;
  last_retry_at: string;
  idempotency_key: string;
  trigger_condition: Record<string, unknown>;
  payload: Record<string, unknown>;
  tenant_id: string;
  created_at: string;
  updated_at: string;
  // JOIN 字段
  acceptance_code?: string;
  acceptance_title?: string;
}

// 触发器配置
export interface TriggerConfig {
  on_pass?: TriggerAction[];
  on_partial?: TriggerAction[];
  on_failed?: TriggerAction[];
}

export interface TriggerAction {
  action: string;
  enabled: boolean;
  params: Record<string, unknown>;
}

// ==================== 显示配置 ====================

export const ACCEPTANCE_TYPE_LABELS: Record<AcceptanceType, string> = {
  goods: '货物验收',
  service: '服务验收',
  phase: '项目阶段验收',
  one_time: '一次性验收',
  custom: '自定义',
};

export const ACCEPTANCE_TYPE_COLORS: Record<AcceptanceType, string> = {
  goods: 'blue',
  service: 'green',
  phase: 'purple',
  one_time: 'orange',
  custom: 'default',
};

export const ACCEPTANCE_STATUS_CONFIG: Record<
  AcceptanceStatus,
  { label: string; color: string; isEnd: boolean }
> = {
  draft: { label: '草拟', color: 'default', isEnd: false },
  submitted: { label: '已提交', color: 'blue', isEnd: false },
  reviewing: { label: '审核中', color: 'processing', isEnd: false },
  customer_confirming: { label: '客户确认中', color: 'warning', isEnd: false },
  passed: { label: '已通过', color: 'success', isEnd: false },
  partial_passed: { label: '部分通过', color: 'gold', isEnd: false },
  failed: { label: '不通过', color: 'error', isEnd: false },
  archived: { label: '已归档', color: 'default', isEnd: true },
  cancelled: { label: '已取消', color: 'default', isEnd: true },
};

export const ITEM_TYPE_LABELS: Record<ItemType, string> = {
  quantity: '数量',
  spec: '规格',
  sla: 'SLA指标',
  subjective: '主观评分',
};

export const ITEM_RESULT_CONFIG: Record<
  ItemResult,
  { label: string; color: string }
> = {
  pending: { label: '待验收', color: 'default' },
  passed: { label: '通过', color: 'success' },
  failed: { label: '不通过', color: 'error' },
  waived: { label: '豁免', color: 'warning' },
};

export const SIGN_STATUS_CONFIG: Record<
  SignStatus,
  { label: string; color: string }
> = {
  pending: { label: '待签署', color: 'default' },
  signed: { label: '已签署', color: 'success' },
  rejected: { label: '已拒签', color: 'error' },
};

export const SIGN_METHOD_LABELS: Record<SignMethod, string> = {
  esign: '电子签章',
  receipt: '签收回执',
  email_link: '邮件确认',
  wechat: '企业微信',
};

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  final_invoice: '尾款开票',
  close_project: '关闭项目',
  rectify_ticket: '整改工单',
  rollback_execution: '回退执行',
  customer_reconcile: '客户对账',
  retrospective: '复盘工单',
  archive: '归档',
  state_change: '状态变更',
};

export const ACTION_STATUS_CONFIG: Record<
  ActionStatus,
  { label: string; color: string }
> = {
  pending: { label: '待处理', color: 'default' },
  triggered: { label: '已触发', color: 'processing' },
  completed: { label: '已完成', color: 'success' },
  failed: { label: '失败', color: 'error' },
  skipped: { label: '已跳过', color: 'warning' },
  cancelled: { label: '已取消', color: 'default' },
};

export const PASS_RULE_LABELS: Record<PassRule, string> = {
  all_required: '必选项全过',
  weighted: '加权分达标',
  hybrid: '必选项全过 + 加权分达标',
};

export const OVERALL_RESULT_CONFIG: Record<
  OverallResult,
  { label: string; color: string }
> = {
  passed: { label: '通过', color: 'success' },
  partial_passed: { label: '部分通过', color: 'warning' },
  failed: { label: '不通过', color: 'error' },
};

// 状态流转映射
export const STATUS_TRANSITIONS: Record<AcceptanceStatus, AcceptanceStatus[]> = {
  draft: ['submitted', 'cancelled'],
  submitted: ['reviewing', 'draft', 'cancelled'],
  reviewing: ['customer_confirming', 'draft', 'cancelled'],
  customer_confirming: ['passed', 'partial_passed', 'failed', 'draft', 'cancelled'],
  passed: ['archived'],
  partial_passed: ['customer_confirming', 'failed', 'archived'],
  failed: ['customer_confirming', 'draft', 'archived'],
  archived: [],
  cancelled: [],
};
