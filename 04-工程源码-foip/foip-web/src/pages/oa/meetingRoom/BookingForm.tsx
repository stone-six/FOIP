import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Select, DatePicker, TimePicker, Button, Card, message } from 'antd';
import dayjs from 'dayjs';
import oaService from '@/services/oa';

export default function BookingForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [rooms, setRooms] = useState<{ label: string; value: number }[]>([]);

  useEffect(() => {
    oaService.listMeetingRooms({ page: 1, page_size: 100 }).then((res) => {
      setRooms(res.data.list.filter((r) => r.status === 'available').map((r) => ({ label: `${r.name} (${r.capacity}人)`, value: r.id })));
    }).catch((err) => { console.error('[FOIP] 加载会议室失败:', err); message.error('加载会议室失败'); });
  }, []);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const date = values.date.format('YYYY-MM-DD');
      const startTime = values.time_range[0].format('HH:mm');
      const endTime = values.time_range[1].format('HH:mm');

      setSubmitting(true);
      await oaService.createBooking({
        room_id: values.room_id,
        title: values.title,
        date,
        start_time: startTime,
        end_time: endTime,
        attendees: values.attendees,
      });
      message.success('预约成功');
      navigate('/oa/meeting-rooms');
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      if (error?.response?.data?.message) {
        message.error(error.response.data.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="预约会议室">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="room_id" label="会议室" rules={[{ required: true, message: '请选择会议室' }]}>
          <Select options={rooms} placeholder="请选择会议室" />
        </Form.Item>
        <Form.Item name="title" label="会议主题" rules={[{ required: true, message: '请输入主题' }]}>
          <Input maxLength={256} placeholder="请输入会议主题" />
        </Form.Item>
        <Form.Item name="date" label="日期" rules={[{ required: true, message: '请选择日期' }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="time_range" label="时间段" rules={[{ required: true, message: '请选择时间段' }]}>
          <TimePicker.RangePicker format="HH:mm" minuteStep={30} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="attendees" label="参会人">
          <Input.TextArea rows={3} placeholder='JSON格式用户ID列表，如 [1,2,3]' />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            提交预约
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate(-1)}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
