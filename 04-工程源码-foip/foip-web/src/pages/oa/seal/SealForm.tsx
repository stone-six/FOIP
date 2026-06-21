import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Select, Button, Card, message } from 'antd';
import oaService from '@/services/oa';

const typeOptions = [
  { label: '公章', value: 'company_seal' },
  { label: '合同章', value: 'contract_seal' },
  { label: '财务章', value: 'finance_seal' },
  { label: '法人章', value: 'legal_seal' },
  { label: '证书', value: 'certificate' },
];

export default function SealForm() {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      await oaService.createSeal(values);
      message.success('印章登记成功');
      navigate('/oa/seals');
    } catch (err) {
      console.error('[FOIP] 印章登记失败:', err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card title="印章登记">
      <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ maxWidth: 500 }}>
        <Form.Item name="name" label="印章名称" rules={[{ required: true }]}>
          <Input maxLength={128} placeholder="如：公司公章" />
        </Form.Item>
        <Form.Item name="type" label="印章类型" rules={[{ required: true }]}>
          <Select options={typeOptions} placeholder="请选择类型" />
        </Form.Item>
        <Form.Item name="custodian_id" label="保管人ID">
          <Input type="number" placeholder="保管人用户ID" />
        </Form.Item>
        <Form.Item>
          <Button type="primary" htmlType="submit" loading={submitting}>
            登记
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => navigate('/oa/seals')}>
            取消
          </Button>
        </Form.Item>
      </Form>
    </Card>
  );
}
