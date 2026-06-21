import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Form, Input, Select, Button, Card, message, Spin } from 'antd';
import DOMPurify from 'dompurify';
import oaService from '@/services/oa';

const typeOptions = [
  { label: '通知', value: 'notice' },
  { label: '政策', value: 'policy' },
  { label: '活动', value: 'activity' },
  { label: '紧急', value: 'emergency' },
];

export default function AnnouncementForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isEdit = !!id;

  useEffect(() => {
    if (isEdit && id) {
      setLoading(true);
      oaService.getAnnouncement(Number(id)).then((res) => {
        form.setFieldsValue(res.data);
      }).catch((err) => {
        console.error('[FOIP] 加载公告失败:', err);
        message.error('加载公告失败');
      }).finally(() => setLoading(false));
    }
  }, [id, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      // Sanitize HTML content before submission to prevent XSS
      if (values.content) {
        values.content = DOMPurify.sanitize(values.content, {
          ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'br', 'ul', 'ol', 'li', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'span', 'div'],
          ALLOWED_ATTR: ['href', 'title', 'target', 'class'],
        });
      }
      setSubmitting(true);
      if (isEdit) {
        await oaService.updateAnnouncement(Number(id), values);
        message.success('更新成功');
      } else {
        await oaService.createAnnouncement(values);
        message.success('发布成功');
      }
      navigate('/oa/announcements');
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'errorFields' in (err as Record<string, unknown>)) {
        return; // form validation error, already displayed by Ant Design
      }
      console.error('[FOIP] 提交公告失败:', err);
      message.error('提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spin style={{ display: 'flex', justifyContent: 'center', marginTop: 100 }} />;

  return (
    <Card title={isEdit ? '编辑公告' : '发布公告'}>
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 800 }}>
        <Form.Item name="title" label="标题" rules={[{ required: true, message: '请输入标题' }]}>
          <Input maxLength={256} placeholder="请输入公告标题" />
        </Form.Item>
        <Form.Item name="type" label="类型" rules={[{ required: true, message: '请选择类型' }]}>
          <Select options={typeOptions} placeholder="请选择公告类型" />
        </Form.Item>
        <Form.Item name="content" label="内容" rules={[{ required: true, message: '请输入内容' }]}>
          <Input.TextArea rows={12} placeholder="支持富文本 HTML" />
        </Form.Item>
        <Form.Item name="visible_scope" label="可见范围" tooltip='JSON格式配置，如 {"all":true} 全员可见，或 {"dept_ids":[1,2],"role_ids":["manager"]}'>
          <Input.TextArea rows={3} placeholder='{"all":true}' />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            {isEdit ? '保存' : '发布'}
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/announcements')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
