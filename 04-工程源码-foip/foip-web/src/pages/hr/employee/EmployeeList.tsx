/**
 * 员工管理 — 完整 CRUD（列表 + 新增/编辑 + 详情抽屉 + 删除）
 */
import { useRef, useState } from 'react';
import { ProTable, ModalForm, ProFormText, ProFormSelect, ProFormDatePicker } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Tag, Space, Drawer, Descriptions, message, Popconfirm, Button } from 'antd';
import { EyeOutlined, EditOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import hrService from '@/services/hr';
import type { Employee } from '@/types/user';

const EMPLOYEE_STATUS_MAP: Record<string, { label: string; color: string }> = {
  active: { label: '在职', color: 'green' },
  inactive: { label: '离职', color: 'default' },
  probation: { label: '试用期', color: 'orange' },
};

export default function EmployeeList() {
  const [createOpen, setCreateOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailData, setDetailData] = useState<Employee | null>(null);
  const actionRef = useRef<ActionType>();

  const openDetail = async (record: Employee) => {
    try {
      const res = await hrService.getEmployee(record.id);
      if (res.data) {
        setDetailData(res.data);
        setDetailOpen(true);
      }
    } catch (err) {
      console.error('[FOIP] 获取员工详情失败:', err);
      message.error('获取详情失败');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await hrService.deleteEmployee(id);
      message.success('已删除');
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 删除员工失败:', err);
      message.error('删除失败');
    }
  };

  const columns: ProColumns<Employee>[] = [
    { title: '员工编码', dataIndex: 'code', key: 'code', width: 120, copyable: true },
    { title: '姓名', dataIndex: 'name', key: 'name', width: 100 },
    { title: '性别', dataIndex: 'gender', key: 'gender', width: 70,
      render: (_, r) => (r as Record<string, unknown>).gender === 'male' ? '男' : '女' },
    { title: '部门', dataIndex: 'org_name', key: 'org_name', width: 120 },
    { title: '职位', dataIndex: 'position', key: 'position', width: 120 },
    { title: '手机号', dataIndex: 'phone', key: 'phone', width: 130 },
    { title: '入职日期', dataIndex: 'hire_date', key: 'hire_date', width: 110, valueType: 'date' },
    { title: '状态', dataIndex: 'status', key: 'status', width: 90,
      render: (_, r) => {
        const cfg = EMPLOYEE_STATUS_MAP[r.status] || { label: r.status, color: 'default' };
        return <Tag color={cfg.color}>{cfg.label}</Tag>;
      },
    },
    {
      title: '操作', key: 'action', width: 200, fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <a onClick={() => openDetail(record)}><EyeOutlined /> 详情</a>
          <a onClick={() => { setEditId(String(record.id)); setEditOpen(true); }}><EditOutlined /> 编辑</a>
          <Popconfirm title="确认删除?" onConfirm={() => handleDelete(String(record.id))}>
            <a style={{ color: '#ff4d4f' }}><DeleteOutlined /> 删除</a>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <ProTable<Employee>
        headerTitle="员工管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await hrService.listEmployees({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            keyword: params.keyword as string | undefined,
            status: params.status as string | undefined,
          });
          return { data: res.data?.list || [], total: res.data?.total || 0, success: true };
        }}
        search={{ labelWidth: 'auto' }}
        rowKey="id"
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />}
            onClick={() => { setEditId(''); setCreateOpen(true); }}>
            新增员工
          </Button>,
        ]}
      />

      <ModalForm
        title={editId ? '编辑员工' : '新增员工'}
        open={createOpen}
        onOpenChange={setCreateOpen}
        width={500}
        request={async () => {
          if (!editId) return {};
          const res = await hrService.getEmployee(editId);
          return res.data || {};
        }}
        onFinish={async (values) => {
          try {
            if (editId) {
              await hrService.updateEmployee(editId, values);
            } else {
              await hrService.createEmployee(values);
            }
            message.success(editId ? '更新成功' : '创建成功');
            actionRef.current?.reload();
            return true;
          } catch { message.error('操作失败'); return false; }
        }}
      >
        <ProFormText name="name" label="姓名" rules={[{ required: true }]} />
        <ProFormSelect name="gender" label="性别" options={[{ label: '男', value: 'male' }, { label: '女', value: 'female' }]} />
        <ProFormText name="phone" label="手机号" />
        <ProFormText name="email" label="邮箱" />
        <ProFormText name="position" label="职位" />
        <ProFormSelect name="status" label="状态" initialValue="active"
          options={[{ label: '在职', value: 'active' }, { label: '试用期', value: 'probation' }, { label: '离职', value: 'inactive' }]} />
        <ProFormDatePicker name="hire_date" label="入职日期" />
      </ModalForm>

      <Drawer title={`员工详情 - ${detailData?.name || ''}`} open={detailOpen} onClose={() => setDetailOpen(false)} width={480}>
        {detailData && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="员工编码">{detailData.code}</Descriptions.Item>
            <Descriptions.Item label="姓名">{detailData.name}</Descriptions.Item>
            <Descriptions.Item label="性别">{(detailData as Record<string, unknown>).gender === 'male' ? '男' : '女'}</Descriptions.Item>
            <Descriptions.Item label="部门">{detailData.org_name || '-'}</Descriptions.Item>
            <Descriptions.Item label="职位">{detailData.position || '-'}</Descriptions.Item>
            <Descriptions.Item label="手机号">{detailData.phone || '-'}</Descriptions.Item>
            <Descriptions.Item label="邮箱">{detailData.email || '-'}</Descriptions.Item>
            <Descriptions.Item label="入职日期">{detailData.hire_date || '-'}</Descriptions.Item>
            <Descriptions.Item label="状态">
              <Tag color={EMPLOYEE_STATUS_MAP[detailData.status]?.color}>{EMPLOYEE_STATUS_MAP[detailData.status]?.label}</Tag>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>
    </>
  );
}
