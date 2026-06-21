import { lazy } from 'react';
import type { RouteObject } from 'react-router-dom';

/**
 * Route configuration organized by the seven business modules.
 * All page components use React.lazy for code splitting.
 */
const routes: RouteObject[] = [
  // Public
  {
    path: '/login',
    Component: lazy(() => import('@/pages/login/LoginPage')),
  },
  // Dashboard
  {
    path: '/dashboard',
    Component: lazy(() => import('@/pages/dashboard/DashboardPage')),
  },
  // Sales management
  {
    path: '/sales/customers',
    Component: lazy(() => import('@/pages/sales/customer/CustomerList')),
  },
  {
    path: '/sales/opportunities',
    Component: lazy(() => import('@/pages/sales/opportunity/OpportunityList')),
  },
  {
    path: '/sales/quotations',
    Component: lazy(() => import('@/pages/sales/quotation/QuotationList')),
  },
  {
    path: '/sales/contracts',
    Component: lazy(() => import('@/pages/sales/contract/ContractList')),
  },
  // Bidding 招投标
  {
    path: '/sales/tenders',
    Component: lazy(() => import('@/pages/sales/tender/TenderList')),
  },
  // Project management
  {
    path: '/project/initiations',
    Component: lazy(() => import('@/pages/project/initiation/InitiationList')),
  },
  {
    path: '/project/initiations/:id',
    Component: lazy(() => import('@/pages/project/initiation/ProjectDetail')),
  },
  {
    path: '/project/wbs/:id',
    Component: lazy(() => import('@/pages/project/wbs/WBSTree')),
  },
  {
    path: '/project/timesheets',
    Component: lazy(() => import('@/pages/project/timesheet/TimesheetEntry')),
  },
  {
    path: '/project/timesheets/approvals',
    Component: lazy(() => import('@/pages/project/timesheet/TimesheetEntry')),
  },
  // Acceptance 验收管理
  {
    path: '/project/acceptances',
    Component: lazy(() => import('@/pages/project/acceptance/AcceptanceList')),
  },
  {
    path: '/project/acceptances/kanban',
    Component: lazy(() => import('@/pages/project/acceptance/AcceptanceKanban')),
  },
  // Finance management
  {
    path: '/finance/expenses',
    Component: lazy(() => import('@/pages/finance/expense/ExpenseList')),
  },
  {
    path: '/finance/revenues',
    Component: lazy(() => import('@/pages/finance/revenue/RevenueList')),
  },
  {
    path: '/finance/vouchers',
    Component: lazy(() => import('@/pages/finance/voucher/VoucherList')),
  },
  {
    path: '/finance/payments',
    Component: lazy(() => import('@/pages/finance/payment/PaymentList')),
  },
  {
    path: '/finance/payments/kanban',
    Component: lazy(() => import('@/pages/finance/payment/PaymentKanban')),
  },
  // OTC 回款管理
  {
    path: '/finance-ar/payment-plans',
    Component: lazy(() => import('@/pages/finance/ar/PaymentPlanList')),
  },
  {
    path: '/finance-ar/payment-records',
    Component: lazy(() => import('@/pages/finance/ar/PaymentRecordList')),
  },
  {
    path: '/finance-ar/payment-matches',
    Component: lazy(() => import('@/pages/finance/ar/PaymentMatchWorkbench')),
  },
  {
    path: '/finance-ar/aging-analysis',
    Component: lazy(() => import('@/pages/finance/ar/AgingAnalysis')),
  },
  // Human resources
  {
    path: '/hr/employees',
    Component: lazy(() => import('@/pages/hr/employee/EmployeeList')),
  },
  {
    path: '/hr/organization',
    Component: lazy(() => import('@/pages/hr/organization/OrgTree')),
  },
  // OA administration
  {
    path: '/oa/announcements',
    Component: lazy(() => import('@/pages/oa/announcement/AnnouncementList')),
  },
  {
    path: '/oa/attendance',
    Component: lazy(() => import('@/pages/oa/attendance/AttendanceRecord')),
  },
  {
    path: '/oa/meeting-rooms',
    Component: lazy(() => import('@/pages/oa/meetingRoom/MeetingRoomList')),
  },
  {
    path: '/oa/assets',
    Component: lazy(() => import('@/pages/oa/asset/AssetList')),
  },
  {
    path: '/oa/seals',
    Component: lazy(() => import('@/pages/oa/seal/SealList')),
  },
  {
    path: '/oa/vehicles',
    Component: lazy(() => import('@/pages/oa/vehicle/VehicleList')),
  },
  {
    path: '/oa/receptions',
    Component: lazy(() => import('@/pages/oa/reception/ReceptionList')),
  },
  // Analysis
  {
    path: '/analysis/dashboard',
    Component: lazy(() => import('@/pages/analysis/dashboard/BusinessDashboard')),
  },
  // System management
  {
    path: '/system/roles',
    Component: lazy(() => import('@/pages/system/role/RoleConfig')),
  },
  {
    path: '/system/approvals',
    Component: lazy(() => import('@/pages/system/approval/ApprovalTemplateList')),
  },
  {
    path: '/system/code-rules',
    Component: lazy(() => import('@/pages/system/codeRule/CodeRuleConfig')),
  },
  {
    path: '/system/business-types',
    Component: lazy(() => import('@/pages/system/config/BusinessTypeConfig')),
  },
  {
    path: '/system/license',
    Component: lazy(() => import('@/pages/system/config/LicenseInfo')),
  },
  {
    path: '/system/erp-config',
    Component: lazy(() => import('@/pages/system/erp/ErpAdapterConfig')),
  },
  {
    path: '/system/notifications',
    Component: lazy(() => import('@/pages/system/notification/NotificationCenter')),
  },
  {
    path: '/system/notification-settings',
    Component: lazy(() => import('@/pages/system/notification/NotificationSettings')),
  },
];

export default routes;
