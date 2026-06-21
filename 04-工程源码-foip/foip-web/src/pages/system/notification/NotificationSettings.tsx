import { useEffect, useState, useCallback } from 'react';
import {
  Card, Switch, Typography, Divider, TimePicker, Button,
  message, Spin, Space, Row, Col, Tag, Form,
} from 'antd';
import { BellOutlined, MailOutlined, MessageOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import notificationService from '@/services/notification';

const { Title, Text } = Typography;

interface EventItem {
  event_type: string;
  name: string;
  module: string;
  channels: string[];
}

interface Subscription {
  id?: string;
  event_type: string;
  channel: string;
  is_enabled: boolean | number;
}

interface QuietHours {
  start_time: string;
  end_time: string;
  timezone: string;
  is_enabled: boolean | number;
}

const CHANNEL_CONFIG: Record<string, { icon: React.ReactNode; label: string }> = {
  in_app: { icon: <BellOutlined />, label: '站内信' },
  email: { icon: <MailOutlined />, label: '邮件' },
  sms: { icon: <MessageOutlined />, label: '短信' },
};

const MODULE_COLORS: Record<string, string> = {
  '招投标': 'orange',
  'OTC回款': 'purple',
  '验收管理': 'green',
  '合同管理': 'cyan',
  '项目管理': 'blue',
  '审批流程': 'red',
};

export default function NotificationSettings() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [quietHours, setQuietHours] = useState<QuietHours | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [eventsRes, subsRes, quietRes] = await Promise.all([
        notificationService.listSubscriptionEvents(),
        notificationService.listSubscriptions(),
        notificationService.getQuietHours(),
      ]);
      setEvents(eventsRes.data || []);
      setSubscriptions(subsRes.data || []);
      setQuietHours(quietRes.data || null);
    } catch { console.error('[FOIP] Failed to load notification settings'); }
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const isSubscribed = (eventType: string, channel: string) => {
    const sub = subscriptions.find(s => s.event_type === eventType && s.channel === channel);
    return sub ? !!sub.is_enabled : false;
  };

  const handleToggle = async (eventType: string, channel: string, checked: boolean) => {
    setSubscriptions(prev => {
      const existing = prev.findIndex(s => s.event_type === eventType && s.channel === channel);
      if (existing >= 0) {
        const updated = [...prev];
        updated[existing] = { ...updated[existing], is_enabled: checked };
        return updated;
      }
      return [...prev, { event_type: eventType, channel, is_enabled: checked }];
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Backend accepts one subscription per request, so send individually
      const promises = subscriptions.map(s =>
        notificationService.upsertSubscription({
          event_type: s.event_type,
          channels: s.channel,
          enabled: !!s.is_enabled,
        }),
      );
      await Promise.all(promises);
      message.success('通知偏好保存成功');
    } catch {
      message.error('保存失败');
    }
    setSaving(false);
  };

  const handleSaveQuietHours = async (values: { start_time?: dayjs.Dayjs; end_time?: dayjs.Dayjs; is_enabled?: boolean }) => {
    try {
      await notificationService.updateQuietHours({
        start_time: values.start_time?.format('HH:mm') || quietHours?.start_time || '22:00',
        end_time: values.end_time?.format('HH:mm') || quietHours?.end_time || '08:00',
        enabled: values.is_enabled ?? !!quietHours?.is_enabled,
      });
      message.success('静默时段保存成功');
      fetchData();
    } catch {
      message.error('保存失败');
    }
  };

  if (loading) return <div style={{ textAlign: 'center', padding: 48 }}><Spin size="large" /></div>;

  // Group events by module
  const moduleGroups: Record<string, EventItem[]> = {};
  events.forEach(e => {
    if (!moduleGroups[e.module]) moduleGroups[e.module] = [];
    moduleGroups[e.module].push(e);
  });

  return (
    <div style={{ maxWidth: 800 }}>
      <Title level={4}>通知偏好设置</Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: 24 }}>
        选择您希望接收的通知类型和渠道。站内信默认开启，邮件/短信需手动订阅。
      </Text>

      {Object.entries(moduleGroups).map(([moduleName, moduleEvents]) => (
        <Card
          key={moduleName}
          title={
            <Space>
              <Tag color={MODULE_COLORS[moduleName] || 'default'}>{moduleName}</Tag>
              <Text>{moduleEvents.length} 个事件</Text>
            </Space>
          }
          style={{ marginBottom: 16 }}
        >
          {moduleEvents.map(evt => (
            <Row key={evt.event_type} style={{ padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
              <Col span={8}>
                <Text>{evt.name}</Text>
                <br />
                <Text type="secondary" style={{ fontSize: 12 }}>{evt.event_type}</Text>
              </Col>
              <Col span={16}>
                <Space size={24}>
                  {evt.channels.map(ch => {
                    const cfg = CHANNEL_CONFIG[ch];
                    return (
                      <Space key={ch} size={4}>
                        {cfg?.icon}
                        <Switch
                          size="small"
                          checked={isSubscribed(evt.event_type, ch)}
                          onChange={(checked) => handleToggle(evt.event_type, ch, checked)}
                        />
                        <Text style={{ fontSize: 12 }}>{cfg?.label || ch}</Text>
                      </Space>
                    );
                  })}
                </Space>
              </Col>
            </Row>
          ))}
        </Card>
      ))}

      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <Button type="primary" loading={saving} onClick={handleSave}>
          保存通知偏好
        </Button>
      </div>

      <Divider />

      <Title level={4}>静默时段</Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
        设置免打扰时间，期间仅写入站内信，不发送邮件/短信等外部通知。
      </Text>

      <Card>
        <Form
          layout="inline"
          initialValues={{
            start_time: quietHours?.start_time ? dayjs(quietHours.start_time, 'HH:mm') : dayjs('22:00', 'HH:mm'),
            end_time: quietHours?.end_time ? dayjs(quietHours.end_time, 'HH:mm') : dayjs('08:00', 'HH:mm'),
            is_enabled: !!quietHours?.is_enabled,
          }}
          onFinish={handleSaveQuietHours}
        >
          <Form.Item label="开始时间" name="start_time">
            <TimePicker format="HH:mm" />
          </Form.Item>
          <Form.Item label="结束时间" name="end_time">
            <TimePicker format="HH:mm" />
          </Form.Item>
          <Form.Item label="启用" name="is_enabled" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit">保存静默时段</Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
}
