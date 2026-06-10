import { Card, Typography, Descriptions, Button, Space, Tag } from 'antd';
import { UploadOutlined } from '@ant-design/icons';

const { Title } = Typography;

export default function LicenseInfo() {
  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>License 管理</Title>
      <Card>
        <Descriptions title="当前 License" column={2}>
          <Descriptions.Item label="客户名称">未激活</Descriptions.Item>
          <Descriptions.Item label="到期时间">-</Descriptions.Item>
          <Descriptions.Item label="最大用户数">-</Descriptions.Item>
          <Descriptions.Item label="状态">
            <Tag color="red">未激活</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="授权模块" span={2}>-</Descriptions.Item>
        </Descriptions>
        <Space style={{ marginTop: 16 }}>
          <Button type="primary" icon={<UploadOutlined />}>
            上传 License 文件
          </Button>
        </Space>
      </Card>
    </div>
  );
}
