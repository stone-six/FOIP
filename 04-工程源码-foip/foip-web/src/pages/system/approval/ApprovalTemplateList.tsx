import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Space, Tag, Switch, message, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import systemService from '@/services/system';
import type { ApiResponse, PageData } from '@/types/api';

interface ApprovalTemplate {
  id: number;
  name: string;
  code: string;
  biz_type: string;
  nodes: Array<{ name: string; approver_role: string; sequence: number }>;
  is_active: boolean;
}

const BIZ_TYPE_MAP: Record<string, string> = {
  expense: '费用报销',
  leave: '请假',
  overtime: '加班',
  business_trip: '出差',
  seal: '印章借用',
  vehicle: '派车',
  reception: '接待',
  contract: '合同审批',
  purchase: '采购审批',
};

export default function ApprovalTemplateList() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<ApprovalTemplate>[] = [
    { title: '模板编码', dataIndex: 'code', key: 'code', width: 130, copyable: true },
    { title: '模板名称', dataIndex: 'name', key: 'name', width: 150 },
    {
      title: '业务类型',
      dataIndex: 'biz_type',
      key: 'biz_type',
      width: 120,
      render: (_, r) => BIZ_TYPE_MAP[r.biz_type] || r.biz_type,
    },
    {
      title: '审批节点',
      dataIndex: 'nodes',
      key: 'nodes',
      width: 200,
      render: (_, r) => (
        <Space size={4}>
          {(r.nodes || []).map((n, i) => (
            <Tag key={i} color="blue">{n.name}</Tag>
          ))}
        </Space>
      ),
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
          <a onClick={() => message.info(`编辑模板: ${r.name}`)}><EditOutlined /> 编辑</a>
          <Popconfirm title="确认删除?" onConfirm={async () => {
            await systemService.deleteApprovalTemplate(r.id);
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
    <ProTable<ApprovalTemplate>
      headerTitle="审批流配置"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await systemService.listApprovalTemplates({ page: params.current || 1, page_size: params.pageSize || 20 });
        return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
      }}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
      toolBarRender={() => [
        <ModalForm
          key="add"
          title="新增审批模板"
          trigger={<a><PlusOutlined /> 新增模板</a>}
          open={modalOpen}
          onOpenChange={setModalOpen}
          onFinish={async (values) => {
            await systemService.createApprovalTemplate(values);
            message.success('模板已创建');
            actionRef.current?.reload();
            return true;
          }}
        >
          <ProFormText name="code" label="模板编码" rules={[{ required: true }]} />
          <ProFormText name="name" label="模板名称" rules={[{ required: true }]} />
          <ProFormSelect
            name="biz_type"
            label="业务类型"
            rules={[{ required: true }]}
            options={Object.entries(BIZ_TYPE_MAP).map(([k, v]) => ({ label: v, value: k }))}
          />
          <ProFormTextArea name="description" label="描述" />
        </ModalForm>,
      ]}
    />
  );
}
