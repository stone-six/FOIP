import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Spin, Result } from 'antd';
import { useAuthStore } from '@/stores/useAuthStore';
import AppLayout from '@/components/layout/AppLayout';
import ErrorBoundary from '@/components/common/ErrorBoundary';

// Lazy-loaded page components
const LoginPage = lazy(() => import('@/pages/login/LoginPage'));

// Placeholder pages for modules — will be replaced in subsequent tasks
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'));

// Sales module placeholders
const SalesCustomers = lazy(() => import('@/pages/sales/customer/CustomerList'));
const SalesOpportunities = lazy(() => import('@/pages/sales/opportunity/OpportunityList'));
const SalesQuotations = lazy(() => import('@/pages/sales/quotation/QuotationList'));
const SalesContracts = lazy(() => import('@/pages/sales/contract/ContractList'));

// Project module placeholders
const ProjectInitiations = lazy(() => import('@/pages/project/initiation/InitiationList'));
const ProjectTimesheets = lazy(() => import('@/pages/project/timesheet/TimesheetEntry'));

// Finance module placeholders
const FinanceExpenses = lazy(() => import('@/pages/finance/expense/ExpenseList'));
const FinanceRevenues = lazy(() => import('@/pages/finance/revenue/RevenueList'));
const FinanceVouchers = lazy(() => import('@/pages/finance/voucher/VoucherList'));
const FinancePayments = lazy(() => import('@/pages/finance/payment/PaymentList'));

// HR module placeholders
const HrEmployees = lazy(() => import('@/pages/hr/employee/EmployeeList'));
const HrOrganization = lazy(() => import('@/pages/hr/organization/OrgTree'));

// OA module placeholders
const OaAnnouncements = lazy(() => import('@/pages/oa/announcement/AnnouncementList'));
const OaAttendance = lazy(() => import('@/pages/oa/attendance/AttendanceRecord'));
const OaMeetingRooms = lazy(() => import('@/pages/oa/meetingRoom/MeetingRoomList'));
const OaAssets = lazy(() => import('@/pages/oa/asset/AssetList'));
const OaSeals = lazy(() => import('@/pages/oa/seal/SealList'));
const OaVehicles = lazy(() => import('@/pages/oa/vehicle/VehicleList'));
const OaReceptions = lazy(() => import('@/pages/oa/reception/ReceptionList'));

// Analysis module
const BusinessDashboard = lazy(() => import('@/pages/analysis/dashboard/BusinessDashboard'));

// System module placeholders
const SystemRoles = lazy(() => import('@/pages/system/role/RoleConfig'));
const SystemApprovals = lazy(() => import('@/pages/system/approval/ApprovalTemplateList'));
const SystemCodeRules = lazy(() => import('@/pages/system/codeRule/CodeRuleConfig'));
const SystemBusinessTypes = lazy(() => import('@/pages/system/config/BusinessTypeConfig'));
const SystemLicense = lazy(() => import('@/pages/system/config/LicenseInfo'));
const SystemErpConfig = lazy(() => import('@/pages/system/erp/ErpAdapterConfig'));
const SystemNotifications = lazy(() => import('@/pages/system/notification/NotificationCenter'));

/** Loading fallback component for lazy-loaded routes */
function PageLoading() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 300 }}>
      <Spin size="large" />
    </div>
  );
}

/** Auth guard component: redirects to login if not authenticated */
function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

/**
 * App is the root component that defines all application routes.
 * Routes use React.lazy + Suspense for code splitting.
 * The AppLayout wraps all authenticated routes.
 */
export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<LoginPage />} />

          {/* Authenticated routes wrapped in AppLayout */}
        <Route
          path="/"
          element={
            <AuthGuard>
              <AppLayout />
            </AuthGuard>
          }
        >
          {/* Dashboard / Home */}
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />

          {/* Sales management */}
          <Route path="sales">
            <Route path="customers" element={<SalesCustomers />} />
            <Route path="opportunities" element={<SalesOpportunities />} />
            <Route path="quotations" element={<SalesQuotations />} />
            <Route path="contracts" element={<SalesContracts />} />
          </Route>

          {/* Project management */}
          <Route path="project">
            <Route path="initiations" element={<ProjectInitiations />} />
            <Route path="timesheets" element={<ProjectTimesheets />} />
          </Route>

          {/* Finance management */}
          <Route path="finance">
            <Route path="expenses" element={<FinanceExpenses />} />
            <Route path="revenues" element={<FinanceRevenues />} />
            <Route path="vouchers" element={<FinanceVouchers />} />
            <Route path="payments" element={<FinancePayments />} />
          </Route>

          {/* Human resources */}
          <Route path="hr">
            <Route path="employees" element={<HrEmployees />} />
            <Route path="organization" element={<HrOrganization />} />
          </Route>

          {/* OA administration */}
          <Route path="oa">
            <Route path="announcements" element={<OaAnnouncements />} />
            <Route path="attendance" element={<OaAttendance />} />
            <Route path="meeting-rooms" element={<OaMeetingRooms />} />
            <Route path="assets" element={<OaAssets />} />
            <Route path="seals" element={<OaSeals />} />
            <Route path="vehicles" element={<OaVehicles />} />
            <Route path="receptions" element={<OaReceptions />} />
          </Route>

          {/* Business analysis */}
          <Route path="analysis">
            <Route path="dashboard" element={<BusinessDashboard />} />
          </Route>

          {/* System management */}
          <Route path="system">
            <Route path="roles" element={<SystemRoles />} />
            <Route path="approvals" element={<SystemApprovals />} />
            <Route path="code-rules" element={<SystemCodeRules />} />
            <Route path="business-types" element={<SystemBusinessTypes />} />
            <Route path="license" element={<SystemLicense />} />
            <Route path="erp-config" element={<SystemErpConfig />} />
            <Route path="notifications" element={<SystemNotifications />} />
          </Route>
        </Route>

        {/* Catch-all: redirect to dashboard */}
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
