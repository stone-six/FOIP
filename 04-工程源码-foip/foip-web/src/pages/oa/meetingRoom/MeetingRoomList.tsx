import { useRef, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns, ActionType } from '@ant-design/pro-components';
import { Button, Tag, Space, Drawer, Form, Input, InputNumber, Popconfirm, message } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import oaService from '@/services/oa';
import type { MeetingRoom } from '@/types/oa';

const statusColorMap: Record<string, string> = {
  available: 'green',
  occupied: 'orange',
  maintenance: 'red',
};

export default function MeetingRoomList() {
  const actionRef = useRef<ActionType>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<MeetingRoom | null>(null);
  const [form] = Form.useForm();

  const columns: ProColumns<MeetingRoom>[] = [
    { title: '名称', dataIndex: 'name', key: 'name', width: 200 },
    { title: '位置', dataIndex: 'location', key: 'location', width: 200, search: false },
    {
      title: '容量',
      dataIndex: 'capacity',
      key: 'capacity',
      width: 80,
      search: false,
      render: (_, record) => `${record.capacity}人`,
    },
    {
      title: '设备',
      dataIndex: 'equipment',
      key: 'equipment',
      width: 200,
      search: false,
      ellipsis: true,
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (_, record) => <Tag color={statusColorMap[record.status]}>{record.status}</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 200,
      search: false,
      render: (_, record) => (
        <Space>
          <Button size="small" onClick={() => handleEdit(record)}>编辑</Button>
          <Popconfirm title="确定删除？" onConfirm={() => handleDelete(record.id)}>
            <Button size="small" danger>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const handleEdit = (room: MeetingRoom) => {
    setEditingRoom(room);
    form.setFieldsValue(room);
    setDrawerOpen(true);
  };

  const handleCreate = () => {
    setEditingRoom(null);
    form.resetFields();
    setDrawerOpen(true);
  };

  const handleDelete = async (id: number) => {
    try {
      await oaService.deleteMeetingRoom(id);
      message.success('已删除');
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 删除会议室失败:', err);
      message.error('删除失败');
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      if (editingRoom) {
        await oaService.updateMeetingRoom(editingRoom.id, values);
        message.success('更新成功');
      } else {
        await oaService.createMeetingRoom(values);
        message.success('创建成功');
      }
      setDrawerOpen(false);
      actionRef.current?.reload();
    } catch (err) {
      console.error('[FOIP] 提交会议室表单失败:', err);
    }
  };

  return (
    <>
      <ProTable<MeetingRoom>
        headerTitle="会议室管理"
        actionRef={actionRef}
        columns={columns}
        request={async (params) => {
          const res = await oaService.listMeetingRooms({
            page: params.current || 1,
            page_size: params.pageSize || 20,
          });
          return { data: res.data.list, total: res.data.total, success: true };
        }}
        rowKey="id"
        search={{ labelWidth: 'auto' }}
        toolBarRender={() => [
          <Button key="create" type="primary" icon={<PlusOutlined />} onClick={handleCreate}>
            新增会议室
          </Button>,
        ]}
      />

      <Drawer
        title={editingRoom ? '编辑会议室' : '新增会议室'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={500}
        extra={
          <Button type="primary" onClick={handleSubmit}>
            保存
          </Button>
        }
      >
        <Form form={form} layout="vertical">
          <Form.Item name="name" label="名称" rules={[{ required: true }]}>
            <Input maxLength={128} />
          </Form.Item>
          <Form.Item name="location" label="位置">
            <Input maxLength={256} />
          </Form.Item>
          <Form.Item name="capacity" label="容量" rules={[{ required: true }]}>
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="equipment" label="设备清单">
            <Input.TextArea rows={3} placeholder="投影仪, 白板, 视频会议系统" />
          </Form.Item>
          {editingRoom && (
            <Form.Item name="status" label="状态">
              <Input />
            </Form.Item>
          )}
        </Form>
      </Drawer>
    </>
  );
}
