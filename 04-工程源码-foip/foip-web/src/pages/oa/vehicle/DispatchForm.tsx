import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Select, DatePicker, TimePicker, Button, Card, message } from 'antd';
import oaService from '@/services/oa';

export default function DispatchForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);
  const [vehicles, setVehicles] = useState<{ label: string; value: number }[]>([]);
  const [drivers, setDrivers] = useState<{ label: string; value: number }[]>([]);

  useEffect(() => {
    Promise.all([
      oaService.listVehicles({ page: 1, page_size: 100 }),
      oaService.listDrivers({ page: 1, page_size: 100 }),
    ]).then(([vRes, dRes]) => {
      setVehicles(vRes.data.list.filter((v) => v.status === 'available').map((v) => ({ label: `${v.plate_no} (${v.brand} ${v.model})`, value: v.id })));
      setDrivers(dRes.data.list.filter((d) => d.status === 'available').map((d) => ({ label: d.name, value: d.id })));
    }).catch(() => message.error('加载车辆/司机数据失败'));
  }, []);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      const date = values.date.format('YYYY-MM-DD');
      const startTime = values.time_range ? values.time_range[0].format('HH:mm') : '';
      const endTime = values.time_range ? values.time_range[1].format('HH:mm') : '';

      setSubmitting(true);
      await oaService.createDispatch({
        vehicle_id: values.vehicle_id,
        destination: values.destination,
        date,
        start_time: startTime,
        end_time: endTime,
        driver_id: values.driver_id,
      });
      message.success('调度申请已提交');
      navigate('/oa/vehicles');
    } catch (err) {
      console.error('[FOIP] 调度申请失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="用车调度申请">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="vehicle_id" label="车辆" rules={[{ required: true }]}>
          <Select options={vehicles} placeholder="选择车辆" />
        </Form.Item>
        <Form.Item name="driver_id" label="司机">
          <Select options={drivers} allowClear placeholder="选择司机（可选）" />
        </Form.Item>
        <Form.Item name="destination" label="目的地" rules={[{ required: true }]}>
          <Input maxLength={256} />
        </Form.Item>
        <Form.Item name="date" label="用车日期" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="time_range" label="用车时间">
          <TimePicker.RangePicker format="HH:mm" style={{ width: '100%' }} />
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
