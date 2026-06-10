import { Card, Typography, Row, Col, Statistic } from 'antd';
import { ArrowUpOutlined, ArrowDownOutlined } from '@ant-design/icons';

const { Title } = Typography;

export default function BusinessDashboard() {
  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>经营看板</Title>
      <Row gutter={[16, 16]}>
        <Col span={6}>
          <Card>
            <Statistic
              title="总收入"
              value={5680000}
              precision={2}
              prefix="¥"
              suffix={<span style={{ fontSize: 14, color: '#52c41a' }}><ArrowUpOutlined /> 12.5%</span>}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="总成本"
              value={4120000}
              precision={2}
              prefix="¥"
              suffix={<span style={{ fontSize: 14, color: '#ff4d4f' }}><ArrowDownOutlined /> 3.2%</span>}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic title="毛利率" value={27.5} precision={1} suffix="%" />
          </Card>
        </Col>
        <Col span={6}>
          <Card>
            <Statistic
              title="净利润"
              value={1560000}
              precision={2}
              prefix="¥"
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
