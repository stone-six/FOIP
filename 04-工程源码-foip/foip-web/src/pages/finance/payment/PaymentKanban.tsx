/**
 * 付款看板页
 * 展示：到期应付 / 即将到期 / 已逾期 / 已付 四个区块
 */
import { useEffect, useState } from 'react';
import { Card, Typography, Tag, Space, Empty, Spin, Button, message, Statistic, Row, Col, Table, Tooltip, Progress } from 'antd';
import {
  DollarOutlined, ClockCircleOutlined, WarningOutlined,
  CheckCircleOutlined, ReloadOutlined,
} from '@ant-design/icons';
import financeService from '@/services/finance';
import type { Payment } from '@/types/finance';

const { Title, Text } = Typography;

interface KanbanData {
  due: { amount: number; count: number };
  soon_due: { amount: number; count: number };
  overdue: { amount: number; count: number };
  paid: { amount: number; count: number };
}

export default function PaymentKanban() {
  const [kanban, setKanban] = useState<KanbanData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dueList, setDueList] = useState<Payment[]>([]);
  const [overdueList, setOverdueList] = useState<Payment[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'due' | 'overdue' | null>(null);

  const fetchKanban = async () => {
    setLoading(true);
    try {
      const res = await financeService.getPaymentKanban();
      if (res.data.code === 0) setKanban(res.data.data!);
    } catch (err) {
      console.error('[FOIP] 加载看板数据失败:', err);
      message.error('加载看板数据失败');
    }
    finally { setLoading(false); }
  };

  const fetchDueList = async () => {
    setListLoading(true);
    setActiveTab('due');
    try {
      const res = await financeService.listDuePayments();
      if (res.data.code === 0) setDueList(res.data.data?.list || []);
    } catch (err) {
      console.error('[FOIP] 加载到期付款失败:', err);
      message.error('加载到期付款失败');
    }
    finally { setListLoading(false); }
  };

  const fetchOverdueList = async () => {
    setListLoading(true);
    setActiveTab('overdue');
    try {
      const res = await financeService.listOverduePayments();
      if (res.data.code === 0) setOverdueList(res.data.data?.list || []);
    } catch (err) {
      console.error('[FOIP] 加载逾期付款失败:', err);
      message.error('加载逾期付款失败');
    }
    finally { setListLoading(false); }
  };

  const handleConfirm = async (id: string) => {
    try {
      await financeService.confirmPayment(Number(id));
      message.success('付款已确认');
      fetchKanban();
      if (activeTab === 'due') fetchDueList();
      if (activeTab === 'overdue') fetchOverdueList();
    } catch (err) {
      console.error('[FOIP] 确认付款失败:', err);
      message.error('确认失败');
    }
  };

  useEffect(() => { fetchKanban(); }, []);

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 120 }} />;
  if (!kanban) return <Empty description="暂无数据" style={{ marginTop: 120 }} />;

  const totalPending = kanban.due.amount + kanban.soon_due.amount + kanban.overdue.amount;
  const totalAll = totalPending + kanban.paid.amount;
  const paidPercent = totalAll > 0 ? Math.round((kanban.paid.amount / totalAll) * 100) : 0;

  const columns = [
    { title: '付款编号', dataIndex: 'id', width: 180, render: (v: string) => v?.slice(0, 12) },
    { title: '收款方', dataIndex: 'payee', ellipsis: true },
    { title: '金额', dataIndex: 'amount', width: 130, render: (v: number) => `¥${(v || 0).toLocaleString()}` },
    { title: '方式', dataIndex: 'method', width: 90 },
    { title: '到期日', dataIndex: 'paid_date', width: 110 },
    { title: '操作', key: 'action', width: 100,
      render: (_, record: Payment) => (
        <Button size="small" type="primary" onClick={() => handleConfirm(String(record.id))}>
          确认付款
        </Button>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>付款看板</Title>
        <Button icon={<ReloadOutlined />} onClick={fetchKanban}>刷新</Button>
      </div>

      {/* Summary */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        <Col span={6}>
          <Card size="small">
            <Statistic title="已付款" value={kanban.paid.amount}
              precision={2} prefix="¥" valueStyle={{ color: '#52c41a' }}
              suffix={<Text type="secondary" style={{ fontSize: 13 }}>/ {kanban.paid.count} 笔</Text>} />
          </Card>
        </Col>
        <Col span={6}>
          <Card size="small" hoverable onClick={fetchDueList} style={{ cursor: 'pointer' }}>
            <Statistic title="到期应付" value={kanban.due.amount}
              precision={2} prefix="¥" valueStyle={{ color: '#1890ff' }}
              suffix={<Text type="secondary" style={{ fontSize: 13 }}>/ {kanban.due.count} 笔</Text>} />
          </Card>
        </Col>
        <Col span={6}>
          <Card size="small">
            <Statistic title="即将到期(7天)" value={kanban.soon_due.amount}
              precision={2} prefix="¥" valueStyle={{ color: '#fa8c16' }}
              suffix={<Text type="secondary" style={{ fontSize: 13 }}>/ {kanban.soon_due.count} 笔</Text>} />
          </Card>
        </Col>
        <Col span={6}>
          <Card size="small" hoverable onClick={fetchOverdueList} style={{ cursor: 'pointer', borderColor: kanban.overdue.count > 0 ? '#ff4d4f' : undefined }}>
            <Statistic title={<><WarningOutlined style={{ color: '#ff4d4f' }} /> 已逾期</>}
              value={kanban.overdue.amount}
              precision={2} prefix="¥" valueStyle={{ color: '#ff4d4f' }}
              suffix={<Text type="secondary" style={{ fontSize: 13 }}>/ {kanban.overdue.count} 笔</Text>} />
          </Card>
        </Col>
      </Row>

      {/* Progress bar */}
      <Card size="small" style={{ marginBottom: 24 }}>
        <Row align="middle" gutter={16}>
          <Col flex="auto">
            <Progress percent={paidPercent} strokeColor="#52c41a" trailColor="#f0f0f0"
              format={() => `${paidPercent}% 已付`} />
          </Col>
          <Col>
            <Text type="secondary">总计 ¥{totalAll.toLocaleString()} / {kanban.due.count + kanban.soon_due.count + kanban.overdue.count + kanban.paid.count} 笔</Text>
          </Col>
        </Row>
      </Card>

      {/* Detail list */}
      {(activeTab === 'due' || activeTab === 'overdue') && (
        <Card title={activeTab === 'due' ? '到期应付明细' : '逾期付款明细'}
          extra={<Button size="small" onClick={() => setActiveTab(null)}>收起</Button>}
          style={{ marginBottom: 24 }}
        >
          <Table
            rowKey="id"
            loading={listLoading}
            dataSource={activeTab === 'due' ? dueList : overdueList}
            columns={columns}
            pagination={false}
            size="small"
          />
        </Card>
      )}

      {/* Alert for overdue */}
      {kanban.overdue.count > 0 && (
        <Card size="small" style={{ background: '#fff2f0', borderColor: '#ffccc7' }}>
          <Space>
            <WarningOutlined style={{ color: '#ff4d4f', fontSize: 16 }} />
            <Text style={{ color: '#cf1322' }}>
              共有 <strong>{kanban.overdue.count}</strong> 笔付款已逾期，
              合计 <strong>¥{kanban.overdue.amount.toLocaleString()}</strong>，请及时处理
            </Text>
          </Space>
        </Card>
      )}
    </div>
  );
}
