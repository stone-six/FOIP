import { useRef, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Drawer, Form, Input, Select, InputNumber, DatePicker, message, Modal } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';
import type { Asset } from '@/types/oa';

const categoryOptions = [
  { label: '电子设备', value: 'electronics' },
  { label: '家具', value: 'furniture' },
  { label: '车辆', value: 'vehicle' },
  { label: '设备', value: 'equipment' },
  { label: '其他', value: 'other' },
];

const statusColorMap: Record<string, string> = {
  in_use: 'green',
  idle: 'blue',
  scrapped: 'red',
  maintenance: 'orange',
};

export default function AssetList() {
  const actionRef = useRef<ActionType>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [borrowModal, setBorrowModal] = useState<{ open: boolean; assetId: number }>({ open: false, assetId: 0 });
  const [form] = Form.useForm();
  const [borrowForm] = Form.useForm();

  const columns: ProColumns<Asset>[] = [
    { title: '编码', dataIndex: 'code', key: 'code', width: 150 },
    { title: '名称', dataIndex: 'name', key: 'name', width: 200 },
    {
      title: '分类',
      dataIndex: 'category',
      key: 'category',
      width: 120,
      valueEnum: {
        electronics: { text: '电子设备' },
        furniture: { text: '家具' },
        vehicle: { text: '车辆' },
        equipment: { text: '设备' },
        other: { text: '其他' },
      },
    },
    { title: '位置', dataIndex: 'location', key: 'location', width: 150, search: false },
    {
      title: '保管人',
      dataIndex: 'custodian_id',
      key: 'custodian_id',
      width: 100,
      search: false,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
      valueEnum: {
        in_use: { text: '使用中' },
        idle: { text: '闲置' },
        scrapped: { text: '已报废' },
        maintenance: { text: '维护中' },
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 300,
      search: false,
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleEdit(record)}>编辑</Button>
          <Button size="small" onClick={() => { setBorrowModal({ open: true, assetId: record.id }); borrowForm.resetFields(); }}>领用</Button>
          <Button size="small" onClick={() => handleReturn(record.id)}>归还</Button>
          {record.status !== 'scrapped' && (
            <Button size="small" danger onClick={() => handleScrap(record.id)}>报废</Button>
          )}
        </Space>
      ),
    },
  ];

  const handleEdit = (asset: Asset) => {
    setEditingAsset(asset);
    form.setFieldsValue(asset);
    setDrawerOpen(true);
  };

  const handleCreate = () => {
    setEditingAsset(null);
    form.resetFields();
    setDrawerOpen(true);
  };

  const handleScrap = async (id: number) => {
    try {
      await oaService.updateAssetStatus(id, 'scrapped');
      message.success('已报废');
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 报废资产失败:', err);
      message.error('操作失败');
    }
  };

  const handleReturn = async (id: number) => {
    try {
      await oaService.returnAsset(id);
      message.success('已归还');
      actionRef.current?.reload();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      message.error(error?.response?.data?.message || '归还失败');
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editingAsset) {
        await oaService.updateAsset(editingAsset.id, values);
        message.success('更新成功');
      } else {
        await oaService.createAsset(values);
        message.success('创建成功');
      }
      setDrawerOpen(false);
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 提交资产表单失败:', err);
    }
  };

  const handleBorrow = async () => {
    try {
      const values = await borrowForm.validateFields();
      await oaService.borrowAsset(borrowModal.assetId, {
        borrow_date: values.borrow_date.format('YYYY-MM-DD'),
        expected_return_date: values.expected_return_date.format('YYYY-MM-DD'),
      });
      message.success('领用成功');
      setBorrowModal({ open: false, assetId: 0 });
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 领用资产失败:', err);
    }
  };

  return (
    <>
      <ProTable<Asset>
        headerTitle="资产管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listAssets({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            category: (params as Record<string, unknown>).category as string,
            status: (params as Record<string, unknown>).status as string,
            keyword: (params as Record<string, unknown>).keyword as string,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            资产入库
          </Button>,
        ]}
      />

      <Drawer
        title={editingAsset ? '编辑资产' : '资产入库'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={500}
        extra={<Button type="primary" onClick={handleSubmit}>保存</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input maxLength={256} />
          </Form.Item>
          <Form.Item name="category" label="分类" rules={[{ required: true }]}>
            <Select options={categoryOptions} />
          </Form.Item>
          <Form.Item name="model" label="型号">
            <Input />
          </Form.Item>
          <Form.Item name="location" label="位置">
            <Input />
          </Form.Item>
          <Form.Item name="purchase_amount" label="采购金额(元)">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Drawer>

      <Modal
        title="领用资产"
        open={borrowModal.open}
        onOk={handleBorrow}
        onCancel={() => setBorrowModal({ open: false, assetId: 0 })}
      >
        <Form form={borrowForm} layout="vertical">
          <Form.Item name="borrow_date" label="领用日期" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="expected_return_date" label="预计归还日期" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
