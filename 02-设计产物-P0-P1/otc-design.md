# FOIP — OTC（Order to Cash）回款管理 详细设计

**文档编号：** DESIGN-FOIP-OTC-2026-V1.0
**对应 PRD：** PRD-FOIP-2026-V1.0
**对应架构文档：** FOIP-ARCHITECTURE.md
**关联调研：** 20260608-131132-foip-crm-sales-research/final.md §4.1/§4.2/§6.8、反直觉点 4/11
**作者：** architect-dev（架构师 / 全栈工程师）
**日期：** 2026-06-08
**状态：** 待评审

---

## 目录

1. [设计目标与范围](#1-设计目标与范围)
2. [现状盘点与差距分析](#2-现状盘点与差距分析)
3. [核心实体（数据模型）](#3-核心实体数据模型)
4. [状态机设计](#4-状态机设计)
5. [API 契约](#5-api-契约)
6. [自动化规则与引擎](#6-自动化规则与引擎)
7. [与 FOIP 现有模块的衔接](#7-与-foip-现有模块的衔接)
8. [关键 UI 页面](#8-关键-ui-页面)
9. [可配置化设计（"中大型通用"）](#9-可配置化设计中大型通用)
10. [定时任务（FOIP 现状缺这层）](#10-定时任务foip-现状缺这层)
11. [工作量估算](#11-工作量估算)
12. [风险与前置依赖](#12-风险与前置依赖)
13. [架构图与数据流](#13-架构图与数据流)
14. [代码骨架（不写完整实现）](#14-代码骨架不写完整实现)

---

## 1. 设计目标与范围

### 1.1 业务定位

**中大型通用**，需同时覆盖：

| 业务形态 | 典型场景 | 回款特征 |
|---------|---------|---------|
| 项目型 B2B（多阶段） | 工程类、工业互联网、To B 集成 | 30/30/30/10 多期、每期挂钩里程碑 |
| 产品型 B2B（一次性） | 标品 SaaS 年付、硬件买卖 | 一次性付款 或 50/50 货前货后 |
| 渠道分销 | 经销商压批、季结 | 月结 N+30、N+60 |

不写死"30/60/90"，用**账期模板**配置化；不绑定 ERP 同步，**FOIP 内闭环**，ERP 留适配器接口。

### 1.2 设计目标

把调研报告反直觉点 11 明确的 **OTC 4 步**全部补齐：

| 步骤 | 调研报告 4 步 | FOIP 现状 | 本设计补齐 |
|------|-------------|----------|-----------|
| 1 | 回款计划（智能生成） | ✗ | ✓ payment_plan + payment_plan_item |
| 2 | 回款单（每笔到账） | △ 只有 `finance.payments` | ✓ 升级 payment + 引入 voucher_entry 关联 |
| 3 | 回款核销（多关联匹配） | ✗ | ✓ payment_match（多对多） |
| 4 | 临期/逾期预警 + 账龄分析 | ✗ | ✓ payment_overdue_rule + aging_snapshot |

**验收标准**：
- 销售可在一份合同上点"生成回款计划" → 系统按账期模板自动拆 N 期
- 财务可在回款录入页批量导入银行流水 → 自动匹配发票/合同/计划
- 销售在手机端收到"X 项目第 2 期 7 天后到期"提醒
- CFO 在账龄分析页看到 30/60/90/120+ 四桶分布

### 1.3 明确不在本设计范围

- **不做应收账款的会计分录**（仍走现有 `voucher` 链路，本设计只把 payment 关联到 voucher）
- **不做信用管理**（属于"客户信用"子模块，下一轮 P1）
- **不内置银行流水对账**（仅提供 CSV 导入规范，第三方支付/网银 API 集成留接口）
- **不做坏账计提的会计凭证**（业务上标"坏账候选"，由 finance 模块走凭证流程）

---

## 2. 现状盘点与差距分析

### 2.1 现有资产（FOIP 001_init_schema.sql）

| 表 | 关键字段 | 评估 |
|---|---------|-----|
| `sales.contracts` | `total_amount`、`paid_amount`、`payment_terms JSONB` | 有合同金额和已回款汇总，**但没有分期明细** |
| `finance.payments` | `contract_id`、`amount`、`payment_date`、`status` | 仅"单笔回款记录"，**无核销、无预警、无计划关联** |
| `finance.vouchers` / `voucher_items` | `period`、`is_pushed`、`erp_voucher_id` | 记账凭证推送 ERP，**未与 payment 关联** |
| `finance.revenue_records` | `contract_id`、`period` | 收入确认时点，**未触发回款计划** |
| `project.milestones` | `status`、`actual_date`、`amount` | 项目里程碑，**未作为回款计划触发钩子** |
| `system.notifications` | `user_id`、`biz_type`、`biz_id` | 通知中心，**未对接回款预警** |
| `system.audit_logs` | WORM | 审计底座，**所有写操作走 audit** |
| `analysis` schema | 空（materialized views 待后续 migration） | **账龄分析的物化视图可放这里** |

### 2.2 缺失项（按反直觉点 11 映射）

| 缺失 | 反直觉点 11 要求 | 本设计补齐 |
|------|-----------------|-----------|
| 回款计划表 | "智能助手自动生成" | `payment_plan` + `payment_plan_item` |
| 回款核销表 | "对比总回款金额和开票金额判定" | `payment_match`（payment ↔ plan_item ↔ voucher） |
| 临期/逾期规则 | "到期前 7 天、逾期 15/30 天分级" | `payment_overdue_rule`（可按客户/合同覆盖） |
| 账龄快照 | "账龄分析 + 坏账准备" | `payment_aging_snapshot`（按 30/60/90/120+ 分桶） |
| 定时任务基础设施 | "扫描到期回款触发预警" | `internal/scheduler/`（node-cron 不行，Go 用 robfig/cron） |
| voucher ↔ payment 关联 | 调研 4.4 衔接图 | 升级 `finance.payments` 加 `voucher_id`，**或** 新建轻量 `payment_voucher_link` |

---

## 3. 核心实体（数据模型）

> 新表全部放在新 schema `finance_ar`（Accounts Receivable 应收账款域），避免污染现有 `finance` schema 的"成本/费用"语义。
> Schema 设计决策：**不直接挂 `finance`**（因为 `finance` 已含 expenses/cost_records/revenue_records 成本域），新建 `finance_ar` 让 AR 独立演进。
> 备选方案：挂在 `sales` 域，理由是"回款"是销售闭环产物。**最终选 `finance_ar`**，因为账龄/坏账/对账都是财务 AR 域通用概念。

### 3.1 `payment_plan`（回款计划头）

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `code` | VARCHAR(64) | NOT NULL | 编码规则：PP-202606-0001 |
| `name` | VARCHAR(256) | NOT NULL | 例："XX 项目 4 期回款计划" |
| `source_type` | VARCHAR(32) | NOT NULL | `contract` / `order` / `manual`（手输） |
| `source_id` | BIGINT | NOT NULL | 关联合同/订单 ID |
| `customer_id` | BIGINT | NOT NULL | 冗余字段（合同已有，但查询性能） |
| `total_amount` | DECIMAL(18,2) | NOT NULL | 计划总金额（= 合同金额，去除税/折扣后） |
| `currency` | VARCHAR(8) | NOT NULL DEFAULT 'CNY' | |
| `terms_template_code` | VARCHAR(64) | | 引用 `system.code_rules` 或新 `payment_terms_template` 表 |
| `installment_count` | INT | NOT NULL | 分期数 |
| `status` | VARCHAR(32) | NOT NULL DEFAULT 'active' | `active` / `paused` / `closed` / `cancelled` |
| `start_date` | DATE | NOT NULL | 第一期起算日 |
| `end_date` | DATE | | 最后一期到期日（冗余） |
| `owner_id` | BIGINT | NOT NULL | 销售/PM |
| `remark` | TEXT | | |
| `created_at` / `updated_at` / `deleted_at` | TIMESTAMPTZ | | 标准三件套 |

**索引**：
- `UNIQUE (tenant_id, code) WHERE deleted_at IS NULL`
- `(tenant_id, source_type, source_id)` — 一个合同只允许一个 active 计划
- `(tenant_id, customer_id, status)` — 客户维度查询
- `(status, end_date)` — 看板时间轴

### 3.2 `payment_plan_item`（回款计划明细 = 每期）

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `plan_id` | BIGINT | NOT NULL | FK payment_plan |
| `sequence` | INT | NOT NULL | 第几期（1-based） |
| `name` | VARCHAR(128) | | 例："预付款 30%" / "第 1 期验收款" |
| `amount` | DECIMAL(18,2) | NOT NULL | 本期计划金额 |
| `due_date` | DATE | NOT NULL | 到期日（= start_date + 账期偏移） |
| `trigger_type` | VARCHAR(32) | NOT NULL DEFAULT 'date' | `date` / `milestone` / `delivery` / `acceptance` |
| `trigger_ref_id` | BIGINT | | 触发源（milestone_id 等） |
| `received_amount` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | 累计已回款（冗余，由 trigger 维护） |
| `status` | VARCHAR(32) | NOT NULL DEFAULT 'pending' | 状态机见 §4 |
| `overdue_days` | INT | NOT NULL DEFAULT 0 | 由定时任务回填 |
| `last_remind_at` | TIMESTAMPTZ | | 上次提醒时间（防骚扰） |
| `created_at` / `updated_at` / `deleted_at` | TIMESTAMPTZ | | |

**索引**：
- `(tenant_id, plan_id, sequence)` — 计划内顺序
- `(tenant_id, status, due_date)` — 预警扫描（核心索引）
- `(status, due_date) WHERE status IN ('pending', 'partial')` — 部分索引，加速预警
- `(trigger_type, trigger_ref_id)` — 项目验收钩子反查

### 3.3 `payment_record`（回款实收 = 升级现有 `finance.payments`）

> **决策**：不直接改 `finance.payments`（避免破坏现有 voucher 推送链路），新建 `finance_ar.payment_record`，老表保留为"原始流水入口"做单向同步。
> 备选：在 `finance.payments` 上加列。**最终新建**，原因：现有 payments 表已经"出账凭证化"（被 voucher 关联），新 AR 域需要的是"客户视角的回款"，语义不同。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `code` | VARCHAR(64) | NOT NULL | 编码：PR-202606-0001 |
| `contract_id` | BIGINT | NOT NULL | 主关联合同 |
| `plan_item_id` | BIGINT | | 可选 — 录回款时若明确指定了期数 |
| `customer_id` | BIGINT | NOT NULL | 冗余 |
| `amount` | DECIMAL(18,2) | NOT NULL | 本次回款金额 |
| `currency` | VARCHAR(8) | NOT NULL DEFAULT 'CNY' | |
| `payment_date` | DATE | NOT NULL | 客户付款日 |
| `received_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | 系统入库时间 |
| `payment_method` | VARCHAR(32) | | `bank_transfer` / `check` / `cash` / `acceptance` / `other` |
| `bank_account` | VARCHAR(64) | | 收款账号 |
| `payer` | VARCHAR(128) | | 付款方（≠ 客户时填，如第三方代付） |
| `matched_amount` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | 已核销金额（≤ amount） |
| `unmatched_amount` | DECIMAL(18,2) | | 冗余 = amount - matched_amount |
| `source` | VARCHAR(32) | NOT NULL DEFAULT 'manual' | `manual` / `bank_import` / `erp_sync` |
| `source_ref` | VARCHAR(128) | | 银行流水号 / ERP 单号 |
| `status` | VARCHAR(32) | NOT NULL DEFAULT 'pending_match' | 状态机见 §4 |
| `remark` | TEXT | | |
| `created_by` / `created_at` / `updated_at` / `deleted_at` | | | |

**索引**：
- `UNIQUE (tenant_id, code) WHERE deleted_at IS NULL`
- `(tenant_id, contract_id, status)`
- `(tenant_id, status, payment_date)` — 看板
- `(source, source_ref) WHERE source_ref IS NOT NULL` — 防重复导入

### 3.4 `payment_match`（回款核销 = 核心关联表）

> **关键设计**：多对多。一笔回款可分摊到多张发票/多个计划期/多份合同（如合并付款）。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `record_id` | BIGINT | NOT NULL | FK payment_record |
| `target_type` | VARCHAR(32) | NOT NULL | `plan_item` / `voucher` / `contract`（直接挂合同/发票） |
| `target_id` | BIGINT | NOT NULL | |
| `amount` | DECIMAL(18,2) | NOT NULL | 本次核销金额（带 CHECK > 0） |
| `match_type` | VARCHAR(32) | NOT NULL DEFAULT 'manual' | `manual` / `auto_amount` / `auto_tolerance` / `rule` |
| `match_rule_id` | BIGINT | | 自动核销时引用规则 |
| `matched_by` | BIGINT | NOT NULL | 操作人 |
| `matched_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |
| `remark` | TEXT | | |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | WORM（核销记录不可改） |

**索引**：
- `(tenant_id, record_id)` — 按回款反查
- `(tenant_id, target_type, target_id)` — 按发票/计划反查
- `UNIQUE (record_id, target_type, target_id)` — 防重复核销同一目标

**CHECK 约束**：`amount > 0 AND amount <= remaining_of_record`（由 service 层校验，DB 层用 trigger）

### 3.5 `payment_overdue_rule`（逾期规则配置）

> 按"客户 > 合同"层级覆盖，**全局默认** = 兜底。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `scope` | VARCHAR(32) | NOT NULL | `global` / `customer` / `contract` |
| `scope_id` | BIGINT | | customer_id 或 contract_id |
| `priority` | INT | NOT NULL DEFAULT 0 | 覆盖优先级（contract > customer > global） |
| `pre_due_days` | INT[] | NOT NULL DEFAULT '{7,3,1}' | 到期前 N 天提醒（PG 原生数组） |
| `overdue_intervals` | INT[] | NOT NULL DEFAULT '{1,7,15,30,60}' | 逾期后 N 天分级催收 |
| `notify_channels` | VARCHAR(32)[] | NOT NULL DEFAULT '{in_app,email}' | `in_app` / `email` / `sms` / `dingtalk` |
| `notify_recipients` | VARCHAR(32)[] | NOT NULL DEFAULT '{owner,finance}' | `owner` / `finance` / `manager` / `customer_contact` |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：
- `(tenant_id, scope, scope_id, is_active)`
- `UNIQUE (tenant_id, scope, scope_id) WHERE is_active = TRUE` — 同 scope 只能有一条 active

### 3.6 `payment_aging_snapshot`（账龄快照 = 物化数据）

> **决策**：用"快照表"而非"实时 view"。原因：账龄按 30/60/90/120+ 分桶需要"今天 vs 到期日"计算，每次查实时算 + 扫全表 O(未回款条目) 太慢。
> 每天凌晨 1:00 跑一次，结果存这张表，dashboard 直接查。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL | |
| `snapshot_date` | DATE | NOT NULL | 快照日期 |
| `customer_id` | BIGINT | NOT NULL | |
| `currency` | VARCHAR(8) | NOT NULL DEFAULT 'CNY' | |
| `bucket_current` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | 未到期 |
| `bucket_1_30` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | 逾期 1-30 天 |
| `bucket_31_60` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | |
| `bucket_61_90` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | |
| `bucket_91_120` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | |
| `bucket_120_plus` | DECIMAL(18,2) | NOT NULL DEFAULT 0 | |
| `total_overdue` | DECIMAL(18,2) | | 冗余 = sum(1_30 + 31_60 + ...) |
| `bad_debt_candidate_amount` | DECIMAL(18,2) | | 满足坏账规则的金额（>120 天） |
| `plan_item_count` | INT | | 涉及的计划明细数 |
| `created_at` | TIMESTAMPTZ | NOT NULL DEFAULT NOW() | |

**索引**：
- `UNIQUE (tenant_id, snapshot_date, customer_id, currency)`
- `(snapshot_date DESC, tenant_id)` — 最新快照查询

### 3.7 `payment_terms_template`（账期模板 = 字典表）

> 把"30/30/40"硬编码变成可配置。

| 字段 | 类型 | 约束 | 说明 |
|------|------|-----|------|
| `id` | BIGINT | PK | |
| `tenant_id` | BIGINT | NOT NULL DEFAULT 1 | |
| `code` | VARCHAR(64) | NOT NULL | 例：`STD-30-30-40` / `ONE-SHOT` / `CUSTOM-MILESTONE` |
| `name` | VARCHAR(128) | NOT NULL | |
| `type` | VARCHAR(32) | NOT NULL | `one_shot` / `installment` / `milestone_linked` / `custom` |
| `installments` | JSONB | NOT NULL | 结构：`[{"ratio":0.3,"offset_days":0,"name":"预付款"},{"ratio":0.7,"offset_days":30,"name":"验收款"}]` |
| `description` | TEXT | | |
| `is_system` | BOOLEAN | NOT NULL DEFAULT FALSE | 系统预置（不可删） |
| `is_active` | BOOLEAN | NOT NULL DEFAULT TRUE | |
| `created_at` / `updated_at` | TIMESTAMPTZ | | |

**索引**：`UNIQUE (tenant_id, code)`

**预置数据**（migration seed）：

```
ONE-SHOT          : [{"ratio":1.0,"offset_days":0,"name":"全款"}]
50-50             : [{"ratio":0.5,"offset_days":0,"name":"预付"},{"ratio":0.5,"offset_days":30,"name":"到货"}]
30-30-40          : [{"ratio":0.3,"offset_days":0},{"ratio":0.3,"offset_days":30},{"ratio":0.4,"offset_days":60}]
30-30-30-10       : 4 期
MILESTONE         : [{"ratio":0.3,"trigger":"contract_sign"},{"ratio":0.5,"trigger":"milestone_acceptance"},{"ratio":0.2,"trigger":"final_acceptance"}]
```

### 3.8 ER 关系图

```
                        ┌─────────────────────┐
                        │ sales.contracts     │
                        │ (total_amount,      │
                        │  payment_terms)     │
                        └──────────┬──────────┘
                                   │ 1
                                   │
                                   │ N
                        ┌──────────▼──────────┐
                        │ finance_ar.         │
                        │ payment_plan        │ 1
                        │ (status=active)     │
                        └──────────┬──────────┘
                                   │
                                   │ N
                        ┌──────────▼──────────┐
                        │ payment_plan_item   │
                        │ (sequence, due_date,│
                        │  amount,            │
                        │  received_amount)   │
                        └──┬──────────────┬───┘
                           │              │
                trigger    │              │  matched
                (验收)      │              │  (核销)
                           │              │
                ┌──────────▼─────┐    ┌───▼──────────┐
                │ project.       │    │ payment_     │
                │ milestones     │    │ record       │
                │ (status=       │    │ (amount,     │
                │  accepted)     │    │  status)     │
                └────────────────┘    └───┬──────────┘
                                           │
                                           │ N:N
                                    ┌──────▼──────────┐
                                    │ payment_match   │
                                    │ (target_type:   │
                                    │  plan_item /    │
                                    │  voucher /      │
                                    │  contract)      │
                                    └─────────────────┘

              payment_overdue_rule  ──── scope: global/customer/contract
              payment_aging_snapshot ──  daily snapshot, by customer + currency
              payment_terms_template ── installment JSONB
```

---

## 4. 状态机设计

### 4.1 `payment_plan_item.status` 状态机

```
        ┌───────────┐
        │  pending  │ ◄────────────────────┐
        │ (待回款)   │                      │
        └─────┬─────┘                      │ 关闭（异常）
              │                            │
       部分回款│  全部回款                  │
              ▼                            │
        ┌───────────┐  ┌───────────┐        │
        │  partial  │  │ received  │        │
        │(部分回款)  │  │ (已回款)   │        │
        └─────┬─────┘  └─────┬─────┘        │
              │              │              │
              │  超 X 天      │  超 120 天   │
              │  未结清        │  (坏账规则)  │
              ▼              ▼              │
        ┌───────────┐  ┌───────────┐        │
        │  overdue  │  │ bad_debt  │────────┘
        │  (逾期)    │  │ (坏账)     │
        └─────┬─────┘  └───────────┘
              │ 收回应收
              ▼
        ┌───────────┐
        │ received  │  (结清)
        └───────────┘
```

**转换规则**：

| From | To | 触发 |
|------|----|----|
| pending | partial | 任一 payment_match 金额 < plan_item.amount |
| pending | received | payment_match 累计 = plan_item.amount |
| pending | overdue | 定时任务扫到 due_date < TODAY AND received_amount < amount |
| partial | received | 累计 = amount |
| partial | overdue | 定时任务 |
| overdue | received | 后续回款 |
| overdue / partial | bad_debt | 定时任务，账龄 > `bad_debt_threshold_days`（默认 120）|
| 任意 | cancelled | 手动作废（异常流） |

### 4.2 `payment_record.status` 状态机

```
     ┌──────────────┐
     │ pending_match│ ◄─── 录入但未核销
     │ (待核销)      │
     └──────┬───────┘
            │
   自动/手动核销
            ▼
     ┌──────────────┐
     │   matched    │ ◄─── matched_amount = amount
     │  (已核销)     │
     └──────┬───────┘
            │
            │ 部分核销时状态 = `partial`
            ▼
     ┌──────────────┐
     │   partial    │
     │ (部分核销)    │  ◄─── 0 < matched_amount < amount
     └──────┬───────┘
            │
   退回/作废     │
            ▼
     ┌──────────────┐
     │   reversed   │ ◄─── 录入错误/客户撤款
     │   (作废)      │
     └──────────────┘
```

**约束**：
- `reversed` 状态的 record 不可再核销，需走"反向冲销"（生成负数 payment_record 引用原 source_ref）

### 4.3 状态变更审计

所有 `status` 转换必须写 `system.audit_logs`：
- `resource_type='payment_plan_item'` 或 `'payment_record'`
- `old_value.status` / `new_value.status`
- 写操作人 + IP

---

## 5. API 契约

> Base path：`/api/v1/finance-ar/`
> 鉴权：JWT + Casbin（菜单级 + 数据级 RBAC）
> 错误码：参考 §5.13

### 5.1 回款计划

| Method | Path | 说明 |
|--------|------|------|
| POST | `/payment-plans` | 创建计划（手动输入分期） |
| GET | `/payment-plans` | 分页查询（filter: customer_id / status / date range） |
| GET | `/payment-plans/:id` | 详情（含 items） |
| PUT | `/payment-plans/:id` | 修改（仅 `active` 状态、且未到 first_due_date 前的可改） |
| POST | `/payment-plans/:id/cancel` | 作废（级联 items 状态 → cancelled） |
| **POST** | **`/payment-plans/from-contract/:contractId`** | **核心：从合同自动生成**（按账期模板） |
| POST | `/payment-plans/:id/regenerate-items` | 重新计算 items（用于账期模板更换） |

**关键请求 `POST /from-contract/:contractId`**：

```json
{
  "terms_template_code": "30-30-40",
  "start_date": "2026-06-15",
  "amount_strategy": "by_total_amount",   // by_total_amount / by_total_amount_excl_tax
  "rounding": "round_cent",                // round_cent / last_period_adjust
  "owner_id": 123,
  "remark": "可选"
}
```

**响应**：

```json
{
  "code": 0,
  "data": {
    "plan_id": 9001,
    "items": [
      {"sequence": 1, "amount": "300000.00", "due_date": "2026-06-15", "name": "第 1 期 30%"},
      {"sequence": 2, "amount": "300000.00", "due_date": "2026-07-15", "name": "第 2 期 30%"},
      {"sequence": 3, "amount": "400000.00", "due_date": "2026-08-15", "name": "第 3 期 40%"}
    ],
    "total": "1000000.00"
  }
}
```

### 5.2 回款录入

| Method | Path | 说明 |
|--------|------|------|
| POST | `/payment-records` | 录入单笔 |
| GET | `/payment-records` | 分页查询 |
| GET | `/payment-records/:id` | 详情 |
| POST | `/payment-records/bank-import` | **批量导入银行流水**（CSV / xlsx） |
| POST | `/payment-records/:id/reverse` | 作废（生成反向冲销） |
| GET | `/payment-records/unmatched` | 未核销回款列表（核销工作台入口） |

**`POST /bank-import` 关键**：

```json
{
  "file_id": 12345,           // 上传到 system.attachments 的文件 ID
  "file_format": "csv_cmb",   // 解析器标识
  "default_contract_strategy": "by_payer_match",  // 按付款方反查客户
  "auto_match": true,         // 导入即自动核销
  "tolerance_cents": 1
}
```

**响应**：

```json
{
  "imported_count": 23,
  "auto_matched_count": 18,
  "unmatched_count": 5,
  "errors": [{"row": 7, "error": "金额格式错误"}]
}
```

### 5.3 回款核销

| Method | Path | 说明 |
|--------|------|------|
| POST | `/payment-matches` | 手动核销（核心工作台动作） |
| POST | `/payment-matches/auto` | 触发自动核销（按规则） |
| GET | `/payment-matches` | 查询（filter: record_id / target_type / target_id） |
| DELETE | `/payment-matches/:id` | 撤销核销（仅限 24h 内、有权限人） |

**`POST /payment-matches`**：

```json
{
  "record_id": 5678,
  "items": [
    {"target_type": "plan_item", "target_id": 90011, "amount": "100000.00"},
    {"target_type": "voucher",   "target_id": 1234,  "amount": "50000.00"}
  ],
  "remark": "客户合并打款"
}
```

### 5.4 预警与账龄

| Method | Path | 说明 |
|--------|------|------|
| GET | `/overdue-rules` | 规则列表 |
| POST | `/overdue-rules` | 新建 |
| PUT | `/overdue-rules/:id` | 修改 |
| **GET** | **`/alerts/upcoming`** | **当前预警列表**（到期前 N 天 + 逾期 N 天） |
| GET | `/aging/by-customer` | 按客户账龄（最新快照） |
| GET | `/aging/by-bucket` | 按账龄桶汇总（30/60/90/120+） |
| GET | `/aging/snapshots` | 快照历史（趋势图） |
| POST | `/aging/snapshot-now` | 手动触发快照（管理员） |

### 5.5 跨模块衔接

| Method | Path | 关联模块 | 说明 |
|--------|------|---------|------|
| GET | `/payment-plans/by-contract/:contractId` | contracts | 查合同关联的计划 |
| GET | `/payment-records/by-customer/:customerId` | customers | 客户回款历史 |
| POST | `/payment-plans/items/:itemId/refresh-from-trigger` | milestones | 项目验收后刷新 due_date（钩子） |
| GET | `/receivables/by-customer/:customerId` | customers | 应收账款汇总（AR Aging 报告） |

### 5.6 错误码规范

| Code | HTTP | 含义 |
|------|------|------|
| 0 | 200 | 成功 |
| 40001 | 400 | 参数校验失败（缺字段、类型错） |
| 40101 | 401 | 未登录 / Token 过期 |
| 40301 | 403 | 无权限（Casbin deny） |
| 40401 | 404 | 资源不存在 |
| 40901 | 409 | 状态冲突（如已作废的 record 不能核销） |
| 40902 | 409 | 重复操作（unique 冲突） |
| 42201 | 422 | 业务规则违反（核销金额 > record 未核销金额） |
| 42202 | 422 | 计划金额 ≠ 合同金额（按 `amount_strategy` 校验） |
| 50001 | 500 | 系统异常 |
| 50002 | 500 | 数据库异常 |

**42201 触发示例**：record.amount=1000，matched=600，再核销 500 → 拒绝

---

## 6. 自动化规则与引擎

### 6.1 计划自动生成

**入口**：
- UI：合同详情页"生成回款计划"按钮
- API：`POST /payment-plans/from-contract/:contractId`
- 钩子：合同审批通过后回调（与现有 approval 引擎集成，见 §7.2）

**算法**：

```text
input: contract.total_amount, terms_template.installments, start_date, amount_strategy

1. amount_per_period = floor(total_amount * ratio * 100) / 100  // 保留分
2. items[0..N-2] = amount_per_period
3. items[N-1] = total_amount - sum(items[0..N-2])  // 尾差
   （避免 rounding 损失）
4. due_date[i] = start_date + installments[i].offset_days
5. if trigger_type == 'milestone'：
   trigger_ref_id = null（待验收时刷新）
   due_date[i] = null（占位）
```

**决策点**：
- 默认 `rounding = last_period_adjust`（尾期吸收分差），更符合业务直觉
- 拆分金额 ≠ 合同金额时拒绝（强一致）

### 6.2 到期预警扫描

**触发**：定时任务（§10）

**算法**：

```text
for each plan_item in (status IN ('pending','partial','overdue')
                       AND due_date is not null):

    pre_due_days = effective_pre_due_days(item.contract.customer)  // 走规则覆盖
    overdue_intervals = effective_overdue_intervals(item.contract.customer)

    days_to_due = item.due_date - today()
    days_overdue = -days_to_due if days_to_due < 0 else 0

    # 1. 临期
    if days_to_due in pre_due_days AND last_remind_at is null OR older than 1 day:
        fire_notification(item, level='pre_due', days_to_due)

    # 2. 逾期 - 1/7/15/30/60 分级
    if days_overdue in overdue_intervals:
        fire_notification(item, level='overdue', days_overdue, escalate_to_manager=days_overdue>=15)
```

**通知去重**：`last_remind_at` + 同一 level 当天不重发

### 6.3 自动核销规则

**触发**：回款录入后立即（同步）+ 定时任务兜底（每 30 分钟）

**规则优先级（可配置）**：

1. **精确匹配**（规则 ID 1）：`record.amount == plan_item.due_amount` 且 `record.contract_id == plan.contract_id`
2. **容差匹配**（规则 ID 2）：`|record.amount - plan_item.due_amount| <= tolerance_cents`（默认 1 分）
3. **剩余挂账**（规则 ID 3）：超出部分 → 挂到下一期
4. **合并付款**（规则 ID 4）：一笔回款覆盖多期，按 sequence 顺序摊

**决策点**：
- 容差 > 0.01 元时必须配置审批人（财务总监）
- 合并付款默认不开，需合同级别 `allow_merged_payment = true`

### 6.4 坏账规则

**触发**：每周日扫一次

```text
for each plan_item:
    if (status IN ('overdue','partial') AND days_overdue > bad_debt_threshold_days):
        mark_as_candidate(item)
        notify_finance_director()
        # 不自动转坏账，财务人工确认（避免误杀）
```

**默认阈值**：120 天（可配置）

### 6.5 核销撤销守卫

- 24 小时内可撤销（防误操作）
- 已推送 ERP 凭证的 record 不能撤销（避免账务不一致）
- 撤销需财务经理权限（Casbin role check）

---

## 7. 与 FOIP 现有模块的衔接

### 7.1 衔接矩阵

| 源表 | 目标表 | 触发时机 | 数据流向 |
|------|-------|---------|---------|
| `sales.contracts` | `payment_plan` | 合同审批通过 | 自动生成计划（可选） |
| `payment_plan_item` | `project.milestones` | 验收完成 | 触发 `trigger_type=milestone` 的 item 刷新 due_date |
| `payment_record` | `finance.vouchers` | 核销完成 | 由 finance 模块走现有 voucher 推送链（**不破坏**） |
| `payment_aging_snapshot` | `analysis` schema | 每天 1:00 | 同时写入 analysis 物化视图供 dashboard 消费 |
| `payment_plan_item.status` | `system.notifications` | 状态变更/预警 | 复用现有通知中心 |
| 全部写操作 | `system.audit_logs` | 任意 | 现有 WORM 审计 |
| `finance.revenue_records` | `payment_plan_item.received_amount` | 收入确认 | **可选**：收入确认时刷新计划已收金额（避免双重录入） |

### 7.2 合同审批 → 自动生成计划 钩子

**集成点**：现有 `approval_instances` 状态机

```text
contract status: draft → pending_approval → approved
   ↓
ApprovalEngine callback(biz_type='contract', biz_id=contract.id, action='approved')
   ↓
Hook: ContractApprovedHook
   ↓
if contract.auto_generate_payment_plan == true:
    contract_service → payment_plan_service.CreateFromContract(contract.id)
    notify contract owner with "已生成 N 期回款计划"
```

**配置**：`sales.contracts` 加列 `auto_generate_payment_plan BOOLEAN DEFAULT FALSE`、`default_terms_template_code VARCHAR(64)`（migration 002_otc.sql）

### 7.3 项目验收 → 回款计划刷新 钩子

```text
milestone.status: pending → accepted
   ↓
MilestoneService callback
   ↓
PaymentPlanItemService.RefreshFromTrigger(trigger_type='milestone', trigger_ref_id=milestone.id)
   ↓
- find plan_item where trigger_ref_id = milestone.id
- update due_date = today() + N (N from contract's terms)
- update status if amount = received_amount
- log audit
```

### 7.4 通知中心集成

**新增 notification.biz_type 枚举值**：
- `payment_overdue_warning` — 临期/逾期
- `payment_plan_generated` — 计划已生成
- `payment_match_auto` — 自动核销完成
- `bad_debt_candidate` — 坏账候选

**title 模板**（多语言键）：
- `payment.overdue.warning.title` → "【逾期 X 天】XX 客户 第 N 期 ¥X 未回款"

### 7.5 ERP 适配器边界

**约束**：本设计**不**要求 ERP 集成。回款录入、计划生成、核销全部在 FOIP 内闭环。

**ERP 接口预留**（未来 P2）：
- `IERPAdapter` 已存在（FOIP-ARCHITECTURE.md §1.4），新增方法：
  - `PushPaymentRecord(payment)` — 推送回款到 ERP（用友/金蝶应收模块）
  - `PullBankStatement(dateRange)` — 反向拉银行流水（**金蝶云星空有此能力**）
- **实现顺序**：先做 `PushPaymentRecord`，等客户有 ERP 集成需求再做 Pull

---

## 8. 关键 UI 页面

> 前端栈：React 18 + Ant Design 5 + ProComponents + Tailwind
> 路径前缀：`/finance-ar/*`

### 8.1 页面清单

| Path | 页面 | 关键组件 | 数据来源 |
|------|------|---------|---------|
| `/finance-ar/plans` | 回款计划列表 | ProTable + 状态标签 + 进度条 | GET /payment-plans |
| `/finance-ar/plans/:id` | 计划详情 | Descriptions + Timeline + 操作日志 | GET /payment-plans/:id |
| `/finance-ar/plans/new` | 新建计划（含从合同生成向导） | Steps + ProForm | POST /payment-plans 或 /from-contract |
| `/finance-ar/dashboard` | **回款看板**（核心） | 时间轴 + 4 个数字卡 + 趋势图 | /alerts/upcoming + /aging |
| `/finance-ar/records` | 回款录入 + 列表 | ProTable + 导入按钮 + 状态筛选 | GET /payment-records |
| `/finance-ar/records/new` | 录入单笔 | ProForm | POST /payment-records |
| `/finance-ar/records/import` | **银行流水导入向导** | Upload + 预览 + 字段映射 | POST /payment-records/bank-import |
| `/finance-ar/match` | **核销工作台** | 双栏：左边未核销回款 + 右边待核销发票/计划 | GET /unmatched |
| `/finance-ar/alerts` | 预警中心 | Tabs（临期 / 逾期 1-7 / 8-30 / 30+） + 批量操作 | /alerts/upcoming |
| `/finance-ar/aging` | **账龄分析** | Recharts 柱状图 + 客户排名表 | /aging/by-bucket, /aging/snapshots |
| `/finance-ar/overdue-rules` | 逾期规则配置 | ProTable + 抽屉表单 | /overdue-rules |
| `/finance-ar/customers/:id/receivables` | **客户应收账款详情** | Statistic 卡 + 回款历史 + 计划进度 | 聚合接口 |
| `/finance-ar/templates` | 账期模板管理 | ProTable + JSONB 编辑器 | /terms-templates |

### 8.2 回款看板（核心页）布局

```
┌────────────────────────────────────────────────────────────┐
│  [未回款 ¥X]  [7天内到期 ¥X]  [已逾期 ¥X]  [本年累计回款 ¥X]  │  ← Statistic 卡
├────────────────────────────────────────────────────────────┤
│  ┌─时间轴─────────────────────┐  ┌─账龄分布柱状图────────┐   │
│  │ 今天 6/8                   │  │ 30天内   ████ ¥X     │   │
│  │ ├ 客户A 第2期 ¥10万 (逾期3)│  │ 31-60   ██   ¥X     │   │
│  │ ├ 客户B 第1期 ¥30万 (7天后)│  │ 61-90   █    ¥X     │   │
│  │ ...                        │  │ 90+     ▌    ¥X     │   │
│  └────────────────────────────┘  └────────────────────────┘   │
├────────────────────────────────────────────────────────────┤
│  客户 AR 排名（Top 10）                                       │
│  客户A  ¥200万  ████████████████                            │
│  客户B  ¥150万  ████████████                                 │
│  ...                                                          │
└────────────────────────────────────────────────────────────┘
```

### 8.3 核销工作台（核心页）布局

```
┌──────────────────────────┬──────────────────────────┐
│  未核销回款（左栏）         │  候选目标（右栏）         │
│ ┌────────────────────┐   │ ┌────────────────────┐  │
│ │ PR-202606-0012     │   │ │ 选中：PR-0012 ¥10万│  │
│ │ 客户A 2026-06-01   │   │ │                    │  │
│ │ ¥100,000.00        │   │ │ 候选：             │  │
│ │ ✓ 已选中            │   │ │ □ 计划期 1 (¥10万) │  │
│ ├────────────────────┤   │ │ □ 发票 INV-2026-09 │  │
│ │ PR-202606-0013     │   │ │   (¥10万)          │  │
│ │ 客户B 2026-06-02   │   │ │ □ 合同直挂         │  │
│ │ ¥50,000.00         │   │ │                    │  │
│ ├────────────────────┤   │ │ 分配金额：         │  │
│ │ ...                 │   │ │ [¥100000.00]       │  │
│ └────────────────────┘   │ │                    │  │
│                           │ │  [确认核销]         │  │
│                           │ └────────────────────┘  │
└──────────────────────────┴──────────────────────────┘
```

### 8.4 设计原则

- **状态标签用色**：`pending` 灰、`partial` 蓝、`received` 绿、`overdue` 橙、`bad_debt` 红（直接复用 Ant Design Tag）
- **金额格式化**：千分位 + 人民币符号（`¥1,000,000.00`）
- **响应式**：列表页 ≥1280px 三栏，<1280 折叠为 Tab
- **批量操作**：列表页支持多选 + 批量核销/作废（限 ≤50 条/批）

---

## 9. 可配置化设计（"中大型通用"）

> "中大型通用"=**默认够用、关键路径可调**。不暴露过多配置增加复杂度。

### 9.1 配置层级

| 层级 | 配置项 | 默认 | 调整成本 | 谁可改 |
|------|-------|------|---------|-------|
| **系统** | 默认账期模板 | `30-30-40` | 低（seed migration） | 实施工程师 |
| **租户**（tenant） | 货币、容差、坏账阈值 | CNY/0.01元/120天 | 低（管理后台） | 租户管理员 |
| **客户** | 覆盖逾期规则 | 全局默认 | 中（销售配置） | 销售总监 |
| **合同** | 账期模板、合并付款 | 客户/全局默认 | 低（合同创建时） | 销售 |

### 9.2 关键配置项

| 配置 | 存储位置 | 默认 | 备注 |
|------|---------|------|------|
| `bad_debt_threshold_days` | `system.tenant_config` | 120 | 账龄超 X 天转坏账候选 |
| `match_tolerance_cents` | `system.tenant_config` | 1 | 自动核销容差（分） |
| `pre_due_remind_days` | overdue_rule (global) | {7,3,1} | 到期前提醒 |
| `overdue_intervals` | overdue_rule (global) | {1,7,15,30,60} | 逾期分级 |
| `default_terms_template` | `system.tenant_config` | `30-30-40` | 新合同默认账期 |
| `auto_match_on_record_create` | `system.tenant_config` | TRUE | 录回款即自动核销 |
| `bank_import_enabled` | `system.tenant_config` | TRUE | 关闭则不显示导入按钮 |
| `notify_channels` | overdue_rule | {in_app, email} | |
| `max_undo_hours` | `system.tenant_config` | 24 | 核销撤销时间窗 |

### 9.3 规则覆盖算法（覆盖优先级）

```text
effective_pre_due_days(contract):
    for scope in [contract, customer, global]:
        rule = overdue_rule where scope=X AND scope_id=Y AND is_active
        if rule: return rule.pre_due_days
    return DEFAULT  # {7, 3, 1}
```

**优先级**：contract > customer > global

### 9.4 不暴露的"硬编码"

- 状态机的转换规则 — 业务上无争议
- 核销的会计方向（debit AR / credit Cash）— 由 finance 模块决定
- 快照跑的频率（每天 1 次）— 性能/新鲜度平衡

---

## 10. 定时任务（FOIP 现状缺这层）

> **现状**：FOIP 架构文档里只提到 "node-cron 或 setInterval"，**但服务是 Go（Gin），应该用 `robfig/cron/v3`**。
> 新建 `internal/scheduler/`，**集中管理所有定时任务**（不仅是 OTC），避免散落在各 service。

### 10.1 OTC 相关任务

| Cron 表达式 | 任务 | 实现位置 | 失败重试 |
|------------|------|---------|---------|
| `0 0 * * *` | 到期预警扫描 | `scheduler/job/payment_overdue_scan.go` | 3 次指数退避 |
| `0 1 * * *` | 账龄快照生成 | `scheduler/job/payment_aging_snapshot.go` | 3 次 + 告警 |
| `0 2 * * 0` | 坏账候选扫描 | `scheduler/job/bad_debt_candidate_scan.go` | 3 次 |
| `*/30 * * * *` | 自动核销兜底 | `scheduler/job/payment_match_auto.go` | 不重试（频繁任务） |

**为什么不放 finance.revenue_records 任务？**：那是收入确认时点，不属于回款。

### 10.2 调度器架构

```text
internal/scheduler/
├── scheduler.go              # 主入口，注册 cron job
├── job/
│   ├── payment_overdue_scan.go
│   ├── payment_aging_snapshot.go
│   ├── bad_debt_candidate_scan.go
│   ├── payment_match_auto.go
│   └── interface.go          # Job interface
└── locker/
    └── postgres_locker.go    # 分布式锁（多实例防重复执行）
```

**分布式锁**（Postgres advisory lock 或 Redis SETNX）：
- 防止多实例 FOIP 部署时任务重复触发
- 简单实现：每个 job 开始时 `pg_try_advisory_lock(job_id)`

### 10.3 代码骨架（仅框架）

```go
// internal/scheduler/job/interface.go
package job

import "context"

type Job interface {
    Name() string
    Run(ctx context.Context) error
}

// internal/scheduler/job/payment_overdue_scan.go
package job

import (
    "context"
    "github.com/robfig/cron/v3"
)

type OverdueScanJob struct {
    repo      payment_repo.OverdueScanner
    notify    notification.Sender
    ruleCache overdue_rule_cache.Loader
}

func (j *OverdueScanJob) Name() string { return "payment_overdue_scan" }

func (j *OverdueScanJob) Run(ctx context.Context) error {
    // 1. 加载规则缓存（按 tenant 维度）
    rules, _ := j.ruleCache.LoadAll(ctx)

    // 2. 查所有 active 计划的 pending/partial/overdue items
    items, _ := j.repo.FindItemsNeedingScan(ctx, time.Now())

    for _, item := range items {
        // 3. 解析 effective 规则
        rule := pickEffectiveRule(rules, item)

        // 4. 算 days_to_due / days_overdue
        // 5. 匹配 pre_due / overdue_intervals
        // 6. 触发通知
        // 7. 更新 plan_item.last_remind_at
    }
    return nil
}

// internal/scheduler/scheduler.go
func New() *cron.Cron {
    c := cron.New(cron.WithSeconds(), cron.WithLocation(time.Local))
    c.AddJob("0 0 0 * * *", locker.Wrap(&OverdueScanJob{...}))
    c.AddJob("0 0 1 * * *", locker.Wrap(&AgingSnapshotJob{...}))
    c.AddJob("0 0 2 * * 0", locker.Wrap(&BadDebtScanJob{...}))
    c.AddJob("0 */30 * * * *", locker.Wrap(&MatchAutoJob{...}))
    c.Start()
    return c
}
```

### 10.4 监控与告警

- 任务执行时长打点（Prometheus histogram）
- 失败次数 > 3 触发通知（`notify.boss.system` 通道）
- 任务面板：`/admin/scheduler`（admin role）— 显示下次执行时间、最后结果

---

## 11. 工作量估算

> 假设：1 人天 = 8h 有效编码（不含会议/测试）
> 团队：1 后端（Go）+ 1 前端（React）+ 0.5 QA（兼任）

| 模块 | 后端 | 前端 | QA | 合计 | 备注 |
|------|------|------|------|------|------|
| 数据模型 + migration | 1.5 | 0 | 0 | 1.5 | 含 6 张新表 + seed |
| 账期模板 + 规则 CRUD | 1 | 1.5 | 0.5 | 3 | 字典 + ProTable |
| 计划生成引擎 | 2 | 0.5 | 0.5 | 3 | 含 from-contract + 业务规则 |
| 计划列表/详情/编辑 | 1 | 2 | 0.5 | 3.5 | |
| 回款录入 + 银行流水导入 | 2 | 2.5 | 1 | 5.5 | 导入解析是硬骨头 |
| 自动核销引擎 | 2 | 0 | 0.5 | 2.5 | 4 条规则 |
| 核销工作台 | 1.5 | 3 | 1 | 5.5 | 双栏交互复杂 |
| 预警扫描 + 通知 | 1.5 | 1.5 | 0.5 | 3.5 | 4 个 cron job |
| 账龄分析 + 看板 | 1 | 3 | 0.5 | 4.5 | 物化视图 + 图表 |
| 客户应收详情 | 0.5 | 1.5 | 0.5 | 2.5 | |
| 定时任务基础设施 | 1.5 | 0.5 | 0.5 | 2.5 | scheduler + locker |
| 跨模块钩子（合同/项目/财务） | 1.5 | 0.5 | 0.5 | 2.5 | 集成测试 |
| 文档 + 培训 | 0.5 | 0.5 | 0.5 | 1.5 | 内部 wiki |
| **合计** | **17.5 人天** | **17 人天** | **7 人天** | **41.5 人天** | **约 6 周** |

**风险缓冲**：+30% = **54 人天 / 约 7-8 周**

**依赖外部**：
- 银行流水 CSV 格式约定（客户/财务提供样本，0.5 天）
- 账期模板默认值（业务确认，0.5 天）

---

## 12. 风险与前置依赖

### 12.1 风险

| # | 风险 | 概率 | 影响 | 缓解 |
|---|------|------|------|------|
| R1 | **银行流水格式多源**：招行/建行/银企直联 各家 CSV 列不同 | 高 | 中 | 抽象 `BankStatementParser` 接口，预置 3 家（招行/建行/工行）作为默认实现，剩余客户自配 |
| R2 | **合并付款拆账规则**：客户一笔钱打多个项目，财务扯皮 | 中 | 高 | §6.3 规则 4 必须配 `allow_merged_payment=true` 且需要财务经理审批 |
| R3 | **历史数据迁移**：存量 `finance.payments` 数据如何映射到新 AR 域 | 中 | 中 | 一次性 ETL 脚本：把 payments 按 contract_id 聚合 → 写 payment_record + 一条 plan_item 标记"历史导入" |
| R4 | **多币种**：港币/美元合同与人民币回款的汇率记账 | 低 | 中 | V1 仅支持 CNY，多币种留 P2（关联现有 finance.currency 字典） |
| R5 | **跨租户数据隔离**：定时任务扫表时不带 tenant_id 导致串数据 | 低 | 极高 | 强制 Repository 层注入 tenant_id，加 lint 检查 + 集成测试 |
| R6 | **凭证回滚链路**：核销后再撤销，voucher 推送链路不一致 | 中 | 高 | §6.5 守卫 + 撤销后必须 redo voucher |

### 12.2 前置依赖

| # | 依赖 | 责任方 | 完成时间 | 阻塞点 |
|---|------|-------|---------|-------|
| D1 | 调研报告最终版（特别是 §6.8 9 项 checklist） | market-analyst | 已完成（2026-06-08） | 无 |
| D2 | FOIP `approval_engine` 钩子接口文档 | 后端架构 | T0-XX | 计划自动生成需对接 |
| D3 | `system.notifications` 现有通道清单 | 后端 | T0-XX | 预警通知出口 |
| D4 | 账期模板默认值确认 | 业务（陈峰/PMO） | 本周 | 避免实施拍脑袋 |
| D5 | 银行流水样本（3 家银行） | 实施 | 实施前 1 周 | 导入功能 demo 必须有 |
| D6 | `analysis` schema 物化视图刷新机制 | 后端 | 跟本任务并行 | 看板性能 |

---

## 13. 架构图与数据流

### 13.1 模块视图

```
┌──────────────────────────────────────────────────────────────────┐
│                         foip-web (React)                          │
│   /finance-ar/*   (回款管理全部页面)                                │
└────────────────────────┬─────────────────────────────────────────┘
                         │ HTTP + JWT
┌────────────────────────▼─────────────────────────────────────────┐
│                       foip-server (Gin)                            │
│  ┌─────────────┐ ┌──────────────┐ ┌──────────────────┐            │
│  │  handler/   │ │  service/    │ │  scheduler/      │            │
│  │ finance_ar_ │ │ payment_     │ │ job/             │            │
│  │ handler.go  │ │ plan_svc     │ │  - overdue_scan  │            │
│  │             │ │ payment_     │ │  - aging_        │            │
│  │             │ │ record_svc   │ │    snapshot      │            │
│  │             │ │ payment_     │ │  - bad_debt_     │            │
│  │             │ │ match_svc    │ │    candidate     │            │
│  │             │ │ aging_svc    │ │  - match_auto    │            │
│  └──────┬──────┘ └──────┬───────┘ └──────┬───────────┘            │
│         └───────────────┼─────────────────┘                       │
│                         │                                         │
│  ┌──────────────────────▼──────────────────────┐                  │
│  │     repository/finance_ar_repo.go            │                  │
│  │     (GORM, tenant-aware)                     │                  │
│  └──────────────────────┬──────────────────────┘                  │
└─────────────────────────┼────────────────────────────────────────┘
                          │ SQL
┌─────────────────────────▼────────────────────────────────────────┐
│                    PostgreSQL 16                                   │
│  finance_ar.* (新)  ←→  sales.* + finance.* + project.* (现有)      │
│  system.notifications  ←→  system.audit_logs (WORM)                │
│  analysis.*  ←  aging_snapshot 同步物化                             │
└──────────────────────────────────────────────────────────────────┘
```

### 13.2 关键数据流：合同 → 计划 → 核销 → 预警

```
[1] 合同审批通过
    ApprovalEngine → ContractApprovedHook
    → payment_plan_svc.CreateFromContract(contract_id)
    → INSERT payment_plan + N × INSERT payment_plan_item
    → notify contract owner: "已生成 N 期回款计划"

[2] 客户付款到账 (银行流水)
    FinanceUser → 银行流水导入 / 手动录入
    → INSERT payment_record (status=pending_match)
    → 触发自动核销（同步）
    → payment_match_svc.AutoMatch(record_id)
    → INSERT payment_match × K
    → UPDATE payment_record.status='matched'/'partial'
    → UPDATE payment_plan_item.received_amount (累加)
    → 若 plan_item.received_amount = plan_item.amount:
        UPDATE plan_item.status='received'
        → notify owner: "第 N 期已全额回款"

[3] 定时扫描（每天 0:00）
    OverdueScanJob.Run()
    → 查所有 active 计划中 status IN ('pending','partial','overdue') AND due_date <= today + 7
    → 按 overdue_rule 触发分级通知
    → UPDATE plan_item.last_remind_at

[4] 账龄快照（每天 1:00）
    AgingSnapshotJob.Run()
    → 按 customer × currency 聚合
    → 计算 days_overdue 分布到 5 个 bucket
    → INSERT INTO payment_aging_snapshot
    → REFRESH MATERIALIZED VIEW analysis.ar_aging_mv
```

### 13.3 与其他 P0 模块的衔接

```
                     ┌──────────────────────┐
                     │ P0-1 销售/合同/CPQ   │ (in flight)
                     │ sales.contracts      │
                     └──────────┬───────────┘
                                │ 1
                                │ N
                                ▼
                     ┌──────────────────────┐
       本设计 ───────►│ P0-2 OTC 回款管理    │
                     │ finance_ar.* (新)    │
                     └──────────┬───────────┘
                                │
                  ┌─────────────┼─────────────┐
                  ▼             ▼             ▼
      ┌────────────────┐ ┌────────────┐ ┌──────────────┐
      │ P0-3 项目/验收 │ │ P0-4 财务  │ │ P0-5 通知中心│
      │ milestones     │ │ voucher    │ │ notifications│
      │ → 触发回款计划  │ │ 推送链不动  │ │ 预警出口     │
      └────────────────┘ └────────────┘ └──────────────┘
```

**衔接点**（与其他 P0 任务必须约定）：
- **P0-1 销售/合同**：合同新增 `auto_generate_payment_plan`、`default_terms_template_code` 字段（migration 在 P0-2 提，P0-1 消费）
- **P0-3 项目/验收**：milestone.accepted 钩子调用本设计的 `RefreshFromTrigger` API
- **P0-4 财务/voucher**：`payment_record` 写完后由 P0-4 决定是否生成 voucher（**不强求**本设计触发）
- **P0-5 通知中心**：本设计复用其 `notification.biz_type` 枚举

---

## 14. 代码骨架（不写完整实现）

> 本节只给骨架，便于后续 Sprint 直接落地。**不写完整业务逻辑**。

### 14.1 后端 Model 骨架

```go
// foip-server/internal/model/payment_plan.go
package model

import (
    "time"
    "gorm.io/gorm"
)

type PaymentPlan struct {
    ID                int64           `gorm:"primaryKey" json:"id"`
    TenantID          int64           `gorm:"not null;default:1" json:"tenant_id"`
    Code              string          `gorm:"size:64;not null" json:"code"`
    Name              string          `gorm:"size:256;not null" json:"name"`
    SourceType        string          `gorm:"size:32;not null" json:"source_type"`
    SourceID          int64           `gorm:"not null" json:"source_id"`
    CustomerID        int64           `gorm:"not null" json:"customer_id"`
    TotalAmount       float64         `gorm:"type:decimal(18,2);not null" json:"total_amount"`
    Currency          string          `gorm:"size:8;not null;default:CNY" json:"currency"`
    TermsTemplateCode string          `gorm:"size:64" json:"terms_template_code"`
    InstallmentCount  int             `gorm:"not null" json:"installment_count"`
    Status            string          `gorm:"size:32;not null;default:active" json:"status"`
    StartDate         time.Time       `gorm:"type:date;not null" json:"start_date"`
    EndDate           *time.Time      `gorm:"type:date" json:"end_date,omitempty"`
    OwnerID           int64           `gorm:"not null" json:"owner_id"`
    Remark            string          `gorm:"type:text" json:"remark,omitempty"`
    CreatedAt         time.Time       `json:"created_at"`
    UpdatedAt         time.Time       `json:"updated_at"`
    DeletedAt         gorm.DeletedAt  `gorm:"index" json:"deleted_at,omitempty"`

    Items []PaymentPlanItem `gorm:"foreignKey:PlanID" json:"items,omitempty"`
}

func (PaymentPlan) TableName() string { return "finance_ar.payment_plans" }
```

> 其它 5 张 model 字段参照 §3 的表设计，省略。

### 14.2 Service 骨架

```go
// foip-server/internal/service/payment_plan_service.go
package service

import "context"

type PaymentPlanService interface {
    // 从合同生成
    CreateFromContract(ctx context.Context, contractID int64, req CreateFromContractReq) (*PaymentPlanDTO, error)

    // 创建（手动输入分期）
    Create(ctx context.Context, req CreatePlanReq) (*PaymentPlanDTO, error)

    // 查询
    GetByID(ctx context.Context, id int64) (*PaymentPlanDTO, error)
    List(ctx context.Context, filter PlanFilter) ([]*PaymentPlanDTO, int64, error)

    // 修改
    Update(ctx context.Context, id int64, req UpdatePlanReq) error

    // 作废
    Cancel(ctx context.Context, id int64, reason string) error

    // 重新计算（账期模板更换）
    RegenerateItems(ctx context.Context, planID int64) error
}

// CreateFromContractReq
type CreateFromContractReq struct {
    TermsTemplateCode string    `json:"terms_template_code" binding:"required"`
    StartDate         time.Time `json:"start_date" binding:"required"`
    AmountStrategy    string    `json:"amount_strategy"` // by_total_amount / by_total_amount_excl_tax
    Rounding          string    `json:"rounding"`        // round_cent / last_period_adjust
    OwnerID           int64     `json:"owner_id" binding:"required"`
    Remark            string    `json:"remark"`
}
```

### 14.3 Repository 骨架

```go
// foip-server/internal/repository/payment_plan_repo.go
package repository

import (
    "context"
    "gorm.io/gorm"
)

type PaymentPlanRepo interface {
    Create(ctx context.Context, plan *model.PaymentPlan) error
    CreateItems(ctx context.Context, items []*model.PaymentPlanItem) error
    GetByID(ctx context.Context, tenantID, id int64) (*model.PaymentPlan, error)
    FindBySource(ctx context.Context, tenantID int64, sourceType string, sourceID int64) (*model.PaymentPlan, error)
    List(ctx context.Context, filter PlanFilter) ([]*model.PaymentPlan, int64, error)
    Update(ctx context.Context, plan *model.PaymentPlan) error
    // for scheduler
    FindItemsNeedingScan(ctx context.Context, tenantID int64, asOf time.Time) ([]*model.PaymentPlanItem, error)
}

// impl
type paymentPlanRepo struct {
    db *gorm.DB
}

func NewPaymentPlanRepo(db *gorm.DB) PaymentPlanRepo { return &paymentPlanRepo{db: db} }
```

### 14.4 Handler 骨架

```go
// foip-server/internal/handler/finance_ar_handler.go
package handler

func (h *Handler) CreatePaymentPlanFromContract(c *gin.Context) {
    contractID, err := strconv.ParseInt(c.Param("contractId"), 10, 64)
    // ... 校验 + 调用 service
    // 返回统一响应：{code:0, data: PaymentPlanDTO}
}
```

### 14.5 Scheduler Job 骨架

见 §10.3。

### 14.6 前端 Service 骨架

```typescript
// foip-web/src/services/financeAr.ts
import { request } from '@/utils/request';

export const paymentPlanApi = {
  list: (params: PlanListParams) =>
    request.get<PageResult<PaymentPlan>>('/finance-ar/payment-plans', { params }),

  get: (id: number) =>
    request.get<PaymentPlan>(`/finance-ar/payment-plans/${id}`),

  createFromContract: (contractId: number, data: CreateFromContractReq) =>
    request.post<{ plan_id: number; items: PlanItem[] }>(
      `/finance-ar/payment-plans/from-contract/${contractId}`,
      data,
    ),

  cancel: (id: number, reason: string) =>
    request.post(`/finance-ar/payment-plans/${id}/cancel`, { reason }),
};

export const paymentRecordApi = {
  create: (data: CreatePaymentRecordReq) =>
    request.post<PaymentRecord>('/finance-ar/payment-records', data),

  importBank: (data: BankImportReq) =>
    request.post<BankImportResult>('/finance-ar/payment-records/bank-import', data),

  listUnmatched: (params: UnmatchedParams) =>
    request.get<PageResult<PaymentRecord>>('/finance-ar/payment-records/unmatched', { params }),

  autoMatch: (recordId: number) =>
    request.post(`/finance-ar/payment-matches/auto`, { record_id: recordId }),
};

export const agingApi = {
  byCustomer: () => request.get<AgingByCustomerResp>('/finance-ar/aging/by-customer'),
  byBucket: (params: { snapshot_date?: string }) =>
    request.get<AgingByBucketResp>('/finance-ar/aging/by-bucket', { params }),
  snapshots: (params: { from: string; to: string }) =>
    request.get<AgingSnapshotResp[]>('/finance-ar/aging/snapshots', { params }),
};
```

### 14.7 Migration 命名

`foip-server/migrations/002_otc_payment_management.sql` — 含：
- 6 张新表 + 索引
- 账期模板 seed
- 给 `sales.contracts` 加 2 列（`auto_generate_payment_plan`、`default_terms_template_code`）
- 给 `system.tenant_config` 加默认键

---

## 附录 A：与本调研报告 §6.8 的对照

调研报告 §6.8 "销售↔财务衔接域" 9 项 checklist：

| § | 项 | 本设计 | 备注 |
|---|----|-------|------|
| 1 | [通用] 回款计划（自动生成）| ✓ payment_plan | §3.1, §6.1 |
| 2 | [通用] 回款单 | ✓ payment_record | §3.3, 升级老 payments |
| 3 | [通用] 回款核销（多关联匹配） | ✓ payment_match | §3.4, §6.3 |
| 4 | [项目型 B2B] 回款临期预警 | ✓ overdue_rule.pre_due_days | §3.5, §6.2 |
| 5 | [项目型 B2B] 回款逾期预警 + 分级催收 | ✓ overdue_rule.overdue_intervals | §3.5, §6.2 |
| 6 | [项目型 B2B] 应收账款账龄分析 | ✓ aging_snapshot | §3.6, §10.1 |
| 7 | [项目型 B2B] 坏账准备 | △ bad_debt_candidate 标记 | §6.4, 完整坏账计提走 finance |
| 8 | [通用] 开票/凭证推送 | ✗ 沿用 finance.vouchers | §7.5 |
| 9 | [项目型 B2B] 验收触发回款 | ✓ milestone 钩子 | §7.3 |

**未覆盖**项（2）：
- 第 7 项坏账准备——本设计只做"标记候选"，完整坏账计提走 finance 模块
- 第 8 项开票凭证推送——非本设计范围

---

## 附录 B：术语表

| 术语 | 含义 |
|------|------|
| OTC | Order to Cash，订单到现金 |
| AR | Accounts Receivable，应收账款 |
| AP | Accounts Payable，应付账款（不在本设计范围）|
| 核销 | Reconciliation，回款与发票/计划的匹配动作 |
| 账龄 | Aging，从到期日起算的未回款天数 |
| 坏账 | Bad Debt，预计无法收回的应收款 |
| 账期模板 | Payment Terms Template，约定分期规则的字典表 |
| 里程碑 | Milestone，项目验收节点，作为回款触发钩子 |

---

**文档结束。** 本设计文档覆盖 OTC 回款管理"计划→核销→预警→分析"完整链路，与 FOIP 现有架构兼容，与其他 P0 模块衔接点已在 §13.3 明确。
