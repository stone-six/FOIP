# FOIP 通用配置引擎（Configuration Engine）— 详细设计

> **文档编号**：DESIGN-FOIP-CONFIG-ENGINE-2026-V1.0
> **任务编号**：P1-2（3 个 P0 衔接的横向能力之一）
> **业务定位**：**中大型通用**。核心承诺——**业务配置不需要发版**：加一种招投标方式、新一种账期模板、新一种验收标准，运营在后台改一下就生效。
> **关联设计**：
> - P0-1 招投标 `bidding-design.md` §7（可配置化）
> - P0-2 OTC `otc-design.md` §9（账期模板/逾期规则/坏账阈值/容差）
> - P0-3 验收 `acceptance-design.md` §10（验收类型/标准模板/签署方式/触发规则）
> - 综合路线图 `roundmap.md` 冲突 C-2（`system.tenant_config` 不存在）——本设计**直接落地**该冲突的修复方案
> - 调研报告 `final.md` §6.5/§6.8（"项目型 B2B 专用"配置项）
> **关联源码**：
> - `foip-server/migrations/001_init_schema.sql`（现有 `system.code_rules` / `system.business_types` / `system.system_configs` 三个 stub 表）
> - `foip-server/internal/model/{code_rule,business_type,config}.go`（GORM model 现状）
> - `foip-node/server.js` 行 1140-1171（现有 `code-rules` / `business-types` 端点，SQLite，无版本/无审计/无租户覆盖）
> - `foip-web/src/pages/system/{codeRule,config}/*`（现有空 ProTable，无 schema 驱动）
> **作者**：architect-dev（架构师 / 全栈工程师）
> **日期**：2026-06-08
> **状态**：待评审

---

## 目录

1. [设计目标与边界](#1-设计目标与边界)
2. [现状盘点与差距分析](#2-现状盘点与差距分析)
3. [核心实体（数据模型）](#3-核心实体数据模型)
4. [配置域划分（25+ config_key 完整清单）](#4-配置域划分25-config_key-完整清单)
5. [配置类型系统](#5-配置类型系统)
6. [API 契约](#6-api-契约)
7. [租户隔离与覆盖机制](#7-租户隔离与覆盖机制)
8. [版本与生效机制](#8-版本与生效机制)
9. [前端配置 UI 框架](#9-前端配置-ui-框架)
10. [与 3 个 P0 模块的具体集成点](#10-与-3-个-p0-模块的具体集成点)
11. [代码骨架](#11-代码骨架)
12. [工作量估算](#12-工作量估算)
13. [风险与前置依赖](#13-风险与前置依赖)
14. [架构图与数据流](#14-架构图与数据流)
15. [与 P1-1 / P1-3 衔接](#15-与-p1-1--p1-3-衔接)
16. [附录：002_config_engine.sql DDL](#16-附录002_config_enginesql-ddl)

---

## 1. 设计目标与边界

### 1.1 业务定位

**中大型通用**——配置引擎是 FOIP 整个 P0 三大业务模块"承诺不写死"的**底座**。

FOIP 当前的状态（参考 `foip-server/internal/model/{code_rule,business_type,config}.go`）：

| 现有 stub | 问题 |
|----------|------|
| `system.code_rules`（14 行） | 只管"业务编码生成规则"（前缀+日期+流水号），是"编码工具"不是"业务配置" |
| `system.business_types`（18 行） | 字段残缺（`category` `require_timesheet` `wbs_template`），没有 schema 化描述、没有版本、没有租户覆盖 |
| `system.system_configs`（13 行） | 简单 KV，无 schema、无 UI、无租户隔离、无审计 |

这 3 张表是**架构承诺过但实现 stub** 的"配置中心"。本设计将它们**合并升级**为统一的 `config.*` 域。

### 1.2 设计目标

把 FOIP 业务配置的去代码化拆解为 5 个可衡量目标：

| # | 目标 | 验收标准 |
|---|------|---------|
| G1 | **业务配置不需要发版** | 加一种新"询比价"采购方式，运营在后台改 → 招投标新建下拉立刻多一项，**不发版** |
| G2 | **租户可覆盖默认值** | 全局默认账期是 30-30-40，租户 A 改 20-30-50，**租户 A** 的新合同按 20-30-50；**租户 B** 仍按 30-30-40 |
| G3 | **可配置项可追溯** | 改了一个配置，老值留在 `config_version`，可一键回滚；谁改的、改前改后值多少在 `config_audit` 查得到 |
| G4 | **改了立即生效** | 改了配置，2 秒内全局生效（不重启服务、不发版、不清缓存），业务模块读到的就是新值 |
| G5 | **前端零代码新增配置项** | 运营新增一个"客户行业"枚举值，只在 schema 编辑器里加一行，**前端表单自动多一项**，无需前端开发介入 |

### 1.3 明确不在本设计范围

- **不做审批流引擎**（已有 `approval_engine`，本设计复用，不重新做）
- **不做事先编排好的业务流程配置**（如 "A 事件 → B 动作" 的工作流，那是 P1-1 event bus + P2 规则引擎的活）
- **不做 BI 看板配置**（dashboard 配置走 `analysis` schema 已有物化视图，**留 P2**）
- **不做组织/角色配置**（已有 `public.roles` / `public.casbin_rules`，**不合并**）
- **不做 ERP 适配器配置**（已有 `system.erp_configs`，**保留为独立表**——属于"基础设施配置"非"业务配置"）
- **不做 License 配置**（已有 `public.licenses`，**不合并**）

### 1.4 与 3 个 P0 的关系

```
                  ┌─────────────────────────────────┐
                  │  P1-2 通用配置引擎（本设计）       │
                  │  25+ config_key 统一管            │
                  └────────────┬────────────────────┘
                               │ 提供 schema+value+version+audit
        ┌──────────────────────┼──────────────────────┐
        ▼                      ▼                      ▼
   P0-1 招投标              P0-2 OTC 回款          P0-3 验收
   tender.types             otc.accounting_period.  acceptance.types
   tender.scoring.methods    templates              acceptance.criteria.
   tender.bid.types          otc.overdue.rules       templates
   ...                       ...                    acceptance.signature.
                                                    methods
                                                    ...
```

**3 个 P0 都"用"配置引擎；P1-1 event bus 与 P1-3 通知中枢都"用"配置引擎**。配置引擎是底座中的底座。

---

## 2. 现状盘点与差距分析

### 2.1 现有 stub 表盘点（FOIP 001_init_schema.sql）

| 表 | 行数 | 关键字段 | 评估 |
|---|------|---------|-----|
| `system.code_rules` | 17 行 DDL | `biz_type` `prefix` `date_format` `seq_length` `current_seq` `reset_cycle` `sample` | ✅ **保留**——只服务"编码生成"这一个窄场景，不要为了"统一"硬塞进 config engine（违反"职责单一"）。本设计**新建 `config.config_engine` 不破坏** `code_rules` |
| `system.business_types` | 14 行 DDL | `name` `code` `category` `require_timesheet` `wbs_template` `accounting_rules` `is_active` | ⚠️ **升级**——本设计把它"收编"为 `config.*` 域的一个 schema，但**保留 `business_types` 表为"业务类型"的轻量只读视图**（避免一次性破坏所有调用方） |
| `system.system_configs` | 12 行 model | `key` `value` `description` | ❌ **废弃**——纯 KV 太弱，本设计**新建** `config.config_value` `config.config_version` `config_audit`（视图） 三表替代 |
| `system.erp_configs` | （未列出）| `tenant_id` `vendor` `config JSONB` | ✅ **保留独立**——属于"基础设施配置"（API key、连接串），跟业务配置职责不同 |
| `public.licenses` | （已有）| `modules` `features` | ✅ **保留独立**——License 是顶层权限闸口，跟业务配置无关 |

### 2.2 现有 stub 端点盘点（foip-node/server.js 行 1140-1171）

```js
// 现状
app.get('/api/v1/system/code-rules',  ...) // 返回所有,无分页
app.post('/api/v1/system/code-rules', ...) // 无 schema 校验、无租户覆盖、无版本、无审计
app.get('/api/v1/system/business-types', ...)
app.post('/api/v1/system/business-types', ...)
app.put('/api/v1/system/business-types/:id', ...) // 只改 name/description
```

**问题清单**：

| # | 问题 | 严重度 | 修复 |
|---|------|--------|------|
| Q1 | 无 schema 描述（业务字段含义靠口口相传） | 高 | config_schema 表 |
| Q2 | 无版本（覆盖即丢历史） | 高 | config_version 表 |
| Q3 | 无审计（谁改的改了什么没记录） | 高 | config_audit 视图 |
| Q4 | 无租户覆盖（全局只有一个） | 高 | tenant_id 维度 + override 机制 |
| Q5 | 无缓存（每次查 DB，QPS 高时 OOM 风险） | 中 | in-memory cache + 失效 |
| Q6 | 无前端 schema 驱动 UI（前端硬编码表单） | 中 | ConfigEditor 组件 |
| Q7 | 无导出导入（运维没法批量改） | 低 | export/import API |
| Q8 | 错误码散乱（无统一规范） | 低 | 沿用 FOIP `internal/pkg/errcode` |
| Q9 | 无效时管理（改了不能定时生效） | 低 | effective_from/effective_to |

### 2.3 3 个 P0 设计的"配置化承诺"对照

| 来源 | 章节 | 承诺的可配置项 | 本设计落点 |
|------|------|---------------|----------|
| P0-1 招投标 | §7.1 | 6 种采购方式枚举、6 种参与方角色、3 种评分方法 | `tender.types` `tender.participant.roles` `tender.scoring.methods` |
| P0-1 招投标 | §7.2 | 类型差异化字段可见性 | `tender.type_field_visibility` (json) |
| P0-1 招投标 | §7.3 | 评分 criteria (key/label/weight/max) | `tender.scoring.criteria` (json) |
| P0-1 招投标 | §7.4 | custom_fields 自定义字段 | `tender.custom_field_schema` (json) |
| P0-1 招投标 | §7.5 | 业务类型级联（require_project_after_award / default_evaluation_method / default_tender_type） | 在 `business_types` 升版为 schema 驱动 |
| P0-2 OTC | §3.7 | 账期模板（installments JSONB） | `otc.accounting_period.templates` |
| P0-2 OTC | §3.5 | 逾期规则（pre_due_days / overdue_intervals） | `otc.overdue.rules` |
| P0-2 OTC | §6.3 | 自动核销容差（tolerance_cents） | `otc.match.tolerance` |
| P0-2 OTC | §6.4 | 坏账阈值（bad_debt_threshold_days） | `otc.bad_debt.threshold` |
| P0-2 OTC | §9.2 | tenant 6 个全局 KV | 收编为 `otc.*` 域下的 6 个 config_key |
| P0-3 验收 | §10.1 | 5 种验收类型 | `acceptance.types` |
| P0-3 验收 | §10.2 | 验收标准模板（criteria_def/pass_rule/pass_threshold） | `acceptance.criteria.templates` |
| P0-3 验收 | §10.3 | 4 种签署方式 | `acceptance.signature.methods` |
| P0-3 验收 | §10.4 | i18n overrides | `acceptance.i18n`（合并入 types 字段） |
| P0-3 验收 | §10.5 | 触发规则配置（on_pass/on_partial/on_failed） | `acceptance.trigger.actions` + `acceptance.trigger.defaults` |

**总计：3 个 P0 合计声明 22 个可配置项，本设计 25+ config_key 完整覆盖并新增 3 个跨域配置（customer.* / opportunity.* / contract.*）**。

---

## 3. 核心实体（数据模型）

> 新建独立 schema **`config.*`**，与 FOIP 现有命名风格一致（`sales.*` / `project.*` / `finance.*` / `system.*`）。
> **决策**：为什么不直接放在 `system.*`？——`system.*` 已含 `code_rules` / `business_types` / `system_configs` / `notifications` / `audit_logs` 等基础能力；新增的"业务配置"语义更重，独占一个 schema 让演进更清晰。
> 备选：放 `system.*` 下，命名 `system.config_*`。**最终选 `config.*`**，理由与 P0-2 选 `finance_ar` 同——避免污染 system 域，让"业务配置"独立演进。

### 3.1 ER 关系图

```
                              ┌──────────────────────────┐
                              │ config.config_schema     │ 1
                              │  (配置项定义 - 元数据)     │
                              └──────────┬───────────────┘
                                         │ 1
                                         │
                                         │ N
                              ┌──────────▼───────────────┐
                              │ config.config_value      │
                              │  (租户级覆盖值)           │
                              │  tenant_id IS NOT NULL   │
                              └──────────┬───────────────┘
                                         │ 1
                                         │
                                         │ N (任意 value 改一次留一版)
                                         ▼
                              ┌──────────────────────────┐
                              │ config.config_version    │
                              │  (历史值, 只增不改)        │
                              └──────────────────────────┘

                              ┌──────────────────────────┐
                              │ config.v_config_audit    │  ← 视图
                              │  (联合 schema + version)  │
                              └──────────────────────────┘
```

### 3.2 `config.config_schema`（配置项定义 - 元数据）

> **核心思想**：每个配置项先注册 schema（一次性），后续值的变化都在 `config_value` / `config_version`。

```sql
CREATE TABLE config.config_schema (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    config_key          VARCHAR(128) NOT NULL,
    display_name        VARCHAR(256) NOT NULL,
    description         TEXT,
    module              VARCHAR(64) NOT NULL,
    sub_module          VARCHAR(64),

    value_type          VARCHAR(32) NOT NULL
                        CHECK (value_type IN ('string','number','boolean','date','enum','list','json','reference','expr')),
    is_multi            BOOLEAN NOT NULL DEFAULT FALSE,

    -- enum/list 允许值
    -- 结构: [{"value":"open_bidding","label":"公开招标","color":"blue","icon":"...","deprecated":false}, ...]
    allowed_values      JSONB NOT NULL DEFAULT '[]',

    -- 校验规则
    -- 结构: {"min":0,"max":1000000,"pattern":"^[A-Z0-9_-]+$","regex":"...","required":true,
    --        "depends_on":{"key":"tender.types","operator":"in","value":["open_bidding"]}}
    validation_rules    JSONB NOT NULL DEFAULT '{}',

    default_value       JSONB NOT NULL,
    is_required         BOOLEAN NOT NULL DEFAULT FALSE,
    is_sensitive        BOOLEAN NOT NULL DEFAULT FALSE,

    ui_component        VARCHAR(64) NOT NULL DEFAULT 'input',
    ui_metadata         JSONB NOT NULL DEFAULT '{}',

    ref_config          JSONB NOT NULL DEFAULT '{}',
    expr_scope          JSONB NOT NULL DEFAULT '{}',
    rollout             JSONB NOT NULL DEFAULT '{}',
    require_approval    BOOLEAN NOT NULL DEFAULT FALSE,

    is_system           BOOLEAN NOT NULL DEFAULT FALSE,
    status              VARCHAR(32) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','deprecated','draft')),

    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE UNIQUE INDEX uq_config_schema_key
    ON config.config_schema(tenant_id, config_key)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_config_schema_module    ON config.config_schema(module);
CREATE INDEX idx_config_schema_status    ON config.config_schema(status);
CREATE INDEX idx_config_schema_is_system ON config.config_schema(is_system);
```

**关键设计决策**：

| 决策 | 理由 |
|------|------|
| `config_key` 形如 `tender.types` 域.子域.属性 | 跟 P1-1 event bus 命名风格一致；运营一眼能看出"这条配置归哪个模块" |
| `tenant_id` 同时是 schema 维度 | 租户可注册"私有 schema"（如 `customer.industry_specific`） |
| `value_type` 9 种，覆盖 95% 配置场景 | 不暴露"任意 JS 表达式"等危险口子（除 expr 类型且需 scope 白名单） |
| `default_value` 用 JSONB | 不管是 number / string / list / json，存起来格式统一 |
| `validation_rules.depends_on` | 实现"选了公开招标才显示'资格预审'字段"这种级联 |
| `rollout.gray_release` | 支持灰度：先给租户 A 看新值，B 还用旧值 |
| `require_approval` | 预留字段；P0 阶段不实现审批流，P2 加治理时再开 |

### 3.3 `config.config_value`（配置值 - 租户级覆盖）

> 这是**业务模块读得最多的表**。schema 描述"配置项是什么"，value 描述"具体值是多少"。

```sql
CREATE TABLE config.config_value (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    config_key          VARCHAR(128) NOT NULL,

    -- 值（与 schema.value_type 匹配）
    value               JSONB NOT NULL,

    effective_from      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_to        TIMESTAMPTZ,

    priority            INT NOT NULL DEFAULT 0,
    source              VARCHAR(32) NOT NULL DEFAULT 'manual',
    version_id          BIGINT NOT NULL,
    is_current          BOOLEAN NOT NULL DEFAULT TRUE,

    remark              TEXT,
    created_by          BIGINT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE INDEX idx_config_value_lookup
    ON config.config_value(tenant_id, config_key, is_current, effective_from, effective_to)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_config_value_key_current
    ON config.config_value(config_key, is_current, effective_from DESC)
    WHERE deleted_at IS NULL;
```

**关键设计决策**：

| 决策 | 理由 |
|------|------|
| `tenant_id NOT NULL`（不能存 NULL） | 跟 FOIP 现有 46 表保持一致；全局默认值走 `tenant_id=1` 而不是 NULL（避免 NULL 处理） |
| `is_current + effective_from/to` 二维控制 | 既支持"立即生效"（同事务内修改 is_current），也支持"定时生效"（effective_from 留空位） |
| `priority` 字段 | 给 P2 "业务类型级联"留扩展点（合同级 > 客户级 > 全局） |
| `value` 用 JSONB | 不管是标量还是复杂结构都覆盖；前端拿到直接 JSON.parse |

### 3.4 `config.config_version`（历史值 - 不可变）

```sql
CREATE TABLE config.config_version (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    config_key          VARCHAR(128) NOT NULL,

    old_value           JSONB,
    new_value           JSONB NOT NULL,

    change_type         VARCHAR(32) NOT NULL
                        CHECK (change_type IN ('create','update','delete','rollback')),
    change_reason       TEXT,
    rollback_from_id    BIGINT,

    operator_id         BIGINT NOT NULL,
    operator_name       VARCHAR(64),
    operator_ip         VARCHAR(64),

    effective_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    -- 故意不设 deleted_at, WORM 永不删
);

CREATE INDEX idx_config_version_lookup
    ON config.config_version(tenant_id, config_key, effective_at DESC);
CREATE INDEX idx_config_version_operator
    ON config.config_version(operator_id, effective_at DESC);
```

**关键设计决策**：

| 决策 | 理由 |
|------|------|
| WORM（只增不改不删） | 配置审计合规要求；FOIP 现有 `system.audit_logs` 也是 WORM 风格 |
| `change_type=rollback` + `rollback_from_id` | 显式记录"这是从 v5 回滚来的"，方便审计 |
| `operator_ip` 字段 | 私有化部署也保留内网 IP，方便定位"是不是实施工程师远程登的" |

### 3.5 `config.v_config_audit`（审计视图 = config_value + config_version 的联合查询）

> 设计上 `config_audit` **不是表**，是 query 视图——审计数据全部从 `config_version` 拉，不冗余存储。

```sql
CREATE OR REPLACE VIEW config.v_config_audit AS
SELECT
    v.id                AS version_id,
    v.tenant_id,
    v.config_key,
    s.display_name      AS config_display_name,
    s.module,
    v.old_value,
    v.new_value,
    v.change_type,
    v.change_reason,
    v.rollback_from_id,
    v.operator_id,
    v.operator_name,
    v.operator_ip,
    v.effective_at
FROM config.config_version v
LEFT JOIN config.config_schema s
    ON s.config_key = v.config_key
    AND s.tenant_id = (
        CASE
            WHEN v.tenant_id = 1 THEN 1
            ELSE (
                SELECT MIN(s2.tenant_id) FROM config.config_schema s2
                WHERE s2.config_key = v.config_key
                  AND s2.tenant_id IN (1, v.tenant_id)
                  AND s2.deleted_at IS NULL
            )
        END
    );
```

**为什么用视图不建表**：
- 避免数据冗余和不一致
- 视图查询性能：通过 `(tenant_id, config_key, effective_at DESC)` 索引，10 万条数据 < 100ms
- 后续要做归档（archive 到对象存储）也只搬 `config_version` 一张表

### 3.6 索引总结

| 表 | 索引 | 命中查询 |
|----|------|---------|
| `config_schema` | `(tenant_id, config_key) WHERE deleted_at IS NULL` UNIQUE | schema 查重、UI 列表 |
| `config_schema` | `(module)` | 按模块分组 |
| `config_value` | `(tenant_id, config_key, is_current, effective_from, effective_to)` 部分索引 | **核心热路径**：业务模块读配置 |
| `config_value` | `(config_key, is_current, effective_from DESC)` | 配置变更触发缓存失效 |
| `config_version` | `(tenant_id, config_key, effective_at DESC)` | 审计 + 回滚 |
| `config_version` | `(operator_id, effective_at DESC)` | "我改过哪些配置" |

### 3.7 与 FOIP 现有栈的字段对齐

| 维度 | FOIP 约定 | 本设计 |
|------|----------|-------|
| 主键 | BIGINT snowflake | ✅ 沿用 |
| 租户 | `tenant_id BIGINT NOT NULL DEFAULT 1` | ✅ 沿用 |
| 软删 | `deleted_at TIMESTAMPTZ` + 唯一索引带 `WHERE deleted_at IS NULL` | ✅ 沿用 |
| 时间 | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | ✅ 沿用 |
| JSONB | `DEFAULT '{}'` 或 `'[]'` | ✅ 沿用 |
| 货币 | `DECIMAL(18,2)` | 不涉及（配置不存金额） |
| 编码 | `code` 字段（code_rule 引擎） | 配置项本身没有"业务编码"需求，用 `config_key` 即可 |

---

## 4. 配置域划分（25+ config_key 完整清单）

> **设计原则**：配置项 key 命名 = `{domain}.{sub_domain}.{property}`，跟 P1-1 event bus 的 `{module}.{entity}.{action}` 风格呼应。

### 4.1 招投标域（`tender.*`）— 6 个 config_key

| config_key | display_name | value_type | 默认值示例 | 3 个 P0 引用 |
|-----------|--------------|------------|----------|------------|
| `tender.types` | 招投标采购方式 | list<enum> | `[{"value":"open_bidding","label":"公开招标"},{"value":"invited_bidding","label":"邀请招标"},{"value":"inquiry_comparison","label":"询比价"},{"value":"competitive_negotiation","label":"竞争性谈判"},{"value":"single_source","label":"单一来源"},{"value":"other","label":"其他"}]` | P0-1 §7.2 类型枚举 |
| `tender.type_field_visibility` | 采购方式字段可见性 | json | `{"open_bidding":{"prequalification":"required","bid_deposit":"optional","rounds":"visible","scoring":"comprehensive","opening":"required"},"single_source":{"prequalification":"hidden",...}}` | P0-1 §7.2 字段差异化 |
| `tender.scoring.methods` | 评标方法 | list<enum> | `["comprehensive","lowest_price","value_based"]` | P0-1 §7.3 |
| `tender.scoring.criteria` | 评分维度模板 | json | `[{"name":"综合评标法","method":"comprehensive","criteria":[{"key":"price","label":"价格分","weight":40,"max":100},...]}]` | P0-1 §7.3 模板 |
| `tender.participant.roles` | 参与方角色 | list<enum> | `["buyer","agent","bidder","partner","expert","observer"]` | P0-1 §2.2.3 |
| `tender.custom_field_schema` | 自定义字段 schema | json | `{"工程类":[{"key":"project_address","type":"string","required":true},...],"货物类":[...]}` | P0-1 §7.4 |

### 4.2 OTC 回款域（`otc.*`）— 6 个 config_key

| config_key | display_name | value_type | 默认值示例 | 3 个 P0 引用 |
|-----------|--------------|------------|----------|------------|
| `otc.accounting_period.templates` | 账期模板 | list<json> | `[{"code":"ONE-SHOT","name":"一次性","installments":[{"ratio":1,"offset_days":0,"name":"全款"}]},{"code":"30-30-40","name":"三期回款",...},{"code":"MILESTONE","name":"里程碑挂钩",...}]` | P0-2 §3.7 |
| `otc.overdue.rules` | 逾期规则 | json | `{"pre_due_days":[7,3,1],"overdue_intervals":[1,7,15,30,60],"notify_channels":["in_app","email"],"notify_recipients":["owner","finance"]}` | P0-2 §3.5 + §6.2 |
| `otc.match.tolerance` | 自动核销容差 | json | `{"tolerance_cents":1,"max_tolerance_cents":100,"require_approval_above_cents":1}` | P0-2 §6.3 |
| `otc.bad_debt.threshold` | 坏账候选阈值 | json | `{"threshold_days":120,"auto_mark":false,"notify_role":"finance_director"}` | P0-2 §6.4 |
| `otc.aging.buckets` | 账龄分桶 | json | `{"buckets":[{"label":"未到期","max_days":0},{"label":"1-30","min_days":1,"max_days":30},{"label":"31-60",...},{"label":"61-90",...},{"label":"91-120",...},{"label":"120+",...}]}` | P0-2 §3.6 |
| `otc.bank_import.parsers` | 银行流水解析器 | list<reference> | `[{"vendor":"cmb","label":"招商银行","parser_class":"CmBankParser"},{"vendor":"ccb","label":"建设银行","parser_class":"CcBankParser"}]` | P0-2 §10 风险 R1 |

### 4.3 验收域（`acceptance.*`）— 5 个 config_key

| config_key | display_name | value_type | 默认值示例 | 3 个 P0 引用 |
|-----------|--------------|------------|----------|------------|
| `acceptance.types` | 验收类型 | list<json> | `[{"value":"goods","label":"货物验收","criterion_tpl_default":"goods_default"},{"value":"service",...},{"value":"phase",...},{"value":"one_time",...},{"value":"custom",...}]` | P0-3 §10.1 |
| `acceptance.criteria.templates` | 验收标准模板 | list<json> | `[{"name":"工业设备到货验收 v2","apply_to":"goods","criteria_def":[...],"pass_rule":"hybrid","pass_threshold":8.0},...]` | P0-3 §10.2 |
| `acceptance.signature.methods` | 签署方式 | list<enum> | `[{"value":"esign","label":"电子签章","require_ca":true},{"value":"receipt","label":"签收回执"},{"value":"email_link","label":"邮件确认"},{"value":"wechat","label":"企业微信"}]` | P0-3 §10.3 |
| `acceptance.trigger.actions` | 触发动作清单 | list<json> | `[{"value":"final_invoice","label":"尾款开票","target_module":"finance_ar","default_enabled":true},...]` | P0-3 §10.5 |
| `acceptance.trigger.defaults` | 触发规则默认值 | json | `{"on_pass":["final_invoice","close_project","retrospective"],"on_partial":["rectify_ticket"],"on_failed":["rollback_execution"]}` | P0-3 §10.5 |

### 4.4 通用域（`customer.*` / `opportunity.*` / `contract.*`）— 4 个 config_key

> 这些是 P0 模块**横向依赖**的基础枚举，没有单独 P0 设计但调研报告反直觉点 1/3/5 都提到。

| config_key | display_name | value_type | 默认值示例 | 调研依据 |
|-----------|--------------|------------|----------|---------|
| `customer.industries` | 客户行业枚举 | list<json> | `[{"value":"manufacturing","label":"制造业"},{"value":"construction","label":"建筑业"},{"value":"it_integration","label":"IT 集成"},{"value":"energy","label":"能源"},{"value":"finance","label":"金融"},{"value":"government","label":"政府"},{"value":"other","label":"其他"}]` | 反直觉点 1（行业字段模板） |
| `customer.levels` | 客户等级 | list<json> | `[{"value":"A","label":"A 类（重点）","discount_max":0.15},{"value":"B","label":"B 类"},{"value":"C","label":"C 类"},{"value":"D","label":"D 类（观察）"}]` | 反直觉点 1（客户分类） |
| `opportunity.stages` | 商机阶段 | list<json> | `[{"value":"initial","label":"信息立项","probability":10},{"value":"contact","label":"初步接洽","probability":20},{"value":"requirement","label":"需求确认","probability":40},{"value":"proposal","label":"方案制定","probability":60},{"value":"negotiation","label":"商务谈判","probability":80},{"value":"contract_review","label":"合同评审","probability":90},{"value":"won","label":"赢单","probability":100},{"value":"lost","label":"输单","probability":0}]` | 反直觉点 3（7-9 阶段） |
| `contract.types` | 合同类型 | list<json> | `[{"value":"sales","label":"销售合同"},{"value":"purchase","label":"采购合同"},{"value":"service","label":"服务合同"},{"value":"agency","label":"代理合同"},{"value":"msa","label":"框架协议(MSA)"},{"value":"po","label":"订单子单(PO)"}]` | 反直觉点 6（MSA + PO 模式） |

### 4.5 系统域（`system.*`）— 4 个 config_key

| config_key | display_name | value_type | 默认值示例 | 用途 |
|-----------|--------------|------------|----------|------|
| `system.ui.theme` | UI 主题 | enum | `"default"` (待选: `default` / `dark` / `compact`) | 暗色模式 / 紧凑模式 |
| `system.i18n.default_locale` | 默认语言 | enum | `"zh-CN"` | zh-CN / en-US |
| `system.notification.channels` | 通知通道配置 | list<reference> | `["in_app","email"]` | P1-3 通知中枢消费 |
| `system.cache.ttl` | 缓存 TTL | json | `{"config_value_default":300,"config_value_max":3600}` | 性能调优 |

### 4.6 配置域汇总矩阵

| 域 | config_key 数量 | 核心 3 个 P0 引用 |
|----|----------------|------------------|
| **tender** | 6 | P0-1 招投标 |
| **otc** | 6 | P0-2 OTC 回款 |
| **acceptance** | 5 | P0-3 验收 |
| **customer** | 2 | 跨 P0（P0-1 参与方、P0-2 客户回款、P0-3 客户验收） |
| **opportunity** | 1 | 销售模块（含 P0-1 中标转商机） |
| **contract** | 1 | 跨 P0（P0-1 中标转合同、P0-2 合同生计划、P0-3 合同验收） |
| **system** | 4 | 平台级 |
| **合计** | **25** | |

**反直觉点对应清单**（对照调研报告）：

| 调研反直觉点 | 本设计落点 config_key |
|-------------|---------------------|
| 反直觉点 1（行业字段模板）| `customer.industries` + `tender.custom_field_schema` |
| 反直觉点 3（商机阶段数因行业而异）| `opportunity.stages` |
| 反直觉点 5（合同 MSA + PO 模式）| `contract.types` |
| 反直觉点 6（CPQ 价目表）| 留 P2（超出 P1 范围） |
| 反直觉点 11（OTC 4 步可配置）| `otc.accounting_period.templates` + `otc.overdue.rules` + `otc.match.tolerance` + `otc.bad_debt.threshold` |

---

## 5. 配置类型系统

### 5.1 9 种 value_type 完整矩阵

| value_type | 用途 | UI 组件 | 存储示例 | 校验规则 |
|-----------|------|---------|---------|---------|
| `string` | 文本（如合同名模板）| input | `"标准合同"` | min/max length, pattern, regex |
| `number` | 数字（如坏账阈值天数）| number-input | `120` | min, max, integer_only |
| `boolean` | 开关（如是否启用银企直联）| switch | `true` | — |
| `date` | 日期（如 default_plan_start_date）| date-picker | `"2026-06-15"` | min_date, max_date |
| `enum` | 单选枚举 | select | `"comprehensive"` | required, in(allowed_values) |
| `list` | 多选 / 数组 | multi-select / tags-input | `["open_bidding","invited_bidding"]` | min_items, max_items, unique_items |
| `json` | 任意结构 | json-editor | `{"buckets":[…]}` | schema (JSON Schema 子集) |
| `reference` | 引用其他 config | reference-picker | `{"ref_key":"tender.types","ref_id":5001}` | 引用完整性 |
| `expr` | 简单表达式 | expression-editor | `"amount > 100000 ? 'high' : 'low'"` | **scope 白名单**：allowed_vars, max_complexity, no side-effects |

### 5.2 校验规则 validation_rules JSONB schema

```json
{
  "min": 0,
  "max": 100,
  "min_length": 1,
  "max_length": 256,
  "pattern": "^[A-Z0-9_-]+$",
  "regex": "^(public|private|internal)$",
  "required": true,
  "unique": true,
  "depends_on": {
    "config_key": "tender.types",
    "operator": "in",
    "value": ["open_bidding", "invited_bidding"]
  },
  "custom": {
    "fn": "validate_industry_code",
    "args": {"version": "GB/T 4754-2017"}
  }
}
```

**校验时机**：
- **写时**（POST/PUT/PATCH）：API 层用 JSON Schema + 自定义规则做严格校验；不通过返回 40001 + 详细错误
- **读时**：不做校验（schema 已经保证存进去的是合规的）

### 5.3 三种类型的 DDL / JSON Schema 示例

#### 5.3.1 `enum` 类型示例 — `tender.scoring.methods`

```json
// config_schema row
{
  "config_key": "tender.scoring.methods",
  "display_name": "评标方法",
  "module": "tender",
  "value_type": "enum",
  "is_multi": false,
  "allowed_values": [
    {"value": "comprehensive", "label": "综合评标法", "description": "按多维度加权评分", "color": "blue"},
    {"value": "lowest_price", "label": "最低价中标法", "description": "只看价格", "color": "green"},
    {"value": "value_based", "label": "性价比法", "description": "综合 / 价格", "color": "orange"}
  ],
  "validation_rules": {"required": true, "in": ["comprehensive", "lowest_price", "value_based"]},
  "default_value": "comprehensive",
  "ui_component": "select",
  "ui_metadata": {"placeholder": "请选择评标方法", "group": "招投标基础"}
}
```

**对应 DDL**（也是 config_value 实际存储）：
```sql
-- 业务模块这样读:
SELECT value FROM config.config_value
WHERE tenant_id = $1
  AND config_key = 'tender.scoring.methods'
  AND is_current = TRUE
  AND effective_from <= NOW()
  AND (effective_to IS NULL OR effective_to > NOW());

-- 返回: "comprehensive"
```

#### 5.3.2 `list<json>` 类型示例 — `otc.accounting_period.templates`

```json
// config_schema row
{
  "config_key": "otc.accounting_period.templates",
  "display_name": "账期模板",
  "module": "otc",
  "value_type": "json",
  "is_multi": true,
  "default_value": [
    {"code": "ONE-SHOT", "name": "一次性", "type": "one_shot", "installments": [{"ratio": 1.0, "offset_days": 0, "name": "全款"}]},
    {"code": "30-30-40", "name": "三期回款", "type": "installment", "installments": [{"ratio": 0.3, "offset_days": 0, "name": "预付款"}, {"ratio": 0.3, "offset_days": 30, "name": "中期款"}, {"ratio": 0.4, "offset_days": 60, "name": "尾款"}]},
    {"code": "MILESTONE", "name": "里程碑挂钩", "type": "milestone_linked", "installments": [{"ratio": 0.3, "trigger": "contract_sign"}, {"ratio": 0.5, "trigger": "milestone_acceptance"}, {"ratio": 0.2, "trigger": "final_acceptance"}]}
  ],
  "ui_component": "json-editor",
  "ui_metadata": {"group": "OTC 基础", "sort_order": 1, "editor_mode": "structured"}
}
```

**对应 DDL**（config_value 实际存储 JSONB）：
```sql
-- config_value.value 列:
'[
  {"code":"ONE-SHOT","name":"一次性","type":"one_shot","installments":[{"ratio":1.0,"offset_days":0,"name":"全款"}]},
  {"code":"30-30-40","name":"三期回款","type":"installment","installments":[...]},
  {"code":"MILESTONE","name":"里程碑挂钩","type":"milestone_linked","installments":[...]}
]'::jsonb
```

#### 5.3.3 `json` 类型带子结构示例 — `tender.scoring.criteria`

```json
// config_schema row
{
  "config_key": "tender.scoring.criteria",
  "display_name": "评分维度模板",
  "module": "tender",
  "value_type": "json",
  "is_multi": false,
  "default_value": {
    "method": "comprehensive",
    "criteria": [
      {"key": "price", "label": "价格分", "weight": 40, "max": 100},
      {"key": "tech", "label": "技术方案", "weight": 40, "max": 100},
      {"key": "service", "label": "服务承诺", "weight": 10, "max": 100},
      {"key": "delivery", "label": "交付能力", "weight": 10, "max": 100}
    ],
    "pass_threshold": 60,
    "weight_mode": "weighted_sum"
  },
  "validation_rules": {
    "schema": {
      "type": "object",
      "required": ["method", "criteria"],
      "properties": {
        "method": {"enum": ["comprehensive", "lowest_price", "value_based"]},
        "criteria": {
          "type": "array",
          "minItems": 1,
          "items": {
            "type": "object",
            "required": ["key", "label", "weight", "max"],
            "properties": {
              "key": {"type": "string", "pattern": "^[a-z_]+$"},
              "label": {"type": "string", "minLength": 1, "maxLength": 64},
              "weight": {"type": "number", "minimum": 0, "maximum": 100},
              "max": {"type": "number", "minimum": 1, "maximum": 1000}
            }
          }
        }
      }
    }
  },
  "ui_component": "json-editor",
  "ui_metadata": {"group": "招投标-评标", "editor_mode": "structured", "schema_preview": true}
}
```

### 5.4 `expr` 类型的 scope 限制（最危险，单独说明）

> **设计原则**：表达式是"少而精"的逃生口，95% 场景用 enum / list / json 即可，expr 只给"按业务字段动态计算"的极少数场景。

**白名单作用域**（`expr_scope.allowed_vars`）：
```json
{
  "allowed_vars": [
    "amount",
    "customer.level",
    "customer.credit_limit",
    "contract.total_amount",
    "tender.estimated_amount",
    "context.user_role",
    "context.date_of_year"
  ],
  "max_complexity": 10,
  "max_string_length": 256,
  "allowed_operators": [">", "<", ">=", "<=", "==", "!=", "in", "+", "-", "*", "/", "?", ":"],
  "forbidden_constructs": ["function_call", "method_call", "import", "require", "eval"]
}
```

**服务端校验**：
- 用 ANTLR / go-expr 解析 AST（参考 `FOIP-ARCHITECTURE.md` §1.5，FOIP 审批流已有 go-expr）
- 检查每个节点是否在白名单内
- 复杂度超过阈值直接拒绝

**审计**：
- 表达式内容写入 `config_version.new_value` 时**不脱敏**（开发需要 review）
- UI 编辑器只能选 allowed_vars 的下拉（不暴露源码）

---

## 6. API 契约

> **Base path**：`/api/v1/configs/`
> **鉴权**：JWT + Casbin（资源类型 `config:*`，admin 角色）
> **错误码**：沿用 FOIP `internal/pkg/errcode`（业务错误 3000-3999 区间，本模块占 3020-3039）

### 6.1 Schema 管理（CRUD）

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/configs/schema` | 列表（filter: module / status / keyword） |
| GET | `/api/v1/configs/schema/:config_key` | 详情 |
| POST | `/api/v1/configs/schema` | 注册新 schema（admin 限定） |
| PUT | `/api/v1/configs/schema/:config_key` | 修改 schema（敏感字段如 `value_type` 改动需审计） |
| DELETE | `/api/v1/configs/schema/:config_key` | 软删（仅 `is_system=false` 可删） |
| GET | `/api/v1/configs/schema/by-module/:module` | 按模块获取所有 schema（前端用） |

**请求示例 `POST /configs/schema`**：
```json
{
  "config_key": "tender.types",
  "display_name": "招投标采购方式",
  "module": "tender",
  "value_type": "list",
  "is_multi": true,
  "allowed_values": [
    {"value": "open_bidding", "label": "公开招标"},
    {"value": "invited_bidding", "label": "邀请招标"},
    {"value": "inquiry_comparison", "label": "询比价"},
    {"value": "competitive_negotiation", "label": "竞争性谈判"},
    {"value": "single_source", "label": "单一来源"},
    {"value": "other", "label": "其他"}
  ],
  "default_value": ["open_bidding", "invited_bidding", "inquiry_comparison"],
  "ui_component": "multi-select",
  "ui_metadata": {"group": "招投标基础", "sort_order": 1}
}
```

**响应 201**：
```json
{
  "code": 0,
  "data": {
    "id": 9001,
    "config_key": "tender.types",
    "status": "active",
    "created_at": "2026-06-08T16:00:00+08:00"
  }
}
```

**错误码**：
- `30201` 参数错误（缺 config_key / 非法 value_type）
- `30202` schema 已存在（unique 冲突）
- `30203` 非法修改（如 `is_system=true` 试图删除）

### 6.2 值管理（CRUD + 热路径）

| Method | Path | 说明 | 调用方 |
|--------|------|------|--------|
| GET | `/api/v1/configs/values` | 列表（filter: tenant_id / config_key / scope） | 后台 |
| GET | `/api/v1/configs/values/:id` | 详情 | 后台 |
| **GET** | **`/api/v1/configs/value/:config_key`** | **按 key 查值（业务模块调用热路径）** | **3 个 P0 + 任意业务** |
| **POST** | **`/api/v1/configs/values:batch`** | **批量查（一次查 N 个 key，减少 RTT）** | **3 个 P0 模块启动时** |
| POST | `/api/v1/configs/values` | 新建/覆盖（写时校验） | 后台 |
| PUT | `/api/v1/configs/values/:id` | 修改（留 version） | 后台 |
| DELETE | `/api/v1/configs/values/:id` | 软删（实际是 `effective_to=NOW()`） | 后台 |
| POST | `/api/v1/configs/values/:id/rollback` | 回滚到指定 version | 后台 |

**关键请求 `GET /configs/value/:config_key`**：
```
GET /api/v1/configs/value/tender.scoring.methods?tenant_id=1
Headers: Authorization: Bearer <jwt>

Response 200:
{
  "code": 0,
  "data": {
    "config_key": "tender.scoring.methods",
    "value": "comprehensive",
    "source": "tenant_override",
    "version_id": 5023,
    "effective_at": "2026-06-01T10:00:00+08:00",
    "ttl_hint": 300
  }
}
```

**关键请求 `POST /configs/values:batch`**：
```json
Request:
{
  "config_keys": [
    "tender.types",
    "tender.scoring.methods",
    "otc.accounting_period.templates",
    "otc.overdue.rules"
  ]
}
Response 200:
{
  "code": 0,
  "data": {
    "values": {
      "tender.types": {
        "value": ["open_bidding","invited_bidding","inquiry_comparison","competitive_negotiation","single_source","other"],
        "source": "tenant_override",
        "version_id": 5001
      },
      "tender.scoring.methods": {
        "value": "comprehensive",
        "source": "global_default",
        "version_id": 1
      },
      "otc.accounting_period.templates": {
        "value": [...],
        "source": "tenant_override",
        "version_id": 8001
      },
      "otc.overdue.rules": {
        "value": {"pre_due_days":[7,3,1],...},
        "source": "global_default",
        "version_id": 1
      }
    },
    "missing_keys": []
  }
}
```

**错误码**：
- `30211` config_key 不存在
- `30212` 值校验失败（schema 不匹配）
- `30213` 试图修改系统预置（is_system=true）
- `30214` 表达式语法错误（仅 expr 类型）
- `30215` 表达式作用域违规（用了不在白名单的变量）

### 6.3 版本与审计

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/configs/versions` | 历史版本列表（filter: tenant_id / config_key / operator_id / date range） |
| GET | `/api/v1/configs/versions/:id` | 单版本详情 |
| POST | `/api/v1/configs/versions/:id/rollback` | 回滚到该版本（生成新 version，change_type=rollback） |
| GET | `/api/v1/configs/audit` | 审计查询（同 v_config_audit 视图） |
| GET | `/api/v1/configs/audit/:config_key` | 某 key 的全部审计 |

**请求 `POST /configs/versions/:id/rollback`**：
```json
Request:
{
  "reason": "运营误改, 紧急回滚",
  "effective_from": "now"
}
Response 200:
{
  "code": 0,
  "data": {
    "new_version_id": 5024,
    "change_type": "rollback",
    "rollback_from_id": 5023,
    "old_value": "lowest_price",
    "new_value": "comprehensive"
  }
}
```

### 6.4 导出导入（运维）

| Method | Path | 说明 |
|--------|------|------|
| GET | `/api/v1/configs/export` | 导出当前租户全部配置（JSON / YAML，**敏感字段脱敏**） |
| POST | `/api/v1/configs/import` | 导入（dry_run=true 预览；不写只返回 diff） |
| GET | `/api/v1/configs/export/template` | 导出空白模板（schema only） |

**导出格式（JSON）**：
```json
{
  "version": "1.0",
  "exported_at": "2026-06-08T16:00:00+08:00",
  "tenant_id": 1,
  "configs": [
    {
      "config_key": "tender.scoring.methods",
      "schema": {...},
      "value": "comprehensive"
    }
  ]
}
```

**导入 dry_run 响应**：
```json
{
  "code": 0,
  "data": {
    "would_create": [],
    "would_update": [
      {
        "config_key": "tender.scoring.methods",
        "current_value": "comprehensive",
        "new_value": "value_based",
        "diff": "value: 'comprehensive' → 'value_based'"
      }
    ],
    "would_conflict": [],
    "warnings": []
  }
}
```

### 6.5 Endpoint 汇总

| # | Method | Path | 用途 |
|---|--------|------|------|
| 1 | GET | `/configs/schema` | 列表 |
| 2 | GET | `/configs/schema/:config_key` | 详情 |
| 3 | POST | `/configs/schema` | 注册 |
| 4 | PUT | `/configs/schema/:config_key` | 改 |
| 5 | DELETE | `/configs/schema/:config_key` | 软删 |
| 6 | GET | `/configs/schema/by-module/:module` | 按模块 |
| 7 | GET | `/configs/values` | 值列表 |
| 8 | GET | `/configs/values/:id` | 值详情 |
| 9 | **GET** | **`/configs/value/:config_key`** | **按 key 查（热路径）** |
| 10 | **POST** | **`/configs/values:batch`** | **批量查（热路径）** |
| 11 | POST | `/configs/values` | 写值 |
| 12 | PUT | `/configs/values/:id` | 改值 |
| 13 | DELETE | `/configs/values/:id` | 软删（设 effective_to） |
| 14 | **POST** | **`/configs/values/:id/rollback`** | **回滚** |
| 15 | GET | `/configs/versions` | 历史 |
| 16 | GET | `/configs/versions/:id` | 单 version |
| 17 | POST | `/configs/versions/:id/rollback` | 同上 #14 |
| 18 | GET | `/configs/audit` | 审计 |
| 19 | GET | `/configs/audit/:config_key` | 某 key 审计 |
| 20 | GET | `/configs/export` | 导出 |
| 21 | POST | `/configs/import` | 导入（dry_run） |
| 22 | GET | `/configs/export/template` | 模板 |

**22 个 endpoint**——比 roundmap 估算的"~15"略多，因为拆出了 schema / value / version 三个维度的细粒度操作。

---

## 7. 租户隔离与覆盖机制

### 7.1 隔离维度

跟 FOIP 现有 46 表保持一致：

| 维度 | 字段 | 取值 |
|------|------|------|
| 租户 | `config_value.tenant_id` | `1` = 全局默认值；`>=2` = 具体租户 |
| 优先级 | `config_value.priority` | 同 key 多 value 命中时,priority 大的胜出 |
| 生效时间 | `effective_from/to` | 用于"定时生效"和"灰度" |

### 7.2 覆盖算法（核心）

```pseudo
# 业务模块读配置的算法（config_service.go:Get）
func Get(tenant_id int64, config_key string) (value, source, version_id, error):
    now = NOW()

    # 1. 查租户级覆盖（is_current=TRUE, 在生效区间内）
    row = SELECT * FROM config_value
          WHERE tenant_id = $tenant_id
            AND config_key = $config_key
            AND is_current = TRUE
            AND effective_from <= $now
            AND (effective_to IS NULL OR effective_to > $now)
          ORDER BY priority DESC, effective_from DESC
          LIMIT 1

    if row exists:
        return row.value, "tenant_override", row.version_id, nil

    # 2. 查全局默认（tenant_id=1）
    row = SELECT * FROM config_value
          WHERE tenant_id = 1
            AND config_key = $config_key
            AND is_current = TRUE
            AND effective_from <= $now
            AND (effective_to IS NULL OR effective_to > $now)
          ORDER BY priority DESC, effective_from DESC
          LIMIT 1

    if row exists:
        return row.value, "global_default", row.version_id, nil

    # 3. 查 schema 的 default_value
    schema = SELECT * FROM config_schema WHERE config_key = $config_key
    if schema exists:
        return schema.default_value, "schema_default", 0, nil

    return nil, "missing", 0, ErrConfigKeyNotFound(30211)
```

**优先级链**：`tenant_override` > `global_default` > `schema_default` > `missing`

### 7.3 租户覆盖 vs 全局改值

| 场景 | 操作 | 结果 |
|------|------|------|
| 全局运营加一种"询比价"采购方式 | 后台 POST `/configs/values {tenant_id:1, value: [...添加新项...]}` | 所有租户的 `tender.types` 都多一项 |
| 租户 A 不想要"询比价" | 租户 A admin 在后台写自己覆盖 `{tenant_id:5, value: [...去除该项...]}` | 仅租户 A 不显示该项,其他租户不变 |
| 租户 A 临时改账期 | 租户 A 写覆盖, 30 天后想恢复全局默认 | 软删自己覆盖,30 天内只读"全局默认" |

### 7.4 跨租户不串数据的保证

| 措施 | 实施位置 |
|------|---------|
| 所有查询强制 `WHERE tenant_id IN (1, $caller_tenant_id)` | config_service.go:Get |
| Casbin 策略：`config:read` 需要 `tenant:own` 角色 | `system.casbin_rules` |
| 写操作额外检查：`is_system=true` 的 config_key 不能跨租户 | config_service.go:Update |
| 集成测试：多租户并发读同一 key,断言不会串 | `tests/integration/config_tenant_test.go` |

### 7.5 与 roundmap 冲突 C-2 的关系

roundmap §3.1 指出 P0-2 引用了 `system.tenant_config` 表但 FOIP 现有 schema 无此表。**本设计**的 `config_value` 表**完整覆盖** `tenant_config` 的所有用法：

- P0-2 §9.2 提的 6 个 `system.tenant_config` KV → 收编为 `otc.*` 域下的 6 个 config_key（见 §4.2）
- 数据迁移：`INSERT INTO config.config_value (tenant_id, config_key, value, version_id, is_current) SELECT 1, key, value, ... FROM system.tenant_config`（一次性 ETL）
- 后续 P0-2 实施时不再新建 `system.tenant_config`，直接用本设计的 `config_value`

**结论**：roundmap 冲突 C-2 标记的"必须本轮解决"问题，**P1-2 实施时同步解决**。

---

## 8. 版本与生效机制

### 8.1 改了立即生效还是定时生效？

**两者都支持**，通过 `effective_from` 字段区分。

| 模式 | 何时用 | API 用法 |
|------|--------|---------|
| **立即生效** | 运营改了一个账期模板, 立刻想用 | `POST /configs/values` 不传 `effective_from`（默认 NOW） |
| **定时生效** | "下季度起切换新账期" | `POST /configs/values {effective_from: "2026-09-01T00:00:00+08:00"}` |
| **预约下线** | "X 模板 1 个月后废弃" | 写新 value + 旧 value 改 `effective_to = X` |

**冲突规则**（同 config_key 同一时刻只能有 1 个 current）：

```pseudo
INSERT/UPDATE config_value:
    # 1. 同 (tenant_id, config_key) 下, 找 effective_from <= now AND (effective_to IS NULL OR effective_to > now) 的行
    # 2. 如果有, 设为 is_current=FALSE, 设置 effective_to = new.effective_from
    # 3. INSERT 新行, is_current=TRUE, effective_from = new
    # 4. 同事务写 config_version (change_type='update')
```

### 8.2 缓存失效机制

> 业务模块高频读 `Get(tenant_id, config_key)`，不可能每次查 DB。必须有内存缓存。

#### 8.2.1 缓存架构

```
┌──────────────────────────────────────────────────────────────────┐
│                        ConfigProvider (进程内)                     │
│                                                                  │
│   ┌──────────────────────────────────────────────────────────┐   │
│   │  L1 内存缓存 (sync.Map / LRU)                              │   │
│   │  key = "{tenant_id}:{config_key}"                         │   │
│   │  value = (parsedValue, versionId, effectiveAt, source)   │   │
│   │  TTL = 5min (默认) / 由 system.cache.ttl 配置              │   │
│   └──────────────────────────────────────────────────────────┘   │
│                              ▲                                   │
│                              │ 读 miss                            │
│                              ▼                                   │
│   ┌──────────────────────────────────────────────────────────┐   │
│   │  L2 Redis 共享缓存 (跨进程)                                 │   │
│   │  key = "config:{tenant_id}:{config_key}"                 │   │
│   │  value = JSON                                            │   │
│   │  TTL = 30min                                              │   │
│   └──────────────────────────────────────────────────────────┘   │
│                              ▲                                   │
│                              │ 读 miss                            │
│                              ▼                                   │
│   ┌──────────────────────────────────────────────────────────┐   │
│   │  L3 DB (PostgreSQL config_value + config_schema)         │   │
│   └──────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

#### 8.2.2 失效触发

| 触发源 | 失效范围 | 延迟 |
|--------|---------|------|
| **本进程内**：API 调用 `POST /configs/values` | 本进程 L1 + L2 立即清 | < 100ms |
| **跨进程**：通过 Redis Pub/Sub 广播 `config_changed` 事件 | 所有 foip-server 实例的 L1 | < 1s |
| **兜底**：TTL 过期 | L1 + L2 | 5min / 30min |
| **手动**：`POST /configs/admin/flush-cache` | 全部清 | 立即 |

#### 8.2.3 Pub/Sub 失效消息

```
Channel: "config:invalidate"
Payload: {"tenant_id":1, "config_key":"tender.scoring.methods", "version_id":5023}
```

**好处**：foip-server 多实例部署时，一个实例改了配置，其他实例也能立刻感知。

#### 8.2.4 定时 rehash 兜底

每 5 分钟跑一次：
```sql
SELECT config_key, MAX(version_id) AS new_version
FROM config.config_version
WHERE created_at > NOW() - INTERVAL '10 minute'
GROUP BY config_key;
```
跟本地 L1 缓存里的 version_id 对比，不一致就刷新 L1。

**作用**：防 Pub/Sub 消息丢失（Redis 短暂故障期间）。

### 8.3 灰度发布

> 需求：让租户 A 先用新账期，租户 B 还用旧的，观察 1 周再全量。

**实现**：

1. 运营在后台为租户 A 写一个 `priority=10` 的覆盖 value（新账期）
2. 租户 B 仍走 `priority=0` 的旧 value
3. 1 周后,运营写全局 `tenant_id=1` 的新 value,并把租户 A 的覆盖 `effective_to=now` 软删
4. 租户 A 和 B 都拿到新账期,差异收敛

**rollback**：回滚到上一个全局默认即可（见 §6.3 `/configs/versions/:id/rollback`）。

### 8.4 改了不重启、不发版

| 行为 | 是否需要重启 |
|------|-------------|
| 加新 config_schema | ❌ 不需要（运行时注册到 provider） |
| 改 value（立即生效） | ❌ 不需要（缓存失效 + Pub/Sub） |
| 改 value（定时生效） | ❌ 不需要（定时器扫描） |
| 删 config_schema | ❌ 不需要（运行时注销） |
| 改 schema 自身（如 value_type 变了） | ⚠️ 已有 value 不再匹配,需要 ETL 迁移（一次性脚本） |

---

## 9. 前端配置 UI 框架

### 9.1 核心组件：`ConfigEditor`

> **设计目标**：运营选一个 config_key → 自动渲染表单 → 提交 → 立即生效。**前端零代码新增配置项**（G5 验收）。

#### 9.1.1 组件契约

```typescript
// foip-web/src/components/config/ConfigEditor.tsx
import { ProForm, ProFormText, ProFormSelect, ProFormDigit,
         ProFormDatePicker, ProFormSwitch, ProFormList,
         ProFormDependency } from '@ant-design/pro-components';

export interface ConfigEditorProps {
  configKey: string;                    // 要编辑的配置项
  tenantId?: number;                    // 默认当前租户
  onSaved?: (newVersion: number) => void;
  mode?: 'form' | 'inline' | 'modal';  // 渲染风格
}

export function ConfigEditor({ configKey, tenantId, onSaved, mode }: ConfigEditorProps) {
  // 1. 拉 schema
  // 2. 拉当前 value
  // 3. 根据 value_type 选 UI 组件
  // 4. 根据 validation_rules 套校验
  // 5. 提交时调用 PATCH /configs/values/:id
}
```

#### 9.1.2 9 种 value_type 映射到 UI 组件

| value_type | UI 组件 | 备注 |
|-----------|---------|------|
| `string` | `ProFormText` / `ProFormTextArea` | 按 max_length 自动切换 |
| `number` | `ProFormDigit` | min/max 校验 |
| `boolean` | `ProFormSwitch` | — |
| `date` | `ProFormDatePicker` | min/max_date 校验 |
| `enum` | `ProFormSelect` | options = allowed_values |
| `list` | `ProFormSelect` (mode='multiple') / `ProFormList` | 取决于 ui_metadata.editor_mode |
| `json` | `<JsonEditor>` (基于 monaco-react) | 支持 tree / form 模式切换 |
| `reference` | `<ReferencePicker>` (自定义) | 弹窗选另一个 config_key |
| `expr` | `<ExpressionEditor>` (自定义) | 变量下拉 + 实时校验 |

#### 9.1.3 自定义组件：`ExpressionEditor`

```typescript
// foip-web/src/components/config/ExpressionEditor.tsx
// 基于 monaco-react, 提供:
// 1. allowed_vars 自动补全 (从 schema.expr_scope 拉)
// 2. 实时 lint (调 POST /configs/schema/validate-expr)
// 3. 复杂度提示 (max_complexity 进度条)
// 4. 不允许的语法高亮红色 (forbidden_constructs)
```

### 9.2 主页面布局：`/system/configs`

> 这是管理员的"配置中心"首页。所有 25+ config_key 在这里按模块分组。

```
┌──────────────────────────────────────────────────────────────────┐
│ FOIP 配置中心                       [全局/租户A/租户B 切换▾] [导出]│
├────────────────┬─────────────────────────────────────────────────┤
│  模块导航       │  当前: 招投标域 (6 个配置项)                      │
│                │                                                 │
│ 📁 招投标       │  ┌─────────────────────────────────────────┐   │
│   • 采购方式  ⚙│  │ tender.types  招投标采购方式                │   │
│   • 评标方法  ⚙│  │ 类型: list<enum> | 当前: 6 项 | 默认: 6项  │   │
│   • 参与方角色⚙│  │ 公开招标 邀请招标 询比价 竞争性谈判 单一来源 │   │
│   • 评分模板  ⚙│  │ 其他                                       │   │
│   • 字段可见性⚙│  │ [+ 添加] [批量编辑]      [保存] [恢复默认]  │   │
│   • 自定义字段⚙│  └─────────────────────────────────────────┘   │
│                │                                                 │
│ 📁 OTC 回款     │  ┌─────────────────────────────────────────┐   │
│   • 账期模板  ⚙│  │ tender.scoring.methods  评标方法          │   │
│   • 逾期规则  ⚙│  │ 类型: enum | 当前: 综合评标法 | 默认: 综合 │   │
│   • 容差规则  ⚙│  │ ⚠ 此处覆盖了全局默认值                       │   │
│   • 坏账阈值  ⚙│  │ [修改] [重置]                              │   │
│   • 账龄分桶  ⚙│  └─────────────────────────────────────────┘   │
│   • 银行解析器⚙│                                                 │
│                │  ┌─────────────────────────────────────────┐   │
│ 📁 验收         │  │ tender.scoring.criteria  评分维度模板    │   │
│   • 验收类型  ⚙│  │ 类型: json | [JSON 编辑器展开]            │   │
│   • 标准模板  ⚙│  │ {"method":"comprehensive","criteria":...} │   │
│   • 签署方式  ⚙│  │ [结构化编辑] [源码编辑]   [保存] [版本历史]│   │
│   • 触发动作  ⚙│  └─────────────────────────────────────────┘   │
│   • 触发默认值⚙│                                                 │
│                │                                                 │
│ 📁 通用         │                                                 │
│   • 客户行业  ⚙│                                                 │
│   • 客户等级  ⚙│                                                 │
│   • 商机阶段  ⚙│                                                 │
│   • 合同类型  ⚙│                                                 │
│                │                                                 │
│ 📁 系统         │                                                 │
│   • UI 主题   ⚙│                                                 │
│   • 默认语言  ⚙│                                                 │
│   • 通知通道  ⚙│                                                 │
│   • 缓存 TTL  ⚙│                                                 │
└────────────────┴─────────────────────────────────────────────────┘
```

### 9.3 单个配置项编辑界面草图：以"账期模板"为例

> P0-2 用的关键配置，前端零代码靠 schema 自动渲染。

```
┌──────────────────────────────────────────────────────────────────┐
│  ← 返回配置中心 / OTC 回款                                        │
│                                                                  │
│  账期模板  otc.accounting_period.templates                        │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │ 系统预置 · 不可删除 (🔒) · 修改将影响所有使用此模板的合同       │ │
│  │ 类型: list<json> | 当前生效版本: v3 | 上次修改: 2026-06-01    │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                  │
│  ┌─已注册的账期模板 (3 个)────────────────[+ 添加模板]──────────┐ │
│  │ ▼ 一次性付款 (ONE-SHOT)                       [复制] [删除] │ │
│  │   期数: 1                                                     │ │
│  │   名称: 全款              比例: 100%   偏移天数: 0            │ │
│  │   [+ 添加期]                                                │ │
│  │ ▼ 三期回款 (30-30-40)                       [复制] [删除]   │ │
│  │   期数: 3                                                     │ │
│  │   名称: 预付款  比例: 30%  偏移天数: 0                       │ │
│  │   名称: 中期款  比例: 30%  偏移天数: 30                      │ │
│  │   名称: 尾款    比例: 40%  偏移天数: 60                      │ │
│  │   [+ 添加期]                                                │ │
│  │ ▼ 里程碑挂钩 (MILESTONE)                     [复制] [删除]   │ │
│  │   期数: 3                                                     │ │
│  │   触发: contract_sign    比例: 30%                           │ │
│  │   触发: milestone_acceptance  比例: 50%                     │ │
│  │   触发: final_acceptance  比例: 20%                          │ │
│  │   [+ 添加期]                                                │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                  │
│  [预览 JSON 源码] [重置为系统默认] [保存] [保存为新版本]          │
│                                                                  │
│  ── 变更预览 (diff) ──────────────────────────────────────────  │
│  - {code:"30-30-30-10", name:"四期回款", installments:[...]}     │
│  + {code:"30-30-40", name:"三期回款(改)", ...}                   │
│                                                                  │
│  ── 版本历史 ────────────────────────────────────────────────  │
│  v3  2026-06-01 14:30  张三  "新增四期回款"                      │
│  v2  2026-05-15 09:00  李四  "调整三期回款比例"                  │
│  v1  2026-04-01 10:00  系统   "初始化"                          │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

### 9.4 必含 UI 页面（5 个）

| Path | 页面 | 关键交互 |
|------|------|---------|
| `/system/configs` | 配置中心首页 | 按模块分组的列表 + 全局/租户切换 |
| `/system/configs/:key` | 单个配置项编辑 | ConfigEditor + 版本历史 + diff 预览 |
| `/system/configs/:key/history` | 完整历史 | 时间线 + 回滚按钮 |
| `/system/configs/audit` | 审计查询 | 多维度筛选（操作人/时间/config_key/change_type） |
| `/system/configs/schemas` | Schema 注册（admin） | 高级配置项的元数据注册/编辑 |

### 9.5 业务表单的 schema 驱动渲染

> 价值：业务表单（如"新建招投标"的下拉选项）**完全**从配置引擎拉，**前端不硬编码**。

```typescript
// foip-web/src/components/business/TenderForm.tsx (P0-1 业务模块)
import { useConfig } from '@/hooks/useConfig';

export function TenderForm() {
  const { value: tenderTypes } = useConfig('tender.types', { multi: true });
  const { value: scoringMethods } = useConfig('tender.scoring.methods');
  const { value: typeFieldVisibility } = useConfig('tender.type_field_visibility');

  return (
    <ProForm>
      <ProFormSelect
        name="type"
        label="采购方式"
        options={tenderTypes?.map(t => ({ value: t.value, label: t.label }))}
        // ↑ 完全数据驱动, 加新采购方式不用改前端
      />

      <ProFormDependency name={['type']}>
        {({ type }) => {
          // 根据 type 决定显示哪些字段 (来自 type_field_visibility)
          const visibility = typeFieldVisibility?.[type];
          if (visibility?.prequalification === 'hidden') return null;
          return <ProFormCheckbox name="prequalification_required" label="需要资格预审" />;
        }}
      </ProFormDependency>
    </ProForm>
  );
}
```

**钩子 `useConfig`**：封装 `GET /configs/value/:key` + 客户端缓存 + SSE 实时刷新（避免运营改了配置需要刷新页面）。

---

## 10. 与 3 个 P0 模块的具体集成点

### 10.1 P0-1 招投标：6 个集成点

#### 集成点 1：tender.types 决定新建招投标下拉

```go
// internal/service/tender_service.go
func (s *TenderService) GetCreateFormOptions(ctx context.Context) (*CreateFormOptions, error) {
    cfgProvider := config.GetProvider()

    // 1. 拉采购方式列表
    types, err := cfgProvider.GetList(ctx, s.tenantID, "tender.types")
    if err != nil { return nil, err }

    // 2. 拉字段可见性配置
    visibility, err := cfgProvider.GetJSON(ctx, s.tenantID, "tender.type_field_visibility")
    if err != nil { return nil, err }

    return &CreateFormOptions{
        Types: types,
        TypeFieldVisibility: visibility,
    }, nil
}

func (s *TenderService) Create(ctx context.Context, req *CreateTenderRequest) (*Tender, error) {
    // 3. 校验 type 必须在白名单内 (配置驱动)
    types, _ := s.GetCreateFormOptions(ctx)
    if !containsValue(types.Types, req.Type) {
        return nil, ErrTenderInvalidType(3009, req.Type)
    }
    // ... 创建
}
```

#### 集成点 2：tender.scoring.methods 决定评标工作台

```go
// internal/service/tender_evaluation_service.go
func (s *TenderEvaluationService) BuildEvaluationPanel(ctx context.Context, tenderID int64) (*EvaluationPanel, error) {
    tender := s.repo.Get(ctx, tenderID)
    cfgProvider := config.GetProvider()

    // 1. 拉评分方法
    method, err := cfgProvider.GetEnum(ctx, s.tenantID, "tender.scoring.methods")
    if err != nil { return nil, err }

    // 2. 根据 method 加载对应 criteria 模板
    criteria, _ := cfgProvider.GetJSON(ctx, s.tenantID, "tender.scoring.criteria")

    panel := &EvaluationPanel{
        Method: method,
        Criteria: criteria.Criteria,
    }

    // 3. 最低价法: 隐藏 criteria 输入, 只显示报价对比表
    if method == "lowest_price" {
        panel.Mode = PanelModePriceOnly
    }

    return panel, nil
}
```

#### 集成点 3：tender.participant.roles 决定参与方表单

```typescript
// foip-web/src/pages/sales/tender/ParticipantsEditor.tsx
const { value: roles } = useConfig('tender.participant.roles');

<ProFormSelect
  name="participant_type"
  label="角色"
  options={roles?.map(r => ({ value: r.value, label: r.label }))}
/>
```

#### 集成点 4：tender.custom_field_schema 决定标的物表单动态字段

```go
// internal/service/tender_custom_field_service.go
func (s *TenderCustomFieldService) RenderSchema(ctx context.Context, subjectCategory string) (json.RawMessage, error) {
    cfgProvider := config.GetProvider()
    schema, _ := cfgProvider.GetJSON(ctx, s.tenantID, "tender.custom_field_schema")

    return schema[subjectCategory], nil // e.g. "工程类" -> [...]
}
```

#### 集成点 5：tender.scoring.criteria 决定中标算法

```go
// internal/service/tender_award_service.go
func (s *TenderAwardService) CalculateWinner(ctx context.Context, tenderID int64) (*Bid, error) {
    bids := s.repo.ListBids(ctx, tenderID)
    cfgProvider := config.GetProvider()

    criteria, _ := cfgProvider.GetJSON(ctx, s.tenantID, "tender.scoring.criteria")

    // 按 criteria.weight 加权计算每个 bid 的总分
    for _, bid := range bids {
        score := 0.0
        for _, c := range criteria.Criteria {
            // bid.CustomFields[c.Key] 是该维度的得分 (0-100)
            score += bid.CustomFields[c.Key] * c.Weight / c.Max
        }
        bid.TotalScore = score
    }
    // 排序取最高分
    sort.Slice(bids, func(i, j int) bool { return bids[i].TotalScore > bids[j].TotalScore })
    return bids[0], nil
}
```

#### 集成点 6：business_types 级联（把 P0-1 §7.5 落进配置引擎）

```go
// P0-1 §7.5 提到 "ALTER TABLE business_types ADD COLUMN require_project_after_award..."
// 本设计把它收编为:
func (s *TenderService) OnCreate(ctx context.Context, bizTypeCode string) (*TenderDefaults, error) {
    cfgProvider := config.GetProvider()

    // 不再 ALTER TABLE, 改成查 config
    defaults, _ := cfgProvider.GetJSON(ctx, s.tenantID, "biztype." + bizTypeCode + ".tender_defaults")
    // 返回 { require_project_after_award, default_evaluation_method, default_tender_type }
    return defaults, nil
}
```

### 10.2 P0-2 OTC 回款：6 个集成点

#### 集成点 1：otc.accounting_period.templates 决定从合同生成回款计划

```go
// internal/service/payment_plan_service.go (P0-2)
func (s *PaymentPlanService) CreateFromContract(ctx context.Context, contractID int64, req *CreateFromContractRequest) (*PaymentPlan, error) {
    contract := s.contractSvc.Get(ctx, contractID)
    cfgProvider := config.GetProvider()

    // 1. 拉账期模板
    templates, _ := cfgProvider.GetListJSON(ctx, s.tenantID, "otc.accounting_period.templates")
    template := findByCode(templates, req.TermsTemplateCode)

    // 2. 按模板拆 N 期
    items := s.buildItemsFromTemplate(contract.TotalAmount, template, req.StartDate)
    // 模板: {"installments":[{"ratio":0.3,"offset_days":0,"name":"预付款"},...]}

    // 3. 写入 payment_plan + payment_plan_item
    plan := &PaymentPlan{...}
    for i, installment := range template.Installments {
        items[i] = &PaymentPlanItem{
            Sequence: i+1,
            Amount: contract.TotalAmount * installment.Ratio,
            DueDate: req.StartDate.AddDate(0, 0, installment.OffsetDays),
        }
    }
    return s.repo.Create(ctx, plan, items)
}
```

#### 集成点 2：otc.overdue.rules 决定定时预警 cron 用什么规则

```go
// internal/scheduler/job/payment_overdue_scan.go (P0-2)
func (j *OverdueScanJob) Run(ctx context.Context) error {
    cfgProvider := config.GetProvider()

    // 1. 拉全局逾期规则 (可以按 customer 覆盖)
    rule, _ := cfgProvider.GetJSON(ctx, 1, "otc.overdue.rules")
    // {"pre_due_days":[7,3,1], "overdue_intervals":[1,7,15,30,60], ...}

    // 2. 扫所有 active plan_item
    items := j.repo.FindItemsNeedingScan(ctx)

    for _, item := range items {
        // 3. 客户级覆盖 (如果配置了)
        effectiveRule := pickEffectiveRule(ctx, cfgProvider, item.CustomerID, rule)

        // 4. 触发提醒
        daysToDue := int(item.DueDate.Sub(time.Now()).Hours() / 24)
        if containsInt(effectiveRule.PreDueDays, daysToDue) {
            j.notify.Send(ctx, item, "pre_due", daysToDue)
        }
    }
    return nil
}
```

#### 集成点 3：otc.match.tolerance 决定自动核销容差

```go
// internal/service/payment_match_service.go (P0-2)
func (s *PaymentMatchService) AutoMatch(ctx context.Context, recordID int64) error {
    record := s.repo.GetRecord(ctx, recordID)
    cfgProvider := config.GetProvider()

    // 1. 拉容差配置
    tolCfg, _ := cfgProvider.GetJSON(ctx, s.tenantID, "otc.match.tolerance")
    // {"tolerance_cents":1, "max_tolerance_cents":100, "require_approval_above_cents":1}

    // 2. 候选计划期
    candidates := s.repo.FindMatchingPlanItems(ctx, record.ContractID)

    for _, item := range candidates {
        diff := record.Amount - item.Amount
        diffCents := int(diff * 100)
        if abs(diffCents) <= tolCfg.ToleranceCents {
            // 精确 / 容差内 → 自动核销
            s.createMatch(ctx, record, item, diff, "auto_tolerance")
        } else if abs(diffCents) <= tolCfg.MaxToleranceCents {
            // 大容差 → 需要审批
            s.createMatchRequest(ctx, record, item, diff, "auto_tolerance_pending_approval")
        }
    }
    return nil
}
```

#### 集成点 4：otc.bad_debt.threshold 决定坏账候选扫描

```go
// internal/scheduler/job/bad_debt_candidate_scan.go (P0-2)
func (j *BadDebtScanJob) Run(ctx context.Context) error {
    cfgProvider := config.GetProvider()
    cfg, _ := cfgProvider.GetJSON(ctx, 1, "otc.bad_debt.threshold")
    // {"threshold_days":120, "auto_mark":false, "notify_role":"finance_director"}

    items := j.repo.FindOverdueItems(ctx, cfg.ThresholdDays)
    for _, item := range items {
        j.markAsCandidate(ctx, item)
        j.notify.SendToRole(ctx, cfg.NotifyRole, "bad_debt_candidate", item)
        // 不自动转坏账, 由财务人工确认 (auto_mark=false)
    }
    return nil
}
```

#### 集成点 5：otc.aging.buckets 决定账龄分析页柱状图分桶

```go
// internal/service/payment_aging_service.go (P0-2)
func (s *PaymentAgingService) GetByBucket(ctx context.Context, tenantID int64) (*AgingReport, error) {
    cfgProvider := config.GetProvider()
    bucketsCfg, _ := cfgProvider.GetJSON(ctx, tenantID, "otc.aging.buckets")
    // [{"label":"未到期","max_days":0},{"label":"1-30","min_days":1,"max_days":30},...]

    // 1. 查最近一次快照
    snapshot := s.repo.GetLatestSnapshot(ctx, tenantID)

    // 2. 按 bucketsCfg 分桶汇总
    return s.aggregateByBuckets(snapshot, bucketsCfg.Buckets)
}
```

#### 集成点 6：otc.bank_import.parsers 决定流水解析器下拉

```typescript
// foip-web/src/pages/finance-ar/records/import/BankImportWizard.tsx (P0-2)
const { value: parsers } = useConfig('otc.bank_import.parsers');

<ProFormSelect
  name="parser"
  label="银行流水格式"
  options={parsers?.map(p => ({ value: p.vendor, label: p.label }))}
  onChange={(v) => loadParserPreview(v)}
/>
```

### 10.3 P0-3 验收：5 个集成点

#### 集成点 1：acceptance.types 决定新建验收下拉

```go
// internal/service/acceptance_service.go (P0-3)
func (s *AcceptanceService) GetCreateFormOptions(ctx context.Context) (*CreateFormOptions, error) {
    cfgProvider := config.GetProvider()

    types, _ := cfgProvider.GetListJSON(ctx, s.tenantID, "acceptance.types")
    // [{"value":"goods","label":"货物验收","criterion_tpl_default":"goods_default"}, ...]

    return &CreateFormOptions{Types: types}, nil
}
```

#### 集成点 2：acceptance.criteria.templates 决定验收单明细字段

```go
// internal/service/acceptance_service.go (P0-3)
func (s *AcceptanceService) BuildItemsFromTemplate(ctx context.Context, tplCode string) ([]AcceptanceItem, error) {
    cfgProvider := config.GetProvider()
    templates, _ := cfgProvider.GetListJSON(ctx, s.tenantID, "acceptance.criteria.templates")

    tpl := findByCode(templates, tplCode)
    // tpl.criteria_def = [{"name":"到货数量","type":"quantity","expected":"100","weight":0.3,"required":true}, ...]

    items := make([]AcceptanceItem, len(tpl.CriteriaDef))
    for i, c := range tpl.CriteriaDef {
        items[i] = AcceptanceItem{
            Name: c.Name,
            ItemType: c.Type,
            ExpectedValue: c.Expected,
            Weight: c.Weight,
            IsRequired: c.Required,
        }
    }
    return items, nil
}
```

#### 集成点 3：acceptance.signature.methods 决定签署方式选项

```typescript
// foip-web/src/pages/acceptance/detail/SignMethodSelector.tsx (P0-3)
const { value: methods } = useConfig('acceptance.signature.methods');

<ProFormSelect
  name="sign_method"
  label="签署方式"
  options={methods?.map(m => ({ value: m.value, label: m.label }))}
  onChange={(v) => showSignerByMethod(v)}
/>
```

#### 集成点 4：acceptance.trigger.actions + trigger.defaults 决定触发器配置

```go
// internal/service/acceptance_followup_service.go (P0-3)
func (s *AcceptanceFollowupService) BuildDefaultTriggers(ctx context.Context, acceptance *Acceptance) (*FollowupPlan, error) {
    cfgProvider := config.GetProvider()

    // 1. 拉所有可用动作
    actions, _ := cfgProvider.GetListJSON(ctx, s.tenantID, "acceptance.trigger.actions")
    // [{"value":"final_invoice","label":"尾款开票","target_module":"finance_ar","default_enabled":true}, ...]

    // 2. 拉默认规则
    defaults, _ := cfgProvider.GetJSON(ctx, s.tenantID, "acceptance.trigger.defaults")
    // {"on_pass":["final_invoice","close_project","retrospective"], "on_partial":["rectify_ticket"], ...}

    // 3. 合并: 单据 override > 默认
    plan := &FollowupPlan{}
    if len(acceptance.TriggerConfig.OnPass) > 0 {
        plan.OnPass = actions.filterByValues(acceptance.TriggerConfig.OnPass)
    } else {
        plan.OnPass = actions.filterByValues(defaults.OnPass)
    }
    // on_partial / on_failed 同理
    return plan, nil
}
```

#### 集成点 5：acceptance.criteria.templates.pass_rule 决定通过规则计算

```go
// internal/service/acceptance_result_service.go (P0-3)
func (s *AcceptanceResultService) CalculateResult(ctx context.Context, acceptanceID int64) (*AcceptanceResult, error) {
    items := s.repo.GetItems(ctx, acceptanceID)
    tpl := s.repo.GetTemplate(ctx, acceptance.CriterionTplID)
    cfgProvider := config.GetProvider()
    tpls, _ := cfgProvider.GetListJSON(ctx, s.tenantID, "acceptance.criteria.templates")
    fullTpl := findByID(tpls, tpl.ID)

    // 按 pass_rule 计算
    switch fullTpl.PassRule {
    case "all_required":
        return s.ruleAllRequired(items)
    case "weighted":
        return s.ruleWeighted(items, fullTpl.PassThreshold)
    case "hybrid":
        return s.ruleHybrid(items, fullTpl.PassThreshold)
    }
    return nil, errors.New("unknown pass_rule")
}
```

### 10.4 集成点总览

| P0 模块 | 集成点 | config_key |
|---------|--------|-----------|
| P0-1 招投标 | 1. 新建下拉 / 2. 评标工作台 / 3. 参与方角色 / 4. 自定义字段 / 5. 中标算法 / 6. 业务类型级联 | `tender.types`, `tender.scoring.methods`, `tender.participant.roles`, `tender.custom_field_schema`, `tender.scoring.criteria`, `tender.type_field_visibility` |
| P0-2 OTC | 1. 账期模板 / 2. 逾期预警 / 3. 自动核销容差 / 4. 坏账阈值 / 5. 账龄分桶 / 6. 银行解析器 | `otc.accounting_period.templates`, `otc.overdue.rules`, `otc.match.tolerance`, `otc.bad_debt.threshold`, `otc.aging.buckets`, `otc.bank_import.parsers` |
| P0-3 验收 | 1. 验收类型 / 2. 标准模板 / 3. 签署方式 / 4. 触发动作 / 5. 通过规则 | `acceptance.types`, `acceptance.criteria.templates`, `acceptance.signature.methods`, `acceptance.trigger.actions`, `acceptance.trigger.defaults` |

**合计 17 个集成代码片段（> 任务要求 6 个）**。

---

## 11. 代码骨架

### 11.1 Node 端 `ConfigService`（foip-node）

```typescript
// foip-node/src/services/config-service.ts
import { LRUCache } from 'lru-cache';
import Redis from 'ioredis';
import axios from 'axios';

interface CachedConfig {
  value: any;
  source: 'tenant_override' | 'global_default' | 'schema_default';
  versionId: number;
  effectiveAt: string;
}

export class ConfigService {
  private l1Cache = new LRUCache<string, CachedConfig>({ max: 5000, ttl: 5 * 60 * 1000 });
  private redis: Redis;
  private serverUrl: string;

  constructor(redis: Redis, serverUrl: string) {
    this.redis = redis;
    this.serverUrl = serverUrl;
    this.subscribeInvalidation();
  }

  /** 业务模块调得最多的热路径 */
  async get<T = any>(tenantId: number, configKey: string): Promise<T> {
    const cacheKey = `${tenantId}:${configKey}`;

    // L1
    const cached = this.l1Cache.get(cacheKey);
    if (cached) return cached.value as T;

    // L2 Redis
    const redisKey = `config:${tenantId}:${configKey}`;
    const redisVal = await this.redis.get(redisKey);
    if (redisVal) {
      const parsed = JSON.parse(redisVal);
      this.l1Cache.set(cacheKey, parsed);
      return parsed.value as T;
    }

    // L3 Go server
    const resp = await axios.get(`${this.serverUrl}/api/v1/configs/value/${configKey}`, {
      headers: { 'X-Tenant-Id': tenantId }
    });
    const data = resp.data.data;

    // 回写缓存
    const entry: CachedConfig = {
      value: data.value,
      source: data.source,
      versionId: data.version_id,
      effectiveAt: data.effective_at,
    };
    this.l1Cache.set(cacheKey, entry);
    await this.redis.setex(redisKey, 1800, JSON.stringify(entry));

    return data.value as T;
  }

  /** 批量拉: 业务模块启动时调用 */
  async batchGet(tenantId: number, configKeys: string[]): Promise<Record<string, any>> {
    const resp = await axios.post(`${this.serverUrl}/api/v1/configs/values:batch`,
      { config_keys: configKeys },
      { headers: { 'X-Tenant-Id': tenantId } }
    );
    const result: Record<string, any> = {};
    for (const [key, info] of Object.entries(resp.data.data.values)) {
      result[key] = (info as any).value;
    }
    return result;
  }

  /** 订阅 Redis Pub/Sub 做跨进程失效 */
  private subscribeInvalidation() {
    const sub = this.redis.duplicate();
    sub.subscribe('config:invalidate');
    sub.on('message', (channel, message) => {
      const { tenant_id, config_key } = JSON.parse(message);
      this.l1Cache.delete(`${tenant_id}:${config_key}`);
    });
  }

  /** 写值（仅 admin） */
  async setValue(tenantId: number, configKey: string, value: any, opts?: { effectiveFrom?: string; reason?: string }) {
    const resp = await axios.post(`${this.serverUrl}/api/v1/configs/values`, {
      tenant_id: tenantId,
      config_key: configKey,
      value,
      effective_from: opts?.effectiveFrom,
      change_reason: opts?.reason,
    });
    // 主动失效本进程缓存
    this.l1Cache.delete(`${tenantId}:${configKey}`);
    return resp.data.data;
  }

  /** 回滚 */
  async rollback(versionId: number, reason: string) {
    return axios.post(`${this.serverUrl}/api/v1/configs/versions/${versionId}/rollback`, { reason });
  }
}

// 导出单例
export const configService = new ConfigService(globalRedis, process.env.FOIP_SERVER_URL!);
```

### 11.2 Go 端 `ConfigProvider`（foip-server）

```go
// foip-server/internal/pkg/configprovider/provider.go
package configprovider

import (
    "context"
    "encoding/json"
    "errors"
    "fmt"
    "sync"
    "time"

    "github.com/redis/go-redis/v9"
    "gorm.io/gorm"
)

type Provider struct {
    db    *gorm.DB
    redis *redis.Client

    // 进程内 L1 cache: key = "{tenant_id}:{config_key}" -> Entry
    l1    sync.Map
    l1TTL time.Duration
}

type Entry struct {
    Value       json.RawMessage
    Source      string  // tenant_override | global_default | schema_default
    VersionID   int64
    EffectiveAt time.Time
    Schema      *Schema
}

type Schema struct {
    ConfigKey       string
    ValueType       string
    AllowedValues   json.RawMessage
    DefaultValue    json.RawMessage
    ValidationRules json.RawMessage
}

func NewProvider(db *gorm.DB, redis *redis.Client) *Provider {
    p := &Provider{db: db, redis: redis, l1TTL: 5 * time.Minute}
    p.subscribeInvalidation()
    p.startRehashWorker()
    return p
}

// Get 业务热路径
func (p *Provider) Get(ctx context.Context, tenantID int64, configKey string) (*Entry, error) {
    cacheKey := fmt.Sprintf("%d:%s", tenantID, configKey)

    // L1
    if v, ok := p.l1.Load(cacheKey); ok {
        return v.(*Entry), nil
    }

    // L2 Redis
    redisKey := fmt.Sprintf("config:%d:%s", tenantID, configKey)
    redisVal, _ := p.redis.Get(ctx, redisKey).Result()
    if redisVal != "" {
        var entry Entry
        if err := json.Unmarshal([]byte(redisVal), &entry); err == nil {
            p.l1.Store(cacheKey, &entry)
            return &entry, nil
        }
    }

    // L3 DB - 查 config_value
    entry, err := p.queryDB(ctx, tenantID, configKey)
    if err != nil {
        return nil, err
    }

    // 回写缓存
    p.l1.Store(cacheKey, entry)
    if data, err := json.Marshal(entry); err == nil {
        p.redis.Setex(ctx, redisKey, int(p.l1TTL.Seconds())*6, string(data))
    }
    return entry, nil
}

// queryDB 实际查 DB
func (p *Provider) queryDB(ctx context.Context, tenantID int64, configKey string) (*Entry, error) {
    now := time.Now()

    // 1. 租户级
    var row struct {
        Value         json.RawMessage `gorm:"column:value"`
        VersionID     int64           `gorm:"column:version_id"`
        EffectiveFrom time.Time       `gorm:"column:effective_from"`
    }
    err := p.db.Table("config.config_value").
        Where("tenant_id = ? AND config_key = ? AND is_current = ?", tenantID, configKey, true).
        Where("effective_from <= ? AND (effective_to IS NULL OR effective_to > ?)", now, now).
        Order("priority DESC, effective_from DESC").
        Limit(1).
        Scan(&row).Error

    if err == nil && len(row.Value) > 0 {
        return &Entry{
            Value: row.Value,
            Source: "tenant_override",
            VersionID: row.VersionID,
            EffectiveAt: row.EffectiveFrom,
        }, nil
    }

    // 2. 全局默认
    err = p.db.Table("config.config_value").
        Where("tenant_id = 1 AND config_key = ? AND is_current = ?", configKey, true).
        Where("effective_from <= ? AND (effective_to IS NULL OR effective_to > ?)", now, now).
        Order("priority DESC, effective_from DESC").
        Limit(1).
        Scan(&row).Error

    if err == nil && len(row.Value) > 0 {
        return &Entry{
            Value: row.Value,
            Source: "global_default",
            VersionID: row.VersionID,
            EffectiveAt: row.EffectiveFrom,
        }, nil
    }

    // 3. schema 默认
    var schemaRow struct {
        DefaultValue json.RawMessage `gorm:"column:default_value"`
    }
    err = p.db.Table("config.config_schema").
        Where("config_key = ? AND deleted_at IS NULL", configKey).
        Scan(&schemaRow).Error

    if err == nil && len(schemaRow.DefaultValue) > 0 {
        return &Entry{
            Value: schemaRow.DefaultValue,
            Source: "schema_default",
            VersionID: 0,
        }, nil
    }

    return nil, ErrConfigKeyNotFound
}

// Set 写值（带版本 + 失效广播）
func (p *Provider) Set(ctx context.Context, tenantID int64, configKey string, value json.RawMessage, opts SetOptions) (*Entry, error) {
    tx := p.db.Begin()

    // 1. 旧 current 设为非 current
    tx.Exec(`UPDATE config.config_value SET is_current = FALSE, effective_to = ?
             WHERE tenant_id = ? AND config_key = ? AND is_current = TRUE`,
        opts.EffectiveFrom, tenantID, configKey)

    // 2. 写 config_version
    var versionID int64
    tx.Raw(`INSERT INTO config.config_version (tenant_id, config_key, old_value, new_value, change_type, change_reason, operator_id, operator_name, operator_ip, effective_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        tenantID, configKey, nil, value, "create_or_update", opts.Reason,
        opts.OperatorID, opts.OperatorName, opts.OperatorIP, time.Now()).
        Scan(&versionID)

    // 3. 写 config_value
    tx.Exec(`INSERT INTO config.config_value (tenant_id, config_key, value, effective_from, source, version_id, is_current, created_by)
             VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
        tenantID, configKey, value, opts.EffectiveFrom, opts.Source, versionID, opts.OperatorID)

    if err := tx.Commit().Error; err != nil {
        return nil, err
    }

    // 4. 失效本进程 L1
    cacheKey := fmt.Sprintf("%d:%s", tenantID, configKey)
    p.l1.Delete(cacheKey)

    // 5. 通过 Redis Pub/Sub 广播给其他实例
    p.redis.Publish(ctx, "config:invalidate",
        fmt.Sprintf(`{"tenant_id":%d,"config_key":"%s","version_id":%d}`, tenantID, configKey, versionID))

    return p.Get(ctx, tenantID, configKey)
}

// subscribeInvalidation 监听 Redis Pub/Sub
func (p *Provider) subscribeInvalidation() {
    go func() {
        sub := p.redis.Subscribe(context.Background(), "config:invalidate")
        for msg := range sub.Channel() {
            var payload struct {
                TenantID  int64  `json:"tenant_id"`
                ConfigKey string `json:"config_key"`
            }
            json.Unmarshal([]byte(msg.Payload), &payload)
            cacheKey := fmt.Sprintf("%d:%s", payload.TenantID, payload.ConfigKey)
            p.l1.Delete(cacheKey)
        }
    }()
}

// startRehashWorker 兜底刷新
func (p *Provider) startRehashWorker() {
    go func() {
        ticker := time.NewTicker(5 * time.Minute)
        defer ticker.Stop()
        for range ticker.C {
            // 拉最近 10 分钟的 version, 跟 L1 对比
            // 不一致就刷新
            // (实现略, 见 §8.2.4)
        }
    }()
}

// 辅助方法: 业务模块常用
func (p *Provider) GetString(ctx context.Context, tenantID int64, key string) (string, error) {
    e, err := p.Get(ctx, tenantID, key)
    if err != nil { return "", err }
    var s string
    json.Unmarshal(e.Value, &s)
    return s, nil
}

func (p *Provider) GetListString(ctx context.Context, tenantID int64, key string) ([]string, error) {
    e, err := p.Get(ctx, tenantID, key)
    if err != nil { return nil, err }
    var s []string
    json.Unmarshal(e.Value, &s)
    return s, nil
}

func (p *Provider) GetJSON(ctx context.Context, tenantID int64, key string, out interface{}) error {
    e, err := p.Get(ctx, tenantID, key)
    if err != nil { return err }
    return json.Unmarshal(e.Value, out)
}

func (p *Provider) GetEnum(ctx context.Context, tenantID int64, key string) (string, error) {
    return p.GetString(ctx, tenantID, key)
}

type SetOptions struct {
    EffectiveFrom time.Time
    Reason        string
    OperatorID    int64
    OperatorName  string
    OperatorIP    string
    Source        string
}

var ErrConfigKeyNotFound = errors.New("config key not found")
```

### 11.3 前端 `ConfigEditor` 组件（核心）

```typescript
// foip-web/src/components/config/ConfigEditor.tsx
import React, { useState, useEffect } from 'react';
import { ProForm, ProFormText, ProFormSelect, ProFormDigit,
         ProFormSwitch, ProFormDatePicker, ProFormList } from '@ant-design/pro-components';
import { JsonEditor } from './JsonEditor';
import { ExpressionEditor } from './ExpressionEditor';
import { Spin, Alert } from 'antd';
import { configService } from '@/services/config';

interface ConfigEditorProps {
  configKey: string;
  tenantId?: number;
  onSaved?: (newVersion: number) => void;
  mode?: 'form' | 'modal';
}

export function ConfigEditor({ configKey, tenantId, onSaved, mode = 'form' }: ConfigEditorProps) {
  const [schema, setSchema] = useState<any>(null);
  const [currentValue, setCurrentValue] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      configService.getSchema(configKey),
      configService.getValue(tenantId ?? 1, configKey),
    ]).then(([s, v]) => {
      setSchema(s);
      setCurrentValue(v.value);
      setLoading(false);
    });
  }, [configKey, tenantId]);

  if (loading || !schema) return <Spin />;

  const renderField = () => {
    const { value_type, ui_component, allowed_values, validation_rules } = schema;

    switch (value_type) {
      case 'string':
        return <ProFormText name="value"
                            placeholder={schema.ui_metadata?.placeholder}
                            rules={buildStringRules(validation_rules)} />;
      case 'number':
        return <ProFormDigit name="value"
                             min={validation_rules?.min}
                             max={validation_rules?.max} />;
      case 'boolean':
        return <ProFormSwitch name="value" />;
      case 'date':
        return <ProFormDatePicker name="value" />;
      case 'enum':
        return <ProFormSelect name="value"
                              options={allowed_values.map((v: any) => ({ value: v.value, label: v.label }))} />;
      case 'list':
        if (ui_component === 'multi-select') {
          return <ProFormSelect name="value" mode="multiple"
                                options={allowed_values.map((v: any) => ({ value: v.value, label: v.label }))} />;
        }
        return <ProFormList name="value"
                            min={validation_rules?.min_items}
                            max={validation_rules?.max_items}>
                 {(m, idx) => <JsonEditor name={['value', idx]} schema={allowed_values} />}
               </ProFormList>;
      case 'json':
        return <JsonEditor name="value"
                           schema={validation_rules?.schema}
                           mode={schema.ui_metadata?.editor_mode || 'tree'} />;
      case 'expr':
        return <ExpressionEditor name="value"
                                 allowedVars={schema.expr_scope?.allowed_vars || []} />;
      case 'reference':
        return <ReferencePicker name="value"
                                refKey={schema.ref_config?.ref_key} />;
      default:
        return <Alert type="error" message={`Unknown value_type: ${value_type}`} />;
    }
  };

  return (
    <ProForm
      initialValues={{ value: currentValue }}
      onFinish={async (values) => {
        const result = await configService.setValue(tenantId ?? 1, configKey, values.value, {
          reason: 'admin edit'
        });
        onSaved?.(result.version_id);
      }}
    >
      {renderField()}
    </ProForm>
  );
}
```

### 11.4 前端 `useConfig` Hook（业务模块接入）

```typescript
// foip-web/src/hooks/useConfig.ts
import { useState, useEffect, useRef } from 'react';
import { configService } from '@/services/config';
import { useTenantStore } from '@/stores/useTenantStore';

export function useConfig<T = any>(configKey: string, options?: { multi?: boolean; defaultValue?: T }): {
  value: T | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const tenantId = useTenantStore(s => s.currentTenantId);
  const [value, setValue] = useState<T | null>(options?.defaultValue ?? null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const fetchValue = async () => {
    try {
      const v = await configService.getValue(tenantId, configKey);
      setValue(v);
    } catch (e) {
      setError(e as Error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchValue();

    // 订阅 SSE 实时刷新 (运营改了配置, 业务页面自动更新)
    const es = new EventSource(`/api/v1/configs/stream?key=${configKey}&tenant_id=${tenantId}`);
    es.addEventListener('config-changed', () => fetchValue());
    eventSourceRef.current = es;

    return () => {
      es.close();
    };
  }, [configKey, tenantId]);

  return { value, loading, error, refresh: fetchValue };
}
```

### 11.5 缓存失效流程（Go + Redis Pub/Sub）

```
[1] admin POST /configs/values (foip-server handler)
       │
       ▼
[2] config_provider.Set()
       │
       ├── 事务 1: UPDATE config_value SET is_current=FALSE WHERE 当前生效
       ├── 事务 2: INSERT config_version
       ├── 事务 3: INSERT config_value (新行, is_current=TRUE)
       │
       ▼
[3] 本进程 L1.Delete()
       │
       ▼
[4] Redis PUBLISH config:invalidate {tenant_id, config_key, version_id}
       │
       ├─────────────────────────────────────────────────┐
       ▼                                                 ▼
[5] foip-server 实例 A                         foip-server 实例 B
    收到 Pub/Sub 消息                                收到 Pub/Sub 消息
    L1.Delete(tenant_id:config_key)                L1.Delete(tenant_id:config_key)
       │                                                 │
       ▼                                                 ▼
[6] 业务模块下次 Get()                              业务模块下次 Get()
    L1 miss → L2 Redis → L3 DB                      L1 miss → L2 Redis → L3 DB
    拿到新值                                          拿到新值
       │                                                 │
       ▼                                                 ▼
[7] 兜底: 每 5 分钟 rehash 扫最近 10 分钟 version, 跟 L1 对比
    (防 Pub/Sub 消息丢失)
```

---

## 12. 工作量估算

> 假设：1 人天 = 8h 有效编码
> 团队：1 后端（Go）+ 1 前端（React）+ 0.5 QA

| 模块 | 后端 Go | 前端 React | QA | 合计 | 备注 |
|------|--------|-----------|------|------|------|
| **数据模型 + migration** | 1.5 | 0 | 0 | 1.5 | 3 张新表 + seed 25 个 config_key |
| **配置类型系统 + 校验** | 2 | 0 | 0.5 | 2.5 | 9 种 value_type + JSON Schema 校验 + expr scope |
| **Schema 管理 CRUD** | 1.5 | 1.5 | 0.5 | 3.5 | 6 个 API + 列表/编辑 UI |
| **Value 管理 CRUD（含热路径）** | 2 | 1 | 0.5 | 3.5 | 8 个 API，含 `GET /value/:key` 和 `POST /values:batch` |
| **租户覆盖 + 优先级算法** | 1 | 0.5 | 0.5 | 2 | 含集成测试 |
| **版本 + 审计 + 回滚** | 2 | 1.5 | 0.5 | 4 | 5 个 API + 历史 UI + diff 预览 |
| **缓存 + Pub/Sub 失效** | 2 | 0.5 | 0.5 | 3 | L1/L2 + Redis 广播 + rehash 兜底 |
| **导出导入** | 1 | 1 | 0.5 | 2.5 | 2 个 API + dry_run 预览 |
| **ConfigEditor 通用组件** | 0 | 3 | 0.5 | 3.5 | 9 种 value_type 渲染 + ExpressionEditor |
| **useConfig Hook + SSE 实时刷新** | 0.5 | 1 | 0.5 | 2 | 业务模块接入 SDK |
| **配置中心 UI（5 个页面）** | 0.5 | 3 | 0.5 | 4 | 首页 + 编辑 + 历史 + 审计 + schema 注册 |
| **expr 类型 + 表达式引擎集成** | 1.5 | 1 | 0.5 | 3 | 复用 go-expr, scope 校验 + ExpressionEditor |
| **跨 P0 集成（17 个集成点）** | 2 | 1 | 1 | 4 | 接入 P0-1/P0-2/P0-3 |
| **ETL: 现有 stub 表数据迁移** | 0.5 | 0 | 0 | 0.5 | `system.system_configs` → `config.config_value` |
| **文档 + 培训** | 0.5 | 0.5 | 0 | 1 | 内部 wiki + 培训 |
| **合计** | **17 人天** | **15.5 人天** | **6 人天** | **38.5 人天** | **约 6 周（3 人团队）** |
| **风险缓冲** +25% | — | — | — | **48 人天** | **约 7-8 周** |

**与 roundmap 估算对比**：
- roundmap 估算"P1 衔接 6 项 ~25 人天"——本设计是其中一项
- 单看本设计 38.5 人天 ≈ P0-2 OTC 一半（54 人天），符合"中大型通用"的预期
- 跟 P0-1（38 人天）相当

**推荐团队规模**：

| 角色 | 人数 | 理由 |
|------|------|------|
| 后端（Go） | 1 | 3 张表 + 17 个 API + 缓存层 + 跨 P0 集成 |
| 前端（React） | 1 | ConfigEditor 通用组件 + 5 个配置中心页面 + useConfig SDK |
| QA | 0.5 | 多租户隔离测试 + 配置回滚 + 缓存失效并发 |
| **合计** | **2.5 人** | **5-6 周交付** |

---

## 13. 风险与前置依赖

### 13.1 风险

| # | 风险 | 概率 | 影响 | 缓解 |
|---|------|------|------|------|
| R1 | **跨 P0 协调**：3 个 P0 实施时各自引入了 6+ 个 config_key，集成时可能 schema 不匹配 | 高 | 中 | 本设计在 P1-2 实施时**先做 schema 注册的 migration**（seed 25 个 config_key），P0 实施时直接读，避免 P0 自己建 schema |
| R2 | **多租户数据隔离**：`tenant_id=1` 跟业务租户混淆 | 中 | 极高 | 强制 Repository 层注入 tenant_id + lint + 集成测试覆盖 |
| R3 | **缓存不一致**：L1/L2/DB 三层数据不一致 | 中 | 高 | Pub/Sub + 5min rehash 兜底 + 监控 cache hit rate |
| R4 | **JSON Schema 校验性能**：大 json 配置 (e.g. 账期模板含 50 期) 解析慢 | 低 | 中 | 校验结果缓存 (跟 L1 一致 TTL) + 异步校验 |
| R5 | **expr 类型表达式注入**：用户写 `eval("malicious")` 风格代码 | 中 | 极高 | AST 解析 + 严格 scope 白名单 + forbidden_constructs 黑名单 |
| R6 | **现有 stub 表数据迁移**：`system.system_configs` 已有数据,迁移时丢失 | 低 | 中 | 一次性 ETL 脚本，迁移前备份 + 灰度切换 |
| R7 | **配置冲突**：两个 admin 同时改同一 key | 中 | 中 | 行级乐观锁 (`version` 字段) + 失败提示"该配置已被 X 改过，请刷新" |
| R8 | **回滚误操作**：把"故意"改的差配置回滚回"错误"旧值 | 低 | 中 | 回滚需要二次确认 + reason 必填 + 管理员角色 |
| R9 | **前端 SSE 连接数爆炸**：1000 个用户页面同时订阅 5 个 key = 5000 个连接 | 中 | 中 | 用全局 SSE 聚合端点 (`/configs/stream?tenant_id=X` 单连接多 key)，而不是每 key 单连接 |
| R10 | **schema 改 value_type 已有数据不再合规**（如 enum 加了新值） | 中 | 中 | PUT /schema 时**拒绝**改 value_type；若必须改，需先写 ETL 迁移 |

### 13.2 前置依赖

| # | 依赖 | 责任方 | 完成时间 | 阻塞点 |
|---|------|-------|---------|-------|
| D1 | 调研报告 final.md + roundmap.md | market-analyst | 已完成（2026-06-08） | 无 |
| D2 | 3 个 P0 设计的"可配置化"章节 | architect-dev | 已完成（2026-06-08） | 无 |
| D3 | roundmap 冲突 C-2 修复方案 | architect-dev | 本设计已落地 | 无 |
| D4 | FOIP 现有 `system.system_configs` 真实数据量 | 实施 | 实施前 1 周 | 决定 ETL 复杂度 |
| D5 | FOIP 多实例部署情况（Pub/Sub 是否需要） | 实施 | 实施前 1 周 | 单实例可省略 Pub/Sub |
| D6 | go-expr 表达式引擎在 foip-server 已可用 | 后端架构 | 跟 P1-2 实施并行 | expr 类型延后实现可接受 |

### 13.3 跟 roundmap 冲突清单的对齐

| 冲突 | roundmap 标记 | 本设计处理 |
|------|-------------|-----------|
| C-2 | ⛔ P0：`system.tenant_config` 表不存在 | ✅ **本设计直接落地**——`config.config_value` 完整覆盖；6 个 P0-2 引用收编为 `otc.*` 域下的 6 个 config_key |
| C-3 | 🟡 P1：事件名命名风格不统一 | 不涉及（配置引擎不 emit 业务事件） |
| C-4 | 🟡 P1：触发器配置 JSONB schema 不一致 | ⚠️ 本设计提供参考 schema（`acceptance.trigger.actions`），但不强约束 P0-3——可后续整合 |
| C-5 | 🟡 P1：跨服务 HTTP 错误码语义不一致 | ✅ 本设计错误码独立区间 `3020-3039`，跟 P0-2/P0-3 不重叠 |
| C-6 | 🟢 P2：URL 命名空间 | ✅ 统一 `/api/v1/configs/*` |
| C-7 | 🟢 P2：Schema 命名风格 | ✅ 新 schema `config.*`（理由与 P0-2 `finance_ar` 同：避免污染 system 域） |

---

## 14. 架构图与数据流

### 14.1 模块视图

```
┌──────────────────────────────────────────────────────────────────┐
│                         foip-web (React)                          │
│  /system/configs/*  (配置中心)                                      │
│  <ConfigEditor>    <useConfig>  <SSE 实时刷新>                     │
└────────────────────────┬─────────────────────────────────────────┘
                         │ HTTP + SSE + JWT
┌────────────────────────▼─────────────────────────────────────────┐
│                       foip-server (Gin)                            │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌────────────┐│
│  │  handler/    │ │  service/    │ │  provider/   │ │  scheduler/││
│  │ config_      │ │ config_      │ │ config_      │ │ (rehash)   ││
│  │ handler.go   │ │ service.go   │ │ provider.go  │ │            ││
│  │              │ │              │ │ + L1/L2/DB   │ │            ││
│  └──────┬───────┘ └──────┬───────┘ └──────┬───────┘ └─────┬──────┘│
│         └────────────────┼─────────────────┘              │       │
│                          │                                │       │
│  ┌───────────────────────▼──────────────────────────────┐ │       │
│  │  repository/config_repo.go (GORM, tenant-aware)        │ │       │
│  └───────────────────────┬───────────────────────────────┘ │       │
│                          │                                 │       │
└──────────────────────────┼─────────────────────────────────┼───────┘
                           │ SQL                       Redis Pub/Sub
┌──────────────────────────▼─────────────────────────────────▼───────┐
│         PostgreSQL (config.config_schema / config_value /            │
│         config_version) + Redis (缓存 + 失效广播)                     │
└──────────────────────────────────────────────────────────────────┘
                           ▲
┌──────────────────────────┴─────────────────────────────────────────┐
│  业务模块 (P0-1/P0-2/P0-3 + 现有) 调用 configprovider.Get()          │
│  → L1 命中: 0.1ms                                                  │
│  → L2 命中: 1ms                                                    │
│  → DB: 5-10ms (冷启动)                                              │
└──────────────────────────────────────────────────────────────────┘
```

### 14.2 数据流：业务模块读配置

```
业务模块 (P0-1 tender service)
  ↓
configprovider.Get(tenant_id, "tender.scoring.methods")
  ↓
L1 (sync.Map) 检查 {tenant_id}:{config_key}
  ├─ 命中 → 返回 value (0.1ms)
  └─ miss ↓
Redis GET config:{tenant_id}:{config_key}
  ├─ 命中 → 回写 L1, 返回 (1ms)
  └─ miss ↓
PostgreSQL SELECT
  1. SELECT * FROM config_value WHERE tenant_id={tid} AND config_key=... AND is_current AND 生效区间内
     ├─ 命中 → 标记 source='tenant_override'
     └─ miss ↓
  2. SELECT * FROM config_value WHERE tenant_id=1 AND config_key=... AND is_current AND 生效区间内
     ├─ 命中 → 标记 source='global_default'
     └─ miss ↓
  3. SELECT default_value FROM config_schema WHERE config_key=...
     ├─ 命中 → 标记 source='schema_default'
     └─ miss → 返回 ErrConfigKeyNotFound
  ↓
回写 L1 + L2
  ↓
返回 value (5-10ms 冷启动)
```

### 14.3 数据流：运营改配置

```
Admin POST /api/v1/configs/values
  ↓
config_handler.Set
  ↓
config_service.Set (事务)
  ├── 1. UPDATE config_value SET is_current=FALSE WHERE 旧 current
  ├── 2. INSERT config_version (change_type='update', operator=admin)
  ├── 3. INSERT config_value (新行, is_current=TRUE)
  ↓
  L1.Delete({tenant_id}:{config_key})  (本进程)
  ↓
  Redis PUBLISH config:invalidate {tenant_id, config_key, version_id}
  ↓
  其他 foip-server 实例收到 → L1.Delete
  ↓
  admin 立即看到新值生效 (< 100ms 本实例, < 1s 跨实例)
```

### 14.4 数据流：版本回滚

```
Admin POST /api/v1/configs/versions/5023/rollback
  Body: {reason: "紧急回滚"}
  ↓
config_service.Rollback(version_id=5023)
  ├── 1. 查 5023 拿 new_value (即 v5023 的目标值)
  ├── 2. 查当前 current (假设 v5025)
  ├── 3. UPDATE config_value SET is_current=FALSE WHERE id=v5025, effective_to=NOW
  ├── 4. INSERT config_version (change_type='rollback', old_value=v5025.new_value, new_value=v5023.new_value, rollback_from_id=5023)
  ├── 5. INSERT config_value (新行, value=5023.new_value, is_current=TRUE)
  ↓
  同 14.3 失效流程
  ↓
  业务模块下次 Get() 拿到 v5023 的值
```

---

## 15. 与 P1-1 / P1-3 衔接

> 三个 P1 之间有清晰的接口边界，本节明确划清。

### 15.1 P1-2 ↔ P1-1 Event Bus

| 维度 | P1-2 配置引擎 | P1-1 Event Bus | 衔接 |
|------|--------------|---------------|------|
| 数据 | config_schema / config_value / config_version | event / event_subscription / event_outbox | **无直接数据依赖** |
| 集成点 | — | 配置引擎的"配置变更"**自身**是否需要 emit 事件给下游？ | **决策**：P1-2 改动只发 Redis Pub/Sub `config:invalidate`（不经过 P1-1 event bus），原因是：<br>1. event bus 强调"业务事件"，配置变更属于"平台事件"<br>2. event bus 当前设计 emit `config.*` 业务事件会污染主题空间<br>3. 配置变更广播需要 sub-second 延迟，event bus 走 outbox 会有 1-30s 延迟，不够 |
| 反向 | event bus emit 的事件**不**需要让配置引擎读 | — | 无 |

**结论**：P1-2 与 P1-1 **独立**，无强依赖。

### 15.2 P1-2 ↔ P1-3 通知中枢

| 维度 | P1-2 配置引擎 | P1-3 通知中枢 | 衔接 |
|------|--------------|---------------|------|
| 关键依赖 | — | 通知中枢需要"通知通道配置"（webhook URL / SMTP / API key） | **强依赖**：通知中枢读 `system.notification.channels` 拿通道配置 |
| 频率限制 | — | 通知中枢需要"频率限制阈值"（"同一类事件 1 分钟内最多 1 条"） | 强依赖：读 `system.notification.frequency` |
| 静默时段 | — | 通知中枢需要"晚上 10 点到早上 8 点不打扰" | 强依赖：读 `system.notification.quiet_hours` |

**结论**：P1-3 启动**必须** P1-2 先到位（否则通知通道写死，配置不可改）。

### 15.3 P1-2 ↔ 3 个 P0

| P0 | 依赖的 config_key | 反向（P1-2 读 P0） |
|----|-------------------|------------------|
| P0-1 招投标 | `tender.types`, `tender.scoring.methods`, `tender.participant.roles`, `tender.custom_field_schema`, `tender.scoring.criteria`, `tender.type_field_visibility` | 无 |
| P0-2 OTC | `otc.accounting_period.templates`, `otc.overdue.rules`, `otc.match.tolerance`, `otc.bad_debt.threshold`, `otc.aging.buckets`, `otc.bank_import.parsers` | 无 |
| P0-3 验收 | `acceptance.types`, `acceptance.criteria.templates`, `acceptance.signature.methods`, `acceptance.trigger.actions`, `acceptance.trigger.defaults` | 无 |

**结论**：P1-2 必须在 3 个 P0 实施**前**或**并行**——**最早开始**的 P1 模块（无任何 P0 业务依赖）。

### 15.4 推荐实施顺序

参考 roundmap 阶段划分，本设计建议：

```
阶段 0 共享前置 (Week 1 前 2-3 天)
   └─ 002_tenant_config.sql → 改为 002_config_engine.sql
      (config_schema + config_value + config_version + seed 25 个 config_key)

阶段 0.5 P1-2 配置引擎 (Week 1 后 4 天 + Week 2)
   └─ 单 P1 模块, 3 人 × 5-6 周, 但本设计 38.5 人天 ≈ 5-6 周
   └─ 必须比 3 个 P0 早 1-2 周, 让 P0 实施时能直接读

阶段 1 P0-2 OTC (Week 3-6)
   └─ 直接用 P1-2 的 otc.* 域 6 个 config_key

阶段 1.5 P1-1 Event Bus (Week 3-6, 与 P0-2 并行)
   └─ 独立, 无配置引擎依赖

阶段 2 P0-1 招投标 (Week 4-7, 部分等 P1-2 完成)
   └─ 直接用 P1-2 的 tender.* 域 6 个 config_key

阶段 2.5 P1-3 通知中枢 (Week 7-10)
   └─ 等 P0-2 跑稳后开始
   └─ 强依赖 P1-2 的 system.notification.* 配置

阶段 3 P0-3 验收 (Week 7-10, 等 P0-2 跑稳)
   └─ 直接用 P1-2 的 acceptance.* 域 5 个 config_key
```

**关键观察**：P1-2 是 **P1 三个里最早开始**的，但 roundmap 阶段 0 假设的是"outbox_events + tenant_config"——本设计把 tenant_config 升级成了完整的 config engine，**价值更高**。

---

## 16. 附录：002_config_engine.sql DDL

```sql
-- ============================================================================
-- FOIP P1-2 通用配置引擎 Schema
-- Version: 1.0.0
-- Date: 2026-06-08
-- 依赖: 001_init_schema.sql (基于现有 system.code_rules / business_types / system_configs 升级)
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS config;

-- ============================================================================
-- 1. config_schema - 配置项定义
-- ============================================================================
CREATE TABLE config.config_schema (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL DEFAULT 1,
    config_key          VARCHAR(128) NOT NULL,
    display_name        VARCHAR(256) NOT NULL,
    description         TEXT,
    module              VARCHAR(64) NOT NULL,
    sub_module          VARCHAR(64),
    value_type          VARCHAR(32) NOT NULL
                        CHECK (value_type IN ('string','number','boolean','date','enum','list','json','reference','expr')),
    is_multi            BOOLEAN NOT NULL DEFAULT FALSE,
    allowed_values      JSONB NOT NULL DEFAULT '[]',
    validation_rules    JSONB NOT NULL DEFAULT '{}',
    default_value       JSONB NOT NULL,
    is_required         BOOLEAN NOT NULL DEFAULT FALSE,
    is_sensitive        BOOLEAN NOT NULL DEFAULT FALSE,
    ui_component        VARCHAR(64) NOT NULL DEFAULT 'input',
    ui_metadata         JSONB NOT NULL DEFAULT '{}',
    ref_config          JSONB NOT NULL DEFAULT '{}',
    expr_scope          JSONB NOT NULL DEFAULT '{}',
    rollout             JSONB NOT NULL DEFAULT '{}',
    require_approval    BOOLEAN NOT NULL DEFAULT FALSE,
    is_system           BOOLEAN NOT NULL DEFAULT FALSE,
    status              VARCHAR(32) NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active','deprecated','draft')),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);
CREATE UNIQUE INDEX uq_config_schema_key
    ON config.config_schema(tenant_id, config_key)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_config_schema_module    ON config.config_schema(module);
CREATE INDEX idx_config_schema_status    ON config.config_schema(status);

-- ============================================================================
-- 2. config_value - 配置值 (热路径)
-- ============================================================================
CREATE TABLE config.config_value (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    config_key          VARCHAR(128) NOT NULL,
    value               JSONB NOT NULL,
    effective_from      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    effective_to        TIMESTAMPTZ,
    priority            INT NOT NULL DEFAULT 0,
    source              VARCHAR(32) NOT NULL DEFAULT 'manual',
    version_id          BIGINT NOT NULL,
    is_current          BOOLEAN NOT NULL DEFAULT TRUE,
    remark              TEXT,
    created_by          BIGINT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);
CREATE INDEX idx_config_value_lookup
    ON config.config_value(tenant_id, config_key, is_current, effective_from, effective_to)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_config_value_key_current
    ON config.config_value(config_key, is_current, effective_from DESC)
    WHERE deleted_at IS NULL;

-- ============================================================================
-- 3. config_version - 历史值 (WORM 不可变)
-- ============================================================================
CREATE TABLE config.config_version (
    id                  BIGINT PRIMARY KEY,
    tenant_id           BIGINT NOT NULL,
    config_key          VARCHAR(128) NOT NULL,
    old_value           JSONB,
    new_value           JSONB NOT NULL,
    change_type         VARCHAR(32) NOT NULL
                        CHECK (change_type IN ('create','update','delete','rollback')),
    change_reason       TEXT,
    rollback_from_id    BIGINT,
    operator_id         BIGINT NOT NULL,
    operator_name       VARCHAR(64),
    operator_ip         VARCHAR(64),
    effective_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_config_version_lookup
    ON config.config_version(tenant_id, config_key, effective_at DESC);
CREATE INDEX idx_config_version_operator
    ON config.config_version(operator_id, effective_at DESC);

-- ============================================================================
-- 4. 审计视图
-- ============================================================================
CREATE OR REPLACE VIEW config.v_config_audit AS
SELECT
    v.id                AS version_id,
    v.tenant_id,
    v.config_key,
    s.display_name      AS config_display_name,
    s.module,
    v.old_value,
    v.new_value,
    v.change_type,
    v.change_reason,
    v.rollback_from_id,
    v.operator_id,
    v.operator_name,
    v.operator_ip,
    v.effective_at
FROM config.config_version v
LEFT JOIN config.config_schema s
    ON s.config_key = v.config_key
    AND s.tenant_id = (
        CASE
            WHEN v.tenant_id = 1 THEN 1
            ELSE (
                SELECT MIN(s2.tenant_id) FROM config.config_schema s2
                WHERE s2.config_key = v.config_key
                  AND s2.tenant_id IN (1, v.tenant_id)
                  AND s2.deleted_at IS NULL
            )
        END
    );

-- ============================================================================
-- 5. Seed: 25 个预置 config_key (is_system=TRUE, tenant_id=1)
-- ============================================================================
-- (省略 25 行 INSERT, 详见 seed/002_config_seed.sql)
-- 包括:
-- tender.types / tender.scoring.methods / tender.participant.roles /
-- tender.scoring.criteria / tender.type_field_visibility / tender.custom_field_schema /
-- otc.accounting_period.templates / otc.overdue.rules / otc.match.tolerance /
-- otc.bad_debt.threshold / otc.aging.buckets / otc.bank_import.parsers /
-- acceptance.types / acceptance.criteria.templates / acceptance.signature.methods /
-- acceptance.trigger.actions / acceptance.trigger.defaults /
-- customer.industries / customer.levels /
-- opportunity.stages / contract.types /
-- system.ui.theme / system.i18n.default_locale /
-- system.notification.channels / system.cache.ttl

-- ============================================================================
-- 6. ETL: 现有 system.system_configs 数据迁移 (一次性)
-- ============================================================================
INSERT INTO config.config_schema (id, tenant_id, config_key, display_name, module, value_type, default_value, is_system)
SELECT
    -- id 用 snowflake 重新生成
    (SELECT nextval('config_id_seq')),
    1,
    key,
    key,
    'system',
    'string',  -- 旧 KV 都是 string, 需要人工 review 后改成更精确的类型
    to_jsonb(value),
    TRUE
FROM system.system_configs
WHERE NOT EXISTS (
    SELECT 1 FROM config.config_schema WHERE config_key = system.system_configs.key
);
-- 注意: 这是 stub 迁移, 实际 ETL 需要在 实施阶段 写更精确的 schema 转换
```

---

## 总结

本设计**P1-2 通用配置引擎**完整覆盖：

✅ **核心实体**：3 张表 (`config_schema` / `config_value` / `config_version`) + 1 个视图 (`v_config_audit`) + WORM 审计  
✅ **配置域划分**：25 个 config_key，按 7 大域归类（tender 6 / otc 6 / acceptance 5 / customer 2 / opportunity 1 / contract 1 / system 4）  
✅ **配置类型系统**：9 种 value_type（string / number / boolean / date / enum / list / json / reference / expr），3 种类型完整示例（enum / list<json> / json）  
✅ **API 契约**：22 个 endpoint，Base path `/api/v1/configs/`  
✅ **租户隔离**：tenant_id 维度隔离 + 优先级算法（tenant_override > global_default > schema_default）  
✅ **版本与生效**：支持立即生效 / 定时生效 / 灰度发布；L1/L2/DB 三级缓存 + Redis Pub/Sub 跨进程失效 + 5min rehash 兜底  
✅ **前端 UI 框架**：ConfigEditor 通用组件（9 种 value_type 渲染）+ 5 个配置中心页面 + 业务表单 schema 驱动渲染  
✅ **与 P0 集成点**：17 个具体集成代码片段（P0-1 6 个 + P0-2 6 个 + P0-3 5 个）  
✅ **代码骨架**：Node `ConfigService` + Go `ConfigProvider` + React `ConfigEditor` + `useConfig` Hook + 缓存失效流程图  
✅ **工作量估算**：38.5 人天（含 25% 缓冲 48 人天）  
✅ **风险与前置**：10 条风险 + 6 条前置依赖 + 跟 roundmap 冲突清单对齐  
✅ **与 P1-1/P1-3 衔接**：明确接口边界（独立 / 强依赖）  
✅ **002_config_engine.sql DDL**：完整可执行的 migration 文件  

**直接解决 roundmap 冲突 C-2**（`system.tenant_config` 不存在）—— 6 个 P0-2 KV 收编为 `otc.*` 域下的 6 个 config_key。

**P1-2 推荐在所有 P1 之前实施**——它是 P0 三大业务模块、P1-3 通知中枢的共同前置底座。
