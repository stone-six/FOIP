import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Employee, Rate, Organization } from '@/types/user';

const hrService = {
  /** Employees */
  listEmployees: (params: PageParams & { keyword?: string; status?: string }) =>
    request.get<ApiResponse<PageData<Employee>>>('/api/v1/hr/employees', { params }),
  getEmployee: (id: number) =>
    request.get<ApiResponse<Employee>>(`/api/v1/hr/employees/${id}`),
  createEmployee: (data: Partial<Employee>) =>
    request.post<ApiResponse<Employee>>('/api/v1/hr/employees', data),
  updateEmployee: (id: number, data: Partial<Employee>) =>
    request.put<ApiResponse<Employee>>(`/api/v1/hr/employees/${id}`, data),
  deleteEmployee: (id: number | string) =>
    request.delete<ApiResponse<void>>(`/api/v1/hr/employees/${id}`),

  /** Organizations */
  listOrganizations: (params?: { parent_id?: number }) =>
    request.get<ApiResponse<Organization[]>>('/api/v1/hr/organizations', { params }),
  createOrganization: (data: Partial<Organization>) =>
    request.post<ApiResponse<Organization>>('/api/v1/hr/organizations', data),
  updateOrganization: (id: number, data: Partial<Organization>) =>
    request.put<ApiResponse<Organization>>(`/api/v1/hr/organizations/${id}`, data),

  /** Rates */
  listRates: (employeeId: number) =>
    request.get<ApiResponse<Rate[]>>(`/api/v1/hr/employees/${employeeId}/rates`),
  createRate: (data: Partial<Rate>) =>
    request.post<ApiResponse<Rate>>('/api/v1/hr/rates', data),
};

export default hrService;
