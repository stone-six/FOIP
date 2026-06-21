import request from './request';
import type { ApiResponse, PageData, PageParams } from '@/types/api';
import type {
  Announcement, Attendance, Leave, Overtime, BusinessTrip,
  MeetingRoom, MeetingBooking, Asset, AssetBorrow, AssetInventory,
  Seal, SealBorrow, Vehicle, VehicleDispatch, Driver, Reception,
} from '@/types/oa';

const oaService = {
  /** Announcements */
  listAnnouncements: (params?: PageParams & { keyword?: string; type?: string }) =>
    request.get<ApiResponse<PageData<Announcement>>>('/api/v1/oa/announcements', { params }),
  getAnnouncement: (id: number) =>
    request.get<ApiResponse<Announcement>>(`/api/v1/oa/announcements/${id}`),
  createAnnouncement: (data: Partial<Announcement>) =>
    request.post<ApiResponse<Announcement>>('/api/v1/oa/announcements', data),
  updateAnnouncement: (id: number, data: Partial<Announcement>) =>
    request.put<ApiResponse<Announcement>>(`/api/v1/oa/announcements/${id}`, data),
  toggleTop: (id: number) =>
    request.put<ApiResponse<Announcement>>(`/api/v1/oa/announcements/${id}/top`),
  revokeAnnouncement: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/oa/announcements/${id}`),
  getAnnouncementReaders: (id: number) =>
    request.get<ApiResponse<{ read_users: number[]; unread_users: number[]; read_count: number; unread_count: number }>>(`/api/v1/oa/announcements/${id}/readers`),

  /** Attendance */
  listAttendance: (params?: PageParams & { start_date?: string; end_date?: string }) =>
    request.get<ApiResponse<PageData<Attendance>>>('/api/v1/oa/attendances', { params }),
  checkIn: () =>
    request.post<ApiResponse<Attendance>>('/api/v1/oa/attendances/check-in'),
  checkOut: () =>
    request.post<ApiResponse<Attendance>>('/api/v1/oa/attendances/check-out'),
  getAttendanceReport: (params?: { start_date?: string; end_date?: string; dept_id?: number; user_id?: number }) =>
    request.get<ApiResponse<Record<string, unknown>>>('/api/v1/oa/attendances/report', { params }),

  /** Leaves */
  listLeaves: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Leave>>>('/api/v1/oa/leaves', { params }),
  createLeave: (data: Partial<Leave>) =>
    request.post<ApiResponse<Leave>>('/api/v1/oa/leaves', data),
  getLeave: (id: number) =>
    request.get<ApiResponse<Leave>>(`/api/v1/oa/leaves/${id}`),
  listLeaveApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Leave>>>('/api/v1/oa/leaves/approvals', { params }),
  approveLeave: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/leaves/${id}/approve`, { comment }),
  rejectLeave: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/leaves/${id}/reject`, { comment }),

  /** Overtime */
  listOvertimes: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Overtime>>>('/api/v1/oa/overtimes', { params }),
  createOvertime: (data: Partial<Overtime>) =>
    request.post<ApiResponse<Overtime>>('/api/v1/oa/overtimes', data),
  listOvertimeApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Overtime>>>('/api/v1/oa/overtimes/approvals', { params }),
  approveOvertime: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/overtimes/${id}/approve`, { comment }),
  rejectOvertime: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/overtimes/${id}/reject`, { comment }),

  /** Business Trips */
  listBusinessTrips: (params?: PageParams) =>
    request.get<ApiResponse<PageData<BusinessTrip>>>('/api/v1/oa/business-trips', { params }),
  createBusinessTrip: (data: Partial<BusinessTrip>) =>
    request.post<ApiResponse<BusinessTrip>>('/api/v1/oa/business-trips', data),
  listTripApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<BusinessTrip>>>('/api/v1/oa/business-trips/approvals', { params }),
  approveTrip: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/business-trips/${id}/approve`, { comment }),
  rejectTrip: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/business-trips/${id}/reject`, { comment }),

  /** Meeting Rooms */
  listMeetingRooms: (params?: PageParams) =>
    request.get<ApiResponse<PageData<MeetingRoom>>>('/api/v1/oa/meeting-rooms', { params }),
  createMeetingRoom: (data: Partial<MeetingRoom>) =>
    request.post<ApiResponse<MeetingRoom>>('/api/v1/oa/meeting-rooms', data),
  updateMeetingRoom: (id: number, data: Partial<MeetingRoom>) =>
    request.put<ApiResponse<MeetingRoom>>(`/api/v1/oa/meeting-rooms/${id}`, data),
  deleteMeetingRoom: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/oa/meeting-rooms/${id}`),
  getRoomBookings: (roomId: number, params?: PageParams) =>
    request.get<ApiResponse<PageData<MeetingBooking>>>(`/api/v1/oa/meeting-rooms/${roomId}/bookings`, { params }),

  /** Meeting Bookings */
  listBookings: (params?: PageParams) =>
    request.get<ApiResponse<PageData<MeetingBooking>>>('/api/v1/oa/meeting-bookings', { params }),
  createBooking: (data: Partial<MeetingBooking>) =>
    request.post<ApiResponse<MeetingBooking>>('/api/v1/oa/meeting-bookings', data),
  updateBooking: (id: number, data: Partial<MeetingBooking>) =>
    request.put<ApiResponse<MeetingBooking>>(`/api/v1/oa/meeting-bookings/${id}`, data),
  cancelBooking: (id: number) =>
    request.delete<ApiResponse<null>>(`/api/v1/oa/meeting-bookings/${id}`),
  getCalendar: (params?: { start_date?: string; end_date?: string; room_id?: number }) =>
    request.get<ApiResponse<{ bookings: (MeetingBooking & { room_name: string })[] }>>('/api/v1/oa/meeting-bookings/calendar', { params }),
  checkConflict: (data: { room_id: number; date: string; start_time: string; end_time: string }) =>
    request.post<ApiResponse<{ has_conflict: boolean }>>('/api/v1/oa/meeting-bookings/check-conflict', data),

  /** Assets */
  listAssets: (params?: PageParams & { category?: string; status?: string; dept_id?: number; keyword?: string }) =>
    request.get<ApiResponse<PageData<Asset>>>('/api/v1/oa/assets', { params }),
  createAsset: (data: Partial<Asset>) =>
    request.post<ApiResponse<Asset>>('/api/v1/oa/assets', data),
  getAsset: (id: number) =>
    request.get<ApiResponse<Asset>>(`/api/v1/oa/assets/${id}`),
  updateAsset: (id: number, data: Partial<Asset>) =>
    request.put<ApiResponse<Asset>>(`/api/v1/oa/assets/${id}`, data),
  updateAssetStatus: (id: number, status: string) =>
    request.put<ApiResponse<null>>(`/api/v1/oa/assets/${id}/status`, { status }),
  borrowAsset: (id: number, data: { borrow_date: string; expected_return_date: string }) =>
    request.post<ApiResponse<AssetBorrow>>(`/api/v1/oa/assets/${id}/borrow`, data),
  returnAsset: (id: number) =>
    request.post<ApiResponse<AssetBorrow>>(`/api/v1/oa/assets/${id}/return`),

  /** Asset Borrows */
  listAssetBorrows: (params?: PageParams) =>
    request.get<ApiResponse<PageData<AssetBorrow>>>('/api/v1/oa/asset-borrows', { params }),

  /** Asset Inventory */
  listInventories: (params?: PageParams) =>
    request.get<ApiResponse<PageData<AssetInventory>>>('/api/v1/oa/asset-inventories', { params }),
  createInventory: (data: Partial<AssetInventory>) =>
    request.post<ApiResponse<AssetInventory>>('/api/v1/oa/asset-inventories', data),

  /** Seals */
  listSeals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Seal>>>('/api/v1/oa/seals', { params }),
  createSeal: (data: Partial<Seal>) =>
    request.post<ApiResponse<Seal>>('/api/v1/oa/seals', data),
  updateSeal: (id: number, data: Partial<Seal>) =>
    request.put<ApiResponse<Seal>>(`/api/v1/oa/seals/${id}`, data),
  borrowSeal: (id: number, data: { borrow_date: string; expected_return_date: string; purpose: string }) =>
    request.post<ApiResponse<SealBorrow>>(`/api/v1/oa/seals/${id}/borrow`, data),
  returnSeal: (id: number) =>
    request.post<ApiResponse<SealBorrow>>(`/api/v1/oa/seals/${id}/return`),
  listSealBorrowApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<SealBorrow>>>('/api/v1/oa/seal-borrows/approvals', { params }),
  approveSealBorrow: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/seal-borrows/${id}/approve`, { comment }),
  rejectSealBorrow: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/seal-borrows/${id}/reject`, { comment }),

  /** Vehicles */
  listVehicles: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Vehicle>>>('/api/v1/oa/vehicles', { params }),
  createVehicle: (data: Partial<Vehicle>) =>
    request.post<ApiResponse<Vehicle>>('/api/v1/oa/vehicles', data),
  updateVehicle: (id: number, data: Partial<Vehicle>) =>
    request.put<ApiResponse<Vehicle>>(`/api/v1/oa/vehicles/${id}`, data),

  /** Drivers */
  listDrivers: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Driver>>>('/api/v1/oa/drivers', { params }),
  createDriver: (data: Partial<Driver>) =>
    request.post<ApiResponse<Driver>>('/api/v1/oa/drivers', data),
  getDriverSchedule: (id: number, params?: { start_date?: string; end_date?: string }) =>
    request.get<ApiResponse<Array<Record<string, unknown>>>>(`/api/v1/oa/drivers/${id}/schedule`, { params }),

  /** Vehicle Dispatches */
  listDispatches: (params?: PageParams) =>
    request.get<ApiResponse<PageData<VehicleDispatch>>>('/api/v1/oa/vehicle-dispatches', { params }),
  createDispatch: (data: Partial<VehicleDispatch>) =>
    request.post<ApiResponse<VehicleDispatch>>('/api/v1/oa/vehicle-dispatches', data),
  listDispatchApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<VehicleDispatch>>>('/api/v1/oa/vehicle-dispatches/approvals', { params }),
  approveDispatch: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/vehicle-dispatches/${id}/approve`, { comment }),
  rejectDispatch: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/vehicle-dispatches/${id}/reject`, { comment }),
  updateMileage: (id: number, mileage: number) =>
    request.put<ApiResponse<VehicleDispatch>>(`/api/v1/oa/vehicle-dispatches/${id}/mileage`, { mileage }),

  /** Receptions */
  listReceptions: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Reception>>>('/api/v1/oa/receptions', { params }),
  createReception: (data: Partial<Reception> & { resources?: Array<{ resource_type: string; resource_id: number }> }) =>
    request.post<ApiResponse<Reception>>('/api/v1/oa/receptions', data),
  getReception: (id: number) =>
    request.get<ApiResponse<Reception & { resources: Array<Record<string, unknown>> }>>(`/api/v1/oa/receptions/${id}`),
  listReceptionApprovals: (params?: PageParams) =>
    request.get<ApiResponse<PageData<Reception>>>('/api/v1/oa/receptions/approvals', { params }),
  approveReception: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/receptions/${id}/approve`, { comment }),
  rejectReception: (id: number, comment?: string) =>
    request.post<ApiResponse<null>>(`/api/v1/oa/receptions/${id}/reject`, { comment }),
};

export default oaService;
