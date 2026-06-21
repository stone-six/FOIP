import { Row, Col, Statistic, Skeleton, Alert, Button, Typography } from 'antd';
import {
  ProjectOutlined,
  DollarOutlined,
  TeamOutlined,
  CheckCircleOutlined,
  RiseOutlined,
  FallOutlined,
  ReloadOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import analysisService from '@/services/analysis';
import { useAuthStore } from '@/stores/useAuthStore';

const { Text } = Typography;

interface DashboardSummary {
  project_count: number;
  customer_count: number;
  total_revenue: number;
  total_cost: number;
  profit: number;
}

/** SparklineBar — mini bar chart scaled from a base value */
function SparklineBar({ value, max, accent }: { value: number; max: number; accent: string }) {
  // Generate 8 segments that gradually rise toward the scaled height
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  const segments = [0.25, 0.35, 0.5, 0.45, 0.65, 0.6, 0.85, 0.95].map((base) => base * ratio);
  return (
    <div className="foip-sparkline">
      {segments.map((h, i) => (
        <div
          key={i}
          className="foip-sparkline-bar"
          style={{ height: `${Math.max(h * 100, 8)}%`, background: accent, opacity: 0.35 + h * 0.6 }}
        />
      ))}
    </div>
  );
}

/** DashboardPage — modern workspace overview with live data. */
export default function DashboardPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await analysisService.getSummary();
      if (res.data.code === 0 && res.data.data) {
        setSummary(res.data.data);
      } else {
        setError(res.data.message || '获取数据失败');
      }
    } catch (e: unknown) {
      setError((e as Error)?.message || '网络错误，请检查连接');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (error) {
    return (
      <div className="foip-page">
        <div className="foip-error-fallback">
          <Alert
            type="error"
            message="数据加载失败"
            description={error}
            showIcon
            action={
              <Button size="small" icon={<ReloadOutlined />} onClick={fetchData}>
                重试
              </Button>
            }
            style={{ maxWidth: 480 }}
          />
        </div>
      </div>
    );
  }

  const displayName = user?.display_name || user?.username || '用户';
  const isProfitPositive = (summary?.profit ?? 0) >= 0;

  return (
    <div className="foip-page">
      {/* Welcome header */}
      <div style={{ marginBottom: 24 }}>
        <h2 className="foip-section-title" style={{ fontSize: 20, marginBottom: 4 }}>
          欢迎回来，{displayName}
        </h2>
        <Text type="secondary">以下是您的业务数据概览</Text>
      </div>

      {loading ? (
        <Row gutter={[16, 16]}>
          {[1, 2, 3, 4].map((i) => (
            <Col xs={24} sm={12} lg={6} key={i}>
              <div className="foip-stat-card" style={{ padding: 24 }}>
                <Skeleton active paragraph={{ rows: 1 }} title={{ width: '60%' }} />
              </div>
            </Col>
          ))}
        </Row>
      ) : (
        <>
          {/* Stat cards */}
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} lg={6}>
              <div className="foip-stat-card accent-blue" style={{ padding: '20px 24px' }}>
                <Statistic
                  title="进行中项目"
                  value={summary?.project_count ?? 0}
                  prefix={<ProjectOutlined style={{ color: '#3b82f6' }} />}
                  valueStyle={{ fontSize: 28, fontWeight: 700 }}
                />
                <SparklineBar value={summary?.project_count ?? 0} max={100} accent="#3b82f6" />
              </div>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <div className="foip-stat-card accent-green" style={{ padding: '20px 24px' }}>
                <Statistic
                  title="客户总数"
                  value={summary?.customer_count ?? 0}
                  prefix={<TeamOutlined style={{ color: '#10b981' }} />}
                  valueStyle={{ fontSize: 28, fontWeight: 700 }}
                />
                <SparklineBar value={summary?.customer_count ?? 0} max={200} accent="#10b981" />
              </div>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <div className="foip-stat-card accent-amber" style={{ padding: '20px 24px' }}>
                <Statistic
                  title="累计收入"
                  value={summary?.total_revenue ?? 0}
                  precision={2}
                  prefix="¥"
                  valueStyle={{ fontSize: 28, fontWeight: 700 }}
                />
                <SparklineBar value={summary?.total_revenue ?? 0} max={summary ? summary.total_revenue * 1.2 : 1} accent="#f59e0b" />
              </div>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <div
                className={`foip-stat-card ${isProfitPositive ? 'accent-green' : 'accent-red'}`}
                style={{ padding: '20px 24px' }}
              >
                <Statistic
                  title="净利润"
                  value={summary?.profit ?? 0}
                  precision={2}
                  prefix={isProfitPositive ? <RiseOutlined /> : <FallOutlined />}
                  valueStyle={{
                    color: isProfitPositive ? '#10b981' : '#ef4444',
                    fontSize: 28,
                    fontWeight: 700,
                  }}
                />
                <SparklineBar value={Math.abs(summary?.profit ?? 0)} max={summary ? Math.abs(summary.total_revenue) * 0.5 : 1} accent={isProfitPositive ? '#10b981' : '#ef4444'} />
              </div>
            </Col>
          </Row>

          {/* Quick actions */}
          <div style={{ marginTop: 24 }}>
            <h3 className="foip-section-title">快捷操作</h3>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {[
                {
                  label: '新增客户',
                  icon: <PlusOutlined />,
                  color: '#3b82f6',
                  path: '/sales/customers',
                },
                {
                  label: '新建项目',
                  icon: <ProjectOutlined />,
                  color: '#10b981',
                  path: '/project/initiations',
                },
                {
                  label: '费用报销',
                  icon: <DollarOutlined />,
                  color: '#f59e0b',
                  path: '/finance/expenses',
                },
                {
                  label: '待办审批',
                  icon: <CheckCircleOutlined />,
                  color: '#8b5cf6',
                  path: '/system/approvals',
                },
              ].map((item) => (
                <Button
                  key={item.label}
                  icon={item.icon}
                  onClick={() => navigate(item.path)}
                  style={{
                    borderRadius: 8,
                    height: 36,
                    borderColor: item.color,
                    color: item.color,
                    fontWeight: 500,
                    transition: 'all 150ms',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = item.color;
                    e.currentTarget.style.color = '#fff';
                    e.currentTarget.style.borderColor = item.color;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                    e.currentTarget.style.color = item.color;
                    e.currentTarget.style.borderColor = item.color;
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
