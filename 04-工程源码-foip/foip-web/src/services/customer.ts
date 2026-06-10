import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Customer, CustomerCreateRequest, CustomerUpdateRequest, Contact } from '@/types/customer';

const customerService = {
  list: (params: PageParams & { keyword?: string; industry?: string; status?: string }) =>
    request.get<ApiResponse<PageData<Customer>>>('/api/v1/sales/customers', { params }),

  getById: (id: number) =>
    request.get<ApiResponse<Customer>>(`/api/v1/sales/customers/${id}`),

  create: (data: CustomerCreateRequest) =>
    request.post<ApiResponse<Customer>>('/api/v1/sales/customers', data),

  update: (id: number, data: CustomerUpdateRequest) =>
    request.put<ApiResponse<Customer>>(`/api/v1/sales/customers/${id}`, data),

  delete: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/sales/customers/${id}`),

  /** Contacts */
  listContacts: (customerId: number, params?: PageParams) =>
    request.get<ApiResponse<PageData<Contact>>>(`/api/v1/sales/customers/${customerId}/contacts`, { params }),

  createContact: (customerId: number, data: Partial<Contact>) =>
    request.post<ApiResponse<Contact>>(`/api/v1/sales/customers/${customerId}/contacts`, data),
};

export default customerService;
