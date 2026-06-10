import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function EmployeeList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '员工编码', dataIndex: 'code', key: 'code' },
    { title: '姓名', dataIndex: 'name', key: 'name' },
    { title: '部门', dataIndex: 'org_name', key: 'org_name' },
    { title: '职位', dataIndex: 'position', key: 'position' },
    { title: '入职日期', dataIndex: 'hire_date', key: 'hire_date', valueType: 'date' },
    { title: '状态', dataIndex: 'status', key: 'status' },
  ];

  return (
    <ProTable
      headerTitle="员工管理"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
