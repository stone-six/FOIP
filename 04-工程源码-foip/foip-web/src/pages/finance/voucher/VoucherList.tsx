/**
 * 凭证管理 — 完整 CRUD（列表 + 新增 + 详情抽屉含分录）
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Drawer, Descriptions, message, Popconfirm, Button, Table } from 'antd';
import { EyeOutlined, CloudUploadOutlined, PlusOutlined } from '@ant-design/icons';
import financeService from '@/services/finance';
import type { Voucher, VoucherStatus } from '@/types/finance';

const VOUCHER_STATUS_MAP: Record<VoucherStatus, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'default' },
  posted: { label: '已过账', color: 'blue' },
  pushed: { label: '已推送ERP', color: 'green' },
};

export default function VoucherList() {
  const actionRef = useRef<ActionType>();
  const [createOpen, setCreateOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<Voucher | null>(null);

  const openDetail = async (record: Voucher) => {
    try {
      const res = await financeService.getVoucher(record.id);
      if (res.data) {
        setDetailData(res.data);
        setDetailOpen(true);
      }
    } catch (err) {
      console.error('[FOIP] 获取凭证详情失败:', err);
      message.error('获取详情失败');
    }
  };

  const columns: ProColumns<Voucher>[] = [
    { title: '凭证号', dataIndex: 'code', key: 'code', width: 150, copyable: true },
    { title: '会计期间', dataIndex: 'period', key: 'period', width: 100 },
    { title: '借方合计', dataIndex: 'total_debit', key: 'total_debit', width: 120,
      render: (_, r) => `¥${(r.total_debit || 0).toLocaleString()}` },
    { title: '贷方合计', dataIndex: 'total_credit', key: 'total_credit', width: 120,
      render: (_, r) => `¥${(r.total_credit || 0).toLocaleString()}` },
    { title: '状态', dataIndex: 'status', key: 'status', width: 110,
      render: (_, r) => {
        const cfg = VOUCHER_STATUS_MAP[r.status];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    { title: '来源类型', dataIndex: 'source_type', key: 'source_type', width: 100 },
    {
      title: '操作', key: 'action', width: 200, fixed: 'right',
      render: (_, r) => (
        <Space size="small">
          <a onClick={() => openDetail(r)}><EyeOutlined /> 详情</a>
          {(r.status === 'draft' || r.status === 'posted') && (
            <Popconfirm title="确认推送到ERP?" onConfirm={async () => {
              await financeService.pushVoucher(r.id);
              message.success('已推送');
              actionRef.current?.reload();
            }}>
              <a><CloudUploadOutlined /> 推送ERP</a>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Voucher>
        headerTitle="凭证管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeService.listVouchers({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            period: params.period as string | undefined,
            status: params.status as string | undefined,
          });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            新建凭证
          </Button>,
        ]}
      />

      <ModalForm
        title="新建凭证"
        open={createOpen}
        onOpenChange={setCreateOpen}
        width={500}
        onFinish={async (values) => {
          try {
            await financeService.createVoucher(values);
            message.success('凭证已创建');
            actionRef.current?.reload();
            return true;
          } catch (err) { console.error('[FOIP] 创建凭证失败:', err); message.error('创建失败'); return false; }
        }}
      >
        <ProFormText name="period" label="会计期间" rules={[{ required: true }]} placeholder="2026-06" />
        <ProFormText name="source_type" label="来源类型" placeholder="expense/revenue/payment" />
        <ProFormText name="description" label="摘要" />
        <ProFormDigit name="total_debit" label="借方合计(元)" min={0} fieldProps={{ precision: 2 }} />
        <ProFormDigit name="total_credit" label="贷方合计(元)" min={0} fieldProps={{ precision: 2 }} />
        <ProFormDatePicker name="date" label="凭证日期" />
      </ModalForm>

      <Drawer title={`凭证详情 - ${detailData?.code || ''}`} open={detailOpen} onClose={() => setDetailOpen(false)} width={640}>
        {detailData && (
          <>
            <Descriptions column={2} bordered size="small" style={{ marginBottom: 16 }}>
              <Descriptions.Item label="凭证号">{detailData.code}</Descriptions.Item>
              <Descriptions.Item label="状态">
                <Tag color={VOUCHER_STATUS_MAP[detailData.status]?.color}>{VOUCHER_STATUS_MAP[detailData.status]?.label}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="会计期间">{detailData.period}</Descriptions.Item>
              <Descriptions.Item label="来源类型">{detailData.source_type || '-'}</Descriptions.Item>
              <Descriptions.Item label="借方合计">¥{(detailData.total_debit || 0).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="贷方合计">¥{(detailData.total_credit || 0).toLocaleString()}</Descriptions.Item>
              <Descriptions.Item label="摘要" span={2}>{detailData.description || '-'}</Descriptions.Item>
            </Descriptions>
            <Table
              dataSource={detailData.entries}
              rowKey="id"
              size="small"
              pagination={false}
              columns={[
                { title: '科目编码', dataIndex: 'account_code', key: 'account_code', width: 110 },
                { title: '科目名称', dataIndex: 'account_name', key: 'account_name' },
                {
                  title: '借贷', dataIndex: 'dr_cr', key: 'dr_cr', width: 70,
                  render: (v: string) => <Tag color={v === 'debit' ? 'blue' : 'red'}>{v === 'debit' ? '借' : '贷'}</Tag>,
                },
                {
                  title: '金额', dataIndex: 'amount', key: 'amount', width: 120,
                  render: (v: number) => `¥${(v || 0).toLocaleString()}`,
                },
                { title: '摘要', dataIndex: 'summary', key: 'summary' },
              ]}
              summary={() => (
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={3} align="right"><strong>合计</strong></Table.Summary.Cell>
                  <Table.Summary.Cell index={1}>
                    <strong>¥{((detailData.entries || []).reduce((s, e) => s + (e.dr_cr === 'debit' ? e.amount : 0), 0)).toLocaleString()}</strong>
                  </Table.Summary.Cell>
                  <Table.Summary.Cell index={2} />
                </Table.Summary.Row>
              )}
            />
          </>
        )}
      </Drawer>
    </>
  );
}
