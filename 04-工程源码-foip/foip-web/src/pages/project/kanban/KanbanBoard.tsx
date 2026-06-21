/**
 * 看板组件 — 项目任务状态可视化（Kanban 列）
 */
import { useEffect, useState } from 'react';
import { Card, Spin, Empty, Tag, Avatar, message, Typography } from 'antd';
import { UserOutlined, CalendarOutlined } from '@ant-design/icons';
import projectService from '@/services/project';

const { Text } = Typography;

interface KanbanTask {
  id: string;
  name: string;
  status: string;
  priority: string;
  assignee_id: string;
  assignee_name?: string;
  start_date: string;
  end_date: string;
}

interface Column {
  key: string;
  title: string;
  color: string;
  tasks: KanbanTask[];
}

const COLUMN_DEFS: Omit<Column, 'tasks'>[] = [
  { key: 'pending', title: '待开始', color: '#d9d9d9' },
  { key: 'in_progress', title: '进行中', color: '#1890ff' },
  { key: 'review', title: '待审核', color: '#faad14' },
  { key: 'completed', title: '已完成', color: '#52c41a' },
];

const PRIORITY_COLORS: Record<string, string> = {
  high: '#ff4d4f',
  medium: '#faad14',
  low: '#52c41a',
};

interface Props {
  projectId?: string;
  wbsId?: string;
}

export default function KanbanBoard({ projectId, wbsId }: Props) {
  const [loading, setLoading] = useState(true);
  const [columns, setColumns] = useState<Column[]>(
    COLUMN_DEFS.map(col => ({ ...col, tasks: [] }))
  );

  useEffect(() => {
    if (!projectId && !wbsId) return;
    fetchTasks();
  }, [projectId, wbsId]);

  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = wbsId
        ? await projectService.listTasks(Number(wbsId))
        : await projectService.listTasksByProject(Number(projectId));
      if (res.data.code === 0) {
        const list: KanbanTask[] = res.data.data?.list || res.data.data || [];
        const newCols = COLUMN_DEFS.map(col => ({
          ...col,
          tasks: list.filter((t: KanbanTask) => t.status === col.key || (!t.status && col.key === 'pending')),
        }));
        setColumns(newCols);
      }
    } catch {
      message.error('加载看板数据失败');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 80 }} />;

  const totalTasks = columns.reduce((sum, col) => sum + col.tasks.length, 0);
  if (totalTasks === 0) return <Empty description="暂无任务数据" />;

  return (
    <div style={{ display: 'flex', gap: 16, overflowX: 'auto', paddingBottom: 8 }}>
      {columns.map(col => (
        <div key={col.key} style={{ flex: 1, minWidth: 240 }}>
          <Card
            size="small"
            title={
              <span>
                <span style={{
                  display: 'inline-block', width: 10, height: 10, borderRadius: '50%',
                  backgroundColor: col.color, marginRight: 8,
                }} />
                {col.title}
                <Tag style={{ marginLeft: 8 }}>{col.tasks.length}</Tag>
              </span>
            }
            bodyStyle={{ padding: 8, minHeight: 200, backgroundColor: '#f5f5f5' }}
          >
            {col.tasks.map(task => (
              <Card
                key={task.id}
                size="small"
                style={{ marginBottom: 8, cursor: 'pointer' }}
                bodyStyle={{ padding: 10 }}
                hoverable
              >
                <div style={{ fontWeight: 500, marginBottom: 6, fontSize: 13 }}>
                  {task.name}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Space size={4}>
                    {task.priority && (
                      <Tag color={PRIORITY_COLORS[task.priority] || 'default'} style={{ fontSize: 10 }}>
                        {task.priority === 'high' ? '高' : task.priority === 'medium' ? '中' : '低'}
                      </Tag>
                    )}
                  </Space>
                  <Space size={8}>
                    {task.assignee_name && (
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        <UserOutlined /> {task.assignee_name}
                      </Text>
                    )}
                  </Space>
                </div>
                {task.end_date && (
                  <div style={{ marginTop: 4, fontSize: 11, color: '#999' }}>
                    <CalendarOutlined /> {task.end_date}
                  </div>
                )}
              </Card>
            ))}
          </Card>
        </div>
      ))}
    </div>
  );
}
