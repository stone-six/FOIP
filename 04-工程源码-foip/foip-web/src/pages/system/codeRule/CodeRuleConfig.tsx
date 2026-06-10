import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';

export default function CodeRuleConfig() {
  const columns: ProColumns<Record<string, unknown>>[] = [
    { title: '规则名称', dataIndex: 'name', key: 'name' },
    { title: '业务类型', dataIndex: 'biz_type', key: 'biz_type' },
    { title: '前缀', dataIndex: 'prefix', key: 'prefix' },
    { title: '日期格式', dataIndex: 'date_format', key: 'date_format' },
    { title: '流水号长度', dataIndex: 'serial_length', key: 'serial_length' },
    { title: '示例', dataIndex: 'sample', key: 'sample' },
  ];

  return (
    <ProTable
      headerTitle="编码规则配置"
      columns={columns}
      search={{ labelWidth: 'auto' }}
      rowKey="id"
    />
  );
}
