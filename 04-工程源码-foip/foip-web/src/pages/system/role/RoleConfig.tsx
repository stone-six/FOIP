import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Card, Typography, Space, Tag, Switch, message, Popconfirm, App } from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import systemService from '@/services/system';
import type { Role, Permission } from '@/types/user';
import type { ApiResponse, PageData } from '@/types/api';

const { Title } = Typography;

// Permission resource groups for display
const PERMISSION_GROUPS: Record<string, string> = {
  sales: '销售管理',
  project: '项目管理',
  finance: '财务管理',
  hr: '人力资源',
  oa: 'OA办公',
  system: '系统管理',
  analysis: '经营分析',
};

export default function RoleConfig() {
  const [modalOpen, setModalOpen] = useState(false);
  const [permModalOpen, setPermModalOpen] = useState(false);
  const [currentRole, setCurrentRole] = useState<Role | null>(null);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<Role>[] = [
    { title: '角色编码', dataIndex: 'code', key: 'code', width: 120, copyable: true },
    { title: '角色名称', dataIndex: 'name', key: 'name', width: 150 },
    { title: '描述', dataIndex: 'description', key: 'description', width: 200, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, r) => (
        <Switch
          checked={r.status === 'active'}
          onChange={async (checked) => {
            await systemService.updateRole(r.id, { status: checked ? 'active' : 'inactive' });
            message.success('状态已更新');
            actionRef.current?.reload();
          }}
        />
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 200,
      render: (_, r) => (
        <Space>
          <a onClick={() => { setCurrentRole(r); setPermModalOpen(true); }}>
            <EditOutlined /> 权限
          </a>
          <Popconfirm title="确认删除?" onConfirm={async () => {
            await systemService.deleteRole(r.id);
            message.success('已删除');
            actionRef.current?.reload();
          }}>
            <a style={{ color: 'red' }}><DeleteOutlined /> 删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>角色权限配置</Title>
      <ProTable<Role>
        headerTitle="角色管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await systemService.listRoles({ page: params.current || 1, page_size: params.pageSize || 20 });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        rowKey="id"
        search={false}
        toolBarRender={() => [
          <ModalForm
            key="add"
            title="添加角色"
            trigger={<a><PlusOutlined /> 添加角色</a>}
            open={modalOpen}
            onOpenChange={setModalOpen}
            onFinish={async (values) => {
              await systemService.createRole(values);
              message.success('角色已创建');
              actionRef.current?.reload();
              return true;
            }}
          >
            <ProFormText name="code" label="角色编码" rules={[{ required: true }]} />
            <ProFormText name="name" label="角色名称" rules={[{ required: true }]} />
            <ProFormTextArea name="description" label="描述" />
          </ModalForm>,
        ]}
      />
    </div>
  );
}
