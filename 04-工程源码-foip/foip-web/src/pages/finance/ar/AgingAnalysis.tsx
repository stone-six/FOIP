/**
 * 账龄分析页
 * 按客户分桶展示应收账款账龄分布 + 快照历史
 */
import { useRef, useEffect, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Card, Row, Col, Statistic, Tag, Button, Table, message } from 'antd';
import { WarningOutlined, CameraOutlined } from '@ant-design/icons';
import financeArService from '@/services/finance-ar';
import type {
  AgingBucketSummary,
  AgingCustomerBucket,
  AgingSnapshot,
  PaymentAlert,
} from '@/types/finance-ar';
import { AGING_BUCKET_LABELS, AGING_BUCKET_COLORS, PLAN_ITEM_STATUS_CONFIG } from '@/types/finance-ar';

export default function AgingAnalysis() {
  const [bucketSummary, setBucketSummary] = useState<AgingBucketSummary | null>(null);
  const [alerts, setAlerts] = useState<{ upcoming: PaymentAlert[]; overdue: PaymentAlert[] }>({ upcoming: [], overdue: [] });
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bucketRes, alertRes] = await Promise.all([
        financeArService.getAgingByBucket(),
        financeArService.getUpcomingAlerts(),
      ]);
      if (bucketRes.data?.code === 0) setBucketSummary(bucketRes.data.data!);
      if (alertRes.data?.code === 0) setAlerts(alertRes.data.data!);
    } catch (err) {
      console.error('[FOIP] 加载账龄数据失败:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const handleSnapshot = async () => {
    await financeArService.snapshotNow();
    message.success('账龄快照已生成');
  };

  const customerColumns: ProColumns<AgingCustomerBucket>[] = [
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 200 },
    { title: '未到期', dataIndex: ['buckets', 'current'], key: 'current', width: 120,
      render: (_, r) => <span style={{ color: '#52c41a' }}>¥{((r.buckets?.current || 0)).toLocaleString()}</span> },
    { title: '1-30天', dataIndex: ['buckets', '1_30'], key: '1_30', width: 120,
      render: (_, r) => <span style={{ color: '#faad14' }}>¥{((r.buckets?.['1_30'] || 0)).toLocaleString()}</span> },
    { title: '31-60天', dataIndex: ['buckets', '31_60'], key: '31_60', width: 120,
      render: (_, r) => <span style={{ color: '#fa8c16' }}>¥{((r.buckets?.['31_60'] || 0)).toLocaleString()}</span> },
    { title: '61-90天', dataIndex: ['buckets', '61_90'], key: '61_90', width: 120,
      render: (_, r) => <span style={{ color: '#fa541c' }}>¥{((r.buckets?.['61_90'] || 0)).toLocaleString()}</span> },
    { title: '91-120天', dataIndex: ['buckets', '91_120'], key: '91_120', width: 120,
      render: (_, r) => <span style={{ color: '#f5222d' }}>¥{((r.buckets?.['91_120'] || 0)).toLocaleString()}</span> },
    { title: '120天+', dataIndex: ['buckets', '120_plus'], key: '120_plus', width: 120,
      render: (_, r) => <span style={{ color: '#8c1c1c', fontWeight: 'bold' }}>¥{((r.buckets?.['120_plus'] || 0)).toLocaleString()}</span> },
    { title: '逾期合计', dataIndex: 'total_overdue', key: 'total_overdue', width: 130,
      render: (_, r) => <span style={{ fontWeight: 'bold' }}>¥{(r.total_overdue || 0).toLocaleString()}</span> },
  ];

  const snapshotColumns: ProColumns<AgingSnapshot>[] = [
    { title: '快照日期', dataIndex: 'snapshot_date', key: 'snapshot_date', width: 120 },
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 150 },
    { title: '未到期', dataIndex: 'bucket_current', key: 'bucket_current', width: 110,
      render: (_, r) => `¥${(r.bucket_current || 0).toLocaleString()}` },
    { title: '1-30天', dataIndex: 'bucket_1_30', key: 'bucket_1_30', width: 110,
      render: (_, r) => `¥${(r.bucket_1_30 || 0).toLocaleString()}` },
    { title: '31-60天', dataIndex: 'bucket_31_60', key: 'bucket_31_60', width: 110,
      render: (_, r) => `¥${(r.bucket_31_60 || 0).toLocaleString()}` },
    { title: '91-120天', dataIndex: 'bucket_91_120', key: 'bucket_91_120', width: 110,
      render: (_, r) => `¥${(r.bucket_91_120 || 0).toLocaleString()}` },
    { title: '120天+', dataIndex: 'bucket_120_plus', key: 'bucket_120_plus', width: 110,
      render: (_, r) => <span style={{ color: '#ff4d4f' }}>¥{(r.bucket_120_plus || 0).toLocaleString()}</span> },
    { title: '坏账候选', dataIndex: 'bad_debt_candidate_amount', key: 'bad_debt', width: 120,
      render: (_, r) => <Tag color="red">¥{(r.bad_debt_candidate_amount || 0).toLocaleString()}</Tag> },
  ];

  const alertColumns = [
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 150 },
    { title: '计划编号', dataIndex: 'plan_code', key: 'plan_code', width: 160 },
    { title: '期数', dataIndex: 'sequence_num', key: 'sequence', width: 60 },
    { title: '计划金额', dataIndex: 'amount', key: 'amount', width: 120,
      render: (v: number) => `¥${(v || 0).toLocaleString()}` },
    { title: '到期日', dataIndex: 'due_date', key: 'due_date', width: 120 },
    { title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (v: string) => {
        const cfg = PLAN_ITEM_STATUS_CONFIG[v as keyof typeof PLAN_ITEM_STATUS_CONFIG];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : v;
      } },
    { title: '逾期天数', dataIndex: 'overdue_days', key: 'overdue_days', width: 100,
      render: (v: number) => v > 0 ? <Tag color="red">{v} 天</Tag> : <Tag color="blue">-</Tag> },
  ];

  const bucketKeys = ['current', '1_30', '31_60', '61_90', '91_120', '120_plus'];

  return (
    <div style={{ padding: '0 0 24px' }}>
      {/* 账龄总览卡片 */}
      <Row gutter={16} style={{ marginBottom: 24 }}>
        {bucketKeys.map(key => (
          <Col span={4} key={key}>
            <Card size="small">
              <Statistic
                title={AGING_BUCKET_LABELS[key]}
                value={bucketSummary ? bucketSummary[key] || 0 : 0}
                precision={2}
                prefix="¥"
                valueStyle={{ color: AGING_BUCKET_COLORS[key], fontSize: 18 }}
              />
            </Card>
          </Col>
        ))}
      </Row>

      {/* 预警信息 */}
      {(alerts.upcoming.length > 0 || alerts.overdue.length > 0) && (
        <Card title={<><WarningOutlined style={{ color: '#faad14' }} /> 回款预警</>} style={{ marginBottom: 24 }}>
          {alerts.overdue.length > 0 && (
            <>
              <h4 style={{ color: '#ff4d4f' }}>逾期 ({alerts.overdue.length})</h4>
              <Table dataSource={alerts.overdue} columns={alertColumns} rowKey="plan_item_id" pagination={false} size="small" style={{ marginBottom: 16 }} />
            </>
          )}
          {alerts.upcoming.length > 0 && (
            <>
              <h4 style={{ color: '#faad14' }}>即将到期 ({alerts.upcoming.length})</h4>
              <Table dataSource={alerts.upcoming} columns={alertColumns} rowKey="plan_item_id" pagination={false} size="small" />
            </>
          )}
        </Card>
      )}

      {/* 按客户账龄 */}
      <Card title="按客户账龄" style={{ marginBottom: 24 }}>
        <ProTable<AgingCustomerBucket>
          headerTitle=""
          columns={customerColumns}
          request={async () => {
            const res = await financeArService.getAgingByCustomer();
            const data = res.data?.code === 0 ? (res.data.data || []) : [];
            return { data, total: data.length, success: true };
          }}
          search={false}
          rowKey="customer_id"
          options={false}
        />
      </Card>

      {/* 快照历史 */}
      <Card title="账龄快照历史" extra={<Button icon={<CameraOutlined />} onClick={handleSnapshot}>生成快照</Button>}>
        <ProTable<AgingSnapshot>
          headerTitle=""
          columns={snapshotColumns}
          request={async (params) => {
            const res = await financeArService.getAgingSnapshots();
            const data = res.data?.code === 0 ? (res.data.data || []) : [];
            return { data, total: data.length, success: true };
          }}
          search={false}
          rowKey="id"
          options={false}
        />
      </Card>
    </div>
  );
}
