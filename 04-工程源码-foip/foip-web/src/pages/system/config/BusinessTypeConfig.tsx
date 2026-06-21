import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormSwitch, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, message, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import systemService from '@/services/system';
import type { ApiResponse, PageData } from '@/types/api';

interface BusinessType {
  id: number;
  name: string;
  code: string;
  category: string;
  require_timesheet: boolean;
  require_project: boolean;
  is_active: boolean;
}

const CATEGORY_MAP: Record<string, string> = {
  project: '项目型',
  product: '产品型',
  service: '服务型',
};

export default function BusinessTypeConfig() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<BusinessType>[] = [
    { title: '编码', dataIndex: 'code', key: 'code', width: 100, copyable: true },
    { title: '名称', dataIndex: 'name', key: 'name', width: 150 },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 100,
      render: (_, r) => CATEGORY_MAP[r.category] || r.category,
    },
    {
      title: '需填报工时',
      dataIndex: 'require_timesheet',
      key: 'require_timesheet',
      width: 100,
      render: (_, r) => <Tag color={r.require_timesheet ? 'blue' : 'default'}>{r.require_timesheet ? '是' : '否'}</Tag>,
    },
    {
      title: '需关联项目',
      dataIndex: 'require_project',
      key: 'require_project',
      width: 100,
      render: (_, r) => <Tag color={r.require_project ? 'blue' : 'default'}>{r.require_project ? '是' : '否'}</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      key: 'is_active',
      width: 80,
      render: (_, r) => <Tag color={r.is_active ? 'green' : 'default'}>{r.is_active ? '启用' : '停用'}</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      width: 160,
      render: (_, r) => (
        <Space>
          <a onClick={() => { setModalOpen(true); }}><EditOutlined /> 编辑</a>
          <Popconfirm title="确认删除?" onConfirm={async () => {
            await systemService.deleteBusinessType(r.id);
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
    <ProTable<BusinessType>
      headerTitle="业务类型配置"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await systemService.listBusinessTypes({ page: params.current || 1, page_size: params.pageSize || 20 });
        return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
      }}
      search={false}
      rowKey="id"
      toolBarRender={() => [
        <ModalForm
          key="add"
          title="新增业务类型"
          trigger={<a><PlusOutlined /> 新增类型</a>}
          open={modalOpen}
          onOpenChange={setModalOpen}
          onFinish={async (values) => {
            await systemService.createBusinessType(values);
            message.success('业务类型已创建');
            actionRef.current?.reload();
            return true;
          }}
        >
          <ProFormText name="code" label="编码" rules={[{ required: true }]} />
          <ProFormText name="name" label="名称" rules={[{ required: true }]} />
          <ProFormSelect
            name="category"
            label="分类"
            options={Object.entries(CATEGORY_MAP).map(([k, v]) => ({ label: v, value: k }))}
          />
          <ProFormSwitch name="require_timesheet" label="需填报工时" />
          <ProFormSwitch name="require_project" label="需关联项目" />
          <ProFormTextArea name="description" label="描述" />
        </ModalForm>,
      ]}
    />
  );
}
