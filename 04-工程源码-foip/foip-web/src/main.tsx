import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider, App as AntdApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useAuthStore } from '@/stores/useAuthStore';
import App from './App';
import './styles/global.css';

// Restore auth state from localStorage before rendering — 
// this is critical because window.location.href navigation causes a full
// page reload, and Zustand state is not persisted automatically.
useAuthStore.getState().restore();

// Set dayjs locale to Chinese
dayjs.locale('zh-cn');

// Create TanStack Query client with default options
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

// Ant Design theme configuration — FOIP v3 modern SaaS design system
const themeConfig = {
  token: {
    colorPrimary: '#3b82f6',
    borderRadius: 8,
    colorLink: '#3b82f6',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontSize: 14,
    colorBgContainer: '#ffffff',
    colorBorder: '#e5e5e5',
    colorBorderSecondary: '#f0f0f0',
    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
    boxShadowSecondary: '0 4px 6px -1px rgba(0,0,0,0.07)',
  },
  components: {
    Table: {
      headerBg: '#fafafa',
      headerColor: '#525252',
      rowHoverBg: '#fafafa',
      borderColor: '#f0f0f0',
    },
    Card: {
      paddingLG: 24,
      borderRadiusLG: 12,
    },
    Button: {
      borderRadius: 8,
      controlHeight: 36,
    },
    Input: {
      borderRadius: 8,
      controlHeight: 36,
    },
    Select: {
      borderRadius: 8,
      controlHeight: 36,
    },
    Tag: {
      borderRadiusSM: 4,
    },
    Menu: {
      itemBorderRadius: 8,
      itemMarginInline: 8,
    },
  },
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <ConfigProvider
          locale={zhCN}
          theme={themeConfig}
        >
          <AntdApp>
            <App />
          </AntdApp>
        </ConfigProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
