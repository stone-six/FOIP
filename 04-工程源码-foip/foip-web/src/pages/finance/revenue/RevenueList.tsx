import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function RevenueList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '合同', dataIndex: 'contract_code', key: 'contract_code' },
    { title: '确认金额', dataIndex: 'amount', key: 'amount' },
    { title: '确认方式', dataIndex: 'recognition_method', key: 'recognition_method' },
    { title: '期间', dataIndex: 'period', key: 'period' },
    { title: '确认日期', dataIndex: 'recognition_date', key: 'recognition_date', valueType: 'date' },
  ];

  return (
    <ProTable
      headerTitle="收入确认"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
