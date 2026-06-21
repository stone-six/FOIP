/**
 * 回款记录管理页
 * 支持：录入回款、查看核销明细、作废回款
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormDigit, ProFormText, ProFormSelect, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Modal, Descriptions, message, Popconfirm } from 'antd';
import { EyeOutlined, StopOutlined } from '@ant-design/icons';
import financeArService from '@/services/finance-ar';
import type { PaymentRecord, PaymentRecordStatus, PaymentMatch } from '@/types/finance-ar';
import { RECORD_STATUS_CONFIG } from '@/types/finance-ar';

const PAYMENT_METHOD_OPTIONS = [
  { label: '银行转账', value: 'bank_transfer' },
  { label: '支票', value: 'check' },
  { label: '现金', value: 'cash' },
  { label: '承兑汇票', value: 'acceptance' },
  { label: '其他', value: 'other' },
];

export default function PaymentRecordList() {
  const actionRef = useRef<ActionType>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<PaymentRecord | null>(null);
  const [detailMatches, setDetailMatches] = useState<PaymentMatch[]>([]);

  const columns: ProColumns<PaymentRecord>[] = [
    { title: '回款编号', dataIndex: 'code', key: 'code', width: 180, copyable: true },
    { title: '合同', dataIndex: 'contract_code', key: 'contract_code', width: 150, ellipsis: true,
      render: (_, r) => `${r.contract_code || ''} ${r.contract_name || ''}` },
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 150 },
    { title: '金额', dataIndex: 'amount', key: 'amount', width: 130,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}` },
    { title: '付款方式', dataIndex: 'payment_method', key: 'payment_method', width: 100,
      render: (_, r) => PAYMENT_METHOD_OPTIONS.find(o => o.value === r.payment_method)?.label || r.payment_method },
    { title: '付款日期', dataIndex: 'payment_date', key: 'payment_date', width: 120 },
    { title: '已核销', dataIndex: 'matched_amount', key: 'matched_amount', width: 120,
      render: (_, r) => `¥${(r.matched_amount || 0).toLocaleString()}` },
    { title: '未核销', dataIndex: 'unmatched_amount', key: 'unmatched_amount', width: 120,
      render: (_, r) => <span style={{ color: (r.unmatched_amount || 0) > 0 ? '#ff4d4f' : undefined }}>
        ¥{(r.unmatched_amount || 0).toLocaleString()}
      </span> },
    { title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (_, r) => {
        const cfg = RECORD_STATUS_CONFIG[r.status as PaymentRecordStatus];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    { title: '操作', key: 'action', width: 180, fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <a onClick={() => openDetail(record)}><EyeOutlined /> 明细</a>
          {record.status !== 'reversed' && (
            <Popconfirm title="确定作废此回款记录？" onConfirm={() => handleReverse(record.id)}>
              <a style={{ color: '#ff4d4f' }}><StopOutlined /> 作废</a>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const openDetail = async (record: PaymentRecord) => {
    const res = await financeArService.getPaymentRecord(record.id);
    if (res.data?.code === 0 && res.data.data) {
      const d = res.data.data;
      setDetailRecord(d);
      setDetailMatches((d as { matches?: unknown[] }).matches || []);
      setDetailOpen(true);
    }
  };

  const handleReverse = async (id: string) => {
    await financeArService.reversePaymentRecord(id);
    message.success('回款已作废');
    actionRef.current?.reload();
  };

  return (
    <>
      <ProTable<PaymentRecord>
        headerTitle="回款记录"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeArService.listPaymentRecords({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            ...params,
          });
          return {
            data: res.data?.data?.list || [],
            total: res.data?.data?.total || 0,
            success: true,
          };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <ModalForm key="add" title="录入回款" trigger={<a>录入回款</a>}
            onFinish={async (values) => {
              await financeArService.createPaymentRecord(values);
              message.success('回款录入成功');
              actionRef.current?.reload();
              return true;
            }}
          >
            <ProFormText name="contract_id" label="合同ID" rules={[{ required: true }]} />
            <ProFormText name="customer_id" label="客户ID" />
            <ProFormDigit name="amount" label="金额" rules={[{ required: true }]} min={0} fieldProps={{ precision: 2 }} />
            <ProFormDatePicker name="payment_date" label="付款日期" rules={[{ required: true }]} />
            <ProFormSelect name="payment_method" label="付款方式" options={PAYMENT_METHOD_OPTIONS} initialValue="bank_transfer" />
            <ProFormText name="bank_account" label="收款账号" />
            <ProFormText name="payer" label="付款方" />
            <ProFormText name="remark" label="备注" />
          </ModalForm>,
        ]}
      />

      {/* 回款明细弹窗 */}
      <Modal title="回款记录详情" open={detailOpen} onCancel={() => setDetailOpen(false)} footer={null} width={700}>
        {detailRecord && (
          <>
            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="回款编号">{detailRecord.code}</Descriptions.Item>
              <Descriptions.Item label="状态">
                {(() => {
                  const cfg = RECORD_STATUS_CONFIG[detailRecord.status as PaymentRecordStatus];
                  return <Tag color={cfg?.color}>{cfg?.label}</Tag>;
                })()}
              </Descriptions.Item>
              <Descriptions.Item label="金额">¥{(detailRecord.amount || 0).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="已核销">¥{(detailRecord.matched_amount || 0).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="未核销">¥{(detailRecord.unmatched_amount || 0).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="付款日期">{detailRecord.payment_date}</Descriptions.Item>
            </Descriptions>
            <h4>核销记录</h4>
            {detailMatches.length === 0 ? (
              <p style={{ color: '#999' }}>暂无核销记录</p>
            ) : (
              detailMatches.map((m, idx) => (
                <Descriptions key={m.id} bordered size="small" column={2} style={{ marginBottom: idx < detailMatches.length - 1 ? 8 : 0 }}>
                  <Descriptions.Item label="目标类型">{m.target_type}</Descriptions.Item>
                  <Descriptions.Item label="目标ID">{m.target_id}</Descriptions.Item>
                  <Descriptions.Item label="核销金额">¥{(m.amount || 0).toLocaleString()}</Descriptions.Item>
                  <Descriptions.Item label="核销时间">{m.matched_at}</Descriptions.Item>
                </Descriptions>
              ))
            )}
          </>
        )}
      </Modal>
    </>
  );
}
