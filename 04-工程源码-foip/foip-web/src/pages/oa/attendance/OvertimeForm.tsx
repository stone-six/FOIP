import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, DatePicker, TimePicker, InputNumber, Button, Card, message } from 'antd';
import dayjs from 'dayjs';
import oaService from '@/services/oa';

export default function OvertimeForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const startTime = values.time_range[0].format('HH:mm');
      const endTime = values.time_range[1].format('HH:mm');
      const hours = values.time_range[1].diff(values.time_range[0], 'hour', true);

      setSubmitting(true);
      await oaService.createOvertime({
        date: values.date.format('YYYY-MM-DD'),
        start_time: startTime,
        end_time: endTime,
        hours: values.hours || Math.ceil(hours),
        reason: values.reason,
      });
      message.success('加班申请已提交');
      navigate('/oa/attendance');
    } catch (err) {
      console.error('[FOIP] 加班申请失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="加班申请">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="date" label="加班日期" rules={[{ required: true, message: '请选择日期' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="time_range" label="加班时间" rules={[{ required: true, message: '请选择时间段' }]}>
          <TimePicker.RangePicker format="HH:mm" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="hours" label="小时数" rules={[{ required: true, message: '请输入小时数' }]}>
          <InputNumber min={1} max={24} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="reason" label="加班原因" rules={[{ required: true, message: '请输入原因' }]}>
          <Input.TextArea rows={4} placeholder="请说明加班原因" />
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
