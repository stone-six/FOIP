/** Customer and Contact types */

export interface Customer {
  id: number;
  tenant_id: number;
  code: string;
  name: string;
  industry: string;
  region: string;
  level: 'vip' | 'gold' | 'normal';
  status: 'active' | 'inactive';
  source: string;
  owner_id: number | null;
  address: string;
  tax_id: string;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: number;
  tenant_id: number;
  customer_id: number;
  name: string;
  title: string;
  phone: string;
  email: string;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerCreateRequest {
  name: string;
  industry?: string;
  region?: string;
  level?: string;
  source?: string;
  address?: string;
  tax_id?: string;
}

export interface CustomerUpdateRequest extends Partial<CustomerCreateRequest> {
  status?: string;
}
