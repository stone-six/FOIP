import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function ApprovalTemplateList() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '模板名称', dataIndex: 'name', key: 'name' },
    { title: '业务类型', dataIndex: 'biz_type', key: 'biz_type' },
    { title: '版本', dataIndex: 'version', key: 'version' },
    { title: '状态', dataIndex: 'is_active', key: 'is_active', valueType: 'switch' },
  ];

  return (
    <ProTable
      headerTitle="审批流配置"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
