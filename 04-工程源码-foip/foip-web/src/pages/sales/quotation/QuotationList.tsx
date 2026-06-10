import { useRef, useState, useEffect } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, message, Drawer, Table, InputNumber, Popconfirm, Descriptions, Spin } from 'antd';
import { PlusOutlined, EditOutlined, EyeOutlined, SendOutlined } from '@ant-design/icons';
import quotationService from '@/services/quotation';
import type { Quotation, QuotationItem } from '@/types/quotation';
import type { PageParams } from '@/types/api';
import { AMOUNT_DIVISOR } from '@/config/constants';

const statusMap: Record<string, { text: string; color: string }> = {
  draft: { text: '草稿', color: 'default' },
  submitted: { text: '已提交', color: 'processing' },
  approved: { text: '已批准', color: 'success' },
  rejected: { text: '已驳回', color: 'error' },
};

export default function QuotationList() {
  const actionRef = useRef<ActionType>();
  const [detailId, setDetailId] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const columns: ProColumns<Quotation>[] = [
    { title: '报价编码', dataIndex: 'code', key: 'code', width: 140, copyable: true },
    { title: '客户ID', dataIndex: 'customer_id', key: 'customer_id', width: 80 },
    {
      title: '总金额',
      dataIndex: 'total_amount',
      key: 'total_amount',
      width: 130,
      render: (_, record) => `¥${(record.total_amount / AMOUNT_DIVISOR).toFixed(2)}`,
    },
    {
      title: '成本',
      dataIndex: 'cost_amount',
      key: 'cost_amount',
      width: 130,
      render: (_, record) => `¥${(record.cost_amount / AMOUNT_DIVISOR).toFixed(2)}`,
    },
    {
      title: '毛利',
      dataIndex: 'gross_margin',
      key: 'gross_margin',
      width: 130,
      render: (_, record) => {
        const margin = record.gross_margin / AMOUNT_DIVISOR;
        return <span style={{ color: margin >= 0 ? 'green' : 'red' }}>¥{margin.toFixed(2)}</span>;
      },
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
        approved: '已批准',
        rejected: '已驳回',
      },
      render: (_, record) => {
        const cfg = statusMap[record.status] || { text: record.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
    {
      title: '有效期',
      dataIndex: 'valid_until',
      key: 'valid_until',
      width: 120,
      valueType: 'date',
    },
    {
      title: '操作',
      key: 'action',
      width: 200,
      search: false,
      render: (_, record) => (
        <Space>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setDetailId(record.id)}>详情</Button>
          {record.status === 'draft' && (
            <>
              <Button type="link" size="small" icon={<EditOutlined />} onClick={() => { setEditingId(record.id); setEditOpen(true); }}>编辑</Button>
              <Popconfirm title="确认提交审批？" onConfirm={async () => {
                await quotationService.submit(record.id);
                message.success('已提交审批');
                actionRef.current?.reload();
              }}>
                <Button type="link" size="small" icon={<SendOutlined />}>提交</Button>
              </Popconfirm>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Quotation>
        headerTitle="报价管理"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => { setEditingId(null); setEditOpen(true); }}>
            新增报价单
          </Button>,
        ]}
        request={async (params) => {
          const { current, pageSize, status } = params;
          const res = await quotationService.list({
            page: current || 1,
            page_size: pageSize || 20,
            status: status || '',
          } as PageParams & { status?: string });
          return {
            data: (res.data as unknown as { list: Quotation[]; total: number }).list || [],
            total: (res.data as unknown as { list: Quotation[]; total: number }).total || 0,
            success: true,
          };
        }}
      />

      {detailId && <QuotationDetailDrawer id={detailId} open={!!detailId} onClose={() => setDetailId(null)} />}
      {editOpen && (
        <QuotationEditDrawer
          id={editingId}
          open={editOpen}
          onClose={() => setEditOpen(false)}
          onSuccess={() => { setEditOpen(false); actionRef.current?.reload(); }}
        />
      )}
    </>
  );
}

function QuotationDetailDrawer({ id, open, onClose }: { id: number; open: boolean; onClose: () => void }) {
  const [q, setQ] = useState<Quotation | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open && id) {
      setLoading(true);
      quotationService.getById(id).then((res) => setQ(res.data as unknown as Quotation)).finally(() => setLoading(false));
    }
  }, [open, id]);

  if (!q) return <Drawer title="报价详情" open={open} onClose={onClose} width={700}><Spin /></Drawer>;

  return (
    <Drawer title="报价详情" open={open} onClose={onClose} width={700}>
      <Descriptions column={2} bordered size="small" style={{ marginBottom: 16 }}>
        <Descriptions.Item label="编码">{q.code}</Descriptions.Item>
        <Descriptions.Item label="状态"><Tag color={statusMap[q.status]?.color}>{statusMap[q.status]?.text}</Tag></Descriptions.Item>
        <Descriptions.Item label="总金额">¥{(q.total_amount / AMOUNT_DIVISOR).toFixed(2)}</Descriptions.Item>
        <Descriptions.Item label="成本">¥{(q.cost_amount / AMOUNT_DIVISOR).toFixed(2)}</Descriptions.Item>
        <Descriptions.Item label="毛利">
          <span style={{ color: q.gross_margin >= 0 ? 'green' : 'red' }}>
            ¥{(q.gross_margin / AMOUNT_DIVISOR).toFixed(2)}
          </span>
        </Descriptions.Item>
        <Descriptions.Item label="有效期">{q.valid_until || '—'}</Descriptions.Item>
      </Descriptions>
      <h4>明细行</h4>
      <Table
        dataSource={q.items || []}
        rowKey="id"
        size="small"
        pagination={false}
        columns={[
          { title: '名称', dataIndex: 'name', key: 'name' },
          { title: '类型', dataIndex: 'item_type', key: 'item_type' },
          { title: '单价', dataIndex: 'unit_price', key: 'unit_price', render: (v: number) => `¥${(v / 100).toFixed(2)}` },
          { title: '数量', dataIndex: 'quantity', key: 'quantity' },
          { title: '成本价', dataIndex: 'cost_price', key: 'cost_price', render: (v: number) => `¥${(v / 100).toFixed(2)}` },
          { title: '总价', dataIndex: 'total_price', key: 'total_price', render: (v: number) => `¥${(v / 100).toFixed(2)}` },
        ]}
        summary={() => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0} colSpan={5}><strong>合计</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={1}><strong>¥{(q.total_amount / AMOUNT_DIVISOR).toFixed(2)}</strong></Table.Summary.Cell>
          </Table.Summary.Row>
        )}
      />
    </Drawer>
  );
}

function QuotationEditDrawer({ id, open, onClose, onSuccess }: { id: number | null; open: boolean; onClose: () => void; onSuccess: () => void }) {
  const [customerId, setCustomerId] = useState<number>(0);
  const [items, setItems] = useState<{ item_type: string; name: string; unit_price: number; quantity: number; cost_price: number }[]>([
    { item_type: 'product', name: '', unit_price: 0, quantity: 1, cost_price: 0 },
  ]);
  const [loading, setLoading] = useState(false);

  const totalAmount = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const costAmount = items.reduce((sum, item) => sum + item.cost_price * item.quantity, 0);
  const margin = totalAmount - costAmount;

  const handleSubmit = async () => {
    if (!customerId) { message.warning('请输入客户ID'); return; }
    setLoading(true);
    try {
      if (id) {
        await quotationService.update(id, { customer_id: customerId, items: items as any });
      } else {
        await quotationService.create({ customer_id: customerId, items: items as any });
      }
      message.success(id ? '更新成功' : '创建成功');
      onSuccess();
    } catch {
      message.error('操作失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Drawer title={id ? '编辑报价单' : '新增报价单'} open={open} onClose={onClose} width={700}
      extra={<Button type="primary" loading={loading} onClick={handleSubmit}>保存</Button>}>
      <div style={{ marginBottom: 16 }}>
        <label>客户ID *</label>
        <input type="number" style={{ width: '100%', padding: '4px 8px', marginTop: 4 }} value={customerId || ''}
          onChange={(e) => setCustomerId(Number(e.target.value))} />
      </div>
      <h4>报价明细</h4>
      {items.map((item, idx) => (
        <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
          <select value={item.item_type} onChange={(e) => {
            const newItems = [...items]; newItems[idx].item_type = e.target.value; setItems(newItems);
          }} style={{ width: 80 }}>
            <option value="product">产品</option>
            <option value="labor">人工</option>
            <option value="mixed">混合</option>
          </select>
          <input placeholder="名称" value={item.name} onChange={(e) => {
            const newItems = [...items]; newItems[idx].name = e.target.value; setItems(newItems);
          }} style={{ flex: 2, padding: '4px 8px' }} />
          <InputNumber style={{ width: 100 }} placeholder="单价" value={item.unit_price}
            onChange={(v) => { const newItems = [...items]; newItems[idx].unit_price = v || 0; setItems(newItems); }} />
          <InputNumber style={{ width: 70 }} placeholder="数量" min={1} value={item.quantity}
            onChange={(v) => { const newItems = [...items]; newItems[idx].quantity = v || 1; setItems(newItems); }} />
          <InputNumber style={{ width: 100 }} placeholder="成本" value={item.cost_price}
            onChange={(v) => { const newItems = [...items]; newItems[idx].cost_price = v || 0; setItems(newItems); }} />
          <Button danger size="small" onClick={() => setItems(items.filter((_, i) => i !== idx))}>删除</Button>
        </div>
      ))}
      <Button onClick={() => setItems([...items, { item_type: 'product', name: '', unit_price: 0, quantity: 1, cost_price: 0 }])}>
        添加行
      </Button>
      <div style={{ marginTop: 16, padding: 12, background: '#f5f5f5', borderRadius: 8 }}>
        <div>总金额: ¥{(totalAmount / 100).toFixed(2)}</div>
        <div>总成本: ¥{(costAmount / 100).toFixed(2)}</div>
        <div style={{ color: margin >= 0 ? 'green' : 'red' }}>毛利: ¥{(margin / 100).toFixed(2)}</div>
      </div>
    </Drawer>
  );
}


