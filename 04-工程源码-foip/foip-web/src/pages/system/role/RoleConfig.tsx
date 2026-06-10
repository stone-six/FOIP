import { Card, Typography, Tree, Table, Button, Space, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';

const { Title } = Typography;

export default function RoleConfig() {
  const columns: ColumnsType<Record<string, unknown>> = [
    { title: '权限编码', dataIndex: 'code', key: 'code' },
    { title: '权限名称', dataIndex: 'name', key: 'name' },
    { title: '模块', dataIndex: 'module', key: 'module' },
    {
      title: '操作',
      key: 'action',
      render: () => <Tag color="blue">已授权</Tag>,
    },
  ];

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>角色权限配置</Title>
      <Card>
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary">添加角色</Button>
        </Space>
        <Table columns={columns} dataSource={[]} rowKey="id" />
      </Card>
    </div>
  );
}
