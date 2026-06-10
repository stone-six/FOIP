/** Common enumerations and constant types */

/** Gender */
export type Gender = 'male' | 'female' | 'unknown';

/** Generic status */
export type Status = 'active' | 'inactive' | 'deleted';

/** Approval status */
export type ApprovalStatus =
  | 'draft'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'recalled';

/** Sort order */
export type SortOrder = 'asc' | 'desc';

/** Business type for approval templates */
export type BizType =
  | 'contract'
  | 'project'
  | 'quotation'
  | 'expense'
  | 'timesheet'
  | 'leave'
  | 'overtime'
  | 'business_trip'
  | 'meeting_booking'
  | 'asset_borrow'
  | 'seal_borrow'
  | 'vehicle_dispatch'
  | 'reception';

/** Leave type */
export type LeaveType =
  | 'annual'
  | 'sick'
  | 'personal'
  | 'marriage'
  | 'maternity'
  | 'paternity'
  | 'bereavement'
  | 'other';

/** Announcement type */
export type AnnouncementType = 'notice' | 'policy' | 'activity' | 'emergency';

/** Asset category */
export type AssetCategory = 'electronics' | 'furniture' | 'vehicle' | 'equipment' | 'other';

/** Seal type */
export type SealType = 'company_seal' | 'contract_seal' | 'finance_seal' | 'legal_seal' | 'certificate';

/** Vehicle type */
export type VehicleType = 'sedan' | 'suv' | 'mpv' | 'bus' | 'truck';

/** ERP type */
export type ErpType = 'yonyou_nc' | 'yonyou_u8c' | 'kingdee_cloud' | 'sap_s4';

/** Cost type */
export type CostType = 'labor' | 'expense' | 'material' | 'outsource' | 'other';

/** Contract type */
export type ContractType = 'sales' | 'procurement' | 'service' | 'framework';

/** Currency */
export type Currency = 'CNY' | 'USD' | 'EUR' | 'JPY' | 'GBP';

/** Option item for select components */
export interface OptionItem {
  label: string;
  value: string | number;
  disabled?: boolean;
  children?: OptionItem[];
}

/** Key-value pair */
export interface KeyValuePair {
  key: string;
  value: string;
}
