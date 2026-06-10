import { useNavigate } from 'react-router-dom';
import { Space, Avatar, Dropdown, Badge } from 'antd';
import type { MenuProps } from 'antd';
import {
  UserOutlined,
  BellOutlined,
  LogoutOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '@/stores/useAuthStore';

/**
 * Header component: renders the top bar with user avatar, notification icon, and logout button.
 */
export default function Header() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: '个人中心',
    },
    {
      key: 'settings',
      icon: <SettingOutlined />,
      label: '系统设置',
    },
    {
      type: 'divider',
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录',
      danger: true,
    },
  ];

  const handleUserMenuClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'logout') {
      handleLogout();
    } else if (key === 'settings') {
      navigate('/system/business-types');
    }
  };

  return (
    <Space size={24} style={{ paddingRight: 16 }}>
      {/* Notification bell */}
      <Badge count={0} size="small">
        <BellOutlined
          style={{ fontSize: 18, cursor: 'pointer' }}
          onClick={() => navigate('/system/notifications')}
        />
      </Badge>

      {/* User dropdown */}
      <Dropdown menu={{ items: userMenuItems, onClick: handleUserMenuClick }} placement="bottomRight">
        <Space style={{ cursor: 'pointer' }}>
          <Avatar size="small" icon={<UserOutlined />} />
          <span style={{ fontSize: 14 }}>
            {user?.display_name || user?.username || '用户'}
          </span>
        </Space>
      </Dropdown>
    </Space>
  );
}
