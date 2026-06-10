import { useState } from 'react';
import { Alert, Button, Space, Spin } from 'antd';
import { WarningOutlined, CheckCircleOutlined } from '@ant-design/icons';

export interface ConflictResult {
  hasConflict: boolean;
  message?: string;
}

export interface ResourceConflictCheckProps {
  /** Function to check for resource conflicts */
  checkFn: () => Promise<ConflictResult>;
  /** Callback when no conflict is detected */
  onNoConflict?: () => void;
  /** Callback when conflict is detected */
  onConflict?: (result: ConflictResult) => void;
  /** Button text */
  buttonText?: string;
}

/**
 * ResourceConflictCheck provides a UI component that checks for resource
 * scheduling conflicts before booking/reserving resources.
 * Used in meeting room bookings, vehicle dispatches, and reception resource linking.
 */
export default function ResourceConflictCheck({
  checkFn,
  onNoConflict,
  onConflict,
  buttonText = '检查冲突',
}: ResourceConflictCheckProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ConflictResult | null>(null);

  const handleCheck = async () => {
    setLoading(true);
    setResult(null);
    try {
      const conflictResult = await checkFn();
      setResult(conflictResult);
      if (conflictResult.hasConflict) {
        onConflict?.(conflictResult);
      } else {
        onNoConflict?.();
      }
    } catch {
      setResult({ hasConflict: true, message: '检查失败，请重试' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Button onClick={handleCheck} loading={loading}>
        {buttonText}
      </Button>

      {result && (
        <Alert
          type={result.hasConflict ? 'error' : 'success'}
          icon={result.hasConflict ? <WarningOutlined /> : <CheckCircleOutlined />}
          showIcon
          message={
            result.hasConflict
              ? result.message || '存在资源冲突，请调整时间'
              : '无冲突，可以预约'
          }
        />
      )}
    </Space>
  );
}
