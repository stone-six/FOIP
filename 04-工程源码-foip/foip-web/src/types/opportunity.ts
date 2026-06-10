/** Opportunity types for CRM pool (公海/私海) support */

export interface Opportunity {
  id: string;
  code: string;
  name: string;
  customer_name?: string;
  contact_name?: string;
  contact_phone?: string;
  expected_amount: number;
  expected_close_date: string;
  stage_code: string;
  stage_name?: string;
  probability?: number;
  source: string;
  type: string;
  pool_type: 'public' | 'private';
  owner_id?: string;
  owner_name?: string;
  claimed_at?: string;
  last_follow_at?: string;
  follow_count: number;
  lost_reason?: string;
  created_at: string;
}

export interface OpportunityFollow {
  id: string;
  opportunity_id: string;
  user_id: string;
  content: string;
  follow_type: 'note' | 'call' | 'meeting' | 'email';
  next_follow_date?: string;
  created_at: string;
}

export interface OpportunityStage {
  id: string;
  name: string;
  code: string;
  probability: number;
  sort_order: number;
  is_end: number;
}

export interface OpportunityCreateRequest {
  name: string;
  customer_name?: string;
  contact_name?: string;
  contact_phone?: string;
  expected_amount?: number;
  expected_close_date?: string;
  source?: string;
  type?: string;
  stage_code?: string;
  remark?: string;
}

export interface OpportunityUpdateRequest extends Partial<OpportunityCreateRequest> {
  lost_reason?: string;
}

export interface OpportunityFollowCreateRequest {
  content: string;
  follow_type: 'note' | 'call' | 'meeting' | 'email';
  next_follow_date?: string;
}
