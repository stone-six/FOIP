# FOIP 通知中枢（Notification Hub）详细设计

> **文档编号**：DESIGN-FOIP-NOTIFY-HUB-2026-V1.0
> **对应任务**：P1-3 通知中枢
> **业务定位**：中大型通用 —— 站内信 + 钉钉/飞书/企微/邮件/SMS/Webhook
> **设计基线**：FOIP 现有 `system.notifications`（SQLite + PostgreSQL 双栈）+ Header 铃铛占位 + 架构 §2068 承诺的"站内通知 + SSE 实时推送" + §2054 规划的 `useNotificationStore.ts`（未实现）
> **P0/P1 兄弟对齐**：
> - P0-1 招投标（14+ 事件）= 通知事件源
> - P0-2 OTC（至少 4 事件：plan_generated / payment_overdue / bad_debt_candidate / payment_match_auto）= 通知事件源
> - P0-3 验收（14 事件）= 通知事件源
> - P1-1 通用事件总线 = 通知中枢的**唯一事件入口**（本设计严格消费 P1-1 CloudEvents 1.0 契约）
> - P1-2 配置引擎 = 通知通道配置（webhook URL / SMTP / API key）的存储底座
> **撰写日期**：2026-06-08
> **作者**：architect-dev（架构师 / 全栈工程师）

---

## 目录

1. [设计目标与现状盘点](#1-设计目标与现状盘点)
2. [架构总览](#2-架构总览)
3. [核心实体（数据模型）](#3-核心实体数据模型)
4. [模板引擎](#4-模板引擎)
5. [路由规则与策略引擎](#5-路由规则与策略引擎)
6. [通道适配器（7 通道代码骨架）](#6-通道适配器7-通道代码骨架)
7. [API 契约](#7-api-契约)
8. [SSE 实时推送（解决反直觉点 14）](#8-sse-实时推送解决反直觉点-14)
9. [前端 UI（5+ 页面草图）](#9-前端-ui5-页面草图)
10. [可配置化（依赖 P1-2）](#10-可配置化依赖-p1-2)
11. [与 P0 的具体集成点](#11-与-p0-的具体集成点)
12. [代码骨架（Node + Go 双栈）](#12-代码骨架node--go-双栈)
13. [工作量估算](#13-工作量估算)
14. [风险与前置依赖](#14-风险与前置依赖)

---

## 1. 设计目标与现状盘点

### 1.1 现状（FOIP 现有资产 vs 缺口）

| 维度 | 现状 | 评估 |
|------|------|------|
| **数据库表** | `system.notifications` 已存在（PG + SQLite 双栈），含 `id/tenant_id/user_id/title/content/type/biz_type/biz_id/is_read/read_at/created_at` | ✅ 底座有，**缺** template / subscription / channel_config / log / dead_letter 5 张表 |
| **服务端** | `foip-node/server.js` 有 `GET /api/v1/system/notifications` 列表 + `PUT /:id/read` 标记已读 | △ **仅** 列表 + 标读，**无** emit 端点、无模板、无订阅、无多通道 |
| **服务端（Go）** | `foip-server/internal/router/router.go` `system.GET("/notifications", placeholderHandler(...))` | ✗ 全是占位 |
| **Header 铃铛** | `Header.tsx` + `AppLayout.tsx` 都用 `<Badge count={0} size="small">` 硬编码 + 点击跳 `/system/notifications` 整页 | ✗ 无未读数实际加载、无下拉列表、无实时 |
| **消息中心页** | `NotificationCenter.tsx` 硬编码 3 条假数据 | ✗ 完全 stub |
| **架构承诺** | §2068"实现消息通知中心（站内通知 + SSE 实时推送）"、§2054 规划 `useNotificationStore.ts` | ❌ **store 文件不存在**（grep 无结果） |
| **架构承诺（路由）** | §2428 `/system/notifications \| 消息中心 \| 无（登录即可）` | ✅ 路由已规划 |
| **架构错误码** | §2362 `6000-6999 ERP` 适配错误，**未给**通知通道独立错误码空间 | ⚠️ 本设计新增 `7000-7999` 通道错误 |
| **现有 emit 端点** | grep `INSERT INTO notifications` 在 `foip-node/server.js` **无任何结果**——**没有任何业务模块 emit 通知** | ✗ 通知中心是空壳 |
| **P0/P1 emit** | 3 个 P0 设计里都**只**写 `system.notifications`（不区分通道）；3 个 P0 都未真正 emit 事件 | ✗ P0 阶段通知仍是"人工" |

**任务制定者观察**：「通知/消息中心」评分 1/5（横向能力的 9 大空洞之一）+「反直觉点 14：架构承诺的 SSE 实时推送目前 0 实现」——**全部属实**。

### 1.2 设计目标（3 句话）

1. **把"通知 = 人工写库"改成"事件驱动 + 多通道路由"**——任何业务事件（3 个 P0 产生的 30+ 事件）通过 P1-1 event bus → 通知中枢 → 自动按规则派发到 N 个通道。
2. **站内信 + 6 个外部通道**——钉钉 / 飞书 / 企微 / 邮件 / SMS / 通用 Webhook，全部可配置化、可独立开关、可单租户覆盖。
3. **实时推送**——SSE 端点 + Header 铃铛下拉 + 消息中心分页 + 用户偏好（静默时段 / 频率限制 / 通道偏好），让"重要的事不会漏，不重要的不打扰"。

### 1.3 明确不在本设计范围

- **不做 IM 双向会话**（钉钉/飞书本身的"群机器人"是单向推送，不做双向对话/应答）
- **不做"@提及 / 已读回执"**（超出"通知"语义，归 IM/OA 范畴）
- **不做"短信平台"**（只留 SMS 适配器接口，按 SOCKET/API 接入阿里云/腾讯云，**不**自己实现短信网关）
- **不做"通知聚合 / 邮件摘要"**（频率限制只"去重"，不"汇总"——汇总是日报/周报范畴）

---

## 2. 架构总览

### 2.1 模块关系（Mermaid）

```mermaid
flowchart TB
    subgraph "业务事件源（生产者）"
        S1[P0-1 招投标<br/>14 事件]
        S2[P0-2 OTC<br/>4+ 事件]
        S3[P0-3 验收<br/>14 事件]
        S4[FOIP 现有<br/>approval / 资产 / OA]
    end

    subgraph "P1-1 Event Bus（中间层）"
        EB[EventBus<br/>CloudEvents 1.0]
        DLQ1[(outbox DLQ)]
    end

    subgraph "P1-3 通知中枢（本设计）"
        direction TB
        CONSUME[Subscriber: notification-hub<br/>消费 'all' 或白名单 event_type]
        INQUEUE[(in-memory queue<br/>per-tenant)]
        ROUTER{路由规则引擎<br/>rule: priority + channel + frequency + quiet hours}
        ENRICH[模板引擎<br/>Handlebars + i18n]
        FANOUT{{扇出: 该 user 启用哪些通道}}
        LOG[notification_log]
        DLQ2[(notification_dead_letter)]

        CONSUME --> INQUEUE --> ROUTER --> ENRICH --> FANOUT
        FANOUT -->|in_app| AD1[InAppAdapter]
        FANOUT -->|dingtalk| AD2[DingTalkAdapter]
        FANOUT -->|feishu| AD3[FeishuAdapter]
        FANOUT -->|wecom| AD4[WeComAdapter]
        FANOUT -->|email| AD5[EmailAdapter]
        FANOUT -->|sms| AD6[SmsAdapter]
        FANOUT -->|webhook| AD7[WebhookAdapter]
        AD1 & AD2 & AD3 & AD4 & AD5 & AD6 & AD7 --> LOG
        AD2 & AD3 & AD4 & AD5 & AD6 & AD7 -.失败 N 次.-> DLQ2
    end

    subgraph "消费端"
        SSE[GET /notifications/stream<br/>SSE 端点]
        BROWSER[foip-web<br/>Header 铃铛<br/>+ 消息中心页]
        USERS[真实用户<br/>钉钉/飞书/邮箱/手机]
    end

    S1 & S2 & S3 & S4 --> EB
    EB --> CONSUME
    EB -.失败重试.-> DLQ1
    AD1 --> SSE
    SSE --> BROWSER
    AD2 & AD3 & AD4 & AD5 & AD6 & AD7 --> USERS

    %% 配置数据流
    subgraph "P1-2 配置引擎"
        CONF[(notification_channel_config<br/>+ notification_subscription<br/>+ notification_template)]
    end
    CONF -.读.-> ROUTER
    CONF -.读.-> ENRICH
    CONF -.读.-> AD2 & AD3 & AD4 & AD5 & AD6 & AD7
```

### 2.2 数据流（一个通知的完整生命周期）

```text
[1] 业务事件产生（P0-1 tender.awarded）
    │
    │  Outbox 模式：业务事务和事件原子提交
    ▼
[2] EventBus 持久化（Redis Streams / outbox 表）
    │
    │  至少一次投递 + 幂等键
    ▼
[3] NotificationHub.Subscriber 消费
    │
    │  解析 event_type + payload + tenant_id
    ▼
[4] Router 路由决策
    │  - 命中 subscription 表（user × event_type × channel 矩阵）
    │  - 应用规则（priority / quiet hours / frequency limit）
    │  - 产出 NotificationTask{user, channel, template, vars}
    ▼
[5] Template Engine 渲染
    │  - 选 template_key 对应模板
    │  - 注入 payload 变量
    │  - 按 user.locale 选 i18n
    ▼
[6] Channel Adapter 发送
    │  - 写 notification 表（in_app 通道必写，其他通道只写 log）
    │  - HTTP/SMTP/API 调用对应外部
    │  - 失败 → 指数退避重试 3 次 → DLQ
    ▼
[7] 写 notification_log
    │  - success / failed / dead_letter
    │  - response payload 留存（可观测）
    ▼
[8] in_app 通道：推 SSE 给在线浏览器
    │  - 浏览器 EventSource 收到 → Header 铃铛 +1 + 闪动
```

---

## 3. 核心实体（数据模型）

> 新表全部放 `system.*` schema 沿用 FOIP 现有命名（`system.notifications` 已存在）；不新建 `notify.*` 域。
> 主键用 FOIP 现有 snowflake（`BIGINT PRIMARY KEY`），租户 + 软删风格沿用。
> 唯一索引全部带 `WHERE deleted_at IS NULL`。

### 3.1 `system.notifications`（**已存在**，本设计扩展列）

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `user_id` | BIGINT | NOT NULL | 接收人 |
| `type` | VARCHAR(32) | NOT NULL DEFAULT 'info' | `info` / `warning` / `error` / `success` / `approval`（沿用现有枚举） |
| `title` | VARCHAR(256) | NOT NULL | 渲染后标题 |
| `content` | TEXT | | 渲染后正文（in_app 用） |
| `link` | VARCHAR(512) | **新增** | 跳转链接，例 `/sales/tenders/5001` |
| `biz_type` | VARCHAR(64) | | 业务类型，例 `tender` / `payment` / `acceptance` |
| `biz_id` | BIGINT | | 业务实体 ID |
| `source_event_id` | VARCHAR(64) | **新增** | 来自 P1-1 event bus 的 event_id（去重键） |
| `priority` | VARCHAR(16) | **新增** | `low` / `normal` / `high` / `urgent` |
| `category` | VARCHAR(32) | **新增** | `tender` / `payment` / `acceptance` / `system` / `oa`（用于筛选） |
| `is_read` | BOOLEAN | NOT NULL DEFAULT FALSE | |
| `read_at` | TIMESTAMPTZ | | |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `deleted_at` | TIMESTAMPTZ | | 软删（清理旧数据） |

**索引**：
- `idx_notifications_user_unread` ON (user_id, is_read) WHERE is_read = FALSE — 未读列表核心索引
- `idx_notifications_user_created` ON (user_id, created_at DESC) — 用户时间线
- `idx_notifications_tenant_category` ON (tenant_id, category, created_at DESC) — 后台统计
- `UNIQUE (tenant_id, source_event_id, user_id) WHERE deleted_at IS NULL` — 防重复（同一事件同一用户只 1 条站内信）

### 3.2 `system.notification_template`（**新增**）

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | 0 = 全局默认 |
| `template_key` | VARCHAR(128) | NOT NULL | 业务唯一键，例 `tender.awarded` / `payment.overdue.warning` |
| `channel` | VARCHAR(32) | NOT NULL | `in_app` / `dingtalk` / `feishu` / `wecom` / `email` / `sms` / `webhook` |
| `locale` | VARCHAR(16) | NOT NULL DEFAULT 'zh-CN' | `zh-CN` / `en-US` / `ja-JP` |
| `subject_template` | TEXT | | 标题模板（Handlebars），email 的 subject / 钉钉的 title |
| `body_template` | TEXT | NOT NULL | 正文模板 |
| `variables_schema` | JSONB | NOT NULL DEFAULT '[]' | 变量定义 `[{name, type, required, default}]`，前端模板编辑器用它渲染表单 |
| `format` | VARCHAR(16) | NOT NULL DEFAULT 'text' | `text` / `markdown` / `html`（钉钉 markdown / 邮件 html） |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `version` | INT | NOT NULL DEFAULT 1 | 模板版本（变更时 +1，留历史） |
| `created_by` | BIGINT | | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `UNIQUE (tenant_id, template_key, channel, locale) WHERE is_active = TRUE` — 同一租户同 key+channel+locale 唯一

### 3.3 `system.notification_subscription`（**新增**）

> "谁关心什么事件、用什么通道、什么频率"—— 用户偏好的配置化表达。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `user_id` | BIGINT | NOT NULL | |
| `scope` | VARCHAR(16) | NOT NULL | `user` / `role` / `dept`（按个人/角色/部门订阅） |
| `scope_id` | BIGINT | | user_id / role_id / dept_id |
| `event_type_pattern` | VARCHAR(128) | NOT NULL | 事件模式，支持通配符 `tender.*` / `payment.overdue.*` / `*` |
| `channels` | VARCHAR(32)[] | NOT NULL | 启用的通道，例 `['in_app', 'dingtalk', 'email']` |
| `priority_filter` | VARCHAR(16)[] | | 只接收某些优先级，例 `['high', 'urgent']`，空 = 全部 |
| `frequency` | VARCHAR(16) | NOT NULL DEFAULT 'realtime' | `realtime`（实时）/ `digest_hourly`（按小时汇总）/ `digest_daily`（按天汇总）/ `off`（免打扰） |
| `digest_hour` | INT | | frequency=digest_daily 时：发送时刻 0-23 |
| `quiet_start` | TIME | | 静默时段开始，例 `22:00:00` |
| `quiet_end` | TIME | | 静默时段结束，例 `08:00:00` |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `idx_subscription_user_event` ON (tenant_id, user_id, event_type_pattern)
- `UNIQUE (tenant_id, scope, scope_id, event_type_pattern) WHERE is_active = TRUE` — 同 scope 同一事件模式唯一

**默认数据**（seed migration）：
```sql
-- 全局默认：所有用户、所有事件、全部通道、实时
INSERT INTO notification_subscription (tenant_id, scope, scope_id, event_type_pattern, channels, frequency)
VALUES (1, 'role', 0, '*', ARRAY['in_app'], 'realtime');
-- 高优事件：实时多通道
INSERT INTO notification_subscription (tenant_id, scope, scope_id, event_type_pattern, channels, frequency, priority_filter)
VALUES (1, 'role', 0, '*.awarded', ARRAY['in_app','dingtalk','email','sms'], 'realtime', ARRAY['high','urgent']);
```

### 3.4 `system.notification_channel_config`（**新增**）

> 通道连接配置：webhook URL / SMTP / API key 等敏感信息。**走 P1-2 配置引擎的"secret" 类型**——存储加密，UI 不可明文回显。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `channel_type` | VARCHAR(32) | NOT NULL | `dingtalk` / `feishu` / `wecom` / `email` / `sms` / `webhook` |
| `name` | VARCHAR(128) | NOT NULL | 多个钉钉群时的别名，例 `sales-team-robot` |
| `config_json` | JSONB | NOT NULL | 通道配置（schema 详见 §6 各适配器），**secret 字段标记加密** |
| `is_default` | BOOLEAN | NOT NULL DEFAULT FALSE | 该通道类型的默认配置（每个 channel_type × tenant 只能 1 条） |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `UNIQUE (tenant_id, channel_type) WHERE is_default = TRUE` — 默认唯一
- `UNIQUE (tenant_id, channel_type, name) WHERE deleted_at IS NULL` — 同名唯一

**`config_json` schema 范例**（不同 channel 不同）：
```json
// dingtalk
{
  "webhook_url": "https://oapi.dingtalk.com/robot/send?access_token=XXX",
  "secret": "SEC...",
  "at_mobiles": ["13800001111"],
  "at_user_ids": [],
  "is_at_all": false
}
// email
{
  "smtp_host": "smtp.exmail.qq.com",
  "smtp_port": 465,
  "smtp_user": "noreply@foip.com",
  "smtp_password_enc": "ENC:xxx",   // 加密
  "from_name": "FOIP 系统通知",
  "from_email": "noreply@foip.com"
}
// sms
{
  "provider": "aliyun",
  "access_key_id_enc": "ENC:xxx",
  "access_key_secret_enc": "ENC:xxx",
  "sign_name": "FOIP",
  "template_code": "SMS_123456"
}
```

### 3.5 `system.notification_log`（**新增**）

> 每次发送的完整记录。**不可软删**（合规需要）。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `notification_id` | BIGINT | | FK system.notifications（in_app 通道） |
| `subscription_id` | BIGINT | | FK system.notification_subscription（追源） |
| `template_key` | VARCHAR(128) | | |
| `channel` | VARCHAR(32) | NOT NULL | |
| `recipient` | VARCHAR(256) | NOT NULL | 实际接收方：email / phone / webhook url / user_id |
| `event_id` | VARCHAR(64) | | P1-1 event_id |
| `event_type` | VARCHAR(128) | | |
| `status` | VARCHAR(16) | NOT NULL | `pending` / `success` / `failed` / `dead_letter` |
| `request_payload` | JSONB | | 渲染后的内容（脱敏） |
| `response_payload` | JSONB | | 通道响应（HTTP status / API code） |
| `error_message` | TEXT | | 失败原因 |
| `retry_count` | INT | NOT NULL DEFAULT 0 | |
| `duration_ms` | INT | | 发送耗时 |
| `sent_at` | TIMESTAMPTZ | | 发送完成时间 |

**索引**：
- `idx_log_event` ON (event_id) — 链路追踪
- `idx_log_channel_status_time` ON (tenant_id, channel, status, sent_at DESC) — 通道健康度
- `idx_log_notification` ON (notification_id) — 反查

### 3.6 `system.notification_dead_letter`（**新增**）

> 重试 N 次（默认 3 次）后仍失败的，落 DLQ 等管理员手动处理。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `log_id` | BIGINT | NOT NULL | FK notification_log |
| `channel` | VARCHAR(32) | NOT NULL | |
| `payload` | JSONB | NOT NULL | 完整 payload（含渲染后内容） |
| `last_error` | TEXT | | |
| `retry_count` | INT | NOT NULL | |
| `resolved` | BOOLEAN | NOT NULL DEFAULT FALSE | |
| `resolved_by` | BIGINT | | |
| `resolved_at` | TIMESTAMPTZ | | |
| `resolution_note` | TEXT | | |
| `created_at` | TIMESTAMPTZ | NOT NULL | |

**索引**：
- `(tenant_id, resolved, created_at DESC)` — DLQ 列表（未解决优先）

### 3.7 ER 关系图

```text
                     ┌────────────────────────┐
                     │ system.notifications   │  (扩展列: link, source_event_id, priority, category)
                     │ id PK                   │
                     │ user_id, type, title    │
                     │ biz_type, biz_id        │
                     │ is_read, read_at        │
                     └────────┬───────────────┘
                              │ 1
                              │
                              │ N (fan-out)
                              │
              ┌───────────────▼──────────────────┐
              │ system.notification_log         │  (WORM 不可软删)
              │ notification_id FK               │
              │ channel, status, request/response│
              │ retry_count, duration_ms         │
              └──────┬──────────────────────┬────┘
                     │                      │
                     │ N (history)          │ 1 (最新失败)
              ┌──────▼──────────────┐  ┌────▼────────────────────┐
              │ (聚合查询)          │  │ notification_dead_letter │
              │                    │  │ log_id, payload, resolved │
              └────────────────────┘  └──────────────────────────┘

   ┌──────────────────────────┐
   │ notification_template    │  (template_key × channel × locale 唯一)
   │ subject/body_template    │  ← 模板编辑器
   │ variables_schema         │
   └──────────────────────────┘

   ┌──────────────────────────┐
   │ notification_subscription│  (user/role/dept × event_pattern)
   │ event_type_pattern       │  ← 用户偏好
   │ channels[], frequency    │
   │ quiet_start/end          │
   └──────────────────────────┘

   ┌──────────────────────────┐
   │ notification_channel_    │  (tenant × channel_type × name)
   │ config                   │
   │ config_json (含 secret)  │  ← 通道配置(管理员)
   └──────────────────────────┘
```

---

## 4. 模板引擎

### 4.1 选型：**Handlebars**

| 引擎 | 优点 | 缺点 | 选 / 不选 |
|------|------|------|----------|
| **Handlebars** | Mustache 超集 + helper（`{{#if}}` `{{#each}}` `{{dateFmt x "YYYY-MM-DD"}}`）+ 表达式安全（自动 HTML escape）+ 服务端/客户端同构 + 生态成熟 | 编译稍慢（首次预编译可优化） | ✅ **选** |
| Mustache | 极轻量、逻辑少 | 无 helper，复杂条件要预计算，markdown 模板易踩坑 | ❌ |
| EJS | JS 直接嵌入 | 模板里写逻辑=反模式，安全风险大 | ❌ |
| Liquid | Shopify 推、设计师友好 | Node 端 SDK 较弱 | ❌ |

**选 Handlebars 的核心理由**：
- **安全** —— 默认 HTML escape，邮件 HTML 模板不会因变量注入 XSS
- **helper 可控** —— 自定义 helper（`dateFmt`、`currency`、`linkTo`）扩展但不引入任意 JS
- **服务端 + 客户端同构** —— 前端模板编辑器（运营/管理员）能预览，后端用同一份代码渲染，规则一致

### 4.2 变量语法（统一约定）

```handlebars
{{user.display_name}}                       {{!-- 接收人名 --}}
{{event.payload.amount}}                    {{!-- 事件载荷金额 --}}
{{event.payload.due_date | dateFmt "YYYY-MM-DD"}}
{{event.payload.amount | currency "CNY"}}
{{link.to "查看详情" "/sales/tenders/" event.payload.tender_id}}
{{#if (eq event.payload.priority "high")}}【紧急】{{/if}}
{{#each event.payload.items}}
  - {{this.name}}: {{this.amount | currency}}
{{/each}}
```

**预置 helper**（最小集合）：
| Helper | 用途 | 示例 |
|--------|------|------|
| `dateFmt` | 日期格式化 | `{{x \| dateFmt "YYYY-MM-DD HH:mm"}}` |
| `currency` | 千分位 + 币种符号 | `{{amount \| currency "CNY"}}` → `¥1,000,000.00` |
| `linkTo` | 生成跳转链接 | `{{linkTo "查看" "/path/" id}}` → `[查看](/path/123)` |
| `eq` / `neq` / `gt` / `lt` | 比较 | `{{#if (eq priority "high")}}...{{/if}}` |
| `i18n` | 多语言 | `{{i18n "key.name" locale}}` |
| `truncate` | 截断（防邮件正文过长） | `{{text \| truncate 200}}` |

### 4.3 多语言（i18n）

- **模板按 `locale` 多版本**：`template_key × channel × locale` 三元组唯一
- **locale 来源**：优先 `user.preferred_locale`（从 user 表读）→ `tenant.default_locale` → 全局默认 `zh-CN`
- **不引入 i18next 等运行时**——只读模板表，按 locale 渲染，**简单可控**
- **fallback 链**：`user.preferred_locale` → `zh-CN` → `en-US`（兜底）

### 4.4 模板示例：**招投标中标通知**

`notification_template` 表里的 4 条记录（zh-CN / en-US × in_app / dingtalk）：

```handlebars
-- template_key: tender.awarded
-- channel: in_app, locale: zh-CN
-- subject_template: 【中标】{{event.payload.tender.name}} 已中标
-- body_template:

您好 {{user.display_name}}，

您负责的招投标项目 **{{event.payload.tender.name}}** 已中标！

📌 中标方：{{event.payload.winner.company}}
💰 中标金额：{{event.payload.result.award_amount | currency "CNY"}}
📅 中标日期：{{event.payload.result.award_date | dateFmt "YYYY-MM-DD"}}

后续动作：
{{#if event.payload.next_step.contract_id}}
- 合同已生成：{{linkTo "CT-" event.payload.next_step.contract_id "/sales/contracts/"}}
{{/if}}
{{#if event.payload.next_step.project_id}}
- 项目已立项：{{linkTo "P-" event.payload.next_step.project_id "/project/projects/"}}
{{/if}}

{{linkTo "查看详情" "/sales/tenders/" event.payload.tender_id}}
```

```handlebars
-- template_key: tender.awarded
-- channel: dingtalk, locale: zh-CN
-- format: markdown
-- subject_template: {{event.payload.tender.name}} 中标
-- body_template:

### 🎉 项目中标通知

**项目名称**：{{event.payload.tender.name}}  
**中标方**：{{event.payload.winner.company}}  
**中标金额**：{{event.payload.result.award_amount | currency "CNY"}}  
**中标日期**：{{event.payload.result.award_date | dateFmt "YYYY-MM-DD"}}

[查看详情]({{baseUrl}}/sales/tenders/{{event.payload.tender_id}})

@{{user.phone}}  请尽快推进合同签订
```

**`variables_schema` 同步定义**（前端模板编辑器用）：

```json
[
  {"name": "user.display_name", "type": "string", "required": true},
  {"name": "user.phone", "type": "string", "required": false},
  {"name": "event.payload.tender.name", "type": "string", "required": true},
  {"name": "event.payload.tender_id", "type": "number", "required": true},
  {"name": "event.payload.winner.company", "type": "string", "required": true},
  {"name": "event.payload.result.award_amount", "type": "number", "required": true},
  {"name": "event.payload.result.award_date", "type": "date", "required": true},
  {"name": "event.payload.next_step.contract_id", "type": "number", "required": false},
  {"name": "event.payload.next_step.project_id", "type": "number", "required": false}
]
```

---

## 5. 路由规则与策略引擎

### 5.1 路由决策流程（Mermaid）

```mermaid
flowchart TD
    EVT[event 进入] --> N1{tenant_id<br/>有启用通道?}
    N1 -->|否| DROP1[丢弃 + 记 log]
    N1 -->|是| R1[查 subscription 表<br/>匹配 user/role/dept × event_pattern]
    R1 --> R1A{命中?}
    R1A -->|否| USE_DEFAULT[用全局默认 subscription<br/>（seed migration）]
    R1A -->|是| R2[拿 channels 数组 + priority_filter]
    USE_DEFAULT --> R2
    R2 --> R3[遍历 channels]
    R3 --> R4{该通道<br/>is_active?}
    R4 -->|否| SKIP1[跳过]
    R4 -->|是| R5{用户偏好<br/>包含此通道?}
    R5 -->|否| SKIP2[跳过]
    R5 -->|是| R6{priority_filter<br/>匹配?}
    R6 -->|否| SKIP3[跳过]
    R6 -->|是| R7{frequency?}
    R7 -->|realtime| R8{quiet hours<br/>当前在静默?}
    R8 -->|是| Q[转 digest 队列<br/>静默结束统一发]
    R8 -->|否| SEND[立即渲染 + 发送]
    R7 -->|digest_hourly/daily| BUF[入汇总 buffer]
    BUF -.cron 触发.-> SEND
    R7 -->|off| SKIP4[跳过]

    SEND --> FR{frequency limit<br/>同 event_type<br/>1 min 最多 1 条?}
    FR -->|是+已发过| SKIP5[跳过 + 记 log]
    FR -->|否| ROUTE[进 channel adapter]
    ROUTE --> LOG[写 notification_log]
```

### 5.2 默认规则（seed migration 内置）

| 事件类型 | 优先级 | 默认通道 | 接收人 |
|---------|-------|---------|-------|
| `tender.*` | normal | in_app | tender.owner_id |
| `tender.awarded` | high | in_app + dingtalk + email | tender.owner_id + sales_director |
| `tender.bid_submitted` | normal | in_app | tender.owner_id |
| `tender.cancelled` | high | in_app + email | tender.owner_id + sales_manager |
| `payment.plan.generated` | normal | in_app | contract.owner_id + finance |
| `payment.received` | normal | in_app | contract.owner_id |
| `payment.overdue.warning` | high | in_app + dingtalk + sms | contract.owner_id + finance + finance_manager（15 天后） |
| `payment.bad_debt_candidate` | urgent | in_app + dingtalk + email + sms | contract.owner_id + finance_manager + cfo |
| `payment.match.auto` | low | in_app | contract.owner_id（仅 daily digest） |
| `acceptance.passed` | high | in_app + email | contract.owner_id + sales_director + project_manager |
| `acceptance.partial_passed` | normal | in_app | contract.owner_id + project_manager |
| `acceptance.failed` | high | in_app + dingtalk | contract.owner_id + project_manager + sales_director |
| `acceptance.sent_to_customer` | low | in_app | acceptance.owner_id |
| `contract.approved` | normal | in_app | contract.owner_id + sales_director |
| `project.activated` | normal | in_app | project.owner_id + project_manager |
| `project.closed` | normal | in_app | project.owner_id + sales_director |
| `*` (其他) | normal | in_app | 按业务 owner 字段 |

### 5.3 规则引擎（Rule DSL）

> 用户可自配规则的最小子集（**不**做完整 BPMN/JS 沙箱——避免引入脚本注入和无限复杂度）。

```yaml
# 规则示例：保存为 notification_rule 表（可选，未来扩展）
# 本期先做"矩阵 + 优先级"两步法；规则 DSL 留 P2
name: 高优事件多通道
condition: event.priority in ['high', 'urgent']
action:
  channels: [in_app, dingtalk, email]
  recipients: [event.payload.owner_id, role('sales_director')]
```

**本期策略（**矩阵 + 优先级两步法**）**：

1. **第 1 步：匹配 subscription** — 按 user/role/dept × event_type_pattern × channels × priority_filter
2. **第 2 步：应用策略** — 4 条内置策略
   - **优先级策略**：`urgent` 必走 in_app + dingtalk + sms（不可被用户关掉，仅通道配置可关）
   - **静默策略**：22:00-08:00 的 `normal/low` 推 digest，`high/urgent` 直发（避免漏关键告警）
   - **频率策略**：同 `event_type` × `user_id` × `1min` 窗口最多 1 条（去重）；同 `event_type` × `user_id` × `1h` 窗口最多 5 条
   - **降级策略**：通道发送失败 → 自动降级到下一通道（in_app 总是兜底）

**后续 P2 扩展**：可视化规则编辑器（拖拽条件 + 动作）

### 5.4 频率限制实现（核心 3 个）

```text
频率键:   {user_id}:{event_type}:{window}
存储:     Redis (sorted set, score = epoch_ms)
操作:     发送前 ZADD key now(); ZREMRANGEBYSCORE key 0 (now - window_ms)
          ZCARD key > limit → 拒绝
TTL:      key 设置 1h 后自动过期
兜底:     Redis 不可用 → 退化到"同 1min 内同 event_type 只发 1 条"的内存缓存（key 数量有限，不爆）
```

---

## 6. 通道适配器（7 通道代码骨架）

### 6.1 通用接口

```typescript
// /server/services/notify/channel/types.ts
export interface ChannelPayload {
  templateKey: string;
  channel: 'in_app' | 'dingtalk' | 'feishu' | 'wecom' | 'email' | 'sms' | 'webhook';
  recipient: string;            // user_id / email / phone / webhook URL
  subject?: string;             // 渲染后
  body: string;                 // 渲染后（按 channel format 决定 markdown/html/text）
  format: 'text' | 'markdown' | 'html';
  vars: Record<string, any>;    // 原始变量（用于重试）
  metadata?: Record<string, any>; // channel 特定（@手机号 / cc / attachments）
}

export interface SendResult {
  status: 'success' | 'failed' | 'dead_letter';
  response?: any;               // 通道原始响应
  error?: string;
  durationMs: number;
  retryable: boolean;
}

export interface ChannelAdapter {
  readonly type: string;
  send(payload: ChannelPayload, config: any): Promise<SendResult>;
}

// 重试策略（所有通道共享）
export const DEFAULT_RETRY = {
  maxRetries: 3,
  backoff: [1000, 10000, 60000],  // 1s, 10s, 60s
  retryableStatusCodes: [408, 425, 429, 500, 502, 503, 504],
};
```

### 6.2 InAppAdapter（站内信，必选兜底通道）

```typescript
// /server/services/notify/channel/inapp.ts
export class InAppAdapter implements ChannelAdapter {
  readonly type = 'in_app';

  async send(payload: ChannelPayload, config: any): Promise<SendResult> {
    const t0 = Date.now();
    try {
      // recipient = user_id
      const userId = Number(payload.recipient);
      if (!userId) return { status: 'failed', error: 'invalid user_id', durationMs: 0, retryable: false };

      const notification = await db.system.notifications.create({
        tenant_id: payload.vars.tenant_id,
        user_id: userId,
        type: payload.vars.priority === 'urgent' ? 'error' : payload.vars.priority === 'high' ? 'warning' : 'info',
        title: payload.subject,
        content: payload.body,
        link: payload.metadata?.link,
        biz_type: payload.vars.biz_type,
        biz_id: payload.vars.biz_id,
        source_event_id: payload.vars.event_id,
        priority: payload.vars.priority,
        category: payload.vars.category,
      });

      // 推 SSE（不阻塞主流程，best-effort）
      sseHub.publishToUser(userId, {
        type: 'notification:new',
        data: notification,
      }).catch(err => logger.warn('SSE push failed', err));

      return { status: 'success', response: { notification_id: notification.id }, durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }
}
```

### 6.3 DingTalkAdapter（钉钉机器人 webhook，**必给签名算法**）

```typescript
// /server/services/notify/channel/dingtalk.ts
import * as crypto from 'crypto';
import axios from 'axios';

interface DingTalkConfig {
  webhook_url: string;
  secret: string;             // 加签密钥
  at_mobiles?: string[];
  at_user_ids?: string[];
  is_at_all?: boolean;
}

export class DingTalkAdapter implements ChannelAdapter {
  readonly type = 'dingtalk';

  async send(payload: ChannelPayload, config: DingTalkConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      const { webhook_url, secret } = config;

      // ========== 钉钉加签算法（必给！）==========
      const timestamp = Date.now();
      const stringToSign = `${timestamp}\n${secret}`;
      const hmac = crypto.createHmac('sha256', secret);
      hmac.update(stringToSign);
      const sign = encodeURIComponent(hmac.digest('base64'));
      // ==========================================

      const url = `${webhook_url}&timestamp=${timestamp}&sign=${sign}`;

      // 按 format 构造消息体
      const message =
        payload.format === 'markdown'
          ? {
              msgtype: 'markdown',
              markdown: { title: payload.subject, text: payload.body },
              at: {
                atMobiles: config.at_mobiles ?? [],
                atUserIds: config.at_user_ids ?? [],
                isAtAll: config.is_at_all ?? false,
              },
            }
          : {
              msgtype: 'text',
              text: { content: `${payload.subject}\n\n${payload.body}` },
              at: {
                atMobiles: config.at_mobiles ?? [],
                atUserIds: config.at_user_ids ?? [],
                isAtAll: config.is_at_all ?? false,
              },
            };

      const resp = await axios.post(url, message, {
        timeout: 10_000,
        headers: { 'Content-Type': 'application/json' },
        validateStatus: () => true,
      });

      // 钉钉返回：{"errcode":0,"errmsg":"ok"} 成功；errcode=310000 等为限流
      if (resp.data?.errcode === 0) {
        return { status: 'success', response: resp.data, durationMs: Date.now() - t0, retryable: false };
      }
      // 限流 → 可重试
      if (resp.data?.errcode === 310000 || resp.data?.errcode === 43004) {
        return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: true };
      }
      // 签名错/参数错 → 不可重试
      return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }
}
```

### 6.4 FeishuAdapter（飞书机器人 webhook，**必给加签算法**）

```typescript
// /server/services/notify/channel/feishu.ts
import * as crypto from 'crypto';
import axios from 'axios';

interface FeishuConfig {
  webhook_url: string;
  secret: string;             // 加签密钥（"密钥"形式）
  at_user_ids?: string[];     // open_id 列表
}

export class FeishuAdapter implements ChannelAdapter {
  readonly type = 'feishu';

  async send(payload: ChannelPayload, config: FeishuConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      const { webhook_url, secret } = config;

      // ========== 飞书加签算法（必给！）==========
      // 1. timestamp = current epoch seconds
      // 2. stringToSign = timestamp + "\n" + secret
      // 3. hmac-sha256(key=secret, data=stringToSign)
      // 4. base64 编码即为 sign
      const timestamp = Math.floor(Date.now() / 1000).toString();
      const stringToSign = `${timestamp}\n${secret}`;
      const hmac = crypto.createHmac('sha256', secret);
      hmac.update(stringToSign);
      const sign = hmac.digest('base64');
      // ==========================================

      const message =
        payload.format === 'markdown' || payload.format === 'html'
          ? {
              msg_type: 'interactive',
              card: {
                config: { wide_screen_mode: true },
                header: {
                  template: payload.vars.priority === 'urgent' ? 'red' : 'blue',
                  title: { content: payload.subject, tag: 'plain_text' },
                },
                elements: [
                  { tag: 'markdown', content: payload.body },
                  ...(config.at_user_ids?.length
                    ? [{ tag: 'note', elements: config.at_user_ids.map(id => ({ tag: 'at', user_id: id })) }]
                    : []),
                ],
              },
            }
          : {
              msg_type: 'text',
              content: { text: `${payload.subject}\n\n${payload.body}` },
            };

      const resp = await axios.post(webhook_url, message, {
        params: { timestamp, sign },
        timeout: 10_000,
        headers: { 'Content-Type': 'application/json' },
        validateStatus: () => true,
      });

      // 飞书返回：{"StatusCode":0,"StatusMessage":"success"} 成功
      if (resp.data?.StatusCode === 0 || resp.data?.code === 0) {
        return { status: 'success', response: resp.data, durationMs: Date.now() - t0, retryable: false };
      }
      // 限流 230020 / 230021 / 230022
      if ([230020, 230021, 230022].includes(resp.data?.code)) {
        return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: true };
      }
      return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }
}
```

### 6.5 WeComAdapter（企业微信 webhook，markdown 支持）

```typescript
// /server/services/notify/channel/wecom.ts
import axios from 'axios';

interface WeComConfig {
  webhook_url: string;
  mentioned_mobile_list?: string[];
  mentioned_user_id_list?: string[];
}

export class WeComAdapter implements ChannelAdapter {
  readonly type = 'wecom';

  async send(payload: ChannelPayload, config: WeComConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      // 企微不支持加签（用 webhook URL 本身做鉴权）
      const message =
        payload.format === 'markdown'
          ? {
              msgtype: 'markdown',
              markdown: { content: `### ${payload.subject}\n\n${payload.body}` },
              mentioned_mobile_list: config.mentioned_mobile_list ?? [],
              mentioned_user_id_list: config.mentioned_user_id_list ?? [],
            }
          : {
              msgtype: 'text',
              text: { content: `${payload.subject}\n\n${payload.body}`, mentioned_mobile_list: config.mentioned_mobile_list ?? [] },
            };

      const resp = await axios.post(config.webhook_url, message, {
        timeout: 10_000,
        headers: { 'Content-Type': 'application/json' },
        validateStatus: () => true,
      });

      // 企微返回：{"errcode":0,"errmsg":"ok"} 成功
      if (resp.data?.errcode === 0) {
        return { status: 'success', response: resp.data, durationMs: Date.now() - t0, retryable: false };
      }
      // 40014/40017 = URL 无效/过期；可重试但意义不大
      if (resp.data?.errcode === 45009) {
        // 调用频率超限
        return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: true };
      }
      return { status: 'failed', error: JSON.stringify(resp.data), durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }
}
```

### 6.6 EmailAdapter（nodemailer SMTP）

```typescript
// /server/services/notify/channel/email.ts
import nodemailer from 'nodemailer';

interface EmailConfig {
  smtp_host: string;
  smtp_port: number;
  smtp_user: string;
  smtp_password: string;        // 解密后
  from_name: string;
  from_email: string;
  // 可选：cc / bcc 模板
}

export class EmailAdapter implements ChannelAdapter {
  readonly type = 'email';
  private transporter: nodemailer.Transporter | null = null;

  private async getTransporter(config: EmailConfig) {
    if (this.transporter) return this.transporter;
    this.transporter = nodemailer.createTransport({
      host: config.smtp_host,
      port: config.smtp_port,
      secure: config.smtp_port === 465,
      auth: { user: config.smtp_user, pass: config.smtp_password },
      // 池化：避免每次新建连接
      pool: true,
      maxConnections: 5,
      rateLimit: 5,  // 每秒最多 5 封
    });
    return this.transporter;
  }

  async send(payload: ChannelPayload, config: EmailConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      const transporter = await this.getTransporter(config);

      const html = payload.format === 'html' ? payload.body
        : payload.format === 'markdown' ? this.markdownToHtml(payload.body)
        : `<pre>${payload.body}</pre>`;

      const info = await transporter.sendMail({
        from: `"${config.from_name}" <${config.from_email}>`,
        to: payload.recipient,         // 收件人邮箱
        subject: payload.subject!,
        html,
        // text fallback
        text: payload.body,
        // 防垃圾邮件：List-Unsubscribe 头
        headers: {
          'List-Unsubscribe': `<mailto:${config.from_email}?subject=unsubscribe>`,
        },
      });

      return { status: 'success', response: { messageId: info.messageId }, durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      // SMTP 4xx 通常不可重试（地址错），5xx 可重试（服务器临时故障）
      const code = (e as any).responseCode;
      const retryable = !code || code >= 500;
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable };
    }
  }

  private markdownToHtml(md: string): string {
    // 极简 markdown→html（粗体/链接/换行）
    return md
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>')
      .replace(/\n/g, '<br/>');
  }
}
```

### 6.7 SmsAdapter（阿里云 / 腾讯云，**接口预留**）

```typescript
// /server/services/notify/channel/sms.ts
import axios from 'axios';
import * as crypto from 'crypto';

interface AliyunSmsConfig {
  provider: 'aliyun';
  access_key_id: string;
  access_key_secret: string;
  sign_name: string;
  template_code: string;
}
interface TencentSmsConfig {
  provider: 'tencent';
  secret_id: string;
  secret_key: string;
  app_id: string;
  sign_name: string;
  template_id: string;
}

type SmsConfig = AliyunSmsConfig | TencentSmsConfig;

export class SmsAdapter implements ChannelAdapter {
  readonly type = 'sms';

  async send(payload: ChannelPayload, config: SmsConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      const phone = payload.recipient;
      if (!/^1\d{10}$/.test(phone)) {
        return { status: 'failed', error: 'invalid phone', durationMs: 0, retryable: false };
      }

      if (config.provider === 'aliyun') {
        return await this.sendAliyun(phone, payload, config, t0);
      } else {
        return await this.sendTencent(phone, payload, config, t0);
      }
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }

  private async sendAliyun(phone: string, p: ChannelPayload, c: AliyunSmsConfig, t0: number): Promise<SendResult> {
    // 阿里云短信 API：https://dysmsapi.aliyuncs.com/
    // 真实实现：使用阿里云 SDK 或自签 RPC（这里给骨架）
    const params = {
      PhoneNumbers: phone,
      SignName: c.sign_name,
      TemplateCode: c.template_code,
      TemplateParam: JSON.stringify(p.vars),  // 模板参数从 vars 取
    };
    // 公共参数 + 签名（略，按阿里云 v3 签名算法）
    // ... axios.post('https://dysmsapi.aliyuncs.com/', signedParams)
    // 真实实现留 TODO：本期不实现真实 SMS 调用，通道配置允许"沙箱"模式（仅打印日志）
    if (process.env.SMS_SANDBOX === 'true') {
      logger.info(`[SMS-SANDBOX] to=${phone} template=${c.template_code} vars=${JSON.stringify(p.vars)}`);
      return { status: 'success', response: { sandbox: true }, durationMs: Date.now() - t0, retryable: false };
    }
    return { status: 'failed', error: 'Aliyun SMS not implemented yet (TODO)', durationMs: Date.now() - t0, retryable: false };
  }

  private async sendTencent(phone: string, p: ChannelPayload, c: TencentSmsConfig, t0: number): Promise<SendResult> {
    // 腾讯云 SMS API
    if (process.env.SMS_SANDBOX === 'true') {
      logger.info(`[SMS-SANDBOX] to=${phone} template=${c.template_id} vars=${JSON.stringify(p.vars)}`);
      return { status: 'success', response: { sandbox: true }, durationMs: Date.now() - t0, retryable: false };
    }
    return { status: 'failed', error: 'Tencent SMS not implemented yet (TODO)', durationMs: Date.now() - t0, retryable: false };
  }
}
```

### 6.8 WebhookAdapter（通用 HTTP webhook，签名 + 重试）

```typescript
// /server/services/notify/channel/webhook.ts
import axios from 'axios';
import * as crypto from 'crypto';

interface WebhookConfig {
  url: string;
  method?: 'POST' | 'PUT';
  headers?: Record<string, string>;
  signing_secret?: string;          // HMAC-SHA256 签名密钥
  signing_header?: string;          // 默认 'X-FOIP-Signature'
  timeout_ms?: number;
}

export class WebhookAdapter implements ChannelAdapter {
  readonly type = 'webhook';

  async send(payload: ChannelPayload, config: WebhookConfig): Promise<SendResult> {
    const t0 = Date.now();
    try {
      const body = {
        template_key: payload.templateKey,
        channel: payload.channel,
        recipient: payload.recipient,
        subject: payload.subject,
        body: payload.body,
        format: payload.format,
        event: payload.vars.event_payload,  // 原始事件载荷
        metadata: payload.metadata,
        sent_at: new Date().toISOString(),
      };

      const bodyStr = JSON.stringify(body);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'User-Agent': 'FOIP-NotificationHub/1.0',
        ...(config.headers ?? {}),
      };

      // 签名：HMAC-SHA256(secret, body)
      if (config.signing_secret) {
        const signature = crypto
          .createHmac('sha256', config.signing_secret)
          .update(bodyStr)
          .digest('hex');
        const headerName = config.signing_header ?? 'X-FOIP-Signature';
        headers[headerName] = `sha256=${signature}`;
        headers['X-FOIP-Timestamp'] = String(Math.floor(Date.now() / 1000));
      }

      const resp = await axios({
        method: config.method ?? 'POST',
        url: config.url,
        data: body,
        headers,
        timeout: config.timeout_ms ?? 10_000,
        validateStatus: () => true,
      });

      // 2xx = 成功；4xx = 业务错不可重试；5xx = 暂时错可重试
      if (resp.status >= 200 && resp.status < 300) {
        return { status: 'success', response: { status: resp.status, data: resp.data }, durationMs: Date.now() - t0, retryable: false };
      }
      if (resp.status >= 500 || resp.status === 408 || resp.status === 429) {
        return { status: 'failed', error: `HTTP ${resp.status}`, durationMs: Date.now() - t0, retryable: true };
      }
      return { status: 'failed', error: `HTTP ${resp.status}: ${JSON.stringify(resp.data)}`, durationMs: Date.now() - t0, retryable: false };
    } catch (e) {
      return { status: 'failed', error: e.message, durationMs: Date.now() - t0, retryable: true };
    }
  }
}
```

### 6.9 适配器注册 + 派发

```typescript
// /server/services/notify/channel/registry.ts
import { InAppAdapter } from './inapp';
import { DingTalkAdapter } from './dingtalk';
import { FeishuAdapter } from './feishu';
import { WeComAdapter } from './wecom';
import { EmailAdapter } from './email';
import { SmsAdapter } from './sms';
import { WebhookAdapter } from './webhook';

const REGISTRY: Record<string, ChannelAdapter> = {
  in_app: new InAppAdapter(),
  dingtalk: new DingTalkAdapter(),
  feishu: new FeishuAdapter(),
  wecom: new WeComAdapter(),
  email: new EmailAdapter(),
  sms: new SmsAdapter(),
  webhook: new WebhookAdapter(),
};

export function getAdapter(type: string): ChannelAdapter {
  const adapter = REGISTRY[type];
  if (!adapter) throw new Error(`Unknown channel: ${type}`);
  return adapter;
}
```

---

## 7. API 契约

> Base path：`/api/v1/`
> 鉴权：JWT + Casbin（沿用 FOIP 现有）
> 错误码：本设计新增 `7000-7999` 通道/通知错误
> 响应格式：沿用 `{ code, data, message }`

### 7.1 站内信查询（用户视角）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notifications` | 列表（分页 + 筛选未读） |
| `GET` | `/api/v1/system/notifications/unread-count` | 未读数（Header 铃铛用） |
| `POST` | `/api/v1/system/notifications/:id/read` | 标记单条已读 |
| `POST` | `/api/v1/system/notifications/read-all` | 全部标记已读 |
| `POST` | `/api/v1/system/notifications/batch-read` | 批量标记已读 `{ids: [1,2,3]}` |
| `DELETE` | `/api/v1/system/notifications/:id` | 删除单条（软删） |

**`GET /api/v1/system/notifications` 请求**：
```yaml
query:
  page: 1
  page_size: 20
  is_read: false           # 可选：筛选未读
  category: payment        # 可选：按业务分类
  priority: high,urgent    # 可选：多选
  from: 2026-06-01         # 可选
  to: 2026-06-08
response:
  {
    "code": 0,
    "data": {
      "list": [
        {
          "id": 12345,
          "title": "【逾期3天】XX客户 第2期 ¥100,000 未回款",
          "content": "...",
          "type": "warning",
          "category": "payment",
          "priority": "high",
          "link": "/finance-ar/plans/9001",
          "biz_type": "payment",
          "biz_id": 9001,
          "is_read": false,
          "created_at": "2026-06-08T15:30:00+08:00"
        }
      ],
      "total": 42,
      "unread": 5
    }
  }
```

**`GET /api/v1/system/notifications/unread-count`**：
```yaml
response: { "code": 0, "data": { "total_unread": 5, "by_category": { "payment": 3, "tender": 1, "system": 1 } } }
```

### 7.2 模板管理（管理员/运营）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notification-templates` | 列表（filter: template_key, channel, locale, is_active） |
| `GET` | `/api/v1/system/notification-templates/:id` | 详情 |
| `POST` | `/api/v1/system/notification-templates` | 新建 |
| `PUT` | `/api/v1/system/notification-templates/:id` | 更新（version +1） |
| `POST` | `/api/v1/system/notification-templates/:id/preview` | 预览（传入测试变量，返回渲染后内容） |
| `DELETE` | `/api/v1/system/notification-templates/:id` | 软删 |

### 7.3 订阅管理（用户偏好）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notification-subscriptions` | 当前用户的所有订阅 |
| `POST` | `/api/v1/system/notification-subscriptions` | 新建 |
| `PUT` | `/api/v1/system/notification-subscriptions/:id` | 更新 |
| `DELETE` | `/api/v1/system/notification-subscriptions/:id` | 软删 |
| `GET` | `/api/v1/system/notification-subscriptions/preferences` | 一次性拿全：用户偏好 + 默认规则（前端设置页用） |
| `PUT` | `/api/v1/system/notification-subscriptions/preferences` | 一次性保存（设置页 Save 按钮） |

### 7.4 通道配置（租户管理员）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notification-channels` | 列表（按 channel_type 筛） |
| `GET` | `/api/v1/system/notification-channels/:id` | 详情（secret 字段不返回明文） |
| `POST` | `/api/v1/system/notification-channels` | 新建（admin role） |
| `PUT` | `/api/v1/system/notification-channels/:id` | 更新 |
| `POST` | `/api/v1/system/notification-channels/:id/test` | **测试发送**（传入目标 recipient + 测试 template_key） |
| `DELETE` | `/api/v1/system/notification-channels/:id` | 软删 |

**`POST /:id/test` 关键**：
```json
{
  "recipient": "zhangsan@foip.com",
  "template_key": "tender.awarded",
  "vars": { "user.display_name": "测试", "event.payload.tender.name": "演示项目", "...": "..." }
}
```

### 7.5 发送日志（合规 / 排错）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notification-logs` | 列表（filter: channel, status, event_id, from, to） |
| `GET` | `/api/v1/system/notification-logs/:id` | 详情（含 request/response payload） |
| `GET` | `/api/v1/system/notification-dlq` | 死信队列（filter: resolved） |
| `POST` | `/api/v1/system/notification-dlq/:id/retry` | 手动重试 |
| `POST` | `/api/v1/system/notification-dlq/:id/resolve` | 标记已解决（填 resolution_note） |

### 7.6 SSE 实时推送（核心）

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/api/v1/system/notifications/stream` | **SSE 端点**，详见 §8 |
| `POST` | `/api/v1/system/notifications/stream/ack` | 客户端确认某条消息已接收（可选，主要用于心跳对齐） |

### 7.7 错误码规范（新增 7000-7999）

| Code | HTTP | 含义 |
|------|------|------|
| 0 | 200 | 成功 |
| 7001 | 400 | 模板渲染失败（变量缺失） |
| 7002 | 400 | 通道未启用（channel_config is_active=false） |
| 7003 | 400 | 模板未找到（template_key × channel × locale 不存在） |
| 7004 | 422 | 频率限制命中（同 event_type × 1min 已发过） |
| 7005 | 422 | 静默时段命中（quiet hours） |
| 7010 | 502 | 通道发送失败（adapter 返回 failed） |
| 7011 | 502 | 通道超时 |
| 7012 | 502 | 通道签名错误（钉钉/飞书 secret 错） |
| 7020 | 500 | 模板引擎异常 |
| 7021 | 500 | SSE 推送失败（不影响主流程） |

---

## 8. SSE 实时推送（解决反直觉点 14）

### 8.1 为什么选 SSE 而不是 WebSocket

| 维度 | SSE | WebSocket | 选 |
|------|-----|-----------|----|
| 协议 | HTTP（长连接 chunked） | 独立 upgrade 协议 | SSE 简单 |
| 方向 | 服务端 → 客户端 | 双向 | 通知是**单向**，SSE 够 |
| 鉴权 | 普通 HTTP header（含 JWT） | 需 subprotocol 或 query token | SSE 简单 |
| 反向代理 | Nginx/Envoy 默认支持 | 需 upgrade 配置 | SSE 简单 |
| 浏览器重连 | EventSource 原生自动重连 | 需手写 | SSE 简单 |
| 心跳 | 自定义 comment 行 | ping/pong frame | 都可 |
| 移动端 | 现代浏览器/iOS Safari 全支持 | 同样 | 平 |
| FOIP 现状 | **架构 §2068 已承诺** | 未承诺 | SSE 对齐承诺 |

### 8.2 SSE 端点代码骨架（Node BFF + Go 业务后端）

**Node BFF（foip-node）** — 维护 SSE 客户端连接池，转发 Go 后端事件：

```javascript
// /server/routes/notifications-sse.js
const express = require('express');
const router = express.Router();
const { EventEmitter } = require('events');

// 全局 SSE Hub（per-process；多实例用 Redis pub/sub 桥接，见 §8.5）
class SSEHub {
  constructor() {
    this.emitter = new EventEmitter();
    this.emitter.setMaxListeners(1000);
  }
  register(userId, res) {
    this.emitter.on(`user:${userId}`, (data) => {
      try {
        res.write(`event: ${data.type}\ndata: ${JSON.stringify(data.data)}\n\n`);
      } catch (e) { /* 连接已关 */ }
    });
  }
  unregister(userId, res) {
    this.emitter.removeAllListeners(`user:${userId}`);
  }
  publishToUser(userId, data) {
    this.emitter.emit(`user:${userId}`, data);
  }
}
const sseHub = new SSEHub();

// 订阅 Redis（Go 后端 emit 的事件通过 Redis 桥接到 Node 进程）
const redis = require('../db/redis');
const sub = redis.duplicate();
sub.subscribe('notifications:in_app_new');
sub.on('message', (channel, message) => {
  const evt = JSON.parse(message);
  sseHub.publishToUser(evt.user_id, { type: 'notification:new', data: evt.payload });
});

// SSE 端点
router.get('/api/v1/system/notifications/stream', async (req, res) => {
  // 鉴权（沿用现有 JWT 中间件）
  if (!req.user) return res.status(401).end();

  // SSE 必备头
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',  // 关掉 Nginx 缓冲
  });
  res.flushHeaders();

  // 1) 立即发一个 connected 事件（前端用来确认通道打通）
  res.write(`event: connected\ndata: ${JSON.stringify({ user_id: req.user.id, ts: Date.now() })}\n\n`);

  // 2) 注册用户订阅
  sseHub.register(req.user.id, res);

  // 3) 心跳（每 30s 一次，comment 行浏览器忽略但能保活）
  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch (e) { clearInterval(heartbeat); }
  }, 30_000);

  // 4) 清理
  req.on('close', () => {
    clearInterval(heartbeat);
    sseHub.unregister(req.user.id, res);
    res.end();
  });
});

module.exports = router;
```

**Go 后端（foip-server）** — InAppAdapter 写完库后，emit 到 Redis 通道：

```go
// internal/service/notify/inapp_adapter.go
func (a *InAppAdapter) Send(ctx context.Context, payload *ChannelPayload, cfg *Config) (*SendResult, error) {
    // ... 写 system.notifications
    notification := &Notification{ /* ... */ }
    if err := a.db.Create(notification).Error; err != nil {
        return nil, err
    }

    // 推 SSE 桥：发到 Redis 频道，Node 进程订阅后转 SSE
    go func() {
        evt := map[string]interface{}{
            "user_id": notification.UserID,
            "payload": notification,
        }
        data, _ := json.Marshal(evt)
        a.redis.Publish(ctx, "notifications:in_app_new", data)
    }()

    return &SendResult{Status: "success", ...}, nil
}
```

### 8.3 浏览器 EventSource 集成

```typescript
// /web/src/stores/useNotificationStore.ts（架构 §2054 承诺未实现，本设计落实）
import { create } from 'zustand';
import { fetchEventSource } from '@microsoft/fetch-event-source';  // 优于原生 EventSource：可带自定义 header + 自动重连 + POST 兼容

interface NotificationItem {
  id: number;
  title: string;
  content: string;
  category?: string;
  priority?: string;
  link?: string;
  is_read: boolean;
  created_at: string;
}

interface NotificationStore {
  items: NotificationItem[];
  unreadCount: number;
  connected: boolean;

  // 拉初始数据
  init: () => Promise<void>;

  // 连接 SSE
  connectSSE: () => void;
  disconnectSSE: () => void;

  // 标记已读
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
}

let abortCtrl: AbortController | null = null;

export const useNotificationStore = create<NotificationStore>((set, get) => ({
  items: [],
  unreadCount: 0,
  connected: false,

  init: async () => {
    const { data } = await request.get('/api/v1/system/notifications', { params: { page: 1, page_size: 20 } });
    set({ items: data.list, unreadCount: data.unread });
    // 拉一次就启动 SSE
    get().connectSSE();
  },

  connectSSE: () => {
    if (abortCtrl) return;  // 已在连
    abortCtrl = new AbortController();
    fetchEventSource('/api/v1/system/notifications/stream', {
      signal: abortCtrl.signal,
      headers: { Authorization: `Bearer ${useAuthStore.getState().token}` },
      onopen: async (response) => {
        if (response.ok) {
          set({ connected: true });
        } else {
          throw new Error(`SSE open failed: ${response.status}`);
        }
      },
      onmessage(event) {
        if (event.event === 'notification:new') {
          const notif = JSON.parse(event.data);
          set((state) => ({
            items: [notif, ...state.items].slice(0, 50),
            unreadCount: state.unreadCount + 1,
          }));
          // Header 铃铛已有 unreadCount 订阅，自动刷新
          message.success(`新消息：${notif.title}`);  // 可选：弹个轻提示
        }
      },
      onerror(err) {
        console.warn('SSE error, will retry:', err);
        set({ connected: false });
        // fetch-event-source 库自动重连
      },
    });
  },

  disconnectSSE: () => {
    abortCtrl?.abort();
    abortCtrl = null;
    set({ connected: false });
  },

  markRead: async (id) => {
    await request.post(`/api/v1/system/notifications/${id}/read`);
    set((state) => ({
      items: state.items.map(n => n.id === id ? { ...n, is_read: true } : n),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));
  },

  markAllRead: async () => {
    await request.post('/api/v1/system/notifications/read-all');
    set((state) => ({
      items: state.items.map(n => ({ ...n, is_read: true })),
      unreadCount: 0,
    }));
  },
}));
```

### 8.4 多实例部署的 Redis 桥接

```text
                    ┌─────────────────┐
                    │  Node 进程 A     │  SSE 客户端：user 1, 2, 3
                    │  EventEmitter   │  ── 监听 Redis 频道 ──
                    └────────┬────────┘            ▲
                             │                     │
                    ┌────────▼────────┐            │
                    │  Node 进程 B     │  SSE 客户端：user 4, 5
                    │  EventEmitter   │  ── 监听 Redis 频道 ──
                    └────────┬────────┘            ▲
                             │                     │
        写 system.notifications     PUBLISH  "notifications:in_app_new"
                             │                     │
                    ┌────────▼─────────────────────┴────┐
                    │  Go 后端 (foip-server)              │
                    │  InAppAdapter.Send                  │
                    │  → INSERT notification              │
                    │  → redis.Publish("notifications:in_app_new", json)
                    └────────────────────────────────────┘

关键：Go 后端**只**负责写库+ publish；
     哪个 Node 实例的 SSE 客户端订阅了那个 user，由 Redis pub/sub 自然扇出。
```

**为什么不在 Go 后端直接推 SSE**：
- 反向代理（Envoy/Nginx）通常对长连接 + WebSocket 优化，但 SSE 一般由 Node BFF 终结
- 多语言/多进程解耦
- 业务后端不感知 SSE 存在，未来换 WebSocket/GRPC-web 也只改 Node

### 8.5 心跳 + 重连

- **服务端心跳**：每 30s 发一行 `: heartbeat {ts}\n\n`（SSE 注释行，浏览器忽略）
- **浏览器重连**：`fetch-event-source` 库默认 3s 退避重连
- **服务端超时**：Nginx 默认 60s 关闭空闲连接 → 服务端心跳 < 60s（30s 留余量）
- **断线检测**：客户端 60s 未收到心跳 → onerror → 自动重连

---

## 9. 前端 UI（5+ 页面草图）

> 前端栈：React 18 + Ant Design 5 + ProComponents + Tailwind
> 全部页面放在 `/system/notifications/*` 命名空间下（沿用架构 §2428）
> 组件选型：CRUD 用 ProTable，偏好用 ProForm，模板编辑器自研（基于 variables_schema 动态渲染）

### 9.1 页面清单（7 个）

| # | Path | 页面 | 关键组件 | 数据来源 |
|---|------|------|---------|---------|
| 1 | `/system/notifications` | 消息中心列表（替换原硬编码页） | ProTable + Tabs（全部/未读/已读） + 分类筛选 | GET /api/v1/system/notifications |
| 2 | `/system/notifications/preferences` | 通知偏好（用户） | ProForm + 静默时段 TimePicker.RangePicker + 频率 Radio + 通道多选 | /notification-subscriptions/preferences |
| 3 | `/system/notifications/templates` | 模板列表 | ProTable + 通道/语言筛选 | /notification-templates |
| 4 | `/system/notifications/templates/:id` | 模板编辑 | ProForm + 变量自动渲染 + 实时预览（Handlebars 客户端渲染） | /notification-templates/:id |
| 5 | `/system/notifications/channels` | 通道配置（管理员） | ProTable + Drawer（编辑） + Test 按钮 | /notification-channels |
| 6 | `/system/notifications/logs` | 发送日志 | ProTable + 状态/通道筛选 + 详情 Drawer | /notification-logs |
| 7 | `/system/notifications/dlq` | 死信队列 | ProTable + 手动重试 / 标记已解决 | /notification-dlq |
| **附加** | Header 铃铛 | **下拉列表**（改造） | Badge + Popover 列表 + 查看全部链接 | useNotificationStore |

### 9.2 页面 1：消息中心列表（核心）

```
┌────────────────────────────────────────────────────────────┐
│ 消息中心                            [全部已读] [设置]      │
├────────────────────────────────────────────────────────────┤
│ [全部 42] [未读 5] [财务 3] [招投标 1] [系统 1] [OA 0]   │ ← Tabs
├────────────────────────────────────────────────────────────┤
│ ⚠ 高优 【逾期3天】XX客户 第2期 ¥100,000 未回款        ●  │ ← 未读蓝点
│      payment · 2小时前                       [查看 →]   │
├────────────────────────────────────────────────────────────┤
│ ✓ 信息 【中标】XX智慧政务项目 已中标 ¥580万            ○  │ ← 已读灰点
│      tender · 昨天 14:30                    [查看 →]   │
├────────────────────────────────────────────────────────────┤
│ ⚠ 紧急 【坏账候选】XX客户逾期超120天，请财务确认        ●  │
│      payment · 3天前                         [查看 →]   │
├────────────────────────────────────────────────────────────┤
│ ... [分页]                                                │
└────────────────────────────────────────────────────────────┘
```

**关键交互**：
- 列表项点击"查看"→ 跳 `link` 字段 + 同时调 `POST /:id/read`（乐观更新）
- 右上"全部已读" → `POST /read-all` → Badge 清零
- SSE 收到 `notification:new` → 列表顶部插入新项 + 未读 +1 + 顶部 toast 提示（5s 自动消失）

### 9.3 页面 2：通知偏好（用户）

```
┌────────────────────────────────────────────────────────────┐
│ 通知偏好                                       [保存]      │
├────────────────────────────────────────────────────────────┤
│ 一、全局默认                                                │
│   接收所有事件的默认通道:                                    │
│     ☑ 站内信   ☑ 钉钉   ☐ 飞书   ☐ 企微                  │
│     ☐ 邮件     ☐ 短信   ☐ Webhook                        │
│   频率: ◉ 实时  ○ 按小时汇总  ○ 按天汇总  ○ 免打扰       │
├────────────────────────────────────────────────────────────┤
│ 二、静默时段                                                │
│   不打扰时段: [22:00] — [08:00]  （时区: Asia/Shanghai）  │
│   说明: 高优/紧急通知仍会推送；normal/low 静默时段转汇总   │
├────────────────────────────────────────────────────────────┤
│ 三、按事件类型覆盖                                          │
│   ┌─────────────────────────────────────────────────────┐  │
│   │ 事件类型           通道          频率   优先级        │  │
│   │ tender.*           in_app+钉钉   实时   全部       │ │
│   │ payment.overdue.*  in_app+短信   实时   high+     │  │
│   │ payment.match.*    in_app        日汇总 全部       │  │
│   │ [+ 添加自定义规则]                                │  │
│   └─────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────┘
```

### 9.4 页面 3：模板编辑（含实时预览）

```
┌────────────────────────────────────────────────────────────┐
│ 模板编辑 - tender.awarded (钉钉 / zh-CN)            [保存] │
├──────────────────────────────┬─────────────────────────────┤
│ 基础信息                      │ 实时预览                    │
│ 模板 Key: [tender.awarded]    │ ┌───────────────────────┐  │
│ 通道: [钉钉 ▼]                │ │ 🎉 项目中标通知        │  │
│ 语言: [zh-CN ▼]                │ │                         │  │
│ 格式: ◉ markdown ○ text       │ │ **项目名称**：XXX项目  │  │
│                               │ │ **中标方**：北京XX公司  │  │
│ 标题模板:                     │ │ **中标金额**：¥580万   │  │
│ ┌────────────────────────┐    │ │ ...                    │  │
│ │ {{event.payload.       │    │ │                         │  │
│ │  tender.name}} 中标    │    │ │ [查看详情](...)         │  │
│ └────────────────────────┘    │ └───────────────────────┘  │
│                               │                             │
│ 正文模板 (Handlebars):         │ 测试变量:                   │
│ ┌────────────────────────┐    │ user.display_name: [张三]   │
│ │ ### 🎉 项目中标通知     │    │ event.payload.tender.name: │
│ │                          │    │   [智慧政务项目]           │
│ │ **项目名称**：...        │    │ event.payload.winner.    │
│ │ **中标方**：...          │    │   company: [北京XX]       │
│ │ ...                      │    │ award_amount: [5800000]   │
│ └────────────────────────┘    │ [刷新预览]                  │
│                               │                             │
│ 变量 (按 variables_schema):   │                             │
│ user.display_name [string ✓] │                             │
│ event.payload.tender.name ...│                             │
└──────────────────────────────┴─────────────────────────────┘
```

**关键实现**：右侧预览用 `handlebars` 客户端版（npm 同名包）渲染，左侧模板变更时 debounce 200ms 触发预览。

### 9.5 页面 5：通道配置（管理员）

```
┌────────────────────────────────────────────────────────────┐
│ 通知通道配置                              [+ 添加通道]    │
├────────────────────────────────────────────────────────────┤
│ 类型     名称                默认  启用  操作               │
│ ────── ──────────────────  ────  ──── ─────────────────  │
│ 钉钉   sales-team-robot    ✓     ☑    [编辑] [测试]      │
│ 钉钉   dev-team-robot            ☑    [编辑] [测试]      │
│ 飞书   ops-team-robot      ✓     ☑    [编辑] [测试]      │
│ 邮件   noreply@foip.com    ✓     ☑    [编辑] [测试]      │
│ 短信   aliyun-default      ✓     ☑    [编辑] [测试]      │
│ Webhook ERP-sync           ✓     ☑    [编辑] [测试]      │
└────────────────────────────────────────────────────────────┘
```

**编辑 Drawer（钉钉示例）**：
```
┌─ 编辑钉钉通道 ─────────────────────────────────────┐
│ 名称*: [sales-team-robot]                          │
│ Webhook URL*: [https://oapi.dingtalk.com/...]    │
│ 加签密钥*: [SEC123abc...      ] [眼睛图标]        │
│ @手机号: [13800001111, 13900002222]                │
│ @所有人: ☐                                          │
│ 默认通道: ☑                                          │
│ 启用: ☑                                              │
│ [取消]  [测试发送] [保存]                           │
└─────────────────────────────────────────────────────┘
```

**测试发送**：`POST /:id/test` → 在通道配置页直接验证 webhook 有效性，避免"配错要等真实业务事件触发才知道"。

### 9.6 Header 铃铛改造（核心反直觉点 14 修复）

```tsx
// /web/src/components/layout/HeaderBell.tsx（替换当前硬编码）
import { Badge, Popover, List, Button, Empty, Tag, App } from 'antd';
import { BellOutlined, MessageOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useNotificationStore } from '@/stores/useNotificationStore';

export default function HeaderBell() {
  const navigate = useNavigate();
  const { items, unreadCount, connected, markRead, markAllRead, init } = useNotificationStore();
  const { message } = App.useApp();

  // 首次挂载拉一次
  useEffect(() => { init(); }, []);

  const content = (
    <div style={{ width: 380, maxHeight: 480, overflow: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 12px 8px' }}>
        <span>消息 {unreadCount > 0 && <Tag color="blue">{unreadCount} 未读</Tag>}</span>
        <Button type="link" size="small" onClick={markAllRead}>全部已读</Button>
      </div>
      {items.length === 0 ? (
        <Empty description="暂无消息" />
      ) : (
        <List
          dataSource={items.slice(0, 10)}
          renderItem={(n) => (
            <List.Item
              style={{ padding: '8px 12px', cursor: 'pointer', background: n.is_read ? 'transparent' : '#f0f7ff' }}
              onClick={() => {
                if (!n.is_read) markRead(n.id);
                if (n.link) navigate(n.link);
              }}
            >
              <List.Item.Meta
                avatar={getPriorityIcon(n.priority)}
                title={
                  <span>
                    {n.is_read ? null : <Badge status="processing" />}
                    {n.title}
                  </span>
                }
                description={
                  <span style={{ fontSize: 12, color: '#999' }}>
                    {n.category && <Tag>{n.category}</Tag>}
                    {dayjs(n.created_at).fromNow()}
                  </span>
                }
              />
            </List.Item>
          )}
        />
      )}
      <div style={{ textAlign: 'center', padding: 8, borderTop: '1px solid #f0f0f0' }}>
        <Button type="link" onClick={() => navigate('/system/notifications')}>
          查看全部消息
        </Button>
      </div>
    </div>
  );

  return (
    <Popover content={content} trigger="click" placement="bottomRight" overlayStyle={{ width: 400 }}>
      <Badge count={unreadCount} size="small" overflowCount={99}>
        <BellOutlined
          style={{
            fontSize: 18,
            cursor: 'pointer',
            color: connected ? '#1677ff' : '#999',  // 连接状态
          }}
        />
      </Badge>
    </Popover>
  );
}

function getPriorityIcon(p?: string) {
  if (p === 'urgent') return <MessageOutlined style={{ color: '#ff4d4f' }} />;
  if (p === 'high') return <MessageOutlined style={{ color: '#faad14' }} />;
  return <MessageOutlined style={{ color: '#1677ff' }} />;
}
```

**关键差异（vs 现状）**：
- ✅ `count={0}` 硬编码 → `count={unreadCount}` 真实数据
- ✅ 跳转整页 → 点击下拉直接看前 10 条 + 链接
- ✅ 无未读数变化感知 → SSE 实时 +1
- ✅ 无连接状态 → 颜色提示（蓝=连，灰=断）

---

## 10. 可配置化（依赖 P1-2）

> 配置项分两层：用户级（自己改）+ 租户级（管理员改）。
> 所有配置走 P1-2 配置引擎的存储，但通知中枢**有自己的业务表**（template / subscription / channel_config），不走通用 KV——因为这些有强结构化查询需求。

### 10.1 用户级配置（self-service）

| 配置项 | 存储 | 默认 | 谁能改 |
|--------|------|------|-------|
| 哪些事件类型用哪些通道 | `notification_subscription` | 全局默认 | 用户自己 |
| 静默时段 | `notification_subscription.quiet_start/end` | 不设 | 用户自己 |
| 频率（实时/汇总/免打扰） | `notification_subscription.frequency` | realtime | 用户自己 |
| 优先级过滤 | `notification_subscription.priority_filter` | 全部 | 用户自己 |
| 语言 | `users.preferred_locale`（新增列，依赖现有 user 表） | 租户默认 | 用户自己 |

### 10.2 租户级配置（管理员）

| 配置项 | 存储 | 默认 | 谁能改 |
|--------|------|------|-------|
| 通道启用开关 | `notification_channel_config.is_active` | 关闭 | 租户管理员 |
| 各通道的 webhook URL / SMTP / API key | `notification_channel_config.config_json` | 无 | 租户管理员 |
| 哪些通道是"默认通道" | `notification_channel_config.is_default` | 无 | 租户管理员 |
| 全局默认路由规则 | `notification_subscription` (scope=role, scope_id=0) | seed migration | 租户管理员 |
| 频率限制阈值 | `system.tenant_config.frequency_limit_per_min`（P1-2 KV） | 1 | 租户管理员 |
| 默认静默时段 | `system.tenant_config.quiet_hours_default` | 不设 | 租户管理员 |
| 全局模板覆盖 | `notification_template.tenant_id=0` 的全局模板 + tenant 自己的覆盖 | 系统默认 | 模板管理员 |
| SSE 端点开关 | `system.tenant_config.sse_enabled` | true | 租户管理员 |

### 10.3 系统级（hardcoded）

| 项 | 说明 |
|---|------|
| 适配器类型 | 7 种（写死在 registry，**新加通道要改代码**——通过清晰抽象避免"通道类型配置化"的过度设计） |
| 事件类型清单 | P0-1/P0-2/P0-3/P1-1 协同定义，本设计只**消费**不**自创** |
| 模板引擎 | Handlebars（不暴露切换，避免复杂度） |
| 重试策略 | 1s/10s/60s 3 次（写死，配置化放 P2） |
| DLQ 阈值 | 3 次失败（写死） |
| SSE 心跳 | 30s（写死） |

---

## 11. 与 P0 的具体集成点

### 11.1 集成矩阵（11 个具体事件）

| # | 来源模块 | 事件 | 接收人 | 通道 | 模板 key |
|---|---------|------|-------|------|---------|
| 1 | **P0-1 招投标** | `tender.published` | owner + sales_manager | in_app | `tender.published` |
| 2 | **P0-1 招投标** | `tender.bid_submitted` | owner | in_app | `tender.bid_submitted` |
| 3 | **P0-1 招投标** | `tender.opened` | owner + 投标团队 | in_app | `tender.opened` |
| 4 | **P0-1 招投标** | **`tender.awarded`** | **owner + sales_director + finance_manager + project_manager** | **in_app + 钉钉 + 邮件** | `tender.awarded` |
| 5 | **P0-1 招投标** | `tender.unawarded` | owner + bidder | in_app | `tender.unawarded` |
| 6 | **P0-1 招投标** | `tender.cancelled` | owner + sales_manager | in_app + 邮件 | `tender.cancelled` |
| 7 | **P0-2 OTC** | `payment.plan.generated` | contract.owner + finance | in_app | `payment.plan.generated` |
| 8 | **P0-2 OTC** | `payment.received` | contract.owner | in_app（digest 模式） | `payment.received` |
| 9 | **P0-2 OTC** | **`payment.overdue.warning`** | **owner + finance + finance_manager（15天后）** | **in_app + 钉钉 + 短信** | `payment.overdue.warning` |
| 10 | **P0-2 OTC** | `payment.match.auto` | contract.owner | in_app（digest 模式） | `payment.match.auto` |
| 11 | **P0-2 OTC** | **`payment.bad_debt_candidate`** | **owner + finance_manager + cfo** | **in_app + 钉钉 + 邮件 + 短信** | `payment.bad_debt_candidate` |
| 12 | **P0-3 验收** | `acceptance.submitted` | owner | in_app | `acceptance.submitted` |
| 13 | **P0-3 验收** | `acceptance.sent_to_customer` | owner | in_app | `acceptance.sent_to_customer` |
| 14 | **P0-3 验收** | `acceptance.customer_signed` | owner | in_app | `acceptance.customer_signed` |
| 15 | **P0-3 验收** | **`acceptance.passed`** | **contract.owner + sales_director + project_manager** | **in_app + 邮件** | `acceptance.passed` |
| 16 | **P0-3 验收** | `acceptance.partial_passed` | contract.owner + project_manager | in_app | `acceptance.partial_passed` |
| 17 | **P0-3 验收** | `acceptance.failed` | contract.owner + project_manager + sales_director | in_app + 钉钉 | `acceptance.failed` |
| 18 | **P0-3 验收** | `acceptance.archived` | owner | in_app | `acceptance.archived` |
| 19 | **FOIP 现有** | `contract.approved` | owner + sales_director | in_app | `contract.approved` |
| 20 | **FOIP 现有** | `project.activated` | owner + project_manager | in_app | `project.activated` |
| 21 | **FOIP 现有** | `project.closed` | owner + sales_director | in_app | `project.closed` |
| 22 | **FOIP 现有** | `approval.pending` | approver | in_app + 钉钉 | `approval.pending` |

**P1-3 通知中枢是 P0-1/P0-2/P0-3 全部 emit 事件的"统一出口"**——P0 模块只 emit 事件，**不直接**写 notification 表（避免散乱）。

### 11.2 P0 接入方式（消费 P1-1 event bus）

```typescript
// 通知中枢订阅 P1-1 event bus 的白名单事件
// /server/services/notify/subscriber.ts
import { eventBus, EVENT_PATTERNS } from '@foip/eventbus';  // P1-1 提供

// 通知中枢订阅的 event_type 白名单
const SUBSCRIBED_EVENTS = [
  // P0-1 招投标
  'tender.published', 'tender.bid_submitted', 'tender.opened',
  'tender.awarded', 'tender.unawarded', 'tender.cancelled',
  // P0-2 OTC
  'payment.plan.generated', 'payment.received', 'payment.overdue.warning',
  'payment.match.auto', 'payment.bad_debt_candidate',
  // P0-3 验收
  'acceptance.submitted', 'acceptance.sent_to_customer', 'acceptance.customer_signed',
  'acceptance.passed', 'acceptance.partial_passed', 'acceptance.failed', 'acceptance.archived',
  // FOIP 现有
  'contract.approved', 'project.activated', 'project.closed', 'approval.pending',
];

// 启动时批量订阅
eventBus.subscribeBatch(SUBSCRIBED_EVENTS, {
  subscriberId: 'notification-hub',
  handler: handleEvent,
  retryPolicy: { maxRetries: 3, backoffMs: [1000, 10000, 60000] },
});

async function handleEvent(event: CloudEvent): Promise<void> {
  // 1. 路由 + 渲染 + 发送
  const tasks = await router.route(event);
  for (const task of tasks) {
    const rendered = await templateEngine.render(task);
    await sendViaChannel(task, rendered);
  }
}
```

**关键约束**：通知中枢**只**从 P1-1 event bus 消费，**不直接**调 P0 模块的 HTTP API——这保证 P0 模块升级时不破坏通知链路。

### 11.3 跟 P1-1 event bus 的契约（消费方视角）

**P1-1 必须提供**（按 P1-1 任务清单，已是 CloudEvents 1.0）：
```yaml
event_id:         UUID v4，本设计用作 notification.source_event_id 去重
event_type:       module.entity.action，例 "tender.awarded"
source:           URI，例 "/api/v1/sales/tenders/5001"
tenant_id:        long
occurred_at:      ISO8601
data:             payload（业务自定义）
```

**本设计消费时**：
- `event_id` → `notification.source_event_id` + 写 `notification_log.event_id`（链路追踪）
- `event_type` → 路由 + 模板选择
- `tenant_id` → 多租户隔离
- `data` → 模板变量注入（`{{event.payload.xxx}}`）

### 11.4 跟 P1-2 配置引擎的衔接

**通知中枢不直接走 P1-2 通用 KV**，原因：
- template / subscription / channel_config 都有强结构 + 高频查询（按 template_key 查、按 user_id 查），KV 性能不够
- 业务逻辑（如 channel 默认选择、template 多语言 fallback）需要专门的表结构

**但以下配置走 P1-2 KV**（简单标量）：
- `system.tenant_config.frequency_limit_per_min` → 默认 `1`
- `system.tenant_config.quiet_hours_default` → 默认 `22:00-08:00`
- `system.tenant_config.sse_enabled` → 默认 `true`
- `system.tenant_config.sms_sandbox` → 默认 `true`（生产前必关）

P1-2 任务会建 `system.tenant_config` 表，**本设计复用之**——避免再造一张 KV 表。

### 11.5 跟 P0-2 OTC 的"通知集成点"（最具体）

```typescript
// P0-2 现有 otc-design.md §7.4 写的是"复用现有通知中心"，实际就是 P1-3
// P0-2 不直接写 notification 表，全部走 emit 事件 + P1-3 消费

// P0-2 实施时（伪代码）：
async function scanOverdueItems() {
  const items = await planItemRepo.findOverdue();
  for (const item of items) {
    await eventBus.emit({
      event_type: 'payment.overdue.warning',
      tenant_id: item.tenant_id,
      data: {
        plan_item_id: item.id,
        plan_id: item.plan_id,
        contract_id: item.contract_id,
        customer_id: item.customer_id,
        amount: item.amount,
        due_date: item.due_date,
        days_overdue: item.overdue_days,
        level: item.overdue_days >= 15 ? 'urgent' : 'high',
        owner_id: item.owner_id,
      },
    });
    // P1-3 通知中枢订阅，路由 + 渲染 + 多通道发送
  }
}
```

P0-1/P0-3 同样改写：所有"通知"动作全部 → `eventBus.emit(...)` → P1-3 消费。

---

## 12. 代码骨架（Node + Go 双栈）

### 12.1 Node NotificationHub 核心类

```typescript
// /server/services/notify/hub.ts
import { Router, TemplateEngine, ChannelRegistry, SubscriptionRepo, TemplateRepo, LogRepo } from './internal';

export class NotificationHub {
  private router = new NotificationRouter(this.subscriptionRepo, this.templateRepo);
  private engine = new TemplateEngine();
  private registry = new ChannelRegistry();

  constructor(
    private subscriptionRepo: SubscriptionRepo,
    private templateRepo: TemplateRepo,
    private channelConfigRepo: ChannelConfigRepo,
    private logRepo: LogRepo,
    private dlqRepo: DLQRepo,
    private redis: Redis,
  ) {}

  // 主入口：处理一个 event
  async handleEvent(event: CloudEvent): Promise<void> {
    // 1. 路由：决定"哪些用户、用哪些通道、什么频率"
    const tasks = await this.router.route(event);

    // 2. 限频
    const dedupedTasks = await this.applyFrequencyLimit(tasks);

    // 3. 渲染 + 发送
    for (const task of dedupedTasks) {
      try {
        await this.sendTask(task, event);
      } catch (e) {
        // 不阻断其他任务
        logger.error('Task failed', { task, error: e });
      }
    }
  }

  private async sendTask(task: NotificationTask, event: CloudEvent): Promise<void> {
    // 1. 选模板
    const template = await this.templateRepo.find({
      tenant_id: task.tenant_id,
      template_key: task.template_key,
      channel: task.channel,
      locale: task.user.locale,
    });
    if (!template) {
      logger.warn('Template not found', task);
      return;
    }

    // 2. 渲染
    const rendered = this.engine.render(template, {
      user: task.user,
      event: { payload: event.data, type: event.event_type, id: event.event_id },
      tenant_id: task.tenant_id,
      biz_type: task.biz_type,
      biz_id: task.biz_id,
      priority: task.priority,
      category: task.category,
    });

    // 3. 拿通道配置
    const config = await this.channelConfigRepo.findDefault(task.tenant_id, task.channel);
    if (!config) {
      logger.warn('Channel config not found', { tenant: task.tenant_id, channel: task.channel });
      return;
    }

    // 4. 调适配器发送（带重试 + DLQ）
    await this.sendWithRetry(task, event, rendered, config);
  }

  private async sendWithRetry(task, event, rendered, config) {
    const adapter = this.registry.get(task.channel);
    let lastError: string | null = null;
    for (let attempt = 0; attempt <= 3; attempt++) {
      const t0 = Date.now();
      try {
        const result = await adapter.send(
          { ...rendered, vars: { ...rendered.vars, event_id: event.event_id, event_payload: event.data, tenant_id: task.tenant_id } },
          this.decryptSecrets(config.config_json),
        );

        // 写 log
        await this.logRepo.create({
          tenant_id: task.tenant_id,
          notification_id: result.response?.notification_id,
          subscription_id: task.subscription_id,
          template_key: task.template_key,
          channel: task.channel,
          recipient: rendered.recipient,
          event_id: event.event_id,
          event_type: event.event_type,
          status: result.status === 'success' ? 'success' : 'failed',
          request_payload: this.scrubSecrets({ ...rendered }),
          response_payload: result.response,
          error_message: result.error,
          retry_count: attempt,
          duration_ms: result.durationMs,
          sent_at: new Date(),
        });

        if (result.status === 'success') return;
        if (!result.retryable) break;  // 不重试
        lastError = result.error;
      } catch (e) {
        lastError = e.message;
      }
      // 指数退避
      await new Promise(r => setTimeout(r, [1000, 10000, 60000][attempt] ?? 60000));
    }

    // 3 次失败 → DLQ
    await this.dlqRepo.create({
      tenant_id: task.tenant_id,
      channel: task.channel,
      payload: { task, rendered, event },
      last_error: lastError,
      retry_count: 3,
    });
  }

  private async applyFrequencyLimit(tasks: NotificationTask[]): Promise<NotificationTask[]> {
    const out: NotificationTask[] = [];
    for (const t of tasks) {
      const key = `freq:${t.tenant_id}:${t.user_id}:${t.event_type}`;
      const exists = await this.redis.set(key, '1', 'EX', 60, 'NX');  // 60s 窗口
      if (exists) out.push(t);  // 第一次发送
      else logger.debug('Frequency limited', { user: t.user_id, type: t.event_type });
    }
    return out;
  }

  private decryptSecrets(config: any): any {
    // P1-2 配置引擎提供 ENC:xxx 加密字段解密
    // 本设计不实现解密逻辑，依赖 P1-2 ConfigProvider.decrypt
    return configProvider.decrypt(config);
  }
}
```

### 12.2 路由决策

```typescript
// /server/services/notify/router.ts
export class NotificationRouter {
  constructor(
    private subscriptionRepo: SubscriptionRepo,
    private templateRepo: TemplateRepo,
  ) {}

  async route(event: CloudEvent): Promise<NotificationTask[]> {
    // 1. 解析 event → 候选接收人
    const recipients = this.resolveRecipients(event);
    if (recipients.length === 0) return [];

    const tasks: NotificationTask[] = [];
    for (const user of recipients) {
      // 2. 查 subscription
      const subs = await this.subscriptionRepo.findMatching({
        tenant_id: event.tenant_id,
        user_id: user.id,
        event_type_pattern: this.matchPattern(event.event_type),
      });
      // 3. 用全局默认 fallback
      const effectiveSubs = subs.length > 0 ? subs : await this.subscriptionRepo.findDefault(event.tenant_id);

      for (const sub of effectiveSubs) {
        // 4. 优先级过滤
        if (sub.priority_filter?.length > 0 && !sub.priority_filter.includes(event.data.priority)) continue;

        // 5. 静默时段
        const isQuiet = isInQuietHours(new Date(), sub.quiet_start, sub.quiet_end, event.tenant_id);
        const eventPriority = event.data.priority || 'normal';
        if (isQuiet && !['high', 'urgent'].includes(eventPriority)) {
          // 进 digest 队列
          await this.enqueueDigest({ user, event, sub });
          continue;
        }

        // 6. 为每个启用的通道建 task
        for (const channel of sub.channels) {
          tasks.push({
            tenant_id: event.tenant_id,
            user_id: user.id,
            user,
            channel,
            template_key: this.guessTemplateKey(event),
            event_type: event.event_type,
            priority: eventPriority,
            category: this.guessCategory(event),
            biz_type: this.guessBizType(event),
            biz_id: this.extractBizId(event),
            subscription_id: sub.id,
            frequency: sub.frequency,
          });
        }
      }
    }
    return tasks;
  }

  // ...resolveRecipients / matchPattern / guessTemplateKey / guessCategory / guessBizType / extractBizId / enqueueDigest
}
```

### 12.3 模板渲染示例

```typescript
// /server/services/notify/template-engine.ts
import Handlebars from 'handlebars';
import { registerHandlebarsHelpers } from './helpers';

registerHandlebarsHelpers(Handlebars);

export class TemplateEngine {
  render(template: NotificationTemplate, vars: Record<string, any>): ChannelPayload {
    const subjectTpl = Handlebars.compile(template.subject_template ?? '', { noEscape: true });
    const bodyTpl = Handlebars.compile(template.body_template);

    return {
      templateKey: template.template_key,
      channel: template.channel as any,
      recipient: vars.user.id,  // in_app 用 user_id；其他通道由 adapter 自己决定
      subject: subjectTpl(vars),
      body: bodyTpl(vars),
      format: template.format as any,
      metadata: { link: this.buildLink(vars) },
      vars,
    };
  }

  private buildLink(vars: any): string | undefined {
    // 根据 event_type 生成跳转链接
    // 例: tender.awarded → /sales/tenders/{id}
    const tplLinkMap: Record<string, (e: any) => string | undefined> = {
      'tender.awarded': e => e.event?.payload?.tender_id ? `/sales/tenders/${e.event.payload.tender_id}` : undefined,
      'payment.overdue.warning': e => e.event?.payload?.plan_item_id ? `/finance-ar/plans/${e.event.payload.plan_id}/items/${e.event.payload.plan_item_id}` : undefined,
      // ...
    };
    const fn = tplLinkMap[vars.event?.type];
    return fn?.(vars);
  }
}
```

### 12.4 Go 后端 InAppAdapter（精简版）

```go
// internal/service/notify/inapp_adapter.go
package notify

import (
    "context"
    "encoding/json"
    "fmt"

    "github.com/redis/go-redis/v9"
    "gorm.io/gorm"

    "github.com/soulb/foip-server/internal/model"
)

type InAppAdapter struct {
    db    *gorm.DB
    redis *redis.Client
}

func (a *InAppAdapter) Type() string { return "in_app" }

func (a *InAppAdapter) Send(ctx context.Context, p *ChannelPayload) (*SendResult, error) {
    if p.Recipient == "" {
        return nil, fmt.Errorf("in_app recipient (user_id) required")
    }
    userID, err := strconv.ParseInt(p.Recipient, 10, 64)
    if err != nil {
        return nil, fmt.Errorf("invalid user_id: %w", err)
    }

    notif := &model.Notification{
        TenantID:       p.Vars.TenantID,
        UserID:         userID,
        Type:           mapPriorityToType(p.Vars.Priority),
        Title:          p.Subject,
        Content:        p.Body,
        BizType:        p.Vars.BizType,
        BizID:          p.Vars.BizID,
        SourceEventID:  p.Vars.EventID,
        Priority:       p.Vars.Priority,
        Category:       p.Vars.Category,
    }
    if err := a.db.WithContext(ctx).Create(notif).Error; err != nil {
        return nil, fmt.Errorf("create notification: %w", err)
    }

    // 推 SSE 桥：发到 Redis 频道，Node 进程订阅后转 SSE
    evt := map[string]interface{}{
        "user_id": userID,
        "payload": notif,
    }
    data, _ := json.Marshal(evt)
    a.redis.Publish(ctx, "notifications:in_app_new", data)

    return &SendResult{
        Status:    "success",
        Response:  map[string]any{"notification_id": notif.ID},
        Retryable: false,
    }, nil
}

func mapPriorityToType(p string) string {
    switch p {
    case "urgent":
        return "error"
    case "high":
        return "warning"
    default:
        return "info"
    }
}
```

---

## 13. 工作量估算

> 假设：1 人天 = 8h 有效编码
> 团队：1 后端（Go + Node 都能写）+ 1 前端（React）+ 0.3 QA

| 模块 | 后端 (Node + Go) | 前端 | QA | 合计 | 备注 |
|------|-----------------|------|-----|------|------|
| 数据模型 + 5 张新表 + seed migration | 2 | 0 | 0.2 | 2.2 | 含 variables_schema 示例种子 |
| 通知中枢 Hub 核心类（路由/限频/重试） | 4 | 0 | 0.5 | 4.5 | 逻辑最复杂 |
| 模板引擎（Handlebars + 7 个 helper） | 1.5 | 0 | 0.3 | 1.8 | 客户端 + 服务端同构 |
| 7 个通道适配器（in_app/dingtalk/feishu/wecom/email/sms/webhook） | 4 | 0 | 1 | 5 | 钉钉/飞书签名调试 |
| API 端点（30+ 个：用户侧/模板/订阅/通道/日志/DLQ） | 3 | 0 | 0.5 | 3.5 | 含 7000-7999 错误码 |
| SSE 端点 + Redis 桥 + Node EventEmitter Hub | 1.5 | 0 | 0.3 | 1.8 | 难点：多实例扇出 |
| P0 集成（3 模块 emit 事件 + 路由表） | 1.5 | 0 | 0.3 | 1.8 | 主要在 P0 模块侧 |
| Header 铃铛改造（下拉 + Badge 真实数） | 0.5 | 2 | 0.3 | 2.8 | 含 useNotificationStore 补全 |
| 消息中心列表页（替换硬编码） | 0.5 | 2 | 0.3 | 2.8 | 筛选/分页/SSE 增量 |
| 通知偏好页 | 0.3 | 1.5 | 0.3 | 2.1 | 静默时段 + 频率 |
| 模板编辑器页（含实时预览） | 0.5 | 2.5 | 0.5 | 3.5 | 客户端 handlebars |
| 通道配置页（含测试发送） | 0.3 | 2 | 0.3 | 2.6 | secret 字段加密 + 测试 |
| 发送日志 + DLQ 页 | 0.3 | 1.5 | 0.3 | 2.1 | 状态/通道筛选 |
| 单元测试（router / engine / adapter 80% 覆盖） | 2 | 0 | 0.5 | 2.5 | |
| 集成测试（3 个 P0 链路端到端） | 1.5 | 0 | 1 | 2.5 | tender.awarded / payment.overdue / acceptance.passed |
| 文档 + 培训 | 0.5 | 0.5 | 0.3 | 1.3 | |
| **合计** | **23.4 人天** | **12 人天** | **6.9 人天** | **42.3 人天** | **约 6 周**（2 人） |

**风险缓冲**：+25% = **53 人天 / 约 8 周**

**关键依赖**：
- P1-1 event bus（必须先落）——本设计是它**最重要的消费者**
- P1-2 配置引擎（KV 能力）——本设计用 `system.tenant_config` 表存标量配置
- `system.outbox_events` 表（P0-D 共享前置）——通知中心不直接用，但 P0 模块发事件要
- FOIP 现有 `system.notifications` 表已就位

---

## 14. 风险与前置依赖

### 14.1 风险

| # | 风险 | 概率 | 影响 | 缓解 |
|---|------|------|------|------|
| R1 | **P1-1 event bus 延期** | 中 | 极高 | 通知中枢可以先 mock event bus 走 in-process emit；P0 模块用 mock 数据先联调；P1-1 落盘后切换 |
| R2 | **钉钉/飞书签名算法细节踩坑**（secret 长度 / timestamp 单位 / 编码） | 高 | 中 | §6.3/6.4 给完整代码 + 单测覆盖签名 + test endpoint |
| R3 | **SSE 跨实例扇出问题**（多 Node 进程） | 中 | 高 | 用 Redis pub/sub 桥（§8.4），所有 Node 实例订阅同一频道 |
| R4 | **Nginx 代理 SSE 缓冲** | 高 | 中 | 必备 `X-Accel-Buffering: no` 头 + Envoy/Nginx config 文档化 |
| R5 | **邮件进垃圾箱** | 中 | 中 | SPF/DKIM/DMARC 配置（运维侧）；List-Unsubscribe 头；SMTP 池化限速 |
| R6 | **频率限制 Redis 不可用** | 低 | 中 | 退化到内存 LRU 缓存（key 数量有限） |
| R7 | **模板被注入 XSS**（邮件 HTML / 前端预览） | 低 | 高 | Handlebars 默认 HTML escape + 严格 CSP 头 + 邮件 HTML 用 sanitize |
| R8 | **DLQ 越积越多** | 中 | 中 | 管理员页面 + cron 告警 + 7 天前自动归档策略 |
| R9 | **Handlebars 客户端版本兼容** | 低 | 低 | 前端 / 后端用同一 major 版本（4.x） |
| R10 | **多租户配置串数据** | 低 | 极高 | Repository 层强制 `tenant_id` 过滤 + lint 检查 + 集成测试 |

### 14.2 前置依赖

| # | 依赖 | 责任方 | 完成时间 | 阻塞点 |
|---|------|-------|---------|-------|
| D1 | **P1-1 event bus**（CloudEvents 1.0 契约 + Redis Streams/Pub-Sub 选型 + 订阅 API） | architect-dev | 同期 | 通知中枢没事件源 = 全部空转 |
| D2 | **P1-2 配置引擎**（KV 表 `system.tenant_config` + 加密字段） | architect-dev | 同期 | 标量配置没处存 |
| D3 | **P0-D 共享前置**：`system.outbox_events` 表 | architect-dev | 已规划 | P0 模块 emit 事件依赖 |
| D4 | **FOIP 现有 `system.notifications` 表加列**：`link`, `source_event_id`, `priority`, `category` | 本设计 migration | 首个 PR | 不加列 SSE 推的 data 不完整 |
| D5 | **P0-1/P0-2/P0-3 实施时**改写"写通知"为 `eventBus.emit(...)` | P0 实施 | P0 阶段 | P0 不改，通知中枢空跑 |
| D6 | **钉钉/飞书/企微 webhook 创建**（admin 在 IM 平台建机器人拿 webhook） | 实施 | 部署前 1 天 | 测试用 |
| D7 | **SMTP 账号准备**（公司域名邮箱 + 应用密码） | 实施 | 部署前 1 天 | 邮件通道用 |
| D8 | **阿里云/腾讯云 SMS 账号**（如要短信） | 实施 | 部署前 1 天 | SMS 通道用 |
| D9 | **Nginx/Envoy 配置**：`proxy_buffering off` + SSE 端点超时 | 运维 | 部署前 | SSE 不通 |

### 14.3 实施顺序

```
Week 1:    共享前置 (P0-D outbox + 现有 notifications 加列 + P1-1/P1-2 落盘) [0.5 周]
Week 1-3:  P1-3 通知中枢核心（Hub + Router + Template + 7 适配器）[3 周]
Week 2-3:  SSE + Redis 桥 + 客户端 useNotificationStore [并行 2 周]
Week 3-4:  P0 集成（3 模块改写 emit）[1.5 周]
Week 4-5:  前端 5 页面 [2 周]
Week 5-6:  联调 + 端到端测试 [1.5 周]
Week 6:    文档 + Bug 修复 [1 周]
```

---

## 附录 A：决策摘要

**P1-3 通知中枢 = 把 FOIP 的"通知 = 人工写库 + 假数据铃铛"改成"事件驱动 + 7 通道路由 + SSE 实时推送"。**

- ✅ 消费 P1-1 event bus 的 22+ 业务事件（不自创事件名）
- ✅ 5 张新表（template / subscription / channel_config / log / dlq）+ 扩展现有 `system.notifications` 4 列
- ✅ 7 个通道适配器（in_app / 钉钉 / 飞书 / 企微 / 邮件 / SMS / Webhook），钉钉/飞书签名算法完整代码
- ✅ Handlebars 模板引擎（服务端 + 客户端同构）+ 4 个 helper + i18n
- ✅ 路由 = 矩阵 + 优先级（4 条内置策略）+ 频率限制（Redis 去重）+ 静默时段 + 降级
- ✅ SSE 端点 + Redis 桥多实例扇出 + 心跳 30s + EventSource 自动重连
- ✅ 5 个前端页面 + Header 铃铛改造（替换硬编码 3 条假数据）
- ✅ 错误码 7000-7999 通道独立
- ✅ 工作量 ~42 人天（约 6 周 / 2 人）

**3 句话摘要**：

1. **本质**：通知中枢是 P1-1 event bus 的**核心消费者**，把 22+ 业务事件按订阅/优先级/通道偏好自动派发到 7 种通道，全程可观测可配置。
2. **反直觉点 14 解决**：SSE 实时推送 + Header 铃铛真实未读数 + 消息中心下拉，让"重要的事不会漏"。
3. **依赖链**：必须 P1-1 先行（事件源）→ P1-3 自实现 → P0 模块改写为 emit 事件 → 整体价值闭环。

---

**文档结束**
