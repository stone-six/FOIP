import { useState } from 'react';
import { Card, DatePicker, Space, Statistic, Row, Col, Spin, message } from 'antd';
import { ClockCircleOutlined, CheckCircleOutlined, WarningOutlined, RiseOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import oaService from '@/services/oa';

export default function AttendanceReport() {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  const handleDateChange = async (dates: [dayjs.Dayjs | null, dayjs.Dayjs | null] | null) => {
    if (!dates || !dates[0] || !dates[1]) return;
    setLoading(true);
    try {
      const res = await oaService.getAttendanceReport({
        start_date: dates[0].format('YYYY-MM-DD'),
        end_date: dates[1].format('YYYY-MM-DD'),
      });
      setReport(res.data);
    } catch (err) {
      console.error('[FOIP] 获取考勤报表失败:', err);
      message.error('获取报表失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <Card title="考勤统计报表">
        <Space style={{ marginBottom: 24 }}>
          <DatePicker.RangePicker onChange={handleDateChange} />
        </Space>

        {loading ? (
          <Spin style={{ display: 'flex', justifyContent: 'center', padding: 40 }} />
        ) : report ? (
          <Row gutter={16}>
            <Col span={6}>
              <Statistic
                title="总天数"
                value={report.total_days as number}
                prefix={<ClockCircleOutlined />}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="出勤率"
                value={report.attendance_rate as number}
                suffix="%"
                precision={1}
                prefix={<CheckCircleOutlined />}
                valueStyle={{ color: '#3f8600' }}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="迟到次数"
                value={report.late_days as number}
                prefix={<WarningOutlined />}
                valueStyle={{ color: '#cf1322' }}
              />
            </Col>
            <Col span={6}>
              <Statistic
                title="加班时长(h)"
                value={report.overtime_hours as number}
                prefix={<RiseOutlined />}
              />
            </Col>
            <Col span={6} style={{ marginTop: 16 }}>
              <Statistic title="正常出勤" value={report.normal_days as number} />
            </Col>
            <Col span={6} style={{ marginTop: 16 }}>
              <Statistic title="早退次数" value={report.early_days as number} />
            </Col>
            <Col span={6} style={{ marginTop: 16 }}>
              <Statistic title="缺勤天数" value={report.absent_days as number} />
            </Col>
          </Row>
        ) : (
          <div style={{ textAlign: 'center', color: '#999', padding: 40 }}>
            请选择日期范围查看考勤报表
          </div>
        )}
      </Card>
    </div>
  );
}
