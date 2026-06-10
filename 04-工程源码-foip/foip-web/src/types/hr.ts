/** HR types: Employee, Rate */

export interface Employee {
  id: number;
  tenant_id: number;
  user_id: number | null;
  org_id: number | null;
  position: string;
  rate_standard: number; // in cents per hour
  rate_overtime: number; // in cents per hour
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export interface Rate {
  id: number;
  tenant_id: number;
  employee_id: number;
  rate_type: 'hourly' | 'daily' | 'monthly';
  amount: number; // in cents
  effective_from: string;
  effective_to: string | null;
  created_at: string;
  updated_at: string;
}
