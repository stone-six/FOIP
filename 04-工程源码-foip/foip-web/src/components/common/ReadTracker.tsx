import { useState, useEffect } from 'react';
import { Tag, Tooltip, Space } from 'antd';
import { EyeOutlined, EyeInvisibleOutlined } from '@ant-design/icons';

export interface ReadTrackerProps {
  readCount: number;
  unreadCount: number;
  onShowDetail?: () => void;
}

/**
 * ReadTracker displays read/unread status counts with a visual indicator.
 * Used in announcement lists and document management.
 */
export default function ReadTracker({ readCount, unreadCount, onShowDetail }: ReadTrackerProps) {
  const [total, setTotal] = useState(0);

  useEffect(() => {
    setTotal(readCount + unreadCount);
  }, [readCount, unreadCount]);

  const readPercent = total > 0 ? Math.round((readCount / total) * 100) : 0;

  return (
    <Tooltip title={`已读 ${readCount} / 未读 ${unreadCount} (${readPercent}%)`}>
      <Space
        style={{ cursor: onShowDetail ? 'pointer' : 'default' }}
        onClick={onShowDetail}
      >
        <Tag
          icon={<EyeOutlined />}
          color="green"
        >
          {readCount}
        </Tag>
        <Tag
          icon={<EyeInvisibleOutlined />}
          color="default"
        >
          {unreadCount}
        </Tag>
      </Space>
    </Tooltip>
  );
}
