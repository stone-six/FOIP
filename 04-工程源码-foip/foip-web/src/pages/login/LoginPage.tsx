import { useState } from 'react';
import { Typography, Space } from 'antd';
import { UserOutlined, LockOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { ProForm, ProFormText } from '@ant-design/pro-components';
import { useAuth } from '@/hooks/useAuth';
import { APP_NAME } from '@/config/constants';

const { Title, Text } = Typography;

/**
 * LoginPage — enterprise-grade login screen.
 */
export default function LoginPage() {
  const { login } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (values: { username: string; password: string }) => {
    setLoading(true);
    try {
      await login(values);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #0c1426 0%, #1a2942 40%, #12203a 100%)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Decorative grid lines */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '60px 60px',
          pointerEvents: 'none',
        }}
      />

      {/* Left hero section */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          padding: '48px',
          position: 'relative',
        }}
      >
        <div style={{ maxWidth: 480 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 16,
              background: 'linear-gradient(135deg, #1677ff 0%, #0958d9 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 32,
              boxShadow: '0 8px 32px rgba(22, 119, 255, 0.3)',
            }}
          >
            <SafetyCertificateOutlined style={{ fontSize: 32, color: '#fff' }} />
          </div>
          <Title level={1} style={{ color: '#fff', marginBottom: 8, fontSize: 36, fontWeight: 700 }}>
            {APP_NAME}
          </Title>
          <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 18 }}>
            企业业财一体化管理平台
          </Text>
          <div style={{ marginTop: 48 }}>
            <div style={{ display: 'flex', gap: 24 }}>
              {[
                { label: '7大模块', desc: '销售 · 项目 · 财务 · HR · OA · 分析 · 系统' },
                { label: '100+ API', desc: 'RESTful 接口，完整覆盖业务场景' },
                { label: '企业级', desc: '多租户 · RBAC · 审计日志' },
              ].map((item) => (
                <div key={item.label} style={{ flex: 1 }}>
                  <div style={{ color: '#1677ff', fontSize: 24, fontWeight: 700, marginBottom: 4 }}>
                    {item.label}
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.45)', fontSize: 12 }}>{item.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right login card */}
      <div
        style={{
          width: 440,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px',
          position: 'relative',
        }}
      >
        <div
          className="foip-login-card"
          style={{
            width: '100%',
            background: 'rgba(255,255,255,0.97)',
            borderRadius: 16,
            padding: '48px 40px',
            boxShadow: '0 24px 80px rgba(0,0,0,0.4)',
            backdropFilter: 'blur(20px)',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <Title level={2} style={{ marginBottom: 4, fontSize: 28 }}>
              欢迎回来
            </Title>
            <Text type="secondary">请使用您的账号登录系统</Text>
          </div>

          <ProForm
            onFinish={handleSubmit}
            submitter={{
              searchConfig: { submitText: '登 录' },
              submitButtonProps: {
                size: 'large',
                block: true,
                loading,
                style: {
                  height: 46,
                  borderRadius: 8,
                  fontSize: 16,
                  fontWeight: 600,
                },
              },
            }}
          >
            <ProFormText
              name="username"
              fieldProps={{
                size: 'large',
                prefix: <UserOutlined style={{ color: 'rgba(0,0,0,0.25)' }} />,
                placeholder: '请输入用户名',
                style: { borderRadius: 8 },
              }}
              rules={[{ required: true, message: '请输入用户名' }]}
            />
            <ProFormText.Password
              name="password"
              fieldProps={{
                size: 'large',
                prefix: <LockOutlined style={{ color: 'rgba(0,0,0,0.25)' }} />,
                placeholder: '请输入密码',
                style: { borderRadius: 8 },
              }}
              rules={[{ required: true, message: '请输入密码' }]}
            />
          </ProForm>

          <div style={{ textAlign: 'center', marginTop: 24 }}>
            {import.meta.env.DEV && (
              <Text style={{ fontSize: 12, color: 'rgba(0,0,0,0.25)' }}>
                演示账号: admin / admin123
              </Text>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
