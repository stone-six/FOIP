import { useNavigate } from 'react-router-dom';
import { Menu } from 'antd';
import type { MenuProps } from 'antd';
import {
  DashboardOutlined,
  ShoppingCartOutlined,
  ProjectOutlined,
  DollarOutlined,
  TeamOutlined,
  FileTextOutlined,
  BarChartOutlined,
  SettingOutlined,
} from '@ant-design/icons';

/**
 * Sidebar component: renders the main navigation menu.
 * Used as a standalone component for the sidebar within ProLayout.
 */
export default function Sidebar() {
  const navigate = useNavigate();

  /** Menu items organized by modules */
  const menuItems: MenuProps['items'] = [
    {
      key: '/dashboard',
      icon: <DashboardOutlined />,
      label: '工作台',
    },
    {
      key: 'sales',
      icon: <ShoppingCartOutlined />,
      label: '销售管理',
      children: [
        { key: '/sales/customers', label: '客户管理' },
        { key: '/sales/opportunities', label: '商机管理' },
        { key: '/sales/quotations', label: '报价管理' },
        { key: '/sales/contracts', label: '合同管理' },
      ],
    },
    {
      key: 'project',
      icon: <ProjectOutlined />,
      label: '项目管理',
      children: [
        { key: '/project/initiations', label: '立项管理' },
        { key: '/project/timesheets', label: '工时填报' },
      ],
    },
    {
      key: 'finance',
      icon: <DollarOutlined />,
      label: '财务管理',
      children: [
        { key: '/finance/expenses', label: '费用报销' },
        { key: '/finance/revenues', label: '收入确认' },
        { key: '/finance/vouchers', label: '凭证管理' },
        { key: '/finance/payments', label: '回款管理' },
      ],
    },
    {
      key: 'hr',
      icon: <TeamOutlined />,
      label: '人力资源',
      children: [
        { key: '/hr/employees', label: '员工管理' },
        { key: '/hr/organization', label: '组织架构' },
      ],
    },
    {
      key: 'oa',
      icon: <FileTextOutlined />,
      label: 'OA 办公',
      children: [
        { key: '/oa/announcements', label: '公告管理' },
        { key: '/oa/attendance', label: '考勤管理' },
        { key: '/oa/meeting-rooms', label: '会议室管理' },
        { key: '/oa/assets', label: '资产管理' },
        { key: '/oa/seals', label: '印章证照' },
        { key: '/oa/vehicles', label: '公务用车' },
        { key: '/oa/receptions', label: '接待管理' },
      ],
    },
    {
      key: '/analysis/dashboard',
      icon: <BarChartOutlined />,
      label: '经营分析',
    },
    {
      key: 'system',
      icon: <SettingOutlined />,
      label: '系统管理',
      children: [
        { key: '/system/roles', label: '角色权限' },
        { key: '/system/approvals', label: '审批流配置' },
        { key: '/system/code-rules', label: '编码规则' },
        { key: '/system/business-types', label: '业务类型' },
        { key: '/system/license', label: 'License 管理' },
        { key: '/system/erp-config', label: 'ERP 连接配置' },
        { key: '/system/notifications', label: '消息中心' },
      ],
    },
  ];

  const handleClick: MenuProps['onClick'] = (e) => {
    if (e.key.startsWith('/')) {
      navigate(e.key);
    }
  };

  return (
    <Menu
      mode="inline"
      items={menuItems}
      onClick={handleClick}
      style={{ border: 'none' }}
    />
  );
}
