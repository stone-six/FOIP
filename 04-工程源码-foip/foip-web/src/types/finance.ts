/** Finance types: Expense, Cost, Revenue, Voucher, Payment, Approval */

export type ExpenseType = 'travel' | 'office' | 'entertainment' | 'transport' | 'communication' | 'other';
export type ExpenseStatus =
  | 'draft'
  | 'submitted'
  | 'approved_1'
  | 'approved_2'
  | 'approved'
  | 'rejected'
  | 'paid';
export type RevenueMethod = 'point_in_time' | 'over_time' | 'completion_percentage';
export type VoucherStatus = 'draft' | 'posted' | 'pushed';
export type PaymentMethod = 'bank_transfer' | 'cash' | 'check';
export type PaymentStatus = 'confirmed' | 'pending' | 'cancelled';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type ApprovalNode = 'submit' | 'level_1' | 'level_2' | 'payment';

/** Status display configuration */
export const EXPENSE_STATUS_CONFIG: Record<ExpenseStatus, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'default' },
  submitted: { label: '已提交', color: 'blue' },
  approved_1: { label: '一级审批中', color: 'cyan' },
  approved_2: { label: '二级审批中', color: 'geekblue' },
  approved: { label: '已通过', color: 'green' },
  rejected: { label: '已驳回', color: 'red' },
  paid: { label: '已付款', color: 'purple' },
};

/** Expense type display labels */
export const EXPENSE_TYPE_LABELS: Record<ExpenseType, string> = {
  travel: '差旅费',
  office: '办公费',
  entertainment: '招待费',
  transport: '交通费',
  communication: '通讯费',
  other: '其他',
};

export interface Expense {
  id: number;
  tenant_id: number;
  user_id: number;
  project_id: number | null;
  dept_id: number | null;
  code: string;
  type: ExpenseType;
  amount: number; // in cents
  currency: string;
  status: ExpenseStatus;
  erp_resp_id?: string;
  expense_date: string;
  description: string;
  applicant_name?: string;
  project_name?: string;
  created_at: string;
  updated_at: string;
}

export interface ExpenseApproval {
  id: number;
  expense_id: number;
  node: ApprovalNode;
  approver_id: number | null;
  approver_name?: string;
  status: ApprovalStatus;
  comment: string;
  approved_at: string | null;
  created_at: string;
}

export interface CostRecord {
  id: number;
  tenant_id: number;
  project_id: number;
  source_type: 'timesheet' | 'expense' | 'purchase' | 'outsource';
  source_id: number;
  amount: number; // in cents
  dimension: string;
  recorded_at: string;
}

export interface RevenueRecord {
  id: number;
  tenant_id: number;
  contract_id: number;
  project_id: number | null;
  amount: number; // in cents
  recognition_method: RevenueMethod;
  recognized_at: string;
  accounting_standard: string;
}

export interface Voucher {
  id: number;
  tenant_id: number;
  code: string;
  period: string; // YYYY-MM
  total_debit: number; // in cents
  total_credit: number; // in cents
  status: VoucherStatus;
  source_type: string;
  source_id: number | null;
  erp_ref_id?: string;      // ERP-side voucher ID after push
  erp_adapter?: string;     // Which ERP adapter pushed this voucher
  created_at: string;
  updated_at: string;
  entries?: VoucherEntry[];
}

export interface VoucherEntry {
  id: number;
  tenant_id: number;
  voucher_id: number;
  account_code: string;
  account_name: string;
  dr_cr: 'debit' | 'credit';
  amount: number; // in cents
  summary: string;
}

export interface Payment {
  id: number;
  tenant_id: number;
  contract_id: number;
  amount: number; // in cents
  payment_date: string;
  method: PaymentMethod;
  status: PaymentStatus;
  remark: string;
}
