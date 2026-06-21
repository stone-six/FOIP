/**
 * 工时填报 — 完整 CRUD（列表 + 填报/编辑 + 批量提交）
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormDigit, ProFormDatePicker, ProFormTextArea, ProFormSelect } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import projectService from '@/services/project';
import type { Timesheet } from '@/types/project';
import type { PageParams } from '@/types/api';

const statusMap: Record<string, { text: string; color: string }> = {
  draft: { text: '草稿', color: 'default' },
  submitted: { text: '已提交', color: 'processing' },
  approved: { text: '已批准', color: 'success' },
  rejected: { text: '已驳回', color: 'error' },
};

export default function TimesheetEntry() {
  const actionRef = useRef<ActionType>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [formOpen, setFormOpen] = useState(false);

  const columns: ProColumns<Timesheet>[] = [
    { title: '日期', dataIndex: 'date', key: 'date', width: 120, valueType: 'date' },
    { title: '任务ID', dataIndex: 'task_id', key: 'task_id', width: 80 },
    { title: '项目ID', dataIndex: 'project_id', key: 'project_id', width: 80 },
    { title: '工时 (小时)', dataIndex: 'hours', key: 'hours', width: 100,
      render: (_, record) => (record.hours || 0).toFixed(2) },
    { title: '描述', dataIndex: 'description', key: 'description', width: 200, ellipsis: true },
    { title: '状态', dataIndex: 'status', key: 'status', width: 80,
      render: (_, record) => {
        const cfg = statusMap[record.status] || { text: record.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.text}</Tag>;
      },
    },
  ];

  return (
    <>
      <ProTable<Timesheet>
        headerTitle="工时填报"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        rowSelection={{
          selectedRowKeys,
          onChange: (keys) => setSelectedRowKeys(keys as number[]),
          getCheckboxProps: (record) => ({ disabled: record.status !== 'draft' }),
        }}
        tableAlertRender={({ selectedRowKeys }) => `已选 ${selectedRowKeys.length} 项`}
        tableAlertOptionRender={() => (
          <Space>
            <Button size="small" type="primary"
              onClick={async () => {
                try {
                  await projectService.batchSubmitTimesheet(selectedRowKeys);
                  message.success('批量提交成功');
                  actionRef.current?.reload();
                  setSelectedRowKeys([]);
                } catch { message.error('提交失败'); }
              }}>
              批量提交
            </Button>
          </Space>
        )}
        toolBarRender={() => [
          <Button key="add" type="primary" icon={<PlusOutlined />} onClick={() => setFormOpen(true)}>
            填报工时
          </Button>,
        ]}
        request={async (params) => {
          const { current, pageSize, status } = params;
          const res = await projectService.listTimesheets({
            page: current || 1,
            page_size: pageSize || 20,
            status: status || '',
          } as PageParams & { status?: string });
          return {
            data: (res.data as unknown as { list: Timesheet[]; total: number }).list || [],
            total: (res.data as unknown as { list: Timesheet[]; total: number }).total || 0,
            success: true,
          };
        }}
      />

      <ModalForm
        title="填报工时"
        open={formOpen}
        onOpenChange={setFormOpen}
        width={480}
        onFinish={async (values) => {
          try {
            await projectService.createTimesheet({
              ...values,
              hours: Math.round((values.hours as number) * 100),
            });
            message.success('工时已填报');
            actionRef.current?.reload();
            return true;
          } catch { message.error('填报失败'); return false; }
        }}
      >
        <ProFormDatePicker name="date" label="日期" rules={[{ required: true }]} />
        <ProFormText name="project_id" label="项目ID" rules={[{ required: true }]} />
        <ProFormText name="task_id" label="任务ID" />
        <ProFormDigit name="hours" label="工时(小时)" min={0.5} max={24} rules={[{ required: true }]}
          fieldProps={{ step: 0.5, precision: 1 }} />
        <ProFormTextArea name="description" label="工作描述" />
      </ModalForm>
    </>
  );
}
