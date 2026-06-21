import { useRef, useState } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import { Button, Drawer, message, Popconfirm, Tag, Space, Tabs } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, EyeOutlined, ContactsOutlined } from '@ant-design/icons';
import customerService from '@/services/customer';
import type { Customer, Contact } from '@/types/customer';
import type { PageParams } from '@/types/api';
import { AMOUNT_DIVISOR } from '@/config/constants';
import CustomerDetail from './CustomerDetail';

const levelMap: Record<string, { text: string; color: string }> = {
  vip: { text: 'VIP', color: 'red' },
  gold: { text: '金牌', color: 'gold' },
  normal: { text: '普通', color: 'default' },
};

const statusMap: Record<string, { text: string; color: string }> = {
  active: { text: '活跃', color: 'green' },
  inactive: { text: '停用', color: 'default' },
};

export default function CustomerList() {
  const actionRef = useRef<ActionType>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailId, setDetailId] = useState<number>(0);
  const [contactDrawerOpen, setContactDrawerOpen] = useState(false);
  const [contactCustomerId, setContactCustomerId] = useState<number>(0);

  const columns: ProColumns<Customer>[] = [
    {
      title: '客户编码',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      copyable: true,
    },
    {
      title: '客户名称',
      dataIndex: 'name',
      key: 'name',
      width: 200,
    },
    {
      title: '行业',
      dataIndex: 'industry',
      key: 'industry',
      width: 120,
      valueType: 'select',
      valueEnum: {
        'IT': 'IT',
        '制造业': '制造业',
        '金融': '金融',
        '教育': '教育',
        '医疗': '医疗',
        '政府': '政府',
      },
    },
    {
      title: '地区',
      dataIndex: 'region',
      key: 'region',
      width: 120,
    },
    {
      title: '等级',
      dataIndex: 'level',
      key: 'level',
      width: 100,
      valueType: 'select',
      valueEnum: {
        vip: 'VIP',
        gold: '金牌',
        normal: '普通',
      },
      render: (_, record) => {
        const cfg = levelMap[record.level] || { text: record.level, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 80,
      valueType: 'select',
      valueEnum: {
        active: '活跃',
        inactive: '停用',
      },
      render: (_, record) => {
        const cfg = statusMap[record.status] || { text: record.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '来源',
      dataIndex: 'source',
      key: 'source',
      width: 100,
      search: false,
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      key: 'created_at',
      width: 160,
      valueType: 'dateTime',
      search: false,
    },
    {
      title: '操作',
      key: 'action',
      width: 240,
      search: false,
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => { setDetailId(record.id); setDetailOpen(true); }}
          >
            详情
          </Button>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => { setEditingCustomer(record); setDrawerOpen(true); }}
          >
            编辑
          </Button>
          <Button
            type="link"
            size="small"
            icon={<ContactsOutlined />}
            onClick={() => { setContactCustomerId(record.id); setContactDrawerOpen(true); }}
          >
            联系人
          </Button>
          <Popconfirm
            title="确认删除？"
            onConfirm={async () => {
              await customerService.delete(record.id);
              message.success('删除成功');
              actionRef.current?.reload();
            }}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Customer>
        headerTitle="客户管理"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button
            key="add"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => { setEditingCustomer(null); setDrawerOpen(true); }}
          >
            新增客户
          </Button>,
        ]}
        request={async (params) => {
          const { current, pageSize, keyword, industry, level, status } = params;
          const res = await customerService.list({
            page: current || 1,
            page_size: pageSize || 20,
            keyword: keyword || '',
            industry: industry || '',
            status: status || '',
          } as PageParams & { keyword?: string; industry?: string; status?: string });
          return {
            data: (res.data as unknown as { list: Customer[]; total: number }).list || [],
            total: (res.data as unknown as { list: Customer[]; total: number }).total || 0,
            success: true,
          };
        }}
      />

      {/* Create/Edit Drawer */}
      <CustomerFormDrawer
        open={drawerOpen}
        customer={editingCustomer}
        onClose={() => setDrawerOpen(false)}
        onSuccess={() => {
          setDrawerOpen(false);
          actionRef.current?.reload();
        }}
      />

      {/* Detail Drawer */}
      <CustomerDetail
        open={detailOpen}
        customerId={detailId}
        onClose={() => setDetailOpen(false)}
      />

      {/* Contact Drawer */}
      <ContactDrawer
        open={contactDrawerOpen}
        customerId={contactCustomerId}
        onClose={() => setContactDrawerOpen(false)}
      />
    </>
  );
}

/** Customer Form Drawer for Create/Edit */
function CustomerFormDrawer({
  open,
  customer,
  onClose,
  onSuccess,
}: {
  open: boolean;
  customer: Customer | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [form] = (() => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    const [name, setName] = useState(customer?.name || '');
    const [industry, setIndustry] = useState(customer?.industry || '');
    const [region, setRegion] = useState(customer?.region || '');
    const [level, setLevel] = useState(customer?.level || 'normal');
    const [source, setSource] = useState(customer?.source || '');
    const [address, setAddress] = useState(customer?.address || '');
    const [taxId, setTaxId] = useState(customer?.tax_id || '');

    // Reset on open/close
    const [prevOpen, setPrevOpen] = useState(open);
    if (open !== prevOpen) {
      setPrevOpen(open);
      if (open) {
        setName(customer?.name || '');
        setIndustry(customer?.industry || '');
        setRegion(customer?.region || '');
        setLevel(customer?.level || 'normal');
        setSource(customer?.source || '');
        setAddress(customer?.address || '');
        setTaxId(customer?.tax_id || '');
      }
    }

    return {
      name, setName, industry, setIndustry, region, setRegion,
      level, setLevel, source, setSource, address, setAddress, taxId, setTaxId,
    };
  })();

  const handleSubmit = async () => {
    setLoading(true);
    try {
      if (customer) {
        await customerService.update(customer.id, { name: form.name, industry: form.industry, region: form.region, level: form.level, source: form.source, address: form.address, tax_id: form.taxId });
        message.success('更新成功');
      } else {
        await customerService.create({ name: form.name, industry: form.industry, region: form.region, level: form.level, source: form.source, address: form.address, tax_id: form.taxId });
        message.success('创建成功');
      }
      onSuccess();
    } catch (err) {
      console.error('[FOIP] 保存客户失败:', err);
      message.error('操作失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Drawer
      title={customer ? '编辑客户' : '新增客户'}
      open={open}
      onClose={onClose}
      width={480}
      extra={
        <Button type="primary" loading={loading} onClick={handleSubmit}>
          保存
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label>客户名称 *</label>
          <input
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.name}
            onChange={(e) => form.setName(e.target.value)}
            placeholder="请输入客户名称"
          />
        </div>
        <div>
          <label>行业</label>
          <select
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.industry}
            onChange={(e) => form.setIndustry(e.target.value)}
          >
            <option value="">请选择</option>
            <option value="IT">IT</option>
            <option value="制造业">制造业</option>
            <option value="金融">金融</option>
            <option value="教育">教育</option>
            <option value="医疗">医疗</option>
            <option value="政府">政府</option>
          </select>
        </div>
        <div>
          <label>地区</label>
          <input
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.region}
            onChange={(e) => form.setRegion(e.target.value)}
            placeholder="请输入地区"
          />
        </div>
        <div>
          <label>等级</label>
          <select
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.level}
            onChange={(e) => form.setLevel(e.target.value)}
          >
            <option value="normal">普通</option>
            <option value="gold">金牌</option>
            <option value="vip">VIP</option>
          </select>
        </div>
        <div>
          <label>来源</label>
          <input
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.source}
            onChange={(e) => form.setSource(e.target.value)}
            placeholder="请输入来源"
          />
        </div>
        <div>
          <label>地址</label>
          <input
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.address}
            onChange={(e) => form.setAddress(e.target.value)}
            placeholder="请输入地址"
          />
        </div>
        <div>
          <label>税号</label>
          <input
            style={{ width: '100%', padding: '4px 11px', border: '1px solid #d9d9d9', borderRadius: 6, marginTop: 4 }}
            value={form.taxId}
            onChange={(e) => form.setTaxId(e.target.value)}
            placeholder="请输入税号"
          />
        </div>
      </div>
    </Drawer>
  );
}

/** Contact Management Drawer */
function ContactDrawer({
  open,
  customerId,
  onClose,
}: {
  open: boolean;
  customerId: number;
  onClose: () => void;
}) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactTitle, setContactTitle] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  const loadContacts = async () => {
    if (!customerId) return;
    setLoading(true);
    try {
      const res = await customerService.listContacts(customerId, { page: 1, page_size: 100 });
      setContacts((res.data as unknown as { list: Contact[] }).list || []);
    } catch (err) {
      console.error('[FOIP] 加载联系人失败:', err);
      message.error('加载联系人失败');
    } finally {
      setLoading(false);
    }
  };

  // Reload when drawer opens
  const [prevOpen, setPrevOpen] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) loadContacts();
  }

  const handleAdd = async () => {
    if (!contactName) { message.warning('请输入联系人姓名'); return; }
    try {
      await customerService.createContact(customerId, {
        name: contactName,
        title: contactTitle,
        phone: contactPhone,
        email: contactEmail,
      });
      message.success('添加成功');
      setShowForm(false);
      setContactName('');
      setContactTitle('');
      setContactPhone('');
      setContactEmail('');
      loadContacts();
    } catch (err) {
      console.error('[FOIP] 添加联系人失败:', err);
      message.error('添加失败');
    }
  };

  return (
    <Drawer
      title="联系人管理"
      open={open}
      onClose={onClose}
      width={480}
      extra={
        <Button type="primary" onClick={() => setShowForm(true)}>
          添加联系人
        </Button>
      }
    >
      {showForm && (
        <div style={{ marginBottom: 16, padding: 12, background: '#f5f5f5', borderRadius: 8 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input placeholder="姓名 *" value={contactName} onChange={(e) => setContactName(e.target.value)} style={{ padding: '4px 8px' }} />
            <input placeholder="职位" value={contactTitle} onChange={(e) => setContactTitle(e.target.value)} style={{ padding: '4px 8px' }} />
            <input placeholder="电话" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} style={{ padding: '4px 8px' }} />
            <input placeholder="邮箱" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} style={{ padding: '4px 8px' }} />
            <Space>
              <Button size="small" type="primary" onClick={handleAdd}>确认</Button>
              <Button size="small" onClick={() => setShowForm(false)}>取消</Button>
            </Space>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {contacts.map((c) => (
          <div key={c.id} style={{ padding: '8px 12px', border: '1px solid #f0f0f0', borderRadius: 6 }}>
            <div style={{ fontWeight: 600 }}>{c.name} {c.is_primary && <Tag color="blue">主联系人</Tag>}</div>
            <div style={{ fontSize: 12, color: '#888' }}>{c.title || '—'} | {c.phone || '—'} | {c.email || '—'}</div>
          </div>
        ))}
        {!loading && contacts.length === 0 && <div style={{ textAlign: 'center', color: '#999', padding: 24 }}>暂无联系人</div>}
      </div>
    </Drawer>
  );
}
