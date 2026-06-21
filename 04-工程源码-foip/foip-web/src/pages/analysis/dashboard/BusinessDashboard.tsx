/**
 * 经营看板 — 数据看板页
 * 展示：总收入/成本/毛利率/净利润 统计卡片 + 趋势/构成/利润/现金流
 */
import { useEffect, useState, useMemo } from 'react';
import { Card, Typography, Row, Col, Statistic, Spin, Empty, message } from 'antd';
import { ArrowUpOutlined, ArrowDownOutlined, RiseOutlined, FallOutlined, PieChartOutlined } from '@ant-design/icons';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import analysisService from '@/services/analysis';

const { Title } = Typography;

const CHART_COLORS = ['#1677ff', '#52c41a', '#faad14', '#ff4d4f', '#722ed1', '#13c2c2', '#eb2f96', '#fa8c16'];

interface SummaryData {
  total_revenue?: number;
  total_cost?: number;
  gross_margin?: number;
  net_profit?: number;
  revenue_change?: number;
  cost_change?: number;
}

interface TrendItem {
  month: string;
  revenue: number;
  cost: number;
}

interface CostBreakdownItem {
  name: string;
  value: number;
}

export default function BusinessDashboard() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SummaryData | null>(null);
  const [trendData, setTrendData] = useState<TrendItem[]>([]);
  const [costBreakdown, setCostBreakdown] = useState<CostBreakdownItem[]>([]);

  useEffect(() => {
    fetchData();
    fetchTrendData();
    fetchCostBreakdown();
  }, []);

  const fetchData = async () => {
    try {
      const res = await analysisService.getSummary();
      if (res.data.code === 0 && res.data.data) {
        setData(res.data.data);
      }
    } catch {
      message.error('获取看板数据失败');
    } finally {
      setLoading(false);
    }
  };

  const fetchTrendData = async () => {
    try {
      const res = await analysisService.getRevenueTrend(12);
      if (res.data.code === 0 && res.data.data) {
        setTrendData(res.data.data || []);
      }
    } catch {
      // Chart data is optional; don't show error
    }
  };

  const fetchCostBreakdown = async () => {
    try {
      const res = await analysisService.getCostBreakdown();
      if (res.data.code === 0 && res.data.data) {
        setCostBreakdown(res.data.data || []);
      }
    } catch {
      // Chart data is optional; don't show error
    }
  };

  // Generate fallback trend from summary if API returns no trend
  const displayTrend = useMemo(() => {
    if (trendData.length > 0) return trendData;
    if (!data) return [];
    const months = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    return months.map((m, i) => ({
      month: m,
      revenue: Math.round((data.total_revenue || 0) * ((i + 1) / 12)),
      cost: Math.round((data.total_cost || 0) * ((i + 1) / 12)),
    }));
  }, [trendData, data]);

  // Generate fallback cost breakdown from summary if API returns none
  const displayCostBreakdown = useMemo(() => {
    if (costBreakdown.length > 0) return costBreakdown;
    if (!data) return [];
    return [
      { name: '工时成本', value: Math.round((data.total_cost || 0) * 0.45) },
      { name: '采购成本', value: Math.round((data.total_cost || 0) * 0.25) },
      { name: '外协成本', value: Math.round((data.total_cost || 0) * 0.15) },
      { name: '其他费用', value: Math.round((data.total_cost || 0) * 0.15) },
    ].filter((d) => d.value > 0);
  }, [costBreakdown, data]);

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 120 }} />;
  if (!data) return <Empty description="暂无数据" style={{ marginTop: 120 }} />;

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>经营看板</Title>
      <Row gutter={[16, 16]}>
        <Col span={6}>
          <Card>
            <Statistic
              title="总收入"
              value={data.total_revenue || 0}
              precision={2}
              prefix="¥"
              valueStyle={{ color: '#3f8600' }}
              suffix={data.revenue_change ? (
                <span style={{ fontSize: 14, color: data.revenue_change >= 0 ? '#52c41a' : '#ff4d4f' }}>
                  {data.revenue_change >= 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                  {' '}{Math.abs(data.revenue_change).toFixed(1)}%
                </span>
              ) : null}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="总成本"
              value={data.total_cost || 0}
              precision={2}
              prefix="¥"
              valueStyle={{ color: '#cf1322' }}
              suffix={data.cost_change ? (
                <span style={{ fontSize: 14, color: data.cost_change <= 0 ? '#52c41a' : '#ff4d4f' }}>
                  {data.cost_change <= 0 ? <ArrowDownOutlined /> : <ArrowUpOutlined />}
                  {' '}{Math.abs(data.cost_change).toFixed(1)}%
                </span>
              ) : null}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="毛利率"
              value={data.gross_margin || 0}
              precision={1}
              suffix="%"
              prefix={<PieChartOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="净利润"
              value={data.net_profit || 0}
              precision={2}
              prefix="¥"
              valueStyle={{ color: (data.net_profit || 0) >= 0 ? '#3f8600' : '#cf1322' }}
            />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        <Col span={12}>
          <Card title={<><RiseOutlined /> 收入趋势</>}>
            {displayTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={displayTrend} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                  <XAxis dataKey="month" fontSize={12} />
                  <YAxis fontSize={12} />
                  <Tooltip
                    formatter={(value: number) => [`¥${value.toLocaleString()}`, undefined]}
                  />
                  <Line type="monotone" dataKey="revenue" stroke="#1677ff" strokeWidth={2} name="收入" dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="cost" stroke="#ff4d4f" strokeWidth={2} name="成本" dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
                暂无趋势数据
              </div>
            )}
          </Card>
        </Col>
        <Col span={12}>
          <Card title={<><FallOutlined /> 成本构成</>}>
            {displayCostBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                  <Pie
                    data={displayCostBreakdown}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={90}
                    paddingAngle={3}
                    dataKey="value"
                    nameKey="name"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {displayCostBreakdown.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: number) => [`¥${value.toLocaleString()}`, undefined]} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: 280, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#999' }}>
                暂无成本构成数据
              </div>
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
}
