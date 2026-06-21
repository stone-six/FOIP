import { useState, useEffect, useMemo } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ProLayout } from '@ant-design/pro-components';
import { Dropdown, Avatar, Space, Badge, Tooltip } from 'antd';
import {
  LogoutOutlined,
  UserOutlined,
  BellOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAppStore } from '@/stores/useAppStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import menuData from '@/config/menu';
import { APP_NAME, THEME } from '@/config/constants';

/**
 * AppLayout — Linear-inspired modern application shell.
 *
 * Features:
 * - Dark sidebar (neutral-950) with brand-blue active state
 * - Clean white header with subtle bottom border
 * - Collapsible sidebar with icon-only mode
 * - User avatar with initials in header
 * - Responsive page content wrapper
 */
export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  // Use selectors to avoid re-rendering on unrelated state changes
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const collapsed = useAppStore((s) => s.collapsed);
  const setCollapsed = useAppStore((s) => s.setCollapsed);
  const unreadCount = useNotificationStore((s) => s.unreadCount);

  const [pathname, setPathname] = useState(location.pathname);

  useEffect(() => {
    setPathname(location.pathname);
  }, [location.pathname]);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const resolvedMenuData = useMemo(() => menuData, []);

  const handleMenuClick = (path: string) => {
    setPathname(path);
    navigate(path);
  };

  const handleUserMenuClick = ({ key }: { key: string }) => {
    if (key === 'logout') {
      logout();
      navigate('/login');
    } else if (key === 'profile') {
      navigate('/system/notifications');
    }
  };

  const userMenuItems = [
    { key: 'profile', icon: <UserOutlined />, label: '个人中心' },
    { type: 'divider' as const },
    { key: 'logout', icon: <LogoutOutlined />, label: '退出登录', danger: true },
  ];

  const displayName = user?.display_name || user?.username || '用户';
  const initials = displayName.slice(0, 2).toUpperCase();

  return (
    <ProLayout
      title={APP_NAME}
      logo={
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: 18,
            color: '#ffffff',
            letterSpacing: 0.5,
          }}
        >
          F
        </div>
      }
      location={{ pathname }}
      route={{ path: '/', routes: resolvedMenuData }}
      menuDataRender={() => resolvedMenuData}
      menuItemRender={(item, dom) => (
        <div onClick={() => item.path && handleMenuClick(item.path)}>{dom}</div>
      )}
      collapsed={collapsed}
      onCollapse={setCollapsed}
      siderWidth={THEME.sidebarWidth}
      collapsedWidth={THEME.sidebarCollapsedWidth}
      headerHeight={THEME.headerHeight}
      layout="mix"
      splitMenus={false}
      fixSiderbar
      fixedHeader
      siderMenuType="sub"
      // Linear-inspired dark sidebar + white header tokens
      token={{
        header: {
          colorBgHeader: '#ffffff',
          colorHeaderTitle: '#171717',
          colorTextMenu: 'rgba(255,255,255,0.55)',
          colorTextMenuSelected: '#ffffff',
        },
        sider: {
          colorMenuBackground: '#0a0a0a',
          colorTextMenu: 'rgba(255,255,255,0.55)',
          colorTextMenuSelected: '#ffffff',
          colorTextMenuItemHover: '#ffffff',
          colorBgMenuItemHover: 'rgba(59,130,246,0.12)',
          colorBgMenuItemSelected: '#3b82f6',
          colorTextMenuActive: '#ffffff',
          colorTextCollapsedButton: 'rgba(255,255,255,0.55)',
          colorMenuItemDivider: 'rgba(255,255,255,0.06)',
        },
        pageContainer: {
          colorBgPageContainer: '#fafafa',
        },
      }}
      actionsRender={() => [
        <Tooltip key="notifications" title="消息通知">
          <Badge count={unreadCount} size="small" overflowCount={99}>
            <BellOutlined
              style={{
                fontSize: 18,
                cursor: 'pointer',
                color: '#737373',
                transition: 'color 150ms',
              }}
              onClick={() => navigate('/system/notifications')}
            />
          </Badge>
        </Tooltip>,
        <Dropdown key="user" menu={{ items: userMenuItems, onClick: handleUserMenuClick }}>
          <Space style={{ cursor: 'pointer', padding: '4px 8px', borderRadius: 8 }}>
            <Avatar
              size={32}
              style={{
                backgroundColor: '#3b82f6',
                fontWeight: 600,
                fontSize: 14,
              }}
            >
              {initials}
            </Avatar>
            <span style={{ color: '#404040', fontWeight: 500, fontSize: 14 }}>
              {displayName}
            </span>
          </Space>
        </Dropdown>,
      ]}
      headerContentRender={() => (
        <div
          onClick={() => setCollapsed(!collapsed)}
          style={{
            cursor: 'pointer',
            fontSize: 18,
            padding: '0 12px',
            color: '#737373',
            transition: 'color 150ms',
          }}
        >
          {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
        </div>
      )}
      style={{ minHeight: '100vh' }}
    >
      <div
        className="foip-page-enter"
        style={{
          padding: 24,
          minHeight: 'calc(100vh - 56px)',
        }}
      >
        <Outlet />
      </div>
    </ProLayout>
  );
}
