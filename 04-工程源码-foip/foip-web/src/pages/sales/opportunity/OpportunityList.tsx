import { useRef, useState, useEffect, useCallback } from 'react';
import { ProTable, type ProColumns, type ActionType } from '@ant-design/pro-components';
import {
  Button,
  Tag,
  Space,
  message,
  Drawer,
  Form,
  Input,
  InputNumber,
  DatePicker,
  Select,
  Modal,
  Card,
  Typography,
  Timeline,
  Empty,
  Row,
  Col,
  Tabs,
  Progress,
  Tooltip,
  Popconfirm,
} from 'antd';
import {
  PlusOutlined,
  PhoneOutlined,
  UserOutlined,
  DollarOutlined,
  CalendarOutlined,
  ArrowRightOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  TeamOutlined,
  AimOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import opportunityService from '@/services/opportunity';
import { useAuthStore } from '@/stores/useAuthStore';
import type { Opportunity, OpportunityFollow, OpportunityStage } from '@/types/opportunity';
import type { PageData } from '@/types/api';

const { TextArea } = Input;
const { Text, Title, Paragraph } = Typography;

/** Stage display configuration */
const stageConfig: Record<string, { label: string; color: string }> = {
  initial_contact: { label: '初步接触', color: 'blue' },
  needs_analysis: { label: '需求分析', color: 'cyan' },
  solution_proposal: { label: '方案报价', color: 'orange' },
  negotiation: { label: '商务谈判', color: 'purple' },
  won: { label: '赢单', color: 'green' },
  lost: { label: '输单', color: 'red' },
};

/** Source options */
const sourceOptions = [
  { label: '展会', value: '展会' },
  { label: '转介绍', value: '转介绍' },
  { label: '网络', value: '网络' },
  { label: '陌拜', value: '陌拜' },
  { label: '其他', value: '其他' },
];

/** Type options */
const typeOptions = [
  { label: '新客户', value: '新客户' },
  { label: '老客户增购', value: '老客户增购' },
  { label: '续费', value: '续费' },
];

/** Follow type options */
const followTypeOptions = [
  { label: '备注', value: 'note' },
  { label: '电话', value: 'call' },
  { label: '会议', value: 'meeting' },
  { label: '邮件', value: 'email' },
];

/** Follow type color map */
const followTypeColorMap: Record<string, string> = {
  note: 'default',
  call: 'blue',
  meeting: 'orange',
  email: 'green',
};

/** Follow type label map */
const followTypeLabelMap: Record<string, string> = {
  note: '备注',
  call: '电话',
  meeting: '会议',
  email: '邮件',
};

export default function OpportunityList() {
  const actionRef = useRef<ActionType>();
  const user = useAuthStore((s) => s.user);
  const userId = String(user?.id ?? '');

  // Tab state
  const [activeTab, setActiveTab] = useState<'all' | 'public' | 'private'>('all');
  const [publicCount, setPublicCount] = useState(0);

  // Stages
  const [stages, setStages] = useState<OpportunityStage[]>([]);

  // Create drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm] = Form.useForm();
  const [createLoading, setCreateLoading] = useState(false);

  // Stage change modal
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageOpportunity, setStageOpportunity] = useState<Opportunity | null>(null);
  const [stageChanging, setStageChanging] = useState(false);

  // Follow drawer
  const [followOpen, setFollowOpen] = useState(false);
  const [followOpportunity, setFollowOpportunity] = useState<Opportunity | null>(null);
  const [follows, setFollows] = useState<OpportunityFollow[]>([]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followForm] = Form.useForm();
  const [followSubmitting, setFollowSubmitting] = useState(false);

  // Detail drawer
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailOpportunity, setDetailOpportunity] = useState<Opportunity | null>(null);

  /** Load stages on mount */
  useEffect(() => {
    opportunityService.listStages().then((res) => {
      const data = res.data as unknown as OpportunityStage[];
      if (data) setStages(data);
    }).catch((err) => { console.error('[FOIP] 加载阶段失败:', err); });
  }, []);

  /** Load public pool count */
  const loadPublicCount = useCallback(() => {
    opportunityService.publicCount().then((res) => {
      const data = res.data as unknown as { count: number };
      if (data) setPublicCount(data.count);
    }).catch((err) => { console.error('[FOIP] 加载公海池数量失败:', err); });
  }, []);

  useEffect(() => {
    loadPublicCount();
  }, [loadPublicCount]);

  /** Compute stage distribution for funnel bar */
  const [stageDistribution, setStageDistribution] = useState<Record<string, number>>({});
  const [totalCount, setTotalCount] = useState(0);

  const stageColors: Record<string, string> = {
    initial_contact: '#1677ff',
    needs_analysis: '#13c2c2',
    solution_proposal: '#fa8c16',
    negotiation: '#722ed1',
    won: '#52c41a',
    lost: '#ff4d4f',
  };

  const stageOrder = ['initial_contact', 'needs_analysis', 'solution_proposal', 'negotiation', 'won', 'lost'];

  /** Columns */
  const columns: ProColumns<Opportunity>[] = [
    {
      title: '商机编码',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      copyable: true,
      search: false,
    },
    {
      title: '商机名称',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      ellipsis: true,
    },
    {
      title: '客户',
      dataIndex: 'customer_name',
      key: 'customer_name',
      width: 160,
      ellipsis: true,
      search: false,
      render: (_, record) => record.customer_name || '—',
    },
    {
      title: '预计金额',
      dataIndex: 'expected_amount',
      key: 'expected_amount',
      width: 130,
      search: false,
      render: (_, record) => (
        <Text style={{ color: '#1677ff', fontWeight: 500 }}>
          ¥{record.expected_amount?.toLocaleString?.() ?? record.expected_amount}
        </Text>
      ),
    },
    {
      title: '阶段',
      dataIndex: 'stage_code',
      key: 'stage_code',
      width: 130,
      render: (_, record) => {
        const cfg = stageConfig[record.stage_code];
        if (!cfg) return <Tag>{record.stage_code}</Tag>;
        return (
          <Tooltip title={`赢率: ${record.probability ?? 0}%`}>
            <Tag color={cfg.color}>{cfg.label} {record.probability != null ? `${record.probability}%` : ''}</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: '负责人',
      dataIndex: 'owner_name',
      key: 'owner_name',
      width: 100,
      search: false,
      render: (_, record) => record.owner_name || <Text type="secondary">未分配</Text>,
    },
    {
      title: '最后跟进',
      dataIndex: 'last_follow_at',
      key: 'last_follow_at',
      width: 160,
      search: false,
      render: (_, record) =>
        record.last_follow_at ? dayjs(record.last_follow_at).format('YYYY-MM-DD HH:mm') : '—',
    },
    {
      title: '操作',
      key: 'action',
      width: 280,
      search: false,
      render: (_, record) => {
        const isPublic = record.pool_type === 'public';
        const isMine = !isPublic && record.owner_id === userId;

        return (
          <Space size="small">
            <Button type="link" size="small" onClick={() => openDetail(record)}>
              详情
            </Button>

            {isPublic && (
              <Popconfirm
                title="确认领取"
                description={`确定要领取商机「${record.name}」吗？`}
                onConfirm={() => handleClaim(record.id)}
              >
                <Button type="link" size="small" style={{ color: '#52c41a' }}>
                  领取
                </Button>
              </Popconfirm>
            )}

            {isMine && (
              <>
                <Button type="link" size="small" onClick={() => openFollow(record)}>
                  跟进
                </Button>
                <Button type="link" size="small" onClick={() => openStageChange(record)}>
                  推进阶段
                </Button>
                <Popconfirm
                  title="确认退回"
                  description={`确定将商机「${record.name}」退回公海池？`}
                  onConfirm={() => handleRelease(record.id)}
                >
                  <Button type="link" size="small" danger>
                    退回公海
                  </Button>
                </Popconfirm>
              </>
            )}

            {!isPublic && !isMine && (
              <Text type="secondary" style={{ fontSize: 12 }}>无操作权限</Text>
            )}
          </Space>
        );
      },
    },
  ];

  /** Handlers */
  const handleClaim = async (id: string) => {
    try {
      await opportunityService.claim(id);
      message.success('领取成功');
      actionRef.current?.reload();
      loadPublicCount();
    } catch (err) {
      console.error('[FOIP] 领取商机失败:', err);
      message.error('领取失败');
    }
  };

  const handleRelease = async (id: string) => {
    try {
      await opportunityService.release(id);
      message.success('已退回公海');
      actionRef.current?.reload();
      loadPublicCount();
    } catch (err) {
      console.error('[FOIP] 退回公海失败:', err);
      message.error('操作失败');
    }
  };

  const handleCreate = async (values: Record<string, unknown>) => {
    setCreateLoading(true);
    try {
      const data = {
        ...values,
        expected_close_date: values.expected_close_date
          ? dayjs(values.expected_close_date as string).format('YYYY-MM-DD')
          : undefined,
      };
      await opportunityService.create(data as Parameters<typeof opportunityService.create>[0]);
      message.success('商机创建成功');
      setCreateOpen(false);
      createForm.resetFields();
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 创建商机失败:', err);
      message.error('创建失败');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleStageChange = async (stageCode: string) => {
    if (!stageOpportunity) return;
    setStageChanging(true);
    try {
      await opportunityService.updateStage(stageOpportunity.id, stageCode);
      message.success('阶段更新成功');
      setStageModalOpen(false);
      setStageOpportunity(null);
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 更新阶段失败:', err);
      message.error('操作失败');
    } finally {
      setStageChanging(false);
    }
  };

  const handleAddFollow = async (values: Record<string, unknown>) => {
    if (!followOpportunity) return;
    setFollowSubmitting(true);
    try {
      await opportunityService.addFollow(followOpportunity.id, {
        content: values.content as string,
        follow_type: values.follow_type as OpportunityFollow['follow_type'],
        next_follow_date: values.next_follow_date
          ? dayjs(values.next_follow_date as string).format('YYYY-MM-DD')
          : undefined,
      });
      message.success('跟进记录已添加');
      followForm.resetFields();
      loadFollows(followOpportunity.id);
    } catch (err) {
      console.error('[FOIP] 添加跟进记录失败:', err);
      message.error('添加失败');
    } finally {
      setFollowSubmitting(false);
    }
  };

  const loadFollows = async (id: string) => {
    setFollowLoading(true);
    try {
      const res = await opportunityService.listFollows(id);
      const data = res.data as unknown as OpportunityFollow[];
      setFollows(data || []);
    } catch (err) {
      console.error('[FOIP] 加载跟进记录失败:', err);
      setFollows([]);
    } finally {
      setFollowLoading(false);
    }
  };

  const openFollow = (record: Opportunity) => {
    setFollowOpportunity(record);
    setFollowOpen(true);
    loadFollows(record.id);
  };

  const openStageChange = (record: Opportunity) => {
    setStageOpportunity(record);
    setStageModalOpen(true);
  };

  const openDetail = async (record: Opportunity) => {
    setDetailOpportunity(null);
    setDetailOpen(true);
    try {
      const res = await opportunityService.getById(record.id);
      const data = res.data as unknown as Opportunity;
      setDetailOpportunity(data);
    } catch (err) {
      console.error('[FOIP] 加载商机详情失败:', err);
      message.error('加载详情失败');
    }
  };

  /** Tab items */
  const tabItems = [
    { key: 'all', label: '全部商机' },
    {
      key: 'public',
      label: (
        <Space size={4}>
          <TeamOutlined />
          公海池
          <Tag style={{ marginLeft: 4 }}>{publicCount}</Tag>
        </Space>
      ),
    },
    { key: 'private', label: '我的私海' },
  ];

  /** Toolbar */
  const toolbar = (
    <Space>
      <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
        新增商机
      </Button>
    </Space>
  );

  return (
    <div>
      {/* Tabs */}
      <Tabs
        activeKey={activeTab}
        onChange={(key) => setActiveTab(key as 'all' | 'public' | 'private')}
        items={tabItems}
        style={{ marginBottom: 0 }}
      />

      {/* Stage Funnel Bar */}
      {totalCount > 0 && (
        <Card size="small" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Text strong style={{ marginRight: 8, whiteSpace: 'nowrap' }}>
              <AimOutlined /> 阶段分布
            </Text>
            <div style={{ flex: 1, display: 'flex', height: 28, borderRadius: 4, overflow: 'hidden' }}>
              {stageOrder.map((code) => {
                const count = stageDistribution[code] || 0;
                const pct = totalCount > 0 ? (count / totalCount) * 100 : 0;
                const cfg = stageConfig[code];
                if (pct === 0) return null;
                return (
                  <Tooltip key={code} title={`${cfg?.label ?? code}: ${count}个`}>
                    <div
                      style={{
                        width: `${pct}%`,
                        minWidth: pct > 0 ? 24 : 0,
                        backgroundColor: stageColors[code] || '#d9d9d9',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                        transition: 'opacity 0.2s',
                      }}
                      onMouseEnter={(e) => { (e.target as HTMLElement).style.opacity = '0.8'; }}
                      onMouseLeave={(e) => { (e.target as HTMLElement).style.opacity = '1'; }}
                    >
                      {pct > 6 ? `${Math.round(pct)}%` : ''}
                    </div>
                  </Tooltip>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      {/* ProTable */}
      <ProTable<Opportunity>
        headerTitle="商机列表"
        actionRef={actionRef}
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto', defaultCollapsed: false }}
        toolbar={{ actions: [toolbar] }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        params={{ activeTab }}
        request={async (params) => {
          const { current, pageSize, stage_code, keyword, activeTab: tab } = params;
          const poolType =
            tab === 'public' ? 'public' : tab === 'private' ? 'private' : undefined;

          const res = await opportunityService.list({
            page: current || 1,
            page_size: pageSize || 20,
            pool_type: poolType as 'public' | 'private' | undefined,
            stage_code: stage_code as string | undefined,
            keyword: keyword as string | undefined,
          });

          const pageData = res.data as unknown as PageData<Opportunity>;
          const list = pageData?.list || [];

          // Compute stage distribution from returned data
          const dist: Record<string, number> = {};
          list.forEach((item) => {
            dist[item.stage_code] = (dist[item.stage_code] || 0) + 1;
          });
          setStageDistribution(dist);
          setTotalCount(pageData?.total || list.length);

          return {
            data: list,
            total: pageData?.total || 0,
            success: true,
          };
        }}
      />

      {/* Create Drawer */}
      <Drawer
        title="新增商机"
        open={createOpen}
        onClose={() => { setCreateOpen(false); createForm.resetFields(); }}
        width={560}
        destroyOnClose
        extra={
          <Space>
            <Button onClick={() => { setCreateOpen(false); createForm.resetFields(); }}>取消</Button>
            <Button type="primary" loading={createLoading} onClick={() => createForm.submit()}>
              创建
            </Button>
          </Space>
        }
      >
        <Form
          form={createForm}
          layout="vertical"
          onFinish={handleCreate}
          initialValues={{ source: '展会', type: '新客户' }}
        >
          <Form.Item
            name="name"
            label="商机名称"
            rules={[{ required: true, message: '请输入商机名称' }]}
          >
            <Input placeholder="请输入商机名称" />
          </Form.Item>

          <Form.Item name="customer_name" label="客户名称">
            <Input placeholder="请输入客户名称" />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="contact_name" label="联系人">
                <Input placeholder="联系人" prefix={<UserOutlined />} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="contact_phone" label="电话">
                <Input placeholder="电话" prefix={<PhoneOutlined />} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="expected_amount" label="预计金额">
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              precision={2}
              placeholder="请输入预计金额"
              prefix="¥"
              formatter={(value) => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
            />
          </Form.Item>

          <Form.Item name="expected_close_date" label="预计成交日期">
            <DatePicker style={{ width: '100%' }} placeholder="选择日期" />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="source" label="商机来源">
                <Select options={sourceOptions} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="type" label="商机类型">
                <Select options={typeOptions} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="stage_code" label="初始阶段">
            <Select
              placeholder="选择初始阶段"
              options={stages
                .filter((s) => !s.is_end)
                .map((s) => ({ label: `${s.name} (${s.probability}%)`, value: s.code }))}
            />
          </Form.Item>

          <Form.Item name="remark" label="备注">
            <TextArea rows={3} placeholder="备注信息" />
          </Form.Item>
        </Form>
      </Drawer>

      {/* Stage Change Modal */}
      <Modal
        title="推进阶段"
        open={stageModalOpen}
        onCancel={() => { setStageModalOpen(false); setStageOpportunity(null); }}
        footer={null}
        width={640}
        destroyOnClose
      >
        {stageOpportunity && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <Text strong>当前商机：</Text>
              <Text>{stageOpportunity.name}</Text>
              <Tag
                color={stageConfig[stageOpportunity.stage_code]?.color}
                style={{ marginLeft: 8 }}
              >
                {stageConfig[stageOpportunity.stage_code]?.label ?? stageOpportunity.stage_code}
                {' '}{stageOpportunity.probability ?? 0}%
              </Tag>
            </div>

            <Text strong style={{ display: 'block', marginBottom: 12 }}>选择目标阶段：</Text>
            <Row gutter={[12, 12]}>
              {stages.map((stage) => {
                const isCurrent = stage.code === stageOpportunity.stage_code;
                const isEnd = stage.is_end === 1;
                const cfg = stageConfig[stage.code] || { label: stage.name, color: 'default' };

                return (
                  <Col span={8} key={stage.code}>
                    <Card
                      size="small"
                      hoverable={!isCurrent}
                      loading={stageChanging && isCurrent}
                      style={{
                        border: isCurrent ? `2px solid ${stageColors[stage.code] || '#1677ff'}` : undefined,
                        backgroundColor: isCurrent ? `${stageColors[stage.code] || '#1677ff'}10` : undefined,
                        cursor: isCurrent ? 'default' : 'pointer',
                      }}
                      onClick={() => {
                        if (!isCurrent) handleStageChange(stage.code);
                      }}
                    >
                      <div style={{ textAlign: 'center' }}>
                        <Tag color={cfg.color}>{cfg.label}</Tag>
                        <div style={{ marginTop: 8 }}>
                          <Progress
                            type="circle"
                            percent={stage.probability}
                            size={50}
                            strokeColor={stageColors[stage.code] || '#1677ff'}
                          />
                        </div>
                        {isEnd ? (
                          <Text type="secondary" style={{ fontSize: 12 }}>
                            {stage.code === 'won' ? (
                              <><CheckCircleOutlined style={{ color: '#52c41a' }} /> 终态</>
                            ) : (
                              <><CloseCircleOutlined style={{ color: '#ff4d4f' }} /> 终态</>
                            )}
                          </Text>
                        ) : (
                          <div style={{ marginTop: 4 }}>
                            {isCurrent ? (
                              <Tag color="processing">当前阶段</Tag>
                            ) : (
                              <Text style={{ fontSize: 12, color: '#1677ff' }}>
                                <ArrowRightOutlined /> 推至此阶段
                              </Text>
                            )}
                          </div>
                        )}
                      </div>
                    </Card>
                  </Col>
                );
              })}
            </Row>

            {/* Probability change hint */}
            {stageOpportunity.probability != null && (
              <div style={{ marginTop: 16, padding: '12px 16px', backgroundColor: '#f6ffed', borderRadius: 6 }}>
                <Text type="secondary">
                  当前赢率 <Text strong>{stageOpportunity.probability}%</Text>
                  ，请选择合适的阶段推进。阶段变更将更新商机赢率。
                </Text>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Follow-up Drawer */}
      <Drawer
        title={followOpportunity ? `跟进记录 - ${followOpportunity.name}` : '跟进记录'}
        open={followOpen}
        onClose={() => { setFollowOpen(false); setFollowOpportunity(null); setFollows([]); }}
        width={560}
        destroyOnClose
      >
        {/* Follow history */}
        <div style={{ marginBottom: 24 }}>
          <Text strong style={{ display: 'block', marginBottom: 12 }}>
            跟进历史 ({follows.length})
          </Text>
          {follows.length > 0 ? (
            <Timeline
              items={follows.map((f) => ({
                color: followTypeColorMap[f.follow_type] === 'blue' ? 'blue'
                  : followTypeColorMap[f.follow_type] === 'orange' ? 'orange'
                  : followTypeColorMap[f.follow_type] === 'green' ? 'green'
                  : 'gray',
                children: (
                  <div>
                    <div style={{ marginBottom: 4 }}>
                      <Tag color={followTypeColorMap[f.follow_type]}>
                        {followTypeLabelMap[f.follow_type]}
                      </Tag>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {dayjs(f.created_at).format('YYYY-MM-DD HH:mm')}
                      </Text>
                    </div>
                    <Paragraph style={{ marginBottom: 4, whiteSpace: 'pre-wrap' }}>
                      {f.content}
                    </Paragraph>
                    {f.next_follow_date && (
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        <CalendarOutlined /> 下次跟进: {dayjs(f.next_follow_date).format('YYYY-MM-DD')}
                      </Text>
                    )}
                  </div>
                ),
              }))}
            />
          ) : (
            <Empty description="暂无跟进记录" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          )}
        </div>

        {/* Add follow form */}
        <div>
          <Text strong style={{ display: 'block', marginBottom: 12 }}>添加跟进</Text>
          <Form form={followForm} layout="vertical" onFinish={handleAddFollow}>
            <Form.Item
              name="follow_type"
              label="跟进方式"
              rules={[{ required: true, message: '请选择跟进方式' }]}
              initialValue="note"
            >
              <Select options={followTypeOptions} />
            </Form.Item>

            <Form.Item
              name="content"
              label="跟进内容"
              rules={[{ required: true, message: '请输入跟进内容' }]}
            >
              <TextArea rows={4} placeholder="请输入跟进内容" />
            </Form.Item>

            <Form.Item name="next_follow_date" label="下次跟进日期">
              <DatePicker style={{ width: '100%' }} placeholder="选择日期" />
            </Form.Item>

            <Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                loading={followSubmitting}
                block
              >
                提交跟进
              </Button>
            </Form.Item>
          </Form>
        </div>
      </Drawer>

      {/* Detail Drawer */}
      <Drawer
        title="商机详情"
        open={detailOpen}
        onClose={() => { setDetailOpen(false); setDetailOpportunity(null); }}
        width={560}
        destroyOnClose
      >
        {detailOpportunity ? (
          <div>
            <div style={{ marginBottom: 16 }}>
              <Title level={4} style={{ margin: 0 }}>{detailOpportunity.name}</Title>
              <Text type="secondary">{detailOpportunity.code}</Text>
            </div>

            <Row gutter={[16, 16]}>
              <Col span={12}>
                <Text type="secondary">客户名称</Text>
                <div><Text strong>{detailOpportunity.customer_name || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">联系人</Text>
                <div><Text strong>{detailOpportunity.contact_name || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">电话</Text>
                <div><Text strong>{detailOpportunity.contact_phone || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">预计金额</Text>
                <div>
                  <Text strong style={{ color: '#1677ff' }}>
                    ¥{detailOpportunity.expected_amount?.toLocaleString?.() ?? detailOpportunity.expected_amount}
                  </Text>
                </div>
              </Col>
              <Col span={12}>
                <Text type="secondary">预计成交日期</Text>
                <div><Text strong>{detailOpportunity.expected_close_date || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">阶段</Text>
                <div>
                  <Tag color={stageConfig[detailOpportunity.stage_code]?.color}>
                    {stageConfig[detailOpportunity.stage_code]?.label ?? detailOpportunity.stage_code}
                    {detailOpportunity.probability != null ? ` ${detailOpportunity.probability}%` : ''}
                  </Tag>
                </div>
              </Col>
              <Col span={12}>
                <Text type="secondary">商机来源</Text>
                <div><Text strong>{detailOpportunity.source || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">商机类型</Text>
                <div><Text strong>{detailOpportunity.type || '—'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">负责人</Text>
                <div><Text strong>{detailOpportunity.owner_name || '未分配'}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">公海/私海</Text>
                <div>
                  <Tag color={detailOpportunity.pool_type === 'public' ? 'blue' : 'green'}>
                    {detailOpportunity.pool_type === 'public' ? '公海池' : '私海'}
                  </Tag>
                </div>
              </Col>
              <Col span={12}>
                <Text type="secondary">跟进次数</Text>
                <div><Text strong>{detailOpportunity.follow_count}</Text></div>
              </Col>
              <Col span={12}>
                <Text type="secondary">创建时间</Text>
                <div><Text strong>{dayjs(detailOpportunity.created_at).format('YYYY-MM-DD HH:mm')}</Text></div>
              </Col>
              {detailOpportunity.lost_reason && (
                <Col span={24}>
                  <Text type="secondary">输单原因</Text>
                  <div><Text type="danger">{detailOpportunity.lost_reason}</Text></div>
                </Col>
              )}
            </Row>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Text type="secondary">加载中...</Text>
          </div>
        )}
      </Drawer>
    </div>
  );
}
