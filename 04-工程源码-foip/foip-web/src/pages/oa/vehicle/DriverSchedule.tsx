import { useState, useEffect } from 'react';
import { Card, Select, DatePicker, Table, Tag, Space, message, Spin } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import oaService from '@/services/oa';

interface ScheduleRecord {
  id: number;
  driver_id: number;
  vehicle_id: number | null;
  date: string;
  shift: string;
}

export default function DriverSchedule() {
  const [drivers, setDrivers] = useState<{ label: string; value: number }[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<number | undefined>(undefined);
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf('week'), dayjs().endOf('week')]);
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    oaService.listDrivers({ page: 1, page_size: 100 }).then((res) => {
      setDrivers(res.data.list.map((d) => ({ label: d.name, value: d.id })));
    }).catch(() => message.error('加载司机失败'));
  }, []);

  useEffect(() => {
    if (!selectedDriver) return;
    setLoading(true);
    oaService.getDriverSchedule(selectedDriver, {
      start_date: dateRange[0].format('YYYY-MM-DD'),
      end_date: dateRange[1].format('YYYY-MM-DD'),
    }).then((res) => {
      setSchedules(res.data as unknown as ScheduleRecord[]);
    }).catch((err) => { console.error('[FOIP] 加载排班失败:', err); message.error('加载排班失败'); }).finally(() => setLoading(false));
  }, [selectedDriver, dateRange]);

  const columns = [
    { title: '日期', dataIndex: 'date', key: 'date', width: 120 },
    { title: '司机ID', dataIndex: 'driver_id', key: 'driver_id', width: 100 },
    { title: '车辆ID', dataIndex: 'vehicle_id', key: 'vehicle_id', width: 100 },
    {
      title: '班次',
      dataIndex: 'shift',
      key: 'shift',
      width: 100,
      render: (_: unknown, record: ScheduleRecord) => (
        <Tag color={record.shift === 'day' ? 'blue' : 'purple'}>
          {record.shift === 'day' ? '白班' : '夜班'}
        </Tag>
      ),
    },
  ];

  return (
    <Card
      title="司机排班表"
      extra={
        <Space>
          <Select
            placeholder="选择司机"
            style={{ width: 160 }}
            value={selectedDriver}
            onChange={setSelectedDriver}
            options={drivers}
          />
          <DatePicker.RangePicker
            value={dateRange}
            onChange={(dates) => {
              if (dates && dates[0] && dates[1]) setDateRange([dates[0], dates[1]]);
            }}
          />
        </Space>
      }
    >
      <Spin spinning={loading}>
        {selectedDriver ? (
          <Table dataSource={schedules} columns={columns} rowKey="id" pagination={false} />
        ) : (
          <div style={{ textAlign: 'center', color: '#999', padding: 40 }}>请选择司机查看排班</div>
        )}
      </Spin>
    </Card>
  );
}
