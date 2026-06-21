import { useRef, useState } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Progress, Select, Modal, message } from 'antd';
import { PlusOutlined, EyeOutlined, PartitionOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import projectService from '@/services/project';
import type { Project, ProjectStatus } from '@/types/project';
import type { PageParams } from '@/types/api';
import { AMOUNT_DIVISOR } from '@/config/constants';

const statusMap: Record<ProjectStatus, { text: string; color: string }> = {
  initiated: { text: '已立项', color: 'default' },
  in_progress: { text: '进行中', color: 'blue' },
  completed: { text: '已完成', color: 'green' },
  suspended: { text: '已暂停', color: 'orange' },
  cancelled: { text: '已取消', color: 'red' },
};

const priorityMap: Record<string, { text: string; color: string }> = {
  low: { text: '低', color: 'default' },
  normal: { text: '普通', color: 'blue' },
  high: { text: '高', color: 'orange' },
  urgent: { text: '紧急', color: 'red' },
};

const statusOptions: ProjectStatus[] = ['initiated', 'in_progress', 'completed', 'suspended', 'cancelled'];

export default function InitiationList() {
  const actionRef = useRef<ActionType>();
  const navigate = useNavigate();
  const [statusModal, setStatusModal] = useState<{ open: boolean; record: Project | null }>({ open: false, record: null });
  const [newStatus, setNewStatus] = useState<ProjectStatus>('in_progress');
  const [statusLoading, setStatusLoading] = useState(false);

  const handleStatusChange = async () => {
    if (!statusModal.record) return;
    setStatusLoading(true);
    try {
      await projectService.updateProjectStatus(statusModal.record.id, newStatus);
      message.success('状态变更成功');
      setStatusModal({ open: false, record: null });
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 状态变更失败:', err);
      message.error('状态变更失败');
    } finally {
      setStatusLoading(false);
    }
  };

  const columns: ProColumns<Project>[] = [
    {
      title: '项目编码',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      copyable: true,
    },
    {
      title: '项目名称',
      dataIndex: 'name',
      key: 'name',
      width: 220,
      ellipsis: true,
    },
    {
      title: '客户',
      dataIndex: 'contract_id',
      key: 'contract_id',
      width: 120,
      search: false,
      render: (_, record) => record.contract_id ? `客户${record.contract_id}` : '—',
    },
    {
      title: '预算',
      dataIndex: 'budget_amount',
      key: 'budget_amount',
      width: 130,
      search: false,
      render: (_, record) => `¥${(record.budget_amount / AMOUNT_DIVISOR).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 90,
      valueType: 'select',
      valueEnum: {
        initiated: { text: '已立项' },
        in_progress: { text: '进行中' },
        completed: { text: '已完成' },
        suspended: { text: '已暂停' },
        cancelled: { text: '已取消' },
      },
      render: (_, record) => {
        const cfg = statusMap[record.status as ProjectStatus] || { text: record.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '优先级',
      dataIndex: 'priority',
      key: 'priority',
      width: 80,
      valueType: 'select',
      valueEnum: {
        low: { text: '低' },
        normal: { text: '普通' },
        high: { text: '高' },
        urgent: { text: '紧急' },
      },
      render: (_, record) => {
        const cfg = priorityMap[record.priority] || { text: record.priority, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '进度',
      dataIndex: 'progress',
      key: 'progress',
      width: 160,
      search: false,
      render: (_, record) => {
        const progressMap: Record<string, number> = {
          initiated: 5,
          in_progress: 50,
          completed: 100,
          suspended: 30,
          cancelled: 0,
        };
        const percent = progressMap[record.status] ?? 0;
        const statusColors: Record<string, string> = {
          completed: '#52c41a',
          cancelled: '#ff4d4f',
        };
        return (
          <Progress
            percent={percent}
            size="small"
            strokeColor={statusColors[record.status]}
            format={() => `${percent}%`}
          />
        );
      },
    },
    {
      title: 'PM',
      dataIndex: 'manager_id',
      key: 'manager_id',
      width: 80,
      search: false,
      render: (_, record) => `PM-${record.manager_id}`,
    },
    {
      title: '开始日期',
      dataIndex: 'start_date',
      key: 'start_date',
      width: 120,
      search: false,
      render: (_, record) => record.start_date || '—',
    },
    {
      title: '操作',
      key: 'action',
      width: 260,
      search: false,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" icon={<EyeOutlined />}
            onClick={() => navigate(`/project/initiations/${record.id}`)}>
            详情
          </Button>
          <Button type="link" size="small" icon={<PartitionOutlined />}
            onClick={() => navigate(`/project/wbs/${record.id}`)}>
            WBS
          </Button>
          <Button type="link" size="small"
            onClick={() => {
              setStatusModal({ open: true, record });
              setNewStatus(record.status as ProjectStatus);
            }}>
            状态变更
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Project>
        headerTitle="项目管理"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />}>新建项目</Button>,
        ]}
        request={async (params) => {
          const { current, pageSize, status, priority } = params;
          const res = await projectService.list({
            page: current || 1,
            page_size: pageSize || 20,
            status: (status as string) || '',
            manager_id: undefined,
          } as PageParams & { status?: string; manager_id?: number });
          const data = res.data as unknown as { list: Project[]; total: number };
          return {
            data: data.list || [],
            total: data.total || 0,
            success: true,
          };
        }}
      />

      <Modal
        title="变更项目状态"
        open={statusModal.open}
        onOk={handleStatusChange}
        onCancel={() => setStatusModal({ open: false, record: null })}
        confirmLoading={statusLoading}
      >
        <p style={{ marginBottom: 12 }}>
          项目: <strong>{statusModal.record?.name}</strong>
        </p>
        <p>新状态:</p>
        <Select
          value={newStatus}
          onChange={(v) => setNewStatus(v)}
          style={{ width: '100%' }}
          options={statusOptions.map((s) => ({
            label: statusMap[s].text,
            value: s,
          }))}
        />
      </Modal>
    </>
  );
}
