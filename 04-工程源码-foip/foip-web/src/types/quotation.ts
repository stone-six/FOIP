/** Quotation types */

export type QuotationStatus = 'draft' | 'submitted' | 'approved' | 'rejected';
export type QuotationItemType = 'product' | 'labor' | 'mixed';

export interface Quotation {
  id: number;
  tenant_id: number;
  opportunity_id: number | null;
  customer_id: number;
  code: string;
  total_amount: number; // in cents
  cost_amount: number; // in cents
  gross_margin: number; // in cents
  status: QuotationStatus;
  owner_id: number;
  valid_until: string;
  created_at: string;
  updated_at: string;
  items?: QuotationItem[];
}

export interface QuotationItem {
  id: number;
  tenant_id: number;
  quotation_id: number;
  item_type: QuotationItemType;
  name: string;
  unit_price: number; // in cents
  quantity: number;
  cost_price: number; // in cents
  total_price: number; // in cents
  sort_order: number;
}

export interface QuotationCreateRequest {
  customer_id: number;
  opportunity_id?: number;
  items: QuotationItemInput[];
}

export interface QuotationItemInput {
  item_type: QuotationItemType;
  name: string;
  unit_price: number;
  quantity: number;
  cost_price: number;
}
