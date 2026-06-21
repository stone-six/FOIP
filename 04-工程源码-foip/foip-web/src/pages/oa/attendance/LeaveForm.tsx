import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Select, DatePicker, InputNumber, Button, Card, message } from 'antd';
import dayjs from 'dayjs';
import oaService from '@/services/oa';

const leaveTypeOptions = [
  { label: '年假', value: 'annual' },
  { label: '病假', value: 'sick' },
  { label: '事假', value: 'personal' },
  { label: '婚假', value: 'marriage' },
  { label: '产假', value: 'maternity' },
  { label: '陪产假', value: 'paternity' },
  { label: '丧假', value: 'bereavement' },
];

export default function LeaveForm() {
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
      await oaService.createLeave({
        type: values.type,
        start_date: startDate,
        end_date: endDate,
        days: values.days || days,
        reason: values.reason,
      });
      message.success('请假申请已提交');
      navigate('/oa/attendance');
    } catch (err) {
      console.error('[FOIP] 请假申请失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="请假申请">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="type" label="请假类型" rules={[{ required: true, message: '请选择类型' }]}>
          <Select options={leaveTypeOptions} placeholder="请选择请假类型" />
        </Form.Item>
        <Form.Item name="date_range" label="请假日期" rules={[{ required: true, message: '请选择日期范围' }]}>
          <DatePicker.RangePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="days" label="天数" rules={[{ required: true, message: '请输入天数' }]}>
          <InputNumber min={1} max={365} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="reason" label="请假原因">
          <Input.TextArea rows={4} placeholder="请说明请假原因" />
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
