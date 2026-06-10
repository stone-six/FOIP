import { useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag } from 'antd';
import oaService from '@/services/oa';
import type { AssetBorrow } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  borrowed: 'blue',
  returned: 'green',
  overdue: 'red',
};

export default function AssetBorrowPage() {
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<AssetBorrow>[] = [
    { title: '资产ID', dataIndex: 'asset_id', key: 'asset_id', width: 100 },
    { title: '用户ID', dataIndex: 'user_id', key: 'user_id', width: 100 },
    {
      title: '领用日期',
      dataIndex: 'borrow_date',
      key: 'borrow_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '预计归还',
      dataIndex: 'expected_return_date',
      key: 'expected_return_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '实际归还',
      dataIndex: 'actual_return_date',
      key: 'actual_return_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
  ];

  return (
    <ProTable<AssetBorrow>
      headerTitle="领用归还记录"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await oaService.listAssetBorrows({
          page: params.current || 1,
          page_size: params.pageSize || 20,
        });
        return { data: res.data.list, total: res.data.total, success: true };
      }}
      rowKey="id"
      search={false}
    />
  );
}
