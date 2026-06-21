import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type { Project, WBS, Task, Timesheet, Milestone } from '@/types/project';

const projectService = {
  /** Project CRUD */
  list: (params: PageParams & { status?: string; manager_id?: number }) =>
    request.get<ApiResponse<PageData<Project>>>('/api/v1/project/projects', { params }),

  getById: (id: number) =>
    request.get<ApiResponse<Project>>(`/api/v1/project/projects/${id}`),

  create: (data: Partial<Project>) =>
    request.post<ApiResponse<Project>>('/api/v1/project/projects', data),

  update: (id: number, data: Partial<Project>) =>
    request.put<ApiResponse<Project>>(`/api/v1/project/projects/${id}`, data),

  submit: (id: number) =>
    request.post<ApiResponse<Project>>(`/api/v1/project/projects/${id}/submit`),

  /** WBS */
  listWBS: (projectId: number) =>
    request.get<ApiResponse<WBS[]>>(`/api/v1/project/projects/${projectId}/wbs`),

  createWBS: (projectId: number, data: Partial<WBS>) =>
    request.post<ApiResponse<WBS>>(`/api/v1/project/projects/${projectId}/wbs`, data),

  updateWBS: (id: number, data: Partial<WBS>) =>
    request.put<ApiResponse<WBS>>(`/api/v1/project/wbs/${id}`, data),

  deleteWBS: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/project/wbs/${id}`),

  /** Tasks */
  listTasks: (wbsId: number, params?: PageParams & { status?: string }) =>
    request.get<ApiResponse<PageData<Task>>>(`/api/v1/project/wbs/${wbsId}/tasks`, { params }),

  listTasksByProject: (projectId: number, params?: PageParams & { status?: string }) =>
    request.get<ApiResponse<PageData<Task>>>(`/api/v1/project/projects/${projectId}/tasks`, { params }),

  getTask: (id: number) =>
    request.get<ApiResponse<Task>>(`/api/v1/project/tasks/${id}`),

  createTask: (wbsId: number, data: Partial<Task>) =>
    request.post<ApiResponse<Task>>(`/api/v1/project/wbs/${wbsId}/tasks`, data),

  updateTask: (id: number, data: Partial<Task>) =>
    request.put<ApiResponse<Task>>(`/api/v1/project/tasks/${id}`, data),

  updateTaskStatus: (id: number, status: string) =>
    request.put<ApiResponse<Task>>(`/api/v1/project/tasks/${id}/status`, { status }),

  /** Timesheets */
  listTimesheets: (params: PageParams & { status?: string }) =>
    request.get<ApiResponse<PageData<Timesheet>>>('/api/v1/project/timesheets', { params }),

  createTimesheet: (data: Partial<Timesheet>) =>
    request.post<ApiResponse<Timesheet>>('/api/v1/project/timesheets', data),

  submitTimesheet: (id: number) =>
    request.post<ApiResponse<Timesheet>>(`/api/v1/project/timesheets/${id}/submit`),

  /** Batch submit timesheets */
  batchSubmitTimesheet: (ids: number[]) =>
    request.post<ApiResponse<null>>('/api/v1/project/timesheets/submit', { ids }),

  /** Delete timesheet */
  deleteTimesheet: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/project/timesheets/${id}`),

  listApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Timesheet>>>('/api/v1/project/timesheets/approvals', { params }),

  approveTimesheet: (id: number, comment?: string) =>
    request.post<ApiResponse<Timesheet>>(`/api/v1/project/timesheets/${id}/approve`, { comment }),

  rejectTimesheet: (id: number, comment: string) =>
    request.post<ApiResponse<Timesheet>>(`/api/v1/project/timesheets/${id}/reject`, { comment }),

  /** Milestones */
  listMilestones: (projectId: number) =>
    request.get<ApiResponse<Milestone[]>>(`/api/v1/project/projects/${projectId}/milestones`),

  createMilestone: (projectId: number, data: Partial<Milestone>) =>
    request.post<ApiResponse<Milestone>>(`/api/v1/project/projects/${projectId}/milestones`, data),

  updateMilestone: (id: number, data: Partial<Milestone>) =>
    request.put<ApiResponse<Milestone>>(`/api/v1/project/milestones/${id}`, data),

  acceptMilestone: (id: number, data?: { actual_date?: string; comment?: string }) =>
    request.put<ApiResponse<Milestone>>(`/api/v1/project/milestones/${id}/accept`, data || {}),

  /** Update project status */
  updateProjectStatus: (id: number, status: string) =>
    request.put<ApiResponse<Project>>(`/api/v1/project/projects/${id}/status`, { status }),
};

export default projectService;
