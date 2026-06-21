import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, InputNumber, Select, DatePicker, Button, Card, Space, message } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';

export default function ReceptionForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [rooms, setRooms] = useState<{ label: string; value: number }[]>([]);
  const [vehicles, setVehicles] = useState<{ label: string; value: number }[]>([]);

  useEffect(() => {
    Promise.all([
      oaService.listMeetingRooms({ page: 1, page_size: 100 }),
      oaService.listVehicles({ page: 1, page_size: 100 }),
    ]).then(([rRes, vRes]) => {
      setRooms(rRes.data.list.map((r) => ({ label: `${r.name} (${r.capacity}人)`, value: r.id })));
      setVehicles(vRes.data.list.filter((v) => v.status === 'available').map((v) => ({ label: `${v.plate_no} (${v.brand})`, value: v.id })));
    }).catch((err) => { console.error('[FOIP] 加载资源失败:', err); message.error('加载资源失败'); });
  }, []);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const resources = [];

      if (values.meeting_room_id) {
        resources.push({ resource_type: 'room', resource_id: values.meeting_room_id });
      }
      if (values.vehicle_id) {
        resources.push({ resource_type: 'vehicle', resource_id: values.vehicle_id });
      }
      if (values.catering_note) {
        resources.push({ resource_type: 'catering', resource_id: 0 });
      }

      setSubmitting(true);
      await oaService.createReception({
        visitor_name: values.visitor_name,
        visitor_org: values.visitor_org,
        visitor_count: values.visitor_count,
        date: values.date.format('YYYY-MM-DD'),
        purpose: values.purpose,
        meeting_room_id: values.meeting_room_id,
        vehicle_id: values.vehicle_id,
        resources,
      });
      message.success('接待申请已提交');
      navigate('/oa/receptions');
    } catch (err) {
      console.error('[FOIP] 接待申请失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="接待申请">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 700 }}>
        <Space style={{ width: '100%' }} direction="vertical" size="middle">
          <Card size="small" title="来访信息">
            <Form.Item name="visitor_name" label="来访人姓名" rules={[{ required: true }]}>
              <Input maxLength={128} />
            </Form.Item>
            <Form.Item name="visitor_org" label="来访单位" rules={[{ required: true }]}>
              <Input maxLength={256} />
            </Form.Item>
            <Form.Item name="visitor_count" label="来访人数" rules={[{ required: true }]}>
              <InputNumber min={1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="date" label="来访日期" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="purpose" label="来访事由">
              <Input.TextArea rows={3} />
            </Form.Item>
          </Card>

          <Card size="small" title="资源预约（可选）">
            <Form.Item name="meeting_room_id" label="预约会议室">
              <Select options={rooms} allowClear placeholder="选择会议室" />
            </Form.Item>
            <Form.Item name="vehicle_id" label="预约用车">
              <Select options={vehicles} allowClear placeholder="选择车辆" />
            </Form.Item>
            <Form.Item name="catering_note" label="用餐备注">
              <Input.TextArea rows={2} placeholder="如需用餐，请填写人数和特殊要求" />
            </Form.Item>
          </Card>
        </Space>

        <Form.Item style={{ marginTop: 24 }}>
          <Button type="primary" htmlType="submit" loading={submitting}>
            提交申请
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/receptions')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
