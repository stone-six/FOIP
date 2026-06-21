import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, DatePicker, InputNumber, Button, Card, message } from 'antd';
import oaService from '@/services/oa';

export default function BusinessTripForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const startDate = values.date_range[0].format('YYYY-MM-DD');
      const endDate = values.date_range[1].format('YYYY-MM-DD');
      const days = values.date_range[1].diff(values.date_range[0], 'day') + 1;

      setSubmitting(true);
      await oaService.createBusinessTrip({
        destination: values.destination,
        start_date: startDate,
        end_date: endDate,
        days: values.days || days,
        reason: values.reason,
      });
      message.success('出差申请已提交');
      navigate('/oa/attendance');
    } catch (err) {
      console.error('[FOIP] 出差申请失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="出差申请">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="destination" label="目的地" rules={[{ required: true, message: '请输入目的地' }]}>
          <Input maxLength={256} placeholder="请输入出差目的地" />
        </Form.Item>
        <Form.Item name="date_range" label="出差日期" rules={[{ required: true, message: '请选择日期范围' }]}>
          <DatePicker.RangePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="days" label="天数" rules={[{ required: true, message: '请输入天数' }]}>
          <InputNumber min={1} max={365} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="reason" label="出差事由" rules={[{ required: true, message: '请输入事由' }]}>
          <Input.TextArea rows={4} placeholder="请说明出差事由" />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            提交申请
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate(-1)}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
