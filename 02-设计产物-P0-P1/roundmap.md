# FOIP 销售管理 P0 模块综合补漏路线图

> **文档编号**: ROADMAP-FOIP-SALES-P0-2026-V1.0
> **作者**: architect-dev(架构师 / 全栈工程师)
> **日期**: 2026-06-08
> **状态**: 已定稿
> **输入**:
> - `bidding-design.md`(P0-1,32 人天)
> - `otc-design.md`(P0-2,41.5 人天)
> - `acceptance-design.md`(P0-3,47 人天 v2)
> - 调研报告 `final.md`(6.5/6.6/6.7/6.8 + 12 反直觉点)
> - FOIP 现有代码 `001_init_schema.sql` + `FOIP-ARCHITECTURE.md` §7

---

## 目录

1. [执行摘要](#1-执行摘要)
2. [3 个 P0 设计接口对齐矩阵](#2-3-个-p0-设计接口对齐矩阵)
3. [冲突与不一致清单](#3-冲突与不一致清单)
4. [组合场景下的问题与适配方案](#4-组合场景下的问题与适配方案)
5. [综合路线图(P0/P1/P2)](#5-综合路线图p0p1p2)
6. [实施顺序建议](#6-实施顺序建议)
7. [整体工作量估算与团队规模](#7-整体工作量估算与团队规模)
8. [风险与回退方案](#8-风险与回退方案)
9. [实施 Checklist(交给后续 Sprint)](#9-实施-checklist交给后续-sprint)
10. [附录:关键决策摘要](#附录关键决策摘要)

---

## 1. 执行摘要

### 1.1 三个 P0 模块已就位

| 模块 | 核心能力 | 反直觉点对应 | 工作量 |
|------|---------|------------|--------|
| **P0-1 招投标** | 6 种采购方式 + 11 态状态机 + 8 张表 | 调研反直觉点 1(主流 CRM 不原生)、12(中标→立项断点) | 32 人天 |
| **P0-2 OTC 回款** | 计划→单→核销→预警→分析 5 段闭环 + 6 张表 + 4 个 cron | 调研反直觉点 11(回款 4 步多数 CRM 缺) | 41.5 人天 |
| **P0-3 验收触发** | 5 种类型 + 9 态状态机 + 6 张表 + outbox 跨服务调用 | 调研反直觉点 3(验收归口要独立) | 47 人天 |

**3 个 P0 之间的设计接口已经基本对齐**(P0-3 v2 已修复 v1 与 P0-2 不兼容的 `MarkReadyToInvoice` 问题,改用 P0-2 真实 `refresh-from-trigger` API)。

### 1.2 核心结论(3 句话)

1. **接口冲突:少且可控**——3 个 P0 在事件名/字段类型/状态机命名上存在 7 处不一致,集中在 ① outbox 事件 schema、② 触发器配置 JSONB 风格、③ 跨服务 HTTP 错误码语义(详见 §3);不影响主流程,但需要在 P1 阶段统一。
2. **衔接缺漏:有一处必须 P1 补**——`system.outbox_events` / `system.tenant_config` **在 FOIP 现有 schema 中并不存在**,3 个 P0 都引用了;还有通用合同字段扩展(`auto_generate_payment_plan` / `default_terms_template_code`)和跨服务幂等键的规范化。
3. **实施顺序:先 P0-2 OTC → 再 P0-1 招投标 → 最后 P0-3 验收**——P0-2 不依赖其他 P0,但 P0-3 强依赖 P0-2 的 `refresh-from-trigger` API,P0-1 的"中标→合同"也间接走 P0-2 的合同→回款计划链路(见 §6)。

### 1.3 三个数字

- **3 个 P0 合计工作量**:120.5 人天(原始) / **~152 人天**(含 20-30% buffer)
- **P1 衔接工作**:~25 人天
- **总预算**:~177 人天,**3 人团队约 12-14 周**(3 后端 + 2 前端 + 1 QA)

---

## 2. 3 个 P0 设计接口对齐矩阵

> 矩阵列定义:**源模块 | 触发事件 | 目标模块 | 接收方 | 字段映射 | 是否有统一约定**

### 2.1 跨 P0 接口矩阵(7 条核心)

| # | 源模块 | 触发事件/动作 | 目标模块 | 接收方 | 字段映射 | 统一约定 | 风险/备注 |
|---|--------|--------------|---------|--------|---------|---------|---------|
| **I-1** | **P0-1 招投标**(`sales_tenders.awarded`) | 状态机推进到 `awarded` 后,handler 调目标 endpoint | **P0-2 OTC**(隐式)/ 合同模块 | `POST /api/v1/sales/tenders/{id}/to-contract` → 创建 `sales.contracts` + 触发合同审批 | tender.award_amount → contract.total_amount;tender.procurement_org → contract.customer_name(需先建/查 customer);tender.subject_description → contract.name | **约定松散**:P0-1 假定合同模块已存在,合同模块走现有 `approval_engine` 钩子,合同审批通过后再由 P0-2 钩子 `ContractApprovedHook` 生成 payment_plan | ⚠️ P0-1 文档**未提**"tender.awarded → ContractApprovedHook → P0-2 plan"的链路;实际是 2 段串联,需在实施时**先有合同模块审批流**。 |
| **I-2** | **合同模块**(`sales.contracts` `status: draft→approved`) | 现有 approval_engine 钩子 | **P0-2 OTC**(`payment_plan`) | `POST /api/v1/finance-ar/payment-plans/from-contract/{contractId}` | contract.total_amount → payment_plan.total_amount;contract.payment_terms(JSONB) → terms_template_code(若配) | **OK** —— P0-2 §7.2 明确约定 `auto_generate_payment_plan` 字段需合同先加列 | ✅ 需 P0-2 实施时**先迁移**:`ALTER TABLE sales.contracts ADD COLUMN auto_generate_payment_plan BOOLEAN, ADD COLUMN default_terms_template_code VARCHAR(64)`(P0-2 §14.7 已列) |
| **I-3** | **P0-2 OTC**(`payment_plan_item.trigger_type='milestone'`) | 项目里程碑 `status=completed` | **FOIP project.milestones** → 触发 P0-2 | `POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger` | milestone.id → trigger_ref_id;milestone.actual_date → plan_item.due_date 重算 | **OK** —— P0-2 §3.2 plan_item 预留了 `trigger_type`+`trigger_ref_id` 字段 | ✅ 现有 `project.milestones.status` 枚举无 `accepted`;P0-2 仅消费 `completed` |
| **I-4** | **P0-2 OTC**(`payment_plan_item.trigger_type='acceptance'`) | 验收通过(`acceptance.passed`) | **P0-3 验收** → P0-2 | `POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger`(P0-3 `FinalInvoiceHandler` HTTP 调用 + outbox + X-Idempotency-Key) | acceptance.id → trigger_ref_id;acceptance.amount → 备查;合同级联定位 plan_item | **OK** —— P0-3 v2 已严格对齐 P0-2 真实 API 表面 | ✅ P0-3 §8 详细约定,但**前提是 P0-2 必须在合同创建回款计划时**配置 `trigger_type='acceptance'`——这是 P0-2 实施时要落地的隐含工作 |
| **I-5** | **P0-3 验收**(`acceptance.passed`) | 验收通过 | **FOIP project.projects** 关闭/复盘 | `POST /api/v1/project/projects/{id}/request-close` + `POST /api/v1/okr/retrospectives`(P2 留接口) | acceptance.milestone_id → milestone→project 链 | **约定松散** —— 现有 project 模块的 close 接口未文档化 | ⚠️ P0-3 假设了 `project.projects` 有 `request-close` endpoint,**现有 schema 有 `status` 字段但 close 端点未在架构文档出现**;P0-3 实施时**需要 project 模块配合** |
| **I-6** | **P0-1 招投标**(`sales_tenders.published`) / **P0-2 OTC**(`payment_plan.generated`) / **P0-3 验收**(`acceptance.passed`) | 任意状态变更 | **FOIP system.notifications** | `NotificationService.Create(...)` | event.biz_type: `tender` / `payment_overdue_warning` / `payment_plan_generated` / `acceptance` | **OK** —— 3 个 P0 都用 `system.notifications` 表,biz_type 命名各自独立,无冲突 | ✅ FOIP `system.notifications.biz_type VARCHAR(64)` 字段已留足空间 |
| **I-7** | **3 个 P0 所有写操作** | 任意 | **FOIP system.audit_logs** | `AuditService.Record(...)` | resource_type: `tender` / `payment_plan` / `acceptance` 等 | **OK** —— FOIP `system.audit_logs` 已有 WORM 触发器(防改防删) | ✅ 3 个 P0 都按现有 audit 规范写,无冲突 |

### 2.2 与 FOIP 现有模块接口矩阵(6 条)

| # | P0 模块 | 触发动作 | 现有模块 | 字段映射 | 统一约定 | 备注 |
|---|---------|---------|---------|---------|---------|------|
| **I-8** | P0-1 招投标 | 创建 tender | `sales.customers` | tender.party_id → customers.id(参与方外键) | **OK** | 允许 customer_id 为空(潜在客户场景) |
| **I-9** | P0-1 招投标 | 中标后 | `sales.opportunities`(赢单) | tender.id → opportunity.source_ref | **OK** | P0-1 §5.4 说明 |
| **I-10** | P0-1 招投标 | 上传招标文件 | `system.attachments` | tender.attachments(JSONB) → attachment.id 数组 | **OK** | 复用现有 attachment_service |
| **I-11** | P0-2 OTC | 录入回款 | `finance.payments`(升级) | payment_record 与老 payments 表单向同步 | **决策:新建 finance_ar.payment_record 不改老表** | P0-2 §3.3 决策理由清晰 |
| **I-12** | P0-3 验收 | 创建 phase acceptance | `project.milestones` | milestone.status='completed' 前置 | **OK** | P0-3 §6.3 决定**不改 milestone.status**,只读不写 |
| **I-13** | P0-3 验收 | 内部审核 | `system.approval_instances` | biz_type='acceptance' | **OK** | FOIP 现有 approval_engine 通用 |

### 2.3 矩阵摘要

- **13 条接口** 中 11 条 "OK",2 条 "约定松散"(I-1, I-5)
- 没有任何一条是"❌ 不兼容"
- 最大的实施风险在 **I-1 链路上"P0-1 中标 → 合同 → 合同审批 → P0-2 计划"** 是 3 段串联,任一段断都全链断

---

## 3. 冲突与不一致清单

> 总计 **7 处冲突**,按严重度分 P0(必须本轮解决)/P1(下轮迭代)/P2(后续可优化)

### 3.1 严重冲突(P0 - 必须本轮解决,2 处)

#### 冲突 C-1 ⛔ 【P0】**outbox 事件表不存在**

- **现象**:P0-1 §3.3 和 P0-3 §5.3 都引用 `system.outbox_events` 表(给跨服务调用做异步可靠投递)
- **冲突**:FOIP `001_init_schema.sql` **无此表**! P0-3 v2 §5.3 甚至给出了完整 DDL
- **影响**:P0-1 / P0-3 的跨服务调用都依赖此表;P0-1 的"中标→建合同+建项目"原子性、P0-3 的"验收通过→刷新 plan_item"重试保障都依赖它
- **决策**:**必须**在 P0 实施时**首个 PR** 新建 `system.outbox_events` 表(沿用 P0-3 v2 §5.3 DDL 即可)
- **建议迁移文件**:`foip-server/migrations/002_outbox_events.sql`(作为所有 3 个 P0 的共同前置)

#### 冲突 C-2 ⛔ 【P0】**`system.tenant_config` 表不存在**

- **现象**:P0-2 §9.2 把 6 个全局配置存到 `system.tenant_config`(坏账阈值、容差、默认账期模板等)
- **冲突**:FOIP 现有 schema **无此表**(只有 `system.erp_configs`)
- **影响**:P0-2 全局配置无落地
- **决策**:**必须**新建 `system.tenant_config` 表(简单 KV,key/value JSONB)
- **建议迁移文件**:同 `002_outbox_events.sql` 一起

### 3.2 中等冲突(P1 - 下轮迭代,3 处)

#### 冲突 C-3 🟡 【P1】**事件名命名风格不统一**

| 来源 | 事件名 | 风格 |
|------|--------|------|
| P0-1 招投标 | `tender.awarded` / `tender.published` | `资源.动作` 点号式 |
| P0-2 OTC | (无显式事件,只发 notification) | — |
| P0-3 验收 | `acceptance.passed` / `acceptance.customer_signed` | `资源.动作` 点号式(与 P0-1 一致 ✅) |

- **冲突**:P0-2 几乎没有事件设计(直接写 notification + audit),与 P0-1/P0-3 的"事件驱动"风格不一致
- **影响**:如果 P0-2 后续要 emit 事件给上游(如"回款核销完成 → 通知销售")需要补
- **建议**:P1 增加 P0-2 的事件清单(约 5-6 个,见 §5 P1-1)

#### 冲突 C-4 🟡 【P1】**触发器配置 JSONB schema 不一致**

| 来源 | trigger_config 字段 | 风格 |
|------|---------------------|------|
| P0-1 招投标 | (无,直接发事件) | — |
| P0-2 OTC | (无,硬编码 cron 规则) | — |
| P0-3 验收 | `{"on_pass": [...], "on_partial": [...], "on_failed": [...]}` 每条 `{action, enabled, params}` | 嵌套数组 |

- **冲突**:只有 P0-3 有 trigger_config 设计,P0-1 / P0-2 都是硬编码;如果未来要"招投标中标后做什么动作"也要做 trigger_config,风格由 P0-3 定型
- **影响**:新增模块时(例如 P0-X 客户对账)需要参考 P0-3 风格
- **建议**:P1 抽出通用 trigger_config schema 到 `system.trigger_rule_template` 表(可复用)

#### 冲突 C-5 🟡 【P1】**跨服务 HTTP 错误码语义不一致**

| 模块 | 业务错误风格 |
|------|------------|
| FOIP 现有 | 3000-3999 业务错误(状态不允许、资源冲突) |
| P0-1 招投标 | 3001/3002/3003 状态机/重复/不存在 |
| P0-2 OTC | 42201 业务规则违反(核销金额>record)、409 状态冲突 |
| P0-3 验收 | 40001 参数、40901 状态冲突、42201 业务规则 |

- **冲突**:P0-2 / P0-3 用了 4xxxx(参数)和 409/422(HTTP 业务语义);FOIP 现有约定是 2xxxx(参数)+ 3xxxx(业务),HTTP code 200 + 业务 code
- **影响**:前端 axios 拦截器可能误判 4xx HTTP code 走错误处理(实际上 P0-2/3 用 4xx 是 OK 业务响应)
- **建议**:P1 统一为 FOIP 风格:HTTP 200/4xx(网关级)+ 业务 code(2000-2999 参数 / 3000-3999 业务),P0-2/3 实施时调整

### 3.3 轻微冲突(P2 - 后续优化,2 处)

#### 冲突 C-6 🟢 【P2】**URL 命名空间风格不统一**

| 模块 | 风格 |
|------|------|
| FOIP 现有路由(架构 §7.5) | `/finance/payments` / `/sales/contracts` |
| P0-1 招投标 | `/api/v1/sales/tenders` |
| P0-2 OTC | `/api/v1/finance-ar/payment-plans` |
| P0-3 验收 | `/api/v1/acceptance` |

- **冲突**:
  - P0-1 用了 `/api/v1/...` 风格 + 旧 `/sales/*` 命名空间 → OK
  - P0-2 用了 `/api/v1/finance-ar/...` + 新 schema 名 `finance_ar` → 不与架构文档 §7.5 的 `/finance/*` 一致
  - P0-3 用了 `/api/v1/acceptance` → OK
- **影响**:前端路由配置复杂;影响可忽略
- **建议**:P2 重构 P0-2 路径为 `/api/v1/finance/ar/payment-plans` 或保持现状接受不一致

#### 冲突 C-7 🟢 【P2】**Schema 命名风格不统一**

| 模块 | Schema 名 |
|------|----------|
| FOIP 现有 | `finance` / `sales` / `project` / `system` |
| P0-1 招投标 | `sales`(沿用) |
| P0-2 OTC | **`finance_ar`**(新,AR 域) |
| P0-3 验收 | **`acceptance`**(新) |

- **冲突**:P0-2 / P0-3 都没沿用 FOIP 现有 schema 命名(虽然 P0-2 §3 给了理由:避免污染 finance 域;P0-3 §2.2 理由:验收独立)
- **影响**:数据库对象数量增加;查询时多一层 schema
- **建议**:P2 评估是否合并到 `finance` / `sales`(P0-2 评估建议保留 `finance_ar`,验收 `acceptance` 保留——理由都成立)

### 3.4 通用工具/可复用组件重复造轮子检查

| 工具/组件 | 现有 FOIP | P0-1 招投标 | P0-2 OTC | P0-3 验收 | 重复度 |
|----------|---------|------------|---------|----------|-------|
| 编码生成 | `system.code_rules` 复用 ✅ | 复用 ✅ | 复用 ✅ | 复用 ✅ | 0 |
| 通知中心 | `system.notifications` 复用 ✅ | 复用 ✅ | 复用 ✅ | 复用 ✅ | 0 |
| 审计日志 | `system.audit_logs` 复用 ✅ | 复用 ✅ | 复用 ✅ | 复用 ✅ | 0 |
| 鉴权 | JWT + Casbin 复用 ✅ | 新增 `tender:*` 策略 | 新增 `finance-ar:*` 策略 | 新增 `acceptance:*` 策略 | OK,无重复 |
| 文件上传 | `system.attachments` 复用 ✅ | 复用 ✅ | 复用 ✅(银行流水) | 复用 ✅(验收附件) | 0 |
| 状态机实现 | 散在 service 层 | 11 态 FSM(自有实现) | 2 套状态机(自有) | 9 态 FSM(自有) | ⚠️ **P1 应抽出通用 FSM 引擎** |
| 触发器引擎 | 无 | 硬编码事件 | 硬编码 cron | `trigger_config` JSONB | ⚠️ **P1 抽 trigger engine** |
| **定时任务** | 无 | 无 | 4 个 cron 任务 | 无 | ⚠️ **P1 必须做(否则 P0-2 预警跑不起来)** |
| 跨服务 HTTP 调用 | 无 | 散在 handler | 散在 handler | `outbox + X-Idempotency-Key` 模式 | ⚠️ **P1 抽 HTTP client 中间件** |
| 银行流水解析 | 无 | 无 | 3 家银行 parser | 无 | OK 暂不复用 |
| 模板(JSONB 渲染) | 无 | 标的物自定义字段 | 账期模板 | 验收标准模板 + 触发器 | ⚠️ **P1 抽通用 JSONB schema 引擎** |

**重点**:**3 个 P0 都**复用了 FOIP 现有栈(crud/casbin/code_rule/notification/audit/attachment),没有重新造基础轮子。但有 5 类"业务级可复用组件"是分散实现的——P1 阶段必须抽出。

---

## 4. 组合场景下的问题与适配方案

### 4.1 场景 1:项目型 B2B 全流程(招投标中标 → 立项 → 执行 → 阶段验收 → 项目验收 → 尾款回款)

**链路(完整 8 步)**:

```
[tender 中标]
   ↓ P0-1 内部
tender.awarded 事件 → 通知 owner + sales_director + finance_manager
   ↓ 用户调用
POST /sales/tenders/{id}/to-contract { auto_create_project: true }
   ↓ 服务端
建 contract(status=draft) + 建 project(status=draft) + 建 N 个 milestone
   ↓
合同审批(走 approval_engine)→ contract.status=approved
   ↓ 自动(P0-2 钩子)
ContractApprovedHook → POST /finance-ar/payment-plans/from-contract/{contractId}
   ↓
payment_plan(N 期,尾期 trigger_type='acceptance', trigger_ref_id=null)
   ↓
项目执行(milestone M1/M2/M3 推进)
   ↓
M1 完成(milestone.status=completed)
   ↓
POST /acceptance/from-milestone/{M1.id}  (P0-3 内部)
   ↓
创建 acceptance(type=phase, milestone_id=M1)
   ↓ 客户签署
acceptance.passed
   ↓ P0-3 outbox 派发
FinalInvoiceHandler → POST /finance-ar/payment-plans/items/{X.id}/refresh-from-trigger
   ↓
P0-2 内部更新 plan_item.due_date + 状态 + 触发 voucher 准备
   ↓
财务开票(voucher) → 客户回款(payment_record)
```

**3 个 P0 配合情况**:✅ **完全可走通**,但有 2 处需要施工注意:

| 步骤 | 是否需要新增工作 | 谁负责 |
|------|-----------------|--------|
| 合同审批钩子 → 自动生成计划 | P0-2 `ContractApprovedHook` 需先实施 | P0-2 |
| `trigger_type='acceptance'` + 计划生成 | P0-2 实施 plan_item 时需在合同 auto-generate 时打这个标记 | P0-2 |
| P0-1 `to-contract` 自动建项目 | P0-1 已设计(`auto_create_project=true`) | P0-1 |
| milestone → acceptance 创建 | P0-3 `from-milestone` 已设计 | P0-3 |
| acceptance → plan_item 触发 | P0-3 FinalInvoiceHandler 已设计 + outbox 异步 | P0-3 |
| **回款核销** | P0-2 独立功能,不在 P0-3 链路里 | P0-2 |

**可能卡点**:
1. **I-1 链路 3 段串联**(tender → contract 审批 → P0-2 计划生成)任一环掉链全链断
2. **P0-2 实施时必须把"尾期"识别正确**——需要合同 metadata 标记哪期是"尾期验收款"(靠 payment_terms.installments JSONB 的 `{"trigger":"final_acceptance"}` 标记,P0-2 §3.7 已设计)
3. **P0-3 实施时需要 P0-2 已上线**——`refresh-from-trigger` 是 P0-3 强依赖

### 4.2 场景 2:产品型一次性销售(商机 → 合同 → 一次性验收 → 一次性回款)

**链路**:

```
商机(销售自己跟进)→ 合同(无项目/无招投标)→ 一次性验收(goods 或 one_time 类型)
   → payment_plan 用 ONE-SHOT 账期模板(单期)
   → 客户付款 → payment_record → 核销
```

**3 个 P0 配合情况**:✅ **走得通,但 P0-1 完全不参与**

| 步骤 | 用到谁 | 备注 |
|------|--------|------|
| 商机→合同 | 现有合同模块 | 走 approval_engine |
| 一次性验收 | P0-3 `acceptance(type=one_time, sign_method=receipt)` | P0-3 已设计 |
| 一次性回款计划 | P0-2 `terms_template=ONE-SHOT`(1 期) | P0-2 §3.7 已预置 |
| 核销 | P0-2 自动核销 | 1 期简单场景 |

**问题**:
- P0-1 招投标**完全不参与**,没风险
- P0-3 一次性验收**支持**(`acceptance_type=one_time`)
- P0-2 一期账期**支持**(seed data 预置)
- **可能的卡点**:如果一次性销售的合同金额 > 0 但客户分多次付款(50% 预付 + 50% 货到),P0-2 的 ONE-SHOT 模板不够用,需用 50-50 模板——P0-2 §3.7 也已预置。**OK**

### 4.3 场景 3:服务型分阶段(合同多期服务 → 阶段验收 → 按阶段回款)

**链路**:

```
合同(多期服务,如 12 月 SaaS)→ 验收(每 3 月一次 service 类型)→ 按阶段回款
```

**3 个 P0 配合情况**:⚠️ **基本可走,但 P0-3 验收与 P0-2 计划的对接有歧义**

| 步骤 | 用到谁 | 备注 |
|------|--------|------|
| 合同(多期服务) | 现有合同模块 | OK |
| 验收(service 类型,SLA 评分) | P0-3 `acceptance(type=service)` | P0-3 §10.1 已设计 |
| 阶段回款计划 | P0-2 `terms_template=MILESTONE` + 12 期 | P0-2 §3.7 预置 `MILESTONE` 模板 |
| 按验收回款 | P0-2 plan_item `trigger_type='acceptance'` | OK |

**问题**:
- **12 月 SaaS 合同**用 `MILESTONE` 模板配 4 期(每 3 月 1 期),每期挂 1 次 `service` 验收,验收通过 → 该期可开票——逻辑清晰
- **可能的卡点 1**:每期验收的金额 = 合同总金额 / 4,P0-3 验收单的 `amount` 字段怎么取?P0-3 §6.4 场景 C 说"续约通知,不发事件给 OTC"——**没有正面说金额如何从合同→分摊到每期**。需要 P0-2 实施时把"按验收自动计算"逻辑补上,或 P0-3 实施时扩展"按期回款"模式
- **可能的卡点 2**:**服务型合同的"阶段"可能不是验收而是按 SLA 时间到达**——P0-2 已有 `trigger_type='date'` 处理纯时间触发的场景,OK
- **建议**:**P0-2 / P0-3 任一实施时**先确定"分摊金额计算规则",写入 P0-2 的 `terms_template` JSONB

### 4.4 场景 4:客户取消/拒收(合同取消 → 已开票红冲 → 未开票取消)

**链路**:

```
合同已签订 + 已开票 1 张 + 客户取消
   → 已开票:走 voucher 红冲(走 finance 模块,不在 P0 范围)
   → 未开票 plan_item:作废 plan_item(status=cancelled)
   → 验收单(已建未签):取消 acceptance
```

**3 个 P0 配合情况**:⚠️ **需要补 2 处能力**

| 步骤 | 用到谁 | 备注 |
|------|--------|------|
| 合同取消 | 现有合同模块需 `cancel` 端点 | OK |
| voucher 红冲 | 现有 finance 模块(不在 P0) | OK |
| payment_plan.cancel | **P0-2 §5.1 已设计** `POST /payment-plans/:id/cancel` | ✅ |
| payment_record.reversed | **P0-2 §4.2 已设计** `reversed` 状态 + 反向冲销 | ✅ |
| acceptance.cancel | **P0-3 §4.1 已设计** `POST /acceptance/{id}/cancel` | ✅ |
| 已建但未签的 acceptance | P0-3 cancel 接口 | ✅ |

**问题**:
- **可能的卡点 1**:`payment_plan.cancel` 后,**已发起的 outbox 事件**(如"尾款开票"已发到 outbox 但未派发成功)怎么办?——需要在 `payment_plan.cancel` 时**反向取消 outbox 事件**,但 P0-2 没明确说
- **可能的卡点 2**:合同取消后,**已通过的 acceptance**(如分阶段验收已签)如何处理?理论上合同取消,验收单也要废——**P0-3 没明确说 acceptance 与 contract 的级联关系**
- **建议**:
  - P0-2 实施时补:contract.cancel → 触发 ContractCancelledHook → payment_plan.cancel + 反向取消 outbox 事件
  - P0-3 实施时补:contract.cancel → cascade acceptance → cancelled(不删,留审计)

### 4.5 场景矩阵摘要

| 场景 | 3 个 P0 配合 | 关键卡点 | 建议 |
|------|------------|---------|------|
| 1. 项目型 B2B 全流程 | ✅ OK | I-1 3 段串联 | P0-1 实施时主动测试全链路 |
| 2. 产品型一次性 | ✅ OK(P0-1 不参与) | 无 | 直接走 P0-2 + P0-3 |
| 3. 服务型分阶段 | ⚠️ 需补分摊规则 | P0-3 验收金额取数 | P0-2 / P0-3 任一实施时定规则 |
| 4. 客户取消/拒收 | ⚠️ 需补级联 | 合同取消级联 plan + acceptance | P0-2/3 实施时补 cascade hook |

---

## 5. 综合路线图(P0/P1/P2)

### 5.1 P0(必做,本轮 3 个设计)

| ID | 项目 | 工作量(人天) | 状态 |
|----|------|------------|------|
| P0-A | P0-1 招投标模块落地 | 32(原始)/38(含 20% buffer) | 详细设计已就绪 |
| P0-B | P0-2 OTC 回款管理落地 | 41.5 / 54(含 30% buffer) | 详细设计已就绪 |
| P0-C | P0-3 验收触发机制落地 | 47 / 56.5(含 20% buffer) | 详细设计 v2 已就绪 |
| **P0-D** | **共享前置:`system.outbox_events` + `system.tenant_config` 表迁移** | **3** | **必须** 首个 PR |
| **P0-E** | **共享前置:合同表加 `auto_generate_payment_plan` / `default_terms_template_code` 列** | **1** | P0-B 实施时配套 |
| | **P0 合计** | **124.5 原始 / 152.5 含 buffer** | |

### 5.2 P1(强烈建议,3 个 P0 上线后 1 个月内必做)

| ID | 项目 | 工作量 | 与 P0 依赖 | 说明 |
|----|------|-------|-----------|------|
| **P1-1** | **统一 Event Bus 中间件** | 6 后端 + 2 前端 = 8 | 依赖 P0-D outbox 表 | P0-2 当前没事件设计,补上 `payment.record.created` / `payment.match.completed` / `payment.overdue` 等事件;**所有 3 个 P0 改用统一 EventBus 中间件**(不再各自硬编码),事件名风格 `module.action` 统一 |
| **P1-2** | **统一定时任务基础设施(`internal/scheduler/`)** | 4 后端 + 1 前端 = 5 | 强依赖 P0-B(4 个 OTC cron 任务) | P0-2 §10 已设计 4 个 cron(到期扫描/账龄快照/坏账/自动核销),但**散在 P0-2 内部**;P1 抽到全局 scheduler,带 pg_advisory_lock 分布式锁 + Prometheus 指标 + admin 面板 |
| **P1-3** | **通用可配置字段引擎(JSONB schema)** | 4 后端 + 2 前端 = 6 | 弱依赖(可独立做) | P0-1 tender.custom_fields / P0-2 terms_template.installments / P0-3 acceptance.trigger_config 都是 JSONB;P1 抽出通用 schema 校验 + 可视化渲染,3 个 P0 复用 |
| **P1-4** | **跨服务 HTTP client + 幂等键中间件** | 3 后端 | 依赖 P0-C outbox 派发 | P0-3 FinalInvoiceHandler 已示范(带 X-Idempotency-Key),P1 抽到通用 client;P0-1 / P0-2 后续跨服务调用也用 |
| **P1-5** | **状态机引擎(FSM Library)** | 3 后端 + 1 前端 = 4 | 弱依赖 | P0-1 11 态 / P0-2 2 套 / P0-3 9 态 全部硬编码;P1 抽通用 FSM 引擎(状态转移表 JSON + 守卫函数),3 个 P0 改用配置驱动 |
| **P1-6** | **合同取消级联 hook(`ContractCancelledHook`)** | 2 后端 | 依赖 P0-B 计划 + P0-C 验收 | 场景 4 关键:contract.cancel → 触发 plan.cancel + acceptance.cancel + outbox 反向取消 |
| | **P1 合计** | **~28 人天** | | |

### 5.3 P2(后续可做,3-6 个月后)

> 这些来自调研报告第六节 checklist 标注 [差异化] / [锦上添花] 的项,**不是必做**,按业务优先级排

| ID | 项目 | 工作量 | 与 P0 依赖 | 说明 | 调研对应 |
|----|------|-------|-----------|------|---------|
| **P2-1** | **CPQ 引擎(价目表 + 定价规则 + 折扣审批)** | 25-40 后端 + 15-25 前端 | 依赖现有 customers/products | 反直觉点 4(项目型 B2B CRM 分水岭),BOM ≥ 5 层 + 阶梯定价 + 折扣审批 | §2.3 + §6.3 |
| **P2-2** | **合同模板引擎(多模板 + 电子签章 + 变更留痕)** | 15-20 后端 + 8-12 前端 | 依赖现有 contracts + CA 机构(法大大/上上签) | 反直觉点 5(合同是"唯一真源")—— 模板引擎补 | §2.4 + §6.4 |
| **P2-3** | **招投标报表 / 仪表盘 / 竞争对手分析** | 5 后端 + 5 前端 | 强依赖 P0-A | 反直觉点 7(竞争对手分析);中标率、对手价格分布、区域热力图 | §2.5 + §6.5 |
| **P2-4** | **标书自动生成(NLP 解析招标文件 + 模板填充)** | 20-30 后端 + 10 前端 | 强依赖 P0-A | 调研报告 §2.5 提到头部厂商都没有;**真正的差异化能力**,但 ROI 视客户场景 | §2.5 + §6.5 |
| **P2-5** | **MSA 框架协议 + 订单子单(PO) 独立对象** | 8-12 后端 + 5 前端 | 依赖现有 contracts | 反直觉点 6(主流 CRM 弱化 MSA) | §2.4 + §6.4 |
| **P2-6** | **ERP 适配层(用友/金蝶/SAP 集成)** | 30-50 | 依赖 P0-B(回款推送) | 反直觉点 12(原生无缝 vs 接口集成);FOIP-ARCHITECTURE §1.4 已有 IERPAdapter,P2 落实 | §4.3 + §6.8 |
| **P2-7** | **客户对账(AR 客户对账模块)** | 6-10 后端 + 4 前端 | 依赖 P0-B + P0-C | P0-3 §5.4 留 `CustomerReconcileHandler` 接口,P2 落实 | §6.8 |
| **P2-8** | **复盘工单 / OKR retrospective** | 5-8 后端 + 3 前端 | 依赖 P0-C | P0-3 §5.4 留 `RetrospectiveHandler` 接口 | §6.7 |
| **P2-9** | **决策链覆盖度指标(联系人关系图谱)** | 10-15 后端 + 8 前端 | 依赖现有 contacts | 反直觉点 2(隐性门槛) | §2.1 + §6.1 |
| **P2-10** | **AI 销售预测 / 智能助手(销售易 v2218 风格)** | 15-20 | 依赖现有 opportunities | 反直觉点 11(数据化重点);P2 探索 | §2.2 |
| **P2-11** | **多语言(i18n 完整覆盖)** | 6 后端 + 8 前端 | 依赖 P0-C(已有 i18n_overrides 设计) | P0-3 §10.4 已留 P1,完整 i18n 提到 P2 | §6.4 |
| | **P2 合计**(按优先级选 3-5 个做) | **~80-180 人天** | | |

---

## 6. 实施顺序建议

### 6.1 顺序总论

```
Week 1:    共享前置 (P0-D + P0-E 迁移)                    [0.5 周]
Week 1-4:  P0-2 OTC 回款管理(P0-B)                        [3-4 周]
Week 1-3:  P0-1 招投标模块(P0-A, 与 P0-2 并行)             [3-4 周]
Week 4-6:  P0-3 验收触发机制(P0-C, 强依赖 P0-2 上线)       [3-4 周]
Week 7-8:  联调测试 + Bug 修复                              [2 周]
Week 9-12: P1 衔接工作(P1-1 ~ P1-6,可与 P0 后期并行)       [3-4 周]
```

### 6.2 详细分阶段

#### 阶段 0:共享前置(Week 1 前 2-3 天)

**必做**:
- 迁移 `002_outbox_events.sql`(`system.outbox_events` + `system.outbox_dlq`)
- 迁移 `003_tenant_config.sql`(`system.tenant_config` KV 表)
- 迁移 `004_contracts_payment_plan_columns.sql`(`ALTER TABLE sales.contracts ADD COLUMN auto_generate_payment_plan, default_terms_template_code`)
- 部署:开发环境 + 集成测试环境

**工作**:3 人天(1 后端)

#### 阶段 1:P0-2 OTC 回款管理(Week 1-4)

**优先级最高的原因**:
- 不依赖其他 P0(自包含)
- 提供 P0-3 强依赖的 `refresh-from-trigger` API
- 工作量最大、最复杂(银行流水解析 + 4 个 cron + 跨模块钩子)

**子任务**:
1. Week 1-2:数据模型 + 账期模板 + 计划生成引擎
2. Week 2-3:回款录入 + 银行流水导入(硬骨头)
3. Week 3-4:自动核销 + 核销工作台 + 4 个 cron 任务
4. Week 4:预警通知 + 账龄分析 + 看板 + 客户应收详情

**并行项**:
- P0-1 招投标**可以同步开工**(Week 1-4, 不依赖 P0-2)
- 集成测试环境准备

**依赖/前置**:
- 阶段 0 必须完成
- 银行流水样本(招行/建行/工行)
- 账期模板默认值(业务确认)

#### 阶段 2:P0-1 招投标(Week 1-4,与 P0-2 并行)

**子任务**:
1. Week 1-2:8 张表 + 状态机 + 基础 CRUD
2. Week 2-3:参与方 + 标书 + 评标 + 文档版本
3. Week 3-4:跨模块衔接(to-contract / to-opportunity / to-project)+ 中标后自动立项
4. Week 4:UI 7 页面 + 联调

**前置**:
- 阶段 0 必须完成
- 现有合同审批流已可用(否则 P0-1 `to-contract` 走不通)

**风险**:
- 评标保密性、JSONB 自定义字段查询性能

#### 阶段 3:P0-3 验收(Week 4-6,强依赖 P0-2)

**子任务**:
1. Week 4-5:6 张表 + 状态机 + 19 个 API
2. Week 5:触发器机制(outbox 派发 + 6 个 handler,核心 FinalInvoiceHandler)
3. Week 5-6:UI 6 页面 + 公开签署 H5
4. Week 6:联调 P0-2(关键:refresh-from-trigger 真实调用)

**前置(强)**:
- P0-2 已在测试环境跑通(否则验收模块集成测试无目标)
- `system.outbox_events` 表已就位
- `project.milestones` 表 `status='completed'` 状态可达(项目模块功能可用)

**风险**:
- 跨服务调用可靠性(outbox + 重试 + DLQ)
- 电子签法律效力

#### 阶段 4:联调 + Bug 修复(Week 7-8)

- 跑通场景 1(项目型 B2B 全流程):tender → contract → plan_item → milestone → acceptance → final_invoice
- 跑通场景 2(产品型一次性):contract → plan_item → one_time acceptance → payment
- 跑通场景 4(客户取消):contract.cancel → plan.cancel cascade
- E2E 测试覆盖率 ≥ 70%
- 性能压测:1000 并发 tender 创建、10000 plan_item 预警扫描 < 30s

#### 阶段 5:P1 衔接(Week 9-12,与阶段 4 末并行)

- P1-1 / P1-2 是 P0-2 上线后**立刻**就要的(否则定时任务散、事件没统一)
- P1-3 / P1-5 可以在 P0 全部上线后再做
- P1-6 合同取消级联,场景 4 强需求

### 6.3 关键依赖图

```mermaid
graph LR
  S0[阶段0:共享前置] --> B[P0-2 OTC]
  S0 --> A[P0-1 招投标]
  A -.-> C[P0-3 验收]
  B ==> C
  C --> T1[联调测试]
  T1 --> P1[P1衔接]
  P1 --> P2[P2探索]
```

实线 = 强依赖,虚线 = 弱依赖

### 6.4 可并行项

| 可并行 | 团队 |
|--------|------|
| 阶段 0 + P0-1 + P0-2 | 1 后端专做阶段 0,2 后端分头做 P0-1 和 P0-2 |
| P0-3 联调 + P1-1/P1-2 调研 | 1 后端做联调,1 后端提前调研 EventBus 设计 |

---

## 7. 整体工作量估算与团队规模

### 7.1 工作量汇总

| 阶段 | 工作量(人天) | 备注 |
|------|------------|------|
| 阶段 0 共享前置 | 4 | 4 迁移文件 + 部署 |
| P0-1 招投标 | 38(含 20% buffer) | bidding-design.md §9 |
| P0-2 OTC | 54(含 30% buffer) | otc-design.md §11 |
| P0-3 验收 | 56.5(含 20% buffer) | acceptance-design.md §11 |
| 联调 + Bug 修复 | 15 | 2 周 × 3 人 |
| P1 衔接(6 项) | 28 | 估算 |
| **P0+P1 总计** | **195.5 人天** | |

### 7.2 团队规模建议

| 角色 | 人数 | 理由 |
|------|------|------|
| **后端(Go)** | 3 | 3 个 P0 模块各 1 人主程;P0-2 / P0-3 跨服务对接需要资深 |
| **前端(React)** | 2 | P0-1 + P0-2 + P0-3 共 19 个 UI 页面,2 人并行 |
| **QA** | 1 | E2E 自动化 + 集成测试(关键路径 3 个场景) |
| **架构师(你)** | 0.5 | 跨模块争议仲裁 + API 对齐 + 评审 |
| **合计** | **6.5 人** | |

### 7.3 排期(乐观/标准/保守)

| 排期 | 工时/天 | 持续时间 |
|------|--------|---------|
| 乐观(6 人全速) | 195.5 / 6.5 ≈ 30 人天/人 | **5-6 周** |
| 标准(双 sprint 并行) | 按阶段排 | **10-12 周** |
| 保守(含学习曲线/节假日/回归测试) | × 1.3 = 254 人天 | **14-16 周**(约 3.5 个月) |

**建议**:按 **12 周(3 个月)标准排期**,P0 上线后 P1 紧接着 4 周收尾,共 16 周(4 个月)。

---

## 8. 风险与回退方案

### 8.1 风险表

| ID | 风险 | 概率 | 影响 | 缓解 |
|----|------|------|------|------|
| R1 | **P0-2 银行流水解析适配慢**(3 家银行 + 客户自配) | 高 | 中 | 抽象 `BankStatementParser` 接口,先做 2 家(招行/建行)够 demo,工行/客户自配 P1 补 |
| R2 | **P0-3 跨服务调用稳定性**(outbox 跑挂了) | 中 | 高 | outbox worker 加 Prometheus 监控 + 失败告警 + DLQ 管理员手动重试 endpoint |
| R3 | **P0-1 状态机分支遗漏**(11 态可能漏边) | 中 | 中 | 状态机版本化(`version` 字段);新增转移无需改代码;管理员强制转移 endpoint 兜底 |
| R4 | **JSONB 字段查询性能** | 中 | 中 | 对常用 JSONB key 建 GIN 索引;查询走 `@>` |
| R5 | **回款合并付款拆账规则扯皮** | 中 | 高 | 强制配 `allow_merged_payment=true` + 财务经理审批 |
| R6 | **P0-1 / P0-2 / P0-3 实施时互相等待** | 中 | 高 | **P0-1 / P0-2 并行**,P0-3 排在 P0-2 之后;P0-3 实施用 mock 调 P0-2 接口先行 |
| R7 | **电子签法律效力问题** | 低 | 中 | 默认走"邮件+签收回执"双确认,esign 留为可选 |
| R8 | **多租户数据隔离(tenant_id)** | 低 | 极高 | 强制 Repository 层注入 tenant_id + lint 检查 + 集成测试 |
| R9 | **合同审批流深度未文档化**(I-1 链路) | 中 | 中 | P0-1 实施时**先验证**现有 approval_engine 是否支持 `biz_type='contract'`,不支持则补端点 |
| R10 | **`project.projects` 关闭 endpoint 不存在**(I-5 链路) | 中 | 中 | P0-3 实施时**先验证** `POST /project/projects/{id}/request-close` 是否存在,不存在则补一个最小 close 端点(1 人天) |

### 8.2 任一 P0 延期的回退方案

| 延期场景 | 回退方案 |
|---------|---------|
| **P0-2 延期** | **P0-3 验收可先做**(验收模块独立,只依赖 P0-2 的 refresh-from-trigger,P0-3 可先做主流程,跨服务调用**打 mock 桩**);P0-1 招投标也基本可继续(只受影响"中标后合同审批 → P0-2 自动建计划"这条链) |
| **P0-1 延期** | **P0-2 / P0-3 完全不受影响**(它们不依赖招投标);**功能缺失**:"中标→立项" 断点,需手动建项目(影响调研反直觉点 12 修复) |
| **P0-3 延期** | **场景 1 退化为**:tender → contract → plan_item,验收环节**走现有 `project.milestones.status='accepted'` 文字记录**,不调 P0-2 的 refresh-from-trigger。**调研反直觉点 3 修复不完全**,但主流程不堵 |

### 8.3 "如果只做 1 个 P0,选谁?" 最小方案

**推荐:做 P0-2 OTC 回款管理**

**理由**(按优先级):
1. **覆盖面最广**:覆盖调研报告反直觉点 11(回款 4 步)+ 反直觉点 12 部分(回款管理是销售财务衔接核心)
2. **不依赖其他 P0**:可独立交付,马上产生业务价值
3. **不阻塞其他模块**:P0-1 / P0-3 仍可继续设计,只是最终落地时需要 P0-2 的 API 已存在
4. **ROI 最高**:OT 4 步闭环对项目型 B2B 是"命门"(调研 §4.2),客户愿付费
5. **风险中等**:银行流水解析和定时任务都有技术难度,但不卡业务

**次选 P0-1 招投标**:
- 适合**项目型 B2B 客户**优先
- 反直觉点 1 + 12 一次解决

**不建议先做 P0-3**:
- 强依赖 P0-2 上线
- 验收模块单独价值不大(没有回款联动就只是个表单系统)

### 8.4 "如果做 2 个 P0,选谁?" 推荐

**P0-2 OTC + P0-1 招投标**(推荐,见实施顺序)

**理由**:
- 2 个都是"独立可交付,价值高"
- 项目型 B2B 客户 2 个一起上,直接反超调研报告里"主流 CRM 缺招投标 + 缺回款闭环"两大痛点
- P0-3 验收放后面(等 P0-2 跑稳)

---

## 9. 实施 Checklist(交给后续 Sprint)

> 给后续 sprint 团队的 checklist,标 P0 / P1 / P2

### 9.1 P0 阶段

- [ ] **【P0-D】** 迁移 `002_outbox_events.sql`(`system.outbox_events` + `system.outbox_dlq` 表)
- [ ] **【P0-D】** 迁移 `003_tenant_config.sql`(`system.tenant_config` KV 表)
- [ ] **【P0-E】** 迁移 `004_contracts_payment_plan_columns.sql`(`sales.contracts` 加 2 列)
- [ ] **【P0-D】** 部署 outbox worker(消费 `system.outbox_events`,30s 轮询)
- [ ] **【P0-B / P0-2】** 实施 6 张表 + 5 个 API 端点族 + 4 个 cron 任务
- [ ] **【P0-B】** 与合同审批 hook 集成(`ContractApprovedHook` → `from-contract`)
- [ ] **【P0-A / P0-1】** 实施 8 张表 + 16 个 API 端点 + 11 态状态机
- [ ] **【P0-A】** 与合同模块 + 项目模块集成(`to-contract` + `auto_create_project`)
- [ ] **【P0-C / P0-3】** 实施 6 张表 + 19 个 API 端点 + 9 态状态机
- [ ] **【P0-C】** 实施 6 个 outbox handler(核心 FinalInvoiceHandler)
- [ ] **【P0-C】** 集成 P0-2(调 `refresh-from-trigger`)
- [ ] **【P0-C】** 与 project.milestones 集成(`from-milestone` 端点)
- [ ] **【P0-联调】** 跑通场景 1(项目型全流程)
- [ ] **【P0-联调】** 跑通场景 2(产品型一次性)
- [ ] **【P0-联调】** 跑通场景 4(客户取消)
- [ ] **【P0-QA】** E2E 测试覆盖 ≥ 70%
- [ ] **【P0-QA】** 性能压测(1000 并发 tender / 10000 plan_item 扫描 < 30s)

### 9.2 P1 阶段

- [ ] **【P1-1】** 抽出 `internal/eventbus/` 统一中间件(P0-2 / P0-3 改用)
- [ ] **【P1-2】** 抽出 `internal/scheduler/` + pg_advisory_lock + admin 面板
- [ ] **【P1-3】** 抽出 JSONB schema 校验 + 可视化渲染
- [ ] **【P1-4】** 抽出跨服务 HTTP client + 幂等键中间件
- [ ] **【P1-5】** 抽出通用 FSM 引擎(配置驱动状态机)
- [ ] **【P1-6】** 实施 `ContractCancelledHook` 级联 plan + acceptance

### 9.3 P2 阶段(按业务优先级选)

- [ ] **【P2-1】** CPQ 引擎(价目表 + BOM + 折扣审批)
- [ ] **【P2-2】** 合同模板引擎 + 电子签章集成
- [ ] **【P2-3】** 招投标报表 + 仪表盘
- [ ] **【P2-4】** 标书自动生成(NLP)
- [ ] **【P2-5】** MSA + PO 框架协议
- [ ] **【P2-6】** ERP 适配层落地
- [ ] **【P2-7】** 客户对账模块
- [ ] **【P2-8】** 复盘工单 / OKR retrospective
- [ ] **【P2-9】** 决策链覆盖度指标
- [ ] **【P2-10】** AI 销售预测
- [ ] **【P2-11】** 完整 i18n

---

## 附录:关键决策摘要

### 决策 D1:共享前置(outbox + tenant_config + 合同 2 列)必须本轮完成

- **决策**:本轮 3 个 P0 实施前,必须**先**完成 4 个共享迁移
- **理由**:P0-1 / P0-3 都强依赖 outbox 表,P0-2 强依赖 tenant_config 和合同扩展列;任一缺失导致 3 个 P0 都要重新设计
- **时间**:0.5 周 + 3 人天

### 决策 D2:实施顺序 → P0-2 → P0-1 → P0-3

- **决策**:**P0-2 OTC 最先做**(独立、价值高、提供 P0-3 依赖);P0-1 与 P0-2 **并行**(也独立);P0-3 验收**最后**(强依赖 P0-2)
- **理由**:
  - P0-2 是 P0-3 跨服务调用的目标,P0-3 没 P0-2 跑不起来
  - P0-2 工作量最大、技术难度最高(银行流水、定时任务),先做先消化风险
  - P0-1 与 P0-2 业务上独立,可并行节省时间
- **反例**:如果先做 P0-3,P0-3 等 P0-2 上线才能联调,浪费 2-3 周

### 决策 D3:P0 投资 ~152.5 人天,P1 衔接 ~28 人天,总 ~180 人天

- **决策**:本轮 3 个 P0 + P1 衔接共约 180 人天,**6.5 人 × 12 周**
- **理由**:见 §7.1

### 决策 D4:3 个 P0 之间的不一致**不阻塞**,P1 阶段统一

- **决策**:冲突 C-1 / C-2 必须本轮解决;冲突 C-3 ~ C-5 留到 P1 统一;冲突 C-6 / C-7 接受现状 P2 优化
- **理由**:3 个 P0 主流程不卡;P1 的 6 项工作中有 3 项(EventBus / 状态机引擎 / JSONB schema 引擎)正好能消化这些冲突

### 决策 D5:"只做 1 个 P0 选谁" → P0-2 OTC

- **决策**:如果预算只够 1 个 P0,优先 P0-2 OTC
- **理由**:见 §8.3

### 决策 D6:场景 4(客户取消)级联需要 P1-6 补

- **决策**:合同取消级联(plan.cancel + acceptance.cancel)不在 P0 范围,留到 P1-6
- **理由**:P0-1 / P0-2 / P0-3 都没明确级联规则;实际业务必有需求,P1 必做

### 决策 D7:`finance_ar` / `acceptance` 新 schema 命名**接受**

- **决策**:P0-2 用 `finance_ar`,P0-3 用 `acceptance`,**不与 FOIP 现有 schema 命名一致**,接受现状
- **理由**:P0-2 文档已给出"避免污染 finance 域"理由;P0-3 文档已给出"验收独立"理由;P2 阶段可重新评估

### 决策 D8:不做"招投标 → 验收"直接端点

- **决策**:P0-3 v2 明确**不**新增 tender→acceptance 直接 API,走 4 步间接链路
- **理由**:P0-1 已有 `to-contract` → 合同审批 → 计划生成 → milestone → acceptance 完整链路,中间链路已可走通;不重复造端点

---

## 文档结束

**3 句话摘要**:

1. 3 个 P0 设计的接口基本对齐,存在 7 处冲突但 5 处 P1 统一即可,2 处共享前置必须本轮完成(`.outbox_events` + `.tenant_config`)。
2. 实施顺序:**P0-2 OTC → P0-1 招投标(并行)→ P0-3 验收**;P0-3 强依赖 P0-2 的 `refresh-from-trigger` API。
3. 总工作量约 **180 人天**(P0 ~152 + P1 ~28),**6.5 人 × 12 周**;"只做 1 个" 选 P0-2。
