import { useEffect, useState } from 'react';
import { Drawer, Tabs, Descriptions, Tag, Spin, Table, message } from 'antd';
import customerService from '@/services/customer';
import opportunityService from '@/services/opportunity';
import contractService from '@/services/contract';
import type { Customer, Contact } from '@/types/customer';
import type { Opportunity } from '@/types/opportunity';
import type { Contract } from '@/types/contract';

interface Props {
  open: boolean;
  customerId: number;
  onClose: () => void;
}

export default function CustomerDetail({ open, customerId, onClose }: Props) {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && customerId) {
      loadData();
    }
  }, [open, customerId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [custRes, contactRes, oppRes, ctrRes] = await Promise.all([
        customerService.getById(customerId),
        customerService.listContacts(customerId, { page: 1, page_size: 50 }),
        opportunityService.list({ page: 1, page_size: 50 }),
        contractService.list({ page: 1, page_size: 50, customer_id: customerId }),
      ]);
      setCustomer(custRes.data as unknown as Customer);
      setContacts((contactRes.data as unknown as { list: Contact[] }).list || []);
      setOpportunities((oppRes.data as unknown as { list: Opportunity[] }).list || []);
      setContracts((ctrRes.data as unknown as { list: Contract[] }).list || []);
    } catch (err) {
      console.error('[FOIP] 加载客户详情失败:', err);
      message.error('加载客户详情失败');
    } finally {
      setLoading(false);
    }
  };

  if (!customer) {
    return (
      <Drawer title="客户详情" open={open} onClose={onClose} width={720}>
        <Spin />
      </Drawer>
    );
  }

  const tabItems = [
    {
      key: 'basic',
      label: '基本信息',
      children: (
        <Descriptions column={2} bordered size="small">
          <Descriptions.Item label="客户编码">{customer.code}</Descriptions.Item>
          <Descriptions.Item label="客户名称">{customer.name}</Descriptions.Item>
          <Descriptions.Item label="行业">{customer.industry || '—'}</Descriptions.Item>
          <Descriptions.Item label="地区">{customer.region || '—'}</Descriptions.Item>
          <Descriptions.Item label="等级">
            <Tag color={customer.level === 'vip' ? 'red' : customer.level === 'gold' ? 'gold' : 'default'}>
              {customer.level}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color={customer.status === 'active' ? 'green' : 'default'}>{customer.status === 'active' ? '活跃' : '停用'}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="来源">{customer.source || '—'}</Descriptions.Item>
          <Descriptions.Item label="税号">{customer.tax_id || '—'}</Descriptions.Item>
          <Descriptions.Item label="地址" span={2}>{customer.address || '—'}</Descriptions.Item>
          <Descriptions.Item label="创建时间">{customer.created_at}</Descriptions.Item>
          <Descriptions.Item label="更新时间">{customer.updated_at}</Descriptions.Item>
        </Descriptions>
      ),
    },
    {
      key: 'contacts',
      label: `联系人 (${contacts.length})`,
      children: (
        <Table
          dataSource={contacts}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: '姓名', dataIndex: 'name', key: 'name' },
            { title: '职位', dataIndex: 'title', key: 'title' },
            { title: '电话', dataIndex: 'phone', key: 'phone' },
            { title: '邮箱', dataIndex: 'email', key: 'email' },
            {
              title: '主联系人',
              dataIndex: 'is_primary',
              key: 'is_primary',
              render: (v: boolean) => v ? <Tag color="blue">是</Tag> : '—',
            },
          ]}
        />
      ),
    },
    {
      key: 'opportunities',
      label: `商机 (${opportunities.length})`,
      children: (
        <Table
          dataSource={opportunities}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: '编码', dataIndex: 'code', key: 'code' },
            { title: '名称', dataIndex: 'name', key: 'name' },
            {
              title: '阶段',
              dataIndex: 'stage',
              key: 'stage',
              render: (v: string) => <Tag>{v}</Tag>,
            },
            {
              title: '金额',
              dataIndex: 'amount',
              key: 'amount',
              render: (v: number) => `¥${(v || 0).toFixed(2)}`,
            },
            { title: '赢率', dataIndex: 'win_rate', key: 'win_rate', render: (v: number) => `${v}%` },
          ]}
        />
      ),
    },
    {
      key: 'contracts',
      label: `合同 (${contracts.length})`,
      children: (
        <Table
          dataSource={contracts}
          rowKey="id"
          pagination={false}
          size="small"
          columns={[
            { title: '编码', dataIndex: 'code', key: 'code' },
            { title: '名称', dataIndex: 'name', key: 'name' },
            {
              title: '金额',
              dataIndex: 'total_amount',
              key: 'total_amount',
              render: (v: number) => `¥${(v || 0).toFixed(2)}`,
            },
            {
              title: '状态',
              dataIndex: 'status',
              key: 'status',
              render: (v: string) => <Tag color={v === 'active' ? 'green' : 'default'}>{v}</Tag>,
            },
          ]}
        />
      ),
    },
  ];

  return (
    <Drawer title="客户详情" open={open} onClose={onClose} width={720}>
      <Spin spinning={loading}>
        <Tabs items={tabItems} />
      </Spin>
    </Drawer>
  );
}
