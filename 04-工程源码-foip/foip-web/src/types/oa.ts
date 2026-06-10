/** OA types: Announcements, Attendance, Meetings, Assets, Seals, Vehicles, Receptions */

export type AnnouncementType = 'notice' | 'policy' | 'activity' | 'emergency';
export type AnnouncementStatus = 'draft' | 'published' | 'revoked';

export interface Announcement {
  id: number;
  tenant_id: number;
  title: string;
  content: string;
  type: AnnouncementType;
  is_top: boolean;
  visible_scope: string;
  publisher_id: number;
  status: AnnouncementStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Attendance {
  id: number;
  tenant_id: number;
  user_id: number;
  date: string;
  check_in: string | null;
  check_out: string | null;
  status: 'normal' | 'late' | 'early' | 'absent';
}

export type LeaveType = 'annual' | 'sick' | 'personal' | 'marriage' | 'maternity' | 'paternity' | 'bereavement';

export interface Leave {
  id: number;
  tenant_id: number;
  user_id: number;
  type: LeaveType;
  start_date: string;
  end_date: string;
  days: number;
  reason: string;
  status: string;
}

export interface Overtime {
  id: number;
  tenant_id: number;
  user_id: number;
  date: string;
  start_time: string;
  end_time: string;
  hours: number;
  reason: string;
  status: string;
}

export interface BusinessTrip {
  id: number;
  tenant_id: number;
  user_id: number;
  destination: string;
  start_date: string;
  end_date: string;
  days: number;
  reason: string;
  status: string;
}

export interface MeetingRoom {
  id: number;
  tenant_id: number;
  name: string;
  location: string;
  capacity: number;
  equipment: string;
  status: 'available' | 'occupied' | 'maintenance';
}

export interface MeetingBooking {
  id: number;
  tenant_id: number;
  room_id: number;
  user_id: number;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  attendees: string;
  status: 'confirmed' | 'cancelled';
}

export type AssetCategory = 'electronics' | 'furniture' | 'vehicle' | 'equipment' | 'other';
export type AssetStatus = 'in_use' | 'idle' | 'scrapped' | 'maintenance';

export interface Asset {
  id: number;
  tenant_id: number;
  code: string;
  name: string;
  category: AssetCategory;
  model: string;
  location: string;
  dept_id: number | null;
  custodian_id: number | null;
  purchase_date: string | null;
  purchase_amount: number;
  status: AssetStatus;
}

export interface AssetBorrow {
  id: number;
  tenant_id: number;
  asset_id: number;
  user_id: number;
  borrow_date: string;
  expected_return_date: string;
  actual_return_date: string | null;
  status: 'borrowed' | 'returned' | 'overdue';
}

export interface AssetInventory {
  id: number;
  tenant_id: number;
  name: string;
  start_date: string;
  end_date: string;
  status: 'pending' | 'in_progress' | 'completed';
}

export type SealType = 'company_seal' | 'contract_seal' | 'finance_seal' | 'legal_seal' | 'certificate';

export interface Seal {
  id: number;
  tenant_id: number;
  name: string;
  type: SealType;
  custodian_id: number | null;
  status: 'available' | 'in_use';
}

export interface SealBorrow {
  id: number;
  tenant_id: number;
  seal_id: number;
  user_id: number;
  borrow_date: string;
  expected_return_date: string;
  actual_return_date: string | null;
  purpose: string;
  status: string;
}

export type VehicleType = 'sedan' | 'suv' | 'mpv' | 'bus' | 'truck';
export type VehicleStatus = 'available' | 'in_use' | 'maintenance';

export interface Vehicle {
  id: number;
  tenant_id: number;
  plate_no: string;
  brand: string;
  model: string;
  seats: number;
  status: VehicleStatus;
}

export interface VehicleDispatch {
  id: number;
  tenant_id: number;
  vehicle_id: number;
  user_id: number;
  destination: string;
  date: string;
  start_time: string;
  end_time: string;
  driver_id: number | null;
  mileage: number;
  status: string;
}

export interface Driver {
  id: number;
  tenant_id: number;
  name: string;
  phone: string;
  license_type: string;
  status: 'available' | 'on_trip' | 'leave';
}

export interface DriverSchedule {
  id: number;
  tenant_id: number;
  driver_id: number;
  vehicle_id: number | null;
  date: string;
  shift: 'day' | 'night';
}

export interface Reception {
  id: number;
  tenant_id: number;
  applicant_id: number;
  visitor_name: string;
  visitor_org: string;
  visitor_count: number;
  date: string;
  purpose: string;
  meeting_room_id: number | null;
  vehicle_id: number | null;
  status: string;
}

export interface ReceptionResource {
  id: number;
  tenant_id: number;
  reception_id: number;
  resource_type: 'room' | 'vehicle' | 'catering';
  resource_id: number;
  status: 'reserved' | 'confirmed' | 'cancelled';
}
