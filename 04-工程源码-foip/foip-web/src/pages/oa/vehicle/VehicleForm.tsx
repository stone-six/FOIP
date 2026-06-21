import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, InputNumber, Button, Card, message } from 'antd';
import oaService from '@/services/oa';

export default function VehicleForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await oaService.createVehicle(values);
      message.success('车辆登记成功');
      navigate('/oa/vehicles');
    } catch (err) {
      console.error('[FOIP] 车辆登记失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="车辆登记">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 500 }}>
        <Form.Item name="plate_no" label="车牌号" rules={[{ required: true }]}>
          <Input maxLength={32} placeholder="如：京A12345" />
        </Form.Item>
        <Form.Item name="brand" label="品牌">
          <Input placeholder="如：丰田" />
        </Form.Item>
        <Form.Item name="model" label="型号">
          <Input placeholder="如：凯美瑞" />
        </Form.Item>
        <Form.Item name="seats" label="座位数" rules={[{ required: true }]}>
          <InputNumber min={1} max={50} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            登记
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/vehicles')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
