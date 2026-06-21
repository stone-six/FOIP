/**
 * 接待管理 — 完整 CRUD（列表 + 新增 + 审批 + 详情）
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormDigit, ProFormDatePicker, ProFormTextArea, ProFormSelect } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Modal, message, Input } from 'antd';
import { PlusOutlined, EyeOutlined } from '@ant-design/icons';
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
  const [createOpen, setCreateOpen] = useState(false);

  const columns: ProColumns<Reception>[] = [
    { title: '来访人', dataIndex: 'visitor_name', key: 'visitor_name', width: 120 },
    { title: '来访单位', dataIndex: 'visitor_org', key: 'visitor_org', width: 200, ellipsis: true },
    { title: '人数', dataIndex: 'visitor_count', key: 'visitor_count', width: 60, search: false },
    { title: '日期', dataIndex: 'date', key: 'date', width: 120, valueType: 'date' },
    { title: '事由', dataIndex: 'purpose', key: 'purpose', width: 200, ellipsis: true, search: false },
    { title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag> },
    {
      title: '操作', key: 'actions', width: 200, search: false, fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleView(record.id)}><EyeOutlined /> 详情</Button>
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
    } catch (err) {
      console.error('[FOIP] 获取接待详情失败:', err);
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
        } catch (err) { console.error('[FOIP] 审批接待失败:', err); message.error('操作失败'); }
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
        } catch (err) { console.error('[FOIP] 驳回接待失败:', err); message.error('操作失败'); }
      },
    });
  };

  return (
    <>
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
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            新增接待
          </Button>,
        ]}
      />

      <ModalForm
        title="新增接待申请"
        open={createOpen}
        onOpenChange={setCreateOpen}
        width={500}
        onFinish={async (values) => {
          try {
            await oaService.createReception(values);
            message.success('接待申请已创建');
            actionRef.current?.reload();
            return true;
          } catch (err) { console.error('[FOIP] 创建接待失败:', err); message.error('创建失败'); return false; }
        }}
      >
        <ProFormText name="visitor_name" label="来访人" rules={[{ required: true }]} />
        <ProFormText name="visitor_org" label="来访单位" rules={[{ required: true }]} />
        <ProFormDigit name="visitor_count" label="来访人数" min={1} initialValue={1} />
        <ProFormDatePicker name="date" label="接待日期" rules={[{ required: true }]} />
        <ProFormTextArea name="purpose" label="接待事由" />
      </ModalForm>
    </>
  );
}
