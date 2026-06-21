import { useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, message, Input, Modal } from 'antd';
import oaService from '@/services/oa';
import type { SealBorrow } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  draft: 'default',
  approved: 'blue',
  borrowed: 'orange',
  returned: 'green',
  rejected: 'red',
};

export default function SealBorrowPage() {
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<SealBorrow>[] = [
    { title: '印章ID', dataIndex: 'seal_id', key: 'seal_id', width: 100 },
    { title: '用户ID', dataIndex: 'user_id', key: 'user_id', width: 100 },
    {
      title: '借用日期',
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
    { title: '用途', dataIndex: 'purpose', key: 'purpose', width: 200, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 200,
      search: false,
      render: (_, record) => (
        <Space>
          {record.status === 'approved' && (
            <>
              <Button size="small" type="primary" onClick={() => handleApprove(record.id)}>通过</Button>
              <Button size="small" danger onClick={() => handleReject(record.id)}>驳回</Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const handleApprove = async (id: number) => {
    Modal.confirm({
      title: '审批意见',
      content: <Input.TextArea id="approval-comment" rows={3} placeholder="审批意见（可选）" />,
      onOk: async () => {
        const comment = (document.getElementById('approval-comment') as HTMLTextAreaElement)?.value || '';
        try {
          await oaService.approveSealBorrow(id, comment);
          message.success('已通过');
          actionRef.current?.reload();
        } catch {
          message.error('操作失败');
        }
      },
    });
  };

  const handleReject = async (id: number) => {
    Modal.confirm({
      title: '驳回原因',
      content: <Input.TextArea id="reject-comment" rows={3} placeholder="驳回原因" />,
      onOk: async () => {
        const comment = (document.getElementById('reject-comment') as HTMLTextAreaElement)?.value || '';
        try {
          await oaService.rejectSealBorrow(id, comment);
          message.success('已驳回');
          actionRef.current?.reload();
        } catch (err) {
          console.error('[FOIP] 驳回失败:', err);
          message.error('操作失败');
        }
      },
    });
  };

  return (
    <ProTable<SealBorrow>
      headerTitle="借用记录与审批"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await oaService.listSealBorrowApprovals({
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
