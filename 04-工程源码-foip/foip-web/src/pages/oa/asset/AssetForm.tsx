import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Form, Input, Select, InputNumber, DatePicker, Button, Card, message, Spin } from 'antd';
import oaService from '@/services/oa';

const categoryOptions = [
  { label: '电子设备', value: 'electronics' },
  { label: '家具', value: 'furniture' },
  { label: '车辆', value: 'vehicle' },
  { label: '设备', value: 'equipment' },
  { label: '其他', value: 'other' },
];

export default function AssetForm() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const isEdit = !!id;

  useEffect(() => {
    if (isEdit && id) {
      setLoading(true);
      oaService.getAsset(Number(id)).then((res) => {
        form.setFieldsValue(res.data);
      }).catch((err) => { console.error('[FOIP] 加载资产失败:', err); message.error('加载失败'); }).finally(() => setLoading(false));
    }
  }, [id, isEdit, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      if (isEdit && id) {
        await oaService.updateAsset(Number(id), {
          name: values.name,
          category: values.category,
          model: values.model,
          location: values.location,
          purchase_amount: values.purchase_amount,
        });
        message.success('更新成功');
      } else {
        await oaService.createAsset(values);
        message.success('入库成功');
      }
      navigate('/oa/assets');
    } catch (err) {
      console.error('[FOIP] 提交资产表单失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <Spin style={{ display: 'flex', justifyContent: 'center', marginTop: 100 }} />;

  return (
    <Card title={isEdit ? '编辑资产' : '资产入库'}>
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 600 }}>
        <Form.Item name="name" label="资产名称" rules={[{ required: true }]}>
          <Input maxLength={256} />
        </Form.Item>
        <Form.Item name="category" label="资产分类" rules={[{ required: true }]}>
          <Select options={categoryOptions} />
        </Form.Item>
        <Form.Item name="model" label="型号规格">
          <Input />
        </Form.Item>
        <Form.Item name="location" label="存放位置">
          <Input />
        </Form.Item>
        <Form.Item name="purchase_date" label="采购日期">
          <DatePicker style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="purchase_amount" label="采购金额(元)">
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            {isEdit ? '保存' : '入库'}
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/assets')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
