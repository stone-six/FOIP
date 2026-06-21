/**
 * 组织架构 — 树形展示 + CRUD
 */
import { useEffect, useState } from 'react';
import { Card, Tree, Typography, Button, Space, Modal, Form, Input, InputNumber, message, Spin, Empty, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import type { DataNode } from 'antd/es/tree';
import hrService from '@/services/hr';

const { Title } = Typography;

interface OrgNode {
  id: string;
  name: string;
  parent_id: string;
  sort_order: number;
  tenant_id: string;
}

export default function OrgTree() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orgList, setOrgList] = useState<OrgNode[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editId, setEditId] = useState('');
  const [parentId, setParentId] = useState('');
  const [form] = Form.useForm();

  useEffect(() => { fetchOrgs(); }, []);

  const fetchOrgs = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await hrService.listOrganizations();
      if (res.data.code === 0) {
        const list = res.data.data?.list || res.data.data || [];
        setOrgList(list);
        setExpandedKeys(list.filter((o: OrgNode) => !o.parent_id).map((o: OrgNode) => o.id));
      }
    } catch {
      setError('获取组织架构失败，请检查网络后重试');
    } finally {
      setLoading(false);
    }
  };

  // 构建树数据
  const buildTree = (nodes: OrgNode[], parentId = ''): DataNode[] => {
    return nodes
      .filter(n => (n.parent_id || '') === parentId)
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
      .map(n => ({
        title: (
          <Space>
            <span>{n.name}</span>
            <Button size="small" type="link" icon={<PlusOutlined />}
              onClick={(e) => { e.stopPropagation(); setParentId(n.id); setEditId(''); form.resetFields(); setModalOpen(true); }} />
            <Button size="small" type="link" icon={<EditOutlined />}
              onClick={(e) => { e.stopPropagation(); setEditId(n.id); setParentId(n.parent_id || ''); form.setFieldsValue(n); setModalOpen(true); }} />
            <Popconfirm title="确认删除?" onConfirm={async () => {
              try {
                await hrService.updateOrganization(Number(n.id), { status: 'inactive' });
                message.success('已删除');
                fetchOrgs();
              } catch { message.error('删除失败'); }
            }}>
              <Button size="small" type="link" danger icon={<DeleteOutlined />}
                onClick={(e) => e.stopPropagation()} />
            </Popconfirm>
          </Space>
        ),
        key: n.id,
        children: buildTree(nodes, n.id),
      }));
  };

  const treeData = buildTree(orgList);

  const handleSubmit = async (values: Record<string, unknown>) => {
    try {
      let res;
      if (editId) {
        res = await hrService.updateOrganization(Number(editId), values);
      } else {
        res = await hrService.createOrganization({ ...values, parent_id: parentId || '' });
      }
      if (res.data.code === 0) {
        message.success(editId ? '更新成功' : '创建成功');
        setModalOpen(false);
        fetchOrgs();
      } else {
        message.error(res.data.message);
      }
    } catch {
      message.error('操作失败');
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 80 }} />;

  return (
    <Card
      title={<Title level={5} style={{ margin: 0 }}>组织架构</Title>}
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={fetchOrgs}>刷新</Button>
          <Button type="primary" icon={<PlusOutlined />}
            onClick={() => { setEditId(''); setParentId(''); form.resetFields(); setModalOpen(true); }}>
            新增部门
          </Button>
        </Space>
      }
    >
      {error ? (
        <Empty description={error}>
          <Button type="primary" onClick={fetchOrgs}>重试</Button>
        </Empty>
      ) : treeData.length === 0 ? (
        <Empty description="暂无组织架构数据" />
      ) : (
        <Tree
          treeData={treeData}
          defaultExpandAll
          showLine
          blockNode
          style={{ fontSize: 15 }}
        />
      )}

      <Modal
        title={editId ? '编辑部门' : '新增部门'}
        open={modalOpen}
        onCancel={() => setModalOpen(false)}
        onOk={() => form.submit()}
        destroyOnClose
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}>
          <Form.Item name="name" label="部门名称" rules={[{ required: true, message: '请输入部门名称' }]}>
            <Input placeholder="例如：技术部" />
          </Form.Item>
          <Form.Item name="sort_order" label="排序" initialValue={0}>
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
