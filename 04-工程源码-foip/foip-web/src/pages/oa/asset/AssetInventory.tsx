import { useRef, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Modal, Form, Input, DatePicker, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';
import type { AssetInventory } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  pending: 'default',
  in_progress: 'blue',
  completed: 'green',
};

export default function AssetInventoryPage() {
  const actionRef = useRef<ActionType>();
  const [modalOpen, setModalOpen] = useState(false);
  const [form] = Form.useForm();

  const columns: ProColumns<AssetInventory>[] = [
    { title: '任务名称', dataIndex: 'name', key: 'name', width: 250 },
    {
      title: '开始日期',
      dataIndex: 'start_date',
      key: 'start_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '结束日期',
      dataIndex: 'end_date',
      key: 'end_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
  ];

  const handleCreate = async () => {
    try {
      const values = await form.validateFields();
      await oaService.createInventory({
        name: values.name,
        start_date: values.date_range[0].format('YYYY-MM-DD'),
        end_date: values.date_range[1].format('YYYY-MM-DD'),
      });
      message.success('盘点任务已创建');
      setModalOpen(false);
      form.resetFields();
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 创建盘点任务失败:', err);
    }
  };

  return (
    <>
      <ProTable<AssetInventory>
        headerTitle="资产盘点"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listInventories({
            page: params.current || 1,
            page_size: params.pageSize || 20,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={false}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setModalOpen(true); }}>
            创建盘点任务
          </Button>,
        ]}
      />

      <Modal
        title="创建盘点任务"
        open={modalOpen}
        onOk={handleCreate}
        onCancel={() => setModalOpen(false)}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="任务名称" rules={[{ required: true }]}>
            <Input maxLength={256} />
          </Form.Item>
          <Form.Item name="date_range" label="盘点周期" rules={[{ required: true }]}>
            <DatePicker.RangePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
