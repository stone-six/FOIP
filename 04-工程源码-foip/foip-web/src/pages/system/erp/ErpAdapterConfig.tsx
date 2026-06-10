import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function ErpAdapterConfig() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '配置名称', dataIndex: 'name', key: 'name' },
    { title: 'ERP 类型', dataIndex: 'erp_type', key: 'erp_type' },
    { title: '连接地址', dataIndex: 'endpoint', key: 'endpoint' },
    { title: '状态', dataIndex: 'is_active', key: 'is_active', valueType: 'switch' },
    { title: '最后测试', dataIndex: 'last_test_at', key: 'last_test_at', valueType: 'dateTime' },
  ];

  return (
    <ProTable
      headerTitle="ERP 连接配置"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
