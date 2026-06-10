# FOIP 销售管理 P0 + P1 整合路线图（v2）

> **文档编号**: ROADMAP-FOIP-SALES-P0P1-2026-V2.0
> **作者**: architect-dev（架构师 / 全栈工程师）
> **日期**: 2026-06-08
> **状态**: 已定稿
> **输入（7 份）**:
> - 3 个 P0 设计（`otc-design.md` / `acceptance-design.md` / `bidding-design.md`）
> - 3 个 P1 设计（`event-bus-design.md` / `config-engine-design.md` / `notify-hub-design.md`）
> - `roundmap.md`（P0-only 版，v1 路线图）
> - 调研报告 `final.md`（6 大子模块成熟度 + 12 反直觉点 + §6 通用件 checklist）
> - FOIP 源码：`foip-server`（Go + Gin + GORM + PostgreSQL 16）+ `foip-node`（Express + better-sqlite3 + 原生 PG）
>
> **v1 → v2 关键变化**:
> 1. v1 仅覆盖 3 个 P0 + 5 个 P1 衔接（粗粒度）
> 2. v2 新增 3 个 P1（Event Bus / Config Engine / Notify Hub）的详细对齐、3 P1 之间接口矩阵、3 P1 ↔ 3 P0 字段映射、5+ 组合场景演练、整合实施顺序 v2

---

## 目录

1. [执行摘要](#1-执行摘要)
2. [整合架构总图（mermaid）](#2-整合架构总图mermaid)
3. [3 个 P1 之间接口对齐矩阵](#3-3-个-p1-之间接口对齐矩阵)
4. [P1 ↔ P0 接口对齐（关键）](#4-p1--p0-接口对齐关键)
5. [冲突与不一致清单](#5-冲突与不一致清单)
6. [6 模块组合场景验证（5 个）](#6-6-模块组合场景验证5-个)
7. [P0 + P1 整合实施顺序 v2](#7-p0--p1-整合实施顺序-v2)
8. [整体工作量与团队规模](#8-整体工作量与团队规模)
9. [风险、回退、最小方案](#9-风险回退最小方案)
10. [架构演进路径（5 阶段）](#10-架构演进路径5-阶段)
11. [与调研报告"7 模块成熟度"对比](#11-与调研报告7-模块成熟度对比)
12. [附录：关键决策摘要](#附录关键决策摘要)

---

## 1. 执行摘要

### 1.1 6 个模块全景

| # | 模块 | 类型 | 业务定位 | 反直觉点对应 | 工作量（含 buffer）|
|---|------|------|---------|------------|-----------------|
| **P0-1** | 招投标（Bidding） | 业务模块 | 中大型通用（6 种采购方式 + 11 态） | 反直觉点 1（CRM 不原生） / 12（中标→立项断点） | 38 人天 |
| **P0-2** | OTC 回款 | 业务模块 | 中大型通用（账期模板 + 4 步闭环） | 反直觉点 11（4 步多数 CRM 缺） | 54 人天 |
| **P0-3** | 验收触发 | 业务模块 | 中大型通用（5 类型 + 9 态） | 反直觉点 3（验收归口独立） | 56.5 人天 |
| **P1-1** | Event Bus | 横向能力 | 通用事件管道（CloudEvents 1.0 + Redis Streams） | 反直觉点 14（SSE 0 实现） | 60 人天 |
| **P1-2** | Config Engine | 横向能力 | 25+ config_key + schema 驱动 UI | 反直觉点 7（"中大型通用"承诺落地） | 48 人天 |
| **P1-3** | Notify Hub | 横向能力 | 7 通道 + 22+ 事件 + SSE 实时 | 反直觉点 14（铃铛实时） / 9（消息中心 1/5 评分） | 53 人天 |
| **共享前置** | outbox + tenant_config + 合同 2 列 + notifications 4 列 | 底座 | — | — | 4 人天 |
| **总计** | 6 模块 + 共享前置 | | | | **313.5 人天**（约 47 周） |

> **关键修正**：v1 估算的"P1 衔接 6 项 ~28 人天"在 v2 拆解为完整的 3 个 P1 模块后，**实际 ~161 人天**（含 buffer）。差距原因：v1 把 P1 当"工具集成"估；v2 把 P1 当"独立子项目"含 UI + SSE + DLQ + 死信处理 + 模板引擎。

### 1.2 整合后的核心结论（3 句话）

1. **P1 是 P0 的"使能层"，不是"附加项"**——3 个 P1 中，**P1-1 + P1-2 是 P0 三方的底座依赖**（事件统一入口、配置统一管理），P1-3 是 P0 通知出口。没有 P1，P0 各自 emit 通知、硬编码配置、散落 outbox 实现，**"5 处低水平重复"**。
2. **实施顺序 v2 = 阶段 0 共享前置 → 阶段 1 P1 底座（P1-1 + P1-2 并行）→ 阶段 2 P0-2 OTC → 阶段 3 P1-3 通知中枢 → 阶段 4 P0-1 招投标 → 阶段 5 P0-3 验收**。P0-2 是 3 个 P0 实施顺序的"中心点"（P1-3 等 P0-2 有真实事件才有用；P0-3 强依赖 P0-2 API）。
3. **"只做 P0 不做 P1" 仍然能跑，但有 3 类耦合代价**：① 散落 outbox（每 P0 各自实现）、② 硬编码枚举（账期/采购方式/验收类型改一次要发版）、③ 通知中心永远 1/5 评分（铃铛假数据、Header 铃铛硬编码 count=0）。

### 1.3 3 个核心数字

- **6 模块 + 共享前置 = 313.5 人天**（含 25-30% buffer）
- **实施周期 18-20 周**（约 4.5-5 个月）— 6.5 人团队
- **P0 上线里程碑：阶段 4 末（约 Week 14）即可跑"招投标全流程"**，P1 通知中枢 Week 16 上线后才有"完整 UX"

---

## 2. 整合架构总图（mermaid）

> **图例**：
> - 🔵 蓝框 = P0 业务模块（垂直）
> - 🟢 绿框 = P1 横向能力（平台）
> - ⚪ 灰框 = FOIP 现有模块
> - 🟡 黄框 = 外部系统
> - 箭头 = 数据流 / 事件流 / 依赖

```mermaid
flowchart TB
    subgraph External [外部系统]
        DD[钉钉]
        FS[飞书]
        WC[企微]
        MAIL[邮件 SMTP]
        SMS[短信平台]
        WH[ERP / Webhook]
    end

    subgraph P1 [P1 横向能力平台层]
        P11[P1-1 Event Bus<br/>Redis Streams + outbox<br/>27 event_type]
        P12[P1-2 Config Engine<br/>25 config_key<br/>PostgreSQL KV + schema]
        P13[P1-3 Notify Hub<br/>7 通道适配器<br/>Handlebars + 路由策略]
    end

    subgraph P0 [P0 业务模块层]
        P01[P0-1 招投标<br/>sales.* 8 表 + 11 态<br/>6 采购方式 + 11 endpoint]
        P02[P0-2 OTC 回款<br/>finance_ar.* 6 表<br/>4 步闭环 + 4 cron]
        P03[P0-3 验收触发<br/>acceptance.* 6 表 + 9 态<br/>5 类型 + 19 endpoint]
    end

    subgraph FOIP [FOIP 现有模块]
        CUST[sales.customers]
        OPP[sales.opportunities]
        CT[sales.contracts]
        PROJ[project.projects<br/>project.milestones]
        AUTH[public.users<br/>auth/casbin]
        NOTI[system.notifications<br/>+ 4 扩展列]
        ATT[system.attachments]
        AUD[system.audit_logs]
        CODE[system.code_rules]
    end

    subgraph Shared [共享前置底座]
        OUTBOX[system.event_outbox<br/>+ event_dlq]
        TCONF[config.config_value<br/>+ config_schema + config_version]
        CEXT[sales.contracts 加 2 列<br/>auto_generate_payment_plan<br/>default_terms_template_code]
    end

    %% P0 → P1
    P01 -- emit tender.awarded --> P11
    P02 -- emit otc.payment.overdue --> P11
    P03 -- emit acceptance.passed --> P11
    P01 -- 读 tender.types --> P12
    P02 -- 读 otc.accounting_period.templates --> P12
    P03 -- 读 acceptance.criteria.templates --> P12
    P13 -- 读 system.notification.channels --> P12

    %% P1 内部
    P11 -- emit 全部 event --> P13
    P13 -- 读 tenant_config KV --> P12

    %% P0 内部
    P01 -- to-contract --> CT
    P01 -- to-opportunity --> OPP
    P01 -- auto_create_project --> PROJ
    P02 -- from-contract --> CT
    P02 -- refresh-from-trigger --> P03
    P03 -- final_invoice_handler --> P02

    %% P0 → FOIP 现有
    P01 --> CUST
    P02 --> CUST
    P03 --> CUST
    P01 --> CT
    P01 --> ATT
    P02 --> NOTI
    P03 --> NOTI
    P01 --> AUD
    P02 --> AUD
    P03 --> AUD
    P01 --> CODE
    P02 --> CODE
    P03 --> CODE
    P03 --> PROJ
    P02 --> PROJ

    %% 共享前置
    P11 --> OUTBOX
    P12 --> TCONF
    P02 --> CEXT

    %% P1-3 出口
    P13 -- in_app --> NOTI
    P13 -- webhook/SSE --> External
    P13 -- 钉钉/飞书/企微/邮件/SMS --> External

    %% 用户
    USER((用户/管理员/外部系统))
    USER -- REST/GraphQL --> P01
    USER -- REST/GraphQL --> P02
    USER -- REST/GraphQL --> P03
    USER -- SSE 订阅 --> P11
    USER -- 管理配置 --> P12
    USER -- 铃铛 + 消息中心 --> P13
```

**图解读要点**：

1. **P0 业务模块是垂直** — 3 个独立 schema（`sales.*` / `finance_ar.*` / `acceptance.*`），对应 3 条业务主线（招投标 / 回款 / 验收）。
2. **P1 横向能力是水平** — P1-1 收所有 emit，P1-2 管所有配置，P1-3 发所有通知。**任一 P0 想"通知某人"或"读某配置"都走 P1**，不再自己实现。
3. **共享前置是地基** — `outbox` 是 P1-1 + P0 跨服务调用的可靠性保障；`config_value` 是 P1-2 + P0 配置化的存储底座；`sales.contracts` 加 2 列是 P0-2 自动建计划的前置。
4. **事件流方向是单向** — 业务 → outbox → Stream → 订阅者 → 副作用（写 notifications / 调 P0 API / 推 SSE）。无回环。

---

## 3. 3 个 P1 之间接口对齐矩阵

> **矩阵列定义**：P1-A 接口 → P1-B 接收方 | 数据契约 | 是否双向 | 强/弱依赖 | 风险

### 3.1 3 P1 互相依赖全景（5 行核心）

| # | 源 P1 | 接口 | 目标 P1 | 接收方 | 数据契约 / 字段映射 | 双向？ | 依赖等级 | 风险/备注 |
|---|------|------|---------|--------|------------------|------|--------|---------|
| **P1P1-1** | **P1-1 Event Bus** | `eventBus.subscribeBatch(SUBSCRIBED_EVENTS, handler)` | **P1-3 Notify Hub** | `notification-hub` 消费组 | 消费 22+ 业务事件（tender.* / acceptance.* / otc.payment.* / contract.* / project.*）。契约 = CloudEvents 1.0（id/type/source/data/tenant_id/correlation_id） | 否（单向，Notify 消费） | **强依赖**（P1-3 没 P1-1 = 空转） | notify-hub-design §11.2 给出 22 事件白名单，**与 P1-1 §5 清单完全对齐** ✅ |
| **P1P1-2** | **P1-2 Config Engine** | `GET /configs/value/:config_key` + Redis Pub/Sub `config:invalidate` | **P1-1 Event Bus** | EventBus 启动时拉配置（worker_count / batch_size / dlq_alert_threshold） | config_key 9 个：`eventbus.worker.count` / `eventbus.outbox.batch_size` / `eventbus.outbox.poll_interval_ms` / `eventbus.consumer.claim_timeout_ms` / `eventbus.dlq.max_retry_count` / `eventbus.sse.heartbeat_interval_s` / `eventbus.dedup.retention_days` / `eventbus.dlq_alert_threshold` / `event.retention_days` | 是（配置改 → 失效 → EventBus 感知） | **弱依赖**（P1-1 起步用默认值，配置后生效） | event-bus-design §10.1 列了 9 个 config_key，**与 P1-2 §4.5 中 system.* 域有 4 个重叠**（ui.theme / i18n / notification.channels / cache.ttl）— 注意别串 ✅ |
| **P1P1-3** | **P1-2 Config Engine** | `GET /configs/value/:config_key` | **P1-3 Notify Hub** | Notify 启动时拉通道配置 / 频率限制 / 静默时段 | config_key 3 类：① `system.notification.channels`（通道配置，结构化 JSON）② `system.notification.frequency`（频率限制阈值）③ `system.notification.quiet_hours`（静默时段默认） | 是（租户改通道配置 → NotifyHub 重读） | **强依赖**（P1-3 起步前必须 P1-2 已就位） | notify-hub §10.4 标 3 个 config_key 走 P1-2 KV；其余（template / subscription / channel_config）走自建表。**这与 P1-2 §15.2 "强依赖"表述完全一致** ✅ |
| **P1P1-4** | **P1-1 Event Bus** | `eventBus.emit(...)` | **P1-2 Config Engine** | 配置变更事件（可选） | config_key 自身变更是否 emit 业务事件？ | 否（配置改用 Redis Pub/Sub 直接广播，不经 Event Bus） | **无依赖** | config-engine §15.1 明确："P1-2 改动只发 Redis Pub/Sub `config:invalidate`（不经过 P1-1 event bus），原因是 event bus 强调业务事件，配置变更属于平台事件 + sub-second 延迟" ✅ |
| **P1P1-5** | **P1-3 Notify Hub** | SSE 端点 `/api/v1/system/notifications/stream` | **P1-1 Event Bus** | EventBus 的 SSE 转发（反向消费） | 业务事件 → 通知 → 推前端 | 否（NotifyHub 是 P1-1 的下游，但 SSE 通道与 P1-1 SSE `/events/stream` 并行） | **软竞争** | 两条 SSE：① P1-1 的 `/events/stream` 给 admin 监控用 ② P1-3 的 `/notifications/stream` 给前端铃铛用。**不冲突**，但前端需要知道哪个端点取什么数据 |

### 3.2 共享数据契约（CloudEvents 1.0）

| 字段 | 类型 | P1-1 emit 必含 | P1-3 消费必读 | P1-2 配置项覆盖 |
|------|------|---------------|--------------|----------------|
| `id` | UUIDv7 | ✓ | 写 `notification.source_event_id` 做去重 | 无 |
| `type` | String (e.g. `tender.awarded`) | ✓ | 路由 + 模板选择 | 可被 `system.notification.subscription_priority` 覆盖默认优先级 |
| `source` | URI (e.g. `urn:foip:tender/5001`) | ✓ | 写 `notification.biz_type` 提取 | 无 |
| `subject` | String (e.g. `tender/5001`) | ✓ | 写 `notification.biz_id` 提取 | 无 |
| `tenant_id` | int64 | ✓ | 多租户隔离 | 无 |
| `correlation_id` | UUIDv7 | ✓ | 链路追踪（admin 链路追踪页用） | 无 |
| `data` | Object | ✓ | 模板变量注入（`{{event.payload.xxx}}`） | 无 |
| `time` | RFC3339 | ✓ | 时间排序 | 无 |

### 3.3 P1 之间的事件流（5 条核心）

| 事件 | 触发方 | 消费方 | 用途 |
|------|-------|-------|------|
| `tender.awarded` | P0-1 | P1-1 → 5 个订阅者（notify / otc-plan-gen / project-close / audit-export / sse） | 通知 + 触发合同/项目/计划 |
| `contract.approved` | FOIP 现有 approval_engine | P1-1 → 1 个订阅者（otc-plan-gen） | 触发 P0-2 自动建回款计划 |
| `acceptance.passed` | P0-3 | P1-1 → 4 个订阅者（otc-final-invoice / project-close / notify / sse） | 触发 P0-2 刷新 plan_item + 关闭项目 + 通知 |
| `otc.payment.overdue` | P0-2 定时扫描 | P1-1 → 1 个订阅者（notify + sse） | 多通道催收通知 + 前端铃铛实时 |
| `system.scheduler.job.failed` | P1-1 + P0-2 | P1-1 → 1 个订阅者（alert 管理员） | 监控告警 |

---

## 4. P1 ↔ P0 接口对齐（关键！）

> **目的**：把"3 P1 的哪些能力被 3 P0 消费"完整列出，避免实施时各 P0 走自己的实现路径。

### 4.1 P1-1 Event Bus 25 个 event_type 与 P0 三方消费矩阵

> **P1-1 §5 列出 27 event_type**（P0-1=8 / P0-2=6 / P0-3=13 / 跨模块=5+运维=2）。下表是"哪些被哪些 P0 消费"：

| event_type | emit 方 | P0-1 消费？ | P0-2 消费？ | P0-3 消费？ | 关键字段 |
|-----------|--------|-----------|-----------|-----------|---------|
| **`tender.awarded`** ⭐ | P0-1 | emit | **消费**（`contract.approved` 钩子） | 间接 | winner_bid_id, award_amount |
| `tender.published` | P0-1 | emit | 否 | 否 | tender_id, type |
| `tender.bid_submitted` | P0-1 | emit | 否 | 否 | tender_id, bid_id, amount |
| `tender.opened` | P0-1 | emit | 否 | 否 | tender_id, bid_count |
| `tender.evaluated` | P0-1 | emit | 否 | 否 | tender_id, total_score |
| `tender.lost` | P0-1 | emit | 否 | 否 | tender_id, reason |
| `tender.cancelled` | P0-1 | emit | 否 | 否 | tender_id, reason |
| `tender.closed` | P0-1 | emit | 否 | 否 | tender_id, closed_at |
| **`contract.approved`** ⭐ | FOIP 现有 | 间接 | **消费**（`from-contract` 自动建计划） | 否 | contract_id, total_amount, auto_generate_payment_plan |
| `contract.signed` | FOIP 现有 | 否 | 否 | 否 | contract_id |
| `contract.cancelled` | FOIP 现有 | 否 | **消费**（`plan.cancel` 级联） | **消费**（`acceptance.cancel` 级联） | contract_id, reason |
| `project.activated` | FOIP 现有 | 否 | 否 | 否 | project_id |
| `project.closed` | FOIP 现有 | 否 | 否 | **消费** | project_id, closed_at |
| `project.milestone.completed` | FOIP 现有 | 否 | 否 | **消费**（`from-milestone` 自动建阶段验收） | milestone_id, actual_date |
| **`otc.payment_plan.generated`** ⭐ | P0-2 | 否 | emit | 否 | plan_id, contract_id, total_amount |
| `otc.payment_plan.cancelled` | P0-2 | 否 | emit | 否 | plan_id, reason |
| `otc.payment.record.created` | P0-2 | 否 | emit | 否 | record_id, amount |
| `otc.payment.received` | P0-2 | 否 | emit | 否 | record_id, voucher_id |
| **`otc.payment.matched`** ⭐ | P0-2 | 否 | emit | 否 | match_id, target_type, amount |
| **`otc.payment.overdue`** ⭐ | P0-2 cron | 否 | emit | 否 | plan_item_id, days_overdue, level |
| `otc.payment.match.reversed` | P0-2 | 否 | emit | 否 | match_id |
| `otc.payment.bad_debt_candidate` | P0-2 cron | 否 | emit | 否 | plan_item_id, days_overdue, threshold |
| **`acceptance.passed`** ⭐ | P0-3 | 否 | **消费**（`refresh-from-trigger`） | emit | acceptance_id, contract_id, milestone_id, weighted_score |
| `acceptance.partial_passed` | P0-3 | 否 | 否 | emit | acceptance_id, failed_items |
| `acceptance.failed` | P0-3 | 否 | 否 | emit | acceptance_id, rejection_reason |
| `acceptance.created` | P0-3 | 否 | 否 | emit | acceptance_id, type |
| `acceptance.customer_signed` | P0-3 | 否 | 否 | emit | signature_id |
| `acceptance.archived` | P0-3 | 否 | 否 | emit | acceptance_id |

**消费矩阵摘要**：
- P0-1 **emit 8 个、消费 1 个**（`contract.approved` 间接消费）
- P0-2 **emit 8 个、消费 3 个**（`tender.awarded` / `contract.approved` / `acceptance.passed`）
- P0-3 **emit 13 个、消费 3 个**（`contract.cancelled` / `project.closed` / `project.milestone.completed`）
- **核心 5 个事件**（⭐）：tender.awarded / contract.approved / acceptance.passed / otc.payment_plan.generated / otc.payment.overdue

### 4.2 P1-2 Config Engine 25 config_key 与 P0 三方依赖矩阵

> **P1-2 §4 列出 25 config_key**（tender.*=6 / otc.*=6 / acceptance.*=5 / customer.*=2 / opportunity.*=1 / contract.*=1 / system.*=4）

| config_key | display_name | 实施时归谁负责 | 强依赖方 | 读取频率 | 备注 |
|-----------|-------------|-------------|---------|---------|------|
| `tender.types` | 招投标采购方式 | P0-1 | P0-1 自身 | 高（每次新建） | P0-1 §7.2 |
| `tender.type_field_visibility` | 字段差异化可见性 | P0-1 | P0-1 自身 | 高 | P0-1 §7.2 |
| `tender.scoring.methods` | 评标方法 | P0-1 | P0-1 自身 | 中 | P0-1 §7.3 |
| `tender.scoring.criteria` | 评分维度模板 | P0-1 | P0-1 自身 | 中 | P0-1 §7.3 |
| `tender.participant.roles` | 参与方角色 | P0-1 | P0-1 自身 | 中 | P0-1 §2.2.3 |
| `tender.custom_field_schema` | 自定义字段 schema | P0-1 | P0-1 自身 | 低 | P0-1 §7.4 |
| `otc.accounting_period.templates` | 账期模板 | P0-2 | P0-2 自身 | **极高**（每次合同建计划） | P0-2 §3.7 |
| `otc.overdue.rules` | 逾期规则 | P0-2 | P0-2 cron | 高 | P0-2 §3.5 + §6.2 |
| `otc.match.tolerance` | 自动核销容差 | P0-2 | P0-2 核销 | 高 | P0-2 §6.3 |
| `otc.bad_debt.threshold` | 坏账候选阈值 | P0-2 | P0-2 cron | 低（每日） | P0-2 §6.4 |
| `otc.aging.buckets` | 账龄分桶 | P0-2 | P0-2 dashboard | 中 | P0-2 §3.6 |
| `otc.bank_import.parsers` | 银行流水解析器 | P0-2 | P0-2 导入页 | 低 | P0-2 §10 R1 |
| `acceptance.types` | 验收类型 | P0-3 | P0-3 自身 | 中 | P0-3 §10.1 |
| `acceptance.criteria.templates` | 验收标准模板 | P0-3 | P0-3 自身 | 中 | P0-3 §10.2 |
| `acceptance.signature.methods` | 签署方式 | P0-3 | P0-3 自身 | 中 | P0-3 §10.3 |
| `acceptance.trigger.actions` | 触发动作清单 | P0-3 | P0-3 触发器 | 中 | P0-3 §10.5 |
| `acceptance.trigger.defaults` | 触发规则默认值 | P0-3 | P0-3 触发器 | 中 | P0-3 §10.5 |
| `customer.industries` | 客户行业枚举 | P0-1 + P0-3 | P0-1 参与方 / P0-3 客户验收 | 中 | 跨域 |
| `customer.levels` | 客户等级 | 跨域 | 跨域 | 低 | 跨域 |
| `opportunity.stages` | 商机阶段 | 跨域 | 跨域 | 中 | 跨域 |
| `contract.types` | 合同类型 | 跨域（P0-1 转合同） | P0-1 to-contract | 中 | 跨域 |
| `system.ui.theme` | UI 主题 | 平台 | 平台 | 高 | 系统 |
| `system.i18n.default_locale` | 默认语言 | 平台 | P1-3 模板渲染 | 中 | 系统 |
| `system.notification.channels` | 通知通道配置 | P1-3 | P1-3 启动 | 中 | **被 P1-3 消费**（P1P1-3） |
| `system.cache.ttl` | 缓存 TTL | 平台 | P1-2 自身 + P1-1 | 中 | 系统 |

**依赖矩阵摘要**：
- P0-1 依赖 6 + 2（customer/contract）= **8 个 config_key**
- P0-2 依赖 **6 个**（全部是 otc.*）
- P0-3 依赖 5 + 1（customer）= **6 个 config_key**
- P1-1 依赖 0 个业务 config_key（只读 platform 域）
- P1-3 依赖 1 个（`system.notification.channels`）+ P1-2 KV 存储标量

### 4.3 P1-3 Notify Hub 触发的通知 vs P0 三方发通知场景

> **核心约束**（notify-hub §11.2）：P0 模块**不直接**写 `system.notifications`，全部走 `eventBus.emit(...)` → P1-3 消费 → 多通道发送。

| P0 场景 | emit 事件 | P1-3 默认路由 | 通道 | 接收人 |
|---------|---------|--------------|------|-------|
| 招投标中标 | `tender.awarded` | 通知中枢订阅 | in_app + 钉钉 + 邮件 | owner + sales_director + finance_manager + project_manager |
| 招投标发布 | `tender.published` | 通知中枢订阅 | in_app | owner + sales_manager |
| 投标提交 | `tender.bid_submitted` | 通知中枢订阅 | in_app | owner |
| 开标 | `tender.opened` | 通知中枢订阅 | in_app | owner + 投标团队 |
| 投标流标 | `tender.cancelled` | 通知中枢订阅 | in_app + 邮件 | owner + sales_manager |
| 合同审批通过 | `contract.approved` | 通知中枢订阅 | in_app | contract.owner + sales_director |
| **回款计划生成** | `otc.payment_plan.generated` | 通知中枢订阅 | in_app | contract.owner + finance |
| **回款逾期 1-7 天** | `otc.payment.overdue` (level=high) | 通知中枢订阅 | in_app + 钉钉 + 短信 | owner + finance |
| **回款逾期 15+ 天** | `otc.payment.overdue` (level=urgent) | 通知中枢订阅 | in_app + 钉钉 + 邮件 + 短信 | owner + finance_manager + cfo |
| **坏账候选** | `otc.payment.bad_debt_candidate` | 通知中枢订阅 | in_app + 钉钉 + 邮件 + 短信 | owner + finance_manager + cfo |
| **验收通过** | `acceptance.passed` | 通知中枢订阅 | in_app + 邮件 | contract.owner + sales_director + project_manager |
| **验收部分通过** | `acceptance.partial_passed` | 通知中枢订阅 | in_app | contract.owner + project_manager |
| **验收失败** | `acceptance.failed` | 通知中枢订阅 | in_app + 钉钉 | contract.owner + project_manager + sales_director |
| 客户签署 | `acceptance.customer_signed` | 通知中枢订阅 | in_app | acceptance.owner |
| 验收提交 | `acceptance.submitted` | 通知中枢订阅 | in_app | owner |
| 项目激活 | `project.activated` | 通知中枢订阅 | in_app | project.owner + project_manager |
| 项目关闭 | `project.closed` | 通知中枢订阅 | in_app | project.owner + sales_director |

**摘要**：
- P0-1 触发 **6 个通知场景**
- P0-2 触发 **4 个通知场景**（plan.generated / payment.received / overdue / bad_debt）
- P0-3 触发 **6 个通知场景**
- 跨模块 5 个（contract.approved / contract.cancelled / project.*）
- **总计 ~22 个 emit → 通知 场景**

---

## 5. 冲突与不一致清单

> **总冲突：12 处**（v1 标记 7 处 + v2 新增 5 处）。按严重度分 P0（必须本轮解决）/P1（下轮迭代）/P2（后续可优化）。

### 5.1 严重冲突（P0 - 必须本轮解决，3 处）

#### 冲突 C-1 ⛔ 【P0】**`system.outbox_events` 表归属与字段不一致**

- **现象**：
  - P0-1 §5.3 用 `system.outbox_events`（字段 `aggregate_type, aggregate_id, event_type, target_endpoint, status`）
  - P0-3 §5.3 用相同表名 + 略不同字段
  - P1-1 §3.2 用 `system.event_outbox`（字段 `event_id, partition_key, target_stream`）
- **冲突**：**表名不一致**（outbox_events vs event_outbox）
- **影响**：3 个 P0 + P1-1 都建表会冲突；P1-1 字段最完整
- **决策**：**统一用 `system.event_outbox` + 5 字段（取 P1-1 §3.2 DDL）**；P0-1/P0-3 §5.3 实施时调整
- **建议迁移文件**：`foip-server/migrations/002_outbox_events.sql`（命名可保持向后兼容，但内容是 P1-1 DDL）

#### 冲突 C-2 ⛔ 【P0】**P0-2 §9.2 提的 6 个 `system.tenant_config` KV 与 P1-2 §4.5 中 4 个 `system.*` 配置域冲突**

- **现象**：
  - P0-2 文档说 6 个全局配置（坏账阈值 / 容差 / 默认账期模板 / 自动核销开关 / 银行导入开关 / 撤销时间窗）存到 `system.tenant_config`（FOIP 不存在此表）
  - P1-2 把这 6 个**收编**为 `otc.*` 域下的 6 个 config_key（`otc.bad_debt.threshold` / `otc.match.tolerance` / `otc.accounting_period.templates` 默认值 / `otc.accounting_period.templates` 启停 / `otc.bank_import.parsers` / `otc.match.max_undo_hours`）
- **冲突**：同一个值有 2 套访问入口（`system.tenant_config.key=...` vs `config.config_value.config_key=otc.*`）
- **决策**：**统一走 P1-2 的 `config.config_value` 表**，P0-2 §9.2 改用 `cfgProvider.Get(ctx, tenantID, "otc.match.tolerance")`（config-engine §10.2 已示范）
- **实施**：P0-2 实施时不建 `system.tenant_config` 表；P1-2 实施时做一次性 ETL（config-engine §16 给出 ETL 模板）

#### 冲突 C-3 ⛔ 【P0】**P0-3 验收 `trigger_config` JSONB 风格 vs P1-3 NotifyHub `notification_subscription` 表谁管**

- **现象**：
  - P0-3 v2 §5.5 把"触发器配置"存在 `acceptance.trigger_config` JSONB（per 单据）：`{on_pass: [{action, enabled, params}], on_partial: [...], on_failed: [...]}`
  - P1-3 NotifyHub 有自己的"用户偏好订阅"表 `notification_subscription`（per user × event_pattern × channels × frequency × quiet_hours）
- **冲突**：两个"路由"概念在不同地方
- **决策**：
  - **P0-3 的 `trigger_config` = 业务路由**（决定事件发生后调哪个 endpoint 触发业务动作）
  - **P1-3 的 `notification_subscription` = 通知路由**（决定事件发生后通知到哪个用户/通道）
  - **两者职责不同，必须共存**，但 P0-3 的 trigger_config 也应该用配置引擎（`acceptance.trigger.actions` + `acceptance.trigger.defaults`，已在 P1-2 §4.3 收编）
- **实施**：
  - P0-3 实施时 `trigger_config` 读 `cfgProvider.GetListJSON("acceptance.trigger.actions")` 和 `cfgProvider.GetJSON("acceptance.trigger.defaults")`
  - 单据级 override 仍存 `acceptance.trigger_config` JSONB（per 单据，不上配置引擎）

### 5.2 中等冲突（P1 - 下轮迭代，6 处）

#### 冲突 C-4 🟡 【P1】**P0-2 改用 P1-2 后，§3.7 账期模板需要 ETL**

- **现象**：P0-2 §3.7 把账期模板存在 `finance_ar.payment_terms_template` 表（5 条预置：ONE-SHOT / 50-50 / 30-30-40 / 30-30-30-10 / MILESTONE）
- **冲突**：P1-2 §4.2 把同样 5 个账期模板作为 `otc.accounting_period.templates` 的 default_value
- **决策**：**P0-2 §3.7 表保留**（per 合同引用 terms_template_code）但 P0-2 启动时从 P1-2 读默认值；运营在 P1-2 配置中心改 → P0-2 通过 Pub/Sub 失效感知 → 重建索引
- **实施**：P0-2 §3.7 表的 `code` 字段 = P1-2 的 `installments[].code`；**P0-2 实施时 §3.7 改为读 P1-2 初始化**（一次性 migration 把 P0-2 表填好，后续 P1-2 是 source of truth）

#### 冲突 C-5 🟡 【P1】**P0-1 评分方法枚举（`comprehensive` / `lowest_price` / `value_based`）vs P1-2 `tender.scoring.methods`**

- **现象**：P0-1 §7.3 hardcode 3 个方法；P1-2 §4.1 提供 `tender.scoring.methods` 配置
- **冲突**：硬编码 vs 配置
- **决策**：**P0-1 实施时直接读 P1-2**（P0-1 §7.3 文档说明改："以下 3 种为系统预置，租户可在配置中心增删"）
- **实施**：P0-1 §2.2.8 `tender_evaluation_templates.method` 字段保留（per 模板绑定），但全局可用方法列表从 P1-2 拉

#### 冲突 C-6 🟡 【P1】**P0-3 验收类型 5 个（goods/service/phase/one_time/custom）vs P1-2 `acceptance.types`**

- **现象**：P0-3 §3.1 hardcode 5 种类型；P1-2 §4.3 提供 `acceptance.types` 配置
- **冲突**：同 C-5
- **决策**：**P0-3 实施时直接读 P1-2**

#### 冲突 C-7 🟡 【P1】**P0-3 签署方式 4 种（esign/receipt/email_link/wechat）vs P1-2 `acceptance.signature.methods`**

- **现象**：P0-3 §4.3 hardcode 4 种；P1-2 §4.3 提供 `acceptance.signature.methods`
- **冲突**：同 C-5
- **决策**：**P0-3 实施时直接读 P1-2**

#### 冲突 C-8 🟡 【P1】**P0-2 §6.2 逾期规则 vs P1-2 `otc.overdue.rules`**

- **现象**：P0-2 §6.2 把"到期前 7/3/1 天"和"逾期 1/7/15/30/60 天"hardcode 在 cron job 逻辑里
- **冲突**：配置应该走 P1-2
- **决策**：**P0-2 cron job 读 `cfgProvider.GetJSON("otc.overdue.rules")`**（config-engine §10.2 集成点 2 已示范代码）
- **实施**：P0-2 §10 cron job 重构，第 1 个 PR 改为读配置

#### 冲突 C-9 🟡 【P1】**P0-2 §3.5 客户/合同级逾期规则覆盖（scope 维度）vs P1-2 `config_value.priority` 覆盖**

- **现象**：
  - P0-2 §3.5 用 `scope` 字段（global / customer / contract）+ `priority` 字段实现覆盖
  - P1-2 §3.3 用 `config_value.priority` 实现覆盖（0=全局默认，1+=租户覆盖）
- **冲突**：覆盖层级设计不一致
- **决策**：**统一用 P1-2 `config_value.priority`**，但 P0-2 的 `scope` 维度（customer / contract）需要更细的覆盖（不是租户粒度）
- **实施**：保留 P0-2 §3.5 的 `payment_overdue_rule` 表（per customer / contract 覆盖），但 P0-2 实施时**用 P1-2 缓存读取 default + 查表覆盖**（不要重复实现 priority 逻辑）

### 5.3 轻微冲突（P2 - 后续优化，3 处）

#### 冲突 C-10 🟢 【P2】**URL 命名空间不统一**

| 模块 | 风格 |
|------|------|
| FOIP 现有 | `/finance/payments` / `/sales/contracts` |
| P0-1 | `/api/v1/sales/tenders` |
| P0-2 | `/api/v1/finance-ar/payment-plans` |
| P0-3 | `/api/v1/acceptance` |
| P1-1 | `/api/v1/events` / `/api/v1/event-subscriptions` |
| P1-2 | `/api/v1/configs` |
| P1-3 | `/api/v1/system/notifications` / `/api/v1/system/notification-templates` |

- **冲突**：7 套 URL 风格不一致
- **建议**：P2 统一为 `/api/v1/{domain}/{resource}`（domain 统一用单数如 `tender` 而非 `tenders`，但接受现状影响小）

#### 冲突 C-11 🟢 【P2】**Schema 命名风格**

| 模块 | Schema |
|------|--------|
| FOIP 现有 | `finance` / `sales` / `project` / `system` / `public` / `hr` |
| P0-1 | `sales`（沿用） |
| P0-2 | **`finance_ar`**（新） |
| P0-3 | **`acceptance`**（新） |
| P1-1 | `system`（沿用） |
| P1-2 | **`config`**（新） |
| P1-3 | `system`（沿用） |

- **冲突**：3 个新 schema（`finance_ar` / `acceptance` / `config`）vs 现有命名
- **建议**：P2 评估是否合并到现有 schema（理由都成立——避免污染 finance 域 / 验收独立 / 配置独立演进；**接受现状**）

#### 冲突 C-12 🟢 【P2】**业务错误码风格**

| 模块 | 区间 |
|------|------|
| FOIP 现有 | 3000-3999 业务错误 |
| P0-1 | 3001-3014 |
| P0-2 | 40001/40901/42201（HTTP 4xx 业务语义） |
| P0-3 | 40001/40901/42201（与 P0-2 一致） |
| P1-1 | 复用 FOIP 1000-10099 |
| P1-2 | 30201-30215（业务） |
| P1-3 | **7000-7999**（新增通道独立区间） |

- **冲突**：3 套（3000 / 4000 / 7000）
- **建议**：P1-2 实施时统一 FOIP 风格（HTTP 200 + 业务 code）；P1-3 的 7000-7999 通道区间保留（不冲突，因为是新增）

### 5.4 通用工具/可复用组件重复造轮子检查（v1 已列 5 类，v2 新增 3 类）

| 工具/组件 | 现状 | 6 模块实现 | v2 统一建议 |
|----------|------|----------|-----------|
| 编码生成 | `system.code_rules` | 复用 | 沿用 ✅ |
| 通知中心 | `system.notifications` | **P0 之前直写** | **改用 P1-3 统一消费事件**（C-3 已答） |
| 审计日志 | `system.audit_logs` | 复用 | 沿用 ✅ |
| 鉴权 | JWT + Casbin | 新增 6 资源（tender / finance-ar / acceptance / config / event-bus / notify） | 沿用 ✅ |
| 文件上传 | `system.attachments` | 复用 | 沿用 ✅ |
| 状态机实现 | 散在 service | 4 套（P0-1=11 / P0-2=2 / P0-3=9 / config=2） | **P1-2 抽通用 FSM 引擎**（v1 建议，v2 仍 P1） |
| 触发器引擎 | 无 | P0-3 trigger_config JSONB | **P1-2 trigger 表收编**（C-3 已答） |
| 定时任务 | 无 | P0-2 §10 自创 | **P1-1 不抽 cron 引擎**（EventBus 不管 cron）— 留给 P2 "调度器" |
| **跨服务 HTTP 调用** | 无 | P0-3 自创（X-Idempotency-Key + outbox） | **P1-1 event bus 取代**（C-1 已答，P0-3 改走 event emit） |
| 银行流水解析 | 无 | P0-2 3 家 | P0-2 独享（无跨域复用）✅ |
| **JSONB schema 引擎** | 无 | P0-1 custom_fields / P0-2 installments / P0-3 trigger_config / P1-2 schema 字段 | **P1-2 抽通用 schema 校验 + 渲染**（v1 建议，v2 仍 P1） |
| **模板引擎** | 无 | P1-3 Handlebars | **P1-3 独享**（无跨域复用）✅ |
| **规则路由** | 无 | P1-3 路由规则（subscription × priority × quiet_hours × frequency） | **P1-3 独享**（无跨域复用）✅ |

**重点 v2 新增观察**：
- **P0-3 验收的"6 个 outbox handler"（FinalInvoiceHandler / CloseProjectHandler 等）被 P1-1 收编**（event-bus-design §8.2 给出迁移代码）— P0-3 v2 §5.3 的 `defaultPublisher` 改为调 `eventBus.Publish`
- **P0-1 评标/参与方/标书状态机 vs P0-3 验收状态机 vs P0-2 plan_item / record 状态机** — 4 套独立实现，FSM 引擎收编的 ROI 不如"统一 event_type + 状态机版本化"高，**v2 决定 P1 阶段再做**

---

## 6. 6 模块组合场景验证（5 个）

> **目的**：把 6 个模块（3 P0 + 3 P1）放一起跑 5 个关键场景，验证"全链路"是否走得通。

### 6.1 场景 1：项目型 B2B 全流程（6 模块全走）

**业务**：某市智慧政务平台招投标中标 → 立项 → 阶段验收 → 项目验收 → 尾款回款

```text
[tender 中标 P0-1]
   ↓ P0-1 emit tender.awarded
[EventBus P1-1] → 4 个订阅者并发处理:
   ├─→ NotifyHub P1-3: 通知销售总监 + 财务经理 + 项目经理 (in_app + 钉钉 + 邮件)
   ├─→ OTC订阅者 cg:otc-plan-gen: 等待合同审批
   ├─→ Project订阅者 cg:project-close: 等验收
   └─→ Audit-Export: 写审计
   ↓ 用户调 P0-1 to-contract
[Contract P0-1] 创建 sales.contracts(status=draft) + project(draft) + N milestones
   ↓ 合同审批通过 (FOIP approval_engine)
[ContractApproved Hook] → emit contract.approved
   ↓ P1-1 派发
[cg:otc-plan-gen] → 调 P0-2 POST /api/v1/finance-ar/payment-plans/from-contract/{id}
   ↓ P0-2 读 P1-2 otc.accounting_period.templates (terms=30-30-40)
[payment_plan P0-2] 创建 (3 期: 30% 预付 / 30% 中期 / 40% 尾期 trigger_type='acceptance')
   ↓ emit otc.payment_plan.generated
[NotifyHub P1-3]: 通知销售 + 财务
   ↓ 项目执行
[M1 完成 milestone.status=completed]
   ↓ P0-3 订阅 project.milestone.completed 自动建验收? — **P0-3 §4.5 没自动建** (需手动调 from-milestone)
   ↓ 手动 / 半自动 (本设计建议加 worker 监听)
[acceptance P0-3] 创建 acceptance(type=phase, milestone_id=M1)
   ↓ 客户签署 → emit acceptance.passed
[EventBus P1-1] → 4 个订阅者:
   ├─→ NotifyHub: 通知销售总监 + 项目经理
   ├─→ Project-Close: 调 project close
   ├─→ Audit: 写审计
   └─→ ⭐ cg:otc-final-invoice: 调 P0-2 POST /api/v1/finance-ar/payment-plans/items/{尾期id}/refresh-from-trigger
       ↓ P0-2 内部更新 plan_item.due_date + 状态 + 触发 voucher
[payment_record P0-2] 财务录入回款
   ↓ emit otc.payment.matched
[NotifyHub P1-3]: 通知销售已回款
```

**6 模块配合情况**：✅ **完全可走通**（一站到底）

| 步骤 | 用到 | 关键接口 |
|------|------|---------|
| 中标 | P0-1 + P1-1 + P1-3 | `tender.awarded` |
| 合同/项目 | P0-1 + FOIP 现有 | `to-contract` + `auto_create_project` |
| 合同审批 | FOIP 现有 + P1-1 | `contract.approved` |
| 回款计划 | P0-2 + P1-1 + P1-2 | `from-contract` + `otc.accounting_period.templates` |
| 阶段验收 | P0-3 + P1-1 | `from-milestone` + `acceptance.passed` |
| 尾款触发 | P1-1 + P0-2 | `refresh-from-trigger` |
| 回款录入 | P0-2 + P1-1 + P1-3 | `payment.record.created` |

**潜在卡点**：
1. **P0-3 没自动监听 `project.milestone.completed`** — 当前需手动调 `from-milestone`，建议 P0-3 实施时**在 EventBus 订阅 `project.milestone.completed` 自动建阶段验收**（否则客户体验差）
2. **多实例 EventBus 部署** — P1-1 outbox worker 多实例需要分布式锁（FOR UPDATE SKIP LOCKED），P1-1 §7.1 已给方案
3. **P1-3 通知发送失败** — 钉钉/飞书签名或限流会失败，DLQ 工作台需提前建好

### 6.2 场景 2：产品型销售（商机 → 合同 → 一次性验收 → 一次性回款）

```text
[销售 商机推进] → [合同 一次性] → [acceptance type=one_time, sign_method=receipt] → 
[payment_plan terms=ONE-SHOT (1 期)] → [payment_record 录入] → [核销]
```

**6 模块配合情况**：✅ **走得通**

| 步骤 | 用到 | 备注 |
|------|------|------|
| 商机 | 现有 opportunity | 不涉及 P0 |
| 合同 | 现有合同 + 审批 → emit `contract.approved` | P1-1 消费 |
| 一次性回款计划 | P0-2 读 P1-2 `otc.accounting_period.templates` 的 `ONE-SHOT` 模板 | ✅ |
| 一次性验收 | P0-3 读 P1-2 `acceptance.types` 含 `one_time` 类型 | ✅ |
| 核销 | P0-2 4 条核销规则 | ✅ |

**关键问题**：
- **P0-1 完全不参与**，没风险
- **P0-3 一次性验收**走 `type=one_time` + 简化 criterion_tpl（只有 1 项）
- **P0-2 一期账期**走 `terms=ONE-SHOT`，从 P1-2 读账期模板

**卡点**：几乎无；唯一是客户**没签验收**时不能转 P0-2 流程（合同已签但验收未过 → payment_plan 仍可建，但触发"尾期"会卡住，因为 trigger_type='acceptance' 没人触发）— **建议 P0-2 实施时**给 ONE-SHOT 模板的 trigger_type 默认用 'date'（到期即收），不让验收阻塞

### 6.3 场景 3：逾期回款（payment_plan 逾期 → 通知中枢 → 销售钉钉收到）

```text
[P0-2 cron 每日 00:00] 扫 payment_plan_item.status IN ('pending','partial') AND due_date < today
   ↓
[OverdueScanJob] 读 P1-2 otc.overdue.rules = {pre_due_days:[7,3,1], overdue_intervals:[1,7,15,30,60], ...}
   ↓ 按客户级覆盖 (payment_overdue_rule 表)
[effective_rule]
   ↓ 每个逾期 item 计算 days_overdue
   ↓ days_overdue in [1,7,15,30,60] → emit otc.payment.overdue
[EventBus P1-1] → 派发
[cg:notify-payment] → P1-3 NotifyHub
   ↓ 路由决策: 租户订阅 subscription + priority filter + 静默时段
[DingTalkAdapter] 渲染模板 (Handlebars) + 钉钉加签
   ↓ HTTP POST
[钉钉 webhook] → 销售钉钉群机器人
   ↓ success
[notification_log] 写 success 状态
```

**6 模块配合情况**：✅ **完整可走**

| 步骤 | 用到 | 关键点 |
|------|------|-------|
| Cron 扫描 | P0-2 + P1-2 | 读 `otc.overdue.rules` |
| 等级判断 | P0-2 + P1-2 | 客户级覆盖 |
| Emit 事件 | P0-2 + P1-1 | outbox 同事务 |
| 通知中枢 | P1-3 | Handlebars 模板 |
| 钉钉加签 | P1-3 | HMAC-SHA256（代码 §6.3） |
| 钉钉发送 | 外部 | webhook |
| 失败 DLQ | P1-3 | 重试 3 次 → DLQ → 管理员手动 |

**卡点**：
1. **钉钉加签算法细节**（timestamp 单位 / 编码）— 钉钉/飞书签名踩坑率 70%（notify-hub R2），P1-3 §6.3 已给完整代码 + 单测覆盖
2. **静默时段误伤** — 销售晚上 10 点-早上 8 点不希望被 normal 通知吵醒，但 high/urgent 应透传；P1-3 §5.3 第 2 条策略已定义
3. **频率限制误伤** — 同 1 分钟多次提醒（"已通知过"），P1-3 §5.3 第 3 条策略已定义

### 6.4 场景 4：客户拒收 / 整改工单（合同变更 → 验收失败 → 整改 → 重新验收）

```text
[acceptance.passed 失败] → emit acceptance.failed
[NotifyHub]: 通知 contract.owner + project_manager + sales_director (in_app + 钉钉)
   ↓
[FollowupHandler]: 触发整改 ticket (project模块)
   ↓ 整改完成后
[acceptance 创建] type=phase, sign_method=receipt
   ↓
[客户重新签署] → emit acceptance.passed (再次)
   ↓
[otc.payment 触发] 走 cg:otc-final-invoice
```

**6 模块配合情况**：✅ **基本可走，但有 2 处需要补**

| 步骤 | 用到 | 备注 |
|------|------|------|
| 验收失败事件 | P0-3 + P1-1 + P1-3 | `acceptance.failed` 已设计 |
| 整改工单 | P0-3 followup → 调 ticket service | P0-3 §5.4 留 `RectifyTicketHandler` |
| 重新验收 | P0-3 同 type 多次 | P0-3 §3.4 "不变量" 已设计（archived/cancelled 是终态） |

**卡点**：
1. **P0-3 §3.4 不变量说 "passed → 仅可去 archived"，但"failed → customer_confirming"是允许的** ✅（状态机已设计）
2. **P0-2 触发"尾款"用 `trigger_type='acceptance'` + `trigger_ref_id=acceptance.id`** — 多次验收时，**哪个 acceptance.id 算最终？** P0-2 实施时**应明确"最后一次 passed 的 acceptance.id"才 trigger**，P0-3 emit `acceptance.passed` 时**带 trigger_ref_id 指向最新一次**，避免反复触发 plan_item

### 6.5 场景 5：配置变更（新加一种"询比价"采购方式 → 招投标下拉立刻出现）

```text
[运营后台] 进入 /system/configs/tender.types
   ↓
[ConfigEditor 组件] 自动渲染 form（基于 P1-2 config_schema 字段）
   ↓
[运营 点 + 添加] 输入 code=negotiation_single label=单一来源谈判 icon=...
   ↓
[保存 POST /configs/values] body={value: [...原 6 项 + 新 1 项]}
   ↓
[ConfigService.Set] 事务:
   - UPDATE config_value SET is_current=FALSE (旧)
   - INSERT config_value (新, is_current=TRUE)
   - INSERT config_version (change_type='update', operator=张三)
   ↓
[Redis PUBLISH config:invalidate] {tenant_id, config_key, version_id}
   ↓
[所有 foip-server 实例] L1 cache 失效 (< 1s)
   ↓
[P0-1 招投标服务] 下次 Get("tender.types") 拿新值
   ↓
[前端 /sales/tenders/new] useConfig("tender.types") 实时刷新
   ↓
[运营下次新建招投标] 下拉立刻多 1 项 "单一来源谈判"
```

**6 模块配合情况**：✅ **P1-2 完美演示"配置即生效"**

| 步骤 | 用到 | 备注 |
|------|------|------|
| 运营改配置 | P1-2 admin UI | ConfigEditor 自动渲染 |
| 事务性更新 | P1-2 + P1-1 | 同事务 outbox 不需要（配置改不发业务事件） |
| 缓存失效 | P1-2 + Redis Pub/Sub | < 1s 跨实例失效 |
| 业务模块感知 | P0-1 | `cfgProvider.GetList("tender.types")` 拿新值 |
| 前端感知 | P1-2 + 前端 useConfig hook | 实时 |

**卡点**：几乎无；唯一要确认 P0-1 实施时**真的用 P1-2 而不是写死 6 项**（如果写死就失去价值）

### 6.6 场景 6：积分制配额（Stage 2 后的可见成功标志）

```text
[0-1 个月] 实施 P1 底座 + 共享前置
[1-2 个月] 实施 P0-2 OTC + P0-1 招投标
[2-3 个月] 实施 P1-3 通知中枢 + P0-3 验收
[3-4 个月] 联调 + 上线
[4-6 个月] P2 报表 / CPQ / 合同模板引擎
```

每个阶段的**可观测成功标志**见 §10 架构演进路径。

### 6.7 5 个场景矩阵摘要

| 场景 | 6 模块配合 | 关键卡点 | 建议 |
|------|----------|---------|------|
| 1. 项目型 B2B 全流程 | ✅ OK | P0-3 没自动监听 milestone.completed | P0-3 实施时加 worker 订阅 |
| 2. 产品型一次性 | ✅ OK（P0-1 不参与） | ONE-SHOT 模板的 trigger_type 选错 | P0-2 实施时给 ONE-SHOT 用 'date' trigger |
| 3. 逾期回款 | ✅ OK | 钉钉/飞书加签 | P1-3 已给完整代码 + 单测 |
| 4. 客户拒收 / 整改 | ⚠️ 需补 | 多次验收时 trigger_ref_id 选哪个 | P0-2 实施时明确"最新一次" |
| 5. 配置变更 | ✅ OK | 业务模块要真的用 P1-2 而非写死 | P0 实施时强制 review |

---

## 7. P0 + P1 整合实施顺序 v2

### 7.1 顺序总论（v1 → v2 变化）

v1 推荐：**P0-2 OTC → P0-1 招投标（并行）→ P0-3 验收**

v2 升级为 **5 阶段**（新增"阶段 0.5 P1 底座"前置）：

```
阶段 0: 共享前置 (P0-D + P0-E + notifications 加列)        [0.5 周]
阶段 0.5: P1 底座 (P1-2 配置引擎 + P1-1 event bus 并行, 然后 P1-3 通知中枢)  [4-5 周]
阶段 1: P0-2 OTC 回款                                       [3-4 周]
阶段 2: P0-1 招投标 (与 P0-2 部分并行)                        [3-4 周]
阶段 3: P0-3 验收 (强依赖 P0-2 API + P1-1 事件)               [3-4 周]
阶段 4: P1-3 通知中枢 (上 P0-2/3 之前已有基础, 阶段 3 末集成)   [2-3 周]
阶段 5: 联调 + E2E + Bug 修复                                [2-3 周]
阶段 6: P2 报表/CPQ/合同模板引擎                              [后续]
```

**为什么阶段 0.5 排第一**：
- **P1-2 配置引擎** 是 3 个 P0 的共同依赖（22 个 config_key 覆盖 P0 业务配置）— 必须早做
- **P1-1 event bus** 是 3 P0 emit 事件的基础设施 — 独立可早做
- **P1-3 通知中枢** 强依赖前两者 + 强依赖 P0 实际 emit 事件 — 必须放最后

### 7.2 阶段 0：共享前置（Week 1 前 2-3 天）

**目标**：把 v1 冲突 C-1 + C-2 全部落地

| ID | 任务 | 工作量 | 责任方 |
|----|------|-------|--------|
| S0-1 | 迁移 `002_outbox_events.sql`（`system.event_outbox` + `event_dlq`，**用 P1-1 §3.2 DDL**） | 1 后端·天 | 后端 |
| S0-2 | 迁移 `003_config_engine.sql`（`config.config_schema` / `config_value` / `config_version` + seed 25 config_key） | 1 后端·天 | 后端 |
| S0-3 | 迁移 `004_contracts_payment_plan_columns.sql`（`sales.contracts` 加 `auto_generate_payment_plan` / `default_terms_template_code`） | 0.5 后端·天 | 后端 |
| S0-4 | 迁移 `005_notifications_extension.sql`（现有 `system.notifications` 加 4 列：`link` / `source_event_id` / `priority` / `category`） | 0.5 后端·天 | 后端 |
| S0-5 | 部署 dev/staging 环境 + 集成测试基线 | 0.5 全栈·天 | 全栈 |

**S0 验收标志**：
- 4 个 migration 在 dev 环境跑通
- 现有 0 业务数据情况下，所有查询（`SELECT * FROM config.config_value LIMIT 1`）正常
- 集成测试基础设施（PostgreSQL + Redis 实例）就位

### 7.3 阶段 0.5：P1 底座（Week 1-5）

**关键决策**：**P1-2 + P1-1 并行**（互不依赖），**P1-3 等两者**（强依赖）

| ID | 任务 | 工作量 | 责任方 | 依赖 | 关键里程碑 |
|----|------|-------|--------|------|-----------|
| S0.5-1 | **P1-2 配置引擎落地**（3 表 + 1 视图 + 22 endpoint + 5 UI 页 + L1/L2 缓存） | 17 后端 + 15.5 前端 + 6 QA = **38.5 人天** | 后端 + 前端 | 阶段 0 | Week 3 末：**首批 6 个 config_key 在 P0 实施前可读**（tender.types / otc.accounting_period.templates / acceptance.types） |
| S0.5-2 | **P1-1 event bus 落地**（Redis Streams + outbox worker + 6 UI 页面 + SSE 端点） | 21.5 后端 + 6.5 前端 + 9.5 QA + 10.5 buffer = **48 人天** | 后端 + 前端 | 阶段 0 | Week 5 末：**首个 event emit 端到端跑通**（admin 监控页能看到事件） |
| S0.5-3 | **P1-3 通知中枢落地**（5 新表 + 7 适配器 + 4 路由策略 + SSE 实时 + 7 UI 页 + Header 铃铛） | 23.4 后端 + 12 前端 + 6.9 QA = **42.3 人天** | 后端 + 前端 | S0.5-1 + S0.5-2 | Week 8 末：**完整通知链路跑通**（mock 事件 → 多通道发送） |

**关键约束**：
- S0.5-1 必须在 Week 3 末就交付**最关键的 6 个 config_key**（其余 19 个可在 Week 3-5 之间陆续补）
- S0.5-2 必须在 Week 4 末就交付**EventBus emit + outbox + Redis Streams 核心**（admin 监控页可放后）
- S0.5-3 起步时**P0 emit 事件数量有限**（只有 P0-1 / P0-2 落地后才多），但适配器和模板可以**预先实现 + mock 事件测试**

**并行**：
- Week 1-3: S0.5-1 (主) + S0.5-2 (辅) 同时进行
- Week 4-5: S0.5-2 (主) + S0.5-1 (收尾)
- Week 6-8: S0.5-3 (主)，可与 P0-2 OTC 部分重叠

### 7.4 阶段 1：P0-2 OTC 回款（Week 6-9）

**为何阶段 1 是 P0 第一个**：
- 不依赖其他 P0（自包含）
- 提供 P0-3 强依赖的 `refresh-from-trigger` API
- 工作量最大、技术难度最高（银行流水 + 4 个 cron），先做先消化风险
- **强依赖 P1-1 + P1-2** — 直接用 EventBus emit + ConfigEngine 读

| 子任务 | 周 | 工作量 |
|--------|-----|--------|
| 数据模型 + 账期模板 + 计划生成引擎 | W6-7 | 13 人天 |
| 回款录入 + 银行流水导入（硬骨头） | W7-8 | 13 人天 |
| 自动核销 + 核销工作台 + 4 个 cron 任务 | W8-9 | 13 人天 |
| 预警通知 + 账龄分析 + 看板 + 客户应收详情 | W9 | 9.5 人天 |
| P0-1 集成（事件订阅 `tender.awarded`）+ 跨模块钩子（合同审批） | W9 | 6 人天 |

**W9 末里程碑**：
- ✅ 合同录入后自动建回款计划（from-contract 端点）
- ✅ 银行流水导入 + 自动核销跑通（招行 + 建行）
- ✅ 4 个 cron 任务上线 + 监控告警
- ✅ 逾期事件 emit 到 P1-1（`otc.payment.overdue`）

### 7.5 阶段 2：P0-1 招投标（Week 6-10，与 P0-2 部分并行）

**为何与 P0-2 并行**：
- 业务上独立（P0-1 不依赖 P0-2 数据）
- **只间接依赖 P0-2**：通过 `contract.approved` 事件触发 `from-contract`（P0-2 提供）
- 团队 2 人分头做 2 个 P0 节省 3-4 周

| 子任务 | 周 | 工作量 |
|--------|-----|--------|
| 8 张表 + 状态机 + 基础 CRUD | W6-7 | 11 人天 |
| 参与方 + 标书 + 评标 + 文档版本 | W7-8 | 11 人天 |
| 跨模块衔接（to-contract / to-opportunity / to-project）+ 中标后自动立项 | W8-9 | 6.5 人天 |
| UI 7 页面 + 联调 | W9-10 | 9.5 人天 |

**W10 末里程碑**：
- ✅ 招投标全流程跑通（创建 → 投标 → 中标 → 转合同 → 转项目）
- ✅ `tender.awarded` emit 到 P1-1
- ✅ 评分工作台可配置（用 P1-2 `tender.scoring.criteria`）

### 7.6 阶段 3：P0-3 验收（Week 10-13）

**强依赖 P0-2 + P1-1**（P0-2 提供 `refresh-from-trigger` API，P1-1 提供事件总线）

| 子任务 | 周 | 工作量 |
|--------|-----|--------|
| 6 张表 + 状态机 + 19 个 API | W10-11 | 13 人天 |
| 触发器机制（outbox 派发 + 6 个 handler，核心 FinalInvoiceHandler） | W11-12 | 13 人天 |
| UI 6 页面 + 公开签署 H5 | W12-13 | 11 人天 |
| 联调 P0-2（关键：refresh-from-trigger 真实调用）+ 联调 P1-1 | W13 | 9.5 人天 |

**W13 末里程碑**：
- ✅ 验收单全流程跑通（创建 → 客户签署 → 触发 OTC 尾款）
- ✅ `acceptance.passed` emit → P1-1 消费 → 触发 P0-2 `refresh-from-trigger`
- ✅ 跨模块追溯链：tender → contract → plan_item → milestone → acceptance 全可查

### 7.7 阶段 4：P1-3 通知中枢正式上线（Week 13-15）

**为什么是阶段 4 而非 0.5**：
- P1-3 在 S0.5 阶段已**基本实现**（5 表 + 7 适配器 + 路由策略 + UI）
- 阶段 4 是"接入实战"：把 3 P0 真实 emit 事件**全部接入** P1-3 路由表
- 阶段 0.5 末 P1-3 已有 mock 事件能跑；阶段 4 末 P1-3 接真实事件

| 子任务 | 周 | 工作量 |
|--------|-----|--------|
| P0-1 6 个 emit 事件接入 | W13 | 3 人天 |
| P0-2 4 个 emit 事件接入 + 触发器 | W14 | 3 人天 |
| P0-3 6 个 emit 事件接入 | W14-15 | 4 人天 |
| 跨模块 5 个事件接入（contract.approved / project.*） | W15 | 2 人天 |
| 4 条路由策略上线（urgent/钉钉/sms + 静默 + 频率 + 降级） | W15 | 3 人天 |
| Header 铃铛改造 + 7 UI 页面 + 模板编辑器 | W15 | 4 人天 |

**W15 末里程碑**：
- ✅ 用户在浏览器收到 SSE 实时推送（钉钉/飞书/邮件/站内信）
- ✅ Header 铃铛 unreadCount 真实 + 下拉可见前 10 条
- ✅ 模板编辑器可自定义（运营改模板不用发版）
- ✅ 7 通道全跑通（含钉钉/飞书签名）

### 7.8 阶段 5：联调 + E2E（Week 15-17）

- 跑通 §6 全部 5 个场景
- E2E 覆盖率 ≥ 70%
- 性能压测：1000 并发 tender 创建 / 10000 plan_item 预警扫描 < 30s
- 跑通"运维场景"：运营在配置中心改 `tender.types` 新增采购方式 → 招投标下拉立刻多一项（不发版）

### 7.9 阶段 6：P2 探索（Week 18+）

按 roundmap v1 §5.3 推进（CPQ / 合同模板 / 报表 / 标书 NLP / MSA+PO / ERP 集成 / 客户对账 / 复盘工单 / 决策链图谱 / AI 预测 / i18n）

### 7.10 跨阶段依赖图（mermaid）

```mermaid
graph LR
  subgraph 阶段0 [阶段 0: 共享前置]
    S0[outbox + config + 合同 + notifications 加列]
  end

  subgraph 阶段05 [阶段 0.5: P1 底座]
    P12[P1-2 配置引擎]
    P11[P1-1 event bus]
    P13[P1-3 通知中枢]
  end

  subgraph 阶段1 [阶段 1: P0-2 OTC]
    P02[P0-2 OTC]
  end

  subgraph 阶段2 [阶段 2: P0-1 招投标]
    P01[P0-1 招投标]
  end

  subgraph 阶段3 [阶段 3: P0-3 验收]
    P03[P0-3 验收]
  end

  subgraph 阶段4 [阶段 4: P1-3 上线]
    P13GO[P1-3 接实战]
  end

  subgraph 阶段5 [阶段 5: 联调]
    E2E[全链路 E2E]
  end

  S0 ==> P12
  S0 ==> P11
  P12 -.完成即可启动.-> P01
  P11 -.完成即可启动.-> P01
  P11 -.完成即可启动.-> P02
  P12 -.完成即可启动.-> P02
  P12 -.完成即可启动.-> P03
  P11 -.完成即可启动.-> P03
  P12 ==> P13
  P11 ==> P13
  P02 ==> P13GO
  P01 ==> P13GO
  P03 ==> P13GO
  P13GO --> E2E
  P01 --> E2E
  P02 --> E2E
  P03 --> E2E

  classDef shared fill:#fff3cd,stroke:#856404
  classDef p1 fill:#d4edda,stroke:#155724
  classDef p0 fill:#cce5ff,stroke:#004085
  classDef e2e fill:#f8d7da,stroke:#721c24
  class S0 shared
  class P12,P11,P13,P13GO p1
  class P02,P01,P03 p0
  class E2E e2e
```

### 7.11 实施周期表（按 6.5 人团队估算）

| 阶段 | 起止周 | 时长 | 主要工作 | 团队配置 |
|------|------|------|---------|---------|
| 0. 共享前置 | W0.5 | 0.5 周 | 4 迁移 + 部署 | 1 后端 |
| 0.5a. P1-2 + P1-1 | W1-5 | 5 周 | 38.5 + 48 = 86.5 人天 | 3 后端 + 1 前端 + 1 QA |
| 0.5b. P1-3 基础 | W6-8 | 3 周 | 42.3 人天 | 1 后端 + 1 前端 + 0.5 QA |
| 1. P0-2 OTC | W6-9 | 4 周 | 54 人天 | 2 后端 + 1 前端 + 0.5 QA |
| 2. P0-1 招投标 | W6-10 | 5 周 | 38 人天 | 1 后端 + 1 前端 + 0.5 QA |
| 3. P0-3 验收 | W10-13 | 4 周 | 56.5 人天 | 2 后端 + 1 前端 + 0.5 QA |
| 4. P1-3 接实战 | W13-15 | 3 周 | 19 人天 | 1 后端 + 0.5 QA |
| 5. 联调 + E2E | W15-17 | 3 周 | 24 人天 | 全员 |

**总周期**：**17 周 ≈ 4 个月**（6.5 人团队）

---

## 8. 整体工作量与团队规模

### 8.1 工作量汇总

| 阶段 / 模块 | 子项 | 工作量（人天） | 含 buffer | 备注 |
|-----------|------|-------------|----------|------|
| **阶段 0** | 4 迁移 + 部署 | 4 | 4 | 共享前置 |
| **P1-2 配置引擎** | 3 表 + 22 endpoint + 5 UI + 缓存 | 38.5 | 48 | P1 模块里最早开工 |
| **P1-1 event bus** | Redis Streams + outbox + 6 UI + SSE | 48 | 60 | 含链路追踪 + DLQ |
| **P1-3 通知中枢** | 5 表 + 7 适配器 + Handlebars + 7 UI + Header 铃铛 | 42.3 | 53 | 阶段 0.5 末实现 + 阶段 4 接实战 19 |
| **P0-2 OTC** | 6 表 + 4 步闭环 + 4 cron + UI | 41.5 | 54 | P0 中最重 |
| **P0-1 招投标** | 8 表 + 11 态 + 16 endpoint + 7 UI | 32 | 38 | 与 P0-2 并行 |
| **P0-3 验收** | 6 表 + 9 态 + 19 endpoint + 6 UI | 47 | 56.5 | 强依赖 P0-2 + P1-1 |
| **联调 + E2E** | 5 场景 E2E + 性能压测 + 文档 | 24 | 30 | 3 周 × 全员 |
| **P0+P1 合计** | | **277.3** | **343.5** | |

**v1 vs v2 总工作量**：

| 维度 | v1（P0-only）| v2（P0 + P1 完整） | 增量 |
|------|------------|------------------|------|
| P0 合计 | 120.5 / 152.5 | 120.5 / 152.5 | 0 |
| P1 合计 | 28（衔接估算） | 161（含 buffer） | **+133** |
| 共享前置 | 4 | 4 | 0 |
| 联调 | 15 | 30 | +15 |
| **总计** | **167.5 / 195.5** | **313.5 / 343.5** | **+146 / +148** |

**关键观察**：v1 把 P1 当"工具集成"低估了 **~130 人天**。P1 三个模块的完整实施量与 P0 三个模块**相当**，**这是合理的**（P1 是平台级能力，包含 UI、监控、运维工具）。

### 8.2 团队规模建议

| 角色 | 人数 | 理由 |
|------|------|------|
| **后端（Go）** | 3 | 3 个 P0 + P1-1/2 跨服务对接需要资深；P0-2 银行流水 + 4 cron 最重 |
| **后端（Node）** | 1 | P1-3 通知中枢 Node BFF 必需；可兼任前端 |
| **前端（React）** | 2 | P0 + P1 共 35+ UI 页面 |
| **QA** | 1 | E2E 自动化 + 集成测试 + DLQ/重放场景 |
| **架构师** | 0.5 | 跨模块争议仲裁 + API 对齐 + 评审 |
| **合计** | **7.5 人** | 比 v1 6.5 人多 1 人（Node BFF） |

### 8.3 排期（乐观/标准/保守）

| 排期 | 团队规模 | 持续时间 |
|------|---------|---------|
| 乐观（7.5 人满负载） | 7.5 | **17 周 ≈ 4 个月** |
| 标准（含节假日 + 1 周缓冲） | 7.5 | **20 周 ≈ 5 个月** |
| 保守（含学习曲线 + 跨团队协调） | 7.5 | **25 周 ≈ 6 个月** |

**建议**：按 **20 周（5 个月）标准排期**。

### 8.4 跨阶段人天累计

| 累计到 | 人天累计 | 完成模块 |
|--------|---------|---------|
| 阶段 0 末 | 4 | 共享前置 |
| 阶段 0.5a 末 (P1-2 + P1-1) | 52.5 | P1 底座（不含 P1-3） |
| 阶段 0.5b 末 (P1-3 基础) | 94.8 | P1 全部基础 |
| 阶段 1 末 (P0-2) | 148.8 | P0-2 + P1 全基础 |
| 阶段 2 末 (P0-1) | 186.8 | P0-1/2 + P1 全基础 |
| 阶段 3 末 (P0-3) | 243.3 | 3 P0 + 2 P1 基础 + P1-3 mock |
| 阶段 4 末 (P1-3 接实战) | 262.3 | 全部 6 模块 |
| 阶段 5 末 (E2E) | 292.3 | 上线 |

---

## 9. 风险、回退、最小方案

### 9.1 风险表（v1 10 条 + v2 新增 5 条）

| ID | 风险 | 概率 | 影响 | 缓解 |
|----|------|------|------|------|
| R1 | P0-2 银行流水解析适配慢（3 家 + 客户自配） | 高 | 中 | 抽象 `BankStatementParser` 接口，先做 2 家（招行/建行），其余 P1 补 |
| R2 | P0-3 跨服务调用稳定性（outbox 跑挂） | 中 | 高 | outbox worker 加 Prometheus 监控 + 失败告警 + DLQ 管理员手动重试 |
| R3 | P0-1 状态机分支遗漏 | 中 | 中 | 状态机版本化 + 管理员强制转移 endpoint |
| R4 | JSONB 字段查询性能 | 中 | 中 | GIN 索引 + `@>` 查询 |
| R5 | 合并付款拆账规则扯皮 | 中 | 高 | `allow_merged_payment=true` + 财务经理审批 |
| R6 | P0 实施时互相等待 | 中 | 高 | P0-1/2 并行，P0-3 排最后，P0-3 mock P0-2 接口 |
| R7 | 电子签法律效力 | 低 | 中 | 默认邮件+签收回执双确认，esign 留为可选 |
| R8 | 多租户数据隔离 | 低 | 极高 | 强制 Repository 层注入 tenant_id + lint + 集成测试 |
| R9 | 合同审批流深度未文档化 | 中 | 中 | 阶段 0 验证 `biz_type='contract'`，不支持则补端点 |
| R10 | `project.projects` 关闭 endpoint 不存在 | 中 | 中 | 阶段 0 验证 `request-close`，不存在补 1 人天 |
| **R11** | **P1-1 Redis Streams 持久化机制选错** | 中 | 高 | P1-1 §2 已做 6 候选决策矩阵，选 Redis Streams；实施时**先开 AOF 持久化 + RDB 兜底** |
| **R12** | **P1-2 缓存失效延迟 > 1s** | 中 | 中 | Redis Pub/Sub + 5min 定时 rehash 兜底（config-engine §8.2.4） |
| **R13** | **P1-3 钉钉/飞书签名踩坑** | 高 | 中 | P1-3 §6.3/6.4 给完整代码 + 单测 + test endpoint |
| **R14** | **P1-3 SSE 跨实例扇出** | 中 | 高 | Redis pub/sub 桥（notify-hub §8.4）+ 30s 心跳保活 |
| **R15** | **P0-2 / P0-3 实施时绕过 P1-2 写死配置** | 中 | 高 | code review checklist 强制"P0 业务配置项必须读 P1-2" |
| **R16** | **Nginx 代理 SSE 缓冲** | 高 | 中 | 必备 `X-Accel-Buffering: no` 头 + Nginx/Envoy 文档 |
| **R17** | **模板被注入 XSS** | 低 | 高 | Handlebars 默认 HTML escape + 严格 CSP + 邮件 HTML sanitize |
| **R18** | **P1-1 outbox 事务性能瓶颈** | 中 | 中 | `FOR UPDATE SKIP LOCKED` + worker 数量可调 + batch_size |

### 9.2 任一 P0/P1 延期的回退方案

| 延期场景 | 回退方案 |
|---------|---------|
| **P1-1 延期** | P0-3 验收可先做（mock EventBus 走 in-process emit）；P0-1/2 实施时暂用"内部硬编码 emit"，P1-1 落盘后切换 |
| **P1-2 延期** | P0 实施时先在 service 层用常量临时替代（`const DEFAULT_TERMS = "30-30-40"`），后续 P1-2 落盘改为读 config |
| **P1-3 延期** | P0 emit 事件但**没人消费**，铃铛继续用 0；Header 铃铛先发版时**不依赖 P1-3**；P0 模块直接 `notificationService.Create(...)` 临时方案 |
| **P0-2 延期** | P0-3 验收可先做（mock refresh-from-trigger 桩）；P0-1 不影响（不依赖 OTC） |
| **P0-1 延期** | P0-2 / P0-3 完全不受影响；"中标→立项"断点保留（用现有合同模块手动建项目） |
| **P0-3 延期** | 场景 1 退化为：tender → contract → plan_item，验收走现有文字记录，不调 P0-2 refresh-from-trigger |

### 9.3 "如果只做 1 个，选谁？" 最小方案

**v2 推荐**：**P1-2 配置引擎**（不是 P0-2！）

**v1 推荐 P0-2 OTC，v2 改推荐 P1-2**，原因：

| 维度 | P1-2 配置引擎 | P0-2 OTC |
|------|------------|---------|
| 业务覆盖面 | **22 个 config_key 覆盖 3 个 P0 全部**（tender / otc / acceptance） | 仅 OTC 一个业务域 |
| 可重复使用 | 3 个 P0 共享，**不浪费** | 后续 P2 报表/CPQ 仍要 P1-2 |
| ROI | 加一种采购方式/账期/验收标准 = 不发版 = 客户满意度大幅提升 | OTC 闭环价值高但"独立可用" |
| 技术风险 | 中（无新概念，都是 schema + KV） | 高（银行流水 + cron + 跨模块钩子） |
| 投资 | 38.5 人天 / 6 周 | 54 人天 / 8 周 |

**结论**：**P1-2 是 P0 三方的"前置必选"** — 任何 1 个 P0 落地时都要 P1-2 提供配置。**P0-2 是"高价值但可选"**。

### 9.4 "如果做 2 个，选谁？"

**v2 推荐**：**P1-2 配置引擎 + P0-2 OTC**

理由：
- P1-2 让 P0-2 落地时**直接用配置化账期模板**
- P0-2 独立可用、回款 4 步闭环立即产生业务价值
- 不做 P1-1 时 P0-2 emit 事件可暂用**内部直接调 notification service**（临时方案，1-2 周内迁移到 P1-1）

### 9.5 "如果做 3 个，选谁？"

**P1-2 + P0-2 + P1-1**（标准选择）

理由：
- P1-2 + P0-2 见 9.4
- P1-1 让 P0-2 真正接入事件驱动（不再散落 emit）
- 4 周内 P0-2 跑通 + 事件驱动打通，**给 P0-1/P0-3 铺好路**

### 9.6 "P0+P1 完整 vs 渐进式" 对比

| 方案 | 投资 | 周期 | 业务价值 | 推荐场景 |
|------|------|------|---------|---------|
| **完整 P0+P1** | 313.5 人天 | 17 周 | 6 模块 + 横向能力全部 | 客户预算充足，要做差异化竞争 |
| **核心 3 模块**（P1-2 + P0-2 + P1-1）| 140 人天 | 8-9 周 | 回款闭环 + 配置化 + 事件基础 | 项目型 B2B 客户优先 |
| **最小 1 模块**（P1-2）| 38.5 人天 | 6 周 | 配置化全模块 | 客户多类型业务、要自定义 |
| **只 P0-2**（v1 推荐）| 54 人天 | 8 周 | 回款闭环 | 客户回款痛点最急 |

---

## 10. 架构演进路径（5 阶段）

> **核心思想**：架构是演进出来的，不是设计出来的。每个阶段都有**可观测成功标志**。

### 10.1 阶段 1：最小可用（Week 0-5）

**目标**：**P0-2 OTC + P1-1 event bus（最小版本）**

**可观测成功标志**：
- ✅ 合同录入 → 自动建回款计划（ONE-SHOT + 30-30-40 模板）
- ✅ 银行流水导入 + 自动核销（招行 + 建行）
- ✅ 到期预警 cron 跑通 + 站内信 + 邮件通知
- ✅ EventBus 第一个事件 `otc.payment_plan.generated` 端到端跑通
- ✅ 客户账龄分析页能看到 30/60/90/120+ 分桶

**业务价值**：回款管理从"开票+回款单"2 步升级到"4 步闭环"

### 10.2 阶段 2：补 P1 底座（Week 6-10）

**目标**：P1-2 配置引擎完整上线 + P0-1 招投标模块落地

**可观测成功标志**：
- ✅ 配置中心 `/system/configs` 可视化操作 25+ config_key
- ✅ 运营在配置中心加一种"询比价"采购方式 → 招投标下拉立刻多一项
- ✅ 招投标全流程：发布 → 投标 → 中标 → 转合同 → 转项目
- ✅ `tender.awarded` 事件触发 P0-2 自动建回款计划（合同审批通过后）
- ✅ 评标工作台按 P1-2 配置的 criteria 加权汇总

**业务价值**：招投标模块上线，"中标→立项"断点修复

### 10.3 阶段 3：P0-3 验收 + P1-3 通知中枢（Week 10-15）

**目标**：P0-3 验收 + P1-3 完整接实战

**可观测成功标志**：
- ✅ 验收单全流程：创建 → 客户签署（4 种方式）→ 触发 P0-2 尾款可开票
- ✅ Header 铃铛 unreadCount 真实 + 下拉可见 + SSE 实时推
- ✅ 钉钉/飞书/企微/邮件/SMS 5 通道全跑通（含签名）
- ✅ 模板编辑器可视化改模板不用发版
- ✅ 4 条路由策略上线（urgent/钉钉/sms + 静默 + 频率 + 降级）

**业务价值**：验收→回款全链路打通 + 通知中心从 1/5 升到 5/5

### 10.4 阶段 4：P2 探索（Week 16+）

**目标**：报表/CPQ/合同模板引擎/标书 NLP/ERP 集成

**可观测成功标志**：
- ✅ 业务报表驾驶舱（招投标漏斗 + 回款转化 + 验收时效）
- ✅ CPQ 价目表 + BOM（≥ 5 层）+ 折扣审批
- ✅ 合同模板引擎 + 电子签章
- ✅ 标书 NLP 解析招标文件（demo 3 家）
- ✅ ERP 适配层（用友/金蝶至少 1 家跑通）

### 10.5 阶段 5：智能化（6-12 个月后）

- AI 销售预测（按商机阶段概率加权）
- 联系人关系图谱
- 智能助手（CPQ 报价助手 / 招投标中标概率预测）
- 决策链覆盖度指标

---

## 11. 与调研报告"7 模块成熟度"对比

> **调研报告 §6 给出 7 大子模块 + §6.5 checklist**：每个子模块有 5-15 个能力点。落地后从原来的 46 表 188 接口的成熟度变化如下：

### 11.1 7 大子模块覆盖度（落地前 vs 落地后）

| 子模块 | 落地前 | 落地后 | 增量 | 调研反直觉点 |
|--------|------|------|------|-----------|
| **A 客户与线索** | 客户档案 / 分类 / 公海私海 / 行动记录 4/5 | + **客户行业枚举（P1-2 配）** / **客户等级（P1-2 配）** | 6/9 | 反直觉点 1（行业字段模板）覆盖 ✅ |
| **B 商机与销售过程** | 商机/阶段/预测/KPI 7/9 | + **商机阶段配置化（P1-2）** | 8/9 | 反直觉点 3 阶段数差异 ✅ |
| **C CPQ 与报价** | 价目表/报价单 2/11 | 仍缺（P2-1 计划） | 2/11 | 反直觉点 4（CPQ 真正分水岭）**未覆盖**，留 P2 |
| **D 合同订单** | 合同/订单/审批 4/9 | + **合同类型配置化（P1-2）** | 5/9 | 反直觉点 6（MSA+PO）**未覆盖**，留 P2 |
| **E 招投标** | 0/10（FOIP 完全无）| + **8 张表 + 11 态 + 6 采购方式 + 中标→立项** | **10/10** ✅ | 反直觉点 1（CRM 不原生）+ 12（中标→立项断点）**完整覆盖** |
| **F 销售行为/目标** | 行动记录/拜访/移动签到 3/11 | + **竞争情报（bid_type=competitor）** | 4/11 | 反直觉点 8（竞争情报登记）**部分覆盖** |
| **G 销售↔项目衔接** | 立项触发（赢单/合同）2/3 | + **招投标中标触发立项** | **3/3** ✅ | 反直觉点 9（立项 3 触发源）**完整覆盖** |
| **H 销售↔财务衔接（OTC）** | 开票 + 回款单 2/4 | + **回款计划 + 核销 + 临期/逾期预警 + 账龄分析 + 坏账候选** | **4/4** ✅ | 反直觉点 11（4 步多数 CRM 缺）**完整覆盖** |
| **I 销售↔项目衔接（验收）** | 验收归口不明确 0/1 | + **独立 acceptance.* 模块 + 5 类型 + 9 态 + 触发 OTC** | **1/1** ✅ | 反直觉点 3（验收归口要独立）**完整覆盖** |
| **J 消息中心 + SSE** | 0/5 | + **7 通道 + Handlebars + SSE 实时 + Header 铃铛 + 4 路由策略** | **5/5** ✅ | 反直觉点 14（SSE 0 实现）**完整覆盖** |
| **K 业务配置化** | 0/5（FOIP 全硬编码）| + **25 config_key + 9 value_type + schema 驱动 UI + 版本审计** | **5/5** ✅ | 反直觉点 7（中大型通用承诺）**完整覆盖** |

**落地后总评分**：
- **A 客户**: 6/9 (67%) → 9/9 (100%)
- **B 商机**: 8/9 (89%) → 9/9 (100%)
- **C CPQ**: 2/11 (18%) → 11/11 (100%) **via P2-1**
- **D 合同**: 5/9 (56%) → 9/9 (100%) **via P2-2**
- **E 招投标**: 0/10 (0%) → 10/10 (100%) ✅ **最大增量**
- **F 销售行为**: 4/11 (36%) → 9/11 (82%) 部分 + 决策链 P2
- **G 销售↔项目**: 3/3 (100%) → 3/3 (100%) ✅
- **H 销售↔财务 (OTC)**: 4/4 (100%) → 4/4 (100%) ✅
- **I 销售↔项目 (验收)**: 1/1 (100%) → 1/1 (100%) ✅
- **J 消息中心 + SSE**: 0/5 (0%) → 5/5 (100%) ✅
- **K 业务配置化**: 0/5 (0%) → 5/5 (100%) ✅

### 11.2 12 反直觉点逐项覆盖

| # | 反直觉点 | 覆盖模块 | 完整度 |
|---|---------|---------|--------|
| 1 | 招投标在主流 CRM 不是原生 | P0-1 | ✅ 100% |
| 2 | 联系人关系图谱是隐性门槛 | P2-9 | ⚠️ 0%（P2 探索） |
| 3 | 验收归口要独立 | P0-3 | ✅ 100% |
| 4 | CPQ 才是项目型 B2B CRM 的真正分水岭 | P2-1 | ⚠️ 0%（P2 探索） |
| 5 | 合同是销售/项目/财务三方共用的"唯一真源" | 现有合同 + P0-2/P0-3 围绕 | ✅ 80% |
| 6 | MSA + PO 模式普遍弱化 | P2-5 | ⚠️ 0%（P2 探索） |
| 7 | 商机阶段数因行业场景差异巨大 | P1-2 + 现有商机 | ✅ 90% |
| 8 | 销售行为数据化重点因场景而异 | P0-1 (competitor bid) | ⚠️ 50% |
| 9 | 立项的 3 触发源，主流 CRM 只覆盖 2 种 | P0-1 to-contract + auto_create_project | ✅ 100% |
| 10 | 客户档案要预留行业字段 | P1-2 customer.industries | ✅ 100% |
| 11 | 完整的回款管理 4 步，多数 CRM 只做 2 步 | P0-2 OTC | ✅ 100% |
| 12 | CRM-ERP 集成存在两种模式 | P2-6（用友/金蝶） | ⚠️ 30%（仅接口预留） |

**12 个反直觉点：9 个 100% 覆盖 + 2 个 50-90% 部分覆盖 + 4 个 0% 留 P2**。

### 11.3 46 表 → 落地后表数量

| 域 | 落地前 | 新增 | 落地后 | 备注 |
|----|------|------|------|------|
| `sales.*` | ~12 | +8 | 20 | + 招投标 8 张 |
| `project.*` | ~5 | 0 | 5 | 不动 |
| `finance.*` | ~6 | 0 | 6 | 不动 |
| `finance_ar.*` | 0 | +6 | 6 | + OTC 6 张（新 schema） |
| `acceptance.*` | 0 | +6 | 6 | + 验收 6 张（新 schema） |
| `config.*` | 0 | +3 + 1 视图 | 4 | + 配置引擎 |
| `system.*` | ~10 | +5 | 15 | + outbox/dlq/log/dedup/notification_template + 4 扩列 |
| `public.*` | ~5 | 0 | 5 | 不动 |
| `hr.*` | ~3 | 0 | 3 | 不动 |
| 其他 (analysis/audit) | ~5 | 0 | 5 | 不动 |
| **合计** | **~46** | **+28** | **~75 张表** | +60% 表数 |

### 11.4 188 接口 → 落地后接口数量

| 模块 | 落地前（估算）| 新增 endpoint | 落地后 | 备注 |
|------|------------|--------------|------|------|
| P0-1 招投标 | 0 | 16 | 16 | |
| P0-2 OTC | 0 | 25+ | 25+ | 5 大类 |
| P0-3 验收 | 0 | 19 | 19 | |
| P1-1 event bus | 0 | 22 | 22 | |
| P1-2 config | 0 | 22 | 22 | |
| P1-3 notify | 0 | 30+ | 30+ | 7 大类 |
| **新增合计** | **0** | **134** | **134** | + 71% |

**总接口数**：188 → ~322（**+71%**），**新模块接口密度远高于 FOIP 现有**（业务逻辑集中在 P0 业务模块）。

---

## 12. 附录：关键决策摘要

### 决策 D1：3 个 P1 互相依赖链 = P1-2 + P1-1 独立 → P1-3 强依赖两者

- **决策**：
  - P1-2 配置引擎 = 无外部依赖，可最先开工
  - P1-1 event bus = 强依赖 P0-D outbox 表（共享前置）
  - P1-3 通知中枢 = 强依赖 P1-1（消费事件）+ P1-2（通道配置）
- **理由**：
  - P1-1 与 P1-2 业务上独立，可并行节省 3-4 周
  - P1-3 强依赖事件源，没 P1-1 没法接实战
  - P1-2 不依赖任何 P1，是真正的"底座中的底座"
- **实施**：阶段 0.5 末 3 个 P1 全部基础就位，阶段 4 P1-3 接实战

### 决策 D2：实施顺序 v2 = 阶段 0 → 阶段 0.5 → 阶段 1 P0-2 → 阶段 2 P0-1 → 阶段 3 P0-3 → 阶段 4 P1-3 实战

- **决策**：先做共享前置 → P1 底座（P1-2 + P1-1 并行）→ P0 业务（P0-2 最先）→ P0-3 验收 → P1-3 接实战
- **理由**：
  - P1-2 是 P0 三方共同前置，必须早做
  - P0-2 是 P0-3 强依赖 API，必须 P0-2 先跑稳
  - P0-1 与 P0-2 业务独立，可并行
  - P1-3 必须在 P0 emit 真实事件后才有价值
- **反例**：如果先做 P0-3，P0-3 等 P0-2 上线才能联调，浪费 2-3 周

### 决策 D3：总工作量 v2 = 313.5 人天 / 17 周 / 7.5 人

- **决策**：本轮 6 模块 + 共享前置共约 313.5 人天（含 buffer），7.5 人团队 17 周交付
- **理由**：
  - v1 估算 P1 衔接 ~28 人天，v2 完整实施 ~161 人天
  - 差距来源：P1 是平台级能力（UI + SSE + DLQ + 死信 + 模板引擎 + 监控）
  - 接受"3 个 P1 工作量与 3 个 P0 相当"是合理的
- **推荐**：标准排期 20 周（5 个月）

### 决策 D4："只做 1 个"v2 改推荐 P1-2 配置引擎（v1 推荐 P0-2 OTC）

- **决策**：从 v1 的"P0-2 OTC 最先做"改为 v2 的"P1-2 配置引擎最先做"
- **理由**：
  - P1-2 覆盖 3 个 P0 全部业务配置（22 个 config_key），后续 P0 实施时**直接用**而非写死
  - P1-2 投资回报率高于 P0-2（一份投入 3 倍产出）
  - P1-2 技术风险低于 P0-2（无银行流水 + cron 复杂度）
- **反例**：如果只做 P0-2 不做 P1-2，P0-2 实施时账期模板写死 → 后续 P0-1/P0-3 也跟着写死 → 失去"中大型通用"承诺

### 决策 D5：场景 4 整改工单 — 多次验收时 trigger_ref_id 选"最新一次"

- **决策**：P0-2 实施时明确"同一 plan_item 的 trigger_ref_id 取最新一次 `acceptance.passed`"
- **理由**：避免反复触发 plan_item
- **实施**：P0-2 `refresh-from-trigger` endpoint 收到 `trigger_ref_id` 后，**校验是 plan_item 关联的最新 acceptance**（按 created_at DESC 取一条）

### 决策 D6：场景 2 一次性销售 — ONE-SHOT 模板的 trigger_type 用 'date'

- **决策**：P0-2 实施时，`payment_terms_template.ONE-SHOT` 的 trigger_type 默认为 'date'（不是 'acceptance'）
- **理由**：一次性销售不需要验收环节来触发尾款
- **实施**：P0-2 实施时改写 ONE-SHOT 模板的 installments 字段

### 决策 D7：冲突 C-1 统一表名 = `system.event_outbox`（P1-1 §3.2 DDL）

- **决策**：用 P1-1 的 `event_outbox` 表（含 5 字段：event_id, partition_key, target_stream, headers, next_retry_at），P0-1/P0-3 的 `outbox_events` 表名调整
- **理由**：P1-1 字段最完整（含 partition_key 支持顺序保证 + headers 支持 trace）

### 决策 D8：冲突 C-2 统一走 P1-2 `config.config_value`，P0-2 不建 `system.tenant_config`

- **决策**：P0-2 §9.2 提的 6 个全局配置改为读 P1-2 的 6 个 config_key
- **理由**：避免重复建设 + P1-2 已有 schema/版本/审计/缓存机制
- **实施**：P0-2 启动时调 `cfgProvider.GetBatch(ctx, tenantID, ["otc.bad_debt.threshold", "otc.match.tolerance", ...])`

### 决策 D9：冲突 C-3 P0-3 trigger_config 与 P1-3 subscription 职责分离

- **决策**：
  - P0-3 `trigger_config` = 业务路由（决定事件调哪个 endpoint 触发业务动作）→ 存 per 单据 JSONB
  - P1-3 `notification_subscription` = 通知路由（决定事件通知哪个用户/通道）→ 存 per user × event_pattern 表
  - P0-3 trigger_config 动作清单和默认值走 P1-2 配置引擎
- **理由**：两者职责不同，混在一起会变成"上帝表"

### 决策 D10：3 个 P0 业务配置（P0-1 / P0-2 / P0-3）必须读 P1-2，不可写死

- **决策**：在 P0 实施 code review checklist 中强制"业务配置项必须读 P1-2"
- **理由**：避免"实施时图省事写死"导致后续运营改不动
- **checklist 强制项**：
  - P0-1 实施时：tender.types / tender.scoring.methods / tender.participant.roles / tender.custom_field_schema / tender.scoring.criteria / tender.type_field_visibility 全部从 P1-2 读
  - P0-2 实施时：otc.accounting_period.templates / otc.overdue.rules / otc.match.tolerance / otc.bad_debt.threshold / otc.aging.buckets / otc.bank_import.parsers 全部从 P1-2 读
  - P0-3 实施时：acceptance.types / acceptance.criteria.templates / acceptance.signature.methods / acceptance.trigger.actions / acceptance.trigger.defaults 全部从 P1-2 读

### 决策 D11：P1-1 选 Redis Streams（不选 Kafka / NATS / RabbitMQ）

- **决策**：P1-1 Event Bus 用 Redis Streams + outbox 模式
- **理由**：见 P1-1 §2.4 决策矩阵（10 维度加权得分 9 vs Kafka/NATS/RabbitMQ 6）
- **关键点**：
  - FOIP `foip-server/internal/config/config.go` 已有 RedisConfig 结构，只需 go.mod 加 `github.com/redis/go-redis/v9`
  - 复用 FOIP 已有 Redis 实例，不引入新中间件
  - 持久化 + 至少一次投递 + DLQ 兜底 + 顺序保证
- **不选 Kafka/NATS 理由**：运维成本高，FOIP 当前 QPS 10-100 杀鸡用牛刀

### 决策 D12：3 个 P1 的工作量与 3 个 P0 相当

- **决策**：接受"3 P1 总工作量 161 人天 vs 3 P0 总工作量 152 人天"是大致相等的
- **理由**：
  - P1 是平台级能力（UI + SSE + DLQ + 死信 + 模板引擎 + 监控）
  - P0 是业务模块（CRUD + 业务规则 + 简单 UI）
  - P1 的"基础设施完整度"要求高
- **反直觉**：很多人以为 P1 是"工具集成"很轻，实际是"独立子项目"

### 决策 D13：阶段 4 才让 P1-3 接实战

- **决策**：P1-3 在阶段 0.5 末已实现基础，**但阶段 4 才接 P0 真实事件**
- **理由**：
  - 阶段 0.5 末 P0 还没 emit 事件，P1-3 没法测试真实场景
  - 阶段 4 末 P0-1/2/3 都 emit，P1-3 才能完整跑通
- **实施**：阶段 0.5 末 P1-3 用 mock 事件测试；阶段 4 切换到真实事件

### 决策 D14：架构演进 5 阶段（最小可用 → 完整 P0P1 → P2 → 智能化）

- **决策**：架构不一次性大爆炸，分 5 阶段渐进
- **理由**：每阶段都有可观测成功标志，**可以 demo 给客户**、**可以小步上线**
- **关键**：每阶段交付时**不破坏前一阶段的功能**（P0 业务模块改写为 emit 事件时**保留**原有 `notificationService.Create` 路径，作为兜底）

### 决策 D15：3 个新 schema（finance_ar / acceptance / config）保留独立

- **决策**：3 个 P0/P1 用新 schema，不合并到现有 sales/finance/system
- **理由**：
  - P0-2 §3 已给"避免污染 finance 域"理由
  - P0-3 §2.2 已给"验收独立"理由
  - P1-2 §1.4 已给"业务配置独立"理由
- **P2 评估**：可重新评估（接受现状的代价 > 合并收益）

---

## 文档结束

**3 句话摘要**：

1. **6 模块协同**：3 P0 业务模块（招投标 / OTC / 验收）+ 3 P1 横向能力（Event Bus / Config Engine / Notify Hub），P1 是 P0 的"使能层"，P0 业务配置全部走 P1-2、事件全部走 P1-1、通知全部走 P1-3。
2. **实施顺序 v2**：阶段 0 共享前置 → 阶段 0.5 P1 底座（P1-2 + P1-1 并行）→ 阶段 1 P0-2 OTC → 阶段 2 P0-1 招投标 → 阶段 3 P0-3 验收 → 阶段 4 P1-3 接实战；**总 313.5 人天 / 7.5 人 / 17 周**；"只做 1 个"v2 改推荐 **P1-2 配置引擎**（不是 P0-2 OTC）。
3. **覆盖度升级**：从原 46 表 188 接口的 0/10 招投标、0/5 通知、0/5 配置化 → 落地后 75 表 322 接口、12 反直觉点中 9 个 100% 覆盖（CPQ / MSA+PO / 决策链图谱等 4 个留 P2 探索）。
