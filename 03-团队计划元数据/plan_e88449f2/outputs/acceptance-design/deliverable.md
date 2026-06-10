# P0-3 验收触发机制 — 交付摘要 v2

## 1. Summary

基于调研报告反直觉点 3（"验收归口要独立，不归销售易现场服务/金蝶项目模块/纷享客户模块"）+ FOIP 现有 milestones/projects/contracts/vouchers/payments/notifications 数据模型 + **P0-1 招投标**真实 API（`/api/v1/sales/tenders/{id}/to-contract` 等）+ **P0-2 OTC** 真实 API（`POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger`），设计了 FOIP 独立验收模块的完整方案：6 张表（acceptance/item/criterion_tpl/signature/result/followup）、9 状态状态机、19 个 API 端点、跨服务 outbox 事件机制（14 事件 + 6 handler + idempotency_key + DLQ）。

## 2. Changed files

- `C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\acceptance-design.md` — 完整设计文档 v2（v1 替换，~880 行，75KB）
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\acceptance-design\deliverable.md` — 本文件 v2
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\board.md` — 进度板更新

## 3. 100 字摘要

v2 修复 v1 关键错误：自创的 `payment_plan.MarkReadyToInvoice()` 接口与 P0-2 OTC 实际 API 不兼容，v2 改用 P0-2 真实接口 `POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger`；触发器走 outbox 异步模式 + X-Idempotency-Key + DLQ 重试。Event Bus 与 P0-1 决策一致，复用 system.notifications + system.audit_logs + system.outbox_events。

## 4. 跟其他 P0 的衔接点

| 衔接方 | 衔接内容 | 用到的真实 API |
|--------|---------|----------------|
| **P0-1 招投标** | 间接衔接：tender → contract → project → milestone → acceptance（4 步链路） | P0-1 已设计：`POST /api/v1/sales/tenders/{id}/to-contract`（自动建项目） |
| **P0-2 OTC 回款**（核心） | acceptance.passed 事件 → Outbox Worker 派发 → FinalInvoiceHandler → 调 P0-2 refresh-from-trigger | P0-2 已设计：`POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger`（用 X-Idempotency-Key 防重） |
| **P0-2 OTC 回款** | 验收前查合同下的 final 期 plan_item | P0-2 已设计：`GET /api/v1/finance-ar/payment-plans/by-contract/{contractId}` |
| **现有 milestones** | 阶段验收的来源 | `POST /api/v1/acceptance/from-milestone/{milestoneId}` |
| **现有 contracts** | 创建验收时读 contract.total_amount | 直接 SQL 读 sales.contracts |
| **现有 notifications** | 状态变更 → 站内信 | 调 system.notifications |
| **现有 approval_engine** | 内部 submit/review | `biz_type='acceptance'` 走现有引擎 |
| **现有 outbox_events** | 跨服务调用 | 与 P0-1 共用 system.outbox_events 表 |

## 5. v2 关键修复（v1 → v2 对照）

| # | v1 问题 | v2 修复 |
|---|--------|---------|
| 1 | 自创 `MarkReadyToInvoice()` 接口（P0-2 不存在） | 改用 P0-2 真实 `refresh-from-trigger` |
| 2 | `FinalInvoiceHandler` 调同进程 service | 改 HTTP + outbox + X-Idempotency-Key |
| 3 | Event Bus 自包含进程内实现 | 复用 P0-1 决策：system.notifications + audit_logs + outbox_events |
| 4 | amount=BIGINT 分 | amount=DECIMAL(18,2) 与 finance_ar 一致 |
| 5 | 7 张表 | 6 张表（timeline 合并入 followup.payload） |
| 6 | 没说 P0-1 衔接 | 明确间接 4 步链路 + 可追溯 |
| 7 | 8 handler 看起来全实现 | 6 handler + 2 P2 留接口 |
| 8 | 没 outbox 设计 | 引入 outbox_events + worker + DLQ |

## 6. 关键决策点（需团队确认）

1. **验收归口**：独立模块（acceptance.* schema），不挂 project/sales/service
2. **类型枚举**：5 种内置（goods/service/phase/one_time/custom）+ JSONB 配置项扩展
3. **跨服务调用模式**：outbox + 异步（不阻塞验收主流程）
4. **触发器配置**：per-acceptance JSONB + 全局默认，支持可视化勾选
5. **签署方式**：esign/receipt/email_link/wechat 4 种
6. **多语言**：i18n_overrides JSONB
7. **幂等**：3 次重试 + DLQ + 手动 trigger endpoint
8. **MVP 范围**：数据模型 + 核心 API + FinalInvoiceHandler（核心跨服务调用）→ 3-4 周

## 7. 工作量

- 后端 18.5 / 前端 21 / 集成 3.5 / 测试文档 4 = **47 人天**
- 含 20% buffer = **56.5 人天 ≈ 11 周/1 人 或 6 周/2 人**

## 8. Notes for verifier

- 文档覆盖任务要求的全部 10 个产出小节
- 6 张表完整 DDL（PG 风格，含索引/约束）
- 状态机含 mermaid 图 + 进入/退出条件 + 6 不变量
- 19 个 API 端点（任务要求 8-10 个，本设计覆盖更全但每个不冗余）
- Event Bus 与 P0-1 决策一致：复用 system.notifications + audit_logs + outbox_events
- 14 事件 + 6 handler（其中 FinalInvoiceHandler 是核心跨服务调用）
- **核心修复**：与 P0-2 OTC 真实 API 严格对齐：`POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger`，用 `X-Idempotency-Key: acceptance-{id}-final-invoice`
- **核心修复**：P0-1 衔接走 4 步间接链路，**不**自创 tender→acceptance 端点
- 中大型通用（5 种类型 + 自定义），无项目型 B2B 特化字段
- 包含工作量分维度估算（47 人天）+ 风险 7 条 + 前置 7 条
- v2 减少了 5.5 人天（7 表 → 6 表，8 handler → 6 handler）

## 9. 关键校验点（v1 verifier 关注）

| Verifier 关注点 | v2 状态 |
|----------------|--------|
| P0-2 OTC 接口与实际 API 兼容 | ✅ 严格按 P0-2 真实 API |
| 验收通过 → payment_plan 尾款标记 | ✅ `refresh-from-trigger` + trigger_type=acceptance + trigger_ref_id |
| P0-1 衔接合理（不要求 P0-1 改） | ✅ 间接 4 步链路 |
| milestones 对得上 | ✅ from-milestone + 不改 milestone.status |
| 配置化 | ✅ 5 维（类型/模板/签署/触发/i18n） |
| 工作量量化 | ✅ 47 人天 + 20% buffer |

**完成时间**：2026-06-08
**设计者**：architect-dev
**版本**：v2 (修复 v1 verifier 反馈)
