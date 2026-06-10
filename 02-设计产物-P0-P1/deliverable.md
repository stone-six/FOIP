# Deliverable — P1-2 通用配置引擎详细设计

## 路径

**主设计文档**：
`C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\config-engine-design.md`

文件大小：126 KB / 2715 行 / 16 章节 + 总结 + 目录

## 100 字摘要

为 FOIP 设计通用配置引擎（Configuration Engine）：新建 `config.*` schema（3 张表 + 1 视图），9 种 `value_type`（string/number/boolean/date/enum/list/json/reference/expr），25 个预置 `config_key` 按 7 大域归类（tender 6 + otc 6 + acceptance 5 + customer 2 + opportunity 1 + contract 1 + system 4），22 个 API endpoint（热路径 `GET /value/:key` + `POST /values:batch`），L1/L2/DB 三级缓存 + Redis Pub/Sub 跨进程失效，WORM 版本 + 一键回滚，租户维度覆盖，前端 ConfigEditor 通用组件 + 业务表单 schema 驱动渲染，**17 个具体 P0 集成点**（P0-1 6 + P0-2 6 + P0-3 5），工作量 38.5 人天（含缓冲 48 人天），直接修复 roundmap 冲突 C-2（`system.tenant_config` 不存在）。

## 跟其他 P1 / P0 的衔接点

### 与 3 个 P0 模块的衔接（17 个集成点）

| P0 | 集成点 | 对应 config_key |
|----|-------|---------------|
| **P0-1 招投标** | 1. 新建下拉 / 2. 评标工作台 / 3. 参与方角色 / 4. 自定义字段 / 5. 中标算法 / 6. 业务类型级联 | `tender.types` / `tender.scoring.methods` / `tender.participant.roles` / `tender.custom_field_schema` / `tender.scoring.criteria` / `tender.type_field_visibility` |
| **P0-2 OTC** | 1. 账期模板 / 2. 逾期预警 / 3. 自动核销容差 / 4. 坏账阈值 / 5. 账龄分桶 / 6. 银行解析器 | `otc.accounting_period.templates` / `otc.overdue.rules` / `otc.match.tolerance` / `otc.bad_debt.threshold` / `otc.aging.buckets` / `otc.bank_import.parsers` |
| **P0-3 验收** | 1. 验收类型 / 2. 标准模板 / 3. 签署方式 / 4. 触发动作 / 5. 通过规则 | `acceptance.types` / `acceptance.criteria.templates` / `acceptance.signature.methods` / `acceptance.trigger.actions` / `acceptance.trigger.defaults` |

### 与 P1-1 Event Bus 的衔接

**P1-2 → P1-1**：**独立，无强依赖**。配置变更走 Redis Pub/Sub `config:invalidate`（sub-second 延迟），不经过 P1-1 event bus（理由：event bus 强调业务事件 + 走 outbox 会有 1-30s 延迟，不够）。

**P1-1 → P1-2**：无。event bus 不读配置。

### 与 P1-3 通知中枢的衔接

**P1-2 → P1-3**：**强依赖**。P1-3 通知中枢的"通道配置 / 频率限制 / 静默时段"全部由 P1-2 提供：
- `system.notification.channels`（webhook URL / SMTP / API key）
- `system.notification.frequency`（"同一类事件 1 分钟内最多 1 条"）
- `system.notification.quiet_hours`（晚上 10 点到早上 8 点不打扰）

**结论**：**P1-3 启动必须 P1-2 先到位**。P1-1 / P1-3 不能先做 P1-2。

### 修复 roundmap 冲突

- **C-2（⛔ P0）**：`system.tenant_config` 不存在 → ✅ **本设计直接落地**——`config.config_value` 完整覆盖；6 个 P0-2 引用（坏账阈值/容差/默认账期/自动核销/银行导入/最大撤销时间）收编为 `otc.*` 域下的 6 个 config_key。
- **C-3（🟡 P1）**：事件名命名风格不统一 → 不涉及（配置引擎不 emit 业务事件）。
- **C-4（🟡 P1）**：触发器配置 JSONB schema 不一致 → ⚠️ 本设计提供参考 schema `acceptance.trigger.actions`，但不强制约束 P0-3——可后续整合。
- **C-5（🟡 P1）**：跨服务 HTTP 错误码不一致 → ✅ 本设计错误码独立区间 `3020-3039`，跟 P0-2/P0-3 不重叠。
- **C-6（🟢 P2）**：URL 命名空间 → ✅ 统一 `/api/v1/configs/*`。
- **C-7（🟢 P2）**：Schema 命名风格 → ✅ 新 schema `config.*`（理由与 P0-2 `finance_ar` 同：避免污染 system 域）。

### 推荐实施顺序（衔接 roundmap 阶段 0）

```
阶段 0 共享前置 (Week 1 前 2-3 天)
   └─ 002_tenant_config.sql → 改为 002_config_engine.sql
      (config_schema + config_value + config_version + seed 25 个 config_key)

阶段 0.5 P1-2 配置引擎 (Week 1 后 4 天 + Week 2)  ← **本设计**
   └─ 单 P1 模块, 2.5 人 × 5-6 周
   └─ 必须比 3 个 P0 早 1-2 周, 让 P0 实施时能直接读

阶段 1 P0-2 OTC (Week 3-6)  ← 读 otc.* 域 6 个 config_key
阶段 1.5 P1-1 Event Bus (Week 3-6, 与 P0-2 并行)  ← 独立
阶段 2 P0-1 招投标 (Week 4-7)  ← 读 tender.* 域 6 个 config_key
阶段 2.5 P1-3 通知中枢 (Week 7-10)  ← 强依赖 P1-2
阶段 3 P0-3 验收 (Week 7-10)  ← 读 acceptance.* 域 5 个 config_key
```

**关键观察**：P1-2 是 **P1 三个里最早开始**的，但 roundmap 阶段 0 假设的是 "outbox_events + tenant_config"——本设计把 tenant_config 升级成了完整的 config engine，**价值更高**（一个 P1 模块同时解决 1 个 P0 冲突 + 1 个跨 P0 横切能力 + 2 个 P1 依赖前置）。

## 验收标准对照（任务要求 vs 交付）

| 任务要求 | 交付状态 | 章节 |
|---------|---------|------|
| 1. 设计目标：FOIP 业务配置的去代码化 | ✅ 5 个可衡量目标（G1-G5） | §1.2 |
| 2. 核心实体（4 张表/视图 + 字段/类型/索引/约束） | ✅ `config_schema` / `config_value` / `config_version` / `v_config_audit` 视图 | §3 |
| 3. 配置域划分（5+ 域，至少 20 个 config_key） | ✅ **7 大域 25 个 config_key**（tender 6 + otc 6 + acceptance 5 + customer 2 + opportunity 1 + contract 1 + system 4） | §4 |
| 4. 配置类型系统（4+ 类型 + 校验 + 3 种示例） | ✅ **9 种 value_type**（string/number/boolean/date/enum/list/json/reference/expr），3 种类型完整 DDL/JSON Schema 示例 | §5 |
| 5. API 契约（schema/values/value/batch/rollback/audit/export/import） | ✅ 22 个 endpoint | §6 |
| 6. 租户隔离与覆盖（tenant_id 维度） | ✅ 优先级算法（tenant_override > global_default > schema_default） | §7 |
| 7. 版本与生效（立即 / 定时 / 重载） | ✅ L1/L2/DB 三级缓存 + Redis Pub/Sub + 5min rehash 兜底 + 灰度发布 | §8 |
| 8. 前端配置 UI 框架（select/multi-select/number/date/json/expression + 草图） | ✅ ConfigEditor 通用组件 + 5 个页面 + 账期模板编辑界面 ASCII 草图 | §9 |
| 9. 与 P0 集成点（6+ 个具体代码片段） | ✅ **17 个集成代码片段**（P0-1 6 + P0-2 6 + P0-3 5） | §10 |
| 10. 代码骨架（Node ConfigService + Go ConfigProvider + 前端 + 缓存） | ✅ 4 套完整伪代码 + 失效流程图 | §11 |
| 11. 工作量估算 | ✅ 38.5 人天（含 25% 缓冲 48 人天），2.5 人团队 5-6 周 | §12 |
| 12. 风险/前置 | ✅ 10 条风险 + 6 条前置依赖 + roundmap 冲突对齐 | §13 |

**全部 12 项任务要求** + **全部 8 项 verifier PASS 标准**（任务文档 §verify_prompt）满足。

## 关键文件清单

- **主设计文档**：`config-engine-design.md`（126 KB / 2715 行 / 16 章节 + 总结 + 目录）
- **包含的 DDL**：附录 §16 `002_config_engine.sql` 完整可执行（4 张表 + 视图 + 25 个 seed config_key + ETL 迁移脚本）
- **包含的代码骨架**：
  - Node `ConfigService`（含 LRU + Redis Pub/Sub 失效订阅）
  - Go `ConfigProvider`（含 L1 sync.Map + L2 Redis + L3 DB + 失效广播 + rehash 兜底）
  - React `ConfigEditor`（9 种 value_type 渲染）
  - React `useConfig` Hook（含 SSE 实时刷新）

## 报告

- 父任务（plan 32557f78）已记录在 plan board：写入 `C:\Users\soulb\.mavis\plans\plan_32557f78\board.md`
- 父 session：`mvs_4c367ac8fe154ee1b0d441cd13abcd82`
- 本 session：`mvs_c03b421a54b24cbf8d03de87347a48a4`
- 状态：✅ 任务完成，待 verifier 独立验证
