import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type {
  PaymentPlan,
  PaymentPlanItem,
  PaymentRecord,
  PaymentMatch,
  MatchRequestItem,
  PaymentOverdueRule,
  PaymentTermsTemplate,
  PaymentAlert,
  AgingCustomerBucket,
  AgingBucketSummary,
  AgingSnapshot,
} from '@/types/finance-ar';

const financeArService = {
  // ---- 账期模板 ----
  listTermsTemplates: () =>
    request.get<ApiResponse<PaymentTermsTemplate[]>>('/api/v1/finance-ar/terms-templates'),

  // ---- 回款计划 ----
  listPaymentPlans: (params: PageParams & { customer_id?: string; status?: string }) =>
    request.get<ApiResponse<PageData<PaymentPlan>>>('/api/v1/finance-ar/payment-plans', { params }),

  getPaymentPlan: (id: string) =>
    request.get<ApiResponse<PaymentPlan & { items: PaymentPlanItem[] }>>(`/api/v1/finance-ar/payment-plans/${id}`),

  generateFromContract: (contractId: string, data: { terms_template_code?: string; start_date?: string }) =>
    request.post<ApiResponse<{ plan_id: string; items: PaymentPlanItem[]; total: number }>>(
      `/api/v1/finance-ar/payment-plans/from-contract/${contractId}`, data
    ),

  cancelPaymentPlan: (id: string) =>
    request.post<ApiResponse<null>>(`/api/v1/finance-ar/payment-plans/${id}/cancel`),

  // ---- 回款记录 ----
  listPaymentRecords: (params: PageParams & { contract_id?: string }) =>
    request.get<ApiResponse<PageData<PaymentRecord>>>('/api/v1/finance-ar/payment-records', { params }),

  getUnmatchedRecords: () =>
    request.get<ApiResponse<PaymentRecord[]>>('/api/v1/finance-ar/payment-records/unmatched'),

  getPaymentRecord: (id: string) =>
    request.get<ApiResponse<PaymentRecord & { matches: PaymentMatch[] }>>(`/api/v1/finance-ar/payment-records/${id}`),

  createPaymentRecord: (data: Partial<PaymentRecord>) =>
    request.post<ApiResponse<PaymentRecord>>('/api/v1/finance-ar/payment-records', data),

  reversePaymentRecord: (id: string) =>
    request.post<ApiResponse<null>>(`/api/v1/finance-ar/payment-records/${id}/reverse`),

  // ---- 回款核销 ----
  listPaymentMatches: (params: PageParams) =>
    request.get<ApiResponse<PageData<PaymentMatch>>>('/api/v1/finance-ar/payment-matches', { params }),

  createPaymentMatch: (data: { record_id: string; items: MatchRequestItem[]; remark?: string }) =>
    request.post<ApiResponse<{ match_ids: string[]; matched_amount: number }>>('/api/v1/finance-ar/payment-matches', data),

  deletePaymentMatch: (id: string) =>
    request.delete<ApiResponse<null>>(`/api/v1/finance-ar/payment-matches/${id}`),

  // ---- 逾期规则 ----
  listOverdueRules: () =>
    request.get<ApiResponse<PaymentOverdueRule[]>>('/api/v1/finance-ar/overdue-rules'),

  createOverdueRule: (data: Partial<PaymentOverdueRule>) =>
    request.post<ApiResponse<PaymentOverdueRule>>('/api/v1/finance-ar/overdue-rules', data),

  updateOverdueRule: (id: string, data: Partial<PaymentOverdueRule>) =>
    request.put<ApiResponse<null>>(`/api/v1/finance-ar/overdue-rules/${id}`, data),

  // ---- 预警 ----
  getUpcomingAlerts: () =>
    request.get<ApiResponse<{ upcoming: PaymentAlert[]; overdue: PaymentAlert[]; total: number }>>('/api/v1/finance-ar/alerts/upcoming'),

  // ---- 账龄分析 ----
  getAgingByCustomer: () =>
    request.get<ApiResponse<AgingCustomerBucket[]>>('/api/v1/finance-ar/aging/by-customer'),

  getAgingByBucket: () =>
    request.get<ApiResponse<AgingBucketSummary>>('/api/v1/finance-ar/aging/by-bucket'),

  getAgingSnapshots: () =>
    request.get<ApiResponse<AgingSnapshot[]>>('/api/v1/finance-ar/aging-snapshots'),

  snapshotNow: () =>
    request.post<ApiResponse<{ snapshot_date: string; customer_count: number }>>('/api/v1/finance-ar/aging/snapshot-now'),
};

export default financeArService;
