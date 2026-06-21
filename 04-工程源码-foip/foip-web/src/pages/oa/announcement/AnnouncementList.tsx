import { useState, useRef } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Modal, Form, Input, Select, Popconfirm, message, Tooltip } from 'antd';
import { PlusOutlined, PushpinOutlined, EyeOutlined } from '@ant-design/icons';
import DOMPurify from 'dompurify';
import oaService from '@/services/oa';
import type { Announcement } from '@/types/oa';

const typeOptions = [
  { label: '通知', value: 'notice' },
  { label: '政策', value: 'policy' },
  { label: '活动', value: 'activity' },
  { label: '紧急', value: 'emergency' },
];

const typeColorMap: Record<string, string> = {
  notice: 'blue',
  policy: 'purple',
  activity: 'green',
  emergency: 'red',
};

const statusColorMap: Record<string, string> = {
  draft: 'default',
  published: 'green',
  revoked: 'red',
};

export default function AnnouncementList() {
  const actionRef = useRef<ActionType>();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [readersModal, setReadersModal] = useState<{ open: boolean; data: { read_count: number; unread_count: number } | null }>({ open: false, data: null });
  const [form] = Form.useForm();

  const columns: ProColumns<Announcement>[] = [
    {
      title: '标题',
      dataIndex: 'title',
      key: 'title',
      width: 300,
      render: (_, record) => (
        <Space>
          {record.is_top && <PushpinOutlined style={{ color: '#f5222d' }} />}
          <a onClick={() => handleView(record)}>{record.title}</a>
        </Space>
      ),
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      width: 100,
      render: (_, record) => <Tag color={typeColorMap[record.type]}>{record.type}</Tag>,
      valueEnum: {
        notice: { text: '通知' },
        policy: { text: '政策' },
        activity: { text: '活动' },
        emergency: { text: '紧急' },
      },
    },
    {
      title: '发布人',
      dataIndex: 'publisher_id',
      key: 'publisher_id',
      width: 100,
      search: false,
    },
    {
      title: '发布时间',
      dataIndex: 'published_at',
      key: 'published_at',
      width: 180,
      valueType: 'dateTime',
      search: false,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
      valueEnum: {
        draft: { text: '草稿' },
        published: { text: '已发布' },
        revoked: { text: '已撤回' },
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 280,
      search: false,
      render: (_, record) => (
        <Space>
          <Tooltip title="已读/未读">
            <Button size="small" icon={<EyeOutlined />} onClick={() => handleShowReaders(record.id)} />
          </Tooltip>
          <Button size="small" onClick={() => handleEdit(record)}>编辑</Button>
          <Button size="small" onClick={() => handleToggleTop(record)}>
            {record.is_top ? '取消置顶' : '置顶'}
          </Button>
          <Popconfirm title="确定撤回此公告？" onConfirm={() => handleRevoke(record.id)}>
            <Button size="small" danger>撤回</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const handleView = (record: Announcement) => {
    const sanitizedContent = DOMPurify.sanitize(record.content, {
      ALLOWED_TAGS: ['b', 'i', 'em', 'strong', 'a', 'p', 'br', 'ul', 'ol', 'li', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'span', 'div'],
      ALLOWED_ATTR: ['href', 'title', 'target', 'class'],
    });
    Modal.info({
      title: record.title,
      content: <div dangerouslySetInnerHTML={{ __html: sanitizedContent }} />,
      width: 700,
      onOk: () => {
        oaService.getAnnouncement(record.id);
      },
    });
  };

  const handleEdit = (record: Announcement) => {
    setEditingId(record.id);
    form.setFieldsValue({
      title: record.title,
      content: record.content,
      type: record.type,
      visible_scope: record.visible_scope,
    });
    setModalOpen(true);
  };

  const handleToggleTop = async (record: Announcement) => {
    try {
      await oaService.toggleTop(record.id);
      message.success(record.is_top ? '已取消置顶' : '已置顶');
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 置顶操作失败:', err);
      message.error('操作失败');
    }
  };

  const handleRevoke = async (id: number) => {
    try {
      await oaService.revokeAnnouncement(id);
      message.success('已撤回');
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 撤回公告失败:', err);
      message.error('撤回失败');
    }
  };

  const handleShowReaders = async (id: number) => {
    try {
      const res = await oaService.getAnnouncementReaders(id);
      setReadersModal({ open: true, data: res.data });
    } catch (err) {
      console.error('[FOIP] 获取阅读数据失败:', err);
      message.error('获取阅读数据失败');
    }
  };

  const handleCreate = () => {
    setEditingId(null);
    form.resetFields();
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editingId) {
        await oaService.updateAnnouncement(editingId, values);
        message.success('更新成功');
      } else {
        await oaService.createAnnouncement(values);
        message.success('发布成功');
      }
      setModalOpen(false);
      actionRef.current?.reload();
    } catch (err: unknown) {
      // ProForm handles field-level validation display; API errors are surfaced here
      if (err && typeof err === 'object' && 'errorFields' in (err as Record<string, unknown>)) {
        return; // form validation error, already displayed by Ant Design
      }
      console.error('[FOIP] 提交公告失败:', err);
      message.error('提交失败');
    }
  };

  return (
    <>
      <ProTable<Announcement>
        headerTitle="公告管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listAnnouncements({
            page: params.current || 1,
            page_size: params.pageSize || 20,
            keyword: params.keyword as string,
            type: params.type as string,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            发布公告
          </Button>,
        ]}
      />

      <Modal
        title={editingId ? '编辑公告' : '发布公告'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        width={800}
        destroyOnClose
      >
        <Form form={form} layout="vertical">
          <Form.Item name="title" label="标题" rules={[{ required: true, message: '请输入标题' }]}>
            <Input maxLength={256} />
          </Form.Item>
          <Form.Item name="type" label="类型" rules={[{ required: true, message: '请选择类型' }]}>
            <Select options={typeOptions} />
          </Form.Item>
          <Form.Item name="content" label="内容" rules={[{ required: true, message: '请输入内容' }]}>
            <Input.TextArea rows={8} />
          </Form.Item>
          <Form.Item name="visible_scope" label="可见范围">
            <Input.TextArea rows={2} placeholder='JSON格式，如 {"all":true} 或 {"dept_ids":[1,2]}' />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="已读/未读统计"
        open={readersModal.open}
        onCancel={() => setReadersModal({ open: false, data: null })}
        footer={null}
      >
        {readersModal.data && (
          <div>
            <p>已读人数：{readersModal.data.read_count}</p>
            <p>未读人数：{readersModal.data.unread_count}</p>
          </div>
        )}
      </Modal>
    </>
  );
}
