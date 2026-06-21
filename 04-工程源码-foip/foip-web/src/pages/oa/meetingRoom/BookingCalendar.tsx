import { useState, useEffect, useCallback } from 'react';
import { Card, Select, DatePicker, Table, Tag, Space, message, Spin } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import oaService from '@/services/oa';
import type { MeetingBooking } from '@/types/oa';

interface CalendarBooking extends MeetingBooking {
  room_name: string;
}

export default function BookingCalendar() {
  const [bookings, setBookings] = useState<CalendarBooking[]>([]);
  const [rooms, setRooms] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<number | undefined>(undefined);
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>([
    dayjs().startOf('week'),
    dayjs().endOf('week'),
  ]);

  const fetchCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const [bookingsRes, roomsRes] = await Promise.all([
        oaService.getCalendar({
          start_date: dateRange[0].format('YYYY-MM-DD'),
          end_date: dateRange[1].format('YYYY-MM-DD'),
          room_id: selectedRoom,
        }),
        oaService.listMeetingRooms({ page: 1, page_size: 100 }),
      ]);
      setBookings(bookingsRes.data.bookings || []);
      setRooms(roomsRes.data.list.map((r) => ({ id: r.id, name: r.name })));
    } catch (err) {
      console.error('[FOIP] 获取日历数据失败:', err);
      message.error('获取日历数据失败');
    } finally {
      setLoading(false);
    }
  }, [dateRange, selectedRoom]);

  useEffect(() => {
    fetchCalendar();
  }, [fetchCalendar]);

  const columns = [
    { title: '日期', dataIndex: 'date', key: 'date', width: 120 },
    { title: '会议室', dataIndex: 'room_name', key: 'room_name', width: 150 },
    { title: '主题', dataIndex: 'title', key: 'title', width: 250 },
    {
      title: '时间',
      key: 'time',
      width: 150,
      render: (_: unknown, record: CalendarBooking) => `${record.start_time} - ${record.end_time}`,
    },
    { title: '参会人', dataIndex: 'attendees', key: 'attendees', ellipsis: true },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_: unknown, record: CalendarBooking) => (
        <Tag color={record.status === 'confirmed' ? 'green' : 'red'}>{record.status}</Tag>
      ),
    },
  ];

  return (
    <Card
      title="会议室日历视图"
      extra={
        <Space>
          <Select
            placeholder="全部会议室"
            allowClear
            style={{ width: 160 }}
            value={selectedRoom}
            onChange={setSelectedRoom}
            options={rooms.map((r) => ({ label: r.name, value: r.id }))}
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
        <Table
          dataSource={bookings}
          columns={columns}
          rowKey="id"
          pagination={false}
        />
      </Spin>
    </Card>
  );
}
