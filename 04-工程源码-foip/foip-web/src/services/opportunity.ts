import request from './request';
import type { ApiResponse, PageData } from '@/types/api';
import type {
  Opportunity,
  OpportunityCreateRequest,
  OpportunityUpdateRequest,
  OpportunityFollow,
  OpportunityFollowCreateRequest,
  OpportunityStage,
} from '@/types/opportunity';

export interface OpportunityListParams {
  page: number;
  page_size: number;
  pool_type?: 'public' | 'private';
  stage_code?: string;
  keyword?: string;
}

const opportunityService = {
  /** List opportunities with pool filter */
  list: (params: OpportunityListParams) =>
    request.get<ApiResponse<PageData<Opportunity>>>('/api/v1/sales/opportunities', { params }),

  /** Get single opportunity by ID */
  getById: (id: string) =>
    request.get<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}`),

  /** Create a new opportunity */
  create: (data: OpportunityCreateRequest) =>
    request.post<ApiResponse<Opportunity>>('/api/v1/sales/opportunities', data),

  /** Update an opportunity */
  update: (id: string, data: OpportunityUpdateRequest) =>
    request.put<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}`, data),

  /** Claim an opportunity from public pool */
  claim: (id: string) =>
    request.post<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}/claim`),

  /** Release an opportunity back to public pool */
  release: (id: string) =>
    request.post<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}/release`),

  /** Reassign an opportunity to another user */
  reassign: (id: string, userId: string) =>
    request.post<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}/reassign`, { user_id: userId }),

  /** Update opportunity stage */
  updateStage: (id: string, stageCode: string) =>
    request.put<ApiResponse<Opportunity>>(`/api/v1/sales/opportunities/${id}/stage`, { stage_code: stageCode }),

  /** List follow records for an opportunity */
  listFollows: (id: string) =>
    request.get<ApiResponse<OpportunityFollow[]>>(`/api/v1/sales/opportunities/${id}/follows`),

  /** Add a follow record */
  addFollow: (id: string, data: OpportunityFollowCreateRequest) =>
    request.post<ApiResponse<OpportunityFollow>>(`/api/v1/sales/opportunities/${id}/follows`, data),

  /** List all stages */
  listStages: () =>
    request.get<ApiResponse<OpportunityStage[]>>('/api/v1/sales/opportunity-stages'),

  /** Get public pool count */
  publicCount: () =>
    request.get<ApiResponse<{ count: number }>>('/api/v1/sales/opportunities/public-count'),

  /** Auto-reclaim overdue opportunities */
  autoReclaim: () =>
    request.post<ApiResponse<{ reclaimed: number }>>('/api/v1/sales/opportunities/auto-reclaim'),
};

export default opportunityService;
