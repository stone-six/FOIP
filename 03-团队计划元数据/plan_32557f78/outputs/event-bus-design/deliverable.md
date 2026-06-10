# Deliverable — P1-1 通用事件总线（Event Bus）详细设计

## Summary

为 FOIP 设计通用事件总线详细设计：基于 **Redis Streams + outbox 模式**（4 大机制：事务性 outbox / 至少一次投递 / 消费者幂等 / DLQ），把 3 个 P0 散落的 emit 事件统一到底座，**补齐调研报告反直觉点 14 的"SSE 实时推送 0 实现"**；27 个 event_type 全部遵循 CloudEvents 1.0 规范，工作量约 48 人天。

## Changed files

- **核心设计文档**：`C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\event-bus-design.md`（12 章主文档 + 1 附录 + DDL + Go/Node 关键接口骨架，约 1500 行）
- **进度板**：`C:\Users\soulb\.mavis\plans\plan_32557f78\board.md`（追加 P1-1 进度）
- **本 deliverable**：`C:\Users\soulb\.mavis\plans\plan_32557f78\outputs\event-bus-design\deliverable.md`

## 衔接点（与其他 P1/P0）

### 强依赖（必须先有）
- **P0-D 共享前置**（`roundmap.md` §5.1）：`system.event_outbox` + `system.event_dlq` 表迁移 — 本设计 §3.2/3.3/11.1 给出完整 DDL（含 P1-1 扩展的 3 张表：`event_subscription` / `event_log` / `event_dedup`）
- **Redis 实例**（FOIP 已有 `RedisConfig` 结构，go.mod 缺客户端；本设计引入 `go-redis/v9` + `ioredis`）

### 强衔接（必须并行/后续）
- **P0-1 招投标**：§3.4 预置订阅 + §5.1 8 个 event_type；实施后期改用 EventBus（替换硬编码 `notificationService.Create`）
- **P0-2 OTC**：§5.2 补 6 个 event_type（P0-2 设计中**几乎没显式事件**，是当前最缺事件的）— P0-2 实施时直接按本设计 emit
- **P0-3 验收**：§5.3 13 个 event_type + §8.2 把 7 个内置 handler（FinalInvoiceHandler 等）从 P0-3 模块迁到 EventBus
- **P1-2 调度器**：`system.scheduler.job.completed/failed` 事件
- **P1-3 通知中枢**：**本设计是生产者，P1-3 是消费者之一** — P1-3 订阅 `tender.*` / `acceptance.*` / `otc.payment.*` 归一化写 `system.notifications`
- **P1-4 跨服务 HTTP client**：EventBus consumer 调跨服务 API 用其通用 client + 必带 `X-Idempotency-Key`
- **P1-6 合同取消级联**：`contract.cancelled` 事件触发 `cg:otc-plan-cancel` + `cg:acceptance-cancel`

## 关键决策

1. **选 Redis Streams 而非 Kafka/NATS**：FOIP 已有 Redis 实例（`config.RedisConfig`），复用之；吞吐量 QPS 10-100 量级，Kafka 杀鸡用牛刀；运维成本最低
2. **outbox 模式**：业务事务 + 事件写入同事务（强一致），outbox worker 单独进程投递（解耦）
3. **至少一次 + 消费者幂等**：3 层去重（L1 dedup 表 / L2 HTTP `X-Idempotency-Key` / L3 业务状态机守卫）
4. **27 个 event_type 命名**：`{module}.{entity}.{action}` 点号式（与 P0-3 一致；P0-1 实施时需把下划线风格调整为点号）
5. **同 aggregate 顺序保证**：partition_key = `aggregate_type-aggregate_id`，同 stream 内有序

## 100 字摘要

P1-1 Event Bus 基于 **Redis Streams + outbox 模式**，落地**事务性 outbox / 至少一次投递 / 消费者幂等 / DLQ** 四大机制；3 个 P0 合计 27 个 event_type 全部遵循 CloudEvents 1.0；强依赖 P0-D 共享前置，强衔接 P1-3 通知中枢（生产-消费关系），工作约 48 人天。

## Notes for Verifier

1. **核验文件位置**：`C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\event-bus-design.md`
2. **核心交付章节**：§2 架构选型（Redis Streams 决策矩阵）、§5 27 个 event_type 完整清单、§11.1 完整 DDL、§11.2/11.3 Go/Node 关键接口
3. **选型理由详实**：§2.2 决策矩阵 10 个评估维度 + 加权得分
4. **覆盖任务全部 12 节要求**：①设计目标 ②架构选型（含对比表 + 推荐）③数据模型 5 张表 ④CloudEvents 1.0 schema ⑤27 个 event_type ⑥5 类 API ⑦4 大可靠性机制 ⑧FOIP 集成 ⑨6 个 UI 页面 ⑩9 项可配置 ⑪Go+Node 关键接口 + DDL ⑫工作量 48 人天 + ⑬10 项风险
5. **P0-2 是当前最缺事件**（原设计 §4.3 只写审计），本设计补 6 个 — 这是相对其他 P0 设计最大的补漏
6. **工作量与 roundmap 估算（8 人天）差 7.5 倍** — 差距来自完整 UI + SSE + DLQ + 重放 + 链路追踪（反直觉点 14 落地的实际成本）
