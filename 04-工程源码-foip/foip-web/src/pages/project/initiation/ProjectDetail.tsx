import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, Tabs, Descriptions, Tag, Spin, Row, Col, Statistic, Timeline, Button, Space, message } from 'antd';
import { ArrowLeftOutlined, ProjectOutlined, TeamOutlined, CalendarOutlined, DollarOutlined } from '@ant-design/icons';
import projectService from '@/services/project';
import type { Project, ProjectStatus, WBS, Task, Milestone } from '@/types/project';
import { AMOUNT_DIVISOR } from '@/config/constants';
import WBSTree from '@/pages/project/wbs/WBSTree';
import GanttChart from '@/pages/project/gantt/GanttChart';
import KanbanBoard from '@/pages/project/kanban/KanbanBoard';

const statusMap: Record<ProjectStatus, { text: string; color: string }> = {
  initiated: { text: '已立项', color: 'default' },
  in_progress: { text: '进行中', color: 'blue' },
  completed: { text: '已完成', color: 'green' },
  suspended: { text: '已暂停', color: 'orange' },
  cancelled: { text: '已取消', color: 'red' },
};

const priorityMap: Record<string, { text: string; color: string }> = {
  low: { text: '低', color: 'default' },
  normal: { text: '普通', color: 'blue' },
  high: { text: '高', color: 'orange' },
  urgent: { text: '紧急', color: 'red' },
};

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [wbsList, setWbsList] = useState<WBS[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (id) loadData();
  }, [id]);

  const loadData = async () => {
    setLoading(true);
    try {
      const projectId = Number(id);
      const [projRes, wbsRes, milestonesRes] = await Promise.all([
        projectService.getById(projectId),
        projectService.listWBS(projectId),
        projectService.listMilestones(projectId),
      ]);
      setProject(projRes.data as unknown as Project);

      const wbsData = (wbsRes.data as unknown as WBS[]) || [];
      setWbsList(wbsData);

      // Load tasks for each WBS
      const allTasks: Task[] = [];
      for (const wbs of wbsData) {
        try {
          const taskRes = await projectService.listTasks(wbs.id, { page: 1, page_size: 200 });
          const taskList = (taskRes.data as unknown as { list: Task[] }).list || [];
          allTasks.push(...taskList);
        } catch (err) {
          console.error('[FOIP] 加载WBS任务失败:', err);
        }
      }
      setTasks(allTasks);

      setMilestones((milestonesRes.data as unknown as Milestone[]) || []);
    } catch (err) {
      console.error('[FOIP] 加载项目详情失败:', err);
      message.error('加载项目详情失败');
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => {
    if (!project) return null;
    const totalTasks = tasks.length;
    const doneTasks = tasks.filter((t) => t.status === 'done').length;
    const completionRate = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    // Budget usage derived from project status: approximate from completion
    const budgetUsage = project.status === 'completed'
      ? 100
      : project.status === 'initiated'
        ? 0
        : completionRate > 0 ? Math.min(completionRate, 100) : 0;
    return { totalTasks, doneTasks, completionRate, budgetUsage };
  }, [tasks, project]);

  if (loading && !project) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 100 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!project) {
    return (
      <div style={{ padding: 24 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>返回</Button>
        <p style={{ marginTop: 24, color: '#999' }}>项目不存在或加载失败</p>
      </div>
    );
  }

  const statusCfg = statusMap[project.status as ProjectStatus] || { text: project.status, color: 'default' };
  const priorityCfg = priorityMap[project.priority] || { text: project.priority, color: 'default' };

  const tabItems = [
    {
      key: 'overview',
      label: '概览',
      children: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Stats cards */}
          <Row gutter={16}>
            <Col span={6}>
              <Card size="small">
                <Statistic title="任务总数" value={stats?.totalTasks || 0} prefix={<ProjectOutlined />} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small">
                <Statistic title="完成率" value={stats?.completionRate || 0} suffix="%" valueStyle={{ color: '#3f8600' }} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small">
                <Statistic title="预算使用率" value={stats?.budgetUsage || 0} suffix="%" valueStyle={{ color: '#cf1322' }} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small">
                <Statistic title="里程碑" value={milestones.length} prefix={<CalendarOutlined />} />
              </Card>
            </Col>
          </Row>

          {/* Recent activity */}
          <Card title="近期动态" size="small">
            <Timeline
              items={[
                { children: '项目已创建', color: 'blue' },
                { children: 'WBS 分解结构已建立', color: 'green' },
                ...milestones.slice(0, 3).map((m) => ({
                  children: `里程碑: ${m.name}`,
                  color: m.status === 'completed' ? 'green' : m.status === 'delayed' ? 'red' : 'blue',
                } as const)),
              ]}
            />
          </Card>
        </div>
      ),
    },
    {
      key: 'wbs',
      label: 'WBS',
      children: <WBSTree projectId={Number(id)} wbsList={wbsList} />,
    },
    {
      key: 'gantt',
      label: '甘特图',
      children: <GanttChart wbsList={wbsList} tasks={tasks} />,
    },
    {
      key: 'kanban',
      label: '看板',
      children: <KanbanBoard projectId={Number(id)} tasks={tasks} onRefresh={loadData} />,
    },
    {
      key: 'milestones',
      label: `里程碑 (${milestones.length})`,
      children: (
        <Timeline
          items={milestones.map((m) => ({
            children: (
              <div>
                <strong>{m.name}</strong>
                <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>
                  计划日期: {m.planned_date || '—'} | 实际日期: {m.actual_date || '—'}
                </div>
                <Tag color={m.status === 'completed' ? 'green' : m.status === 'delayed' ? 'red' : 'blue'} style={{ marginTop: 4 }}>
                  {m.status === 'completed' ? '已完成' : m.status === 'delayed' ? '已延期' : '待完成'}
                </Tag>
              </div>
            ),
            color: m.status === 'completed' ? 'green' : m.status === 'delayed' ? 'red' : 'blue',
          }))}
        />
      ),
    },
  ];

  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Back button */}
      <Space>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/project/initiations')}>返回列表</Button>
      </Space>

      {/* Project info card */}
      <Card>
        <Descriptions title={project.name} column={3} size="small" bordered>
          <Descriptions.Item label="项目编码">{project.code}</Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color={statusCfg.color}>{statusCfg.text}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="优先级">
            <Tag color={priorityCfg.color}>{priorityCfg.text}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="客户">{project.contract_id ? `客户${project.contract_id}` : '—'}</Descriptions.Item>
          <Descriptions.Item label="项目经理">PM-{project.manager_id}</Descriptions.Item>
          <Descriptions.Item label="业务类型">{project.biz_type || '—'}</Descriptions.Item>
          <Descriptions.Item label="预算">
            <DollarOutlined /> {(project.budget_amount / AMOUNT_DIVISOR).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Descriptions.Item>
          <Descriptions.Item label="开始日期">{project.start_date || '—'}</Descriptions.Item>
          <Descriptions.Item label="结束日期">{project.end_date || '—'}</Descriptions.Item>
        </Descriptions>
      </Card>

      {/* Tabs */}
      <Spin spinning={loading}>
        <Tabs items={tabItems} />
      </Spin>
    </div>
  );
}
