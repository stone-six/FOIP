import { useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Modal, message, Input } from 'antd';
import oaService from '@/services/oa';
import type { Reception } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  draft: 'default',
  submitted: 'blue',
  approved: 'green',
  rejected: 'red',
};

export default function ReceptionList() {
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<Reception>[] = [
    { title: '来访人', dataIndex: 'visitor_name', key: 'visitor_name', width: 120 },
    { title: '来访单位', dataIndex: 'visitor_org', key: 'visitor_org', width: 200, ellipsis: true },
    { title: '人数', dataIndex: 'visitor_count', key: 'visitor_count', width: 60, search: false },
    { title: '日期', dataIndex: 'date', key: 'date', width: 120, valueType: 'date' },
    { title: '事由', dataIndex: 'purpose', key: 'purpose', width: 200, ellipsis: true, search: false },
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
          <Button size="small" onClick={() => handleView(record.id)}>详情</Button>
          {record.status === 'submitted' && (
            <>
              <Button size="small" type="primary" onClick={() => handleApprove(record.id)}>通过</Button>
              <Button size="small" danger onClick={() => handleReject(record.id)}>驳回</Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  const handleView = async (id: number) => {
    try {
      const res = await oaService.getReception(id);
      Modal.info({
        title: '接待详情',
        content: (
          <div>
            <p>来访人：{res.data.visitor_name}</p>
            <p>来访单位：{res.data.visitor_org}</p>
            <p>人数：{res.data.visitor_count}</p>
            <p>日期：{res.data.date}</p>
            <p>事由：{res.data.purpose}</p>
            <p>状态：{res.data.status}</p>
            {res.data.resources && res.data.resources.length > 0 && (
              <>
                <p>关联资源：</p>
                <ul>
                  {(res.data.resources as Array<Record<string, unknown>>).map((r, i) => (
                    <li key={i}>{r.resource_type as string}: {r.resource_id as number}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ),
        width: 500,
      });
    } catch {
      message.error('获取详情失败');
    }
  };

  const handleApprove = (id: number) => {
    Modal.confirm({
      title: '审批意见',
      content: <Input.TextArea id="approval-comment" rows={3} placeholder="审批意见（可选）" />,
      onOk: async () => {
        const comment = (document.getElementById('approval-comment') as HTMLTextAreaElement)?.value || '';
        try {
          await oaService.approveReception(id, comment);
          message.success('已通过');
          actionRef.current?.reload();
        } catch { message.error('操作失败'); }
      },
    });
  };

  const handleReject = (id: number) => {
    Modal.confirm({
      title: '驳回原因',
      content: <Input.TextArea id="reject-comment" rows={3} placeholder="驳回原因" />,
      onOk: async () => {
        const comment = (document.getElementById('reject-comment') as HTMLTextAreaElement)?.value || '';
        try {
          await oaService.rejectReception(id, comment);
          message.success('已驳回');
          actionRef.current?.reload();
        } catch { message.error('操作失败'); }
      },
    });
  };

  return (
    <ProTable<Reception>
      headerTitle="接待管理"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await oaService.listReceptionApprovals({
          page: params.current || 1,
          page_size: params.pageSize || 20,
        });
        return { data: res.data.list, total: res.data.total, success: true };
      }}
      rowKey="id"
      search={{ labelWidth: 'auto' }}
    />
  );
}
