import { useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, DatePicker, message } from 'antd';
import { LoginOutlined, LogoutOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import oaService from '@/services/oa';
import type { Attendance } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  normal: 'green',
  late: 'orange',
  early: 'gold',
  absent: 'red',
};

export default function AttendanceRecord() {
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<Attendance>[] = [
    {
      title: '日期',
      dataIndex: 'date',
      key: 'date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '上班打卡',
      dataIndex: 'check_in',
      key: 'check_in',
      width: 180,
      valueType: 'dateTime',
      search: false,
    },
    {
      title: '下班打卡',
      dataIndex: 'check_out',
      key: 'check_out',
      width: 180,
      valueType: 'dateTime',
      search: false,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
  ];

  const handleCheckIn = async () => {
    try {
      await oaService.checkIn();
      message.success('打卡成功');
      actionRef.current?.reload();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      message.error(error?.response?.data?.message || '打卡失败');
    }
  };

  const handleCheckOut = async () => {
    try {
      await oaService.checkOut();
      message.success('签退成功');
      actionRef.current?.reload();
    } catch (err: unknown) {
      const error = err as { response?: { data?: { message?: string } } };
      message.error(error?.response?.data?.message || '签退失败');
    }
  };

  return (
    <ProTable<Attendance>
      headerTitle="考勤记录"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await oaService.listAttendance({
          page: params.current || 1,
          page_size: params.pageSize || 20,
          start_date: (params as Record<string, unknown>).start_date as string,
          end_date: (params as Record<string, unknown>).end_date as string,
        });
        return { data: res.data.list, total: res.data.total, success: true };
      }}
      rowKey="id"
      search={{ labelWidth: 'auto' }}
      toolbarRender={() => [
        <Space key="actions">
          <Button type="primary" icon={<LoginOutlined />} onClick={handleCheckIn}>
            上班打卡
          </Button>
          <Button icon={<LogoutOutlined />} onClick={handleCheckOut}>
            下班打卡
          </Button>
        </Space>,
      ]}
      searchFormRender={() => (
        <Space>
          <DatePicker.RangePicker
            onChange={(dates) => {
              if (dates && dates[0] && dates[1]) {
                actionRef.current?.reload();
              }
            }}
          />
        </Space>
      )}
    />
  );
}
