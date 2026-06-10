import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function ExpenseList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '报销单号', dataIndex: 'code', key: 'code' },
    { title: '申请人', dataIndex: 'employee_name', key: 'employee_name' },
    { title: '报销类型', dataIndex: 'expense_type', key: 'expense_type' },
    { title: '金额', dataIndex: 'amount', key: 'amount' },
    { title: '状态', dataIndex: 'status', key: 'status' },
  ];

  return (
    <ProTable
      headerTitle="费用报销"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
