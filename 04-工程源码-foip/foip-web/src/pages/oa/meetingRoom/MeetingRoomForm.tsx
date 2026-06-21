import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Form, Input, InputNumber, Button, Card, message, Spin, Select } from 'antd';
import oaService from '@/services/oa';

export default function MeetingRoomForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isEdit = !!id;

  useEffect(() => {
    if (isEdit && id) {
      setLoading(true);
      // Load room data - would need a GET endpoint; using list as workaround
      oaService.listMeetingRooms({ page: 1, page_size: 100 }).then((res) => {
        const room = res.data.list.find((r) => r.id === Number(id));
        if (room) form.setFieldsValue(room);
      }).catch((err) => {
        console.error('[FOIP] 加载会议室失败:', err);
        message.error('加载失败');
      }).finally(() => setLoading(false));
    }
  }, [id, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && id) {
        await oaService.updateMeetingRoom(Number(id), values);
        message.success('更新成功');
      } else {
        await oaService.createMeetingRoom(values);
        message.success('创建成功');
      }
      navigate('/oa/meeting-rooms');
    } catch (err) {
      console.error('[FOIP] 提交会议室失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spin style={{ display: 'flex', justifyContent: 'center', marginTop: 100 }} />;

  return (
    <Card title={isEdit ? '编辑会议室' : '新增会议室'}>
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="name" label="会议室名称" rules={[{ required: true, message: '请输入名称' }]}>
          <Input maxLength={128} />
        </Form.Item>
        <Form.Item name="location" label="位置">
          <Input maxLength={256} placeholder="3楼A区301" />
        </Form.Item>
        <Form.Item name="capacity" label="容纳人数" rules={[{ required: true, message: '请输入容量' }]}>
          <InputNumber min={1} max={500} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="equipment" label="设备清单">
          <Input.TextArea rows={4} placeholder="投影仪, 白板, 视频会议系统, 音响" />
        </Form.Item>
        {isEdit && (
          <Form.Item name="status" label="状态">
            <Select
              options={[
                { label: '可用', value: 'available' },
                { label: '占用中', value: 'occupied' },
                { label: '维护中', value: 'maintenance' },
              ]}
            />
          </Form.Item>
        )}
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            {isEdit ? '保存' : '创建'}
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/meeting-rooms')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
