import { useState, useEffect, useMemo } from 'react';
import { Tree, Progress, Tag, Avatar, Button, Tooltip, Badge, Space, Input, Select, message } from 'antd';
import { PlusOutlined, DownOutlined, HolderOutlined, MinusOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import type { DataNode } from 'antd/es/tree';
import projectService from '@/services/project';
import type { WBS } from '@/types/project';

interface Props {
  projectId: number;
  wbsList: WBS[];
}

const statusMap: Record<string, { text: string; color: string }> = {
  todo: { text: '待办', color: 'default' },
  in_progress: { text: '进行中', color: 'blue' },
  review: { text: '审查中', color: 'orange' },
  done: { text: '已完成', color: 'green' },
};

const wbsTypeLabels: Record<string, string> = {
  phase: '阶段',
  work_package: '工作包',
  task: '任务',
};

export default function WBSTree({ projectId, wbsList }: Props) {
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);
  const [addingParentId, setAddingParentId] = useState<number | null>(null);
  const [newNodeName, setNewNodeName] = useState('');
  const [newNodeType, setNewNodeType] = useState<string>('task');
  const [localWbs, setLocalWbs] = useState<WBS[]>(wbsList);

  useEffect(() => {
    setLocalWbs(wbsList);
    // Auto expand all nodes initially
    setExpandedKeys(wbsList.map((w) => w.id));
  }, [wbsList]);

  const buildTreeData = (items: WBS[]): DataNode[] => {
    const map = new Map<number, DataNode>();
    const roots: DataNode[] = [];

    // First pass: create all nodes
    for (const item of items) {
      const cfg = statusMap[item.status] || { text: item.status, color: 'default' };
      const progressPercent = item.status === 'done' ? 100 : item.status === 'in_progress' ? 50 : item.status === 'review' ? 75 : 0;

      const node: DataNode = {
        key: item.id,
        title: (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '4px 0',
            }}
          >
            <HolderOutlined style={{ color: '#bbb', cursor: 'grab', fontSize: 14 }} />
            <Tag color={wbsTypeLabels[item.wbs_type] ? 'purple' : 'default'} style={{ fontSize: 11, lineHeight: '18px' }}>
              {wbsTypeLabels[item.wbs_type] || item.wbs_type}
            </Tag>
            <span style={{ fontWeight: 500, minWidth: 120 }}>{item.name}</span>
            <Progress
              percent={progressPercent}
              size="small"
              style={{ width: 100, minWidth: 100 }}
              showInfo={false}
            />
            <span style={{ fontSize: 12, color: '#999', width: 36, textAlign: 'right' }}>
              {progressPercent}%
            </span>
            <Avatar size={22} style={{ backgroundColor: '#1677ff', fontSize: 12 }}>
              U
            </Avatar>
            <Tag color={cfg.color} style={{ margin: 0 }}>{cfg.text}</Tag>
            <Tooltip title="添加子节点">
              <Button
                type="text"
                size="small"
                icon={<PlusOutlined />}
                onClick={(e) => {
                  e.stopPropagation();
                  setAddingParentId(item.id);
                  setNewNodeName('');
                  setNewNodeType('task');
                }}
              />
            </Tooltip>
          </div>
        ),
        children: [],
      };

      map.set(item.id, node);
    }

    // Second pass: link parent/child
    for (const item of items) {
      const node = map.get(item.id);
      if (node) {
        if (item.parent_id && map.has(item.parent_id)) {
          map.get(item.parent_id)!.children!.push(node);
        } else {
          roots.push(node);
        }
      }
    }

    return roots;
  };

  const treeData = useMemo(() => buildTreeData(localWbs), [localWbs]);

  const handleAddNode = async (parentId: number) => {
    if (!newNodeName.trim()) {
      message.warning('请输入节点名称');
      return;
    }
    try {
      const res = await projectService.createWBS(projectId, {
        parent_id: parentId,
        name: newNodeName.trim(),
        wbs_type: newNodeType as WBS['wbs_type'],
        status: 'todo',
        sort_order: 0,
      });
      const created = res.data as unknown as WBS;
      setLocalWbs((prev) => [...prev, created]);
      setAddingParentId(null);
      message.success('添加成功');
    } catch {
      message.error('添加失败');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <Button icon={<PlusOutlined />}
          onClick={() => {
            setAddingParentId(0);
            setNewNodeName('');
            setNewNodeType('phase');
          }}>
          添加顶级节点
        </Button>
        <span style={{ fontSize: 12, color: '#999' }}>
          拖拽 <HolderOutlined /> 排序 | 点击 <PlusOutlined /> 添加子节点
        </span>
      </div>

      {/* Inline add form for top-level */}
      {addingParentId === 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 16px', background: '#fafafa', borderRadius: 6 }}>
          <Input
            placeholder="节点名称"
            value={newNodeName}
            onChange={(e) => setNewNodeName(e.target.value)}
            style={{ width: 200 }}
            size="small"
            autoFocus
          />
          <Select
            value={newNodeType}
            onChange={setNewNodeType}
            size="small"
            style={{ width: 100 }}
            options={[
              { label: '阶段', value: 'phase' },
              { label: '工作包', value: 'work_package' },
              { label: '任务', value: 'task' },
            ]}
          />
          <Button type="primary" size="small" icon={<CheckOutlined />} onClick={() => handleAddNode(0)}>确认</Button>
          <Button size="small" icon={<CloseOutlined />} onClick={() => setAddingParentId(null)}>取消</Button>
        </div>
      )}

      <Tree
        treeData={treeData}
        showLine={{ showLeafIcon: false }}
        expandedKeys={expandedKeys}
        onExpand={(keys) => setExpandedKeys(keys)}
        blockNode
        titleRender={(node) => {
          const key = Number(node.key);
          return (
            <div>
              {node.title}
              {/* Inline add form for child nodes */}
              {addingParentId === key && (
                <div
                  style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '4px 0 4px 32px' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Input
                    placeholder="子节点名称"
                    value={newNodeName}
                    onChange={(e) => setNewNodeName(e.target.value)}
                    style={{ width: 180 }}
                    size="small"
                    autoFocus
                  />
                  <Select
                    value={newNodeType}
                    onChange={setNewNodeType}
                    size="small"
                    style={{ width: 100 }}
                    options={[
                      { label: '工作包', value: 'work_package' },
                      { label: '任务', value: 'task' },
                    ]}
                  />
                  <Button type="primary" size="small" icon={<CheckOutlined />} onClick={() => handleAddNode(key)}>确认</Button>
                  <Button size="small" icon={<CloseOutlined />} onClick={() => setAddingParentId(null)}>取消</Button>
                </div>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}
