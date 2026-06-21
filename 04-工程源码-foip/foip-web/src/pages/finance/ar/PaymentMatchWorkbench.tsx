/**
 * 回款核销工作台
 * 核心功能：将回款记录与计划明细/合同进行多对多核销
 */
import { useRef, useState, useEffect } from 'react';
import { ProTable, ProFormDigit, ProFormSelect, ProFormText } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Button, Card, Modal, InputNumber, Select, message, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined, LinkOutlined } from '@ant-design/icons';
import financeArService from '@/services/finance-ar';
import type { PaymentRecord, PaymentRecordStatus, PaymentMatch, PaymentPlanItem } from '@/types/finance-ar';
import { RECORD_STATUS_CONFIG, PLAN_ITEM_STATUS_CONFIG } from '@/types/finance-ar';

interface MatchFormItem {
  key: string;
  target_type: string;
  target_id: string;
  amount: number;
}

const TARGET_TYPE_OPTIONS = [
  { label: '计划明细', value: 'plan_item' },
  { label: '合同', value: 'contract' },
  { label: '凭证', value: 'voucher' },
];

export default function PaymentMatchWorkbench() {
  const actionRef = useRef<ActionType>();
  const [matchOpen, setMatchOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<PaymentRecord | null>(null);
  const [matchItems, setMatchItems] = useState<MatchFormItem[]>([{ key: '1', target_type: 'plan_item', target_id: '', amount: 0 }]);
  const [planItems, setPlanItems] = useState<{ label: string; value: string }[]>([]);

  const columns: ProColumns<PaymentRecord>[] = [
    { title: '回款编号', dataIndex: 'code', key: 'code', width: 180, copyable: true },
    { title: '合同', dataIndex: 'contract_code', key: 'contract_code', width: 150 },
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 150 },
    { title: '回款金额', dataIndex: 'amount', key: 'amount', width: 130,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}` },
    { title: '未核销', dataIndex: 'unmatched_amount', key: 'unmatched_amount', width: 130,
      render: (_, r) => <span style={{ color: '#faad14', fontWeight: 'bold' }}>¥{(r.unmatched_amount || 0).toLocaleString()}</span> },
    { title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (_, r) => {
        const cfg = RECORD_STATUS_CONFIG[r.status as PaymentRecordStatus];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    { title: '操作', key: 'action', width: 100,
      render: (_, record) => (
        record.status !== 'reversed' && (record.unmatched_amount || 0) > 0 ? (
          <Button type="primary" size="small" icon={<LinkOutlined />}
            onClick={() => openMatch(record)}>核销</Button>
        ) : null
      ),
    },
  ];

  const openMatch = async (record: PaymentRecord) => {
    setSelectedRecord(record);
    setMatchItems([{ key: '1', target_type: 'plan_item', target_id: '', amount: 0 }]);

    // Load plan items for this contract
    try {
      const plansRes = await financeArService.listPaymentPlans({ page: 1, page_size: 100 });
      const plans = plansRes.data?.data?.list || [];
      const items: { label: string; value: string }[] = [];
      for (const plan of plans) {
        if (plan.source_id === record.contract_id) {
          const detailRes = await financeArService.getPaymentPlan(plan.id);
          const detailItems = detailRes.data?.data?.items || [];
          detailItems.forEach((item: PaymentPlanItem) => {
            if (item.status === 'pending' || item.status === 'partial' || item.status === 'overdue') {
              items.push({
                label: `${plan.code} - 第${item.sequence_num}期 (待回 ¥${((item.amount || 0) - (item.received_amount || 0)).toLocaleString()})`,
                value: item.id,
              });
            }
          });
        }
      }
      setPlanItems(items);
    } catch (err) {
      console.error('[FOIP] 加载计划明细失败:', err);
      setPlanItems([]);
    }
    setMatchOpen(true);
  };

  const addMatchRow = () => {
    setMatchItems(prev => [...prev, { key: String(Date.now()), target_type: 'plan_item', target_id: '', amount: 0 }]);
  };

  const removeMatchRow = (key: string) => {
    setMatchItems(prev => prev.filter(m => m.key !== key));
  };

  const updateMatchRow = (key: string, field: string, value: any) => {
    setMatchItems(prev => prev.map(m => m.key === key ? { ...m, [field]: value } : m));
  };

  const handleMatch = async () => {
    if (!selectedRecord) return;
    const totalMatch = matchItems.reduce((s, m) => s + (m.amount || 0), 0);
    if (totalMatch > (selectedRecord.unmatched_amount || 0)) {
      message.error('核销总额超过未核销金额');
      return;
    }
    const items = matchItems.filter(m => m.target_id && m.amount > 0).map(m => ({
      target_type: m.target_type,
      target_id: m.target_id,
      amount: m.amount,
    }));
    if (items.length === 0) {
      message.error('请添加有效的核销项');
      return;
    }
    await financeArService.createPaymentMatch({ record_id: selectedRecord.id, items });
    message.success('核销成功');
    setMatchOpen(false);
    actionRef.current?.reload();
  };

  // Previous match records
  const matchColumns: ProColumns<PaymentMatch>[] = [
    { title: '回款编号', dataIndex: 'record_code', key: 'record_code', width: 180 },
    { title: '回款金额', dataIndex: 'record_amount', key: 'record_amount', width: 120,
      render: (_, r) => `¥${(r.record_amount || 0).toLocaleString()}` },
    { title: '目标类型', dataIndex: 'target_type', key: 'target_type', width: 100 },
    { title: '目标ID', dataIndex: 'target_id', key: 'target_id', width: 200 },
    { title: '核销金额', dataIndex: 'amount', key: 'amount', width: 130,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}` },
    { title: '方式', dataIndex: 'match_type', key: 'match_type', width: 100 },
    { title: '时间', dataIndex: 'matched_at', key: 'matched_at', width: 180 },
    { title: '操作', key: 'action', width: 80,
      render: (_, record) => (
        <Popconfirm title="确定撤销此核销？(24小时内)" onConfirm={async () => {
          await financeArService.deletePaymentMatch(record.id);
          message.success('核销已撤销');
          actionRef.current?.reload();
        }}>
          <a style={{ color: '#ff4d4f' }}>撤销</a>
        </Popconfirm>
      ),
    },
  ];

  return (
    <>
      <Card title="待核销回款" style={{ marginBottom: 24 }}>
        <ProTable<PaymentRecord>
          headerTitle=""
          actionRef={actionRef}
          columns={columns}
          request={async () => {
            const res = await financeArService.getUnmatchedRecords();
            const data = res.data?.code === 0 ? (res.data.data || []) : [];
            return { data, total: data.length, success: true };
          }}
          search={false}
          rowKey="id"
          options={false}
          pagination={{ pageSize: 10 }}
        />
      </Card>

      <Card title="核销记录">
        <ProTable<PaymentMatch>
          headerTitle=""
          columns={matchColumns}
          request={async (params) => {
            const res = await financeArService.listPaymentMatches({
              page: params.current || 1,
              page_size: params.pageSize || 20,
            });
            return {
              data: res.data?.data?.list || [],
              total: res.data?.data?.total || 0,
              success: true,
            };
          }}
          search={false}
          rowKey="id"
        />
      </Card>

      {/* 核销弹窗 */}
      <Modal title="回款核销" open={matchOpen} onCancel={() => setMatchOpen(false)} onOk={handleMatch} width={700}
        okText="确认核销">
        {selectedRecord && (
          <div style={{ marginBottom: 16, padding: '8px 12px', background: '#fafafa', borderRadius: 4 }}>
            回款编号：<strong>{selectedRecord.code}</strong> | 金额：¥{(selectedRecord.amount || 0).toLocaleString()} | 未核销：¥{(selectedRecord.unmatched_amount || 0).toLocaleString()}
          </div>
        )}
        {matchItems.map((item) => (
          <Space key={item.key} style={{ display: 'flex', marginBottom: 8 }} align="baseline">
            <Select
              style={{ width: 120 }}
              value={item.target_type}
              onChange={(v) => updateMatchRow(item.key, 'target_type', v)}
              options={TARGET_TYPE_OPTIONS}
            />
            <Select
              style={{ width: 280 }}
              value={item.target_id || undefined}
              onChange={(v) => updateMatchRow(item.key, 'target_id', v)}
              options={item.target_type === 'plan_item' ? planItems : []}
              placeholder="选择目标"
              showSearch
            />
            <InputNumber
              style={{ width: 150 }}
              placeholder="核销金额"
              min={0}
              precision={2}
              value={item.amount}
              onChange={(v) => updateMatchRow(item.key, 'amount', v || 0)}
              addonBefore="¥"
            />
            {matchItems.length > 1 && (
              <Button type="text" danger icon={<DeleteOutlined />} onClick={() => removeMatchRow(item.key)} />
            )}
          </Space>
        ))}
        <Button type="dashed" onClick={addMatchRow} icon={<PlusOutlined />} block style={{ marginTop: 8 }}>
          添加核销行
        </Button>
      </Modal>
    </>
  );
}
