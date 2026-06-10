import { useRef, useState, useEffect } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, message, InputNumber, DatePicker } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import projectService from '@/services/project';
import type { Timesheet } from '@/types/project';
import type { PageParams } from '@/types/api';
import dayjs from 'dayjs';

const statusMap: Record<string, { text: string; color: string }> = {
  draft: { text: '草稿', color: 'default' },
  submitted: { text: '已提交', color: 'processing' },
  approved: { text: '已批准', color: 'success' },
  rejected: { text: '已驳回', color: 'error' },
};

export default function TimesheetEntry() {
  const actionRef = useRef<ActionType>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<number[]>([]);
  const [dateRange, setDateRange] = useState<[string, string]>([
    dayjs().startOf('week').format('YYYY-MM-DD'),
    dayjs().endOf('week').format('YYYY-MM-DD'),
  ]);

  const columns: ProColumns<Timesheet>[] = [
    {
      title: '日期',
      dataIndex: 'date',
      key: 'date',
      width: 120,
      valueType: 'date',
    },
    { title: '任务ID', dataIndex: 'task_id', key: 'task_id', width: 80 },
    { title: '项目ID', dataIndex: 'project_id', key: 'project_id', width: 80 },
    {
      title: '工时 (小时)',
      dataIndex: 'hours',
      key: 'hours',
      width: 100,
      render: (_, record) => (record.hours / 100).toFixed(2),
    },
    { title: '描述', dataIndex: 'description', key: 'description', width: 200, ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 80,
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
          getCheckboxProps: (record) => ({
            disabled: record.status !== 'draft',
          }),
        }}
        tableAlertRender={({ selectedRowKeys }) => `已选 ${selectedRowKeys.length} 项`}
        tableAlertOptionRender={() => (
          <Space>
            <Button size="small" type="primary"
              onClick={async () => {
                await (projectService as any).batchSubmitTimesheet?.(selectedRowKeys) ||
                  Promise.all(selectedRowKeys.map(id => projectService.submitTimesheet(id)));
                message.success('批量提交成功');
                actionRef.current?.reload();
                setSelectedRowKeys([]);
              }}>
              批量提交
            </Button>
          </Space>
        )}
        toolbar={{
          actions: [
            <Button key="add" type="primary" icon={<PlusOutlined />}
              onClick={() => { /* TODO: open timesheet form */ }}>
              填报工时
            </Button>,
          ],
        }}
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
    </>
  );
}
