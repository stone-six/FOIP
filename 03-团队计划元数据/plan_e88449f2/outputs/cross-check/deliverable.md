# 3 个 P0 设计 cross-check + 综合补漏路线图 — 交付摘要

## 1. Summary

基于 3 个 P0 详细设计(bidding-design.md 32d / otc-design.md 41.5d / acceptance-design.md 47d) + 调研报告反直觉点 + FOIP 现有 schema (`001_init_schema.sql` + `FOIP-ARCHITECTURE.md` §7),产出一份 **42KB 综合路线图**(`roundmap.md`),包含 7 节核心内容:13 条跨 P0/跨模块接口对齐矩阵、7 处冲突清单(2 P0 + 3 P1 + 2 P2)、4 个组合场景适配、3 档路线图(P0 已做 / P1 强建议 / P2 可选)、6.5 人 × 12 周实施顺序、总工作量 195.5 人天、风险与回退方案。

## 2. Changed files

- `C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\roundmap.md` — **主交付物**(42KB,9 节内容 + 2 附录)
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\cross-check\roundmap.md` — 同上(plan 引擎要求的交付路径)
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\cross-check\deliverable.md` — 本文件
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\board.md` — 进度板更新(2 条)

## 3. 100 字摘要

路线图覆盖 13 条跨 P0 接口矩阵(11 OK + 2 松散)、7 处冲突(2 阻塞 P0 + 3 P1 + 2 P2)、4 个组合场景(项目型全流程✅/产品型✅/服务型分阶段⚠️/客户取消⚠️)、3 档路线图(P0 124.5d + P1 28d + P2 80-180d)、**实施顺序 P0-2 → P0-1 → P0-3**、**6.5 人 × 12 周**,**只做 1 个 P0 选 P0-2 OTC**。

## 4. 实施顺序结论(关键)

| 顺序 | 模块 | 时长 | 依赖 |
|------|------|------|------|
| **阶段 0** | 共享前置(`outbox_events` + `tenant_config` + 合同扩展列) | 0.5 周(3 人天) | — |
| **P0-2 OTC** | 6 张表 + 4 个 cron + 银行流水 + 核销 | 3-4 周 | 阶段 0 |
| **P0-1 招投标**(与 P0-2 并行) | 8 张表 + 11 态状态机 + 跨模块衔接 | 3-4 周 | 阶段 0 |
| **P0-3 验收** | 6 张表 + outbox handler + 公开签署 | 3-4 周 | **强依赖 P0-2** |
| 联调 | 跑通 4 个场景 + E2E | 2 周 | 3 个 P0 都上线 |
| P1 衔接 | EventBus + Scheduler + JSONB 引擎 + 状态机引擎 + 跨服务 client + 取消级联 | 4 周 | P0 上线后 |

**总预算**:**195.5 人天 / 6.5 人 × 12 周(标准排期)/ 14-16 周(保守)**

## 5. 3 个 P0 关键差异 / 卡点(摘要)

| 项 | 结论 |
|----|------|
| 跨服务接口兼容性 | ✅ OK(P0-3 v2 已修复 v1 不兼容问题) |
| 共享前置缺失 | ⛔ `system.outbox_events` 和 `system.tenant_config` 表在 FOIP 现有 schema 中**不存在**,3 个 P0 都引用,**必须**本轮首个 PR 补 |
| 事件命名风格 | 🟡 P0-1 / P0-3 一致(点号式),P0-2 几乎没有事件设计 → P1 补 |
| 触发器配置 JSONB | 🟡 只有 P0-3 有,P1 抽通用 schema |
| HTTP 错误码语义 | 🟡 P0-2 / P0-3 用 4xxxx,与 FOIP 现有 2xxxx 风格不一致 → P1 统一 |
| 场景 1(项目型全流程) | ✅ 走得通 |
| 场景 2(产品型一次性) | ✅ 走得通 |
| 场景 3(服务型分阶段) | ⚠️ 验收金额取数 / 分摊规则需 P0-2 / P0-3 实施时定 |
| 场景 4(客户取消) | ⚠️ 合同取消级联 plan + acceptance 需 P1-6 补 |

## 6. Notes for verifier

- 文档完整覆盖任务要求的 7 项产出:接口矩阵(13 条)、冲突清单(7 处)、组合场景(4 个)、综合路线图(P0/P1/P2)、实施顺序、工作量估算、风险回退
- 调研报告反直觉点覆盖:① 招投标主流 CRM 不原生 → P0-1 解决;② 立项 3 触发源只覆盖 2 → P0-1 解决;③ 验收归口要独立 → P0-3 解决;④ OTC 4 步多数 CRM 缺 → P0-2 解决;⑦ 中标→立项 → P0-1 解决;⑪ 销售行为数据化 → P2-9
- FOIP 现有 schema 实地验证:`outbox_events` / `tenant_config` 不存在、`audit_logs` 有 WORM 触发器、`payments` 无 voucher_id(支持 P0-2 新建 payment_record 决策)
- 7 个 P1 项的优先级排了:P1-1 EventBus + P1-2 Scheduler 是 P0-2 上线后**立刻**要的;P1-3 JSONB 引擎 / P1-5 状态机引擎是中期投资;P1-6 合同取消级联是场景 4 强需求
- "只做 1 个 P0" 最小方案给了明确推荐 + 理由(P0-2 OTC)
- 8 个决策点(D1-D8)写在附录,可直接被后续 sprint 引用
- 实施 Checklist(§9)直接可撕给 PMO 做排期

---

**完成时间**: 2026-06-08 15:55 (Asia/Shanghai)
**设计者**: architect-dev
**版本**: V1.0
**主交付物路径**: `C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\roundmap.md`
