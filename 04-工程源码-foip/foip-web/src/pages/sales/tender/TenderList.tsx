/**
 * 招投标项目管理页
 * 支持：CRUD、状态推进、参与方/文档/投标管理、开标/评标、中标转合同/商机
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker, ProFormTextArea } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Button, Drawer, Descriptions, Tabs, message, Popconfirm, Table, List, Upload } from 'antd';
import type { UploadProps } from 'antd';
import {
  EyeOutlined, EditOutlined, CheckCircleOutlined, FileTextOutlined,
  TeamOutlined, TrophyOutlined, UploadOutlined, PlusOutlined,
  UnlockOutlined, AuditOutlined, SendOutlined,
} from '@ant-design/icons';
import biddingService from '@/services/bidding';
import type { Tender, TenderStatus, TenderType, TenderRound, TenderParticipant, TenderBid, TenderDocument, EvaluationTemplate } from '@/types/bidding';
import { TENDER_TYPE_LABELS, TENDER_STATUS_CONFIG, PARTICIPANT_TYPE_LABELS } from '@/types/bidding';

const TENDER_TYPE_OPTIONS = Object.entries(TENDER_TYPE_LABELS).map(([k, v]) => ({ label: v, value: k }));

const PARTICIPANT_TYPE_OPTIONS = Object.entries(PARTICIPANT_TYPE_LABELS).map(([k, v]) => ({ label: v, value: k }));

export default function TenderList() {
  const actionRef = useRef<ActionType>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTender, setDetailTender] = useState<Tender | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusId, setStatusId] = useState('');
  const [statusCurrent, setStatusCurrent] = useState('');
  const [resultOpen, setResultOpen] = useState(false);
  const [resultId, setResultId] = useState('');
  const [templates, setTemplates] = useState<EvaluationTemplate[]>([]);

  // Detail sub-panel modals
  const [addParticipantOpen, setAddParticipantOpen] = useState(false);
  const [addBidOpen, setAddBidOpen] = useState(false);
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalTenderId, setEvalTenderId] = useState('');

  const columns: ProColumns<Tender>[] = [
    { title: '编号', dataIndex: 'code', key: 'code', width: 160, copyable: true },
    { title: '项目名称', dataIndex: 'name', key: 'name', width: 220, ellipsis: true },
    { title: '采购方式', dataIndex: 'type', key: 'type', width: 110,
      render: (_, r) => TENDER_TYPE_LABELS[r.type as TenderType] || r.type },
    { title: '招标人', dataIndex: 'procurement_org', key: 'procurement_org', width: 180, ellipsis: true },
    { title: '预算金额', dataIndex: 'estimated_amount', key: 'estimated_amount', width: 130,
      render: (_, r) => `¥${(r.estimated_amount || 0).toLocaleString()}` },
    { title: '公告日期', dataIndex: 'publish_date', key: 'publish_date', width: 110 },
    { title: '投标截止', dataIndex: 'bid_deadline', key: 'bid_deadline', width: 150 },
    { title: '状态', dataIndex: 'status', key: 'status', width: 110,
      render: (_, r) => {
        const cfg = TENDER_STATUS_CONFIG[r.status as TenderStatus];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    { title: '操作', key: 'action', width: 300, fixed: 'right',
      render: (_, record) => (
        <Space size="small" wrap>
          <a onClick={() => openDetail(record)}><EyeOutlined /> 详情</a>
          {['draft', 'registered'].includes(record.status) && (
            <a onClick={() => { setEditId(record.id); setEditOpen(true); }}><EditOutlined /> 编辑</a>
          )}
          <a onClick={() => { setStatusId(record.id); setStatusCurrent(record.status); setStatusOpen(true); }}>
            <CheckCircleOutlined /> 推进
          </a>
          {record.status === 'awarded' && (
            <a onClick={() => { setResultId(record.id); setResultOpen(true); }}>
              <TrophyOutlined /> 转合同
            </a>
          )}
        </Space>
      ),
    },
  ];

  const openDetail = async (tender: Tender) => {
    setDetailLoading(true);
    setDetailOpen(true);
    try {
      const res = await biddingService.getTender(tender.id);
      if (res.data?.code === 0) {
        setDetailTender(res.data.data!);
      }
    } catch { message.error('加载详情失败'); }
    finally { setDetailLoading(false); }
  };

  const refreshDetail = async () => {
    if (!detailTender) return;
    const res = await biddingService.getTender(detailTender.id);
    if (res.data?.code === 0) setDetailTender(res.data.data!);
  };

  const loadTemplates = async () => {
    const res = await biddingService.listEvalTemplates();
    if (res.data?.code === 0) setTemplates(res.data.data || []);
  };

  const getNextStatuses = (current: string): string[] => {
    const transitions: Record<string, string[]> = {
      draft: ['registered', 'cancelled'],
      registered: ['prequalifying', 'documenting'],
      prequalifying: ['prequalified', 'unawarded', 'cancelled'],
      prequalified: ['documenting'],
      documenting: ['bidding', 'cancelled'],
      bidding: ['opening'],
      opening: ['evaluating'],
      evaluating: ['awarded', 'unawarded', 'cancelled'],
      awarded: ['closed'],
      unawarded: ['closed'],
      cancelled: ['closed'],
    };
    return transitions[current] || [];
  };

  const canManageRounds = (status: string) => ['draft', 'registered', 'prequalifying'].includes(status);
  const canManageParticipants = (status: string) => !['closed', 'cancelled'].includes(status);
  const canManageDocuments = (status: string) => !['closed'].includes(status);
  const canAddBids = (status: string) => ['bidding', 'opening'].includes(status);
  const canOpenBids = (status: string) => status === 'bidding';
  const canEvaluate = (status: string) => status === 'opening';
  const canPublishResult = (status: string) => status === 'evaluating';

  // --- Detail Drawer Tabs ---
  const participantColumns = [
    { title: '角色', dataIndex: 'participant_type', width: 110,
      render: (v: string) => <Tag>{PARTICIPANT_TYPE_LABELS[v] || v}</Tag> },
    { title: '公司名称', dataIndex: 'company_name', ellipsis: true },
    { title: '联系人', dataIndex: 'contact_name', width: 100 },
    { title: '电话', dataIndex: 'contact_phone', width: 130 },
    { title: '资质状态', dataIndex: 'qualification_status', width: 100 },
  ];

  const bidColumns = [
    { title: '类型', dataIndex: 'bid_type', width: 80 },
    { title: '报价', dataIndex: 'bid_amount', width: 130, render: (v: number) => `¥${(v || 0).toLocaleString()}` },
    { title: '交付周期', dataIndex: 'delivery_period', width: 100 },
    { title: '技术得分', dataIndex: 'technical_score', width: 90 },
    { title: '商务得分', dataIndex: 'commercial_score', width: 90 },
    { title: '总分', dataIndex: 'total_score', width: 80 },
    { title: '排名', dataIndex: 'rank', width: 70 },
    { title: '是否中标', dataIndex: 'is_winner', width: 90,
      render: (v: number) => v ? <Tag color="green">是</Tag> : null },
  ];

  const docColumns = [
    { title: '文档名称', dataIndex: 'doc_name', ellipsis: true },
    { title: '类型', dataIndex: 'doc_type', width: 110 },
    { title: '上传时间', dataIndex: 'created_at', width: 160 },
  ];

  return (
    <>
      <ProTable<Tender>
        headerTitle="招投标管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await biddingService.listTenders({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            ...params,
          });
          return {
            data: res.data?.data?.list || [],
            total: res.data?.data?.total || 0,
            success: true,
          };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <ModalForm key="create" title="新增招投标项目" trigger={<Button type="primary"><PlusOutlined /> 新增项目</Button>}
            onFinish={async (values) => {
              await biddingService.createTender(values);
              message.success('创建成功');
              actionRef.current?.reload();
              return true;
            }}
            modalProps={{ onOpenChange: (open) => { if (open) loadTemplates(); } }}
          >
            <ProFormText name="name" label="项目名称" rules={[{ required: true }]} />
            <ProFormSelect name="type" label="采购方式" options={TENDER_TYPE_OPTIONS} rules={[{ required: true }]}
              initialValue="open_bidding" />
            <ProFormText name="procurement_org" label="招标人" />
            <ProFormText name="procurement_contact" label="招标联系人" />
            <ProFormSelect name="subject_category" label="标的物类别"
              options={[{ label: '工程', value: 'engineering' }, { label: '货物', value: 'goods' }, { label: '服务', value: 'service' }, { label: '其他', value: 'other' }]}
              initialValue="service" />
            <ProFormDigit name="estimated_amount" label="预算金额" fieldProps={{ precision: 2 }} />
            <ProFormDatePicker name="publish_date" label="公告日期" />
            <ProFormDatePicker name="bid_deadline" label="投标截止" />
            <ProFormSelect name="evaluation_template_id" label="评分模板"
              options={templates.map(t => ({ label: t.name, value: t.id }))} />
            <ProFormTextArea name="remark" label="备注" />
          </ModalForm>,
        ]}
      />

      {/* ========== 详情 Drawer ========== */}
      <Drawer
        title={`招投标详情 - ${detailTender?.code || ''}`}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        width={1000}
        loading={detailLoading}
        extra={detailTender && (
          <Space>
            {canManageRounds(detailTender.status) && (
              <ModalForm key="addRound" title="添加轮次/标段" trigger={<Button size="small"><PlusOutlined /> 添加轮次</Button>}
                onFinish={async (values) => {
                  await biddingService.addRound(detailTender.id, values);
                  message.success('轮次已添加');
                  refreshDetail();
                  return true;
                }}
              >
                <ProFormText name="round_name" label="轮次名称" rules={[{ required: true }]} />
                <ProFormSelect name="round_type" label="类型" options={[
                  { label: '标段', value: 'lot' }, { label: '轮次', value: 'round' }, { label: '品目', value: 'item' },
                ]} initialValue="round" />
                <ProFormText name="description" label="描述" />
              </ModalForm>
            )}
            {canManageParticipants(detailTender.status) && (
              <Button size="small" onClick={() => setAddParticipantOpen(true)}><TeamOutlined /> 添加参与方</Button>
            )}
            {canManageDocuments(detailTender.status) && (
              <Upload key="docUpload" showUploadList={false}
                customRequest={async (options: Parameters<NonNullable<UploadProps['customRequest']>>[0]) => {
                  const formData = new FormData();
                  formData.append('file', options.file);
                  formData.append('doc_type', 'bid_doc');
                  await biddingService.uploadDocument(detailTender.id, formData);
                  message.success('上传成功');
                  refreshDetail();
                }}
              >
                <Button size="small" icon={<UploadOutlined />}>上传文档</Button>
              </Upload>
            )}
            {canOpenBids(detailTender.status) && (
              <Popconfirm title="确认开标？开标后不可撤回" onConfirm={async () => {
                await biddingService.openTender(detailTender.id);
                message.success('已开标');
                refreshDetail();
              }}>
                <Button size="small" type="primary"><UnlockOutlined /> 开标</Button>
              </Popconfirm>
            )}
            {canPublishResult(detailTender.status) && (
              <Button size="small" type="primary" onClick={() => {
                setEvalTenderId(detailTender.id);
                setEvalOpen(true);
              }}><TrophyOutlined /> 发布结果</Button>
            )}
          </Space>
        )}
      >
        {detailTender && (
          <Tabs items={[
            {
              key: 'info', label: '基本信息', children: (
                <Descriptions bordered size="small" column={2}>
                  <Descriptions.Item label="编号">{detailTender.code}</Descriptions.Item>
                  <Descriptions.Item label="状态">
                    {(() => { const cfg = TENDER_STATUS_CONFIG[detailTender.status as TenderStatus]; return <Tag color={cfg?.color}>{cfg?.label}</Tag>; })()}
                  </Descriptions.Item>
                  <Descriptions.Item label="项目名称" span={2}>{detailTender.name}</Descriptions.Item>
                  <Descriptions.Item label="采购方式">{TENDER_TYPE_LABELS[detailTender.type as TenderType]}</Descriptions.Item>
                  <Descriptions.Item label="标的物">{detailTender.subject_category}</Descriptions.Item>
                  <Descriptions.Item label="招标人">{detailTender.procurement_org}</Descriptions.Item>
                  <Descriptions.Item label="联系人">{detailTender.procurement_contact}</Descriptions.Item>
                  <Descriptions.Item label="预算">¥{(detailTender.estimated_amount || 0).toLocaleString()}</Descriptions.Item>
                  <Descriptions.Item label="公告日期">{detailTender.publish_date}</Descriptions.Item>
                  <Descriptions.Item label="投标截止">{detailTender.bid_deadline}</Descriptions.Item>
                  <Descriptions.Item label="描述" span={2}>{detailTender.subject_description}</Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: 'rounds', label: `轮次 (${(detailTender.rounds || []).length})`, children: (
                (detailTender.rounds || []).length === 0 ? <p style={{ color: '#999' }}>暂无轮次</p> :
                  <List dataSource={detailTender.rounds} renderItem={(r: TenderRound) => (
                    <Descriptions key={r.id} bordered size="small" column={2} style={{ marginBottom: 8 }}>
                      <Descriptions.Item label="名称">{r.round_name}</Descriptions.Item>
                      <Descriptions.Item label="类型">{r.round_type}</Descriptions.Item>
                      <Descriptions.Item label="描述" span={2}>{r.description}</Descriptions.Item>
                    </Descriptions>
                  )} />
              ),
            },
            {
              key: 'participants', label: `参与方 (${(detailTender.participants || []).length})`,
              children: <Table rowKey="id" dataSource={detailTender.participants || []} columns={participantColumns} pagination={false} size="small" />,
            },
            {
              key: 'documents', label: `文档 (${(detailTender.documents || []).length})`,
              children: <Table rowKey="id" dataSource={detailTender.documents || []} columns={docColumns} pagination={false} size="small" />,
            },
            {
              key: 'bids', label: `投标 (${(detailTender.bids || []).length})`,
              children: (
                <>
                  {canAddBids(detailTender.status) && (
                    <div style={{ marginBottom: 12 }}>
                      <Button size="small" type="primary" onClick={() => setAddBidOpen(true)}><PlusOutlined /> 提交投标</Button>
                    </div>
                  )}
                  <Table rowKey="id" dataSource={detailTender.bids || []} columns={bidColumns} pagination={false} size="small" />
                </>
              ),
            },
          ]} />
        )}
      </Drawer>

      {/* 添加参与方弹窗 */}
      <ModalForm title="添加参与方" open={addParticipantOpen} onOpenChange={setAddParticipantOpen}
        onFinish={async (values) => {
          if (!detailTender) return false;
          await biddingService.addParticipant(detailTender.id, values);
          message.success('参与方已添加');
          refreshDetail();
          return true;
        }}
      >
        <ProFormSelect name="participant_type" label="角色" options={PARTICIPANT_TYPE_OPTIONS} rules={[{ required: true }]}
          initialValue="bidder" />
        <ProFormText name="company_name" label="公司名称" rules={[{ required: true }]} />
        <ProFormText name="contact_name" label="联系人" />
        <ProFormText name="contact_phone" label="联系电话" />
        <ProFormSelect name="qualification_status" label="资质状态"
          options={[{ label: '已审核', value: 'verified' }, { label: '待审核', value: 'pending' }, { label: '未通过', value: 'failed' }]}
          initialValue="pending" />
      </ModalForm>

      {/* 提交投标弹窗 */}
      <ModalForm title="提交投标" open={addBidOpen} onOpenChange={setAddBidOpen}
        onFinish={async (values) => {
          if (!detailTender) return false;
          await biddingService.submitBid(detailTender.id, values);
          message.success('投标已提交');
          refreshDetail();
          return true;
        }}
      >
        <ProFormSelect name="bid_type" label="投标类型" options={[
          { label: '自投', value: 'self' }, { label: '竞品', value: 'competitor' }, { label: '记录', value: 'record' },
        ]} rules={[{ required: true }]} initialValue="self" />
        <ProFormDigit name="bid_amount" label="报价" fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
        <ProFormText name="delivery_period" label="交付周期" />
        <ProFormText name="remark" label="备注" />
      </ModalForm>

      {/* 发布中标结果弹窗 */}
      <ModalForm title="发布中标结果" open={evalOpen} onOpenChange={setEvalOpen}
        onFinish={async (values) => {
          await biddingService.publishResult(evalTenderId, values);
          message.success('中标结果已发布');
          refreshDetail();
          return true;
        }}
      >
        <ProFormSelect name="winner_bid_id" label="中标投标" rules={[{ required: true }]}
          options={(detailTender?.bids || []).map((b: TenderBid) => ({
            label: `${b.bid_type} - ¥${(b.bid_amount || 0).toLocaleString()} (${b.rank || 'N/A'})`,
            value: b.id,
          }))} />
        <ProFormDigit name="contract_amount" label="合同金额" fieldProps={{ precision: 2 }} />
        <ProFormTextArea name="result_remark" label="备注" />
      </ModalForm>

      {/* 状态推进弹窗 */}
      <ModalForm title="推进状态" open={statusOpen} onOpenChange={setStatusOpen}
        onFinish={async (values) => {
          await biddingService.updateTenderStatus(statusId, values.status);
          message.success('状态已更新');
          actionRef.current?.reload();
          return true;
        }}
      >
        <ProFormSelect name="status" label="目标状态"
          options={getNextStatuses(statusCurrent || 'draft').map(s => ({
            label: TENDER_STATUS_CONFIG[s as TenderStatus]?.label || s,
            value: s,
          }))}
          rules={[{ required: true }]}
        />
      </ModalForm>

      {/* 转合同弹窗 */}
      <ModalForm title="中标转合同" open={resultOpen} onOpenChange={setResultOpen}
        onFinish={async (values) => {
          const res = await biddingService.convertToContract(resultId, values);
          if (res.data?.code === 0) {
            const d = res.data.data!;
            message.success(`合同 ${d.contract_code} ${d.project_id ? '和项目' : ''} 已创建`);
            actionRef.current?.reload();
            return true;
          }
          return false;
        }}
      >
        <ProFormText name="winner_bid_id" label="中标投标ID" rules={[{ required: true }]} />
        <ProFormSelect name="auto_create_project" label="自动创建项目"
          options={[{ label: '是', value: true }, { label: '否', value: false }]}
          initialValue={true} />
      </ModalForm>

      {/* 编辑弹窗 */}
      <ModalForm title="编辑招投标" open={editOpen} onOpenChange={setEditOpen}
        onFinish={async (values) => {
          await biddingService.updateTender(editId, values);
          message.success('更新成功');
          actionRef.current?.reload();
          return true;
        }}
      >
        <ProFormText name="name" label="项目名称" />
        <ProFormSelect name="type" label="采购方式" options={TENDER_TYPE_OPTIONS} />
        <ProFormText name="procurement_org" label="招标人" />
        <ProFormDigit name="estimated_amount" label="预算金额" fieldProps={{ precision: 2 }} />
        <ProFormDatePicker name="bid_deadline" label="投标截止" />
        <ProFormTextArea name="remark" label="备注" />
      </ModalForm>
    </>
  );
}
