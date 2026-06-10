import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function VoucherList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '凭证号', dataIndex: 'code', key: 'code' },
    { title: '凭证类型', dataIndex: 'voucher_type', key: 'voucher_type' },
    { title: '期间', dataIndex: 'period', key: 'period' },
    { title: '借方合计', dataIndex: 'total_debit', key: 'total_debit' },
    { title: '贷方合计', dataIndex: 'total_credit', key: 'total_credit' },
    { title: '已推送', dataIndex: 'is_pushed', key: 'is_pushed', valueType: 'switch' },
  ];

  return (
    <ProTable
      headerTitle="凭证管理"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
