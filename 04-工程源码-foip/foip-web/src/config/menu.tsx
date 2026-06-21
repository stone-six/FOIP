import {
  DashboardOutlined,
  ShoppingCartOutlined,
  ProjectOutlined,
  DollarOutlined,
  TeamOutlined,
  FileTextOutlined,
  BarChartOutlined,
  SettingOutlined,
  CustomerServiceOutlined,
  ScheduleOutlined,
  EnvironmentOutlined,
  CarOutlined,
  InsuranceOutlined,
  CoffeeOutlined,
  NotificationOutlined,
  FormOutlined,
  CheckCircleOutlined,
  AccountBookOutlined,
  AuditOutlined,
} from '@ant-design/icons';
import type { MenuDataItem } from '@ant-design/pro-components';

/**
 * Sidebar menu configuration for ProLayout.
 * Organized by the seven business modules: Sales, Project, Finance, HR, OA, Analysis, System.
 */
const menuData: MenuDataItem[] = [
  {
    path: '/dashboard',
    name: '工作台',
    icon: <DashboardOutlined />,
    access: 'dashboard:view',
  },
  {
    name: '销售管理',
    icon: <ShoppingCartOutlined />,
    access: 'customer:list',
    children: [
      {
        path: '/sales/customers',
        name: '客户管理',
        access: 'customer:list',
      },
      {
        path: '/sales/opportunities',
        name: '商机管理',
        access: 'opportunity:list',
      },
      {
        path: '/sales/quotations',
        name: '报价管理',
        access: 'quotation:list',
      },
      {
        path: '/sales/contracts',
        name: '合同管理',
        access: 'contract:list',
      },
      {
        path: '/sales/tenders',
        name: '招投标管理',
        icon: <FormOutlined />,
        access: 'tender:list',
      },
    ],
  },
  {
    name: '项目管理',
    icon: <ProjectOutlined />,
    access: 'project:list',
    children: [
      {
        path: '/project/initiations',
        name: '立项管理',
        access: 'project:list',
      },
      {
        path: '/project/acceptances',
        name: '验收管理',
        icon: <CheckCircleOutlined />,
        access: 'acceptance:list',
      },
      {
        path: '/project/acceptances/kanban',
        name: '验收看板',
        icon: <ProjectOutlined />,
        access: 'acceptance:list',
      },
      {
        path: '/project/timesheets',
        name: '工时填报',
        access: 'timesheet:create',
      },
      {
        path: '/project/timesheets/approvals',
        name: '工时审批',
        icon: <AuditOutlined />,
        access: 'timesheet:approve',
      },
    ],
  },
  {
    name: '财务管理',
    icon: <DollarOutlined />,
    access: 'expense:list',
    children: [
      {
        path: '/finance/expenses',
        name: '费用报销',
        access: 'expense:list',
      },
      {
        path: '/finance/revenues',
        name: '收入确认',
        access: 'revenue:list',
      },
      {
        path: '/finance/vouchers',
        name: '凭证管理',
        access: 'voucher:list',
      },
      {
        path: '/finance/payments',
        name: '回款管理',
        access: 'payment:list',
      },
      {
        path: '/finance/payments/kanban',
        name: '付款看板',
        icon: <DollarOutlined />,
        access: 'payment:list',
      },
    ],
  },
  {
    name: 'AR 回款',
    icon: <AccountBookOutlined />,
    access: 'finance-ar:list',
    children: [
      {
        path: '/finance-ar/payment-plans',
        name: '回款计划',
        access: 'finance-ar:list',
      },
      {
        path: '/finance-ar/payment-records',
        name: '回款记录',
        access: 'finance-ar:list',
      },
      {
        path: '/finance-ar/payment-matches',
        name: '核销工作台',
        access: 'finance-ar:list',
      },
      {
        path: '/finance-ar/aging-analysis',
        name: '账龄分析',
        access: 'finance-ar:list',
      },
    ],
  },
  {
    name: '人力资源',
    icon: <TeamOutlined />,
    access: 'employee:list',
    children: [
      {
        path: '/hr/employees',
        name: '员工管理',
        access: 'employee:list',
      },
      {
        path: '/hr/organization',
        name: '组织架构',
        access: 'org:view',
      },
    ],
  },
  {
    name: 'OA 办公',
    icon: <FileTextOutlined />,
    access: 'announcement:list',
    children: [
      {
        path: '/oa/announcements',
        name: '公告管理',
        icon: <NotificationOutlined />,
        access: 'announcement:list',
      },
      {
        path: '/oa/attendance',
        name: '考勤管理',
        icon: <ScheduleOutlined />,
        access: 'attendance:view',
      },
      {
        path: '/oa/meeting-rooms',
        name: '会议室管理',
        icon: <EnvironmentOutlined />,
        access: 'meetingroom:list',
      },
      {
        path: '/oa/assets',
        name: '资产管理',
        icon: <InsuranceOutlined />,
        access: 'asset:list',
      },
      {
        path: '/oa/seals',
        name: '印章证照',
        icon: <InsuranceOutlined />,
        access: 'seal:list',
      },
      {
        path: '/oa/vehicles',
        name: '公务用车',
        icon: <CarOutlined />,
        access: 'vehicle:list',
      },
      {
        path: '/oa/receptions',
        name: '接待管理',
        icon: <CoffeeOutlined />,
        access: 'reception:list',
      },
    ],
  },
  {
    name: '经营分析',
    icon: <BarChartOutlined />,
    path: '/analysis/dashboard',
    access: 'dashboard:view',
  },
  {
    name: '系统管理',
    icon: <SettingOutlined />,
    access: 'role:manage',
    children: [
      {
        path: '/system/roles',
        name: '角色权限',
        access: 'role:manage',
      },
      {
        path: '/system/approvals',
        name: '审批流配置',
        access: 'approval:manage',
      },
      {
        path: '/system/code-rules',
        name: '编码规则',
        access: 'coderule:manage',
      },
      {
        path: '/system/business-types',
        name: '业务类型',
        access: 'config:manage',
      },
      {
        path: '/system/license',
        name: 'License 管理',
        access: 'system:admin',
      },
      {
        path: '/system/erp-config',
        name: 'ERP 连接配置',
        access: 'system:admin',
      },
      {
        path: '/system/notifications',
        name: '消息中心',
        icon: <CustomerServiceOutlined />,
      },
      {
        path: '/system/notification-settings',
        name: '通知偏好',
        icon: <NotificationOutlined />,
      },
    ],
  },
];

export default menuData;
