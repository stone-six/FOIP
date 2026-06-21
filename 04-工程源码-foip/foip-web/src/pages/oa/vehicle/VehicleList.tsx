import { useRef, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Drawer, Form, Input, InputNumber, Select, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';
import type { Vehicle } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  available: 'green',
  in_use: 'orange',
  maintenance: 'red',
};

export default function VehicleList() {
  const actionRef = useRef<ActionType>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [form] = Form.useForm();

  const columns: ProColumns<Vehicle>[] = [
    { title: '车牌号', dataIndex: 'plate_no', key: 'plate_no', width: 120 },
    { title: '品牌', dataIndex: 'brand', key: 'brand', width: 100 },
    { title: '型号', dataIndex: 'model', key: 'model', width: 150 },
    { title: '座位数', dataIndex: 'seats', key: 'seats', width: 80, search: false },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      search: false,
      render: (_, record) => (
        <Button size="small" onClick={() => handleEdit(record)}>编辑</Button>
      ),
    },
  ];

  const handleEdit = (vehicle: Vehicle) => {
    setEditingVehicle(vehicle);
    form.setFieldsValue(vehicle);
    setDrawerOpen(true);
  };

  const handleCreate = () => {
    setEditingVehicle(null);
    form.resetFields();
    setDrawerOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editingVehicle) {
        await oaService.updateVehicle(editingVehicle.id, values);
        message.success('更新成功');
      } else {
        await oaService.createVehicle(values);
        message.success('登记成功');
      }
      setDrawerOpen(false);
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 提交车辆表单失败:', err);
    }
  };

  return (
    <>
      <ProTable<Vehicle>
        headerTitle="车辆管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listVehicles({
            page: params.current || 1,
            page_size: params.pageSize || 20,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            车辆登记
          </Button>,
        ]}
      />

      <Drawer
        title={editingVehicle ? '编辑车辆' : '车辆登记'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={400}
        extra={<Button type="primary" onClick={handleSubmit}>保存</Button>}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="plate_no" label="车牌号" rules={[{ required: true }]}>
            <Input maxLength={32} />
          </Form.Item>
          <Form.Item name="brand" label="品牌">
            <Input />
          </Form.Item>
          <Form.Item name="model" label="型号">
            <Input />
          </Form.Item>
          <Form.Item name="seats" label="座位数">
            <InputNumber min={1} max={50} style={{ width: '100%' }} />
          </Form.Item>
          {editingVehicle && (
            <Form.Item name="status" label="状态">
              <Select
                options={[
                  { label: '可用', value: 'available' },
                  { label: '使用中', value: 'in_use' },
                  { label: '维护中', value: 'maintenance' },
                ]}
              />
            </Form.Item>
          )}
        </Form>
      </Drawer>
    </>
  );
}
