/**
 * License 管理 — 查看/上传/激活
 */
import { useEffect, useState } from 'react';
import { Card, Typography, Descriptions, Button, Space, Tag, Upload, Modal, message, Spin, Empty } from 'antd';
import { UploadOutlined, CheckCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { UploadProps } from 'antd';
import systemService from '@/services/system';

const { Title } = Typography;

interface LicenseData {
  customer_name?: string;
  expired_at?: string;
  max_users?: number;
  status?: string;
  modules?: string[];
  issued_at?: string;
}

export default function LicenseInfo() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<LicenseData | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => { fetchLicense(); }, []);

  const fetchLicense = async () => {
    setLoading(true);
    try {
      const res = await systemService.getLicense();
      if (res.data.code === 0) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error('[FOIP] 获取License信息失败:', err);
      // 无 License 时不报错
    } finally {
      setLoading(false);
    }
  };

  const handleUpload: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError } = options;
    setUploading(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const res = await systemService.activateLicense(e.target?.result as string);
          if (res.data.code === 0) {
            message.success('License 激活成功');
            fetchLicense();
            onSuccess?.(res.data, file);
          } else {
            message.error(res.data.message || '激活失败');
            onError?.(new Error(res.data.message));
          }
        } catch (err) {
          console.error('[FOIP] 激活License失败:', err);
          message.error('激活失败');
          onError?.(err as Error);
        } finally {
          setUploading(false);
        }
      };
      reader.readAsText(file as File);
    } catch (err) {
      console.error('[FOIP] 读取License文件失败:', err);
      setUploading(false);
      onError?.(new Error('读取文件失败'));
    }
  };

  if (loading) return <Spin size="large" style={{ display: 'block', marginTop: 120 }} />;

  const isActive = data?.status === 'active';

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>License 管理</Title>
      <Card
        extra={
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchLicense}>刷新</Button>
          </Space>
        }
      >
        {data ? (
          <>
            <Descriptions title="当前 License" column={2} bordered size="small">
              <Descriptions.Item label="客户名称">{data.customer_name || '-'}</Descriptions.Item>
              <Descriptions.Item label="到期时间">{data.expired_at || '-'}</Descriptions.Item>
              <Descriptions.Item label="最大用户数">{data.max_users || '-'}</Descriptions.Item>
              <Descriptions.Item label="签发时间">{data.issued_at || '-'}</Descriptions.Item>
              <Descriptions.Item label="状态">
                <Tag color={isActive ? 'green' : 'red'} icon={isActive ? <CheckCircleOutlined /> : null}>
                  {isActive ? '已激活' : (data.status || '未知')}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="授权模块" span={2}>
                {data.modules?.length ? data.modules.join('、') : '-'}
              </Descriptions.Item>
            </Descriptions>
            <Space style={{ marginTop: 16 }}>
              <Upload accept=".lic,.txt,.key" customRequest={handleUpload} showUploadList={false}>
                <Button type="primary" icon={<UploadOutlined />} loading={uploading}>
                  上传 License 文件
                </Button>
              </Upload>
            </Space>
          </>
        ) : (
          <Empty description="未激活 License">
            <Upload accept=".lic,.txt,.key" customRequest={handleUpload} showUploadList={false}>
              <Button type="primary" icon={<UploadOutlined />} loading={uploading}>
                上传 License 文件激活
              </Button>
            </Upload>
          </Empty>
        )}
      </Card>
    </div>
  );
}
