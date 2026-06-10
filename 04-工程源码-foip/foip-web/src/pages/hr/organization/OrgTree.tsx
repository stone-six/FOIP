import { Card, Tree, Typography } from 'antd';
import type { DataNode } from 'antd/es/tree';

const { Title } = Typography;

export default function OrgTree() {
  const treeData: DataNode[] = [
    {
      title: 'XX科技有限公司',
      key: '1',
      children: [
        { title: '销售部', key: '1-1' },
        { title: '技术部', key: '1-2' },
        { title: '财务部', key: '1-3' },
        { title: '人事行政部', key: '1-4' },
      ],
    },
  ];

  return (
    <Card>
      <Title level={5}>组织架构</Title>
      <Tree treeData={treeData} defaultExpandAll showLine />
    </Card>
  );
}
