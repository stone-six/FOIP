/**
 * 验收看板页
 * 按状态列展示验收单，支持拖拽改状态、快速操作
 */
import { useEffect, useState } from 'react';
import { Card, Typography, Tag, Space, Empty, Spin, Button, message, Statistic, Row, Col, Tooltip } from 'antd';
import {
  CheckCircleOutlined, CloseCircleOutlined, ExclamationCircleOutlined,
  FileProtectOutlined, SendOutlined, RollbackOutlined,
  DollarOutlined, ProjectOutlined, EyeOutlined,
} from '@ant-design/icons';
import acceptanceService from '@/services/acceptance';
import type { Acceptance, AcceptanceStatus } from '@/types/acceptance';
import { ACCEPTANCE_STATUS_CONFIG, ACCEPTANCE_TYPE_LABELS } from '@/types/acceptance';

const { Title, Text } = Typography;

// 看板列定义
const KANBAN_COLUMNS: { status: AcceptanceStatus; title: string; color: string; icon: React.ReactNode }[] = [
  { status: 'draft', title: '草稿', color: '#d9d9d9', icon: <EditIcon /> },
  { status: 'submitted', title: '已提交', color: '#1890ff', icon: <SendOutlined /> },
  { status: 'reviewing', title: '审核中', color: '#722ed1', icon: <FileProtectOutlined /> },
  { status: 'customer_confirming', title: '客户确认', color: '#fa8c16', icon: <ExclamationCircleOutlined /> },
  { status: 'passed', title: '已通过', color: '#52c41a', icon: <CheckCircleOutlined /> },
  { status: 'partial_passed', title: '部分通过', color: '#faad14', icon: <ExclamationCircleOutlined /> },
  { status: 'failed', title: '未通过', color: '#ff4d4f', icon: <CloseCircleOutlined /> },
  { status: 'archived', title: '已归档', color: '#8c8c8c', icon: <FileProtectOutlined /> },
  { status: 'cancelled', title: '已取消', color: '#bfbfbf', icon: <CloseCircleOutlined /> },
];

// Simple edit icon component
function EditIcon() {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', fontSize: 14 }}>
      <svg viewBox="64 64 896 896" width="1em" height="1em" fill="currentColor">
        <path d="M257.7 752c2 0 4-.2 6-.5L431.9 722c2-.4 3.9-1.3 5.3-2.8l423.9-423.9a9.96 9.96 0 000-14.1L694.9 114.9c-1.9-1.9-4.4-2.9-7.1-2.9s-5.2 1-7.1 2.9L256.8 538.8c-1.5 1.5-2.4 3.3-2.8 5.3l-29.5 168.2a33.5 33.5 0 009.4 29.8c6.6 6.4 14.9 9.9 23.8 9.9z"/>
      </svg>
    </span>
  );
}

export default function AcceptanceKanban() {
  const [data, setData] = useState<Record<string, Acceptance[]>>({});
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState({ total: 0, passed: 0, failed: 0, pending: 0 });

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch all acceptance items without pagination limit
      const res = await acceptanceService.list({ page: 1, page_size: 1000 });
      if (res.data?.code === 0) {
        const list = res.data.data?.list || [];
        const grouped: Record<string, Acceptance[]> = {};
        list.forEach((item: Acceptance) => {
          const status = item.status || 'draft';
          if (!grouped[status]) grouped[status] = [];
          grouped[status].push(item);
        });
        setData(grouped);
        setSummary({
          total: list.length,
          passed: list.filter((i: Acceptance) => i.status === 'passed').length,
          failed: list.filter((i: Acceptance) => i.status === 'failed').length,
          pending: list.filter((i: Acceptance) => ['submitted', 'reviewing', 'customer_confirming'].includes(i.status)).length,
        });
      }
    } catch { message.error('加载看板数据失败'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, []);

  const handleAction = async (action: string, id: string) => {
    try {
      switch (action) {
        case 'submit': await acceptanceService.submit(id); break;
        case 'review': await acceptanceService.review(id, { action: 'approve', comment: '审核通过' }); break;
        case 'sign': await acceptanceService.sign(id, { signer_name: '客户方', sign_method: 'esign' }); break;
        case 'archive': await acceptanceService.archive(id); break;
        case 'cancel': await acceptanceService.cancel(id); break;
        case 'reopen': await acceptanceService.reopen(id); break;
      }
      message.success('操作成功');
      fetchData();
    } catch { message.error('操作失败'); }
  };

  const getActions = (status: string, id: string) => {
    const btns: { label: string; action: string; icon: React.ReactNode }[] = [];
    if (status === 'draft') {
      btns.push({ label: '提交', action: 'submit', icon: <SendOutlined /> });
      btns.push({ label: '取消', action: 'cancel', icon: <CloseCircleOutlined /> });
    }
    if (status === 'submitted' || status === 'reviewing') {
      btns.push({ label: '审核通过', action: 'review', icon: <CheckCircleOutlined /> });
    }
    if (status === 'customer_confirming') {
      btns.push({ label: '签署', action: 'sign', icon: <CheckCircleOutlined /> });
    }
    if (['passed', 'partial_passed', 'failed'].includes(status)) {
      btns.push({ label: '归档', action: 'archive', icon: <FileProtectOutlined /> });
    }
    if (status === 'archived') {
      btns.push({ label: '重新打开', action: 'reopen', icon: <RollbackOutlined /> });
    }
    return btns;
  };

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 120 }} />;

  return (
    <div>
      <Title level={4} style={{ marginBottom: 16 }}>验收看板</Title>

      {/* Summary cards */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={6}>
          <Card size="small"><Statistic title="全部验收单" value={summary.total} prefix={<FileProtectOutlined />} /></Card>
        </Col>
        <Col span={6}>
          <Card size="small"><Statistic title="已通过" value={summary.passed} valueStyle={{ color: '#52c41a' }} prefix={<CheckCircleOutlined />} /></Card>
        </Col>
        <Col span={6}>
          <Card size="small"><Statistic title="未通过" value={summary.failed} valueStyle={{ color: '#ff4d4f' }} prefix={<CloseCircleOutlined />} /></Card>
        </Col>
        <Col span={6}>
          <Card size="small"><Statistic title="进行中" value={summary.pending} valueStyle={{ color: '#1890ff' }} prefix={<ExclamationCircleOutlined />} /></Card>
        </Col>
      </Row>

      {/* Kanban columns */}
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 16 }}>
        {KANBAN_COLUMNS.map(col => {
          const items = data[col.status] || [];
          return (
            <div key={col.status} style={{
              minWidth: 260, maxWidth: 280, flex: '0 0 260px',
              background: '#fafafa', borderRadius: 8, padding: '8px 8px 4px',
            }}>
              {/* Column header */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '4px 8px 8px', borderBottom: `3px solid ${col.color}`,
                marginBottom: 8,
              }}>
                <Space>
                  <span style={{ color: col.color }}>{col.icon}</span>
                  <Text strong>{col.title}</Text>
                </Space>
                <Tag>{items.length}</Tag>
              </div>

              {/* Cards */}
              <div style={{ maxHeight: 'calc(100vh - 320px)', overflowY: 'auto' }}>
                {items.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: '#999' }}>
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无" style={{ margin: 0 }} />
                  </div>
                ) : items.map(item => (
                  <Card key={item.id} size="small" hoverable
                    style={{ marginBottom: 8, borderRadius: 6 }}
                    bodyStyle={{ padding: '10px 12px' }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>
                      {item.title || item.code || `验收单-${item.id?.slice(0, 8)}`}
                    </div>
                    <Space size={4} wrap style={{ marginBottom: 6 }}>
                      <Tag color="blue" style={{ fontSize: 11 }}>
                        {ACCEPTANCE_TYPE_LABELS[item.type] || item.type}
                      </Tag>
                      {item.amount != null && (
                        <Text type="secondary" style={{ fontSize: 12 }}>
                          ¥{item.amount.toLocaleString()}
                        </Text>
                      )}
                    </Space>
                    {item.planned_date && (
                      <div style={{ fontSize: 11, color: '#999', marginBottom: 6 }}>
                        计划: {item.planned_date}
                      </div>
                    )}
                    {/* Quick actions */}
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {getActions(item.status, item.id).map(btn => (
                        <Tooltip key={btn.action} title={btn.label}>
                          <Button size="small" type="link"
                            style={{ padding: '0 4px', fontSize: 12 }}
                            onClick={() => handleAction(btn.action, item.id)}
                          >
                            {btn.icon} {btn.label}
                          </Button>
                        </Tooltip>
                      ))}
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
