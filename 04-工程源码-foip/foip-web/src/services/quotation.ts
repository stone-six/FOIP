import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Quotation, QuotationCreateRequest } from '@/types/quotation';

const quotationService = {
  list: (params: PageParams & { status?: string }) =>
    request.get<ApiResponse<PageData<Quotation>>>('/api/v1/sales/quotations', { params }),

  getById: (id: number) =>
    request.get<ApiResponse<Quotation>>(`/api/v1/sales/quotations/${id}`),

  create: (data: QuotationCreateRequest) =>
    request.post<ApiResponse<Quotation>>('/api/v1/sales/quotations', data),

  update: (id: number, data: Partial<QuotationCreateRequest>) =>
    request.put<ApiResponse<Quotation>>(`/api/v1/sales/quotations/${id}`, data),

  delete: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/sales/quotations/${id}`),

  /** Submit quotation for approval */
  submit: (id: number) =>
    request.post<ApiResponse<Quotation>>(`/api/v1/sales/quotations/${id}/submit`),

  /** Calculate gross margin */
  calculateMargin: (data: QuotationCreateRequest) =>
    request.post<ApiResponse<{ total_amount: number; cost_amount: number; gross_margin: number }>>(
      '/api/v1/sales/quotations/calculate-margin', data,
    ),
};

export default quotationService;
