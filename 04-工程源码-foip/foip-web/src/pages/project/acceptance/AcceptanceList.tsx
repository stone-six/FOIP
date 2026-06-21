/**
 * 验收管理列表页
 * 支持：CRUD、状态推进、内部审核、客户签署、归档/取消、明细管理
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Button, Modal, Descriptions, Tabs, message, Popconfirm, Badge, Tooltip } from 'antd';
import {
  EyeOutlined, EditOutlined, CheckCircleOutlined, CloseCircleOutlined,
  SendOutlined, RollbackOutlined, FileProtectOutlined, ExclamationCircleOutlined,
  DollarOutlined, ProjectOutlined, PlusOutlined, DeleteOutlined,
} from '@ant-design/icons';
import acceptanceService from '@/services/acceptance';
import type {
  Acceptance, AcceptanceStatus, AcceptanceType, AcceptanceItem,
} from '@/types/acceptance';
import {
  ACCEPTANCE_TYPE_LABELS, ACCEPTANCE_TYPE_COLORS,
  ACCEPTANCE_STATUS_CONFIG, ITEM_TYPE_LABELS, ITEM_RESULT_CONFIG,
} from '@/types/acceptance';

const ACCEPTANCE_TYPE_OPTIONS = Object.entries(ACCEPTANCE_TYPE_LABELS).map(([k, v]) => ({ label: v, value: k }));
const STATUS_OPTIONS = Object.entries(ACCEPTANCE_STATUS_CONFIG).map(([k, v]) => ({ label: v.label, value: k }));

export default function AcceptanceList() {
  const actionRef = useRef<ActionType>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<Acceptance | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [signOpen, setSignOpen] = useState(false);
  const [signId, setSignId] = useState('');
  const [itemOpen, setItemOpen] = useState(false);
  const [itemAccId, setItemAccId] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);

  // 打开详情
  const openDetail = async (record: Acceptance) => {
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await acceptanceService.detail(record.id);
      if (res.data.code === 0) {
        setDetailData(res.data.data);
      }
    } catch (err) {
      console.error('[FOIP] 获取验收详情失败:', err);
      message.error('获取详情失败');
    } finally {
      setDetailLoading(false);
    }
  };

  const columns: ProColumns<Acceptance>[] = [
    { title: '编号', dataIndex: 'code', key: 'code', width: 150, copyable: true },
    { title: '验收单标题', dataIndex: 'title', key: 'title', width: 220, ellipsis: true },
    {
      title: '验收类型', dataIndex: 'acceptance_type', key: 'acceptance_type', width: 120,
      render: (_, r) => (
        <Tag color={ACCEPTANCE_TYPE_COLORS[r.acceptance_type as AcceptanceType] || 'default'}>
          {ACCEPTANCE_TYPE_LABELS[r.acceptance_type as AcceptanceType] || r.acceptance_type}
        </Tag>
      ),
    },
    {
      title: '状态', dataIndex: 'status', key: 'status', width: 110,
      render: (_, r) => {
        const cfg = ACCEPTANCE_STATUS_CONFIG[r.status as AcceptanceStatus];
        return cfg ? <Badge status={cfg.isEnd ? 'default' : 'processing'} text={cfg.label} /> : r.status;
      },
    },
    { title: '验收金额', dataIndex: 'amount', key: 'amount', width: 130,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}` },
    { title: '计划日期', dataIndex: 'planned_date', key: 'planned_date', width: 110 },
    { title: '提交时间', dataIndex: 'submitted_at', key: 'submitted_at', width: 160,
      render: (_, r) => r.submitted_at || '-' },
    { title: '客户签署', dataIndex: 'customer_signed_at', key: 'customer_signed_at', width: 160,
      render: (_, r) => r.customer_signed_at || '-' },
    { title: '操作', key: 'action', width: 340, fixed: 'right',
      render: (_, record) => {
        const status = record.status as AcceptanceStatus;
        const cfg = ACCEPTANCE_STATUS_CONFIG[status];
        return (
          <Space size="small" wrap>
            <a onClick={() => openDetail(record)}><EyeOutlined /> 详情</a>
            {status === 'draft' && (
              <>
                <a onClick={() => { setEditId(record.id); setEditOpen(true); }}><EditOutlined /> 编辑</a>
                <a onClick={() => handleSubmit(record.id)}><SendOutlined /> 提交</a>
                <Popconfirm title="确认取消此验收单?" onConfirm={() => handleCancel(record.id)}>
                  <a><CloseCircleOutlined /> 取消</a>
                </Popconfirm>
                <Popconfirm title="确认删除?仅草稿可删除" onConfirm={() => handleDelete(record.id)}>
                  <a style={{ color: '#ff4d4f' }}><DeleteOutlined /> 删除</a>
                </Popconfirm>
              </>
            )}
            {(status === 'submitted' || status === 'reviewing') && (
              <>
                <Popconfirm title="审核通过?" onConfirm={() => handleReview(record.id, 'approve')}>
                  <a><CheckCircleOutlined /> 通过</a>
                </Popconfirm>
                <a onClick={() => handleReview(record.id, 'reject')} style={{ color: '#ff4d4f' }}>
                  <RollbackOutlined /> 退回
                </a>
              </>
            )}
            {status === 'customer_confirming' && (
              <a onClick={() => { setSignId(record.id); setSignOpen(true); }}>
                <FileProtectOutlined /> 签署
              </a>
            )}
            {['passed', 'partial_passed', 'failed'].includes(status) && (
              <>
                <Popconfirm title="确认归档?" onConfirm={() => handleArchive(record.id)}>
                  <a><FileProtectOutlined /> 归档</a>
                </Popconfirm>
                {status === 'passed' && (
                  <>
                    <a onClick={() => handleTriggerInvoice(record.id)}><DollarOutlined /> 触发尾款</a>
                    <a onClick={() => handleCloseProject(record.id)}><ProjectOutlined /> 关项目</a>
                  </>
                )}
              </>
            )}
            {status === 'archived' && (
              <Popconfirm title="重新打开?" onConfirm={() => handleReopen(record.id)}>
                <a><RollbackOutlined /> 重开</a>
              </Popconfirm>
            )}
          </Space>
        );
      },
    },
  ];

  // ===== 操作处理 =====
  const handleSubmit = async (id: string) => {
    try {
      const res = await acceptanceService.submit(id);
      if (res.data.code === 0) { message.success('已提交'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 提交验收失败:', err); message.error('提交失败'); }
  };

  const handleCancel = async (id: string) => {
    try {
      const res = await acceptanceService.cancel(id);
      if (res.data.code === 0) { message.success('已取消'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 取消验收失败:', err); message.error('取消失败'); }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await acceptanceService.remove(id);
      if (res.data.code === 0) { message.success('已删除'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 删除验收失败:', err); message.error('删除失败'); }
  };

  const handleReview = async (id: string, action: 'approve' | 'reject') => {
    try {
      const res = await acceptanceService.review(id, { action });
      if (res.data.code === 0) { message.success(res.data.message); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 审核验收失败:', err); message.error('操作失败'); }
  };

  const handleArchive = async (id: string) => {
    try {
      const res = await acceptanceService.archive(id);
      if (res.data.code === 0) { message.success('已归档'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 归档验收失败:', err); message.error('归档失败'); }
  };

  const handleReopen = async (id: string) => {
    try {
      const res = await acceptanceService.reopen(id);
      if (res.data.code === 0) { message.success('已重新打开'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 重开验收失败:', err); message.error('操作失败'); }
  };

  const handleTriggerInvoice = async (id: string) => {
    try {
      const res = await acceptanceService.triggerFinalInvoice(id);
      if (res.data.code === 0) { message.success('尾款开票已触发'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 触发尾款失败:', err); message.error('触发失败'); }
  };

  const handleCloseProject = async (id: string) => {
    try {
      const res = await acceptanceService.closeProject(id);
      if (res.data.code === 0) { message.success('项目已关闭'); actionRef.current?.reload(); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 关闭项目失败:', err); message.error('操作失败'); }
  };

  // 明细管理
  const handleAddItem = async (values: Record<string, unknown>) => {
    try {
      const res = await acceptanceService.addItem(itemAccId, {
        name: values.name as string,
        item_type: values.item_type as string,
        expected_value: values.expected_value as string,
        weight: (values.weight as number) || 0,
        is_required: values.is_required as boolean,
      });
      if (res.data.code === 0) { message.success('明细已添加'); setItemOpen(false); }
      else message.error(res.data.message);
    } catch (err) { console.error('[FOIP] 添加验收明细失败:', err); message.error('添加失败'); }
  };

  return (
    <>
      <ProTable<Acceptance>
        columns={columns}
        actionRef={actionRef}
        cardBordered
        request={async (params) => {
          const res = await acceptanceService.list({
            page: params.current,
            page_size: params.pageSize,
            ...params,
          });
          return {
            data: res.data.data?.list || [],
            total: res.data.data?.total || 0,
            success: res.data.code === 0,
          };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        options={{ fullScreen: true, reload: true, setting: true }}
        pagination={{ pageSize: 20, showSizeChanger: true }}
        headerTitle="验收管理"
        toolBarRender={() => [
          <Button key="create" type="primary" onClick={() => { setEditId(''); setEditOpen(true); }}>
            <PlusOutlined /> 新建验收单
          </Button>,
        ]}
      />

      {/* 新建/编辑验收单 */}
      <ModalForm
        title={editId ? '编辑验收单' : '新建验收单'}
        open={editOpen}
        onOpenChange={setEditOpen}
        width={640}
        request={async () => {
          if (!editId) return {};
          const res = await acceptanceService.detail(editId);
          if (res.data.code === 0) return res.data.data;
          return {};
        }}
        onFinish={async (values) => {
          try {
            let res;
            if (editId) {
              res = await acceptanceService.update(editId, values);
            } else {
              res = await acceptanceService.create(values);
            }
            if (res.data.code === 0) {
              message.success(res.data.message);
              actionRef.current?.reload();
              return true;
            }
            message.error(res.data.message);
            return false;
          } catch (err) {
            console.error('[FOIP] 保存验收失败:', err);
            message.error('操作失败');
            return false;
          }
        }}
      >
        <ProFormText name="title" label="验收单标题" rules={[{ required: true, message: '请输入标题' }]} />
        <ProFormSelect name="acceptance_type" label="验收类型" options={ACCEPTANCE_TYPE_OPTIONS}
          initialValue="goods" rules={[{ required: true }]} />
        <ProFormText name="customer_id" label="客户ID" />
        <ProFormText name="contract_id" label="合同ID" />
        <ProFormText name="project_id" label="项目ID" />
        <ProFormText name="milestone_id" label="里程碑ID" />
        <ProFormDigit name="amount" label="验收金额" min={0} fieldProps={{ precision: 2 }} />
        <ProFormDatePicker name="planned_date" label="计划验收日期" />
        <ProFormSelect name="sign_method" label="签署方式"
          options={[
            { label: '电子签章', value: 'esign' },
            { label: '签收回执', value: 'receipt' },
            { label: '邮件确认', value: 'email_link' },
            { label: '企业微信', value: 'wechat' },
          ]} initialValue="esign" />
        <ProFormTextArea name="description" label="描述" />
        <ProFormTextArea name="internal_remark" label="内部备注" />
      </ModalForm>

      {/* 客户签署 */}
      <ModalForm
        title="客户签署"
        open={signOpen}
        onOpenChange={setSignOpen}
        width={560}
        onFinish={async (values) => {
          try {
            const res = await acceptanceService.sign(signId, {
              signer_name: values.signer_name as string,
              signer_contact: values.signer_contact as string,
              comment: values.comment as string,
            });
            if (res.data.code === 0) {
              message.success(`签署完成，结果：${res.data.data.overall_result}`);
              actionRef.current?.reload();
              return true;
            }
            message.error(res.data.message);
            return false;
          } catch (err) {
            console.error('[FOIP] 签署验收失败:', err);
            message.error('签署失败');
            return false;
          }
        }}
      >
        <ProFormText name="signer_name" label="签署人姓名" rules={[{ required: true }]} />
        <ProFormText name="signer_contact" label="联系方式" />
        <ProFormTextArea name="comment" label="备注" />
      </ModalForm>

      {/* 详情弹窗 */}
      <Modal
        title={detailData ? `验收单详情 - ${detailData.code}` : '验收单详情'}
        open={detailOpen}
        onCancel={() => { setDetailOpen(false); setDetailData(null); }}
        width={900}
        footer={null}
        loading={detailLoading}
        destroyOnClose
      >
        {detailData && (
          <Tabs defaultActiveKey="info" items={[
            {
              key: 'info', label: '基本信息',
              children: (
                <Descriptions column={2} size="small" bordered>
                  <Descriptions.Item label="编号">{detailData.code}</Descriptions.Item>
                  <Descriptions.Item label="状态">
                    <Badge status={ACCEPTANCE_STATUS_CONFIG[detailData.status as AcceptanceStatus]?.isEnd ? 'default' : 'processing'}
                      text={ACCEPTANCE_STATUS_CONFIG[detailData.status as AcceptanceStatus]?.label} />
                  </Descriptions.Item>
                  <Descriptions.Item label="标题" span={2}>{detailData.title}</Descriptions.Item>
                  <Descriptions.Item label="验收类型">
                    <Tag color={ACCEPTANCE_TYPE_COLORS[detailData.acceptance_type as AcceptanceType]}>
                      {ACCEPTANCE_TYPE_LABELS[detailData.acceptance_type as AcceptanceType]}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="签署方式">{detailData.sign_method}</Descriptions.Item>
                  <Descriptions.Item label="验收金额">¥{(detailData.amount || 0).toLocaleString()} {detailData.currency}</Descriptions.Item>
                  <Descriptions.Item label="计划日期">{detailData.planned_date || '-'}</Descriptions.Item>
                  <Descriptions.Item label="提交时间">{detailData.submitted_at || '-'}</Descriptions.Item>
                  <Descriptions.Item label="发送客户">{detailData.customer_sent_at || '-'}</Descriptions.Item>
                  <Descriptions.Item label="客户签署">{detailData.customer_signed_at || '-'}</Descriptions.Item>
                  <Descriptions.Item label="完成时间">{detailData.finalized_at || '-'}</Descriptions.Item>
                  <Descriptions.Item label="描述" span={2}>{detailData.description || '-'}</Descriptions.Item>
                  <Descriptions.Item label="内部备注" span={2}>{detailData.internal_remark || '-'}</Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: 'items', label: `验收明细 (${detailData.items?.length || 0})`,
              children: (
                <div>
                  <Space style={{ marginBottom: 8 }}>
                    <Button size="small" type="primary" onClick={() => {
                      setItemAccId(detailData.id); setItemOpen(true);
                    }}><PlusOutlined /> 添加明细</Button>
                  </Space>
                  <ProTable<AcceptanceItem>
                    dataSource={detailData.items || []}
                    rowKey="id"
                    search={false}
                    options={false}
                    pagination={false}
                    columns={[
                      { title: '序号', width: 60, render: (_, __, idx) => idx + 1 },
                      { title: '名称', dataIndex: 'name', width: 180 },
                      { title: '类型', dataIndex: 'item_type', width: 100,
                        render: (_, r) => ITEM_TYPE_LABELS[r.item_type] || r.item_type },
                      { title: '期望值', dataIndex: 'expected_value', width: 140, ellipsis: true },
                      { title: '实际值', dataIndex: 'actual_value', width: 140, ellipsis: true,
                        render: (_, r) => r.actual_value || '-' },
                      { title: '权重', dataIndex: 'weight', width: 80 },
                      { title: '必选', dataIndex: 'is_required', width: 70,
                        render: (_, r) => r.is_required ? <Tag color="red">是</Tag> : '否' },
                      { title: '评分', dataIndex: 'score', width: 80,
                        render: (_, r) => r.score > 0 ? r.score : '-' },
                      { title: '结果', dataIndex: 'item_result', width: 100,
                        render: (_, r) => {
                          const cfg = ITEM_RESULT_CONFIG[r.item_result];
                          return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.item_result;
                        },
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'signatures', label: `签署记录 (${detailData.signatures?.length || 0})`,
              children: (
                <ProTable
                  dataSource={detailData.signatures || []}
                  rowKey="id"
                  search={false}
                  options={false}
                  pagination={false}
                  columns={[
                    { title: '签署方', dataIndex: 'sign_role', width: 100 },
                    { title: '签署人', dataIndex: 'signer_name', width: 120 },
                    { title: '联系方式', dataIndex: 'signer_contact', width: 150 },
                    { title: '签署方式', dataIndex: 'sign_method', width: 100 },
                    { title: '状态', dataIndex: 'sign_status', width: 100,
                      render: (_, r) => {
                        const labels: Record<string, { label: string; color: string }> = {
                          pending: { label: '待签署', color: 'default' },
                          signed: { label: '已签署', color: 'success' },
                          rejected: { label: '已拒签', color: 'error' },
                        };
                        const cfg = labels[r.sign_status];
                        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.sign_status;
                      },
                    },
                    { title: '签署时间', dataIndex: 'signed_at', width: 160 },
                    { title: '备注', dataIndex: 'comment', width: 160, ellipsis: true },
                  ]}
                />
              ),
            },
            {
              key: 'followups', label: `后续动作 (${detailData.followups?.length || 0})`,
              children: (
                <ProTable
                  dataSource={detailData.followups || []}
                  rowKey="id"
                  search={false}
                  options={false}
                  pagination={false}
                  columns={[
                    { title: '动作类型', dataIndex: 'action_type', width: 120 },
                    { title: '目标模块', dataIndex: 'target_module', width: 100 },
                    { title: '状态', dataIndex: 'action_status', width: 100,
                      render: (_, r) => {
                        const labels: Record<string, { label: string; color: string }> = {
                          pending: { label: '待处理', color: 'default' },
                          triggered: { label: '已触发', color: 'processing' },
                          completed: { label: '已完成', color: 'success' },
                          failed: { label: '失败', color: 'error' },
                          skipped: { label: '已跳过', color: 'warning' },
                        };
                        const cfg = labels[r.action_status];
                        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.action_status;
                      },
                    },
                    { title: '重试', dataIndex: 'retry_count', width: 60 },
                    { title: '触发时间', dataIndex: 'triggered_at', width: 160 },
                    { title: '完成时间', dataIndex: 'completed_at', width: 160 },
                  ]}
                />
              ),
            },
            {
              key: 'result', label: '验收结果',
              children: detailData.result ? (
                <Descriptions column={2} size="small" bordered>
                  <Descriptions.Item label="整体结果">
                    <Tag color={detailData.result.overall_result === 'passed' ? 'success'
                      : detailData.result.overall_result === 'partial_passed' ? 'warning' : 'error'}>
                      {detailData.result.overall_result === 'passed' ? '通过'
                        : detailData.result.overall_result === 'partial_passed' ? '部分通过' : '不通过'}
                    </Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="加权分">{detailData.result.weighted_score}</Descriptions.Item>
                  <Descriptions.Item label="总项数">{detailData.result.total_items}</Descriptions.Item>
                  <Descriptions.Item label="通过">{detailData.result.passed_items}</Descriptions.Item>
                  <Descriptions.Item label="失败">{detailData.result.failed_items}</Descriptions.Item>
                  <Descriptions.Item label="豁免">{detailData.result.waived_items}</Descriptions.Item>
                  <Descriptions.Item label="决定人">{detailData.result.decided_by}</Descriptions.Item>
                  <Descriptions.Item label="决定时间">{detailData.result.decided_at}</Descriptions.Item>
                  <Descriptions.Item label="备注" span={2}>{detailData.result.final_comment || '-'}</Descriptions.Item>
                </Descriptions>
              ) : <div style={{ color: '#999' }}>暂无结果</div>,
            },
          ]} />
        )}
      </Modal>

      {/* 添加明细弹窗 */}
      <ModalForm
        title="添加验收明细"
        open={itemOpen}
        onOpenChange={setItemOpen}
        width={480}
        onFinish={handleAddItem}
      >
        <ProFormText name="name" label="明细名称" rules={[{ required: true }]} />
        <ProFormSelect name="item_type" label="明细类型" initialValue="quantity"
          options={[
            { label: '数量', value: 'quantity' },
            { label: '规格', value: 'spec' },
            { label: 'SLA指标', value: 'sla' },
            { label: '主观评分', value: 'subjective' },
          ]} />
        <ProFormText name="expected_value" label="期望值" />
        <ProFormDigit name="weight" label="权重 (0-1)" min={0} max={1} fieldProps={{ step: 0.1 }} />
        <ProFormSelect name="is_required" label="是否必选项" initialValue={true}
          options={[{ label: '是', value: true }, { label: '否', value: false }]} />
      </ModalForm>
    </>
  );
}
