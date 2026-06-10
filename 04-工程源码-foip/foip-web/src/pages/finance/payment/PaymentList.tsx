import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function PaymentList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '回款单号', dataIndex: 'code', key: 'code' },
    { title: '合同', dataIndex: 'contract_code', key: 'contract_code' },
    { title: '金额', dataIndex: 'amount', key: 'amount' },
    { title: '回款日期', dataIndex: 'payment_date', key: 'payment_date', valueType: 'date' },
    { title: '付款方', dataIndex: 'payer', key: 'payer' },
    { title: '状态', dataIndex: 'status', key: 'status' },
  ];

  return (
    <ProTable
      headerTitle="回款管理"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
