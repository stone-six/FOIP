# FOIP — 通用通知中枢（Notify Hub）详细设计

> **文档编号**：DESIGN-FOIP-NOTIFYHUB-2026-V1.0
> **任务 ID**：P1-3
> **作者**：architect-dev（架构师 / 全栈工程师）
> **日期**：2026-06-10
> **状态**：待评审
> **输入**：
> - 调研报告 `final.md`（反直觉点 9：消息中心 1/5 评分；反直觉点 14：SSE 实时推送 0 实现）
> - `roundmap-v2.md`（P1-3 路线图入口：7 通道 + 22+ 事件 + SSE 实时 + 53 人天）
> - `event-bus-design.md`（P1-1，CloudEvents 1.0 + Redis Streams + 25 事件清单）
> - `config-engine-design.md`（P1-2，通知通道/频率/静默时段配置项）
> - `otc-design.md` / `acceptance-design.md` / `bidding-design.md`（P0 业务模块通知需求）
> - FOIP 源码：foip-server（Go + Gin + GORM + PostgreSQL 16）+ foip-node（Express + better-sqlite3）+ foip-web（React + Antd ProLayout 铃铛组件）

> **业务定位**：中大型通用

---

## 目录

1. [设计目标与背景](#1-设计目标与背景)
2. [现状盘点与差距分析](#2-现状盘点与差距分析)
3. [核心实体（数据模型）](#3-核心实体数据模型)
4. [7 通道适配器设计](#4-7-通道适配器设计)
5. [22+ 事件白名单与订阅路由](#5-22-事件白名单与订阅路由)
6. [模板引擎设计](#6-模板引擎设计)
7. [SSE 实时推送](#7-sse-实时推送)
8. [频率限制与静默时段](#8-频率限制与静默时段)
9. [API 契约](#9-api-契约)
10. [与 P1-1 Event Bus 衔接](#10-与-p1-1-event-bus-衔接)
11. [与 P1-2 Config Engine 衔接](#11-与-p1-2-config-engine-衔接)
12. [与 3 个 P0 模块的衔接](#12-与-3-个-p0-模块的衔接)
13. [关键 UI 页面](#13-关键-ui-页面)
14. [代码骨架](#14-代码骨架)
15. [工作量估算](#15-工作量估算)
16. [风险与前置依赖](#16-风险与前置依赖)

---

## 1. 设计目标与背景

### 1.1 问题陈述（反直觉点 9 & 14）

调研报告反直觉点 9 明确指出：

> 消息中心评分普遍 1/5。主流 CRM 消息中心功能弱——仅支持站内信列表、无多渠道、无模板、无订阅偏好、无频率限制。FOIP 现有 `system.notifications` 表只存站内信，`foip-web` 铃铛组件硬编码 `count=0`。

调研报告反直觉点 14 指出：

> FOIP 架构文档承诺的"SSE 实时推送"目前是 0 实现。前端铃铛组件无实时数据源。

**当前 FOIP 通知现状**：

| 能力 | 现状 | 评分 |
|------|------|------|
| 站内信列表 | ✅ `system.notifications` 表 + 简单 API | 可用 |
| 已读/未读标记 | ✅ `PUT /notifications/:id/read` | 可用 |
| 多渠道推送 | ❌ 无邮件/短信/企微/钉钉/飞书 | 0 |
| 消息模板 | ❌ 硬编码通知文案 | 0 |
| 订阅偏好 | ❌ 用户无法选择接收哪些通知 | 0 |
| 频率限制 | ❌ 无（重复事件可能刷屏） | 0 |
| 静默时段 | ❌ 无（半夜发通知骚扰用户） | 0 |
| SSE 实时推送 | ❌ 铃铛 `count=0` 硬编码 | 0 |
| 通知聚合 | ❌ 多条同类通知不聚合 | 0 |
| 多语言 | ❌ 无 | 0 |

### 1.2 设计目标

把 FOIP 通知从"站内信列表"升级为 **7 通道 + 22+ 事件 + 模板引擎 + 订阅偏好 + 频率限制 + SSE 实时**的完整通知中枢。

| # | 目标 | 验收标准 |
|---|------|---------|
| G1 | **7 通道全覆盖** | 站内信/邮件/短信/企业微信/钉钉/飞书/SSE 全部可用 |
| G2 | **事件驱动** | 消费 P1-1 Event Bus 的 22+ 业务事件，自动生成通知 |
| G3 | **模板可配置** | 运营可在后台编辑 Handlebars 模板，改通知文案不发版 |
| G4 | **订阅偏好** | 用户可按事件类型 + 通道 勾选想接收的通知 |
| G5 | **频率限制** | 同一事件对同一用户 1 分钟内不重复；支持按通道限流 |
| G6 | **静默时段** | 用户可设置免打扰时间（如 22:00-08:00），期间仅存站内信 |
| G7 | **SSE 实时推送** | 前端铃铛收到实时通知，无需轮询；`count` 动态更新 |
| G8 | **租户隔离** | 每个租户可配自己的通道密钥（邮件 SMTP / 短信 API Key） |

### 1.3 明确不在本设计范围

- **不做消息队列的"推送重试"框架**——由 P1-1 Event Bus 的 DLQ 兜底
- **不做第三方通道的 API 封装**（如阿里云短信 SDK）——仅提供适配器接口，实现由运维/集成配置
- **不做邮件模板的可视化编辑器**——仅 Handlebars 文本模板，可视化留 P2
- **不做消息已读回执/撤回**——站内信已读是基本功能，其他通道不回执
- **不做聊天/IM 功能**——本设计是"通知"不是"会话"

---

## 2. 现状盘点与差距分析

### 2.1 现有资产（FOIP 001_init_schema.sql）

| 表 | 关键字段 | 评估 |
|---|---------|-----|
| `system.notifications` | `id`, `user_id`, `title`, `content`, `type`, `biz_type`, `biz_id`, `is_read`, `created_at` | ✅ 站内信基础可用，**但缺 4 列扩展** |

### 2.2 现有 API（foip-node/server.js）

```js
// 仅 2 个端点
GET  /api/v1/system/notifications          // 列表（按用户 + 租户）
PUT  /api/v1/system/notifications/:id/read  // 标记已读
```

### 2.3 前端现状（foip-web）

```tsx
// NotificationCenter.tsx — 3 条静态假数据
const data = [
  { title: '您有一条新的审批待办', type: 'approval', ... },
  { title: 'License 将于30天后到期', type: 'system', ... },
  { title: '项目 "智慧园区" 立项已通过', type: 'info', ... },
];
// AppLayout.tsx — 铃铛 count 硬编码
badgeCount={0}  // ← 永远是 0
```

### 2.4 路线图要求的 notifications 4 列扩展

| 新增列 | 类型 | 说明 |
|--------|------|------|
| `channel` | VARCHAR(32) | 通道标识（in_app/email/sms/wecom/dingtalk/feishu） |
| `event_type` | VARCHAR(128) | 触发事件类型（如 `tender.bid_submitted`） |
| `template_code` | VARCHAR(64) | 使用的模板编码 |
| `send_status` | VARCHAR(32) | pending/sent/failed（站内信默认 sent） |

---

## 3. 核心实体（数据模型）

### 3.1 Schema 设计

扩展现有 `system.notifications` 表（加 4 列），新建 `notify_hub` schema 存放通知中枢专属表。

```sql
-- 扩展 system.notifications（共享前置阶段）
ALTER TABLE system.notifications ADD COLUMN IF NOT EXISTS channel VARCHAR(32) NOT NULL DEFAULT 'in_app';
ALTER TABLE system.notifications ADD COLUMN IF NOT EXISTS event_type VARCHAR(128);
ALTER TABLE system.notifications ADD COLUMN IF NOT EXISTS template_code VARCHAR(64);
ALTER TABLE system.notifications ADD COLUMN IF NOT EXISTS send_status VARCHAR(32) NOT NULL DEFAULT 'sent';
```

### 3.2 新表：`notify_hub.templates`（通知模板）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `code` | VARCHAR(64) | NOT NULL | 模板编码，如 `tender.bid_submitted.in_app` |
| `name` | VARCHAR(128) | NOT NULL | 模板名称 |
| `channel` | VARCHAR(32) | NOT NULL | in_app / email / sms / wecom / dingtalk / feishu |
| `event_type` | VARCHAR(128) | NOT NULL | 关联事件类型 |
| `title_template` | TEXT | NOT NULL | Handlebars 标题模板 |
| `content_template` | TEXT | NOT NULL | Handlebars 内容模板 |
| `variables` | JSONB | NOT NULL DEFAULT '[]' | 可用变量列表（供编辑器提示） |
| `is_active` | BOOLEAN | NOT NULL DEFAULT true | |
| `created_at` / `updated_at` / `deleted_at` | TIMESTAMPTZ | | 标准三件套 |

**索引**：
- `UNIQUE (tenant_id, code) WHERE deleted_at IS NULL`
- `(event_type, channel)` — 事件+通道维度查询

### 3.3 新表：`notify_hub.subscriptions`（用户订阅偏好）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `user_id` | BIGINT | NOT NULL | |
| `event_type` | VARCHAR(128) | NOT NULL | 事件类型，`*` 表示全部 |
| `channel` | VARCHAR(32) | NOT NULL | 通道 |
| `is_enabled` | BOOLEAN | NOT NULL DEFAULT true | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `UNIQUE (tenant_id, user_id, event_type, channel)`
- `(user_id, event_type)` — 查询某用户对某事件的订阅

### 3.4 新表：`notify_hub.rate_limits`（频率限制记录）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `user_id` | BIGINT | NOT NULL | |
| `event_type` | VARCHAR(128) | NOT NULL | |
| `channel` | VARCHAR(32) | NOT NULL | |
| `last_sent_at` | TIMESTAMPTZ | NOT NULL | 上次发送时间 |
| `count_window` | INT | NOT NULL DEFAULT 1 | 窗口内已发送次数 |

**索引**：
- `UNIQUE (tenant_id, user_id, event_type, channel)`

### 3.5 新表：`notify_hub.quiet_hours`（用户静默时段）

| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `user_id` | BIGINT | NOT NULL | |
| `start_time` | TIME | NOT NULL | 静默开始（如 22:00） |
| `end_time` | TIME | NOT NULL | 静默结束（如 08:00） |
| `timezone` | VARCHAR(32) | NOT NULL DEFAULT 'Asia/Shanghai' | |
| `is_enabled` | BOOLEAN | NOT NULL DEFAULT true | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `UNIQUE (tenant_id, user_id)`

### 3.6 ER 关系图

```
┌────────────────────┐        ┌──────────────────────┐
│  P1-1 Event Bus    │───────▶│  Notify Hub Consumer │
│  (Redis Streams)   │        │  (消费 22+ 事件)     │
└────────────────────┘        └──────────┬───────────┘
                                         │
                    ┌────────────────────┼────────────────────┐
                    ▼                    ▼                    ▼
           ┌──────────────┐    ┌──────────────┐    ┌──────────────┐
           │ subscriptions│    │  templates   │    │ rate_limits  │
           │ (订阅偏好)   │    │  (通知模板)  │    │ (频率限制)   │
           └──────┬───────┘    └──────┬───────┘    └──────┬───────┘
                  │                   │                   │
                  └───────────────────┼───────────────────┘
                                      ▼
                           ┌─────────────────────┐
                           │ system.notifications │
                           │ (站内信 + 4 扩展列)  │
                           └──────────┬──────────┘
                                      │
              ┌───────────────────────┼───────────────────────┐
              ▼                       ▼                       ▼
    ┌──────────────┐       ┌──────────────┐       ┌──────────────┐
    │  in_app      │       │ email/sms    │       │ wecom/ding   │
    │ (站内信+SSE) │       │ (外部通道)   │       │ talk/feishu  │
    └──────────────┘       └──────────────┘       └──────────────┘
```

---

## 4. 7 通道适配器设计

### 4.1 通道接口定义

```go
// internal/notify/channel.go
type ChannelType string

const (
    ChannelInApp   ChannelType = "in_app"
    ChannelEmail   ChannelType = "email"
    ChannelSMS     ChannelType = "sms"
    ChannelWeCom   ChannelType = "wecom"
    ChannelDingTalk ChannelType = "dingtalk"
    ChannelFeishu  ChannelType = "feishu"
    ChannelSSE     ChannelType = "sse"
)

type ChannelAdapter interface {
    // Type 返回通道类型
    Type() ChannelType
    // Send 发送通知，返回是否成功
    Send(ctx context.Context, msg *NotificationMessage) error
    // Validate 校验通道配置是否有效
    Validate(config map[string]interface{}) error
}
```

### 4.2 各通道说明

| # | 通道 | 实现方式 | 依赖 | 优先级 |
|---|------|---------|------|--------|
| 1 | **in_app** | 写入 `system.notifications` 表 + 触发 SSE 推送 | PostgreSQL | P0 |
| 2 | **sse** | Server-Sent Events 端点，前端 EventSource 连接 | HTTP | P0 |
| 3 | **email** | SMTP 发送，配置来自 P1-2 `system.notification.channels.email` | SMTP 服务器 | P1 |
| 4 | **sms** | HTTP 调用短信网关 API，配置来自 P1-2 | 短信服务商 | P1 |
| 5 | **wecom** | 企业微信机器人 Webhook / 应用消息 API | 企业微信 | P2 |
| 6 | **dingtalk** | 钉钉机器人 Webhook | 钉钉 | P2 |
| 7 | **feishu** | 飞书机器人 Webhook | 飞书 | P2 |

### 4.3 in_app 通道（核心，P0）

```go
// internal/notify/channel_inapp.go
func (a *InAppAdapter) Send(ctx context.Context, msg *NotificationMessage) error {
    notif := &model.Notification{
        UserID:       msg.UserID,
        TenantID:     msg.TenantID,
        Title:        msg.Title,
        Content:      msg.Content,
        Type:         msg.Type,
        BizType:      msg.BizType,
        BizID:        msg.BizID,
        Channel:      string(ChannelInApp),
        EventType:    msg.EventType,
        TemplateCode: msg.TemplateCode,
        SendStatus:   "sent",
    }
    // 写入 DB（与业务事务独立）
    if err := a.db.Create(notif).Error; err != nil {
        return err
    }
    // 通过 SSE hub 推送实时通知
    a.sseHub.Push(msg.UserID, notif)
    return nil
}
```

### 4.4 通道配置（来自 P1-2 Config Engine）

```
config_key: system.notification.channels
value 示例:
{
  "email": {
    "enabled": true,
    "smtp_host": "smtp.example.com",
    "smtp_port": 587,
    "username": "noreply@example.com",
    "password": "***",
    "from_name": "FOIP 系统通知"
  },
  "sms": {
    "enabled": false,
    "provider": "aliyun",
    "access_key": "***",
    "sign_name": "FOIP"
  },
  "wecom": {
    "enabled": false,
    "corp_id": "",
    "agent_id": ""
  },
  "dingtalk": { "enabled": false },
  "feishu": { "enabled": false }
}
```

---

## 5. 22+ 事件白名单与订阅路由

### 5.1 完整事件清单（消费 P1-1 Event Bus）

> 本清单与 `event-bus-design.md` §5 的 25 事件清单一致，Notify Hub 消费其中产生通知的事件。

| # | event_type | 来源模块 | 触发场景 | 默认通知用户 | 默认通道 |
|---|-----------|---------|---------|-------------|---------|
| 1 | `tender.bid_submitted` | P0-1 招投标 | 投标提交 | 招投标负责人 + 审批人 | in_app |
| 2 | `tender.bid_opened` | P0-1 招投标 | 开标 | 参与方 | in_app |
| 3 | `tender.awarded` | P0-1 招投标 | 中标 | 销售团队 | in_app + email |
| 4 | `tender.lost` | P0-1 招投标 | 未中标 | 销售负责人 | in_app |
| 5 | `otc.payment.plan.created` | P0-2 OTC | 回款计划生成 | 销售 + 财务 | in_app |
| 6 | `otc.payment.record.created` | P0-2 OTC | 到账记录 | 销售 + 财务 | in_app |
| 7 | `otc.payment.matched` | P0-2 OTC | 核销完成 | 财务 | in_app |
| 8 | `otc.payment.due_soon` | P0-2 OTC | 临期 7 天 | 销售 + PM | in_app + email |
| 9 | `otc.payment.overdue` | P0-2 OTC | 逾期 | 销售 + PM + 财务 | in_app + email |
| 10 | `otc.payment.overdue_15d` | P0-2 OTC | 逾期 15 天 | 销售总监 + 财务 | in_app + email |
| 11 | `otc.payment.overdue_30d` | P0-2 OTC | 逾期 30 天 | 销售总监 + 财务总监 | in_app + email |
| 12 | `acceptance.submitted` | P0-3 验收 | 验收单提交 | 审批人 | in_app |
| 13 | `acceptance.customer_confirming` | P0-3 验收 | 待客户签署 | 销售 + PM | in_app |
| 14 | `acceptance.passed` | P0-3 验收 | 验收通过 | 销售 + PM + 财务 | in_app + email |
| 15 | `acceptance.failed` | P0-3 验收 | 验收不通过 | 销售 + PM | in_app |
| 16 | `contract.created` | 现有 合同 | 合同创建 | 销售 + 审批人 | in_app |
| 17 | `contract.signed` | 现有 合同 | 合同签署 | 销售 + PM | in_app |
| 18 | `contract.expiring` | 现有 合同 | 合同临期 | 销售 + PM | in_app + email |
| 19 | `project.created` | 现有 项目 | 项目立项 | PM + 团队 | in_app |
| 20 | `project.milestone_completed` | 现有 项目 | 里程碑完成 | PM + 销售 | in_app |
| 21 | `approval.assigned` | 现有 审批 | 审批待办 | 审批人 | in_app |
| 22 | `approval.completed` | 现有 审批 | 审批完成 | 发起人 | in_app |

### 5.2 订阅路由逻辑

```
事件到达 → 查 subscriptions 表（user_id × event_type × channel）
         → 过滤 is_enabled = false
         → 查 quiet_hours（当前时间是否在静默时段）
         → 查 rate_limits（频率限制是否允许）
         → 渲染模板（查 templates 表）
         → 调用 ChannelAdapter.Send()
         → 记录 rate_limits.last_sent_at
```

### 5.3 默认订阅策略

- 新用户注册后，自动插入**全部 22 事件 × in_app 通道**的默认订阅
- email/sms 等外部通道默认**不订阅**（用户手动开启）
- 用户可在"通知设置"页取消任意订阅

---

## 6. 模板引擎设计

### 6.1 模板语言：Handlebars

选择 Handlebars 理由：
- 无逻辑模板（logic-less），安全（不会执行代码）
- 支持条件 `{{#if}}`、循环 `{{#each}}`、helper 函数
- Go 有 `github.com/aymerick/raymond` 实现，Node 有 `handlebars` 原生包
- 适合非技术人员编辑

### 6.2 模板示例

**事件**：`otc.payment.due_soon`（回款临期 7 天）
**通道**：`in_app`

```handlebars
标题: {{project_name}} - 第 {{installment_seq}} 期回款 {{due_in_days}} 天后到期
内容: 
项目 {{project_name}} 的第 {{installment_seq}} 期回款（金额 ¥{{formatCurrency amount}}）
将于 {{formatDate due_date}} 到期，请及时跟进客户回款。
点击查看：{{detail_url}}
```

可用变量：`project_name`, `installment_seq`, `amount`, `due_date`, `due_in_days`, `customer_name`, `contract_code`, `detail_url`

### 6.3 模板变量定义

每个模板的 `variables` JSONB 字段定义可用变量：

```json
[
  {"name": "project_name", "type": "string", "description": "项目名称"},
  {"name": "installment_seq", "type": "number", "description": "第几期"},
  {"name": "amount", "type": "number", "description": "金额"},
  {"name": "due_date", "type": "date", "description": "到期日"},
  {"name": "due_in_days", "type": "number", "description": "距到期天数"},
  {"name": "customer_name", "type": "string", "description": "客户名称"},
  {"name": "contract_code", "type": "string", "description": "合同编号"},
  {"name": "detail_url", "type": "string", "description": "详情页链接"}
]
```

### 6.4 自定义 Handlebars Helper

```go
// formatCurrency: 格式化金额
raymond.RegisterHelper("formatCurrency", func(amount float64) string {
    return fmt.Sprintf("¥%.2f", amount)
})
// formatDate: 格式化日期
raymond.RegisterHelper("formatDate", func(t time.Time) string {
    return t.Format("2006-01-02")
})
```

---

## 7. SSE 实时推送

### 7.1 架构

```
┌──────────┐   EventSource    ┌──────────────┐   channel map   ┌──────────────┐
│  Browser │ ◀──────────────▶ │ SSE Handler  │ ◀─────────────▶ │  SSE Hub     │
│  铃铛组件 │   GET /notify/   │ /api/v1/     │   userID→chan   │  Push(userID,│
│          │     stream       │ system/      │                 │   message)   │
└──────────┘                  │ notifications│                 └──────┬───────┘
                              │ /stream      │                        │
                              └──────────────┘                        │
                                                          ┌───────────▼──────┐
                                                          │ InAppAdapter.Send│
                                                          │ → sseHub.Push()  │
                                                          └──────────────────┘
```

### 7.2 Go 实现

```go
// internal/notify/sse_hub.go
type SSEHub struct {
    mu      sync.RWMutex
    clients map[int64]map[chan SSEEvent]struct{} // userID → channels
}

type SSEEvent struct {
    ID        string `json:"id"`
    Type      string `json:"type"`
    Title     string `json:"title"`
    Content   string `json:"content"`
    BizType   string `json:"biz_type,omitempty"`
    BizID     string `json:"biz_id,omitempty"`
    CreatedAt string `json:"created_at"`
    UnreadCount int  `json:"unread_count"`
}

func (h *SSEHub) Push(userID int64, event SSEEvent) {
    h.mu.RLock()
    defer h.mu.RUnlock()
    if channels, ok := h.clients[userID]; ok {
        for ch := range channels {
            select {
            case ch <- event:
            default:
                // 客户端消费慢，跳过
            }
        }
    }
}

// internal/handler/sse_handler.go
func (h *SSEHandler) Stream(c *gin.Context) {
    userID := c.GetInt64("user_id")
    
    c.Writer.Header().Set("Content-Type", "text/event-stream")
    c.Writer.Header().Set("Cache-Control", "no-cache")
    c.Writer.Header().Set("Connection", "keep-alive")
    c.Writer.Header().Set("X-Accel-Buffering", "no") // Nginx 禁用缓冲
    
    ch := make(chan SSEEvent, 64)
    h.hub.Register(userID, ch)
    defer h.hub.Unregister(userID, ch)
    
    c.Stream(func(w io.Writer) bool {
        select {
        case event := <-ch:
            c.SSEvent("message", event)
            return true
        case <-c.Request.Context().Done():
            return false
        }
    })
}
```

### 7.3 前端连接

```tsx
// src/hooks/useNotificationSSE.ts
export function useNotificationSSE() {
  const [unreadCount, setUnreadCount] = useState(0);
  
  useEffect(() => {
    const token = getToken();
    const es = new EventSource(
      `/api/v1/system/notifications/stream?token=${token}`
    );
    es.onmessage = (e) => {
      const data = JSON.parse(e.data);
      setUnreadCount(data.unread_count);
      // 触发 Antd notification 弹出
      notification.info({ message: data.title, description: data.content });
    };
    es.onerror = () => { /* 自动重连 */ };
    return () => es.close();
  }, []);
  
  return { unreadCount };
}
```

---

## 8. 频率限制与静默时段

### 8.1 频率限制规则

| 维度 | 默认值 | 可配置 | 配置来源 |
|------|--------|--------|---------|
| 同一事件同一用户 | 1 分钟 1 次 | ✅ | P1-2 `system.notification.frequency` |
| 邮件通道 | 5 分钟 1 封 | ✅ | P1-2 |
| 短信通道 | 10 分钟 1 条 | ✅ | P1-2 |
| 站内信 | 不限制 | ❌ | — |

```go
// internal/notify/rate_limiter.go
func (rl *RateLimiter) Allow(userID int64, eventType string, channel ChannelType) bool {
    record, err := rl.repo.Get(userID, eventType, string(channel))
    if err != nil || record == nil {
        return true // 首次发送
    }
    window := rl.getWindow(channel) // 从 P1-2 读配置
    return time.Since(record.LastSentAt) > window
}
```

### 8.2 静默时段

- 每个用户可设置一个静默时段（如 22:00-08:00）
- 静默期间：站内信正常写入，外部通道（邮件/短信/企微等）暂存，静默结束后批量补发
- SSE 实时推送不受静默影响（前端在线时推送，离线时站内信可见）

---

## 9. API 契约

### 9.1 通知管理（扩展现有）

```
GET    /api/v1/system/notifications              # 通知列表（支持 channel/event_type/is_read 筛选 + 分页）
GET    /api/v1/system/notifications/unread-count  # 未读数（新增）
PUT    /api/v1/system/notifications/:id/read      # 标记已读
PUT    /api/v1/system/notifications/read-all      # 全部已读（新增）
DELETE /api/v1/system/notifications/:id           # 删除（新增）
GET    /api/v1/system/notifications/stream        # SSE 实时推送（新增）
```

### 9.2 订阅偏好管理

```
GET    /api/v1/system/notification-subscriptions           # 我的订阅列表
PUT    /api/v1/system/notification-subscriptions           # 批量更新订阅 { subscriptions: [{event_type, channel, is_enabled}] }
GET    /api/v1/system/notification-subscriptions/events    # 可订阅事件清单（含描述）
```

### 9.3 模板管理（管理员）

```
GET    /api/v1/system/notification-templates               # 模板列表
GET    /api/v1/system/notification-templates/:id           # 模板详情
PUT    /api/v1/system/notification-templates/:id           # 更新模板
POST   /api/v1/system/notification-templates/:id/preview   # 预览渲染结果
```

### 9.4 静默时段

```
GET    /api/v1/system/notification-quiet-hours              # 我的静默设置
PUT    /api/v1/system/notification-quiet-hours              # 更新静默设置
```

---

## 10. 与 P1-1 Event Bus 衔接

### 10.1 消费组注册

Notify Hub 作为 P1-1 Event Bus 的消费者，注册消费组 `cg:notification-hub`：

```go
// internal/notify/consumer.go
var SUBSCRIBED_EVENTS = []string{
    "tender.*",
    "otc.payment.*",
    "acceptance.*",
    "contract.*",
    "project.*",
    "approval.*",
}

func (c *Consumer) Start(ctx context.Context) {
    c.eventBus.SubscribeBatch(ctx, "cg:notification-hub", SUBSCRIBED_EVENTS, c.handleEvent)
}

func (c *Consumer) handleEvent(ctx context.Context, event cloudevents.Event) error {
    // 1. 查订阅（谁订阅了这个事件 + 哪些通道）
    subs := c.subscriptionRepo.FindByEventType(event.Type())
    
    for _, sub := range subs {
        // 2. 频率限制
        if !c.rateLimiter.Allow(sub.UserID, event.Type(), sub.Channel) {
            continue
        }
        // 3. 静默时段
        if c.quietHours.IsInQuietPeriod(sub.UserID) && sub.Channel != "in_app" {
            c.deferQueue.Enqueue(sub, event) // 暂存，静默后补发
            continue
        }
        // 4. 渲染模板
        msg := c.templateEngine.Render(sub, event)
        // 5. 发送
        c.channelManager.Send(ctx, sub.Channel, msg)
    }
    return nil
}
```

### 10.2 幂等保证

- Event Bus 保证至少一次投递
- Notify Hub 消费端使用 `event_id` 去重（查 `rate_limits` 表或独立 `dedup` 表）
- 同一 `(user_id, event_id, channel)` 组合只处理一次

---

## 11. 与 P1-2 Config Engine 衔接

Notify Hub 从 P1-2 读取以下配置：

| config_key | 类型 | 说明 |
|------------|------|------|
| `system.notification.channels` | JSON | 7 通道配置（见 §4.4） |
| `system.notification.frequency` | JSON | 频率限制阈值（见 §8.1） |
| `system.notification.quiet_hours` | JSON | 全局默认静默时段 |
| `system.notification.retention_days` | INT | 通知保留天数（默认 90） |
| `system.notification.max_per_user` | INT | 每用户最大通知数（默认 500） |

其余（template / subscription / quiet_hours 用户级 / rate_limits）走 Notify Hub 自建表。

---

## 12. 与 3 个 P0 模块的衔接

### 12.1 与 P0-1 招投标衔接

| 事件 | 通知内容 | 通道 |
|------|---------|------|
| `tender.bid_submitted` | "XX 项目投标已提交，等待开标" | in_app |
| `tender.awarded` | "恭喜！XX 项目中标！" | in_app + email |
| `tender.lost` | "XX 项目未中标" | in_app |

### 12.2 与 P0-2 OTC 衔接

| 事件 | 通知内容 | 通道 |
|------|---------|------|
| `otc.payment.due_soon` | "XX 项目第 N 期回款 X 天后到期" | in_app + email |
| `otc.payment.overdue` | "XX 项目第 N 期回款已逾期" | in_app + email |
| `otc.payment.matched` | "XX 项目回款已核销" | in_app |

### 12.3 与 P0-3 验收衔接

| 事件 | 通知内容 | 通道 |
|------|---------|------|
| `acceptance.customer_confirming` | "XX 验收单待客户签署" | in_app |
| `acceptance.passed` | "XX 项目验收通过" | in_app + email |
| `acceptance.failed` | "XX 项目验收不通过，请处理" | in_app |

---

## 13. 关键 UI 页面

### 13.1 通知中心重构（替代假数据）

```
┌─────────────────────────────────────────────────┐
│  消息中心              [全部已读] [筛选 ▼]       │
├─────────────────────────────────────────────────┤
│  ● 回款临期提醒                        2分钟前   │
│    智慧园区项目 第2期回款 7天后到期                │
│  ● 验收通过通知                        1小时前   │
│    智能制造项目验收已通过                          │
│  ○ 审批待办                            3小时前   │
│    您有一条新的加班审批待办                        │
│  ...                                              │
├─────────────────────────────────────────────────┤
│              加载更多                             │
└─────────────────────────────────────────────────┘
```

### 13.2 通知设置页（新增）

```
┌─────────────────────────────────────────────────┐
│  通知偏好设置                                    │
├─────────────────────────────────────────────────┤
│  □ 招投标事件                                    │
│    ☑ 投标提交  [站内信] [邮件□] [短信□]          │
│    ☑ 中标通知  [站内信] [邮件☑] [短信□]          │
│    ☐ 未中标    [站内信] [邮件□] [短信□]          │
│                                                  │
│  □ OTC 回款事件                                  │
│    ☑ 临期提醒  [站内信] [邮件☑] [短信□]          │
│    ☑ 逾期提醒  [站内信] [邮件☑] [短信□]          │
│    ☐ 核销完成  [站内信] [邮件□] [短信□]          │
│                                                  │
│  静默时段                                        │
│  开始 [22:00]  结束 [08:00]  [☑ 启用]           │
└─────────────────────────────────────────────────┘
```

### 13.3 模板管理页（管理员，新增）

```
┌─────────────────────────────────────────────────┐
│  通知模板管理                                    │
├─────────────────────────────────────────────────┤
│  事件: otc.payment.due_soon                      │
│  通道: [in_app ▼]                                │
│                                                  │
│  标题模板:                                        │
│  ┌─────────────────────────────────────────────┐ │
│  │ {{project_name}} - 第{{seq}}期回款           │ │
│  │ {{due_in_days}}天后到期                      │ │
│  └─────────────────────────────────────────────┘ │
│                                                  │
│  内容模板:                                        │
│  ┌─────────────────────────────────────────────┐ │
│  │ 项目 {{project_name}} 的第 {{seq}} 期        │ │
│  │ 回款（金额 {{formatCurrency amount}}）        │ │
│  │ 将于 {{formatDate due_date}} 到期...          │ │
│  └─────────────────────────────────────────────┘ │
│                                                  │
│  可用变量: project_name, seq, amount, due_date... │
│                                                  │
│  [预览] [保存]                                    │
└─────────────────────────────────────────────────┘
```

---

## 14. 代码骨架

### 14.1 Go 后端目录结构

```
foip-server/internal/notify/
├── channel.go              # ChannelAdapter 接口 + ChannelType 枚举
├── channel_inapp.go        # in_app 通道实现
├── channel_email.go        # email 通道实现（P1）
├── channel_sms.go          # sms 通道实现（P1）
├── channel_wecom.go        # 企业微信通道（P2）
├── channel_dingtalk.go     # 钉钉通道（P2）
├── channel_feishu.go       # 飞书通道（P2）
├── channel_manager.go      # 通道管理器（路由到具体适配器）
├── consumer.go             # Event Bus 消费者（消费 22+ 事件）
├── template_engine.go      # Handlebars 模板引擎
├── rate_limiter.go         # 频率限制器
├── quiet_hours.go          # 静默时段检查
├── sse_hub.go              # SSE Hub（用户→channel 映射）
├── handler/
│   ├── notification_handler.go   # 通知 CRUD Handler
│   ├── subscription_handler.go   # 订阅偏好 Handler
│   ├── template_handler.go       # 模板管理 Handler
│   ├── quiet_hours_handler.go    # 静默时段 Handler
│   └── sse_handler.go            # SSE 端点 Handler
├── model/
│   ├── notification.go      # system.notifications GORM model（扩展）
│   ├── template.go          # notify_hub.templates
│   ├── subscription.go      # notify_hub.subscriptions
│   ├── rate_limit.go        # notify_hub.rate_limits
│   └── quiet_hours.go       # notify_hub.quiet_hours
├── repository/
│   ├── notification_repo.go
│   ├── template_repo.go
│   ├── subscription_repo.go
│   └── quiet_hours_repo.go
└── service/
    ├── notification_service.go
    ├── subscription_service.go
    └── template_service.go
```

### 14.2 核心 DDL（migration）

```sql
-- 005_notify_hub.sql

-- 扩展 system.notifications
ALTER TABLE system.notifications 
  ADD COLUMN IF NOT EXISTS channel VARCHAR(32) NOT NULL DEFAULT 'in_app',
  ADD COLUMN IF NOT EXISTS event_type VARCHAR(128),
  ADD COLUMN IF NOT EXISTS template_code VARCHAR(64),
  ADD COLUMN IF NOT EXISTS send_status VARCHAR(32) NOT NULL DEFAULT 'sent';

-- 通知模板
CREATE TABLE notify_hub.templates (
    id BIGINT PRIMARY KEY,
    tenant_id BIGINT NOT NULL DEFAULT 1,
    code VARCHAR(64) NOT NULL,
    name VARCHAR(128) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    event_type VARCHAR(128) NOT NULL,
    title_template TEXT NOT NULL,
    content_template TEXT NOT NULL,
    variables JSONB NOT NULL DEFAULT '[]',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_templates_code ON notify_hub.templates(tenant_id, code) WHERE deleted_at IS NULL;
CREATE INDEX idx_templates_event ON notify_hub.templates(event_type, channel);

-- 用户订阅偏好
CREATE TABLE notify_hub.subscriptions (
    id BIGINT PRIMARY KEY,
    tenant_id BIGINT NOT NULL DEFAULT 1,
    user_id BIGINT NOT NULL,
    event_type VARCHAR(128) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_subscriptions ON notify_hub.subscriptions(tenant_id, user_id, event_type, channel);
CREATE INDEX idx_subscriptions_user ON notify_hub.subscriptions(user_id, event_type);

-- 频率限制
CREATE TABLE notify_hub.rate_limits (
    id BIGINT PRIMARY KEY,
    tenant_id BIGINT NOT NULL DEFAULT 1,
    user_id BIGINT NOT NULL,
    event_type VARCHAR(128) NOT NULL,
    channel VARCHAR(32) NOT NULL,
    last_sent_at TIMESTAMPTZ NOT NULL,
    count_window INT NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX uq_rate_limits ON notify_hub.rate_limits(tenant_id, user_id, event_type, channel);

-- 静默时段
CREATE TABLE notify_hub.quiet_hours (
    id BIGINT PRIMARY KEY,
    tenant_id BIGINT NOT NULL DEFAULT 1,
    user_id BIGINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    timezone VARCHAR(32) NOT NULL DEFAULT 'Asia/Shanghai',
    is_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX uq_quiet_hours ON notify_hub.quiet_hours(tenant_id, user_id);
```

---

## 15. 工作量估算

| # | 任务 | 人天 | 说明 |
|---|------|------|------|
| 1 | 数据模型（4 新表 + notifications 扩展） | 3 | DDL + GORM model + migration |
| 2 | ChannelAdapter 接口 + in_app 通道 | 3 | 核心抽象 + 站内信写入 |
| 3 | SSE Hub + SSE 端点 | 5 | 服务端推送基础设施 |
| 4 | Event Bus 消费者 | 5 | 消费组注册 + 22 事件处理 |
| 5 | 模板引擎（Handlebars） | 5 | 模板渲染 + helper + 预览 API |
| 6 | 订阅偏好 CRUD | 3 | API + 默认订阅初始化 |
| 7 | 频率限制 + 静默时段 | 4 | 限流逻辑 + 暂存补发 |
| 8 | 邮件通道适配器 | 3 | SMTP 发送 |
| 9 | 短信通道适配器 | 2 | HTTP 网关调用 |
| 10 | 企微/钉钉/飞书通道（P2） | 3 | Webhook 适配 |
| 11 | 前端通知中心重构 | 5 | 实时数据 + 筛选 + 全部已读 |
| 12 | 前端通知设置页 | 3 | 订阅偏好 + 静默时段 |
| 13 | 前端模板管理页 | 2 | 管理员编辑模板 |
| 14 | 集成测试 | 4 | 端到端通知流程 |
| 15 | 文档 | 3 | API 文档 + 部署配置说明 |
| **总计** | | **53** | |

---

## 16. 风险与前置依赖

### 16.1 前置依赖

| # | 依赖项 | 状态 | 阻塞 |
|---|--------|------|------|
| D1 | P1-1 Event Bus（Redis Streams） | ❌ 未实现 | **阻塞** — 无事件源则 Notify Hub 空转 |
| D2 | P1-2 Config Engine | ❌ 未实现 | **阻塞** — 通道配置/频率配置需从 P1-2 读 |
| D3 | system.notifications 表 4 列扩展 | ❌ 未执行 | **阻塞** — migration 未创建 |
| D4 | go-redis/v9 客户端 | ❌ 未引入 | 阻塞 SSE Hub 需要 Redis Pub/Sub |

### 16.2 缓解措施

- **阶段 0.5 末 P1-3 用 mock 事件测试**：在 P1-1 就位前，用 `POST /api/v1/system/notifications/test` 模拟事件触发
- **通道配置默认值兜底**：P1-2 不可用时，Notify Hub 使用硬编码默认配置（仅 in_app 通道可用）
- **SSE 不依赖 Redis**：SSE Hub 纯 in-memory 实现，不依赖 Redis Pub/Sub

### 16.3 风险清单

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| P1-1 延期导致无事件源 | 中 | 高 | mock 事件测试 + 独立进度 |
| 邮件/SMS 通道需要外部服务 | 低 | 中 | in_app 先上线，外部通道后补 |
| SSE 长连接数过多 | 低 | 中 | Nginx 反代 + 心跳 + 连接数限制 |
| 模板语法错误导致通知异常 | 低 | 中 | 预览 API + 模板校验 + 降级默认文案 |

---

## 文档结束

**3 句话摘要**：

1. **Notify Hub 是 P1-3 横向能力**，消费 P1-1 Event Bus 的 22+ 业务事件，通过 7 通道（站内信/SSE/邮件/短信/企微/钉钉/飞书）将通知推送给用户。
2. **核心能力**：Handlebars 模板引擎（改文案不发版）、订阅偏好（用户选择接收哪些通知）、频率限制（防刷屏）、静默时段（免打扰）、SSE 实时推送（前端铃铛实时更新）。
3. **实施依赖 P1-1 + P1-2**，总工作量 53 人天，阶段 0.5 末可 mock 测试，阶段 4 接 P0 真实事件后完整跑通。
