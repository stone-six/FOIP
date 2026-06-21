/**
 * 收入确认 — 完整 CRUD（列表 + 新增/编辑 + 详情抽屉）
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Drawer, Descriptions, message, Popconfirm, Button } from 'antd';
import { EyeOutlined, EditOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import financeService from '@/services/finance';
import type { RevenueRecord, RevenueMethod } from '@/types/finance';

const REVENUE_METHOD_MAP: Record<RevenueMethod, string> = {
  point_in_time: '时点确认',
  over_time: '时段确认',
  completion_percentage: '完工百分比',
};

export default function RevenueList() {
  const actionRef = useRef<ActionType>();
  const [editOpen, setEditOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<RevenueRecord | null>(null);

  const openDetail = async (record: RevenueRecord) => {
    try {
      const res = await financeService.getRevenue(record.id);
      if (res.data) {
        setDetailData(res.data);
        setDetailOpen(true);
      }
    } catch {
      message.error('获取详情失败');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await financeService.deleteRevenue(id);
      message.success('已删除');
      actionRef.current?.reload();
    } catch { message.error('删除失败'); }
  };

  const columns: ProColumns<RevenueRecord>[] = [
    { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
    { title: '合同ID', dataIndex: 'contract_id', key: 'contract_id', width: 100 },
    { title: '项目ID', dataIndex: 'project_id', key: 'project_id', width: 100 },
    {
      title: '金额', dataIndex: 'amount', key: 'amount', width: 130,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}`,
    },
    {
      title: '确认方式', dataIndex: 'recognition_method', key: 'recognition_method', width: 120,
      render: (_, r) => REVENUE_METHOD_MAP[r.recognition_method] || r.recognition_method,
    },
    { title: '确认日期', dataIndex: 'recognized_at', key: 'recognized_at', width: 120, valueType: 'date' },
    { title: '会计准则', dataIndex: 'accounting_standard', key: 'accounting_standard', width: 100,
      render: (_, r) => r.accounting_standard?.toUpperCase() },
    {
      title: '操作', key: 'action', width: 180, fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <a onClick={() => openDetail(record)}><EyeOutlined /> 详情</a>
          <a onClick={() => { setEditId(String(record.id)); setEditOpen(true); }}><EditOutlined /> 编辑</a>
          <Popconfirm title="确认删除?" onConfirm={() => handleDelete(record.id)}>
            <a style={{ color: '#ff4d4f' }}><DeleteOutlined /> 删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<RevenueRecord>
        headerTitle="收入确认"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeService.listRevenues({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            contract_id: params.contract_id as number | undefined,
          });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />}
            onClick={() => { setEditId(''); setEditOpen(true); }}>
            新增收入确认
          </Button>,
        ]}
      />

      <ModalForm
        title={editId ? '编辑收入确认' : '新增收入确认'}
        open={editOpen}
        onOpenChange={setEditOpen}
        width={500}
        onFinish={async (values) => {
          try {
            if (editId) {
              await financeService.updateRevenue(Number(editId), values);
            } else {
              await financeService.createRevenue(values);
            }
            message.success(editId ? '更新成功' : '创建成功');
            actionRef.current?.reload();
            return true;
          } catch { message.error('操作失败'); return false; }
        }}
      >
        <ProFormText name="contract_id" label="合同ID" rules={[{ required: true }]} />
        <ProFormText name="project_id" label="项目ID" />
        <ProFormDigit name="amount" label="金额(元)" min={0} fieldProps={{ precision: 2 }} rules={[{ required: true }]} />
        <ProFormSelect name="recognition_method" label="确认方式" initialValue="point_in_time"
          options={[
            { label: '时点确认', value: 'point_in_time' },
            { label: '时段确认', value: 'over_time' },
            { label: '完工百分比', value: 'completion_percentage' },
          ]} />
        <ProFormDatePicker name="recognized_at" label="确认日期" />
        <ProFormSelect name="accounting_standard" label="会计准则" initialValue="cas"
          options={[{ label: 'CAS', value: 'cas' }, { label: 'IFRS', value: 'ifrs' }]} />
      </ModalForm>

      <Drawer title="收入确认详情" open={detailOpen} onClose={() => setDetailOpen(false)} width={480}>
        {detailData && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="ID">{detailData.id}</Descriptions.Item>
            <Descriptions.Item label="合同ID">{detailData.contract_id}</Descriptions.Item>
            <Descriptions.Item label="项目ID">{detailData.project_id || '-'}</Descriptions.Item>
            <Descriptions.Item label="金额">¥{(detailData.amount || 0).toLocaleString()}</Descriptions.Item>
            <Descriptions.Item label="确认方式">{REVENUE_METHOD_MAP[detailData.recognition_method] || detailData.recognition_method}</Descriptions.Item>
            <Descriptions.Item label="确认日期">{detailData.recognized_at || '-'}</Descriptions.Item>
            <Descriptions.Item label="会计准则">{detailData.accounting_standard?.toUpperCase()}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </>
  );
}
