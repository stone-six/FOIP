/**
 * 回款计划管理页
 * 支持：从合同生成计划、查看计划明细、作废计划
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormSelect, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Button, Modal, Descriptions, message, Popconfirm } from 'antd';
import { EyeOutlined, StopOutlined, ThunderboltOutlined } from '@ant-design/icons';
import financeArService from '@/services/finance-ar';
import contractService from '@/services/contract';
import type {
  PaymentPlan,
  PaymentPlanItem,
  PaymentPlanStatus,
  PaymentTermsTemplate,
} from '@/types/finance-ar';
import { PLAN_STATUS_CONFIG, PLAN_ITEM_STATUS_CONFIG } from '@/types/finance-ar';

export default function PaymentPlanList() {
  const actionRef = useRef<ActionType>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailItems, setDetailItems] = useState<PaymentPlanItem[]>([]);
  const [genOpen, setGenOpen] = useState(false);
  const [genContractId, setGenContractId] = useState('');
  const [templates, setTemplates] = useState<PaymentTermsTemplate[]>([]);
  const [contracts, setContracts] = useState<{ label: string; value: string }[]>([]);

  const columns: ProColumns<PaymentPlan>[] = [
    { title: '计划编号', dataIndex: 'code', key: 'code', width: 180, copyable: true },
    { title: '计划名称', dataIndex: 'name', key: 'name', width: 200, ellipsis: true },
    { title: '客户', dataIndex: 'customer_name', key: 'customer_name', width: 150 },
    { title: '总金额', dataIndex: 'total_amount', key: 'total_amount', width: 130,
      render: (_, r) => `¥${((r.total_amount || 0)).toLocaleString()}` },
    { title: '期数', dataIndex: 'installment_count', key: 'installment_count', width: 80 },
    { title: '账期模板', dataIndex: 'terms_template_code', key: 'terms_template_code', width: 120 },
    { title: '状态', dataIndex: 'status', key: 'status', width: 100,
      render: (_, r) => {
        const cfg = PLAN_STATUS_CONFIG[r.status as PaymentPlanStatus];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    { title: '起始日期', dataIndex: 'start_date', key: 'start_date', width: 120 },
    { title: '操作', key: 'action', width: 220, fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <a onClick={() => openDetail(record)}><EyeOutlined /> 明细</a>
          {record.status === 'active' && (
            <Popconfirm title="确定作废此回款计划？" onConfirm={() => handleCancel(record.id)}>
              <a style={{ color: '#ff4d4f' }}><StopOutlined /> 作废</a>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const openDetail = async (plan: PaymentPlan) => {
    const res = await financeArService.getPaymentPlan(plan.id);
    if (res.data?.code === 0) {
      setDetailItems(res.data.data?.items || []);
      setDetailOpen(true);
    }
  };

  const handleCancel = async (id: string) => {
    await financeArService.cancelPaymentPlan(id);
    message.success('计划已作废');
    actionRef.current?.reload();
  };

  const openGenerate = async () => {
    // Load templates and contracts for select
    const [tRes, cRes] = await Promise.all([
      financeArService.listTermsTemplates(),
      contractService.listContracts({ page: 1, page_size: 100 }),
    ]);
    if (tRes.data?.code === 0) setTemplates(tRes.data.data || []);
    if (cRes.data?.code === 0) {
      setContracts((cRes.data.data?.list || []).map((c: any) => ({
        label: `${c.code} ${c.name}`,
        value: c.id,
      })));
    }
    setGenOpen(true);
  };

  return (
    <>
      <ProTable<PaymentPlan>
        headerTitle="回款计划"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeArService.listPaymentPlans({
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
          <Button key="generate" type="primary" icon={<ThunderboltOutlined />} onClick={openGenerate}>
            从合同生成计划
          </Button>,
        ]}
      />

      {/* 计划明细弹窗 */}
      <Modal title="回款计划明细" open={detailOpen} onCancel={() => setDetailOpen(false)} footer={null} width={700}>
        {detailItems.map((item, idx) => (
          <Descriptions key={item.id} title={`第 ${item.sequence_num} 期`} bordered size="small" column={2}
            style={{ marginBottom: idx < detailItems.length - 1 ? 16 : 0 }}>
            <Descriptions.Item label="名称">{item.name}</Descriptions.Item>
            <Descriptions.Item label="状态">
              {(() => {
                const cfg = PLAN_ITEM_STATUS_CONFIG[item.status];
                return <Tag color={cfg?.color}>{cfg?.label}</Tag>;
              })()}
            </Descriptions.Item>
            <Descriptions.Item label="计划金额">¥{(item.amount || 0).toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="已回款">¥{(item.received_amount || 0).toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="到期日">{item.due_date}</Descriptions.Item>
            <Descriptions.Item label="逾期天数">{item.overdue_days || 0} 天</Descriptions.Item>
          </Descriptions>
        ))}
      </Modal>

      {/* 从合同生成弹窗 */}
      <ModalForm
        title="从合同生成回款计划"
        open={genOpen}
        onOpenChange={setGenOpen}
        onFinish={async (values) => {
          const res = await financeArService.generateFromContract(values.contract_id, {
            terms_template_code: values.terms_template_code,
            start_date: values.start_date,
          });
          if (res.data?.code === 0) {
            message.success(`回款计划已生成，共 ${res.data.data?.items?.length || 0} 期`);
            actionRef.current?.reload();
            return true;
          }
          return false;
        }}
      >
        <ProFormSelect
          name="contract_id"
          label="选择合同"
          placeholder="请选择合同"
          options={contracts}
          rules={[{ required: true, message: '请选择合同' }]}
          showSearch
        />
        <ProFormSelect
          name="terms_template_code"
          label="账期模板"
          placeholder="请选择账期模板"
          initialValue="30-30-40"
          options={templates.map(t => ({ label: `${t.name} (${t.code})`, value: t.code }))}
          rules={[{ required: true }]}
        />
        <ProFormDatePicker name="start_date" label="起始日期" rules={[{ required: true }]} />
      </ModalForm>
    </>
  );
}
