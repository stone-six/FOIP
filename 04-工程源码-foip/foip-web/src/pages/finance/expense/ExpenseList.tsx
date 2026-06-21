import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDigit, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, message, Popconfirm } from 'antd';
import { EyeOutlined, DeleteOutlined, SendOutlined } from '@ant-design/icons';
import financeService from '@/services/finance';
import type { Expense, ExpenseType, ExpenseStatus } from '@/types/finance';
import { EXPENSE_STATUS_CONFIG, EXPENSE_TYPE_LABELS } from '@/types/finance';

export default function ExpenseList() {
  const [modalOpen, setModalOpen] = useState(false);
  const actionRef = useRef<ActionType>();

  const columns: ProColumns<Expense>[] = [
    { title: '报销单号', dataIndex: 'code', key: 'code', width: 150, copyable: true },
    { title: '申请人', dataIndex: 'applicant_name', key: 'applicant_name', width: 100 },
    {
      title: '报销类型',
      dataIndex: 'type',
      key: 'type',
      width: 100,
      render: (_, r) => EXPENSE_TYPE_LABELS[r.type] || r.type,
    },
    {
      title: '金额',
      dataIndex: 'amount',
      key: 'amount',
      width: 120,
      render: (_, r) => `¥${(r.amount || 0).toLocaleString()}`,
    },
    {
      title: '报销日期',
      dataIndex: 'expense_date',
      key: 'expense_date',
      width: 120,
      valueType: 'date',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (_, r) => {
        const cfg = EXPENSE_STATUS_CONFIG[r.status];
        return cfg ? <Tag color={cfg.color}>{cfg.label}</Tag> : r.status;
      },
    },
    {
      title: 'ERP回执',
      dataIndex: 'erp_resp_id',
      key: 'erp_resp_id',
      width: 150,
      render: (_, r) => r.erp_resp_id ? <Tag color="geekblue">{r.erp_resp_id}</Tag> : '-',
    },
    { title: '描述', dataIndex: 'description', key: 'description', width: 200, ellipsis: true },
    {
      title: '操作',
      key: 'action',
      width: 180,
      render: (_, r) => (
        <Space>
          <a onClick={() => message.info(`查看报销详情: ${r.code}`)}><EyeOutlined /> 查看</a>
          {r.status === 'draft' && (
            <>
              <Popconfirm title="确认提交?" onConfirm={async () => {
                await financeService.submitExpense(r.id);
                message.success('已提交');
                actionRef.current?.reload();
              }}><a><SendOutlined /> 提交</a></Popconfirm>
              <Popconfirm title="确认删除?" onConfirm={async () => {
                await financeService.deleteExpense(r.id);
                message.success('已删除');
                actionRef.current?.reload();
              }}><a style={{ color: 'red' }}><DeleteOutlined /> 删除</a></Popconfirm>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Expense>
        headerTitle="费用报销"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await financeService.listExpenses({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            status: params.status as string | undefined,
          });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <ModalForm
            key="add"
            title="新增报销"
            trigger={<a>新增报销</a>}
            open={modalOpen}
            onOpenChange={setModalOpen}
            onFinish={async (values) => {
              await financeService.createExpense(values);
              message.success('报销单已创建');
              actionRef.current?.reload();
              return true;
            }}
          >
            <ProFormSelect
              name="type"
              label="报销类型"
              rules={[{ required: true }]}
              options={Object.entries(EXPENSE_TYPE_LABELS).map(([k, v]) => ({ label: v, value: k }))}
            />
            <ProFormDigit name="amount" label="金额(元)" rules={[{ required: true }]} min={0} fieldProps={{ precision: 2 }} />
            <ProFormDatePicker name="expense_date" label="报销日期" rules={[{ required: true }]} />
            <ProFormText name="description" label="描述" />
          </ModalForm>,
        ]}
      />
    </>
  );
}
