import { useState, useRef } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, message } from 'antd';
import { EyeOutlined } from '@ant-design/icons';
import financeService from '@/services/finance';
import type { Payment, PaymentStatus, PaymentMethod } from '@/types/finance';

const PAYMENT_STATUS_MAP: Record<PaymentStatus, { label: string; color: string }> = {
  confirmed: { label: '已确认', color: 'green' },
  pending: { label: '待确认', color: 'orange' },
  cancelled: { label: '已取消', color: 'default' },
};

const PAYMENT_METHOD_MAP: Record<PaymentMethod, string> = {
  bank_transfer: '银行转账',
  cash: '现金',
  check: '支票',
};

export default function PaymentList() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<Payment>[] = [
    { title: '回款单号', dataIndex: 'code', key: 'code', width: 150, copyable: true },
    {
      title: '合同',
      dataIndex: 'contract_id',
      key: 'contract_id',
      width: 120,
      hideInSearch: false,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 120,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}`,
    },
    {
      title: '回款方式',
      dataIndex: 'method',
      key: 'method',
      width: 100,
      render: (_, r) => PAYMENT_METHOD_MAP[r.method] || r.method,
    },
    {
      title: '回款日期',
      dataIndex: 'payment_date',
      key: 'payment_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, r) => {
        const cfg = PAYMENT_STATUS_MAP[r.status];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    {
      title: '备注',
      dataIndex: 'remark',
      key: 'remark',
      width: 150,
      ellipsis: true,
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      render: (_, r) => (
        <Space>
          <a onClick={() => message.info(`查看回款详情: ${r.code}`)}><EyeOutlined /> 查看</a>
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Payment>
        headerTitle="回款管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeService.listPayments({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            contract_id: params.contract_id as number | undefined,
          });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <ModalForm
            key="add"
            title="新增回款"
            trigger={<a>新增回款</a>}
            open={modalOpen}
            onOpenChange={setModalOpen}
            onFinish={async (values) => {
              await financeService.createPayment(values);
              message.success('回款记录已创建');
              actionRef.current?.reload();
              return true;
            }}
          >
            <ProFormDigit name="contract_id" label="合同ID" rules={[{ required: true }]} />
            <ProFormDigit name="amount" label="金额(元)" rules={[{ required: true }]} min={0} fieldProps={{ precision: 2 }} />
            <ProFormSelect
              name="method"
              label="回款方式"
              options={[
                { label: '银行转账', value: 'bank_transfer' },
                { label: '现金', value: 'cash' },
                { label: '支票', value: 'check' },
              ]}
            />
            <ProFormDatePicker name="payment_date" label="回款日期" rules={[{ required: true }]} />
            <ProFormText name="remark" label="备注" />
          </ModalForm>,
        ]}
      />
    </>
  );
}
