import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Expense, ExpenseApproval, CostRecord, RevenueRecord, Voucher, Payment } from '@/types/finance';

const financeService = {
  /** Expenses */
  listExpenses: (params: PageParams & { status?: string; user_id?: number; type?: string; start_date?: string; end_date?: string }) =>
    request.get<ApiResponse<PageData<Expense>>>('/api/v1/finance/expenses', { params }),
  getExpense: (id: number) =>
    request.get<ApiResponse<Expense>>(`/api/v1/finance/expenses/${id}`),
  createExpense: (data: Partial<Expense>) =>
    request.post<ApiResponse<Expense>>('/api/v1/finance/expenses', data),
  updateExpense: (id: number, data: Partial<Expense>) =>
    request.put<ApiResponse<Expense>>(`/api/v1/finance/expenses/${id}`, data),
  deleteExpense: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/finance/expenses/${id}`),
  submitExpense: (id: number) =>
    request.post<ApiResponse<Expense>>(`/api/v1/finance/expenses/${id}/submit`),
  revokeExpense: (id: number) =>
    request.post<ApiResponse<Expense>>(`/api/v1/finance/expenses/${id}/revoke`),
  resubmitExpense: (id: number) =>
    request.post<ApiResponse<Expense>>(`/api/v1/finance/expenses/${id}/resubmit`),

  /** Approval */
  listApprovals: (params: PageParams & { status?: string }) =>
    request.get<ApiResponse<PageData<Expense>>>('/api/v1/finance/approvals', { params }),
  getExpenseApprovals: (expenseId: number) =>
    request.get<ApiResponse<ExpenseApproval[]>>(`/api/v1/finance/expenses/${expenseId}/approvals`),
  approveExpense: (expenseId: number, data: { comment?: string }) =>
    request.post<ApiResponse<Expense>>(`/api/v1/finance/expenses/${expenseId}/approve`, data),
  rejectExpense: (expenseId: number, data: { comment: string }) =>
    request.post<ApiResponse<Expense>>(`/api/v1/finance/expenses/${expenseId}/reject`, data),

  /** Invoice upload */
  uploadInvoice: (expenseId: number, formData: FormData) =>
    request.post<ApiResponse<string[]>>(`/api/v1/finance/expenses/${expenseId}/invoices`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  /** Costs */
  listCosts: (params: PageParams & { project_id?: number }) =>
    request.get<ApiResponse<PageData<CostRecord>>>('/api/v1/finance/costs', { params }),
  createCost: (data: Partial<CostRecord>) =>
    request.post<ApiResponse<CostRecord>>('/api/v1/finance/costs', data),
  getCostSummary: (params: { project_id?: number; dimension?: string; start_date?: string; end_date?: string }) =>
    request.get<ApiResponse<Record<string, number>>>('/api/v1/finance/costs/summary', { params }),
  aggregateCosts: (data: { project_id?: number; start_date?: string; end_date?: string }) =>
    request.post<ApiResponse<Record<string, number>>>('/api/v1/finance/costs/aggregate', data),

  /** Revenue */
  listRevenues: (params: PageParams & { contract_id?: number }) =>
    request.get<ApiResponse<PageData<RevenueRecord>>>('/api/v1/finance/revenues', { params }),
  createRevenue: (data: Partial<RevenueRecord>) =>
    request.post<ApiResponse<RevenueRecord>>('/api/v1/finance/revenues', data),

  /** Vouchers */
  listVouchers: (params: PageParams & { period?: string; status?: string }) =>
    request.get<ApiResponse<PageData<Voucher>>>('/api/v1/finance/vouchers', { params }),
  getVoucher: (id: number) =>
    request.get<ApiResponse<Voucher>>(`/api/v1/finance/vouchers/${id}`),
  generateVouchers: (data: { period: string; source_type?: string }) =>
    request.post<ApiResponse<Voucher[]>>('/api/v1/finance/vouchers/generate', data),
  pushVoucher: (id: number) =>
    request.post<ApiResponse<null>>(`/api/v1/finance/vouchers/${id}/push`),

  /** Payments */
  listPayments: (params: PageParams & { contract_id?: number }) =>
    request.get<ApiResponse<PageData<Payment>>>('/api/v1/finance/payments', { params }),
  createPayment: (data: Partial<Payment>) =>
    request.post<ApiResponse<Payment>>('/api/v1/finance/payments', data),
  getPayment: (id: number) =>
    request.get<ApiResponse<Payment>>(`/api/v1/finance/payments/${id}`),
  updatePayment: (id: number, data: Partial<Payment>) =>
    request.put<ApiResponse<Payment>>(`/api/v1/finance/payments/${id}`, data),
  deletePayment: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/finance/payments/${id}`),
  getPaymentKanban: () =>
    request.get<ApiResponse<{ total: number; pending: number; overdue: number; confirmed: number }>>('/api/v1/finance/payments/kanban'),
  listDuePayments: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Payment>>>('/api/v1/finance/payments/due', { params }),
  listOverduePayments: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Payment>>>('/api/v1/finance/payments/overdue', { params }),
  getPaymentAging: (params?: { dimension?: string }) =>
    request.get<ApiResponse<Record<string, unknown>>>('/api/v1/finance/payments/aging', { params }),
  confirmPayment: (id: number) =>
    request.put<ApiResponse<Payment>>(`/api/v1/finance/payments/${id}/confirm`),

  /** Voucher */
  createVoucher: (data: Record<string, unknown>) =>
    request.post<ApiResponse<Voucher>>('/api/v1/finance/vouchers', data),
};

export default financeService;
