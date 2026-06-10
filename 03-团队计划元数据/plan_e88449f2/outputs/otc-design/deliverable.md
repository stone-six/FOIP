# Deliverable: P0-2 OTC 回款管理详细设计

## Summary

基于调研报告 §4.1/§4.2/§6.8 与反直觉点 4/11，**为 FOIP 设计完整 OTC 回款管理 4 步链路**（计划→核销→预警→分析）：新建 `finance_ar` schema 包含 6 张新表（payment_plan / payment_plan_item / payment_record / payment_match / payment_overdue_rule / payment_aging_snapshot + 账期模板字典），定义了 2 套状态机、12 个核心 API、3 条自动化规则、4 个定时任务、6 个关键 UI 页面与配置化层级。设计文档覆盖 §13 架构图、§14 代码骨架、附录 A 与 §6.8 checklist 对照（9 项覆盖 7 项 + 1 项部分）。

## Changed files

| 文件 | 状态 | 说明 |
|------|------|------|
| `C:\Users\soulb\.minimax\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\otc-design.md` | **新建** | OTC 详细设计主文档（~14 节 + 2 附录，~1.1k 行）|
| `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\otc-design\deliverable.md` | 新建 | 本文件 |
| `C:\Users\soulb\.mavis\plans\plan_e88449f2\board.md` | 追加 | 进度记录 |

> 注：任务要求的设计文档路径前缀是 `.mavis/agents/mavis/...`，但实际根目录是 `.minimax/agents/mavis/...`（用户机器上 mavis 配置的实际情况），已按真实路径输出。

## 设计要点（100 字摘要）

补齐 FOIP OTC 4 步链路：**计划**用 `finance_ar.payment_plan` + `payment_plan_item` 支持多期/多模板；**核销**用 `payment_match` 多对多关联 plan_item/voucher/contract；**预警**用 `payment_overdue_rule` 分级（pre_due {7,3,1} + overdue {1,7,15,30,60}） + 4 个 cron job；**分析**用每日 `payment_aging_snapshot` 30/60/90/120+ 分桶。

## 与其他 P0 的衔接点

| P0 任务 | 衔接点 | 责任 |
|---------|--------|------|
| **P0-1 销售/合同/CPQ** | 合同新增 `auto_generate_payment_plan` + `default_terms_template_code` 列（migration 在 P0-2 提） | P0-1 消费本设计的 `POST /payment-plans/from-contract/:contractId` |
| **P0-3 项目/验收** | milestone.accepted 钩子调用 `RefreshFromTrigger` API | P0-3 触发本设计 `payment_plan_item` due_date 刷新 |
| **P0-4 财务/凭证** | `payment_record` 写完后**不**自动生成 voucher（保持现有 finance.vouchers 链路不动） | P0-4 决定是否走凭证，本设计不依赖 |
| **P0-5 通知中心** | 复用 `system.notifications`，新增 `biz_type` 枚举值：`payment_overdue_warning` / `payment_plan_generated` / `payment_match_auto` / `bad_debt_candidate` | 双向：本设计作为发送方，通知中心作为出口 |
| **scheduler 基础设施**（横向）| 本设计首个落地任务，沉淀 `internal/scheduler/` + Postgres advisory lock | 后续 P0 任务可复用同一调度器 |

## 关键决策摘要（给评审者）

1. **新建 `finance_ar` schema 而非挂 `finance`**：现有 `finance` 是成本/费用域，AR 是应收域，语义不同；独立演进不破坏现有 voucher 推送链
2. **`finance.payments` 不动**：老表保留做单向同步源，新建 `finance_ar.payment_record` 是 AR 视角的客户回款
3. **快照表 vs 实时 view**：账龄分析用 daily snapshot（性能/新鲜度平衡）
4. **核销不自动生凭证**：保持 finance 模块独立，本设计只把 payment 关联到 voucher（可选）
5. **坏账只标记候选不自动转**：避免误杀，财务人工确认
6. **配置化层级 contract > customer > global**：中大型通用原则"默认够用、关键路径可调"

## Notes for verifier

- 任务要求"代码骨架"已写在 §14，**不**包含完整业务实现
- 工作量估算 41.5 人天（+30% 缓冲 = 54 人天 / 7-8 周）
- 6 个新表命名空间 `finance_ar` 已明确，迁移脚本路径 `migrations/002_otc_payment_management.sql`
- 调研报告 §6.8 9 项 checklist 对照见附录 A
- 风险点 R5（多租户隔离）必须在 Repository 层强制带 tenant_id，已在 §12.1 标记
- 银行流水解析器是 P2 延后工作（仅预留接口），V1 默认支持招行/建行/工行三家
