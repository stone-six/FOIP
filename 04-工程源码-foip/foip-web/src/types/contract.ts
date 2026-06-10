/** Contract types */

export type ContractStatus = 'draft' | 'active' | 'completed' | 'terminated';

export interface Contract {
  id: number;
  tenant_id: number;
  opportunity_id: number | null;
  quotation_id: number | null;
  customer_id: number;
  code: string;
  name: string;
  total_amount: number; // in cents
  signed_at: string | null;
  start_date: string | null;
  end_date: string | null;
  status: ContractStatus;
  owner_id: number;
  created_at: string;
  updated_at: string;
}

export interface ContractCreateRequest {
  customer_id: number;
  name: string;
  total_amount: number;
  quotation_id?: number;
  opportunity_id?: number;
  signed_at?: string;
  start_date?: string;
  end_date?: string;
}
