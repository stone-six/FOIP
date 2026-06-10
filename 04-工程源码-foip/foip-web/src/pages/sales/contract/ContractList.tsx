import { useRef, useState, useEffect } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, message, Popconfirm, Drawer, Descriptions, InputNumber, Spin } from 'antd';
import { PlusOutlined, EditOutlined, EyeOutlined, SendOutlined, CheckCircleOutlined } from '@ant-design/icons';
import contractService from '@/services/contract';
import type { Contract } from '@/types/contract';
import type { PageParams } from '@/types/api';
import { AMOUNT_DIVISOR } from '@/config/constants';

const statusMap: Record<string, { text: string; color: string }> = {
  draft: { text: '草稿', color: 'default' },
  submitted: { text: '已提交', color: 'processing' },
  active: { text: '已签约', color: 'success' },
  completed: { text: '已完成', color: 'green' },
  terminated: { text: '已终止', color: 'error' },
};

export default function ContractList() {
  const actionRef = useRef<ActionType>();
  const [detailId, setDetailId] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const columns: ProColumns<Contract>[] = [
    { title: '合同编码', dataIndex: 'code', key: 'code', width: 140, copyable: true },
    { title: '合同名称', dataIndex: 'name', key: 'name', width: 200 },
    { title: '客户ID', dataIndex: 'customer_id', key: 'customer_id', width: 80 },
    {
      title: '金额',
      dataIndex: 'total_amount',
      key: 'total_amount',
      width: 130,
      render: (_, record) => `¥${(record.total_amount / AMOUNT_DIVISOR).toFixed(2)}`,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 80,
      valueType: 'select',
      valueEnum: {
        draft: '草稿',
        submitted: '已提交',
        active: '已签约',
        completed: '已完成',
        terminated: '已终止',
      },
      render: (_, record) => {
        const cfg = statusMap[record.status] || { text: record.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '签约日期',
      dataIndex: 'signed_at',
      key: 'signed_at',
      width: 120,
      valueType: 'date',
    },
    {
      title: '操作',
      key: 'action',
      width: 280,
      search: false,
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setDetailId(record.id)}>详情</Button>
          {record.status === 'draft' && (
            <>
              <Button type="link" size="small" icon={<EditOutlined />}
                onClick={() => { setEditingId(record.id); setEditOpen(true); }}>编辑</Button>
              <Popconfirm title="确认提交审批？" onConfirm={async () => {
                await contractService.submit(record.id);
                message.success('已提交审批');
                actionRef.current?.reload();
              }}>
                <Button type="link" size="small" icon={<SendOutlined />}>提交</Button>
              </Popconfirm>
            </>
          )}
          {(record.status === 'submitted' || record.status === 'draft') && (
            <Popconfirm title="确认签约？" description="签约将自动创建项目"
              onConfirm={async () => {
                await (contractService as any).sign(record.id, { biz_type: '', manager_id: 1 });
                message.success('签约成功，项目已创建');
                actionRef.current?.reload();
              }}>
              <Button type="link" size="small" icon={<CheckCircleOutlined />}>签约</Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Contract>
        headerTitle="合同管理"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="add" type="primary" icon={<PlusOutlined />}
            onClick={() => { setEditingId(null); setEditOpen(true); }}>
            新增合同
          </Button>,
        ]}
        request={async (params) => {
          const { current, pageSize, status, customer_id } = params;
          const res = await contractService.list({
            page: current || 1,
            page_size: pageSize || 20,
            status: status || '',
            customer_id: customer_id ? Number(customer_id) : undefined,
          } as PageParams & { status?: string; customer_id?: number });
          return {
            data: (res.data as unknown as { list: Contract[]; total: number }).list || [],
            total: (res.data as unknown as { list: Contract[]; total: number }).total || 0,
            success: true,
          };
        }}
      />
      {detailId && <ContractDetailDrawer id={detailId} open={!!detailId} onClose={() => setDetailId(null)} />}
      {editOpen && (
        <ContractEditDrawer id={editingId} open={editOpen} onClose={() => setEditOpen(false)}
          onSuccess={() => { setEditOpen(false); actionRef.current?.reload(); }} />
      )}
    </>
  );
}

function ContractDetailDrawer({ id, open, onClose }: { id: number; open: boolean; onClose: () => void }) {
  const [c, setC] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && id) {
      setLoading(true);
      contractService.getById(id).then((res) => setC(res.data as unknown as Contract)).finally(() => setLoading(false));
    }
  }, [open, id]);

  if (!c) return <Drawer title="合同详情" open={open} onClose={onClose} width={600}><Spin /></Drawer>;

  return (
    <Drawer title="合同详情" open={open} onClose={onClose} width={600}>
      <Descriptions column={2} bordered size="small">
        <Descriptions.Item label="编码">{c.code}</Descriptions.Item>
        <Descriptions.Item label="名称">{c.name}</Descriptions.Item>
        <Descriptions.Item label="客户ID">{c.customer_id}</Descriptions.Item>
        <Descriptions.Item label="金额">¥{(c.total_amount / AMOUNT_DIVISOR).toFixed(2)}</Descriptions.Item>
        <Descriptions.Item label="状态"><Tag color={statusMap[c.status]?.color}>{statusMap[c.status]?.text}</Tag></Descriptions.Item>
        <Descriptions.Item label="签约日期">{c.signed_at || '—'}</Descriptions.Item>
        <Descriptions.Item label="开始日期">{c.start_date || '—'}</Descriptions.Item>
        <Descriptions.Item label="结束日期">{c.end_date || '—'}</Descriptions.Item>
      </Descriptions>
    </Drawer>
  );
}

function ContractEditDrawer({ id, open, onClose, onSuccess }: { id: number | null; open: boolean; onClose: () => void; onSuccess: () => void }) {
  const [name, setName] = useState('');
  const [customerId, setCustomerId] = useState<number>(0);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!name || !customerId) { message.warning('请填写必填项'); return; }
    setLoading(true);
    try {
      if (id) {
        await contractService.update(id, { name, total_amount: totalAmount });
      } else {
        await contractService.create({ customer_id: customerId, name, total_amount: totalAmount });
      }
      message.success(id ? '更新成功' : '创建成功');
      onSuccess();
    } catch { message.error('操作失败'); } finally { setLoading(false); }
  };

  return (
    <Drawer title={id ? '编辑合同' : '新增合同'} open={open} onClose={onClose} width={480}
      extra={<Button type="primary" loading={loading} onClick={handleSubmit}>保存</Button>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div><label>合同名称 *</label>
          <input style={{ width: '100%', padding: '4px 8px', marginTop: 4 }} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div><label>客户ID *</label>
          <input type="number" style={{ width: '100%', padding: '4px 8px', marginTop: 4 }} value={customerId || ''}
            onChange={(e) => setCustomerId(Number(e.target.value))} />
        </div>
        <div><label>合同金额 (分)</label>
          <InputNumber style={{ width: '100%', marginTop: 4 }} value={totalAmount} onChange={(v) => setTotalAmount(v || 0)} />
        </div>
      </div>
    </Drawer>
  );
}

