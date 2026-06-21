import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type {
  Tender, TenderRound, TenderParticipant, TenderDocument, TenderBid,
  TenderEvaluation, TenderResult, EvaluationTemplate,
} from '@/types/bidding';

const biddingService = {
  // ---- 招投标项目 ----
  listTenders: (params: PageParams & { status?: string; type?: string }) =>
    request.get<ApiResponse<PageData<Tender>>>('/api/v1/sales/tenders', { params }),

  getTender: (id: string) =>
    request.get<ApiResponse<Tender & { rounds: TenderRound[]; participants: TenderParticipant[]; bids: TenderBid[] }>>(
      `/api/v1/sales/tenders/${id}`
    ),

  createTender: (data: Partial<Tender>) =>
    request.post<ApiResponse<Tender>>('/api/v1/sales/tenders', data),

  updateTender: (id: string, data: Partial<Tender>) =>
    request.put<ApiResponse<null>>(`/api/v1/sales/tenders/${id}`, data),

  updateTenderStatus: (id: string, status: string) =>
    request.post<ApiResponse<null>>(`/api/v1/sales/tenders/${id}/status`, { status }),

  // ---- 标段/轮次 ----
  listRounds: (tenderId: string) =>
    request.get<ApiResponse<TenderRound[]>>(`/api/v1/sales/tenders/${tenderId}/rounds`),

  addRound: (tenderId: string, data: Partial<TenderRound>) =>
    request.post<ApiResponse<TenderRound>>(`/api/v1/sales/tenders/${tenderId}/rounds`, data),

  // ---- 参与方 ----
  listParticipants: (tenderId: string) =>
    request.get<ApiResponse<TenderParticipant[]>>(`/api/v1/sales/tenders/${tenderId}/participants`),

  addParticipant: (tenderId: string, data: Partial<TenderParticipant>) =>
    request.post<ApiResponse<TenderParticipant>>(`/api/v1/sales/tenders/${tenderId}/participants`, data),

  // ---- 文档 ----
  listDocuments: (tenderId: string) =>
    request.get<ApiResponse<TenderDocument[]>>(`/api/v1/sales/tenders/${tenderId}/documents`),

  uploadDocument: (tenderId: string, data: Partial<TenderDocument>) =>
    request.post<ApiResponse<TenderDocument>>(`/api/v1/sales/tenders/${tenderId}/documents`, data),

  // ---- 投标 ----
  submitBid: (tenderId: string, data: Partial<TenderBid>) =>
    request.post<ApiResponse<TenderBid>>(`/api/v1/sales/tenders/${tenderId}/bids`, data),

  // ---- 开标/评标 ----
  openTender: (tenderId: string) =>
    request.post<ApiResponse<null>>(`/api/v1/sales/tenders/${tenderId}/opening`),

  addEvaluation: (tenderId: string, data: Partial<TenderEvaluation>) =>
    request.post<ApiResponse<TenderEvaluation>>(`/api/v1/sales/tenders/${tenderId}/evaluations`, data),

  // ---- 中标结果 ----
  publishResult: (tenderId: string, data: Partial<TenderResult>) =>
    request.post<ApiResponse<TenderResult>>(`/api/v1/sales/tenders/${tenderId}/result`, data),

  // ---- 跨模块 ----
  convertToContract: (tenderId: string, data: { winner_bid_id: string; auto_create_project?: boolean }) =>
    request.post<ApiResponse<{ contract_id: string; contract_code: string; project_id: string | null }>>(
      `/api/v1/sales/tenders/${tenderId}/to-contract`, data
    ),

  convertToOpportunity: (tenderId: string) =>
    request.post<ApiResponse<{ opportunity_id: string; opportunity_code: string }>>(
      `/api/v1/sales/tenders/${tenderId}/to-opportunity`
    ),

  // ---- 评分模板 ----
  listEvalTemplates: () =>
    request.get<ApiResponse<EvaluationTemplate[]>>('/api/v1/sales/evaluation-templates'),

  createEvalTemplate: (data: Partial<EvaluationTemplate>) =>
    request.post<ApiResponse<EvaluationTemplate>>('/api/v1/sales/evaluation-templates', data),
};

export default biddingService;
