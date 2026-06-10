import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Contract, ContractCreateRequest } from '@/types/contract';

const contractService = {
  list: (params: PageParams & { status?: string; customer_id?: number }) =>
    request.get<ApiResponse<PageData<Contract>>>('/api/v1/sales/contracts', { params }),

  getById: (id: number) =>
    request.get<ApiResponse<Contract>>(`/api/v1/sales/contracts/${id}`),

  create: (data: ContractCreateRequest) =>
    request.post<ApiResponse<Contract>>('/api/v1/sales/contracts', data),

  update: (id: number, data: Partial<ContractCreateRequest>) =>
    request.put<ApiResponse<Contract>>(`/api/v1/sales/contracts/${id}`, data),

  delete: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/sales/contracts/${id}`),

  /** Submit contract for approval */
  submit: (id: number) =>
    request.post<ApiResponse<Contract>>(`/api/v1/sales/contracts/${id}/submit`),

  /** Sign contract and auto-create project */
  sign: (id: number, data: { biz_type?: string; manager_id: number; signed_at?: string }) =>
    request.post<ApiResponse<{ contract: Contract; project: unknown }>>(`/api/v1/sales/contracts/${id}/sign`, data),
};

export default contractService;
