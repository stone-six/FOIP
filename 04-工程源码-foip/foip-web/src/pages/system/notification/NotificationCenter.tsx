import { useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Badge, message, Button, Typography } from 'antd';
import {
  BellOutlined,
  WarningOutlined,
  MailOutlined,
  CheckCircleOutlined,
  DollarOutlined,
  FileTextOutlined,
  AuditOutlined,
  ProjectOutlined,
} from '@ant-design/icons';
import notificationService from '@/services/notification';
import { useNotificationStore } from '@/stores/useNotificationStore';
import type { ApiResponse, PageData } from '@/types/api';

const { Title } = Typography;

interface Notification {
  id: number;
  title: string;
  content: string;
  type: string;
  event_type: string;
  channel: string;
  biz_type: string;
  biz_id: string;
  is_read: boolean;
  send_status: string;
  created_at: string;
}

const TYPE_ICON_MAP: Record<string, React.ReactNode> = {
  approval: <BellOutlined style={{ color: '#faad14' }} />,
  system: <WarningOutlined style={{ color: '#ff4d4f' }} />,
  info: <MailOutlined style={{ color: '#1677ff' }} />,
  success: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
  payment: <DollarOutlined style={{ color: '#722ed1' }} />,
  contract: <FileTextOutlined style={{ color: '#13c2c2' }} />,
  project: <ProjectOutlined style={{ color: '#2f54eb' }} />,
  tender: <AuditOutlined style={{ color: '#fa8c16' }} />,
};

const TYPE_LABEL_MAP: Record<string, string> = {
  approval: '审批',
  system: '系统',
  info: '通知',
  success: '成功',
  payment: '回款',
  contract: '合同',
  project: '项目',
  tender: '招投标',
};

export default function NotificationCenter() {
  const actionRef = useRef<ActionType>();
  const { markRead, markAllRead } = useNotificationStore();

  const columns: ProColumns<Notification>[] = [
    {
      title: '',
      dataIndex: 'is_read',
      key: 'is_read',
      width: 40,
      render: (_, r) => !r.is_read ? <Badge status="processing" /> : null,
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 80,
      render: (_, r) => {
        const icon = TYPE_ICON_MAP[r.type] || <MailOutlined />;
        const label = TYPE_LABEL_MAP[r.type] || r.type;
        return <Tag icon={icon}>{label}</Tag>;
      },
    },
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      width: 300,
      render: (_, r) => (
        <span style={{ fontWeight: r.is_read ? 'normal' : 'bold' }}>
          {r.title}
        </span>
      ),
    },
    {
      title: '内容',
      dataIndex: 'content',
      key: 'content',
      width: 300,
      ellipsis: true,
    },
    {
      title: '通道',
      dataIndex: 'channel',
      key: 'channel',
      width: 80,
      render: (_, r) => {
        const map: Record<string, string> = {
          in_app: '站内信',
          email: '邮件',
          sms: '短信',
          wecom: '企微',
        };
        return <Tag>{map[r.channel] || r.channel}</Tag>;
      },
    },
    {
      title: '时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 160,
      valueType: 'dateTime',
    },
    {
      title: '操作',
      key: 'action',
      width: 100,
      render: (_, r) => (
        <Space>
          {!r.is_read && (
            <a onClick={async () => {
              await markRead(r.id);
              actionRef.current?.reload();
            }}>标记已读</a>
          )}
        </Space>
      ),
    },
  ];

  const handleReadAll = async () => {
    await markAllRead();
    message.success('已全部标记为已读');
    actionRef.current?.reload();
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>消息中心</Title>
        <Button onClick={handleReadAll}>全部已读</Button>
      </div>
      <ProTable<Notification>
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          try {
            const res = await notificationService.list({
              page: params.current || 1,
              page_size: params.pageSize || 20,
              is_read: params.is_read,
            });
            return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
          } catch (err) {
            console.error('[FOIP] 加载通知列表失败:', err);
            return { data: [], total: 0, success: false };
          }
        }}
        search={{
          labelWidth: 'auto',
          defaultCollapsed: false,
        }}
        rowKey="id"
        pagination={{ pageSize: 20 }}
      />
    </div>
  );
}
