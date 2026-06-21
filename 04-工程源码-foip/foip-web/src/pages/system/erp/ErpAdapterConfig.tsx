import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, message, Popconfirm, Button } from 'antd';
import { PlusOutlined, DeleteOutlined, ApiOutlined } from '@ant-design/icons';
import systemService from '@/services/system';
import type { ApiResponse, PageData } from '@/types/api';

interface ErpConfig {
  id: number;
  vendor: string;
  name: string;
  config: Record<string, unknown>;
  status: string;
}

const VENDOR_MAP: Record<string, string> = {
  yonyou_nc: '用友NC',
  yonyou_u8c: '用友U8C',
  kingdee_cloud: '金蝶云星空',
  sap_s4: 'SAP S/4HANA',
};

export default function ErpAdapterConfig() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<ErpConfig>[] = [
    { title: '配置名称', dataIndex: 'name', key: 'name', width: 150 },
    {
      title: 'ERP 厂商',
      dataIndex: 'vendor',
      key: 'vendor',
      width: 130,
      render: (_, r) => VENDOR_MAP[r.vendor] || r.vendor,
    },
    {
      title: '连接参数',
      dataIndex: 'config',
      key: 'config',
      width: 250,
      ellipsis: true,
      render: (_, r) => {
        const cfg = r.config as Record<string, unknown>;
        return <code>{JSON.stringify({ ...cfg, password: '***' })}</code>;
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 80,
      render: (_, r) => <Tag color={r.status === 'active' ? 'green' : 'default'}>{r.status === 'active' ? '已启用' : '已停用'}</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      width: 200,
      render: (_, r) => (
        <Space>
          <Popconfirm title="测试连接?" onConfirm={async () => {
            await systemService.testErpConnection(r.id);
            message.success('连接测试成功');
          }}>
            <a><ApiOutlined /> 测试</a>
          </Popconfirm>
          <Popconfirm title="确认删除?" onConfirm={async () => {
            await systemService.deleteErpConfig(r.id);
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
    <ProTable<ErpConfig>
      headerTitle="ERP连接配置"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await systemService.listErpConfigs();
        return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
      }}
      search={false}
      rowKey="id"
      toolBarRender={() => [
        <ModalForm
          key="add"
          title="新增ERP配置"
          trigger={<a><PlusOutlined /> 新增配置</a>}
          open={modalOpen}
          onOpenChange={setModalOpen}
          onFinish={async (values) => {
            await systemService.createErpConfig(values);
            message.success('ERP配置已创建');
            actionRef.current?.reload();
            return true;
          }}
        >
          <ProFormText name="name" label="配置名称" rules={[{ required: true }]} />
          <ProFormSelect
            name="vendor"
            label="ERP厂商"
            rules={[{ required: true }]}
            options={Object.entries(VENDOR_MAP).map(([k, v]) => ({ label: v, value: k }))}
          />
          <ProFormText name="base_url" label="API地址" placeholder="https://erp.example.com" />
          <ProFormText name="username" label="用户名/AppKey" />
          <ProFormText name="password" label="密码/AppSecret" />
          <ProFormText name="app_id" label="App ID（金蝶云星空）" placeholder="金蝶云星空需要填写" />
          <ProFormText name="app_secret" label="App Secret（金蝶云星空）" placeholder="金蝶云星空需要填写" />
          <ProFormText name="client_id" label="Client ID（SAP S/4HANA）" placeholder="SAP需要填写公司代码" />
          <ProFormTextArea name="description" label="备注" />
        </ModalForm>,
      ]}
    />
  );
}
