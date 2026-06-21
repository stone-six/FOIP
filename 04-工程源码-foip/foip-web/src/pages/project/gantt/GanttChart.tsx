/**
 * 甘特图组件 — 项目任务时间线可视化
 */
import { useEffect, useState } from 'react';
import { Card, Spin, Empty, Tag, Tooltip, message } from 'antd';
import { ClockCircleOutlined } from '@ant-design/icons';
import projectService from '@/services/project';

interface TaskItem {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: string;
  progress: number;
  assignee_name?: string;
}

interface Props {
  projectId?: string;
  wbsId?: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: '#d9d9d9',
  in_progress: '#1890ff',
  completed: '#52c41a',
  delayed: '#ff4d4f',
};

const DAY_WIDTH = 36;
const ROW_HEIGHT = 40;
const HEADER_HEIGHT = 36;

export default function GanttChart({ projectId, wbsId }: Props) {
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TaskItem[]>([]);

  useEffect(() => {
    if (!projectId && !wbsId) return;
    fetchTasks();
  }, [projectId, wbsId]);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = wbsId
        ? await projectService.listTasks(Number(wbsId))
        : await projectService.listWBS(Number(projectId));
      if (res.data.code === 0) {
        const list = res.data.data?.list || res.data.data || [];
        setTasks(Array.isArray(list) ? list : []);
      }
    } catch {
      message.error('加载任务数据失败');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 80 }} />;
  if (tasks.length === 0) return <Empty description="暂无任务数据" />;

  // Calculate date range
  const dates = tasks.flatMap(t => [t.start_date, t.end_date].filter(Boolean));
  if (dates.length === 0) return <Empty description="任务缺少日期信息" />;

  const sortedDates = dates.sort();
  const minDate = new Date(sortedDates[0]);
  const maxDate = new Date(sortedDates[sortedDates.length - 1]);
  const totalDays = Math.max(Math.ceil((maxDate.getTime() - minDate.getTime()) / 86400000) + 1, 30);

  // Generate day headers
  const dayHeaders: { label: string; isMonth: boolean }[] = [];
  let lastMonth = -1;
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(minDate);
    d.setDate(d.getDate() + i);
    const monthChanged = d.getMonth() !== lastMonth;
    dayHeaders.push({ label: `${d.getMonth() + 1}/${d.getDate()}`, isMonth: monthChanged });
    lastMonth = d.getMonth();
  }

  const getBarStyle = (task: TaskItem) => {
    const start = task.start_date ? new Date(task.start_date) : minDate;
    const end = task.end_date ? new Date(task.end_date) : new Date(minDate.getTime() + 86400000);
    const left = Math.max(0, Math.floor((start.getTime() - minDate.getTime()) / 86400000));
    const width = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
    return {
      left: left * DAY_WIDTH,
      width: width * DAY_WIDTH,
      backgroundColor: STATUS_COLORS[task.status] || '#1890ff',
    };
  };

  return (
    <Card title="甘特图" size="small" extra={
      <Tag icon={<ClockCircleOutlined />}>
        {minDate.toLocaleDateString()} - {maxDate.toLocaleDateString()}
      </Tag>
    }>
      <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 600 }}>
        {/* Header */}
        <div style={{ display: 'flex', borderBottom: '1px solid #f0f0f0' }}>
          <div style={{ width: 200, minWidth: 200, padding: '0 12px', lineHeight: `${HEADER_HEIGHT}px`, fontWeight: 600, borderRight: '1px solid #f0f0f0' }}>
            任务名称
          </div>
          <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
            {dayHeaders.map((d, i) => (
              <div key={i} style={{
                width: DAY_WIDTH, minWidth: DAY_WIDTH, lineHeight: `${HEADER_HEIGHT}px`,
                fontSize: 11, textAlign: 'center', color: d.isMonth ? '#000' : '#999',
                borderRight: d.isMonth ? '1px solid #d9d9d9' : '1px solid #f5f5f5',
                fontWeight: d.isMonth ? 600 : 400,
              }}>
                {d.label}
              </div>
            ))}
          </div>
        </div>

        {/* Task rows */}
        {tasks.map((task, idx) => {
          const barStyle = getBarStyle(task);
          return (
            <div key={task.id || idx} style={{
              display: 'flex', borderBottom: '1px solid #f5f5f5',
              backgroundColor: idx % 2 === 0 ? '#fafafa' : '#fff',
            }}>
              <div style={{
                width: 200, minWidth: 200, padding: '0 12px', lineHeight: `${ROW_HEIGHT}px`,
                borderRight: '1px solid #f0f0f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                <Tooltip title={task.name}>
                  <span style={{ fontSize: 13 }}>{task.name}</span>
                </Tooltip>
                {task.assignee_name && <span style={{ color: '#999', fontSize: 11, marginLeft: 8 }}>{task.assignee_name}</span>}
              </div>
              <div style={{ position: 'relative', flex: 1, height: ROW_HEIGHT }}>
                {/* Grid lines */}
                {dayHeaders.map((d, i) => (
                  <div key={i} style={{
                    position: 'absolute', left: i * DAY_WIDTH, top: 0, width: DAY_WIDTH, height: ROW_HEIGHT,
                    borderRight: '1px solid #f5f5f5',
                  }} />
                ))}
                {/* Bar */}
                <div style={{
                  position: 'absolute', top: 8, height: ROW_HEIGHT - 16,
                  borderRadius: 4, left: barStyle.left, width: barStyle.width,
                  backgroundColor: barStyle.backgroundColor, opacity: 0.85,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#fff', fontSize: 11, fontWeight: 500, minWidth: 40,
                  cursor: 'pointer',
                }}>
                  {task.progress !== undefined && task.progress > 0 ? `${task.progress}%` : ''}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
