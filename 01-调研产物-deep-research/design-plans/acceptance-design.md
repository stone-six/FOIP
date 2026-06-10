# FOIP 验收触发机制 — 详细设计 (v2.0)

> **文档编号**：DESIGN-FOIP-ACCEPTANCE-2026-V2.0
> **对应任务**：P0-3 验收触发机制
> **业务定位**：中大型通用（货物验收 / 服务验收 / 阶段验收 / 一次性验收）
> **设计基线**：FOIP 现有 milestones / projects / contracts / vouchers / payments / notifications
> **P0 兄弟任务对齐**：P0-1 招投标(`/api/v1/sales/tenders/...`)、P0-2 OTC(`/api/v1/finance-ar/...`)
> **撰写日期**：2026-06-08 (v2 重写)
> **关键修复**：v1 中 `payment_plan.MarkReadyToInvoice()` 为自创接口,与 P0-2 OTC 实际 API 表面不兼容;v2 改用 P0-2 真实 API `POST /payment-plans/items/:itemId/refresh-from-trigger`

---

## 目录

1. [设计目标与边界](#1-设计目标与边界)
2. [核心实体（数据模型）](#2-核心实体数据模型)
3. [状态机](#3-状态机)
4. [API 契约](#4-api-契约)
5. [触发器机制（与 P0-2 OTC 真实 API 对齐）](#5-触发器机制与-p0-2-otc-真实-api-对齐)
6. [与 FOIP 现有模块衔接](#6-与-foip-现有模块衔接)
7. [与 P0-1 招投标衔接](#7-与-p0-1-招投标衔接)
8. [与 P0-2 OTC 衔接（重点修复）](#8-与-p0-2-otc-衔接重点修复)
9. [关键 UI 页面](#9-关键-ui-页面)
10. [可配置化设计](#10-可配置化设计)
11. [工作量估算](#11-工作量估算)
12. [风险与前置条件](#12-风险与前置条件)

---

## 1. 设计目标与边界

### 1.1 解决的问题

调研报告第七节反直觉点 3 明确指出：

> 销售易归"现场服务云"、金蝶归"项目模块"、纷享归"客户模块"——FOIP 不能走任何一个，要做**独立验收模块**。

FOIP 现有 `project.milestones` 表只预留 `acceptance_criteria TEXT` 字段（描述性记录），**没有真正的验收单/签署/结果判定/跨模块触发**。`finance_ar.payment_plan_item` 预留了 `trigger_type` 字段（值可为 `'acceptance'`）和 `trigger_ref_id` 字段，但**目前没有"验收通过 → 触发刷新 due_date"的调用方**。

### 1.2 设计目标

| 目标 | 描述 | 优先级 |
|------|------|--------|
| 独立模块 | 验收是一等公民,**不挂** project / sales / service 任何一个下 | P0 |
| 类型可配置 | 货物 / 服务 / 项目阶段 / 一次性 / 自定义 | P0 |
| 模板可配置 | 验收标准 / 签署方式 / 触发规则 全部配置化 | P0 |
| 跨模块触发 | 通过 → 触发 OTC 尾款可开票、项目关闭、客户对账 | P0 |
| 客户可见 | 邮件链接/电子签章/签收回执,多签署方式 | P0 |
| 与 P0-2 OTC 真实 API 对齐 | 用 `refresh-from-trigger` 而非自创 | **P0(v2 修复重点)** |
| 与 P0-1 招投标衔接 | 走 tender→contract→project→milestone→acceptance 链 | P1 |
| 多语言 | 验收单模板可配中英 | P1 |

### 1.3 边界

**属于验收模块**：
- 验收单创建/提交/审核
- 验收明细(数量/规格/SLA/主观评分)
- 验收标准模板
- 客户签署(电子签/签收回执/邮件确认)
- 验收结果判定
- 验收后续动作追踪
- 验收后业务事件 emit(OTC 消费、项目消费)

**不属于验收模块(仅消费/触发)**：
- 合同条款本身(仅从 contract 读)
- 项目执行(不通过时仅触发"回退"事件)
- 财务开票/回款(由 finance_ar 模块消费触发器)
- 客户对账单(由 finance_ar 生成)

---

## 2. 核心实体（数据模型）

### 2.1 ER 关系图

```
                    ┌──────────────────┐
                    │  acceptance_     │
                    │  criterion_tpl   │  (验收标准模板)
                    └────────┬─────────┘
                             │ 1:N
                             ▼
┌──────────┐  1:N   ┌──────────────────┐  1:N   ┌──────────────────┐
│ contract │◀───────│   acceptance     │───────▶│  acceptance_item │
└──────────┘        │     (验收单)     │        │   (验收明细)     │
                    └────┬─────┬───────┘        └──────────────────┘
                         │     │ 1:N
              1:N        │     ▼
       ┌────────────────┤   ┌──────────────────┐
       ▼                │   │  acceptance_     │
┌──────────────┐        │   │  signature       │  (签署)
│ acceptance_  │        │   └──────────────────┘
│ result       │  1:1   │
│ (结果)       │◀───────┤   ┌──────────────────┐
└──────────────┘        │   │  acceptance_     │
       │                └──▶│  followup        │  (后续动作)
       │ 1:N              │  (后续动作)        │
       ▼                  └──────────────────┘
┌──────────────┐
│ acceptance_  │
│ timeline     │  (审计/时间线)
└──────────────┘
```

**v2 调整说明**：v1 用了 7 张表(timeline 与 followup 分开),v2 简化为 **6 张表**:把 timeline 合并入 `acceptance_followup.payload`(每次写操作由 service 层写 audit_log,验收模块不单独维护 timeline 表)。

外键关联(与 FOIP 现有表):

```
acceptance.contract_id   → sales.contracts.id
acceptance.project_id    → project.projects.id        (可选,阶段验收必填)
acceptance.milestone_id  → project.milestones.id      (可选,阶段验收必填)
acceptance.customer_id   → sales.customers.id
acceptance.criterion_tpl_id → acceptance_criterion_tpl.id
acceptance_item.criterion_id → acceptance_criterion_tpl.id  (可选)
acceptance_signature.acceptance_id → acceptance.acceptance.id
acceptance_result.acceptance_id  → acceptance.acceptance.id (1:1)
acceptance_followup.acceptance_id → acceptance.acceptance.id
```

### 2.2 Schema 命名

新建独立 schema **`acceptance.*`**,与 FOIP 现有命名风格一致(sales.*/project.*/finance.*/finance_ar.*/hr.*/system.*)。

### 2.3 表结构（PostgreSQL DDL）

#### 2.3.1 `acceptance.acceptance` — 验收单主表

```sql
CREATE TABLE acceptance.acceptance (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,

    -- 编码: AC-2026-0001(由 code_rule 引擎生成)
    code                VARCHAR(64) NOT NULL,
    title               VARCHAR(256) NOT NULL,

    -- 类型: goods(货物) / service(服务) / phase(项目阶段) /
    --       one_time(一次性) / custom
    acceptance_type     VARCHAR(32) NOT NULL,

    -- 状态: draft / submitted / reviewing / customer_confirming /
    --       passed / partial_passed / failed / archived / cancelled
    status              VARCHAR(32) NOT NULL DEFAULT 'draft',

    -- 关联: 合同 / 项目 / 里程碑 / 客户(按 acceptance_type 决定是否必填)
    contract_id         BIGINT,                   -- 阶段验收/服务/货物 必填
    project_id          BIGINT,                   -- 阶段验收 必填
    milestone_id        BIGINT,                   -- 阶段验收 必填,其余可选
    customer_id         BIGINT NOT NULL,

    -- 时间
    planned_date        DATE,
    submitted_at        TIMESTAMPTZ,
    customer_sent_at    TIMESTAMPTZ,
    customer_signed_at  TIMESTAMPTZ,
    finalized_at        TIMESTAMPTZ,
    archived_at         TIMESTAMPTZ,

    -- 金额(分,DECIMAL 与 FOIP 其他表保持一致)
    amount              DECIMAL(18,2) NOT NULL DEFAULT 0,
    currency            VARCHAR(8) NOT NULL DEFAULT 'CNY',

    -- 文本
    description         TEXT,
    internal_remark     TEXT,
    rejection_reason    TEXT,

    -- 模板引用
    criterion_tpl_id    BIGINT,

    -- 签署方式: esign / receipt / email_link / wechat
    sign_method         VARCHAR(32) NOT NULL DEFAULT 'esign',

    -- 触发器配置(JSONB): 哪些动作在哪种结果下启用
    -- 例: {"on_pass":["final_invoice","close_project","retrospective"],
    --      "on_partial":["rectify_ticket"],"on_failed":["rollback_execution"]}
    trigger_config      JSONB NOT NULL DEFAULT '{}',

    -- 多语言覆盖
    i18n_overrides      JSONB NOT NULL DEFAULT '{}',

    -- 附件 ID 列表(JSONB 数组,引用 system.attachments)
    attachment_ids      JSONB NOT NULL DEFAULT '[]',

    -- 人员
    owner_id            BIGINT NOT NULL,
    created_by          BIGINT NOT NULL,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_acceptance_code
    ON acceptance.acceptance(tenant_id, code) WHERE deleted_at IS NULL;
CREATE INDEX idx_acceptance_contract  ON acceptance.acceptance(contract_id);
CREATE INDEX idx_acceptance_project   ON acceptance.acceptance(project_id);
CREATE INDEX idx_acceptance_milestone ON acceptance.acceptance(milestone_id);
CREATE INDEX idx_acceptance_customer  ON acceptance.acceptance(customer_id);
CREATE INDEX idx_acceptance_status    ON acceptance.acceptance(status);
CREATE INDEX idx_acceptance_type      ON acceptance.acceptance(acceptance_type);
CREATE INDEX idx_acceptance_planned   ON acceptance.acceptance(planned_date);
```

**v1 → v2 字段调整**:
- `amount` 改 `DECIMAL(18,2)` 与 FOIP 现有 `finance_ar.payment_plan_item.amount` 一致(v1 误用 BIGINT 分)
- `currency` 沿用 VARCHAR(8) 与 finance_ar 一致
- 新增 `i18n_overrides` 字段

#### 2.3.2 `acceptance.acceptance_item` — 验收明细

```sql
CREATE TABLE acceptance.acceptance_item (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    acceptance_id       BIGINT NOT NULL,

    name                VARCHAR(256) NOT NULL,
    -- item_type: quantity / spec / sla / subjective
    item_type           VARCHAR(32) NOT NULL,
    expected_value      TEXT NOT NULL,
    actual_value        TEXT,
    -- item_result: pending / passed / failed / waived
    item_result         VARCHAR(32) NOT NULL DEFAULT 'pending',

    -- 评分(主观,SLA 可选)
    score               DECIMAL(5,2),     -- 0-10
    comment             TEXT,

    -- 权重 + 必选项(模板带入)
    weight              DECIMAL(5,4) NOT NULL DEFAULT 0,
    is_required         BOOLEAN NOT NULL DEFAULT FALSE,

    sort_order          INT NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_acceptance_item_acceptance ON acceptance.acceptance_item(acceptance_id);
CREATE INDEX idx_acceptance_item_result     ON acceptance.acceptance_item(item_result);
```

#### 2.3.3 `acceptance.acceptance_criterion_tpl` — 验收标准模板

```sql
CREATE TABLE acceptance.acceptance_criterion_tpl (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,

    name                VARCHAR(128) NOT NULL,
    -- apply_to: goods / service / phase / one_time / all
    apply_to            VARCHAR(32) NOT NULL DEFAULT 'all',

    -- 模板定义(JSONB): [
    --   {"name":"到货数量","type":"quantity","expected":"100",
    --    "weight":0.3,"required":true},
    --   {"name":"规格符合","type":"spec","expected":"ISO-9001",
    --    "weight":0.4,"required":true},
    --   {"name":"客户满意度","type":"subjective","expected":">=8",
    --    "weight":0.3,"required":false}
    -- ]
    criteria_def        JSONB NOT NULL,

    -- 通过规则: all_required / weighted / hybrid
    pass_rule           VARCHAR(32) NOT NULL DEFAULT 'all_required',
    pass_threshold      DECIMAL(5,2) NOT NULL DEFAULT 0,

    is_system           BOOLEAN NOT NULL DEFAULT FALSE,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_by          BIGINT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE INDEX idx_criterion_tpl_apply_to ON acceptance.acceptance_criterion_tpl(apply_to);
```

#### 2.3.4 `acceptance.acceptance_signature` — 验收签署

```sql
CREATE TABLE acceptance.acceptance_signature (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    acceptance_id       BIGINT NOT NULL,

    -- 签署方: customer / internal_sales / internal_pm / internal_qa
    sign_role           VARCHAR(32) NOT NULL,
    signer_name         VARCHAR(128) NOT NULL,
    signer_contact      VARCHAR(128),
    signer_user_id      BIGINT,                    -- 内部账号

    sign_method         VARCHAR(32) NOT NULL,
    -- sign_status: pending / signed / rejected
    sign_status         VARCHAR(32) NOT NULL DEFAULT 'pending',

    -- 签署凭据
    signature_image_url VARCHAR(512),
    signature_hash      VARCHAR(128),              -- 文件 SHA256(防篡改)
    signed_at           TIMESTAMPTZ,

    comment             TEXT,

    -- 邮件/链接状态
    sent_at             TIMESTAMPTZ,
    viewed_at           TIMESTAMPTZ,
    expired_at          TIMESTAMPTZ,               -- 邮件链接有效期

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_signature_acceptance ON acceptance.acceptance_signature(acceptance_id);
CREATE INDEX idx_signature_status     ON acceptance.acceptance_signature(sign_status);
```

#### 2.3.5 `acceptance.acceptance_result` — 验收结果

```sql
CREATE TABLE acceptance.acceptance_result (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    acceptance_id       BIGINT NOT NULL UNIQUE,  -- 1:1

    -- overall_result: passed / partial_passed / failed
    overall_result      VARCHAR(32) NOT NULL,

    total_items         INT NOT NULL DEFAULT 0,
    passed_items        INT NOT NULL DEFAULT 0,
    failed_items        INT NOT NULL DEFAULT 0,
    waived_items        INT NOT NULL DEFAULT 0,
    weighted_score      DECIMAL(5,2),

    -- 触发器事件名(emit 时记录)
    -- 例: ["acceptance.passed", "finance_ar.payment_plan_item.refresh"]
    triggered_events    JSONB NOT NULL DEFAULT '[]',

    final_comment       TEXT,
    decided_by          BIGINT NOT NULL,
    decided_at          TIMESTAMPTZ NOT NULL,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_result_overall ON acceptance.acceptance_result(overall_result);
```

#### 2.3.6 `acceptance.acceptance_followup` — 后续动作追踪

> **v2 改进**：把 v1 的 timeline 表合并进来,`payload` 字段既存动作参数也存状态变更时间线

```sql
CREATE TABLE acceptance.acceptance_followup (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    acceptance_id       BIGINT NOT NULL,

    -- 动作类型:
    --   final_invoice  : 调 OTC refresh-from-trigger
    --   close_project  : 调 project service
    --   rectify_ticket : 调 ticket service
    --   rollback_execution: 调 project service
    --   customer_reconcile: 调 finance_ar
    --   retrospective  : 调 OKR/review service
    --   archive        : 归档
    --   state_change   : (合并自 v1 timeline) 任意状态变更
    action_type         VARCHAR(64) NOT NULL,

    -- 目标模块(弱耦合): finance_ar / project / ticket / crm / system
    target_module       VARCHAR(32) NOT NULL DEFAULT 'system',
    target_id           BIGINT,                  -- 触发后由消费方回填

    -- 动作状态: pending / triggered / completed / failed / skipped / cancelled
    action_status       VARCHAR(32) NOT NULL DEFAULT 'pending',

    triggered_at        TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    error_message       TEXT,
    skip_reason         VARCHAR(256),

    retry_count         INT NOT NULL DEFAULT 0,
    last_retry_at       TIMESTAMPTZ,

    -- 幂等键: action_type + acceptance_id + 业务键
    idempotency_key     VARCHAR(128) NOT NULL,
    UNIQUE (tenant_id, idempotency_key),

    -- 触发条件快照: {"on_pass":true,"on_partial":false,"enabled":true}
    trigger_condition   JSONB NOT NULL DEFAULT '{}',

    -- 事件载荷(状态变更/动作参数的合并)
    payload             JSONB NOT NULL DEFAULT '{}',

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_followup_acceptance ON acceptance.acceptance_followup(acceptance_id);
CREATE INDEX idx_followup_status     ON acceptance.acceptance_followup(action_status);
CREATE INDEX idx_followup_action     ON acceptance.acceptance_followup(action_type);
```

### 2.4 字段命名/风格对齐 FOIP

- 主键：`BIGINT PRIMARY KEY`（FOIP 全局用 snowflake，参考 base.go）
- 租户：`tenant_id BIGINT NOT NULL DEFAULT 1`
- 软删：`deleted_at TIMESTAMPTZ`,唯一索引带 `WHERE deleted_at IS NULL`
- 金额：`DECIMAL(18,2)` 与 `finance_ar.*` / `sales.contracts.total_amount` 保持一致
- 时间：`TIMESTAMPTZ`(不带时区的日期用 `DATE`)
- JSONB：触发器配置、i18n 覆盖、criteria 定义等半结构化数据
- Schema 命名：`acceptance.*`

---

## 3. 状态机

### 3.1 状态枚举（9 个）

| 状态 | 描述 | 是否终态 |
|------|------|---------|
| `draft` | 草拟(创建后初始) | 否 |
| `submitted` | 内部已提交(等待内部审核) | 否 |
| `reviewing` | 内部审核中 | 否 |
| `customer_confirming` | 已发送客户,等待客户签署 | 否 |
| `passed` | 验收通过 | 否(可触发后续) |
| `partial_passed` | 部分通过(整改) | 否(可触发整改) |
| `failed` | 不通过 | 否(可触发回退) |
| `archived` | 已归档 | 是 |
| `cancelled` | 已取消 | 是 |

### 3.2 状态转移图

```mermaid
stateDiagram-v2
    [*] --> draft : 创建
    draft --> submitted : 内部提交
    draft --> cancelled : 取消
    submitted --> reviewing : 内部审核通过
    submitted --> draft : 内部退回
    reviewing --> customer_confirming : 发送给客户
    reviewing --> draft : 内部退回
    customer_confirming --> passed : 客户签署 + 结果通过
    customer_confirming --> partial_passed : 客户签署 + 部分通过
    customer_confirming --> failed : 客户签署 + 不通过
    customer_confirming --> customer_confirming : 客户拒签 → 重新发送
    customer_confirming --> draft : 超时退回
    passed --> archived : 归档
    partial_passed --> customer_confirming : 整改后重新发送
    partial_passed --> failed : 整改失败
    partial_passed --> archived : 归档(部分通过存档)
    failed --> customer_confirming : 重新整改后再次验收
    failed --> draft : 回退到执行
    failed --> archived : 归档(不通过存档)
    archived --> [*]
    cancelled --> [*]
```

### 3.3 进入/退出条件

| 状态 | 进入条件 | 退出条件 | 触发事件(emit) |
|------|---------|---------|---------------|
| `draft` | 创建成功,所有必填项已填 | 所有 item `item_result != pending`,owner 提交 | `submitted` → emit `acceptance.submitted` |
| `submitted` | 内部 owner 提交审核 | 内部审核员(销售主管/PMO)审批通过 → `reviewing` | `reviewing` |
| `reviewing` | 内部审批通过 | 满足客户签署前置条件(所有 item 都有值,模板检查通过) | `customer_confirming` → emit `acceptance.sent_to_customer` |
| `customer_confirming` | 已发送客户(邮件/链接/电子签) | 客户签署完成 → 计算 overall_result → passed/partial_passed/failed | emit `acceptance.customer_signed` + `acceptance.{result}` |
| `passed` | 加权分/必选项全过 | 触发尾款可开票/项目关闭/复盘后,可手动归档 | emit `acceptance.passed` + 业务事件 |
| `partial_passed` | 必选项未全过 或 加权分 < 阈值 | 整改后可重新进入 `customer_confirming`,或归档 | emit `acceptance.partial_passed` + `acceptance.rectify_ticket.request` |
| `failed` | 必选项全失败 或 加权分 < 失败阈值 | 回退到项目执行,或重新整改 | emit `acceptance.failed` + `acceptance.rollback_execution.request` |
| `archived` | 终态,所有后续动作已完成 | 不可再转出 | emit `acceptance.archived` |
| `cancelled` | 草拟期手动取消 | 不可再转出 | emit `acceptance.cancelled` |

### 3.4 不变量（Invariants）

- **passed → 仅可去 archived**
- **archived / cancelled → 终态**
- **partial_passed → 必须有 `followup.rectify_ticket` 动作**（或显式 skip）
- **failed → 必须有 `followup.rollback_execution` 动作**（或显式 skip）
- **每条状态变更必须写 `acceptance_followup` 一条 `action_type='state_change'` 记录**
- **customer_confirming → 任何后续状态 → 必须有 `acceptance_signature` 至少 1 条 `sign_status=signed`**

---

## 4. API 契约

> 基础路径：`/api/v1/acceptance`
> 鉴权：JWT + RBAC（沿用 FOIP 现有）
> 错误码：沿用 `internal/pkg/errcode` 风格（与 P0-1/P0-2 一致）

### 4.1 核心 CRUD（5 个）

#### `POST /api/v1/acceptance` — 创建验收单

请求：
```json
{
  "title": "工业网关项目阶段一验收",
  "acceptance_type": "phase",
  "contract_id": 1001,
  "project_id": 88,
  "milestone_id": 12,
  "customer_id": 256,
  "planned_date": "2026-07-15",
  "amount": "500000.00",
  "currency": "CNY",
  "description": "完成 M1 硬件交付+联调",
  "criterion_tpl_id": 3,
  "sign_method": "esign",
  "trigger_config": {
    "on_pass": ["final_invoice", "close_project", "retrospective"],
    "on_partial": ["rectify_ticket"],
    "on_failed": ["rollback_execution"]
  },
  "items": [
    {"name": "硬件到货 100 台", "item_type": "quantity",
     "expected_value": "100", "weight": 0.4, "is_required": true},
    {"name": "联调通过", "item_type": "spec",
     "expected_value": "联调报告", "weight": 0.4, "is_required": true},
    {"name": "客户满意度", "item_type": "subjective",
     "expected_value": ">=8", "weight": 0.2, "is_required": false}
  ]
}
```

响应 201：
```json
{
  "code": 0,
  "data": {
    "id": 5012,
    "code": "AC-2026-0501",
    "status": "draft",
    "created_at": "2026-06-08T15:30:00+08:00"
  }
}
```

错误码：`40001` 参数错误 / `40901` 状态冲突 / `42201` 业务规则违反

#### `GET /api/v1/acceptance` — 列表

查询参数：`status` / `acceptance_type` / `contract_id` / `project_id` / `customer_id` / `owner_id` / `planned_date_from/to` / `keyword`

#### `GET /api/v1/acceptance/{id}` — 详情

返回：`acceptance` + `items[]` + `signatures[]` + `result` + `followups[]`（聚合）

#### `PUT /api/v1/acceptance/{id}` — 更新

**仅 draft / reviewing 状态可改**。`submitted` 之后只允许改 `description / internal_remark`。

#### `DELETE /api/v1/acceptance/{id}` — 删除/取消

**仅 draft 状态可物理删**。其他状态走 cancel 接口保留审计。

#### `POST /api/v1/acceptance/{id}/cancel` — 取消

`draft / submitted / reviewing / customer_confirming` 均可取消 → `cancelled`。

### 4.2 验收项管理（2 个）

#### `POST /api/v1/acceptance/{id}/items` — 添加验收项

#### `DELETE /api/v1/acceptance/{id}/items/{itemId}` — 删除验收项

### 4.3 客户签署（2 个）

#### `POST /api/v1/acceptance/{id}/sign` — 客户签署（公开链接 / 内部提交）

请求：
```json
{
  "sign_method": "esign",
  "signer_name": "张三",
  "signer_contact": "zhangsan@acme.com",
  "signature_image_base64": "data:image/png;base64,iVBORw0KG...",
  "comment": "确认通过",
  "item_values": [
    {"item_id": 901, "actual_value": "100", "score": "10.0"},
    {"item_id": 902, "actual_value": "联调报告已上传", "score": "9.5"},
    {"item_id": 903, "actual_value": "9", "score": "9.0"}
  ]
}
```

成功后:
1. 写 `acceptance_signature` (status=signed)
2. 计算 overall_result（按 criterion_tpl.pass_rule）
3. 推进 acceptance 到 passed/partial_passed/failed
4. 写 `acceptance_result`
5. 写 `acceptance_followup`（按 trigger_config）
6. 写 `acceptance_followup` 一条 `action_type='state_change'` 时间线记录

#### `GET /api/v1/acceptance/public/{signToken}` — 公开链接（无需 JWT）

返回验收单只读视图（不返回内部备注/触发配置）。`signToken` = JWT 一次性 token,默认 7 天过期。

### 4.4 内部流程（2 个）

#### `POST /api/v1/acceptance/{id}/submit` — 内部提交

`draft` → `submitted`,触发审批(走 FOIP 现有 `approval_engine`,`biz_type='acceptance'`)。

#### `POST /api/v1/acceptance/{id}/review` — 内部审核

请求：`{action: "approve" | "reject", comment}`
- approve：`submitted/reviewing` → `reviewing` → `customer_confirming`
- reject：回退到 `draft`

### 4.5 跨模块衔接（5 个核心）

> 任务要求核心跨模块端点,本设计提供 5 个,每个都标注对接的 P0 兄弟任务真实 API。

#### `POST /api/v1/acceptance/from-milestone/{milestoneId}` — 从里程碑创建

**对接 P0-1/P0-2 链路**：milestone 完成后创建阶段验收。
前置：milestone 状态必须为 `completed`。
自动带入：
- `acceptance_type = phase`
- `project_id` / `customer_id` / `contract_id`（从 project → contract 链反查）
- `amount` = milestone.amount
- `planned_date` = milestone.planned_date + 7d
- `criterion_tpl_id` = 项目绑定的"阶段验收"模板（无则用系统默认 phase 模板）

#### `POST /api/v1/acceptance/{id}/archive` — 归档

终态转换:`passed/partial_passed/failed` → `archived`
触发：所有 followup 必须 `completed` 或显式 `skipped`,否则返回 409。

#### `POST /api/v1/acceptance/{id}/reopen` — 重新打开

`archived` → 上一个非终态(仅内部 owner + 主管可操作)。

#### `POST /api/v1/acceptance/{id}/trigger-final-invoice` — 手动触发尾款开票

适用：自动化触发失败后人工补触发。**真实实现走 P0-2 的 `POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger`**(见 §8)。

#### `POST /api/v1/acceptance/{id}/close-project` — 手动触发项目关闭

适用：passed 后未自动关闭项目时。检查项目下其他 milestone 是否都已验收。

### 4.6 模板配置（2 个）

#### `GET /api/v1/acceptance/criterion-templates` — 列表模板

#### `POST /api/v1/acceptance/criterion-templates` — 创建模板

请求：
```json
{
  "name": "工业设备到货验收 v2",
  "apply_to": "goods",
  "criteria_def": [
    {"name":"到货数量","type":"quantity","expected":"100","weight":0.3,"required":true},
    {"name":"规格符合","type":"spec","expected":"ISO-9001","weight":0.4,"required":true},
    {"name":"客户满意度","type":"subjective","expected":">=8","weight":0.3,"required":false}
  ],
  "pass_rule": "hybrid",
  "pass_threshold": 8.0
}
```

### 4.7 Endpoint 汇总（19 个）

| # | Method | Path | 用途 |
|---|--------|------|------|
| 1 | POST | `/acceptance` | 创建 |
| 2 | GET | `/acceptance` | 列表 |
| 3 | GET | `/acceptance/{id}` | 详情 |
| 4 | PUT | `/acceptance/{id}` | 更新 |
| 5 | DELETE | `/acceptance/{id}` | 删除(draft only) |
| 6 | POST | `/acceptance/{id}/cancel` | 取消 |
| 7 | POST | `/acceptance/{id}/items` | 添加明细 |
| 8 | DELETE | `/acceptance/{id}/items/{itemId}` | 删除明细 |
| 9 | POST | `/acceptance/{id}/submit` | 内部提交 |
| 10 | POST | `/acceptance/{id}/review` | 内部审核 |
| 11 | POST | `/acceptance/{id}/sign` | 客户签署 |
| 12 | GET | `/acceptance/public/{signToken}` | 公开链接 |
| 13 | POST | `/acceptance/{id}/archive` | 归档 |
| 14 | POST | `/acceptance/{id}/reopen` | 重新打开 |
| 15 | POST | `/acceptance/{id}/trigger-final-invoice` | 触发尾款开票(手动) |
| 16 | POST | `/acceptance/{id}/close-project` | 触发项目关闭(手动) |
| 17 | POST | `/acceptance/from-milestone/{milestoneId}` | 从里程碑创建 |
| 18 | GET | `/acceptance/criterion-templates` | 模板列表 |
| 19 | POST | `/acceptance/criterion-templates` | 创建模板 |

---

## 5. 触发器机制（与 P0-2 OTC 真实 API 对齐）

### 5.1 设计原则

调研报告反直觉点 3 的核心痛点是:**验收是否能自动触发尾款开票/回款**。

**v2 关键修复(v1 错误)**:v1 自创了 `payment_plan.MarkReadyToInvoice()` 接口,**与 P0-2 OTC 实际设计不符**。P0-2 的真实接口是 `POST /api/v1/finance-ar/payment-plans/items/:itemId/refresh-from-trigger`,且 `payment_plan_item` 已预留 `trigger_type` + `trigger_ref_id` 字段来对接。

本设计 v2 的 Event Bus 触发器机制**严格消费 P0-2 真实 API**,不假设、不自创。

### 5.2 事件清单（14 个）

| 事件名 | 触发时机 | 载荷关键字段 |
|--------|---------|-------------|
| `acceptance.created` | 创建后 | `id, code, acceptance_type, contract_id, milestone_id` |
| `acceptance.submitted` | draft → submitted | `id, code, owner_id` |
| `acceptance.reviewed_approved` | 内部审核通过 | `id, code, reviewer_id` |
| `acceptance.sent_to_customer` | 发送客户 | `id, code, sign_method, signer_contact` |
| `acceptance.customer_viewed` | 客户查看链接 | `id, sign_token, viewed_at` |
| `acceptance.customer_signed` | 客户签署 | `id, signature_id, signed_at` |
| `acceptance.passed` | 整体通过 | `id, code, result_id, contract_id, milestone_id, weighted_score` |
| `acceptance.partial_passed` | 部分通过 | `id, code, result_id, contract_id, failed_items[]` |
| `acceptance.failed` | 不通过 | `id, code, result_id, contract_id, rejection_reason` |
| `acceptance.archived` | 归档 | `id, code, archived_at` |
| `acceptance.cancelled` | 取消 | `id, code, cancelled_by, reason` |
| `acceptance.followup_triggered` | 后续动作被触发 | `id, followup_id, action_type, target_module, target_endpoint` |
| `acceptance.followup_completed` | 后续动作完成 | `id, followup_id, target_id, response` |
| `acceptance.followup_failed` | 后续动作失败 | `id, followup_id, error` |

### 5.3 Event Bus 实现

> **与 P0-1 决策一致**：FOIP 当前没有独立 event bus;本设计**复用 `system.notifications` + `system.audit_logs` 作为事件落地**。后续若引入 Redis Streams / NATS,事件 emit 接口保持稳定即可。

**事件发布抽象**：

```go
// internal/service/acceptance/event_publisher.go
package acceptance

import (
    "github.com/soulb/foip-server/internal/model"
    "github.com/soulb/foip-server/internal/service/notification"
    "github.com/soulb/foip-server/internal/service/audit"
)

type AcceptanceEvent struct {
    EventType  string                 `json:"event_type"`
    TenantID   int64                  `json:"tenant_id"`
    AggregateID int64                 `json:"aggregate_id"`  // acceptance.id
    Payload    map[string]interface{} `json:"payload"`
    OccurredAt time.Time              `json:"occurred_at"`
}

type EventPublisher interface {
    Publish(ctx context.Context, evt AcceptanceEvent) error
}

// 默认实现: 写 audit_log + (可选)通知
type defaultPublisher struct {
    auditSvc   audit.Service
    notifySvc  notification.Service
    outboxRepo outbox.Repository  // 跨服务调用走 outbox
}

func (p *defaultPublisher) Publish(ctx context.Context, evt AcceptanceEvent) error {
    // 1. 落 audit_log(WORM 审计)
    if err := p.auditSvc.Record(ctx, audit.Entry{
        ResourceType: "acceptance",
        ResourceID:   evt.AggregateID,
        Action:       evt.EventType,
        Payload:      evt.Payload,
        OccurredAt:   evt.OccurredAt,
    }); err != nil {
        return err
    }
    // 2. 写 outbox(给跨服务消费者用)
    return p.outboxRepo.Enqueue(ctx, evt)
}
```

**outbox 模式**（跨服务调用的可靠性）：

```sql
-- system.outbox_events 表(FOIP 现有,P0-1 也用)
CREATE TABLE system.outbox_events (
    id          BIGINT PRIMARY KEY,
    tenant_id   BIGINT NOT NULL,
    aggregate_type VARCHAR(64) NOT NULL,    -- 'acceptance'
    aggregate_id   BIGINT NOT NULL,
    event_type  VARCHAR(64) NOT NULL,
    payload     JSONB NOT NULL,
    target_endpoint VARCHAR(256),           -- 'POST /api/v1/finance-ar/...'
    status      VARCHAR(32) NOT NULL DEFAULT 'pending',  -- pending/dispatched/failed
    retry_count INT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    dispatched_at TIMESTAMPTZ
);
```

**Outbox Worker**（每 30 秒轮询）：
- 拉 pending 事件
- 调目标 endpoint（带 idempotency_key）
- 成功 → dispatched
- 失败 → retry_count++, 指数退避
- 3 次失败 → DLQ + 告警

### 5.4 触发器 Handler 实现（关键 — 严格按 P0-2 真实 API）

**v2 关键修复**：所有 handler 都用 P0-2 OTC 实际设计的 endpoint 路径,不用自创。

#### 5.4.1 `FinalInvoiceHandler`（最重要）

```go
// internal/service/acceptance/handler/final_invoice_handler.go
package handler

import (
    "bytes"
    "encoding/json"
    "net/http"
)

type FinalInvoiceHandler struct {
    OTCBaseURL string  // "http://foip-server:8080/api/v1/finance-ar"
    HTTPClient *http.Client
}

func (h *FinalInvoiceHandler) Handle(ctx context.Context, evt AcceptanceEvent) error {
    if evt.EventType != "acceptance.passed" {
        return nil
    }

    contractID, _ := evt.Payload["contract_id"].(float64)
    acceptanceID, _ := evt.Payload["acceptance_id"].(float64)

    // Step 1: 查 payment_plan_item 中 trigger_type='acceptance' 且
    //         trigger_ref_id 匹配本 acceptance 的(自动对接模式)
    //         —— 由 P0-2 提供 GET /payment-plans/items?trigger_type=acceptance&trigger_ref_id=xxx
    //         或在合同创建回款计划时配置 trigger_type='acceptance'
    planItemID, err := h.lookupPlanItemByAcceptance(ctx, contractID, int64(acceptanceID))
    if err != nil {
        return err
    }
    if planItemID == 0 {
        // 没找到对应的 plan_item(可能合同没建回款计划,或没关联)
        // → 写 followup.skipped, 不报错
        return h.recordSkipped(ctx, "no matching payment_plan_item with trigger_type=acceptance")
    }

    // Step 2: 调 P0-2 真实 API:POST /payment-plans/items/:itemId/refresh-from-trigger
    body, _ := json.Marshal(map[string]interface{}{
        "trigger_type":   "acceptance",
        "trigger_ref_id": int64(acceptanceID),
        "triggered_at":   evt.OccurredAt,
        "remark":         "acceptance.passed",
    })
    req, _ := http.NewRequest("POST",
        fmt.Sprintf("%s/payment-plans/items/%d/refresh-from-trigger", h.OTCBaseURL, planItemID),
        bytes.NewReader(body))
    req.Header.Set("Content-Type", "application/json")
    req.Header.Set("X-Idempotency-Key",
        fmt.Sprintf("acceptance-%d-final-invoice", int64(acceptanceID)))
    req.Header.Set("X-Tenant-ID", strconv.FormatInt(evt.TenantID, 10))

    resp, err := h.HTTPClient.Do(req)
    if err != nil {
        return err  // → outbox 重试
    }
    defer resp.Body.Close()
    if resp.StatusCode >= 500 {
        return fmt.Errorf("OTC 5xx: %d", resp.StatusCode)  // → 重试
    }
    if resp.StatusCode == 409 || resp.StatusCode == 422 {
        // 业务冲突: 写 followup.failed + 通知 owner
        return h.recordFailed(ctx, resp)
    }
    return nil
}
```

**关键事实**：
- 不再自创 `MarkReadyToInvoice()` 接口
- 严格按 P0-2 真实 API `POST /api/v1/finance-ar/payment-plans/items/:itemId/refresh-from-trigger`
- 用 `X-Idempotency-Key` 防重(对应 P0-2 followup 表的 `idempotency_key` UNIQUE 约束)
- `trigger_type='acceptance'` + `trigger_ref_id=acceptance.id` 模式匹配 P0-2 §3.2 plan_item 字段设计

#### 5.4.2 其他 Handler

| 事件 | Handler | 目标 endpoint | 模块 |
|------|---------|---------------|------|
| `acceptance.passed` | `FinalInvoiceHandler` | `POST /api/v1/finance-ar/payment-plans/items/{id}/refresh-from-trigger` | finance_ar (P0-2) |
| `acceptance.passed` | `CloseProjectHandler` | `POST /api/v1/project/projects/{id}/request-close` | project (FOIP 现有) |
| `acceptance.passed` | `RetrospectiveHandler` | `POST /api/v1/okr/retrospectives` | okr (P2,留接口) |
| `acceptance.passed` | `CustomerReconcileHandler` | `POST /api/v1/finance-ar/customer-reconciles` | finance_ar (P0-2 留接口) |
| `acceptance.partial_passed` | `RectifyTicketHandler` | `POST /api/v1/tickets` | ticket (FOIP 现有) |
| `acceptance.failed` | `RollbackHandler` | `POST /api/v1/project/projects/{id}/request-rollback` | project (FOIP 现有) |
| `acceptance.archived` | `ArchiveHandler` | 写 audit_log | system |
| `acceptance.customer_signed` | `NotificationHandler` | 调 `notification.Service.Create` | system |

> **实施约束**：v1 列了 8 个 handler(看起来很完整),v2 明确标记 P2 留接口(`RetrospectiveHandler`)和"P0-2 留接口"(`CustomerReconcileHandler`)——不假设 P0-2 必提供该 endpoint,留 outbox retry,DEMO 时如未实现不会阻塞验收主流程。

### 5.5 触发器配置（per-acceptance）

存 `acceptance.trigger_config` JSONB：

```json
{
  "on_pass": [
    {"action": "final_invoice", "enabled": true, "params": {}},
    {"action": "close_project", "enabled": true, "params": {}},
    {"action": "retrospective", "enabled": false, "params": {}},
    {"action": "customer_reconcile", "enabled": false, "params": {}}
  ],
  "on_partial": [
    {"action": "rectify_ticket", "enabled": true, "params": {"sla_days": 7}}
  ],
  "on_failed": [
    {"action": "rollback_execution", "enabled": true, "params": {}}
  ]
}
```

> 比 v1 改进:每个动作有 `enabled` 显式开关 + `params` 注入。

### 5.6 幂等与重试

- **幂等键**:`acceptance_followup.idempotency_key` UNIQUE 约束
  - 例：`acceptance-{id}-final-invoice-{item_id}`
- **跨服务调用幂等**：HTTP header `X-Idempotency-Key`
- **重试**：
  - 5xx / 网络错误 → outbox 重试（指数退避：1s/10s/1m）
  - 4xx 业务错误 → 不重试,写 followup.failed + 通知 owner
  - 3 次失败 → 写 DLQ 表 + 告警通知
- **死信**：`action_status='failed'` 且 `retry_count >= 3` 写 `system.outbox_dlq`

### 5.7 触发器配置 vs 硬编码边界

| 项 | 模式 | 备注 |
|---|------|------|
| 验收类型 | 配置 | `acceptance_type` 枚举 + 自定义 |
| 验收标准 | 配置 | `criterion_tpl.criteria_def` |
| 通过规则 | 配置 | `pass_rule` + `pass_threshold` |
| 签署方式 | 配置 | `sign_method` |
| 触发动作 | 配置 | `trigger_config` JSONB |
| 多语言 | 配置 | `i18n_overrides` JSONB |
| 邮件模板 | 配置 | `templates/` 目录 + DB 引用 |
| 公开链接有效期 | 配置 | `system.config` |
| **状态枚举** | **硬编码** | 9 个状态不变 |
| **事件名** | **硬编码** | 与 P0-1/P0-2 同步定义 |
| **跨服务 endpoint 路径** | **硬编码** | 写在 handler 中 |
| **幂等规则** | **硬编码** | 必加 |

---

## 6. 与 FOIP 现有模块衔接

### 6.1 衔接关系图

```
                        ┌──────────────────┐
                        │  project.        │
                        │  milestones      │──┐
                        └──────────────────┘  │ from-milestone
                                             ▼
┌──────────────┐  acceptance_contract_id  ┌──────────────────┐
│  sales.      │─────────────────────────▶│  acceptance.     │
│  contracts   │                          │  acceptance      │
└──────────────┘                          │  (本模块)        │
       │                                  └────┬─────────────┘
       │                                       │ events (outbox)
       │            ┌──────────────────┐       │
       └───────────▶│  finance_ar.     │◀──────┘
                    │  payment_plan    │
                    │  _item           │  (trigger_type='acceptance')
                    │  (P0-2)          │
                    └──────────────────┘
                            │
                            │ 触发 voucher (由 P0-2 推动)
                            ▼
                    ┌──────────────────┐
                    │  finance.        │
                    │  vouchers        │
                    └──────────────────┘

┌──────────────┐  客户对账事件  ┌──────────────────┐
│  sales.      │◀──────────────│  system.         │
│  customers   │               │  notifications   │
└──────────────┘               │  outbox_events   │
                               │  audit_logs      │
                               └──────────────────┘
```

### 6.2 衔接点清单

| 上游/触发方 | 下游/被触方 | 衔接方式 | 备注 |
|-----------|-----------|---------|------|
| `project.milestones` | `acceptance` | 阶段验收的来源 | `from-milestone/{id}` API |
| `acceptance` | `project.projects` | 关闭/回退钩子 | `close-project` / `request-rollback` endpoint |
| `acceptance` | `finance_ar.payment_plan_item` | 尾款可开票 | `FinalInvoiceHandler` 调 `refresh-from-trigger` (P0-2 真实 API) |
| `sales.contracts` | `acceptance` | 验收条款带入 | 创建时 read contract.total_amount |
| `sales.customers` | `acceptance` | 客户对账通知 | `CustomerReconcileHandler`(P0-2 留接口) |
| `acceptance` | `system.notifications` | 验收结果通知 | 状态变更触发 |
| `acceptance` | `system.audit_logs` | 状态变更审计 | 每次 write 走 audit_service |
| `acceptance` | `system.outbox_events` | 跨服务调用 | outbox 模式 |
| `acceptance` | `approval_engine` | 内部审核 | `biz_type='acceptance'` 走现有引擎 |
| `acceptance` | `system.attachments` | 验收单附件 | 复用现有 attachment 表 |

### 6.3 关键 SQL 关系

**从里程碑创建验收单**：

```sql
-- 1. 查 milestone(必须 completed)
SELECT m.*, p.customer_id, p.contract_id, p.id as project_id
FROM project.milestones m
JOIN project.projects p ON p.id = m.project_id
WHERE m.id = $1 AND m.status = 'completed';

-- 2. 查合同验收条款
SELECT c.total_amount, c.signature
FROM sales.contracts c
WHERE c.id = $1;

-- 3. INSERT acceptance
INSERT INTO acceptance.acceptance (...);
```

**验收通过后回写 milestone（可选）**：

```sql
-- 验收通过时(可由 Handler 触发)
UPDATE project.milestones
SET status = 'accepted', updated_at = NOW()
WHERE id = $milestone_id
  AND status = 'completed';
-- 注: milestone status 枚举可能需要扩展 'accepted',
--     或保留 completed + acceptance 关联表
--     建议: 保留 milestone.status,验收状态以 acceptance.status 为准
```

> 建议：保留 `milestones.status` 不动,验收状态以 `acceptance.status` 为准；二者用 `milestone_id` 关联即可（一张 milestone 可对应多次验收：初次/整改/复验）。

### 6.4 多模块联动的典型场景

**场景 A：项目型 B2B（阶段验收 → 尾款可开票）**

```
milestone M1 完成（status=completed）
  ↓
POST /api/v1/acceptance/from-milestone/{M1.id}
  → 创建 acceptance(M1, type=phase, status=draft)
  ↓ 内部提交
POST /api/v1/acceptance/{id}/submit
  → status=submitted
  ↓ 内部审核
POST /api/v1/acceptance/{id}/review {action: "approve"}
  → status=customer_confirming
  ↓ 客户签署
POST /api/v1/acceptance/{id}/sign
  → status=passed
  ↓
emit "acceptance.passed"
  ↓
Outbox Worker 派发:
  1. FinalInvoiceHandler
     → POST /api/v1/finance-ar/payment-plans/items/{item.id}/refresh-from-trigger
     → (P0-2 消费) 更新 plan_item.due_date + status + 触发 voucher 准备
  2. CloseProjectHandler
     → POST /api/v1/project/projects/{M1.project_id}/request-close
     → 检查其他 milestone 也通过
  3. NotificationHandler
     → 调 system.notifications
```

**场景 B：货物验收（采购到货）**

```
创建 acceptance(type=goods, contract_id=PO-2026-001)
  ↓
到货后,采购录入实际数量/规格
  ↓
客户(收货方)签收回执(sign_method=receipt)
  ↓ passed
触发:
  - 通知采购付款
  - 通知仓库入库完成
  - 不触发 final_invoice(货物验收无"尾款"概念)
```

**场景 C：服务验收（SaaS/咨询）**

```
创建 acceptance(type=service, contract_id=SaaS-Q2)
  ↓
服务方提交 SLA 报告(Uptime 99.95%)
  ↓
客户按 SLA 评分(主观)
  ↓ passed
触发:
  - 续约通知(下季度合同准备) — 走 notification,不发事件给 OTC
  - 客户成功团队介入
```

**场景 D：一次性验收（小单/标品）**

```
创建 acceptance(type=one_time)
  ↓
客户签收即过(无需明细,criterion_tpl 简化为 1 项)
  ↓ passed
触发:
  - 合同归档
  - 不触发 final_invoice
```

---

## 7. 与 P0-1 招投标衔接

### 7.1 衔接链路（间接，无直接端点）

P0-1 招投标设计中**没有**"招投标 → 验收"直接端点。本设计 v2 **不**新增 `tender → acceptance` 直接 API,而走完整业务链路:

```
P0-1: tender 中标 (status='awarded')
  ↓ (用户调用)
P0-1: POST /api/v1/sales/tenders/{id}/to-contract
  → 创建 contract(status=draft)
  ↓ (合同审批通过)
FOIP 现有: contract 审批完成
  → 自动建 project(draft) + 多个 milestone
  ↓ (项目执行)
milestone M1 完成
  ↓
P0-3 (本设计): POST /api/v1/acceptance/from-milestone/{M1.id}
  → 创建 phase acceptance
  ↓
P0-3 客户签署
  → emit acceptance.passed
  ↓
P0-2 (触发): payment_plan_item.refresh-from-trigger
  → 尾款可开票
```

### 7.2 P0-1 真实 API 表面（用于衔接）

P0-1 已设计的 API 路径（无需本设计新增）：

| API | 用途 | 验收模块使用场景 |
|-----|------|----------------|
| `POST /api/v1/sales/tenders/{id}/to-contract` | 中标转合同 | 间接：合同 → 项目 → 里程碑 → 验收 |
| `POST /api/v1/sales/tenders/{id}/to-opportunity` | 中标转商机 | 间接：商机 → 合同 → 验收 |
| `tender.awarded` 事件 | 通知 | 验收模块**不消费**(已经在 P0-1 层触发合同/项目) |

### 7.3 与 P0-1 模块的边界

**P0-1 关注**：
- tender 状态机
- 评标/中标流程
- 中标 → 合同/项目/商机 的转换

**P0-3 关注**：
- 合同/项目/里程碑 → 验收单 的创建
- 客户签署流程
- 验收结果 → 触发 OTC/Project

**无重叠**：P0-1 不产生 acceptance；P0-3 不消费 tender.awarded 事件。

### 7.4 衔接点验证（双向可追溯）

```
验收单 (P0-3) ← milestone_id ← milestone ← project_id ← project ← contract_id ← contract ← opportunity_id ← opportunity ← source: tender
       └→ contract_id ──────────────────────────────────────────────────────────────┘
```

每张 phase 类型的 acceptance 都能通过 `milestone_id → project → contract → opportunity.source='tender'`,反查到原始 tender。**这是 P0-1 → P0-2 → P0-3 全链路可追溯性的关键**。

---

## 8. 与 P0-2 OTC 衔接（重点修复）

### 8.1 v1 错误 vs v2 修复

**v1 错误**：
```go
// 错误:自创接口
h.paymentPlanSvc.MarkReadyToInvoice(ctx, planItem.ID, &paymentplan.MarkReadyToInvoiceReq{...})
```

**v2 修复**：P0-2 实际设计的接口是 `POST /api/v1/finance-ar/payment-plans/items/:itemId/refresh-from-trigger`,本设计严格按此实现。

### 8.2 P0-2 真实 API 表面（用于衔接）

P0-2 已设计的相关 API 路径（直接复用）：

| API | 用途 | P0-3 验收模块使用 |
|-----|------|-----------------|
| `POST /api/v1/finance-ar/payment-plans/from-contract/{contractId}` | 从合同建回款计划 | 间接:验收前先有 plan_item |
| `POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger` | **核心**:刷新 due_date | **直接调** |
| `GET /api/v1/finance-ar/payment-plans/by-contract/{contractId}` | 查合同的计划 | 验收模块查 final 期 |
| `GET /api/v1/finance-ar/aging/by-customer` | 账龄分析 | 验收模块不直接用,看板用 |

P0-2 `payment_plan_item` 表已预留字段:
- `trigger_type VARCHAR(32)` (值含 `'acceptance'` / `'milestone'` / `'date'` / `'delivery'`)
- `trigger_ref_id BIGINT` (验收模块写入 `acceptance.id`)

### 8.3 衔接数据流（详细）

**前置条件**:合同创建后,通过 P0-2 `POST /payment-plans/from-contract/{contractId}` 建回款计划;其中"尾款"那一期 `plan_item.trigger_type='acceptance'`,`plan_item.trigger_ref_id` 暂为 NULL(等验收时填)。

**验收通过后**:

```go
// 触发器 1: 验收通过 → 触发 P0-2 刷新 plan_item

// Step 1: 查询本 acceptance 对应的 plan_item
//   两种定位方式(由 P0-2 实现,本设计只调用):
//   方式 A: contract_id + sequence=N → final 期
//   方式 B: trigger_type='acceptance' AND trigger_ref_id IS NULL → 候选
//   假设 P0-2 提供 query:
//   GET /api/v1/finance-ar/payment-plans/items?contract_id=1001&phase=final
//   或: GET /api/v1/finance-ar/payment-plans/items?trigger_type=acceptance&contract_id=1001

// Step 2: 调 P0-2 真实 API
POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger
Headers:
  Content-Type: application/json
  X-Idempotency-Key: acceptance-{acceptanceId}-final-invoice
  X-Tenant-ID: 1
Body:
{
  "trigger_type": "acceptance",
  "trigger_ref_id": {acceptanceId},
  "triggered_at": "2026-06-08T15:00:00+08:00",
  "remark": "AC-2026-0501 验收通过,触发尾款可开票"
}

// Step 3: P0-2 内部反应
//   - 校验 trigger_type 合法
//   - 写 plan_item.trigger_ref_id = acceptanceId
//   - 触发 P0-2 自己的"due_date 到达"扫描(可能立即到期)
//   - 触发 voucher 准备(由 P0-2 内部逻辑)
//   - 写 audit_log
//   - 返回 200

// Step 4: 验收模块写 followup.completed
```

### 8.4 跨服务调用的可靠性

**outbox + 重试 + 幂等** 三件套：

1. **outbox 模式**：acceptance 模块先写 `system.outbox_events` 表,再由 outbox worker 异步派发
2. **幂等键**：HTTP header `X-Idempotency-Key: acceptance-{id}-final-invoice-{item_id}`
3. **重试**：3 次指数退避(1s/10s/1m),失败写 DLQ

**关键不变量**:
- 验收模块**不直接调** P0-2 service(避免循环依赖)
- 验收模块**不假设** P0-2 一定有 `MarkReadyToInvoice` 这种自创接口
- 跨服务调用是**异步的**(outbox),不是同步阻塞

### 8.5 P0-2 端点契约的精确要求

P0-2 必须提供的接口(由 P0-2 任务负责,本设计只消费):

```yaml
POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger
Request Headers:
  X-Tenant-ID: integer
  X-Idempotency-Key: string (unique, ≤128 chars)
Request Body:
  {
    "trigger_type": "acceptance",   # 或 milestone / delivery / date
    "trigger_ref_id": 1234,         # acceptance.id
    "triggered_at": "ISO8601",
    "remark": "string"
  }
Response 200:
  {
    "code": 0,
    "data": {
      "plan_item_id": 90011,
      "new_status": "ready_to_invoice",   # 或 pending/partial/received
      "due_date": "2026-06-15",
      "voucher_prepared": true
    }
  }
Response 4xx:
  - 404: plan_item 不存在
  - 409: 状态冲突(已 cancelled)
  - 422: trigger_type 不匹配
Response 5xx:
  - 系统异常 → 重试
```

> 本设计的 §5.4.1 FinalInvoiceHandler 严格按上述契约实现。

### 8.6 P0-2 端点的发现策略

验收模块**如何知道** plan_item 的 ID?

**方案 A(推荐)**：调用 P0-2 的 query endpoint
```
GET /api/v1/finance-ar/payment-plans/by-contract/{contractId}
  → 找到 final 期 plan_item
```

**方案 B(备选)**：在 contract 创建时,扩展 contract.payment_plan_items JSONB 缓存 plan_item_id,验收模块读 contract 即可

**v2 选择方案 A**:不污染 contract 表,验收模块不假设 contract 改了。

### 8.7 反向：P0-2 → P0-3 的回调

P0-2 是否需要在某些事件后回调 P0-3?

**答:不需要**。验收模块的"通过 → 触发 OTC"是单向的(§5.4.1);P0-2 处理完后,通过 P0-2 自己的"voucher 推送"链路,触发后续财务凭证动作。

如果未来出现"OTC 处理失败需要回滚验收状态"的场景(罕见),可以通过 `system.outbox_events` 的 DLQ 告警通知验收 owner,但**不自动回滚**(避免业务状态混乱)。

---

## 9. 关键 UI 页面

### 9.1 验收列表页 `/acceptance/list`

**布局**：ProTable(Ant Design ProComponents)
**视图切换**:按项目/合同/客户

**关键列**：

| 列 | 字段 | 说明 |
|----|------|------|
| 编码 | code | 蓝色链接 |
| 标题 | title | |
| 类型 | acceptance_type | Tag:货物/服务/阶段/一次性 |
| 状态 | status | Badge:草拟/审核中/客户确认中/通过/部分通过/不通过/已归档 |
| 合同 | contract.code | |
| 项目 | project.name | |
| 客户 | customer.name | |
| 验收日期 | planned_date | 红色=已超期未验收 |
| 金额 | amount | 货币格式化 |
| 负责人 | owner.name | 头像 |
| 后续动作 | followup_status | Tag:3/5 已完成 |

### 9.2 验收单详情页 `/acceptance/{id}`

**布局**:左右两栏 + 顶部操作栏

```
┌──────────────────────────────────────────────────────────┐
│ [←] AC-2026-0501  工业网关项目阶段一验收   [操作菜单▾]    │
│ 状态:已通过 ✓   类型:阶段   合同:CT-2026-0088            │
├─────────────────────────────┬────────────────────────────┤
│  [基本信息]                  │  [时间线/状态变更]         │
│  验收类型: 阶段              │  • 06-08 10:30 创建        │
│  合同金额: 500,000.00        │  • 06-08 11:00 内部提交    │
│  验收日期: 2026-07-15        │  • 06-08 14:00 内部审核通过│
│  客户: ACME 工业             │  • 06-08 14:30 发送客户    │
│  负责人: 张勇                │  • 06-09 09:15 客户查看    │
│  签署方式: 电子签章          │  • 06-09 10:00 客户签署 ✓  │
│                              │  • 06-09 10:01 验收通过 ✓  │
│  [验收明细]                  │                            │
│  ✓ 硬件到货 100 台           │  [后续动作追踪]            │
│     实际: 100, 评分: 10      │  ✓ 尾款可开票 → 已完成      │
│  ✓ 联调通过                  │  ✓ 关闭项目 → 已请求        │
│     实际: 联调报告已上传      │  ⏳ 复盘工单 → 待创建        │
│  ✓ 客户满意度                │                            │
│     实际: 9/10               │  [附件]                    │
│                              │  • 联调报告.pdf             │
│  [签署]                      │  • 验收单.pdf               │
│  张三 (客户) 已签 06-09       │                            │
│  李四 (内部) 已签 06-09       │                            │
│                              │                            │
│  [触发器配置]                │                            │
│  on_pass: 尾款开票 ✓ 关闭项目  │                            │
│           复盘工单 ✓ 客户对账 ☐│                            │
│  on_partial: 整改工单 ✓       │                            │
│  on_failed: 回退执行 ✓         │                            │
└─────────────────────────────┴────────────────────────────┘
```

**操作按钮**(按状态动态显示)：
- `draft`: 保存草稿 / 提交审核 / 取消 / 删除
- `submitted/reviewing`: 审核通过 / 审核退回 / 取消
- `customer_confirming`: 重新发送 / 取消
- `passed/partial/failed`: 归档 / 重新打开
- 任何状态: 查看 PDF / 复制链接 / 打印

### 9.3 验收标准配置 `/acceptance/criterion-templates`

**布局**:左侧 ProTable 列表 + 右侧 ProForm + JSON Editor

**核心交互**:
- 模板按 `apply_to` 分类(货物/服务/阶段/一次性/通用)
- 系统模板不可删(标识 🔒)
- 可视化拖拽配置明细项(name / type / weight / required)
- 通过规则:必选项全过 / 加权分 ≥ 阈值 / 必选项全过 + 加权分 ≥ 阈值

### 9.4 验收看板 `/acceptance/dashboard`

**布局**:4 个 Kanban 列(Recharts + 拖拽) + 顶部统计卡片

```
[统计] 待验收: 23  审核中: 8  客户确认: 12  逾期: 5
┌─待验收─────┐  ┌─审核中─────┐  ┌─客户确认─┐  ┌─已逾期─┐
│ AC-0501   │  │ AC-0498   │  │ AC-0490  │  │ AC-0480│
│ 工业网关   │  │ SaaS-Q2   │  │ 设备到货 │  │ 标品A  │
│ 2026-07-15│  │ 06-15     │  │ 06-10    │  │ 06-05  │
│ 张勇      │  │ 李娜      │  │ 陈峰    │  │ 张勇   │
│ [→]      │  │ [→]      │  │ [→]     │  │ ⚠️    │
└───────────┘  └───────────┘  └──────────┘  └───────┘
```

**统计卡片**:
- 本月验收通过率(passed / total)
- 平均验收周期(计划日期 → 实际签署日期)
- 待验收金额合计
- 逾期未验收数量 + 金额

### 9.5 验收后动作追踪页 `/acceptance/followup`

**布局**:ProTable + 状态 Tag

**关键列**:

| 动作类型 | 关联验收单 | 目标模块 | 目标ID | 状态 | 重试次数 | 触发时间 | 完成时间 |
|---------|-----------|---------|--------|------|---------|---------|---------|

**操作**:
- 失败动作:一键重试
- 跳过动作:标记 skip_reason
- 查看动作详情:跳转到目标模块

### 9.6 客户签署公开页 `/acceptance/public/{signToken}`

**布局**:H5 移动端友好,无 FOIP header/footer

**显示**:
- 公司 Logo + 验收单标题
- 验收明细列表(只读)
- 每项的实际值输入框(数量/规格/SLA/主观评分)
- 客户姓名 + 邮箱/手机
- 电子签区域(手写板 → base64 图片)
- 同意条款 checkbox
- "确认签署"按钮

**限制**:
- 链接有效期 7 天
- 必填项未填全 → 禁用"确认签署"
- 签署后跳转"感谢页" + 邮件回执

---

## 10. 可配置化设计

### 10.1 验收类型(5 种内置 + 自定义)

| 类型 | code | 适用 | 默认模板 |
|------|------|------|---------|
| 货物验收 | `goods` | 采购到货、产品销售 | 数量 + 规格 |
| 服务验收 | `service` | SaaS、咨询、外包 | SLA 指标 + 主观评分 |
| 项目阶段验收 | `phase` | 项目里程碑 | 必选项 + 加权分 |
| 一次性验收 | `one_time` | 标品、零售 | 简化的"签收" |
| 自定义 | `custom` | 任意 | 自由配置 |

### 10.2 验收标准模板

**criteria_def 字段**:

| 字段 | 类型 | 说明 |
|------|------|------|
| `name` | string | 验收项名称 |
| `type` | enum | quantity / spec / sla / subjective |
| `expected` | string | 期望值(按 type 解释) |
| `weight` | number | 加权分(0-1) |
| `required` | bool | 是否必选 |
| `ref_field` | string | 引用合同/项目字段 |

**pass_rule**:
- `all_required`:必选项全过
- `weighted`:加权分 ≥ pass_threshold
- `hybrid`:必选项全过 + 加权分 ≥ pass_threshold

### 10.3 签署方式(4 种)

| 方式 | code | 实现 | 适用 |
|------|------|------|------|
| 电子签章 | `esign` | 手写板 → base64 图片 + SHA256 | 正式合同、需要法律效力 |
| 签收回执 | `receipt` | 客户勾选"已签收" + 拍照 | 货物签收 |
| 邮件确认 | `email_link` | 邮件链接 → 一键确认 | 远程服务、低风险 |
| 企业微信 | `wechat` | 企微审批流 | 中大型客户(有企微) |

### 10.4 多语言

`acceptance.i18n_overrides` JSONB:

```json
{
  "title": {"en": "Acceptance Report"},
  "description": {"en": "M1 Hardware Delivery & Integration"},
  "items": [
    {"name": {"en": "Hardware Delivery 100 Units"}}
  ]
}
```

**渲染规则**:
- 客户签署时按 Accept-Language header 选择
- 内部页面默认中文,可在用户设置中切英文

**验收单 PDF 模板**: `templates/acceptance_zh.html` / `templates/acceptance_en.html`,占位符 `{{title}} {{items}} {{signature}} {{date}}`。

### 10.5 触发规则配置

- **每张验收单**:`trigger_config` JSONB
- **全局默认**:`system.config` 表加 `acceptance_trigger_defaults` key
- **覆盖规则**:单据配置 > 全局默认

可视化配置 UI(验收单详情页底部):
```
[ ] 尾款开票 (final_invoice)
[✓] 关闭项目 (close_project)
[✓] 复盘工单 (retrospective)
[ ] 客户对账 (customer_reconcile)

部分通过时:
[✓] 整改工单 (rectify_ticket, 7天SLA)

不通过时:
[✓] 回退执行 (rollback_execution)
[ ] 升级主管 (escalate_to_leader)
```

---

## 11. 工作量估算

> 假设:1 个后端(Go) + 1 个前端(React)

### 11.1 后端(Go)

| 模块 | 工作内容 | 人天 |
|------|---------|------|
| 数据层 | 6 张表 migration + 6 个 model | 1.5 |
| 仓储层 | 6 个 repository(CRUD + 复杂查询) | 1.5 |
| 服务层 | acceptance service(状态机+审批+触发器+幂等) | 3.5 |
| Event Bus + outbox | 抽象接口 + outbox worker + audit 落库 | 2 |
| 触发器 Handler | 6 个 handler(重点 FinalInvoiceHandler 调 P0-2 refresh-from-trigger) | 2.5 |
| 邮件/链接 | 邮件发送 + 公开链接 JWT | 1.5 |
| API 层 | 19 个 endpoint | 1.5 |
| 鉴权 / RBAC | 公开链接 + 内部权限 | 0.5 |
| 单元测试 | 状态机 + 触发器 + 幂等 | 2.5 |
| 集成测试 | 跨模块(项目/合同/财务/P0-1/P0-2) | 1.5 |
| **后端小计** | | **18.5 人天** |

### 11.2 前端(React + Ant Design ProComponents)

| 模块 | 工作内容 | 人天 |
|------|---------|------|
| 列表页 | ProTable + 视图切换 + 筛选 | 2 |
| 详情页 | 左右双栏 + 时间线 + 签署区 | 4 |
| 新建/编辑 | ProForm + 动态明细 + 触发器可视化 | 3 |
| 看板 | Kanban + 拖拽 + 统计卡片 | 2.5 |
| 模板配置 | 列表 + 编辑 + JSON Editor | 2 |
| 后续动作追踪 | ProTable + 重试 | 1.5 |
| 公开签署页 | H5 + 手写板 + 表单 | 2 |
| 国际化 | i18n key + 模板 | 1 |
| TypeScript 类型 | types/acceptance.ts | 1 |
| 单元测试 | 组件测试 + 表单验证 | 2 |
| **前端小计** | | **21 人天** |

### 11.3 集成 / 跨模块

| 任务 | 人天 |
|------|------|
| 与 P0-2 OTC 集成测试(关键 — refresh-from-trigger) | 1.5 |
| 与 P0-1 招投标衔接(间接,经合同/项目) | 0.5 |
| 与 FOIP 现有 milestones 打通 | 0.5 |
| 与 notifications / audit_logs / outbox_events 打通 | 0.5 |
| 审批引擎对接(submit/review) | 0.5 |
| **集成小计** | **3.5 人天** |

### 11.4 测试 / 文档

| 任务 | 人天 |
|------|------|
| E2E 测试(验收完整流程 Playwright) | 2 |
| API 文档(OpenAPI 导出) | 0.5 |
| 用户手册 | 1 |
| 运维手册(outbox 重试 / DLQ) | 0.5 |
| **测试/文档小计** | **4 人天** |

### 11.5 总计

| 维度 | 人天 |
|------|------|
| 后端 | 18.5 |
| 前端 | 21 |
| 集成 | 3.5 |
| 测试/文档 | 4 |
| **总计** | **47 人天** |
| **含 buffer(20%)** | **56.5 人天 ≈ 11 周(1 人) / 6 周(2 人)** |

> v1 估 52.5 天,v2 减少 5.5 天(因为 timeline 合并入 followup,7 表变 6 表;Handler 数量从 8 减到 6,明确标记 P2 留接口)

---

## 12. 风险与前置条件

### 12.1 风险

| # | 风险 | 等级 | 缓解 |
|---|------|------|------|
| R1 | 验收结果主观性高,passed/partial/failed 边界模糊 | 中 | 模板强制 `pass_rule` 量化(必选项/加权分),不接受"凭感觉" |
| R2 | 客户电子签法律效力(不同地区/行业) | 中 | 默认要求"邮件确认 + 签收回执"双重,esign 作为可选 |
| R3 | 触发器失败导致业务断点(尾款开不了票) | 高 | 幂等 + 重试 3 次 + DLQ + 手动 trigger endpoint |
| R4 | 公开链接安全性(被爬/被分享) | 中 | JWT + 一次性 token + 邮箱/手机绑定 + 7 天过期 |
| R5 | **P0-2 端点变更风险**(P0-2 改 endpoint 路径会导致 P0-3 失效) | 高 | **跨服务调用走 outbox + versioned endpoint;P0-2 必须保证向后兼容** |
| R6 | 跨模块事件链路长(acceptance → payment_plan → voucher → ERP) | 中 | 每步有 followup 追踪 + 失败可见 + 手动补触发 |
| R7 | 模板配置化带来的复杂度 | 低 | 提供 5 套系统模板 + 复制模板 + 视频教程 |

### 12.2 前置条件

| # | 依赖 | 责任方 | 阻塞点 |
|---|------|-------|-------|
| D1 | **P0-2 OTC 设计落地**(`POST /payment-plans/items/{id}/refresh-from-trigger` 必须实现) | P0-2 任务 | 验收通过 → 尾款联动断 |
| D2 | 审批引擎 `biz_type='acceptance'` 支持 | 后端 | 内部审核走不通 |
| D3 | `system.outbox_events` 表 + worker(已存在,P0-1 也用) | 共享 | 跨服务调用 |
| D4 | `system.notifications` 通知中心(已存在) | 共享 | 状态变更通知 |
| D5 | `system.attachments` 附件服务(已存在) | 共享 | 验收单附件 |
| D6 | `system.audit_logs` 审计服务(已存在) | 共享 | 状态变更审计 |
| D7 | 公开链接 JWT 支持(可复用现有 jwt 工具) | 后端 | `/acceptance/public/{signToken}` |

### 12.3 与 P0-1 衔接(澄清)

- P0-1 不消费验收事件
- P0-3 不消费 tender.awarded 事件
- 衔接**间接**:tender → contract → project → milestone → acceptance(走 4 步)
- 验收单可通过 `milestone → project → contract → opportunity.source='tender'` 反查 tender

### 12.4 与 P0-2 衔接(关键)

```
[合同签订] payment_plan 自动生成(账期模板)
        ↓
[项目执行] milestone 完成
        ↓
[创建验收] acceptance(type=phase, milestone_id=X)
        ↓
[客户签署] → acceptance.passed
        ↓
[Outbox Worker 派发]
        ↓
POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger
  X-Idempotency-Key: acceptance-{id}-final-invoice
  Body: {trigger_type: "acceptance", trigger_ref_id: acceptance.id, ...}
        ↓
P0-2 内部反应(由 P0-2 任务负责):
  - 校验 trigger_type
  - 写 plan_item.trigger_ref_id
  - 触发 voucher 准备
        ↓
[财务开票] voucher 生成
        ↓
[回款] payment_record 入账
```

### 12.4 验收清单(自检)

- [x] 核心实体 6 个(v1 7 个,timeline 合并)
- [x] 状态机 9 个状态 + mermaid + 6 不变量
- [x] API 契约 19 个 endpoint
- [x] 触发器机制 14 事件 + 6 handler + 幂等
- [x] **与 P0-2 真实 API 对齐**(v1 错误已修复)
- [x] 与 P0-1 间接衔接(tender → contract → ... → acceptance)
- [x] 与 FOIP 现有 milestones/contracts/notifications 衔接
- [x] 关键 UI 6 个页面
- [x] 可配置化 5 维度
- [x] 工作量分维度(47 人天 / 56.5 含 buffer)
- [x] 风险 7 条 + 前置 7 条
- [x] 中大型通用(5 种类型 + 自定义)

---

## 附录 A：v1 → v2 修复点对照

| # | v1 问题 | v2 修复 |
|---|--------|---------|
| 1 | 自创 `payment_plan.MarkReadyToInvoice()` 接口,与 P0-2 不兼容 | 改用 P0-2 真实 API `POST /payment-plans/items/{id}/refresh-from-trigger` |
| 2 | `FinalInvoiceHandler` 直接调 `paymentPlanSvc`(同进程 service 假设) | 改为 HTTP 调用 + outbox 模式 + X-Idempotency-Key |
| 3 | Event Bus 用了"自包含进程内实现 + 自定义 Go interface" | 改为复用 FOIP 现有的 `system.notifications` + `system.audit_logs` + `system.outbox_events` (与 P0-1 决策一致) |
| 4 | `amount` 字段误用 BIGINT 分 | 改 `DECIMAL(18,2)` 与 FOIP 其他表一致 |
| 5 | 7 张表(timeline 与 followup 分开) | 6 张表(timeline 合并入 followup.payload) |
| 6 | 没有说明 P0-1 衔接 | 明确间接衔接链路 + 4 步可追溯 |
| 7 | 8 个 handler 看起来都"已实现" | 6 个 handler + 2 个明确标记 P2 留接口 |
| 8 | 没有 outbox 设计 | 引入 outbox_events + outbox worker + DLQ |

---

## 附录 B：P0-2 OTC 端点契约(本设计消费方)

```yaml
POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger
Headers:
  X-Tenant-ID: integer
  X-Idempotency-Key: string (unique)
Body:
  {
    "trigger_type": "acceptance" | "milestone" | "delivery" | "date",
    "trigger_ref_id": bigint,
    "triggered_at": ISO8601,
    "remark": "string"
  }
Response 200:
  {
    "code": 0,
    "data": {
      "plan_item_id": bigint,
      "new_status": "pending" | "partial" | "received" | "overdue" | "bad_debt" | "ready_to_invoice",
      "due_date": "YYYY-MM-DD" | null,
      "voucher_prepared": boolean
    }
  }
```

> 本设计的 FinalInvoiceHandler 严格按上述契约实现。如 P0-2 实际端点与本契约有差异,以 P0-2 实际实现为准,验收模块 FinalInvoiceHandler 需做适配层。

---

## 附录 C：参考来源

- 调研报告：final.md(第七节反直觉点 3 + 第六节 6.6 项目衔接 + 6.8 OTC 衔接)
- P0-1 招投标设计：bidding-design.md(§3 状态机 + §4 API + §5 衔接点)
- P0-2 OTC 设计：otc-design.md(§3 核心实体 + §5 API + §7 衔接点)
- FOIP 现有：`FOIP-ARCHITECTURE.md`、`001_init_schema.sql`、`model/milestone.go`、`model/contract.go`、`model/payment.go`

---

**文档结束 v2.0**
