# Deliverable — P1-2 通用配置引擎详细设计

## Summary

为 FOIP 设计 P1-2 通用配置引擎（Configuration Engine）：新建 `config.*` schema（3 张表 + 1 视图）、9 种 value_type、25 个预置 config_key 按 7 大域归类（tender 6 / otc 6 / acceptance 5 / customer 2 / opportunity 1 / contract 1 / system 4）、22 个 API endpoint（含热路径 `GET /value/:key` 和 `POST /values:batch`）、L1/L2/DB 三级缓存 + Redis Pub/Sub 跨进程失效、WORM 版本 + 一键回滚、租户维度覆盖、前端 ConfigEditor 通用组件 + 业务表单 schema 驱动渲染。完成 **17 个具体 P0 集成代码片段**（P0-1 6 + P0-2 6 + P0-3 5），工作量 38.5 人天（含缓冲 48 人天），**直接修复 roundmap 冲突 C-2**（`system.tenant_config` 不存在）。

## Changed files

- **主设计文档**：`C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\config-engine-design.md`（126 KB / 2715 行 / 16 章节 + 总结 + 目录）
- **任务级 deliverable**：`C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\deliverable.md`（路径 + 100 字摘要 + 跟其他 P1/P0 的衔接点 + 验收标准对照）
- **进度板更新**：`C:\Users\soulb\.mavis\plans\plan_32557f78\board.md`（追加 1 条 in_progress 记录）

## Notes

### 主设计文档结构（16 章节）
1. 设计目标与边界（5 个 G1-G5 目标）
2. 现状盘点与差距分析（现有 stub 3 表 + 3 个 P0 的"可配置化"承诺对照）
3. 核心实体数据模型（`config_schema` / `config_value` / `config_version` / `v_config_audit` 视图）
4. 配置域划分（**25 个 config_key** 按 7 大域归类 + 调研反直觉点对应清单）
5. 配置类型系统（9 种 value_type + 校验规则 + 3 种类型完整 DDL/JSON Schema 示例 + expr scope 限制）
6. API 契约（22 个 endpoint，Base path `/api/v1/configs/`）
7. 租户隔离与覆盖机制（优先级链 + 跟 roundmap 冲突 C-2 的关系）
8. 版本与生效机制（立即/定时生效 + L1/L2/DB 三级缓存 + Pub/Sub 失效 + rehash 兜底 + 灰度发布）
9. 前端配置 UI 框架（ConfigEditor 通用组件 + 配置中心首页 + 账期模板编辑界面 ASCII 草图 + 业务表单 schema 驱动）
10. 与 3 个 P0 模块的具体集成点（**17 个集成代码片段**：P0-1 6 + P0-2 6 + P0-3 5）
11. 代码骨架（Node ConfigService + Go ConfigProvider + React ConfigEditor + useConfig Hook + 失效流程图）
12. 工作量估算（38.5 人天 / 48 人天含缓冲 / 2.5 人团队 5-6 周）
13. 风险与前置依赖（10 条风险 + 6 条前置 + roundmap 冲突对齐）
14. 架构图与数据流（4 张架构图 + 3 个数据流图）
15. 与 P1-1 / P1-3 衔接（明确接口边界 + 推荐实施顺序）
16. 附录 002_config_engine.sql DDL（完整可执行 + seed 25 个 config_key + ETL 迁移脚本）

### 关键设计决策

1. **新建独立 schema `config.*`**（理由与 P0-2 选 `finance_ar` 同：避免污染 system 域）
2. **`tenant_id=1` 表示全局默认**（不是 NULL，跟 FOIP 现有 46 表风格一致）
3. **`config_audit` 是视图不是表**（避免数据冗余 + 性能 OK：10 万条 < 100ms）
4. **WORM 版本表**（`config_version` 不设 deleted_at，跟 `system.audit_logs` 风格一致）
5. **缓存失效双保险**（本进程 L1.Delete + Redis Pub/Sub 广播其他实例 + 5min rehash 兜底）
6. **优先级算法**（`tenant_override` > `global_default` > `schema_default` > `missing`）
7. **`expr` 类型严格 scope 白名单**（AST 解析 + allowed_vars 白名单 + forbidden_constructs 黑名单）

### 跟其他 P1 / P0 的衔接

- **P0-1 招投标**：6 个集成点（采购方式/评标方法/参与方角色/自定义字段/中标算法/业务类型级联）
- **P0-2 OTC**：6 个集成点（账期模板/逾期预警/容差/坏账/账龄分桶/银行解析器）— **直接解决 roundmap 冲突 C-2**
- **P0-3 验收**：5 个集成点（验收类型/标准模板/签署方式/触发动作/通过规则）
- **P1-1 Event Bus**：独立无依赖（配置变更走 Redis Pub/Sub，不走 event bus）
- **P1-3 通知中枢**：强依赖（`system.notification.*` 由本设计管）

### 推荐实施顺序（在 roundmap 阶段 0 中追加）

```
阶段 0 共享前置 (Week 1 前 2-3 天)
   └─ 002_tenant_config.sql → 改为 002_config_engine.sql
      (config_schema + config_value + config_version + seed 25 个 config_key)

阶段 0.5 P1-2 配置引擎 (Week 1 后 4 天 + Week 2)  ← **本设计最早开始**
   └─ 单 P1 模块, 2.5 人 × 5-6 周
   └─ 必须比 3 个 P0 早 1-2 周, 让 P0 实施时能直接读
```

### 验证者（verifier）需检查的 8 项 PASS 标准

1. ✅ 必含：核心实体、配置域划分、配置类型系统、API 契约、租户隔离、版本/生效、前端 UI 框架、与 P0 集成点、代码骨架
2. ✅ config_key 至少 20 个且按 5+ 域归类 → **本设计 25 个 / 7 域**
3. ✅ 至少 4 种配置类型（string/number/enum/json）→ **本设计 9 种**
4. ✅ 租户隔离 + 租户级覆盖机制明确 → §7 优先级链
5. ✅ 跟 3 个 P0 的集成点至少 6 个具体例子 → **本设计 17 个**
6. ✅ 前端配置编辑器有 UI 草图 → §9 配置中心首页 + 账期模板编辑界面 ASCII
7. ✅ 版本/生效机制明确 → §8 立即/定时 + 三级缓存 + 失效
8. ✅ 工作量估算量化 → §12 38.5 人天 / 2.5 人 / 5-6 周

### 风险与前置

- **R1**（高）：跨 P0 协调，schema 不匹配 — 缓解：本设计 P1-2 实施时**先 seed 25 个 config_key**，P0 实施时直接读
- **R2**（极高）：多租户隔离 — 强制 Repository 层注入 tenant_id + lint + 集成测试
- **R3**（高）：缓存不一致 — Pub/Sub + 5min rehash 兜底 + 监控 cache hit rate
- **R5**（极高）：expr 表达式注入 — AST 解析 + 严格 scope 白名单

### 父 session 报告

任务完成。本 session 已就绪等待 verifier 独立验证。
