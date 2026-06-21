import { useEffect } from 'react';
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
import { useNotificationStore } from '@/stores/useNotificationStore';
import { TOKEN_KEY } from '@/config/constants';

/**
 * Header component: renders the top bar with user avatar, notification icon, and logout button.
 */
export default function Header() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { unreadCount, fetchUnreadCount, connectSSE, disconnectSSE } = useNotificationStore();

  // Fetch unread count on mount + SSE listener
  useEffect(() => {
    fetchUnreadCount();

    const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
    if (!token) return;

    const es = connectSSE(token);
    return () => { disconnectSSE(es); };
  }, [fetchUnreadCount, connectSSE, disconnectSSE]);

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
      label: '通知设置',
      onClick: () => navigate('/system/notification-settings'),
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
      navigate('/system/notification-settings');
    }
  };

  return (
    <Space size={24} style={{ paddingRight: 16 }}>
      {/* Notification bell */}
      <Badge count={unreadCount} size="small" overflowCount={99}>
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
