# FOIP — 通用事件总线（Event Bus）详细设计

> **文档编号**：DESIGN-FOIP-EVENTBUS-2026-V1.0
> **任务 ID**：P1-1
> **作者**：architect-dev（架构师 / 全栈工程师）
> **日期**：2026-06-08
> **状态**：已定稿
> **输入**：
> - 调研报告 `final.md`（反直觉点 14：架构文档承诺的 "SSE 实时推送" 目前是 0 实现）
> - `bidding-design.md`（P0-1，3.3 状态变更触发的领域事件 + 8 个事件名）
> - `otc-design.md`（P0-2，4.3 状态变更审计 + 几乎无显式事件设计——本设计补 6 个）
> - `acceptance-design.md`（P0-3，5.2 事件清单 14 个 + 5.3 outbox 实现）
> - `roundmap.md`（P1-1 路线图入口 + P0-D 共享前置）
> - FOIP 源码：foip-server（Go + Gin + GORM + PostgreSQL 16，config.go 已有 `RedisConfig` 结构但**未实际使用**）+ foip-node（Express + better-sqlite3，**未引入 redis 客户端**）+ FOIP-ARCHITECTURE.md 第 7 章
>
> **业务定位**：中大型通用

---

## 目录

1. [设计目标与背景](#1-设计目标与背景)
2. [架构选型](#2-架构选型)
3. [核心实体与数据模型](#3-核心实体与数据模型)
4. [事件 Schema 规范（CloudEvents 1.0 风格）](#4-事件-schema-规范cloudevents-10-风格)
5. [Event Type 完整清单（25 个 + 5 个跨模块）](#5-event-type-完整清单25-个--5-个跨模块)
6. [API 契约](#6-api-契约)
7. [可靠性机制](#7-可靠性机制)
8. [与 FOIP 现有栈的集成](#8-与-foip-现有栈的集成)
9. [关键 UI 页面](#9-关键-ui-页面)
10. [可配置化设计](#10-可配置化设计)
11. [代码骨架（关键接口与 DDL）](#11-代码骨架关键接口与-ddl)
12. [工作量估算](#12-工作量估算)
13. [风险与前置条件](#13-风险与前置条件)

---

## 1. 设计目标与背景

### 1.1 现状盘点（反直觉点 14 落地）

调研报告反直觉点 14 指出：

> FOIP 架构文档（FOIP-ARCHITECTURE.md）承诺的"统一事件总线 + SSE 实时推送"目前是 **0 实现**。3 个 P0 设计里都 emit 事件（tender.awarded、acceptance.passed、payment.record.created），但**没有独立 event bus 概念**，全是各自硬编码：
>
> - P0-1 招投标 §3.3 用 `internal/service/tender_event_publisher.go` 直接调 `notification.Service.Create` + `audit.Service.Record`
> - P0-2 OTC §4.3 写 `system.audit_logs`，**几乎没显式事件**
> - P0-3 验收 §5.3 自创了 "事件发布抽象" 模式（`defaultPublisher` 写 audit + outbox）

**后果**：
- 事件没有统一 schema，3 个 P0 命名风格不统一（P0-1 用 `tender.awarded` 点号式；P0-3 用 `acceptance.passed` 点号式；P0-2 干脆没有）
- 跨服务调用靠散落的 HTTP 客户端 + 手写 `X-Idempotency-Key`
- SSE 推送 0 实现，前端铃铛组件没实时数据源
- 死信队列（DLQ）机制仅 P0-3 局部实现，缺全局 DLQ

### 1.2 设计目标（1 段）

**P1-1 Event Bus 是 3 个 P0 模块之间、3 个 P0 与现有模块之间、3 个 P0 与外部系统（ERP / 移动端）之间的解耦通信底座**。它把"emit 事件"从"各模块自创抽象"统一为：**业务事务与事件写入 outbox 表同事务提交 → outbox worker 投递到事件通道（Redis Streams）→ 订阅者按 event_type 消费 → 至少一次投递 + 消费者幂等 + DLQ 兜底 → 前端通过 SSE 端点订阅实时事件**。所有 3 个 P0 改用统一 EventBus，不再各自硬编码；调研报告反直觉点 14 的"SSE 实时推送"补齐到 admin 监控页 + 前端通知铃铛。

### 1.3 明确不在本设计范围

- **不做完整的 CEP（复杂事件处理）/ 规则引擎**——本设计是"通用管道"，业务规则由各模块定义
- **不替换**现有 `system.notifications` 表——本设计**消费** notification 写入端，事件总线是**上游**
- **不引入**新数据库（继续用 PostgreSQL 16 + outbox 表）
- **不引入**Kafka——见 §2.3 选型理由
- **不实现**事件溯源（Event Sourcing）——仅做"事件通知"（Event Notification）模式

---

## 2. 架构选型

### 2.1 候选方案对比

| 方案 | 部署成本 | 持久化 | 至少一次投递 | 顺序保证 | 多语言客户端 | 运维复杂度 | 适用规模 |
|------|---------|--------|-------------|---------|------------|----------|---------|
| **(A) in-process EventEmitter（Node）+ channel（Go）** | 0 | 无 | ❌（进程重启丢） | 进程内 | 仅本语言 | 0 | 单进程 demo |
| **(B) Redis Pub/Sub** | 低（FOIP-server 已有 RedisConfig 结构） | ❌（fire-and-forget） | ❌（订阅者掉线丢消息） | ❌（无全局有序） | 主流语言都有 | 低 | 广播/通知，无可靠投递需求 |
| **(C) Redis Streams** | 低（用 FOIP 已有 Redis 实例） | ✅（持久化 + consumer group） | ✅（ack + PEL） | ✅（按 stream 内顺序） | `redis-cli` / `go-redis` / `ioredis` | 低 | **中大型通用，强烈推荐** |
| **(D) Kafka** | 高（需独立集群） | ✅ | ✅ | ✅（partition 内有序） | 主流 | 高（ZooKeeper / KRaft） | 大规模（万级 topic/s） |
| **(E) NATS / NATS JetStream** | 中（独立服务） | JetStream 模式下 ✅ | ✅ | ✅ | Go 原生、Node SDK | 中 | 云原生、消息量大 |
| **(F) RabbitMQ** | 中 | ✅ | ✅ | ✅（queue 内） | 主流 | 中 | 传统企业 |

### 2.2 决策矩阵（FOIP 现状加权）

| 评估维度 | 权重 | A 进程内 | B Pub/Sub | **C Streams** | D Kafka | E NATS | F RabbitMQ |
|---------|------|---------|----------|--------------|---------|--------|-----------|
| FOIP 已有 Redis 客户端（架构兼容性） | 高 | — | ⚠️ 需新增 | ✅ RedisConfig 已预留 | ❌ | ❌ | ❌ |
| 跨进程/跨服务可靠投递 | 高 | ❌ | ❌ | ✅ consumer group | ✅ | ✅ | ✅ |
| 持久化 + 重放能力 | 高 | ❌ | ❌ | ✅ XLEN/XRANGE 回放 | ✅ | ✅ | ✅ |
| 至少一次 + DLQ 兜底 | 高 | ❌ | ❌ | ✅ XPENDING + DLQ stream | ✅ DLQ topic | ✅ | ✅ DLX |
| 顺序保证（按 aggregate_id） | 中 | ✅ 进程内 | ❌ | ✅ 同 key 同一 stream | ✅ partition | ✅ | ✅ |
| 客户端成熟度（Node + Go） | 中 | ✅ | ✅ | ✅ go-redis + ioredis 成熟 | ✅ | ⚠️ NATS Go 优秀 / Node 中等 | ✅ |
| 运维成本（多组件负担） | 中 | ✅ 0 | ✅ 0 | ✅ 复用 Redis | ❌ 独立集群 | ⚠️ 独立服务 | ⚠️ 独立服务 |
| 团队学习成本 | 中 | ✅ 0 | ✅ 0 | ⚠️ 中等 | ❌ 高 | ❌ 中 | ⚠️ 中 |
| 与 PostgreSQL 16 outbox 配套（XA 一致性） | 高 | ❌ | ❌ | ✅ 完美搭配 | ✅ | ✅ | ✅ |
| **加权得分（10 分制）** | — | 3 | 4 | **9** | 6 | 6 | 6 |

### 2.3 推荐方案：**Redis Streams** ✅

**核心决策：P1-1 Event Bus 选用 Redis Streams（方案 C）**

**理由**（按权重排序）：

1. **架构兼容性极高（最高权重）**：FOIP `foip-server/internal/config/config.go` 已有完整的 `RedisConfig` 结构（`Addr / Password / DB / PoolSize / DialTimeout / ReadTimeout / WriteTimeout`），只是 go.mod 暂未引入 `github.com/redis/go-redis/v9` 客户端——**这是 P1-1 唯一需要补的依赖**。foip-node 也只引入 `ioredis` 即可（轻量）。整个 Event Bus **复用 FOIP 已有 Redis 实例**，不增加新中间件。

2. **outbox 模式 + Redis Streams 是 2026 年中大型系统的"事实标准"组合**：
   - 业务事务 + outbox 写入同事务（**强一致**）
   - 单独 outbox worker 投递到 Redis Stream（**解耦**）
   - 消费者用 consumer group + ack 机制（**至少一次**）
   - PEL（Pending Entries List）+ 显式 XCLAIM 处理**重试**
   - 超时进 DLQ stream（**兜底**）

3. **持久化 + 重放能力**：Redis Streams 默认持久化到 AOF/RDB；`XRANGE` / `XREVRANGE` 可回放历史事件（**前端铃铛需要这个能力**）；`XLEN` 监控积压。

4. **顺序保证**：Redis Streams 同 stream 内全局有序；通过 `aggregate_id`（如 `acceptance-{id}`）做 partition key，同一 aggregate 的事件按时间顺序处理。

5. **多语言客户端成熟**：
   - Go：`github.com/redis/go-redis/v9`（官方维护）
   - Node：`ioredis`（社区事实标准）
   - 均支持 Streams API：`XADD / XREADGROUP / XACK / XPENDING / XCLAIM`

6. **运维成本最低**：FOIP 已有 Redis 实例，Event Bus 复用之；**不引入 Kafka / NATS / RabbitMQ 等独立集群**。

### 2.4 不选 Kafka / NATS 的理由

- **Kafka**：适合"万级 topic / 秒级百万消息"的大规模场景，FOIP 当前峰值（按调研报告反直觉点 11 的"4 步回款"）估算 QPS 约 10-100，**杀鸡用牛刀**；运维成本（ZooKeeper / KRaft + 3 broker 起步）远超 Redis Streams；FOIP 团队无 Kafka 经验。
- **NATS / RabbitMQ**：需要独立服务进程，增加部署复杂度；FOIP 已经有 PostgreSQL + Redis 2 个核心依赖，**不再加新中间件**（除非业务量到 10x）。

### 2.5 Redis Streams 关键概念对齐

| 概念 | Redis Streams | 本设计映射 |
|------|--------------|-----------|
| Stream | 消息流（key） | `events:domain` / `events:dlq` |
| Consumer Group | 一组消费者共享 stream | `cg:tender-consumer` / `cg:acceptance-consumer` |
| Entry ID | `1234-0` 时间戳+序号 | 同上，自动生成 |
| XADD | 生产者写入 | EventBus.Publish(ctx, event) |
| XREADGROUP | 消费者读取（阻塞） | EventBus.Subscribe(ctx, group) |
| XACK | 确认消费 | handler 成功返回后调用 |
| XPENDING | 已读未 ack | 重试调度器查 |
| XCLAIM | 接管挂起消息 | 抢占式重试（防消费者长死） |
| XLEN | stream 长度 | 监控指标 |
| MAXLEN ~ | stream 长度上限 | 配 100 万条 ~ 自动 trim |

### 2.6 部署形态

```
┌──────────────────────────────────────────────────────────────┐
│  foip-server (Go)                foip-node (Express)         │
│  ┌────────────────────┐         ┌────────────────────┐      │
│  │ EventBus Publisher │         │ EventBus Helper    │      │
│  │ (业务代码调)        │         │ (BFF 调)            │      │
│  └────────┬───────────┘         └────────┬───────────┘      │
│           │                              │                  │
│           │ Redis Streams (XADD)         │                  │
│           └──────────────┬───────────────┘                  │
│                          ▼                                  │
│              ┌────────────────────┐                         │
│              │  Redis 7+          │ (FOIP 已有)             │
│              │  events:* streams  │                         │
│              │  cg:* consumer grp │                         │
│              └────────┬───────────┘                         │
│                       │                                     │
│              ┌────────▼───────────┐                         │
│              │ outbox worker      │  (go-redis)             │
│              │ XREADGROUP + XACK  │                         │
│              └────────┬───────────┘                         │
│                       │ 投递                                 │
│           ┌───────────┼───────────┐                         │
│           ▼           ▼           ▼                         │
│  ┌──────────────┐ ┌──────────┐ ┌──────────────┐            │
│  │ P0-1 tender  │ │ P0-2 OTC │ │ P0-3 accept  │            │
│  │ subscriber   │ │ subscriber│ │ subscriber   │            │
│  └──────────────┘ └──────────┘ └──────────────┘            │
│                       │                                     │
│                       ▼                                     │
│              ┌────────────────────┐                         │
│              │  SSE Endpoint      │ ────> foip-web 铃铛     │
│              │  /api/v1/events/sse│                         │
│              └────────────────────┘                         │
└──────────────────────────────────────────────────────────────┘
```

---

## 3. 核心实体与数据模型

### 3.1 实体总览

P1-1 涉及 5 张新表 + 1 张改造表：

| 表 | 位置 | 用途 | 与 P0 关系 |
|---|------|------|-----------|
| `system.event_outbox` | P0-D 已规划 | 事务性 outbox | P0-1 / P0-3 强依赖 |
| `system.event_dlq` | P0-D 已规划 | 死信队列 | P0-3 已示范 |
| `system.event_subscription` | 本设计新增 | 订阅关系 | 替代 P0 散落的 `trigger_config` |
| `system.event_log` | 本设计新增 | 事件日志（可观测） | admin 监控页用 |
| `system.event_dedup` | 本设计新增 | 去重表（消费者幂等） | 至少一次投递保障 |
| `system.tenant_config` | P0-D 已规划 | 事件保留期等配置 | 复用 |

> **P0-D 共享前置已规划**（`roundmap.md` §5.1 P0-D）：`system.event_outbox` + `system.event_dlq` 表的 DDL 由 P0-3 v2 §5.3 + 本设计 §11 共同提供。P1-1 实施前**必须**先迁移。

### 3.2 `system.event_outbox`（事务性 outbox）

> **设计原则**：业务事务和事件写入 outbox **同事务**提交。outbox worker 单独进程拉取投递。**这是 Event Bus 可靠性的基石**。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | snowflake 生成 |
| `tenant_id` | BIGINT | NOT NULL | |
| `aggregate_type` | VARCHAR(64) | NOT NULL | `tender` / `acceptance` / `payment_plan` / `contract` 等 |
| `aggregate_id` | BIGINT | NOT NULL | 业务主键 |
| `event_type` | VARCHAR(128) | NOT NULL | `tender.awarded` 点号式（见 §5） |
| `event_id` | VARCHAR(64) | NOT NULL UNIQUE | 业务事件 ID（UUIDv7），对外可见 |
| `payload` | JSONB | NOT NULL | CloudEvents 1.0 风格载荷 |
| `headers` | JSONB | NOT NULL DEFAULT '{}' | trace / tenant / source |
| `partition_key` | VARCHAR(128) | NOT NULL | 默认 = `aggregate_type + '-' + aggregate_id`，stream 内顺序保证 |
| `target_stream` | VARCHAR(128) | NOT NULL | 默认 `events:domain`，DLQ 时 = `events:dlq` |
| `status` | VARCHAR(32) | NOT NULL DEFAULT 'pending' | `pending` / `dispatched` / `failed` / `dlq` |
| `retry_count` | INT | NOT NULL DEFAULT 0 | 已重试次数 |
| `last_error` | TEXT | | 最后一次失败信息 |
| `next_retry_at` | TIMESTAMPTZ | | 下次重试时间（指数退避） |
| `dispatched_at` | TIMESTAMPTZ | | 投递成功时间 |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `updated_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**索引**：
- `UNIQUE (event_id)` — 业务事件 ID 全局唯一
- `(status, next_retry_at) WHERE status IN ('pending', 'failed')` — outbox worker 拉取
- `(tenant_id, aggregate_type, aggregate_id, created_at DESC)` — 业务反查
- `(created_at) WHERE status = 'dispatched'` — 监控已投递

**CHECK 约束**：
- `status IN ('pending', 'dispatched', 'failed', 'dlq')`
- `retry_count >= 0 AND retry_count <= 10`（硬上限，超出走人工）

### 3.3 `system.event_dlq`（死信队列）

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `outbox_id` | BIGINT | NOT NULL | 关联原 outbox |
| `event_id` | VARCHAR(64) | NOT NULL | |
| `aggregate_type` | VARCHAR(64) | NOT NULL | |
| `aggregate_id` | BIGINT | NOT NULL | |
| `event_type` | VARCHAR(128) | NOT NULL | |
| `payload` | JSONB | NOT NULL | 原 payload |
| `last_error` | TEXT | NOT NULL | 最后错误 |
| `retry_count` | INT | NOT NULL | |
| `dlq_reason` | VARCHAR(32) | NOT NULL | `max_retry_exceeded` / `poison_message` / `manual_park` |
| `resolution` | VARCHAR(32) | NOT NULL DEFAULT 'pending' | `pending` / `retried` / `discarded` / `fixed` |
| `resolved_by` | BIGINT | | 管理员 user_id |
| `resolved_at` | TIMESTAMPTZ | | |
| `resolution_note` | TEXT | | |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**索引**：
- `(tenant_id, resolution, created_at DESC)` — DLQ 工作台列表
- `(event_id)` — 查重

### 3.4 `system.event_subscription`（订阅关系）

> **替代 P0 散落的 `trigger_config`**（P0-3 验收 trigger_config、P0-2 硬编码 cron、P0-1 硬编码 event listener），统一在此表声明"什么 event 投递给什么 endpoint"。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | 0 = 全局 |
| `name` | VARCHAR(128) | NOT NULL | 订阅名（如 "OTC 收到验收通过后刷新 due_date"） |
| `subscriber_id` | VARCHAR(64) | NOT NULL | consumer group 名（如 `cg:otc-final-invoice`） |
| `event_type_pattern` | VARCHAR(256) | NOT NULL | 模式（支持通配符 `tender.*` `*.passed` `*`） |
| `target_module` | VARCHAR(32) | NOT NULL | `finance_ar` / `project` / `notification` / `tender` / `system` |
| `target_endpoint` | VARCHAR(256) | NOT NULL | `POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger` |
| `target_method` | VARCHAR(8) | NOT NULL DEFAULT 'POST' | HTTP 方法 |
| `idempotency_strategy` | VARCHAR(32) | NOT NULL DEFAULT 'header' | `header`（X-Idempotency-Key） / `payload_field` / `none` |
| `retry_policy` | JSONB | NOT NULL DEFAULT '{}' | `{"max_retries":3, "backoff":"exponential", "initial_delay_ms":1000, "max_delay_ms":60000}` |
| `filter` | JSONB | NOT NULL DEFAULT '{}' | 事件载荷过滤（如 `{"contract.amount":{">=":100000}}`） |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `description` | TEXT | | |
| `created_by` | BIGINT | NOT NULL | |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `updated_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `deleted_at` | TIMESTAMPTZ | | 软删 |

**索引**：
- `(tenant_id, is_active) WHERE deleted_at IS NULL`
- `(subscriber_id, is_active)` — consumer group 维度
- `(event_type_pattern)` — 模式匹配（GIN 索引？目前 LIKE 前缀走 B-tree 即可）

**预置数据**（migration seed）：

| name | subscriber_id | event_type_pattern | target_endpoint | 触发场景 |
|------|---------------|-------------------|----------------|---------|
| OTC 收到验收通过后刷新 due_date | `cg:otc-final-invoice` | `acceptance.passed` | `POST /api/v1/finance-ar/payment-plans/items/{trigger_ref_id}/refresh-from-trigger` | P0-3 → P0-2 |
| OTC 收到合同审批通过后生成回款计划 | `cg:otc-plan-gen` | `contract.approved` | `POST /api/v1/finance-ar/payment-plans/from-contract/{trigger_ref_id}` | 合同模块 → P0-2 |
| 项目收到验收通过后请求关闭 | `cg:project-close` | `acceptance.passed` | `POST /api/v1/project/projects/{trigger_ref_id}/request-close` | P0-3 → project |
| 通知中心订阅所有 tender 事件 | `cg:notify-tender` | `tender.*` | 内部 handler 写 `system.notifications` | P0-1 → 通知中心 |
| 通知中心订阅所有 acceptance 事件 | `cg:notify-acceptance` | `acceptance.*` | 内部 handler 写 `system.notifications` | P0-3 → 通知中心 |
| 通知中心订阅所有 payment 事件 | `cg:notify-payment` | `otc.payment.*` / `payment_plan.*` / `payment.match.*` | 内部 handler 写 `system.notifications` | P0-2 → 通知中心 |
| SSE 转发器订阅高频事件 | `cg:sse-forwarder` | `acceptance.*` / `tender.*` / `otc.payment.overdue` | 内部 SSE broker | 前端铃铛实时 |

### 3.5 `system.event_log`（事件日志 - 可观测）

> **不要混淆**：outbox 表是"待投递队列"（短期，可能 trim）；event_log 是"全量审计"（长期保留，按 retention 配置）。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `event_id` | VARCHAR(64) | NOT NULL | |
| `aggregate_type` | VARCHAR(64) | NOT NULL | |
| `aggregate_id` | BIGINT | NOT NULL | |
| `event_type` | VARCHAR(128) | NOT NULL | |
| `source_module` | VARCHAR(64) | NOT NULL | 哪个模块 emit 的 |
| `payload_summary` | VARCHAR(512) | | 摘要（避免大 payload 占行宽） |
| `payload_size` | INT | | payload 字节数 |
| `correlation_id` | VARCHAR(64) | | 链路追踪 ID（沿用 FOIP 现有 trace_id） |
| `occurred_at` | TIMESTAMPTZ | NOT NULL | 业务发生时间 |
| `logged_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | 写入 log 表时间 |
| `delivery_status` | VARCHAR(32) | NOT NULL | `dispatched` / `partial` / `failed` / `dlq` |
| `subscriber_count` | INT | NOT NULL DEFAULT 0 | 投递订阅者数 |
| `success_count` | INT | NOT NULL DEFAULT 0 | 成功数 |
| `fail_count` | INT | NOT NULL DEFAULT 0 | 失败数 |
| `stream_offset` | VARCHAR(32) | | Redis Stream entry ID（如 `1695120000000-0`） |

**索引**：
- `(tenant_id, event_type, occurred_at DESC)` — 事件流监控
- `(event_id)` — 唯一
- `(aggregate_type, aggregate_id, occurred_at)` — 实体事件历史
- `(correlation_id)` — 链路追踪
- `(occurred_at) WHERE logged_at < NOW() - INTERVAL '7 days'` — 定期清理（按 retention）

### 3.6 `system.event_dedup`（去重表 - 消费者幂等）

> **关键不变量**：Event Bus 提供"至少一次投递"语义，消费者必须**幂等**。本表用 `event_id + subscriber_id` 作为唯一键，消费者先 INSERT IGNORE，成功才继续；冲突则跳过。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `event_id` | VARCHAR(64) | NOT NULL | |
| `subscriber_id` | VARCHAR(64) | NOT NULL | consumer group 名 |
| `processed_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `result` | VARCHAR(32) | NOT NULL | `success` / `skipped` / `failed` |
| `result_detail` | TEXT | | 失败信息等 |

**索引**：
- `UNIQUE (event_id, subscriber_id)` — 防重复处理
- `(processed_at) WHERE processed_at < NOW() - INTERVAL '30 days'` — 定期清理

### 3.7 ER 关系图

```
                       ┌────────────────────┐
                       │ system.tenant_config│
                       │ (保留期/重试参数)    │
                       └────────────────────┘
                                ▲
                                │ 配置
                                │
   ┌────────────────────────────┼────────────────────────────┐
   │                            │                            │
   ▼                            ▼                            ▼
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│ system.          │  │ system.          │  │ system.          │
│ event_outbox     │─▶│ event_log        │  │ event_           │
│ (待投递)         │  │ (审计/可观测)     │  │ subscription     │
└────────┬─────────┘  └──────────────────┘  └──────────────────┘
         │
         │ 投递失败
         ▼
┌──────────────────┐
│ system.          │
│ event_dlq        │
│ (死信)            │
└──────────────────┘

         ┌──────────────────┐
         │ system.          │  ← 消费者幂等
         │ event_dedup      │
         └──────────────────┘
```

---

## 4. 事件 Schema 规范（CloudEvents 1.0 风格）

### 4.1 必含字段

本设计**严格遵循 CloudEvents 1.0 规范**（CNCF 沙箱项目，工业标准），便于后续接入 webhook / Knative Eventing 等外部系统。

| 字段 | 类型 | 必含 | 说明 |
|------|------|------|------|
| `id` | UUIDv7 | ✓ | 业务事件 ID，全局唯一 |
| `source` | URI ref | ✓ | `urn:foip:tender/5001`（urn: 类型 / ID） |
| `type` | String | ✓ | `tender.awarded`（点号式） |
| `specversion` | String | ✓ | 固定 `"1.0"` |
| `time` | RFC3339 | ✓ | 业务发生时间（含时区） |
| `datacontenttype` | String | ✓ | `"application/json"` |
| `dataschema` | URI ref | × | `urn:foip:event:tender.awarded/v1`（事件 schema URI） |
| `subject` | String | × | 实体标识（aggregate 业务键） |
| `tenant_id` | int64 | ✓ | FOIP 扩展：多租户隔离 |
| `correlation_id` | UUIDv7 | ✓ | FOIP 扩展：链路追踪 |
| `data` | Object | ✓ | 业务载荷（payload） |
| `data_base64` | String | × | 二进制载荷（备用） |

### 4.2 event_type 命名规范

**规则**：`{module}.{entity}.{action}`

- `module` — 业务域（tender / acceptance / otc / project / contract / system）
- `entity` — 资源名（单数，snake_case）
- `action` — 动作（过去式：created / published / signed / passed / failed / cancelled）

**示例**：
- `tender.contract.created` ✅
- `tender.contract.created.v2` ❌（不要带版本号进 event_type，版本走 dataschema）
- `TenderContractCreated` ❌（不要大写）
- `tender.contract_created` ❌（不要下划线连接 entity 和 action）

### 4.3 通用 payload schema

```typescript
interface CloudEvent<T = any> {
  // CloudEvents 1.0 必含
  id: string;                    // UUIDv7
  source: string;                // "urn:foip:tender/5001"
  type: string;                  // "tender.awarded"
  specversion: "1.0";
  time: string;                  // ISO 8601, e.g. "2026-06-08T16:30:00+08:00"
  datacontenttype: "application/json";
  dataschema?: string;           // "urn:foip:event:tender.awarded/v1"
  subject?: string;              // "tender/5001" (业务键)
  
  // FOIP 扩展
  tenant_id: number;             // 1
  correlation_id: string;        // UUIDv7（贯穿全链路）
  
  // 业务载荷
  data: T;
}
```

### 4.4 payload schema 示例（3 个核心事件）

#### 4.4.1 `tender.awarded`

```json
{
  "id": "0190f5e2-8c3a-7891-b3e2-a4b2f8e9c1d4",
  "source": "urn:foip:tender/5001",
  "type": "tender.awarded",
  "specversion": "1.0",
  "time": "2026-06-08T16:30:00+08:00",
  "datacontenttype": "application/json",
  "dataschema": "urn:foip:event:tender.awarded/v1",
  "subject": "tender/5001",
  "tenant_id": 1,
  "correlation_id": "0190f5e2-8c3a-7891-b3e2-a4b2f8e9c1d4",
  "data": {
    "tender_id": 5001,
    "tender_code": "TB-2026-0001",
    "tender_name": "某市智慧政务平台建设项目",
    "tender_type": "open_bidding",
    "procurement_org": "某市政务服务中心",
    "winner_bid_id": 8001,
    "winner_customer_id": 2001,
    "winner_company": "我方公司",
    "award_amount": 5580000.00,
    "currency": "CNY",
    "award_date": "2026-07-15",
    "evaluator_ids": [1001, 1002, 1003],
    "owner_id": 1001,
    "auto_create_project": true,
    "next_actions": ["to-contract", "to-opportunity"]
  }
}
```

#### 4.4.2 `acceptance.passed`

```json
{
  "id": "0190f5e3-1a2b-7891-b3e2-a4b2f8e9c1d5",
  "source": "urn:foip:acceptance/5012",
  "type": "acceptance.passed",
  "specversion": "1.0",
  "time": "2026-06-08T16:35:00+08:00",
  "datacontenttype": "application/json",
  "dataschema": "urn:foip:event:acceptance.passed/v1",
  "subject": "acceptance/5012",
  "tenant_id": 1,
  "correlation_id": "0190f5e2-8c3a-7891-b3e2-a4b2f8e9c1d4",
  "data": {
    "acceptance_id": 5012,
    "acceptance_code": "AC-2026-0501",
    "acceptance_type": "phase",
    "contract_id": 1001,
    "project_id": 88,
    "milestone_id": 12,
    "customer_id": 256,
    "weighted_score": 9.2,
    "passed_items": 8,
    "failed_items": 0,
    "total_items": 8,
    "trigger_config": {
      "on_pass": ["final_invoice", "close_project"]
    },
    "owner_id": 1001,
    "decided_at": "2026-06-08T16:35:00+08:00"
  }
}
```

#### 4.4.3 `otc.payment.overdue`

```json
{
  "id": "0190f5e4-2b3c-7891-b3e2-a4b2f8e9c1d6",
  "source": "urn:foip:payment_plan_item/90011",
  "type": "otc.payment.overdue",
  "specversion": "1.0",
  "time": "2026-06-08T16:40:00+08:00",
  "datacontenttype": "application/json",
  "dataschema": "urn:foip:event:otc.payment.overdue/v1",
  "subject": "payment_plan_item/90011",
  "tenant_id": 1,
  "correlation_id": null,
  "data": {
    "plan_item_id": 90011,
    "plan_id": 9001,
    "plan_code": "PP-202606-0001",
    "contract_id": 1001,
    "customer_id": 256,
    "customer_name": "某市政务服务中心",
    "sequence": 2,
    "amount": 300000.00,
    "received_amount": 0,
    "unreceived_amount": 300000.00,
    "currency": "CNY",
    "due_date": "2026-06-05",
    "days_overdue": 3,
    "overdue_level": "level_1",  // 1/7/15/30/60 五级
    "rule_id": 5,
    "owner_id": 1001,
    "finance_manager_id": 1003,
    "escalate_to_manager": false
  }
}
```

---

## 5. Event Type 完整清单（25 个 + 5 个跨模块）

> **反向抽取来源**：
> - P0-1 招投标 §3.3（8 个）
> - P0-2 OTC（本设计补 6 个，P0-2 设计中没显式事件）
> - P0-3 验收 §5.2（14 个）
> - 跨模块衔接：合同 / 项目 / 里程碑（5 个）
> - 调度 / 运维（2 个）
>
> **共 27 个 event_type**

### 5.1 P0-1 招投标（8 个）

| event_type | 触发时机 | payload 关键字段 | 订阅者示例 |
|-----------|---------|------------------|----------|
| `tender.created` | tender 创建完成 | `tender_id, code, type, owner_id` | `cg:notify-tender` |
| `tender.published` | `draft → registered` | `tender_id, type, publish_date` | `cg:notify-tender` |
| `tender.participant.added` | 新增参与方 | `tender_id, participant_id, participant_type, customer_id?` | `cg:notify-tender` |
| `tender.bid.received` | 投标提交 | `tender_id, bid_id, amount, bid_type` (self/competitor/record) | `cg:notify-tender` |
| `tender.opened` | `bidding → opening` | `tender_id, bid_count, opened_at` | `cg:notify-tender` |
| `tender.evaluated` | `opening → evaluating` → 评标打分完成 | `tender_id, evaluations_count, evaluator_ids` | `cg:notify-tender` |
| **`tender.awarded`** ⭐ | `evaluating → awarded` | `tender_id, winner_bid_id, award_amount, auto_create_project` | `cg:otc-plan-gen`（生成合同 + 回款计划）/ `cg:notify-tender` |
| `tender.lost` | `evaluating → unawarded` | `tender_id, reason, our_bid_rank?` | `cg:notify-tender` |
| `tender.cancelled` | 流标/撤销 | `tender_id, reason, cancelled_by` | `cg:notify-tender` |
| `tender.closed` | 归档 | `tender_id, closed_at` | `cg:notify-tender` |

> P0-1 设计原文用了 `tender.published` / `tender.prequalified` / `tender.bid_submitted`（下划线）风格，本设计**统一为点号式**（P0-1 实施时调整）。

### 5.2 P0-2 OTC（6 个 — 本设计补）

> **P0-2 设计原文几乎没显式事件**（§4.3 状态变更审计 + 直接调 notification service）。本设计补齐 6 个 P0-2 应发的事件：

| event_type | 触发时机 | payload 关键字段 | 订阅者示例 |
|-----------|---------|------------------|----------|
| **`otc.payment_plan.generated`** ⭐ | 合同审批通过 → 自动生成计划 | `plan_id, plan_code, contract_id, customer_id, total_amount, installment_count, owner_id` | `cg:notify-payment`（通知销售 + 财务）/ `cg:audit-export` |
| `otc.payment_plan.cancelled` | 计划作废 | `plan_id, contract_id, reason, cancelled_by` | `cg:notify-payment` |
| `otc.payment.record.created` | 录入回款（手动/导入） | `record_id, record_code, contract_id, customer_id, amount, payment_date, source` | `cg:notify-payment` |
| `otc.payment.received` | 回款到账确认（voucher 已生成） | `record_id, contract_id, amount, voucher_id` | `cg:notify-payment` |
| **`otc.payment.matched`** ⭐ | 自动/手动核销 | `match_id, record_id, target_type, target_id, amount, match_type` | `cg:notify-payment` |
| **`otc.payment.overdue`** ⭐ | 定时扫描发现逾期/临期 | `plan_item_id, plan_id, contract_id, customer_id, amount, days_overdue, level` | `cg:notify-payment`（发通知）/ `cg:sse-forwarder`（前端铃铛） |
| `otc.payment.match.reversed` | 核销撤销 | `match_id, record_id, reason, reversed_by` | `cg:notify-payment` |
| `otc.payment.bad_debt_candidate` | 坏账候选标记 | `plan_item_id, customer_id, amount, days_overdue, threshold` | `cg:notify-payment`（通知财务总监） |

### 5.3 P0-3 验收（9 个 — 与 P0-3 v2 §5.2 对齐 + 微调）

| event_type | 触发时机 | payload 关键字段 | 订阅者示例 |
|-----------|---------|------------------|----------|
| `acceptance.created` | 创建后 | `id, code, acceptance_type, contract_id, milestone_id` | `cg:notify-acceptance` |
| `acceptance.submitted` | `draft → submitted` | `id, code, owner_id` | `cg:notify-acceptance` |
| `acceptance.reviewed_approved` | 内部审核通过 | `id, code, reviewer_id` | `cg:notify-acceptance` |
| `acceptance.sent_to_customer` | 发送客户 | `id, code, sign_method, signer_contact` | `cg:notify-acceptance` |
| `acceptance.customer_signed` | 客户签署 | `id, signature_id, signed_at` | `cg:notify-acceptance` |
| **`acceptance.passed`** ⭐ | 整体通过 | `id, code, contract_id, milestone_id, weighted_score, trigger_config` | `cg:otc-final-invoice` ⭐ / `cg:project-close` / `cg:notify-acceptance` / `cg:sse-forwarder` |
| `acceptance.partial_passed` | 部分通过 | `id, code, contract_id, failed_items[]` | `cg:notify-acceptance` + 触发整改 ticket |
| `acceptance.failed` | 不通过 | `id, code, contract_id, rejection_reason` | `cg:notify-acceptance` + 触发回退 |
| `acceptance.archived` | 归档 | `id, code, archived_at` | `cg:notify-acceptance` |
| `acceptance.cancelled` | 取消 | `id, code, cancelled_by, reason` | `cg:notify-acceptance` |
| `acceptance.followup_triggered` | 后续动作被触发 | `id, followup_id, action_type, target_module, target_endpoint` | 链路追踪 |
| `acceptance.followup_completed` | 后续动作完成 | `id, followup_id, target_id, response` | 链路追踪 |
| `acceptance.followup_failed` | 后续动作失败 | `id, followup_id, error, retry_count` | 链路追踪 + DLQ 告警 |

> P0-3 v2 原文 14 个事件，本设计把 `customer_viewed` 合并入 `sent_to_customer`（无需独立事件，viewed_at 字段足以追踪），保留 13 个。

### 5.4 跨模块（5 个）

| event_type | 触发时机 | payload 关键字段 | 订阅者示例 |
|-----------|---------|------------------|----------|
| **`contract.approved`** ⭐ | 合同审批通过（FOIP 现有 approval_engine） | `contract_id, contract_code, customer_id, total_amount, auto_generate_payment_plan, default_terms_template_code` | `cg:otc-plan-gen` ⭐（触发 P0-2 自动建计划） |
| `contract.signed` | 客户签署 | `contract_id, signed_at, sign_method` | `cg:notify-system` |
| `contract.cancelled` | 合同取消（P1-6 cascade hook） | `contract_id, reason, cancelled_by, cascade_targets[]` | `cg:otc-plan-cancel` / `cg:acceptance-cancel` |
| `project.activated` | 项目状态 → active | `project_id, contract_id, milestone_count, owner_id` | `cg:notify-system` |
| `project.closed` | 项目关闭（`close-project` 端点） | `project_id, closed_at, closed_by, related_acceptance_ids[]` | `cg:notify-system` |
| `project.milestone.completed` | milestone.status → completed | `milestone_id, project_id, actual_date, amount` | `cg:acceptance-from-milestone`（自动建阶段验收） |

### 5.5 调度 / 运维（2 个）

| event_type | 触发时机 | payload | 订阅者 |
|-----------|---------|---------|-------|
| `system.scheduler.job.completed` | 定时任务成功 | `job_name, duration_ms, items_processed` | `cg:monitoring` |
| `system.scheduler.job.failed` | 定时任务失败 | `job_name, error, retry_count` | `cg:alert`（通知运维） |

### 5.6 事件流分区（partition_key 策略）

Redis Streams 单 stream 内全局有序，跨 stream 无序。**为保证同一实体事件顺序**：

- `partition_key` 默认 = `aggregate_type + '-' + aggregate_id`（如 `tender-5001`）
- outbox worker XADD 时把 partition_key 作为 stream key 的一部分（用 `:partition:{key}` 命名）
- 同 aggregate 的事件进同一 stream，**保证顺序**

> 例：`events:domain:tender-5001` / `events:domain:acceptance-5012` / `events:domain:plan-9001`

---

## 6. API 契约

> **基础路径**：`/api/v1/events`、`/api/v1/event-subscriptions`、`/api/v1/event-dlq`
> **鉴权**：JWT + Casbin（admin role 才能管理 subscription / DLQ）
> **错误码**：沿用 FOIP 现有 `internal/pkg/errcode` 风格（参考 P0-2 §5.6）

### 6.1 Emit 端点（业务模块调用）

> **emit 主要在服务端内部调用**（业务代码调 `EventBus.Publish`），但也提供 HTTP 端点供外部系统 / 集成测试用。

#### `POST /api/v1/events/emit`

```json
// Request
{
  "type": "tender.awarded",
  "source": "urn:foip:tender/5001",
  "subject": "tender/5001",
  "data": {
    "tender_id": 5001,
    "winner_bid_id": 8001,
    "award_amount": 5580000.00
  },
  "correlation_id": "0190f5e2-...",
  "dataschema": "urn:foip:event:tender.awarded/v1"
}

// Response 202 Accepted
{
  "code": 0,
  "data": {
    "event_id": "0190f5e2-8c3a-7891-b3e2-a4b2f8e9c1d4",
    "outbox_id": 99001,
    "status": "pending",
    "estimated_dispatch_at": "2026-06-08T16:30:01+08:00"
  },
  "message": "event accepted"
}
```

**用途**：foip-node 业务代码 / 外部系统（ERP 回调）emit 事件时用。**生产路径不推荐**（推荐直接调 Go SDK），主要给：
1. foip-node 业务代码（Node SDK 也可）
2. ERP 集成（异步事件回推）
3. 集成测试

### 6.2 Subscription 管理（CRUD）

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/event-subscriptions` | 列表（filter: subscriber_id, event_type_pattern, is_active, target_module） |
| GET | `/api/v1/event-subscriptions/:id` | 详情 |
| POST | `/api/v1/event-subscriptions` | 新建 |
| PUT | `/api/v1/event-subscriptions/:id` | 更新 |
| DELETE | `/api/v1/event-subscriptions/:id` | 软删（is_active=false，保留审计） |
| POST | `/api/v1/event-subscriptions/:id/test` | 测试投递（emit 一个 mock event，验证 endpoint 可达） |
| GET | `/api/v1/event-subscriptions/:id/stats` | 投递统计（24h 成功/失败/重试次数） |

**新建示例**：
```json
// POST /api/v1/event-subscriptions
{
  "name": "ERP 收到中标后同步 SAP",
  "subscriber_id": "cg:erp-sap-tender",
  "event_type_pattern": "tender.awarded",
  "target_module": "external_erp",
  "target_endpoint": "POST https://erp.acme.com/api/sap/tender-sync",
  "target_method": "POST",
  "idempotency_strategy": "header",
  "retry_policy": {
    "max_retries": 5,
    "backoff": "exponential",
    "initial_delay_ms": 2000,
    "max_delay_ms": 300000
  },
  "filter": {
    "data.award_amount": { ">=": 1000000 }
  },
  "is_active": true
}
```

### 6.3 Event Log 查询（可观测）

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/events` | 列表查询（filter: type, source, subject, from, to, delivery_status, correlation_id） |
| GET | `/api/v1/events/:event_id` | 单条详情（含 payload） |
| GET | `/api/v1/events/by-aggregate/:type/:id` | 实体事件历史（如 `/events/by-aggregate/tender/5001`） |
| GET | `/api/v1/events/stream` | **SSE 实时流**（按 filter 订阅） |

#### `GET /api/v1/events?type=tender.awarded&from=2026-06-01&to=2026-06-08`

```json
{
  "code": 0,
  "data": {
    "total": 23,
    "items": [
      {
        "event_id": "0190f5e2-8c3a-...",
        "type": "tender.awarded",
        "source": "urn:foip:tender/5001",
        "subject": "tender/5001",
        "occurred_at": "2026-06-08T16:30:00+08:00",
        "delivery_status": "dispatched",
        "subscriber_count": 3,
        "success_count": 3,
        "fail_count": 0,
        "stream_offset": "1695120000000-0",
        "correlation_id": "0190f5e2-8c3a-..."
      }
    ]
  }
}
```

#### `GET /api/v1/events/stream`（SSE 端点 ⭐）

> **重点**：调研报告反直觉点 14 提到的"SSE 实时推送 0 实现"——本设计**完整实现**。

```
GET /api/v1/events/stream?type=tender.*&type=acceptance.passed&aggregate_id=5001
Headers: Authorization: Bearer <jwt>

Response: 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive

data: {"id":"0190f5e2-...","type":"tender.awarded","data":{...}}

data: {"id":"0190f5e3-...","type":"acceptance.passed","data":{...}}

:heartbeat\nevent: ping\ndata: {"ts":1695120000000}\n\n
```

**SSE 实现要点**（`internal/handler/event_sse.go`）：
- 长连接，30s 发心跳保活
- 客户端断线检测（`r.Context().Done()`）
- 鉴权：JWT，过期即断
- 多 type 过滤：`type=tender.*&type=acceptance.passed`（OR 语义）
- `aggregate_id` 过滤：单实体事件流（详情页用）

### 6.4 重放 / 回放

#### `POST /api/v1/events/replay`

```json
// Request
{
  "source": "tender/5001",         // 按实体
  "from": "2026-06-01T00:00:00+08:00",
  "to": "2026-06-08T23:59:59+08:00",
  "subscriber_id": "cg:otc-final-invoice",  // 指定要重放给哪个订阅者
  "dry_run": false                // false=实际重发, true=只看会重发什么
}

// Response 202
{
  "code": 0,
  "data": {
    "replay_job_id": "rpl-12345",
    "event_count": 12,
    "estimated_completion_at": "2026-06-08T16:35:00+08:00"
  }
}
```

**实现**：
- 从 Redis Streams XRANGE 拉取时间窗内事件
- 重新入 outbox（标记 `is_replay=true`，避免去重表误判）
- 后台 job 跑投递
- 不影响已成功消费者（idempotency_key 不变 → 消费者 dedup 表查重跳过）

**用途**：
- 排查"为什么某事件没触发下游"
- 新订阅者补齐历史
- 灾备后回放

### 6.5 死信队列管理

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/event-dlq` | DLQ 列表（filter: resolution, event_type, aggregate_type, from, to） |
| GET | `/api/v1/event-dlq/:id` | 详情（含完整 payload + 错误栈） |
| POST | `/api/v1/event-dlq/:id/retry` | 手动重试（回到 outbox 重新投递） |
| POST | `/api/v1/event-dlq/:id/discard` | 永久丢弃（写 audit） |
| POST | `/api/v1/event-dlq/bulk-retry` | 批量重试（filter 选 DLQ 条目） |
| GET | `/api/v1/event-dlq/stats` | DLQ 统计（按 event_type / target_module / time 维度） |

#### `POST /api/v1/event-dlq/:id/retry`

```json
// Request
{
  "reset_retry_count": true,   // 重置 retry_count=0
  "patch_payload": {            // 可选：修复 payload 后重试
    "trigger_ref_id": 9999       // 修正错误的 ID
  },
  "note": "修正 plan_item_id 后重试"
}

// Response 202
{
  "code": 0,
  "data": {
    "new_outbox_id": 99099,
    "status": "pending_retry"
  }
}
```

---

## 7. 可靠性机制

### 7.1 事务性 Outbox 模式（核心）

> **问题**：业务事务和事件 emit 必须原子（否则"合同已建但事件没发"会断下游）。
> **方案**：业务事务和事件写入 outbox 表**同事务提交**；outbox worker 单独进程投递。

```
伪代码（Go）：

// 业务事务
err := db.Transaction(func(tx *gorm.DB) error {
    // 1. 创建合同
    if err := tx.Create(&contract).Error; err != nil {
        return err
    }
    // 2. 同步写 outbox 事件
    event := &EventOutbox{
        EventType:    "contract.approved",
        AggregateType: "contract",
        AggregateID:  contract.ID,
        Payload:      marshal(CloudEvent{...}),
        PartitionKey: fmt.Sprintf("contract-%d", contract.ID),
        Status:       "pending",
    }
    return tx.Create(event).Error
})
// ↑ 同事务；任一失败全回滚
```

**为什么不直接 XADD？**
- 业务事务 commit 失败 → 事件已经 XADD → **幽灵事件**（业务没发生但事件发了）
- XADD 失败 → 业务事务已 commit → **事件丢失**

**Outbox worker 流程**（`internal/eventbus/outbox_worker.go`）：

```
loop {
    events := SELECT * FROM event_outbox
              WHERE status = 'pending'
                AND (next_retry_at IS NULL OR next_retry_at <= NOW())
              ORDER BY id ASC
              LIMIT 100
              FOR UPDATE SKIP LOCKED;     -- 防止多 worker 重复拉

    for each event:
        stream_key := "events:domain:" + event.partition_key
        offset, err := redis.XADD(stream_key, "*", map[string]any{
            "id":            event.EventID,
            "type":          event.EventType,
            "data":          event.Payload,
            "tenant_id":     event.TenantID,
            "correlation_id": event.Headers.CorrelationID,
        })

        if err == nil:
            UPDATE event_outbox
            SET status='dispatched', dispatched_at=NOW()
            WHERE id = event.ID
        else:
            UPDATE event_outbox
            SET retry_count = retry_count + 1,
                last_error = err.Error(),
                next_retry_at = NOW() + backoff(retry_count),
                status = IF(retry_count >= max_retries, 'dlq', 'failed')
            WHERE id = event.ID
            if status='dlq':
                INSERT INTO event_dlq ...
                notify admin via channel
}
```

**关键技术点**：
- `FOR UPDATE SKIP LOCKED` — 多 worker 实例并发安全（PG 9.5+）
- 指数退避：`backoff = min(initial * 2^n, max_delay)`
- 至少 1 个 worker，监控 lag（`pending` 数量 > 1000 告警）

### 7.2 至少一次投递 + 消费者幂等

> **不变量**：Event Bus 承诺**至少一次**（at-least-once）投递，消费者必须**幂等**。

**为什么不是"恰好一次"？**
- Redis Streams 本身无全局事务；至少一次是现实可达成的"最强保证"
- 业务幂等由消费者保证（业务事实：同一 event_id 被消费多次 = 执行一次）

**消费者幂等实现**（3 层）：

1. **L1：去重表**（`system.event_dedup`）
   - 消费前 `INSERT INTO event_dedup (event_id, subscriber_id) VALUES (...) ON CONFLICT DO NOTHING`
   - 冲突 → 跳过（`result='skipped'`）
   - 不冲突 → 处理

2. **L2：业务幂等键**（HTTP header `X-Idempotency-Key`）
   - 跨服务调用传 idempotency_key
   - 接收方按 key 查重（接受已成功的响应）
   - P0-3 验收 `acceptance_followup.idempotency_key` 已示范

3. **L3：业务状态机守卫**
   - 即使重复调用，状态机检查会拒绝（"已通过的验收不能再签"）
   - 兜底：业务事实表的状态变化本身是幂等的

**消费者处理流程**：

```
func (h *Handler) Handle(ctx context.Context, event CloudEvent) error {
    // L1: dedup check
    inserted, err := dedupRepo.TryInsert(ctx, event.ID, h.SubscriberID)
    if err != nil { return err }
    if !inserted {
        log.Info("event already processed, skip", event.ID)
        return nil  // 幂等跳过
    }

    // L2: business processing (may call external API with X-Idempotency-Key)
    err = h.processBusiness(ctx, event)
    if err != nil {
        // 失败：更新 dedup result='failed', 触发重试
        dedupRepo.UpdateResult(ctx, event.ID, h.SubscriberID, "failed", err.Error())
        return err
    }

    // 成功
    dedupRepo.UpdateResult(ctx, event.ID, h.SubscriberID, "success", "")
    return nil
}
```

### 7.3 重试策略

| 参数 | 默认值 | 说明 | 可按 event_type 覆盖 |
|------|--------|------|---------------------|
| `max_retries` | 3 | 最大重试次数 | ✅（在 `event_subscription.retry_policy`） |
| `initial_delay_ms` | 1000 | 初始退避 | ✅ |
| `max_delay_ms` | 60000 | 最大退避（60s） | ✅ |
| `backoff` | `exponential` | 指数 / 线性 / 固定 | ✅ |
| `jitter` | `0.1` | 抖动比例（防雷击） | ✅（默认 10%） |

**重试调度**（Redis Streams XPENDING + XCLAIM）：
- worker A 读消息后崩溃 → 消息进入 PEL（pending entries list）
- 30s 后 worker B `XAUTOCLAIM` 接管（防"长死"消费者）
- 超过 `max_retries` 仍未 ack → 走 DLQ

### 7.4 死信队列（DLQ）

**触发条件**：
- 业务处理失败 + 重试次数耗尽
- 消息被识别为"毒丸"（payload 解析失败、schema 不匹配等）
- 管理员手动 `park`（怀疑问题但不想让 worker 一直重试）

**DLQ 处理流程**：
```
投递失败 + retry_count >= max_retries
   ↓
INSERT INTO system.event_dlq (复制 outbox 全部字段 + dlq_reason)
   ↓
UPDATE outbox SET status='dlq'
   ↓
1. 通知管理员（飞书 / 邮件 / in_app）
2. 在 admin DLQ 工作台显示
3. 管理员选择:
   a. retry（重置 retry_count，回 outbox 重新投递）
   b. discard（永久丢弃，写 audit）
   c. fix payload + retry（修复 payload 后重试）
```

**DLQ 不自动清理**（管理员手动处理），按 tenant 隔离。

### 7.5 顺序保证

| 维度 | 保证策略 |
|------|---------|
| 同 aggregate 内事件 | ✅ 严格按时间顺序（partition_key 相同 → 同 stream → Redis Stream 内有序） |
| 跨 aggregate | ❌ 不保证（业务上不需要） |
| 同 consumer group 内 | ✅ 同一 stream 内的消息分配给 group 中一个消费者（XREADGROUP 语义） |
| 跨 consumer group | ❌ 独立处理，无顺序保证 |

**反例**：业务上不能跨 aggregate 假设顺序（如"先收到 tender.awarded 再收到 acceptance.passed"可能乱序），但**验收事件触发 OTC 调用的链路不依赖**（各自有 `aggregate_id`，独立处理）。

### 7.6 监控指标

```go
// Prometheus 指标
var (
    outboxPendingGauge = prometheus.NewGauge(prometheus.GaugeOpts{
        Name: "eventbus_outbox_pending_total",
        Help: "Number of events pending in outbox",
    })
    outboxDispatchedCounter = prometheus.NewCounterVec(prometheus.CounterOpts{
        Name: "eventbus_outbox_dispatched_total",
        Help: "Number of events dispatched",
    }, []string{"event_type", "partition_key"})
    outboxDLQCounter = prometheus.NewCounterVec(prometheus.CounterOpts{
        Name: "eventbus_outbox_dlq_total",
        Help: "Number of events went to DLQ",
    }, []string{"event_type", "reason"})
    consumeLatencyHistogram = prometheus.NewHistogramVec(prometheus.HistogramOpts{
        Name:    "eventbus_consume_latency_seconds",
        Help:    "Consumer processing latency",
        Buckets: prometheus.DefBuckets,
    }, []string{"subscriber_id", "event_type"})
    dedupSkipCounter = prometheus.NewCounter(prometheus.CounterOpts{
        Name: "eventbus_dedup_skip_total",
        Help: "Number of events skipped due to dedup",
    })
)
```

---

## 8. 与 FOIP 现有栈的集成

### 8.1 foip-node（Node BFF）

**新增依赖**：
```json
// foip-node/package.json
{
  "dependencies": {
    "ioredis": "^5.4.1"
  }
}
```

**EventBus Helper**（`foip-node/lib/eventbus.js`）：

```javascript
// 封装 emit 接口，业务代码统一调
const Redis = require('ioredis');
const { v7: uuidv7 } = require('uuid');

class EventBus {
  constructor(opts = {}) {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: process.env.REDIS_PORT || 6379,
      db: 1,  // Event Bus 专用 DB
    });
    this.outboxTable = 'system_event_outbox';
  }

  /**
   * 业务代码调这个方法 emit 事件
   * 内部走 PostgreSQL outbox 表（同事务）→ outbox worker 投递
   */
  async emit({ type, source, subject, data, correlationId, db }) {
    const eventId = uuidv7();
    const partitionKey = `${subject.split('/')[0]}-${subject.split('/')[1]}`;
    const payload = {
      id: eventId,
      type,
      source,
      subject,
      specversion: '1.0',
      time: new Date().toISOString(),
      datacontenttype: 'application/json',
      tenant_id: db.getTenantId(),  // 从 db ctx 取
      correlation_id: correlationId || eventId,
      data,
    };

    // 关键：与业务事务同事务
    // foip-node 用 better-sqlite3，事务是同步的
    // 调用方需在事务内调 emit，传 tx handle
    db.tx.prepare(`
      INSERT INTO ${this.outboxTable} (
        tenant_id, aggregate_type, aggregate_id, event_type, event_id,
        payload, partition_key, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      db.getTenantId(),
      payload.data.aggregate_type || subject.split('/')[0],
      payload.data.aggregate_id || 0,
      type,
      eventId,
      JSON.stringify(payload),
      partitionKey
    );

    return { event_id: eventId, status: 'pending' };
  }
}

module.exports = new EventBus();
```

**集成示例**（`foip-node/server.js` 现有 endpoint 改造）：

```javascript
// 改造前：
app.post('/api/v1/sales/tenders/:id/to-contract', async (req, res) => {
  const tx = db.transaction(() => {
    const contract = db.prepare('INSERT INTO contracts ...').run(...);
    db.prepare('INSERT INTO notifications ...').run(...);  // 散落的"事件"
    return contract;
  });
  // ...
});

// 改造后（统一走 EventBus）：
app.post('/api/v1/sales/tenders/:id/to-contract', async (req, res) => {
  const tx = db.transaction(() => {
    const contract = db.prepare('INSERT INTO contracts ...').run(...);

    // emit 事件（统一入口）
    eventbus.emit({
      type: 'contract.approved',
      source: `urn:foip:contract/${contract.id}`,
      subject: `contract/${contract.id}`,
      data: {
        contract_id: contract.id,
        contract_code: contract.code,
        customer_id: contract.customer_id,
        total_amount: contract.total_amount,
        auto_generate_payment_plan: true,
      },
      correlationId: req.headers['x-correlation-id'] || uuidv7(),
      db,
    });

    return contract;
  });
  // ...
});
```

### 8.2 foip-server（Go 后端）

**新增依赖**：
```go
// go.mod
require (
    github.com/redis/go-redis/v9 v9.5.0  // 新增
)
```

**EventBus 包结构**（`internal/eventbus/`）：

```
foip-server/internal/eventbus/
├── publisher.go              # EventBus.Publish() 业务调
├── consumer.go               # 消费框架（注册 handler + 启动 worker）
├── outbox_worker.go          # outbox → Redis Stream 投递
├── handler.go                # 内置 handler 集合（FinalInvoiceHandler 等）
├── cloud_event.go            # CloudEvent 结构 + Marshal/Unmarshal
├── retry.go                  # 指数退避算法
├── metrics.go                # Prometheus 指标
├── config.go                 # 配置加载
└── sub_*.go                  # 各订阅者实现（sub_otc.go / sub_project.go / sub_notify.go）
```

**Publisher 接口**（`internal/eventbus/publisher.go`）：

```go
package eventbus

import (
    "context"
    "github.com/soulb/foip-server/internal/model"
    "gorm.io/gorm"
)

type Publisher interface {
    // 在业务事务内调（tx 与 outbox 同事务）
    PublishInTx(ctx context.Context, tx *gorm.DB, evt CloudEvent) error
    // 非事务场景（少数，如系统 cron）用，独立事务
    Publish(ctx context.Context, evt CloudEvent) error
}

type CloudEvent struct {
    ID            string                 `json:"id"`
    Source        string                 `json:"source"`
    Type          string                 `json:"type"`
    SpecVersion   string                 `json:"specversion"`
    Time          time.Time              `json:"time"`
    DataContentType string               `json:"datacontenttype"`
    DataSchema    string                 `json:"dataschema,omitempty"`
    Subject       string                 `json:"subject,omitempty"`
    TenantID      int64                  `json:"tenant_id"`
    CorrelationID string                 `json:"correlation_id"`
    Data          map[string]interface{} `json:"data"`
}

// 默认实现
type outboxPublisher struct {
    db *gorm.DB
}

func (p *outboxPublisher) PublishInTx(ctx context.Context, tx *gorm.DB, evt CloudEvent) error {
    aggregateType, aggregateID := parseSubject(evt.Subject)
    return tx.Create(&model.EventOutbox{
        TenantID:      evt.TenantID,
        AggregateType: aggregateType,
        AggregateID:   aggregateID,
        EventType:     evt.Type,
        EventID:       evt.ID,
        Payload:       marshalPayload(evt),
        PartitionKey:  fmt.Sprintf("%s-%d", aggregateType, aggregateID),
        Status:        "pending",
    }).Error
}
```

**Consumer 接口**（`internal/eventbus/consumer.go`）：

```go
package eventbus

type HandlerFunc func(ctx context.Context, evt CloudEvent) error

type ConsumerGroup struct {
    GroupID     string
    StreamKey   string  // "events:domain:*" (模式匹配)
    Handler     HandlerFunc
    RetryPolicy RetryPolicy
}

// 在 init() 注册
func RegisterConsumerGroup(cg ConsumerGroup) {
    globalRegistry = append(globalRegistry, cg)
}

// 启动 consumer worker（阻塞）
func StartConsumers(ctx context.Context, redis *redis.Client) error {
    for _, cg := range globalRegistry {
        go cg.run(ctx, redis)
    }
    return nil
}
```

**内置 handler 迁移**（P0-3 v2 §5.4 的 7 个 handler 改用本设计）：

```go
// internal/eventbus/handler/final_invoice.go
// 把 P0-3 验收的 FinalInvoiceHandler 从 P0-3 模块迁出来，放 EventBus 内置 handler
// 这样 P0-3 / P0-2 / 任何模块都能复用

func init() {
    eventbus.RegisterConsumerGroup(eventbus.ConsumerGroup{
        GroupID:   "cg:otc-final-invoice",
        StreamKey: "events:domain:acceptance-*",  // 监听 acceptance aggregate
        Handler:   handleFinalInvoice,
        RetryPolicy: eventbus.RetryPolicy{
            MaxRetries:    3,
            InitialDelay:  1 * time.Second,
            MaxDelay:      60 * time.Second,
            Backoff:       "exponential",
        },
    })
}

func handleFinalInvoice(ctx context.Context, evt eventbus.CloudEvent) error {
    if evt.Type != "acceptance.passed" { return nil }

    // L1: dedup
    if !dedup.TryInsert(ctx, evt.ID, "cg:otc-final-invoice") {
        return nil  // 已处理
    }

    // 调 P0-2 真实 API
    body, _ := json.Marshal(map[string]interface{}{
        "trigger_type":   "acceptance",
        "trigger_ref_id": evt.Data["acceptance_id"],
        "triggered_at":   evt.Time,
    })
    req, _ := http.NewRequest("POST",
        fmt.Sprintf("%s/api/v1/finance-ar/payment-plans/items/%v/refresh-from-trigger",
            os.Getenv("FOIP_SERVER_URL"),
            evt.Data["trigger_ref_id"]),
        bytes.NewReader(body))
    req.Header.Set("X-Idempotency-Key", fmt.Sprintf("acceptance-%v-final-invoice", evt.Data["acceptance_id"]))

    resp, err := http.DefaultClient.Do(req)
    if err != nil { return err }  // → 重试
    defer resp.Body.Close()
    if resp.StatusCode >= 500 { return fmt.Errorf("5xx: %d", resp.StatusCode) }
    if resp.StatusCode == 422 {
        // 业务错误：写 followup.failed, 不重试
        return eventbus.PermanentError{Err: errors.New("business rule violation")}
    }
    return nil
}
```

### 8.3 foip-web（前端）

**前端不需要新增包**——通过 EventBus 的 SSE 端点消费事件。

**改造 foip-web 现有铃铛组件**（如果存在）：

```typescript
// src/utils/eventStream.ts
export class EventStream {
  private es: EventSource;

  connect(filter: { type?: string[]; aggregateId?: string }) {
    const params = new URLSearchParams();
    if (filter.type) filter.type.forEach(t => params.append('type', t));
    if (filter.aggregateId) params.append('aggregate_id', filter.aggregateId);

    this.es = new EventSource(`/api/v1/events/stream?${params}`, {
      withCredentials: true,
    });

    this.es.onmessage = (e) => {
      const event = JSON.parse(e.data);
      // 派发到业务 store
      eventStore.handleEvent(event);
    };

    this.es.onerror = (e) => {
      console.error('SSE error', e);
      // 重连逻辑（指数退避）
    };
  }

  disconnect() {
    this.es?.close();
  }
}
```

**使用**（铃铛组件）：

```typescript
// src/components/NotificationBell.tsx
useEffect(() => {
  const stream = new EventStream();
  stream.connect({
    type: [
      'tender.awarded',
      'acceptance.passed',
      'otc.payment.overdue',
      'contract.approved',
    ]
  });
  return () => stream.disconnect();
}, []);

// 渲染未读数（来自 eventStore）
const unread = useEventStore(s => s.unreadCount);
```

### 8.4 跟现有 `system.notifications` 表的关系

> **关键澄清**：Event Bus 是**生产者**，现有 `system.notifications` 是**消费者之一**。

```
业务模块 → EventBus → outbox → Redis Streams
                                  │
                                  ├─→ 通知订阅者（cg:notify-*）→ 写 system.notifications → 现有通知中心
                                  ├─→ OTC 订阅者（cg:otc-final-invoice）→ 调 P0-2 API
                                  ├─→ Project 订阅者（cg:project-close）→ 调 project API
                                  └─→ SSE forwarder → 前端铃铛
```

**改造**：
- P0-1 / P0-3 现有 `notificationService.Create(...)` 调用 → 改为 `eventbus.Publish(...)`，由"通知订阅者"统一写 notifications 表
- 保持 `system.notifications` 表 schema 不变
- `notification.biz_type` 枚举继续用（每条事件可映射一种 biz_type）

### 8.5 跟 P0-3 通知中枢的契约

> **契约**：P1-1 Event Bus 是**上游生产者**，P1-3 通知中枢是**下游消费者**之一。

- P1-1 不管"通知怎么展示、优先级、红点逻辑"——那是 P1-3 通知中枢的事
- P1-1 只负责"事件可靠投递"
- P1-3 通知中枢订阅高频 event_type（`tender.*` / `acceptance.*` / `otc.payment.*`），把事件归一化为"通知"，写 `system.notifications`，再下发到前端

> P1-1 / P1-3 协同点见 §10 衔接 + `deliverable.md` 100 字摘要。

---

## 9. 关键 UI 页面

> **前端栈**：React 18 + Ant Design 5 + ProComponents + Tailwind（沿用 P0 风格）
> **路径前缀**：`/admin/event-bus/*`（admin 角色）

### 9.1 页面清单

| Path | 页面 | 关键组件 | 数据来源 |
|------|------|---------|---------|
| `/admin/event-bus/stream` | **事件流监控**（实时滚动） | 实时列表（最近 N 分钟） + 过滤栏 + 状态徽标 | `GET /events` (5s 轮询) + `SSE /events/stream` |
| `/admin/event-bus/catalog` | **事件类型目录**（树形结构） | Tree 组件 + 详情 Drawer + JSON Schema 预览 | 静态 + `GET /events?type=*` |
| `/admin/event-bus/subscriptions` | **订阅管理**（CRUD） | ProTable + 抽屉表单 + 模式匹配预览 | `GET/PUT/POST/DELETE /event-subscriptions` |
| `/admin/event-bus/dlq` | **死信队列工作台** | 列表 + 详情 Drawer + 重试/丢弃/修复弹窗 | `GET/POST /event-dlq` |
| `/admin/event-bus/replay` | **事件重放工具** | 时间窗选择 + 实体选择 + 订阅者多选 + dry-run 预览 | `POST /events/replay` |
| `/admin/event-bus/trace/:correlation_id` | **链路追踪** | 时间线（按时间顺序展示跨模块事件） | `GET /events?correlation_id=...` |

### 9.2 事件流监控页布局

```
┌──────────────────────────────────────────────────────────────────┐
│ 事件流监控 [暂停] [导出] [过滤 ▼]                                │
├──────────────────────────────────────────────────────────────────┤
│ 过滤: [类型 ▼] [来源模块 ▼] [时间窗: 最近 5 分钟] [关联ID ___]   │
│        [✓ 自动滚动] [刷新率: 5s]                                  │
├──────────────────────────────────────────────────────────────────┤
│ ● 16:30:01  tender.awarded      tender/5001   3/3 ✓   [+查看]   │
│ ● 16:30:02  acceptance.passed   accept/5012   2/2 ✓   [+查看]   │
│ ● 16:30:05  otc.payment.overdue  plan/9001    1/1 ✓   [+查看]   │
│ ● 16:30:08  tender.published    tender/5002   1/1 ⏳  [+查看]   │
│ ● 16:30:12  otc.payment.matched record/5678   0/0 ✗→DLQ [+查看] │
│ ...                                                              │
└──────────────────────────────────────────────────────────────────┘
```

**实时数据流**：
1. 打开页面 → 后端 SSE `/events/stream` 长连接
2. 新事件 → 推到顶部（自动滚动）
3. 暂停 → 暂停 SSE，但仍可手动刷新
4. 点击行 → 抽屉显示完整 payload + 投递详情

### 9.3 死信队列工作台布局

```
┌──────────────────────────────────────────────────────────────────┐
│ 死信队列 [批量重试] [批量丢弃] [统计 ▼]                           │
├──────────────────────────────────────────────────────────────────┤
│ 过滤: [状态: pending ▼] [类型 ▼] [时间: 24h ▼]                   │
├──────────────────────────────────────────────────────────────────┤
│ □ 事件ID          类型              错误           重试  入队时间  │
│ □ 0190f5e4-...  acceptance.passed  404 not found  3    16:30:12  │
│ □ 0190f5e5-...  otc.payment.matched  5xx timeout  3    16:25:08  │
│ □ 0190f5e6-...  tender.awarded     422 rule      3    16:20:15  │
└──────────────────────────────────────────────────────────────────┘
```

**单条详情**（Drawer 打开）：

```
┌────────────────────────────────────────────────┐
│ DLQ #99001 - acceptance.passed                 │
├────────────────────────────────────────────────┤
│ 事件 ID: 0190f5e4-...                          │
│ 原始时间: 2026-06-08 16:30:00                  │
│ 入 DLQ: 2026-06-08 16:30:12 (12s 后)          │
│ 重试次数: 3 / 3                                │
│ 错误: POST /api/v1/finance-ar/... 404         │
│                                                │
│ Payload:                                       │
│ ┌──────────────────────────────────────────┐  │
│ │ { "id":..., "data": {...} }              │  │
│ └──────────────────────────────────────────┘  │
│                                                │
│ [重试]  [编辑 payload 后重试]  [永久丢弃]       │
└────────────────────────────────────────────────┘
```

### 9.4 链路追踪页布局

```
┌──────────────────────────────────────────────────────────────────┐
│ 链路追踪 - correlation_id: 0190f5e2-...                          │
│ 业务对象: tender/5001 (智慧政务平台建设项目)                       │
│ 开始: 16:30:00  持续: 5m23s  事件总数: 8  失败: 1                │
├──────────────────────────────────────────────────────────────────┤
│ ⏱ 0s    tender.awarded        tender/5001        3/3 ✓          │
│ ⏱ 1s    notification.sent     user/1001         1/1 ✓          │
│ ⏱ 2s    contract.approved     contract/9001     2/2 ✓          │
│ ⏱ 3s    otc.payment_plan.generated plan/9001   1/1 ✓          │
│ ⏱ 4s    acceptance.created    accept/5012       1/1 ✓          │
│ ⏱ 5s    acceptance.submitted  accept/5012       0/0 ✓          │
│ ⏱ 5m    acceptance.passed     accept/5012       0/0 ✓          │
│ ⏱ 5m1s  acceptance.passed.cg:otc-final-invoice 1/1 ✗→DLQ       │
│   └─ 错误: 404 not found (target_endpoint: POST /.../items/...)│
│ ⏱ 5m23s otc.payment_plan.refresh item/90011  (waiting)         │
└──────────────────────────────────────────────────────────────────┘
```

**价值**：业务 + 架构 排查"端到端"事件链路用，比单纯看 `system.audit_logs` 直观 10 倍。

---

## 10. 可配置化设计

> **中大型通用 = 默认够用 + 关键路径可调**

### 10.1 配置层级

| 层级 | 配置项 | 默认 | 谁可改 | 存储位置 |
|------|-------|------|-------|---------|
| **全局** | 事件保留期 | 7 天 | 平台运维 | `system.tenant_config` key=`event.retention_days` |
| 全局 | 投递 worker 数量 | 4 | 平台运维 | `system.tenant_config` key=`eventbus.worker_count` |
| 全局 | 投递 batch 大小 | 100 | 平台运维 | `system.tenant_config` key=`eventbus.batch_size` |
| 全局 | DLQ 自动告警阈值 | 10 条/小时 | 平台运维 | `system.tenant_config` key=`eventbus.dlq_alert_threshold` |
| **租户** | 租户级保留期 | 继承全局 | 租户 admin | `system.tenant_config` key=`event.retention_days.{tenant_id}` |
| **订阅** | 重试参数 | 见 §7.3 | 业务配置 | `system.event_subscription.retry_policy` JSONB |
| 订阅 | 过滤条件 | 无 | 业务配置 | `system.event_subscription.filter` JSONB |
| **事件类型** | schema URI | 固定 | 不允许改 | 静态代码（避免漂移） |

### 10.2 关键配置项详解

| 配置 | 默认 | 存储 | 调整影响 | 备注 |
|------|------|------|---------|------|
| `event.retention_days` | 7 | tenant_config | 短：合规风险；长：存储增长 | event_log 表按此清理 |
| `eventbus.outbox.batch_size` | 100 | tenant_config | 大：吞吐高，事务久 | worker 一次拉多少 |
| `eventbus.outbox.poll_interval_ms` | 500 | tenant_config | 小：实时高，CPU 高 | 空闲时轮询间隔 |
| `eventbus.worker.count` | 4 | tenant_config | 多：吞吐高，PG 锁竞争 | 进程内 goroutine 数 |
| `eventbus.consumer.claim_timeout_ms` | 30000 | tenant_config | 短：长事务易被抢 | XAUTOCLAIM 超时 |
| `eventbus.dlq.max_retry_count` | 3 | tenant_config | 改后只影响新订阅 | 全局兜底 |
| `eventbus.sse.heartbeat_interval_s` | 30 | tenant_config | 长：连接多；短：带宽 | SSE 心跳 |
| `eventbus.dedup.retention_days` | 30 | tenant_config | 短：可能漏过去重 | dedup 表清理 |
| `eventbus.subscription.filter` | `{}` | event_subscription | - | 单订阅过滤 |

### 10.3 默认 vs 覆盖的边界

| 项 | 模式 | 理由 |
|---|------|------|
| 事件 schema（必含字段） | **硬编码** | CloudEvents 1.0 标准 |
| 事件命名规范 | **硬编码** | 一致性 > 灵活性 |
| 保留期 | 配置 | 合规 / 存储平衡 |
| 重试参数 | 配置（可按订阅覆盖） | 业务差异（如 ERP 同步可重试 10 次） |
| 过滤条件 | 配置 | 减少不必要投递 |
| 投递策略（同步/异步） | **硬编码** | 全部走 outbox 异步 |
| 顺序保证（同 aggregate） | **硬编码** | Redis Stream 特性 |
| 投递 worker 数量 | 配置 | 性能调优 |

---

## 11. 代码骨架（关键接口与 DDL）

### 11.1 DDL（关键表）

```sql
-- foip-server/migrations/005_event_bus.sql
-- (P0-D 共享前置 + P1-1 扩展)

-- ====== P0-D 已规划：event_outbox ======
CREATE TABLE system.event_outbox (
    id              BIGINT PRIMARY KEY,
    tenant_id       BIGINT NOT NULL,
    aggregate_type  VARCHAR(64) NOT NULL,
    aggregate_id    BIGINT NOT NULL,
    event_type      VARCHAR(128) NOT NULL,
    event_id        VARCHAR(64) NOT NULL UNIQUE,
    payload         JSONB NOT NULL,
    headers         JSONB NOT NULL DEFAULT '{}',
    partition_key   VARCHAR(128) NOT NULL,
    target_stream   VARCHAR(128) NOT NULL DEFAULT 'events:domain',
    status          VARCHAR(32) NOT NULL DEFAULT 'pending',
    retry_count     INT NOT NULL DEFAULT 0,
    last_error      TEXT,
    next_retry_at   TIMESTAMPTZ,
    dispatched_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (status IN ('pending', 'dispatched', 'failed', 'dlq')),
    CHECK (retry_count >= 0 AND retry_count <= 10)
);
CREATE INDEX idx_outbox_pending ON system.event_outbox(status, next_retry_at)
    WHERE status IN ('pending', 'failed');
CREATE INDEX idx_outbox_aggregate ON system.event_outbox(tenant_id, aggregate_type, aggregate_id, created_at DESC);

-- ====== P0-D 已规划：event_dlq ======
CREATE TABLE system.event_dlq (
    id              BIGINT PRIMARY KEY,
    tenant_id       BIGINT NOT NULL,
    outbox_id       BIGINT NOT NULL,
    event_id        VARCHAR(64) NOT NULL,
    aggregate_type  VARCHAR(64) NOT NULL,
    aggregate_id    BIGINT NOT NULL,
    event_type      VARCHAR(128) NOT NULL,
    payload         JSONB NOT NULL,
    last_error      TEXT NOT NULL,
    retry_count     INT NOT NULL,
    dlq_reason      VARCHAR(32) NOT NULL,
    resolution      VARCHAR(32) NOT NULL DEFAULT 'pending',
    resolved_by     BIGINT,
    resolved_at     TIMESTAMPTZ,
    resolution_note TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_dlq_pending ON system.event_dlq(tenant_id, resolution, created_at DESC)
    WHERE resolution = 'pending';

-- ====== P1-1 新增：event_subscription ======
CREATE TABLE system.event_subscription (
    id                    BIGINT PRIMARY KEY,
    tenant_id             BIGINT NOT NULL DEFAULT 1,
    name                  VARCHAR(128) NOT NULL,
    subscriber_id         VARCHAR(64) NOT NULL,
    event_type_pattern    VARCHAR(256) NOT NULL,
    target_module         VARCHAR(32) NOT NULL,
    target_endpoint       VARCHAR(256) NOT NULL,
    target_method         VARCHAR(8) NOT NULL DEFAULT 'POST',
    idempotency_strategy  VARCHAR(32) NOT NULL DEFAULT 'header',
    retry_policy          JSONB NOT NULL DEFAULT '{}',
    filter                JSONB NOT NULL DEFAULT '{}',
    is_active             BOOLEAN NOT NULL DEFAULT TRUE,
    description           TEXT,
    created_by            BIGINT NOT NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at            TIMESTAMPTZ
);
CREATE INDEX idx_subscription_active ON system.event_subscription(tenant_id, is_active)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_subscription_subscriber ON system.event_subscription(subscriber_id, is_active);

-- 预置 seed（§3.4 表）
INSERT INTO system.event_subscription (tenant_id, name, subscriber_id, event_type_pattern, target_module, target_endpoint, created_by) VALUES
(0, 'OTC 收到验收通过后刷新 due_date', 'cg:otc-final-invoice', 'acceptance.passed', 'finance_ar',
 'POST /api/v1/finance-ar/payment-plans/items/{trigger_ref_id}/refresh-from-trigger', 1),
(0, 'OTC 收到合同审批通过后生成回款计划', 'cg:otc-plan-gen', 'contract.approved', 'finance_ar',
 'POST /api/v1/finance-ar/payment-plans/from-contract/{trigger_ref_id}', 1),
(0, '项目收到验收通过后请求关闭', 'cg:project-close', 'acceptance.passed', 'project',
 'POST /api/v1/project/projects/{trigger_ref_id}/request-close', 1),
(0, '通知中心订阅所有 tender 事件', 'cg:notify-tender', 'tender.*', 'notification',
 'INTERNAL notification.write', 1),
(0, '通知中心订阅所有 acceptance 事件', 'cg:notify-acceptance', 'acceptance.*', 'notification',
 'INTERNAL notification.write', 1),
(0, '通知中心订阅所有 payment 事件', 'cg:notify-payment', 'otc.payment.*', 'notification',
 'INTERNAL notification.write', 1),
(0, 'SSE 转发器订阅高频事件', 'cg:sse-forwarder', 'acceptance.*', 'sse',
 'INTERNAL sse.broadcast', 1);

-- ====== P1-1 新增：event_log ======
CREATE TABLE system.event_log (
    id                BIGINT PRIMARY KEY,
    tenant_id         BIGINT NOT NULL,
    event_id          VARCHAR(64) NOT NULL,
    aggregate_type    VARCHAR(64) NOT NULL,
    aggregate_id      BIGINT NOT NULL,
    event_type        VARCHAR(128) NOT NULL,
    source_module     VARCHAR(64) NOT NULL,
    payload_summary   VARCHAR(512),
    payload_size      INT,
    correlation_id    VARCHAR(64),
    occurred_at       TIMESTAMPTZ NOT NULL,
    logged_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    delivery_status   VARCHAR(32) NOT NULL,
    subscriber_count  INT NOT NULL DEFAULT 0,
    success_count     INT NOT NULL DEFAULT 0,
    fail_count        INT NOT NULL DEFAULT 0,
    stream_offset     VARCHAR(32)
);
CREATE INDEX idx_event_log_type_time ON system.event_log(tenant_id, event_type, occurred_at DESC);
CREATE UNIQUE INDEX uq_event_log_id ON system.event_log(event_id);
CREATE INDEX idx_event_log_aggregate ON system.event_log(aggregate_type, aggregate_id, occurred_at);
CREATE INDEX idx_event_log_correlation ON system.event_log(correlation_id);

-- ====== P1-1 新增：event_dedup ======
CREATE TABLE system.event_dedup (
    id              BIGINT PRIMARY KEY,
    event_id        VARCHAR(64) NOT NULL,
    subscriber_id   VARCHAR(64) NOT NULL,
    processed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    result          VARCHAR(32) NOT NULL,
    result_detail   TEXT,
    UNIQUE (event_id, subscriber_id)
);
CREATE INDEX idx_dedup_processed ON system.event_dedup(processed_at);

-- ====== 默认配置（写 tenant_config）=======
INSERT INTO system.tenant_config (tenant_id, key, value) VALUES
(0, 'event.retention_days', '7'),
(0, 'eventbus.worker.count', '4'),
(0, 'eventbus.outbox.batch_size', '100'),
(0, 'eventbus.outbox.poll_interval_ms', '500'),
(0, 'eventbus.consumer.claim_timeout_ms', '30000'),
(0, 'eventbus.dlq.max_retry_count', '3'),
(0, 'eventbus.sse.heartbeat_interval_s', '30'),
(0, 'eventbus.dedup.retention_days', '30'),
(0, 'eventbus.dlq_alert_threshold', '10');
```

### 11.2 Go 关键接口（不写完整实现）

```go
// internal/eventbus/publisher.go
package eventbus

import (
    "context"
    "github.com/redis/go-redis/v9"
    "gorm.io/gorm"
)

type Publisher interface {
    PublishInTx(ctx context.Context, tx *gorm.DB, evt CloudEvent) error
    Publish(ctx context.Context, evt CloudEvent) error
}

type CloudEvent struct {
    ID              string                 `json:"id"             binding:"required"`
    Source          string                 `json:"source"         binding:"required"`
    Type            string                 `json:"type"           binding:"required"`
    SpecVersion     string                 `json:"specversion"    binding:"required"`
    Time            time.Time              `json:"time"           binding:"required"`
    DataContentType string                 `json:"datacontenttype" binding:"required"`
    DataSchema      string                 `json:"dataschema,omitempty"`
    Subject         string                 `json:"subject,omitempty"`
    TenantID        int64                  `json:"tenant_id"      binding:"required"`
    CorrelationID   string                 `json:"correlation_id" binding:"required"`
    Data            map[string]interface{} `json:"data"           binding:"required"`
}

func NewPublisher(db *gorm.DB, redis *redis.Client) Publisher {
    return &outboxPublisher{db: db, redis: redis}
}

// internal/eventbus/consumer.go
type HandlerFunc func(ctx context.Context, evt CloudEvent) error

type RetryPolicy struct {
    MaxRetries    int           `json:"max_retries"`
    InitialDelay  time.Duration `json:"initial_delay"`
    MaxDelay      time.Duration `json:"max_delay"`
    Backoff       string        `json:"backoff"` // exponential/linear/fixed
    JitterRatio   float64       `json:"jitter_ratio"`
}

type ConsumerGroup struct {
    GroupID     string
    StreamPattern string  // "events:domain:*" 或 "events:domain:acceptance-*"
    Handler     HandlerFunc
    RetryPolicy RetryPolicy
}

func RegisterConsumerGroup(cg ConsumerGroup) {
    globalRegistry = append(globalRegistry, cg)
}

func StartConsumers(ctx context.Context, redis *redis.Client) error {
    for _, cg := range globalRegistry {
        go cg.run(ctx, redis)
    }
    return nil
}

// internal/eventbus/outbox_worker.go
type OutboxWorker struct {
    db          *gorm.DB
    redis       *redis.Client
    batchSize   int
    pollInterval time.Duration
    workerCount int
}

func (w *OutboxWorker) Run(ctx context.Context) error {
    // 主循环：
    // 1. SELECT FOR UPDATE SKIP LOCKED 拉 batch_size 条 pending
    // 2. XADD 到对应 stream
    // 3. UPDATE status=dispatched 或 retry_count++/status=failed/dlq
    // 4. INSERT INTO event_log
    // 5. sleep poll_interval
    return nil
}
```

### 11.3 Node 关键接口

```javascript
// foip-node/lib/eventbus.js
const Redis = require('ioredis');
const { v7: uuidv7 } = require('uuid');

class EventBus {
  constructor({ redis, outboxTable = 'system_event_outbox' }) {
    this.redis = redis || new Redis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: process.env.REDIS_PORT || 6379,
      db: 1,
    });
    this.outboxTable = outboxTable;
  }

  /**
   * Emit event in current transaction
   * @param {Object} db - better-sqlite3 db handle
   * @param {Object} evt - { type, source, subject, data, correlationId }
   * @returns {{event_id: string, status: string}}
   */
  emit(db, { type, source, subject, data, correlationId }) {
    const eventId = uuidv7();
    const [aggType, aggId] = subject.split('/');
    const partitionKey = `${aggType}-${aggId}`;
    const tenantId = db.getTenantId();

    const cloudEvent = {
      id: eventId,
      type,
      source,
      subject,
      specversion: '1.0',
      time: new Date().toISOString(),
      datacontenttype: 'application/json',
      tenant_id: tenantId,
      correlation_id: correlationId || eventId,
      data,
    };

    // 同事务（调用方需在 db.transaction 内调）
    db.prepare(`
      INSERT INTO ${this.outboxTable} (
        tenant_id, aggregate_type, aggregate_id, event_type, event_id,
        payload, partition_key, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      tenantId, aggType, parseInt(aggId), type, eventId,
      JSON.stringify(cloudEvent), partitionKey
    );

    return { event_id: eventId, status: 'pending' };
  }

  // SSE 客户端（foip-web 也可用）
  subscribe({ type, aggregateId, onEvent }) {
    const params = new URLSearchParams();
    if (type) params.append('type', type);
    if (aggregateId) params.append('aggregate_id', aggregateId);
    const url = `/api/v1/events/stream?${params}`;
    const es = new EventSource(url, { withCredentials: true });
    es.onmessage = (e) => onEvent(JSON.parse(e.data));
    return () => es.close();
  }
}

module.exports = EventBus;
```

---

## 12. 工作量估算

> **假设**：1 人天 = 8h 有效编码（不含会议/测试/部署）
> **团队**：2 后端（Go + Node 各 1）+ 1 前端 + 0.5 QA 兼任

| 模块 | 后端(Go) | 后端(Node) | 前端 | QA | 合计 | 备注 |
|------|---------|-----------|------|------|------|------|
| **共享前置 (P0-D + P1-1 扩展)** | | | | | | |
| 5 张新表 migration | 1 | 0 | 0 | 0 | 1 | 005_event_bus.sql |
| seed 数据（7 个 subscription） | 0.5 | 0 | 0 | 0 | 0.5 | |
| **核心包** | | | | | | |
| `internal/eventbus/publisher.go` | 1.5 | — | — | 0.5 | 2 | CloudEvent + outbox 写入 |
| `internal/eventbus/outbox_worker.go` | 3 | — | — | 1 | 4 | 核心投递 + 锁 + 重试 |
| `internal/eventbus/consumer.go` | 2 | — | — | 0.5 | 2.5 | 7 个内置 handler 迁移自 P0-3 |
| `internal/eventbus/retry.go` | 0.5 | — | — | 0 | 0.5 | 指数退避 |
| `internal/eventbus/metrics.go` | 0.5 | — | — | 0 | 0.5 | Prometheus 指标 |
| `internal/handler/event_*` (8 endpoint) | 2 | — | — | 0.5 | 2.5 | emit / subscriptions / log / replay / dlq / sse |
| `internal/handler/event_sse.go` | 1.5 | — | — | 0.5 | 2 | SSE 长连接 + 心跳 + 断线重连 |
| **Node BFF 集成** | | | | | | |
| `foip-node/lib/eventbus.js` | — | 1 | — | 0.5 | 1.5 | Helper 类 |
| 现有 3 个 endpoint 改造（tender/to-contract, acceptance/sign, payment-record/create）| — | 1.5 | — | 0.5 | 2 | 散落"事件"统一到 EventBus |
| **前端** | | | | | | |
| 事件流监控页 | — | — | 2.5 | 0.5 | 3 | SSE 接入 |
| 订阅管理页 | — | — | 1.5 | 0.5 | 2 | CRUD + 模式匹配预览 |
| 死信队列工作台 | — | — | 2 | 0.5 | 2.5 | 详情 + 重试/丢弃/修复 |
| 事件重放工具 | — | — | 1 | 0.5 | 1.5 | |
| 链路追踪页 | — | — | 1 | 0.5 | 1.5 | |
| 事件类型目录页 | — | — | 0.5 | 0 | 0.5 | 静态展示 |
| **集成 / 改造** | | | | | | |
| 3 个 P0 改用 EventBus | 2 | 1 | 0.5 | 1 | 4.5 | 移除散落的 `notificationService.Create` + audit_service 直调 |
| Redis 客户端接入（go-redis + ioredis） | 0.5 | 0.5 | 0 | 0 | 1 | config 改造 + 连接池 |
| 监控告警接入 | 0.5 | 0 | 0.5 | 0.5 | 1.5 | Prometheus + 飞书告警 |
| **测试** | | | | | | |
| 单元测试（publisher / outbox / consumer / 重试） | 2 | 1 | 0 | 0.5 | 3.5 | 80% 覆盖 |
| 集成测试（事务一致性 / 至少一次 / DLQ） | 1.5 | 0.5 | 0 | 1.5 | 3.5 | 关键场景 |
| E2E 测试（3 个 P0 跨模块事件链路） | 1 | 0.5 | 0.5 | 2 | 4 | 项目型全流程 |
| **文档** | | | | | | |
| API 文档（OpenAPI） | 0.5 | 0 | 0 | 0 | 0.5 | |
| 运维手册（DLQ 处理 / 重放 / 监控） | 0.5 | 0 | 0 | 0 | 0.5 | |
| **合计** | **21.5** | **6.5** | **9.5** | **10.5** | **48 人天** | |

**风险缓冲**：+25% = **60 人天**，**约 12-13 周**（1 后端 + 1 全栈 + 1 前端 + 0.5 QA 共 3.5 人）

> 与 roundmap.md P1-1 估算"6 后端 + 2 前端 = 8 人天"**差距 7.5 倍**——原因：roundmap 把 EventBus 当成"工具集成"估，本设计**完整实现**包括 UI + SSE + 死信 + 重放 + 链路追踪，**这是反直觉点 14 的"补齐 SSE 实时推送"的实际工作量**。

**与 P0 任务并行**：
- P0-1 / P0-2 / P0-3 实施后期（Week 5-6）即可开始 P1-1 的"共享前置 migration + EventBus 核心包"
- 3 个 P0 全部上线后，P1-1 再做"3 个 P0 改用 EventBus" + UI 页面

---

## 13. 风险与前置条件

### 13.1 风险表

| # | 风险 | 概率 | 影响 | 缓解 |
|---|------|------|------|------|
| R1 | **outbox 表积压**：业务量大时 pending 队列堆到 10w+ | 中 | 高 | 监控 pending 数量 > 1000 告警；worker 数量可水平扩展；partition_key 拆分防单 partition 阻塞 |
| R2 | **Redis 故障导致全 Event Bus 不可用** | 低 | 极高 | Redis Sentinel / Cluster 主从；outbox 表可缓冲，业务事务不受影响（事件暂时堆积，等 Redis 恢复后追平） |
| R3 | **消费者长事务卡 PEL**：handler 处理 1 小时，导致消息被 XAUTOCLAIM 误抢 | 中 | 中 | handler 内禁止长事务（要求 < 30s）；`claim_timeout` 配 30s；监控 consumer lag |
| R4 | **DLQ 无人处理积压**：管理员不看 → 业务真断 | 高 | 高 | DLQ 入队时飞书告警 + in_app 红点；DLQ 工作台每日登录必看（SLA 24h 处理） |
| R5 | **event_log 表膨胀**：高频事件 1 天 100w+ 行 | 中 | 中 | 按 `event.retention_days` 自动清理；分区表（按月）+ 归档 OLAP（后续 P2） |
| R6 | **payload 大小爆炸**：业务方把整张表 JSON 序列化 | 中 | 中 | DDL 限制 payload 64KB（超限拒绝）；前端调试时再优化 |
| R7 | **跨语言客户端版本不一致**：Node 端 emit 的事件 Go 端消费字段缺失 | 中 | 高 | CloudEvent schema 强制验证（每次 XADD 前 JSON Schema 校验） |
| R8 | **既有 3 个 P0 已硬编码 emit**，迁移时容易遗漏 | 中 | 中 | 提供 migration 指南 + `EmitInterceptor`（旧 notificationService.Create 旁路写 outbox）；逐个 PR 改 |
| R9 | **correlation_id 跨服务不传**：调外部 API 时没传 → 链路断 | 中 | 中 | 在 EventBus SDK 内强制注入 correlation_id；HTTP 中间件自动加 `X-Correlation-ID` header |
| R10 | **SSE 兼容性问题**：Nginx 默认 proxy 不支持 SSE | 中 | 中 | Nginx 配 `proxy_buffering off; proxy_read_timeout 24h;`；前端 EventSource 自动重连 |

### 13.2 前置依赖

| # | 依赖 | 责任方 | 完成时间 | 阻塞点 |
|---|------|-------|---------|-------|
| D1 | **P0-D 共享前置**（`system.event_outbox` + `system.event_dlq`）迁移 | 后端 | **必须 Week 5 前** | 全部 P1-1 工作 |
| D2 | **Redis 实例** 已部署（FOIP 已有，但需确认 db 1 给 EventBus 用） | 平台运维 | Week 5 | Redis 客户端可连 |
| D3 | **Redis 客户端** `go-redis` + `ioredis` 引入 | 后端 | Week 5 | 跟 D1 一起 |
| D4 | **P0-1 / P0-2 / P0-3 全部已上线** | 业务团队 | Week 8（按 roundmap 排期） | "3 个 P0 改用 EventBus" |
| D5 | **FOIP-ARCHITECTURE.md §7 共享知识更新**（event bus 章节） | 架构师 | Week 5-6 | 文档一致性 |
| D6 | **Redis 监控告警**（QPS / 内存 / 慢查询） | 平台运维 | Week 5 | 跟 D2 一起 |
| D7 | **P1-3 通知中枢**已就绪（或同期） | 业务团队 | Week 9-10 | `cg:notify-*` 订阅者落地点 |
| D8 | **Nginx 配置**支持 SSE | 平台运维 | Week 9 | 前端铃铛实时 |

### 13.3 衔接点（与 P0 / P1 其他任务）

| 任务 | 衔接点 | 说明 |
|------|-------|------|
| **P0-D 共享前置** | 本设计 §11.1 5 张表 DDL | 必须 Week 5 前迁移 |
| **P0-1 招投标** | §3.4 预置 7 个 subscription + §5.1 8 个 event_type | 实施后期改用 EventBus（不再硬编码 `notificationService.Create`） |
| **P0-2 OTC** | §5.2 补 6 个 event_type（otc.payment_plan.generated / payment.received / matched / overdue 等） | P0-2 实施时**直接按本设计 §5.2 emit**，不再追加 |
| **P0-3 验收** | §5.3 13 个 event_type；§8.2 7 个内置 handler 迁到 EventBus | 实施后期改用 EventBus（替换 P0-3 v2 §5.3 自创的 `defaultPublisher`） |
| **P1-2 调度器** | EventBus 提供的 `system.scheduler.job.completed/failed` 事件 | P1-2 emit 调度事件 → EventBus 投递 → 监控消费者接收 |
| **P1-3 通知中枢** | EventBus 是**生产者**、通知中枢是**消费者**之一 | P1-3 订阅 `tender.*` / `acceptance.*` / `otc.payment.*` → 归一化 → 写 `system.notifications` |
| **P1-4 跨服务 HTTP client** | EventBus consumer 调跨服务 API 必带 `X-Idempotency-Key` | P1-4 抽出通用 client，EventBus 内置 handler 直接用 |
| **P1-5 状态机引擎** | EventBus 投递的 event_type 可触发状态机 | 状态变更时 emit 事件，EventBus 投递后下游订阅者更新视图 |
| **P1-6 合同取消级联** | `contract.cancelled` 事件触发 `cg:otc-plan-cancel` + `cg:acceptance-cancel` | P1-6 实施时注册这两个 subscription |
| **P2-1 CPQ** | `contract.signed` / `contract.approved` 事件可被 CPQ 订阅 | P2 阶段衔接 |
| **外部 ERP** | 注册 `cg:erp-sap-tender` subscription | P2-6 ERP 适配层落地 |

---

## 附录 A：3 句话摘要

1. **P1-1 Event Bus 选 Redis Streams**（复用 FOIP 已有 Redis 实例，不引入 Kafka/NATS），用 **outbox 模式 + 至少一次投递 + 消费者幂等 + DLQ** 四大机制，把 3 个 P0 散落的"emit 事件"统一到底座，**调研报告反直觉点 14 的"SSE 实时推送 0 实现"补齐**。
2. **3 个 P0 合计需 27 个 event_type**（P0-1 招投标 8 个 + P0-2 OTC 6 个 + P0-3 验收 13 个），全部遵循 CloudEvents 1.0 规范，事件名 `{module}.{entity}.{action}` 点号式；**P0-2 是当前最缺事件的，本设计补齐 6 个**。
3. **工作量约 48 人天**（与 roundmap 估算 8 人天差 7.5 倍，差距来源于本设计完整实现 UI + SSE + DLQ + 重放 + 链路追踪），3.5 人团队约 12-13 周；**强依赖 P0-D 共享前置（outbox 表）**，**强衔接 P1-3 通知中枢**（Event Bus 生产 + 通知中枢消费）。

---

**文档结束**
