import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function BusinessTypeConfig() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '类型编码', dataIndex: 'code', key: 'code' },
    { title: '类型名称', dataIndex: 'name', key: 'name' },
    { title: '需要工时', dataIndex: 'require_timesheet', key: 'require_timesheet', valueType: 'switch' },
    { title: '状态', dataIndex: 'is_active', key: 'is_active', valueType: 'switch' },
  ];

  return (
    <ProTable
      headerTitle="业务类型配置"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
