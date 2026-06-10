import { List, Card, Typography, Tag, Badge } from 'antd';
import {
  MailOutlined,
  BellOutlined,
  WarningOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';

const { Title } = Typography;

export default function NotificationCenter() {
  const data = [
    {
      id: 1,
      title: '您有一条新的审批待办',
      type: 'approval',
      time: '10分钟前',
      read: false,
    },
    {
      id: 2,
      title: 'License 将于30天后到期',
      type: 'system',
      time: '1小时前',
      read: false,
    },
    {
      id: 3,
      title: '项目 "智慧园区" 立项已通过',
      type: 'info',
      time: '2小时前',
      read: true,
    },
  ];

  const getIcon = (type: string) => {
    switch (type) {
      case 'approval':
        return <BellOutlined style={{ color: '#faad14' }} />;
      case 'system':
        return <WarningOutlined style={{ color: '#ff4d4f' }} />;
      default:
        return <MailOutlined style={{ color: '#1677ff' }} />;
    }
  };

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>消息中心</Title>
      <Card>
        <List
          dataSource={data}
          renderItem={(item) => (
            <List.Item>
              <List.Item.Meta
                avatar={getIcon(item.type)}
                title={
                  <span>
                    {!item.read && <Badge status="processing" />}
                    {item.title}
                  </span>
                }
                description={item.time}
              />
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
}
