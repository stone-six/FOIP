/** Project, WBS, Task, Timesheet, and Milestone types */

export type ProjectStatus = 'initiated' | 'in_progress' | 'completed' | 'suspended' | 'cancelled';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent';
export type TimesheetStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type WBSType = 'phase' | 'work_package' | 'task';

export interface Project {
  id: number;
  tenant_id: number;
  contract_id: number | null;
  code: string;
  name: string;
  biz_type: string;
  status: ProjectStatus;
  budget_amount: number; // in cents
  manager_id: number;
  start_date: string | null;
  end_date: string | null;
  priority: string;
  created_at: string;
  updated_at: string;
}

export interface WBS {
  id: number;
  tenant_id: number;
  project_id: number;
  parent_id: number | null;
  code: string;
  name: string;
  wbs_type: WBSType;
  planned_start: string | null;
  planned_end: string | null;
  budget_amount: number;
  sort_order: number;
  status: string;
  children?: WBS[];
}

export interface Task {
  id: number;
  tenant_id: number;
  wbs_id: number;
  project_id: number;
  code: string;
  name: string;
  assignee_id: number | null;
  status: TaskStatus;
  priority: TaskPriority;
  planned_hours: number;
  actual_hours: number;
  start_date: string | null;
  due_date: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Timesheet {
  id: number;
  tenant_id: number;
  user_id: number;
  task_id: number;
  project_id: number;
  date: string;
  hours: number;
  description: string;
  status: TimesheetStatus;
  submitted_at: string | null;
  approved_at: string | null;
  approved_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface Milestone {
  id: number;
  tenant_id: number;
  project_id: number;
  name: string;
  planned_date: string | null;
  actual_date: string | null;
  status: 'pending' | 'completed' | 'delayed';
  acceptance_criteria: string;
  amount: number; // in cents
  sort_order: number;
}
