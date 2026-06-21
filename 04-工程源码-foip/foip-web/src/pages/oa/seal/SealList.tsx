import { useRef, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Drawer, Form, Input, Select, Modal, DatePicker, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';
import type { Seal } from '@/types/oa';

const typeOptions = [
  { label: '公章', value: 'company_seal' },
  { label: '合同章', value: 'contract_seal' },
  { label: '财务章', value: 'finance_seal' },
  { label: '法人章', value: 'legal_seal' },
  { label: '证书', value: 'certificate' },
];

const statusColorMap: Record<string, string> = {
  available: 'green',
  in_use: 'red',
};

export default function SealList() {
  const actionRef = useRef<ActionType>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingSeal, setEditingSeal] = useState<Seal | null>(null);
  const [borrowModal, setBorrowModal] = useState<{ open: boolean; sealId: number }>({ open: false, sealId: 0 });
  const [form] = Form.useForm();
  const [borrowForm] = Form.useForm();

  const columns: ProColumns<Seal>[] = [
    { title: '印章名称', dataIndex: 'name', key: 'name', width: 200 },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 120,
      valueEnum: {
        company_seal: { text: '公章' },
        contract_seal: { text: '合同章' },
        finance_seal: { text: '财务章' },
        legal_seal: { text: '法人章' },
        certificate: { text: '证书' },
      },
    },
    { title: '保管人', dataIndex: 'custodian_id', key: 'custodian_id', width: 100, search: false },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status === 'available' ? '可用' : '使用中'}</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      search: false,
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleEdit(record)}>编辑</Button>
          {record.status === 'available' && (
            <Button size="small" type="primary" onClick={() => { setBorrowModal({ open: true, sealId: record.id }); borrowForm.resetFields(); }}>借用</Button>
          )}
          {record.status === 'in_use' && (
            <Button size="small" onClick={() => handleReturn(record.id)}>归还</Button>
          )}
        </Space>
      ),
    },
  ];

  const handleEdit = (seal: Seal) => {
    setEditingSeal(seal);
    form.setFieldsValue(seal);
    setDrawerOpen(true);
  };

  const handleCreate = () => {
    setEditingSeal(null);
    form.resetFields();
    setDrawerOpen(true);
  };

  const handleReturn = async (id: number) => {
    try {
      await oaService.returnSeal(id);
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
      if (editingSeal) {
        await oaService.updateSeal(editingSeal.id, values);
        message.success('更新成功');
      } else {
        await oaService.createSeal(values);
        message.success('登记成功');
      }
      setDrawerOpen(false);
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 提交印章表单失败:', err);
    }
  };

  const handleBorrow = async () => {
    try {
      const values = await borrowForm.validateFields();
      await oaService.borrowSeal(borrowModal.sealId, {
        borrow_date: values.borrow_date.format('YYYY-MM-DD'),
        expected_return_date: values.expected_return_date.format('YYYY-MM-DD'),
        purpose: values.purpose,
      });
      message.success('借用申请已提交');
      setBorrowModal({ open: false, sealId: 0 });
      actionRef.current?.reload();
    } catch {
      // validation error
    }
  };

  return (
    <>
      <ProTable<Seal>
        headerTitle="印章管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listSeals({
            page: params.current || 1,
            page_size: params.pageSize || 20,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            印章登记
          </Button>,
        ]}
      />

      <Drawer
        title={editingSeal ? '编辑印章' : '印章登记'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={400}
        extra={<Button type="primary" onClick={handleSubmit}>保存</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input maxLength={128} />
          </Form.Item>
          <Form.Item name="type" label="类型" rules={[{ required: true }]}>
            <Select options={typeOptions} />
          </Form.Item>
          <Form.Item name="custodian_id" label="保管人ID">
            <Input type="number" />
          </Form.Item>
        </Form>
      </Drawer>

      <Modal
        title="借用印章"
        open={borrowModal.open}
        onOk={handleBorrow}
        onCancel={() => setBorrowModal({ open: false, sealId: 0 })}
      >
        <Form form={borrowForm} layout="vertical">
          <Form.Item name="borrow_date" label="借用日期" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="expected_return_date" label="预计归还日期" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="purpose" label="用途" rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
