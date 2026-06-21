import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, message, Popconfirm } from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import systemService from '@/services/system';
import type { ApiResponse, PageData } from '@/types/api';

interface CodeRule {
  id: number;
  biz_type: string;
  prefix: string;
  date_format: string;
  seq_length: number;
  current_seq: number;
  reset_cycle: string;
  sample: string;
}

const RESET_CYCLE_MAP: Record<string, string> = {
  none: '不重置',
  daily: '每天',
  monthly: '每月',
  yearly: '每年',
};

export default function CodeRuleConfig() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<CodeRule>[] = [
    { title: '业务类型', dataIndex: 'biz_type', key: 'biz_type', width: 120 },
    { title: '前缀', dataIndex: 'prefix', key: 'prefix', width: 80, render: (_, r) => <Tag>{r.prefix}</Tag> },
    {
      title: '日期格式',
      dataIndex: 'date_format',
      key: 'date_format',
      width: 100,
      render: (_, r) => <code>{r.date_format}</code>,
    },
    {
      title: '流水号长度',
      dataIndex: 'seq_length',
      key: 'seq_length',
      width: 100,
    },
    {
      title: '当前流水',
      dataIndex: 'current_seq',
      key: 'current_seq',
      width: 100,
    },
    {
      title: '重置周期',
      dataIndex: 'reset_cycle',
      key: 'reset_cycle',
      width: 100,
      render: (_, r) => RESET_CYCLE_MAP[r.reset_cycle] || r.reset_cycle,
    },
    {
      title: '示例',
      dataIndex: 'sample',
      key: 'sample',
      width: 180,
      render: (_, r) => <Tag color="green">{r.sample}</Tag>,
    },
    {
      title: '操作',
      key: 'action',
      width: 80,
      render: (_, r) => (
        <Popconfirm title="确认删除?" onConfirm={async () => {
          await systemService.deleteCodeRule(r.id);
          message.success('已删除');
          actionRef.current?.reload();
        }}>
          <a style={{ color: 'red' }}><DeleteOutlined /> 删除</a>
        </Popconfirm>
      ),
    },
  ];

  return (
    <ProTable<CodeRule>
      headerTitle="编码规则配置"
      actionRef={actionRef}
      columns={columns}
      request={async (params) => {
        const res = await systemService.listCodeRules({ page: params.current || 1, page_size: params.pageSize || 20 });
        return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
      }}
      search={false}
      rowKey="id"
      toolBarRender={() => [
        <ModalForm
          key="add"
          title="新增编码规则"
          trigger={<a><PlusOutlined /> 新增规则</a>}
          open={modalOpen}
          onOpenChange={setModalOpen}
          onFinish={async (values) => {
            await systemService.createCodeRule(values);
            message.success('规则已创建');
            actionRef.current?.reload();
            return true;
          }}
        >
          <ProFormText name="biz_type" label="业务类型" rules={[{ required: true }]} placeholder="如 customer" />
          <ProFormText name="prefix" label="前缀" rules={[{ required: true }]} placeholder="如 CUST" />
          <ProFormSelect
            name="date_format"
            label="日期格式"
            options={[
              { label: 'YYYYMMDD', value: 'YYYYMMDD' },
              { label: 'YYYYMM', value: 'YYYYMM' },
              { label: 'YYMMDD', value: 'YYMMDD' },
            ]}
          />
          <ProFormDigit name="seq_length" label="流水号长度" min={3} max={10} initialValue={4} />
          <ProFormSelect
            name="reset_cycle"
            label="重置周期"
            options={[
              { label: '不重置', value: 'none' },
              { label: '每天', value: 'daily' },
              { label: '每月', value: 'monthly' },
              { label: '每年', value: 'yearly' },
            ]}
          />
        </ModalForm>,
      ]}
    />
  );
}
