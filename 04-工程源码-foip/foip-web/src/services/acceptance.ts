/** FOIP 验收管理 API 服务 */
import request from './request';
import type {
  Acceptance,
  AcceptanceCriterionTpl,
  AcceptanceFollowup,
} from '@/types/acceptance';

const BASE = '/api/v1/acceptance';

const acceptanceService = {
  // ===== 验收单 =====

  /** 验收单列表 */
  list(params?: Record<string, unknown>) {
    return request.get<{ code: number; data: { list: Acceptance[]; total: number } }>(
      `${BASE}/acceptances`,
      { params }
    );
  },

  /** 验收单详情 */
  detail(id: string) {
    return request.get<{ code: number; data: Acceptance }>(
      `${BASE}/acceptances/${id}`
    );
  },

  /** 创建验收单 */
  create(data: Partial<Acceptance> & { items?: Record<string, unknown>[] }) {
    return request.post<{ code: number; data: Acceptance; message: string }>(
      `${BASE}/acceptances`,
      data
    );
  },

  /** 更新验收单 */
  update(id: string, data: Partial<Acceptance>) {
    return request.put<{ code: number; data: Acceptance; message: string }>(
      `${BASE}/acceptances/${id}`,
      data
    );
  },

  /** 删除验收单 */
  remove(id: string) {
    return request.delete<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}`
    );
  },

  /** 取消验收单 */
  cancel(id: string, reason?: string) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}/cancel`,
      { reason }
    );
  },

  /** 内部提交 */
  submit(id: string) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}/submit`
    );
  },

  /** 内部审核 */
  review(id: string, data: { action: 'approve' | 'reject'; comment?: string }) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}/review`,
      data
    );
  },

  /** 客户签署 */
  sign(
    id: string,
    data: {
      sign_method?: string;
      signer_name: string;
      signer_contact?: string;
      comment?: string;
      item_values?: { item_id: string; actual_value?: string; score?: number }[];
    }
  ) {
    return request.post<{
      code: number;
      data: {
        acceptance_id: string;
        signature_id: string;
        overall_result: string;
        total_items: number;
        passed_items: number;
        failed_items: number;
        weighted_score: number;
      };
      message: string;
    }>(`${BASE}/acceptances/${id}/sign`, data);
  },

  /** 归档 */
  archive(id: string) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}/archive`
    );
  },

  /** 重新打开 */
  reopen(id: string) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/acceptances/${id}/reopen`
    );
  },

  /** 手动触发尾款开票 */
  triggerFinalInvoice(id: string) {
    return request.post<{
      code: number;
      data: { followup_id: string };
      message: string;
    }>(`${BASE}/acceptances/${id}/trigger-final-invoice`);
  },

  /** 手动触发项目关闭 */
  closeProject(id: string) {
    return request.post<{
      code: number;
      data: { followup_id: string; project_id: string };
      message: string;
    }>(`${BASE}/acceptances/${id}/close-project`);
  },

  /** 从里程碑创建 */
  fromMilestone(milestoneId: string) {
    return request.post<{ code: number; data: Acceptance; message: string }>(
      `${BASE}/from-milestone/${milestoneId}`
    );
  },

  // ===== 验收明细 =====

  /** 添加验收明细 */
  addItem(
    id: string,
    data: {
      name: string;
      item_type?: string;
      expected_value?: string;
      weight?: number;
      is_required?: boolean;
    }
  ) {
    return request.post<{
      code: number;
      data: Record<string, unknown>;
      message: string;
    }>(`${BASE}/acceptances/${id}/items`, data);
  },

  /** 删除验收明细 */
  removeItem(acceptanceId: string, itemId: string) {
    return request.delete<{ code: number; message: string }>(
      `${BASE}/acceptances/${acceptanceId}/items/${itemId}`
    );
  },

  // ===== 验收标准模板 =====

  /** 模板列表 */
  listCriterionTemplates(params?: Record<string, unknown>) {
    return request.get<{
      code: number;
      data: AcceptanceCriterionTpl[];
    }>(`${BASE}/criterion-templates`, { params });
  },

  /** 创建模板 */
  createCriterionTemplate(data: Partial<AcceptanceCriterionTpl>) {
    return request.post<{
      code: number;
      data: AcceptanceCriterionTpl;
      message: string;
    }>(`${BASE}/criterion-templates`, data);
  },

  // ===== 后续动作 =====

  /** 后续动作列表 */
  listFollowups(params?: Record<string, unknown>) {
    return request.get<{
      code: number;
      data: { list: AcceptanceFollowup[]; total: number };
    }>(`${BASE}/followups`, { params });
  },

  /** 重试后续动作 */
  retryFollowup(id: string) {
    return request.post<{
      code: number;
      data: AcceptanceFollowup;
      message: string;
    }>(`${BASE}/followups/${id}/retry`);
  },

  /** 跳过后续动作 */
  skipFollowup(id: string, reason?: string) {
    return request.post<{ code: number; message: string }>(
      `${BASE}/followups/${id}/skip`,
      { reason }
    );
  },
};

export default acceptanceService;
