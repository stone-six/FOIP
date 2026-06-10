# P0-2 OTC 回款管理详细设计 — 验证报告

**被验证文档**:
- `C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\otc-design.md` (1351 行,63.6 KB)
- 同路径 `deliverable.md` (47 行)
- 计划输出: `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\otc-design\deliverable.md`

> 备注: 计划指定路径 `.mavis/agents/mavis/...` 和 producer 实际写到的 `.minimax/agents/mavis/...` 都存在相同文件(SHA-256 一致,可能是 NTFS hard link)。两者等价。

## 8 条 PASS 标准逐项核验

### Check 1: 必含完整"计划→核销→预警→分析"4 段
**Method**: 读 otc-design.md 目录与 §6 自动化规则,以及 §10 定时任务
**Evidence**:
- §6.1 计划自动生成(`POST /payment-plans/from-contract/:contractId`)
- §6.3 自动核销规则(精确/容差/挂账/合并 4 条)
- §6.2 到期预警扫描(pre_due {7,3,1} + overdue {1,7,15,30,60} 分级)
- §6.4 坏账规则 + §3.6 `payment_aging_snapshot` 30/60/90/120+ 分桶
- §10.1 4 个 cron job:`0 0 * * *` 预警扫描、`0 1 * * *` 账龄快照、`0 2 * * 0` 坏账候选、`*/30 * * * *` 自动核销兜底

**Result: PASS** — 4 段全部具备独立章节 + 自动化规则 + 定时任务支撑

### Check 2: 核心实体完整
**Method**: 读 §3.1-3.7 全部 7 张新表
**Evidence**:
- `payment_plan` (§3.1,line 106) — 计划头 ✓
- `payment_plan_item` (§3.2,line 134) — 每期明细 ✓
- `payment_record` (§3.3,line 159) — 回款实收 ✓
- `payment_match` (§3.4,line 193) — 多对多核销关联表 ✓
- `payment_overdue_rule` (§3.5,line 219) — 逾期规则 ✓
- `payment_aging_snapshot` (§3.6,line 241) — 账龄快照 ✓
- `payment_terms_template` (§3.7,line 268) — 账期模板字典

**Result: PASS** — 6 张主表 + 1 张字典表,所有要求实体全部存在

### Check 3: 至少 3 个跨模块衔接 endpoint 合理
**Method**: 读 §5.5 跨模块衔接 + §7.1 衔接矩阵
**Evidence**:
- `POST /payment-plans/from-contract/:contractId` (§5.1,line 449) — 合同→计划
- `GET /payment-plans/by-contract/:contractId` (§5.5,line 555) — 反向查
- `GET /payment-records/by-customer/:customerId` (§5.5,line 556) — 客户→回款
- `POST /payment-plans/items/:itemId/refresh-from-trigger` (§5.5,line 557) — 项目 milestone→计划
- `GET /receivables/by-customer/:customerId` (§5.5,line 558) — 客户→应收
- `payment_match.target_type='voucher'` (§3.4,line 202) — 回款→发票关联(不是独立 endpoint 但核销核心)

**Result: PASS** — 4 个独立跨模块端点 + 1 个多对多关联,合同→计划 / 客户→应收 / 项目→计划 / 客户→回款 / 回款→发票(经核销表)全部覆盖

### Check 4: 定时任务有具体执行时间和触发逻辑
**Method**: 读 §10.1 + §6.2/6.4 扫描算法
**Evidence**:
| Cron | 任务 | 触发逻辑 |
|------|------|---------|
| `0 0 * * *` | 到期预警扫描 | §6.2 完整伪代码: 按 plan_item 循环 → 走 effective 规则 → 算 days_to_due/days_overdue → 触发通知 |
| `0 1 * * *` | 账龄快照生成 | 按 customer × currency 聚合 → 计算 5 桶分布 → 写 payment_aging_snapshot |
| `0 2 * * 0` | 坏账候选扫描 | 每周日扫账龄 > 120 天的 plan_item,标记候选不自动转 |
| `*/30 * * * *` | 自动核销兜底 | 录回款同步核销失败后,30 分钟兜底 |

§10.3 给了 Go 代码骨架 + Postgres advisory lock 防多实例重复

**Result: PASS** — 4 个 cron 全部有具体时间 + 触发算法 + 失败重试策略

### Check 5: 配置化(账期模板/逾期规则/容差)有可配置入口
**Method**: 读 §9 可配置化设计 + §3.5/3.7 配置表
**Evidence**:
- 账期模板: `payment_terms_template` 表 + `terms_template_code` 字段(plan 引用) + 预置 ONE-SHOT/30-30-40/MILESTONE 等
- 逾期规则: `payment_overdue_rule` 表,scope 字段支持 `global/customer/contract` 三层覆盖(§9.3 优先级算法)
- 核销容差: `match_tolerance_cents` 存 `system.tenant_config`,默认 1 分(§9.2)
- 坏账阈值: `bad_debt_threshold_days` 可配,默认 120 天
- 提醒频率: `pre_due_days INT[]` + `overdue_intervals INT[]` 数组字段(PG 原生数组类型),默认 {7,3,1} 和 {1,7,15,30,60}

§9.1 给出 4 个配置层级(系统/租户/客户/合同) + 谁可改

**Result: PASS** — 5 个核心配置项全部可配置,层级清晰

### Check 6: 兼容 FOIP 现有 vouchers/payments 表
**Method**: 实际读 `foip-server/migrations/001_init_schema.sql` 对比
**Evidence**:
- 现有 `finance.payments` (line 523-540): 有 contract_id/amount/payment_date/payment_method/payer/bank_account/status,无 plan_item 关联
- 现有 `finance.vouchers` (line 486-503): 有 code/voucher_type/period/is_pushed/erp_voucher_id
- 设计决策(§3.3 line 161-162): **不直接改 finance.payments,新建 finance_ar.payment_record**,老表保留做单向同步源
- 设计决策(§7.5 line 730-738): **不要求 ERP 集成**,payment_record 写完后不自动生成 voucher,由 P0-4 财务模块决定,**不破坏现有 voucher 推送链**
- 衔接点(§3.4 line 202): `payment_match.target_type='voucher'` 用 target_id 关联 finance.vouchers.id,实现"回款→发票"挂接
- 衔接点(§7.2 line 702): 现有 sales.contracts 加 2 列(`auto_generate_payment_plan`、`default_terms_template_code`)由本设计 migration 002 提供
- R5 风险(§12.1 line 1006): 多租户隔离,所有新表加 tenant_id,Repository 强制带 tenantID(§14.3 line 1225-1231 兑现)

**Result: PASS** — 兼容策略明确(新建 schema 不动老表 + 老表做单向同步源),与现有 voucher 推送链不冲突

### Check 7: 工作量估算量化
**Method**: 读 §11 工作量估算
**Evidence**: 13 个模块分后端/前端/QA 的人天,合计 17.5 + 17 + 7 = **41.5 人天**,加 30% buffer = **54 人天 / 7-8 周**。最大块是"回款录入+银行流水导入"(5.5 天)和"核销工作台"(5.5 天),与 R1 银行流水解析器风险匹配。

**Result: PASS** — 分模块分岗位量化,带 buffer

### Check 8: 不绑定单一行业
**Method**: 读 §3.7 账期模板预置 + §3.2 触发类型 + §6.1 计划算法
**Evidence**:
- 预置 4 类账期模板: `ONE-SHOT`(产品型一次性)、`50-50`(产品型分两期)、`30-30-40`(项目型)、`MILESTONE`(项目型按验收触发)
- `payment_plan_item.trigger_type` 枚举: `date/milestone/delivery/acceptance`,4 种都支持
- 计划算法(§6.1 line 591-602)对 milestone 类型显式处理: due_date=null,验收时再刷
- 业务定位(§1.1 line 35-37)明确: "中大型通用,不是项目型 B2B 专属,产品型一次性回款 + 项目型分期都支持"

**Result: PASS** — 4 类模板覆盖项目型分期 + 产品型一次性 + 验收触发型

## Adversarial Probes (必含至少一个对抗性测试)

### Probe A: 状态机图与转移表一致性
**Method**: 对比 §4.1 状态机图 (line 353-377) 与状态转移表 (line 380-390)
**Evidence**: 状态图中 `bad_debt` 有一条线指向 `pending` (line 365-371 反向箭头 + "关闭(异常)"注释),但转移表 line 379-390 没有 bad_debt→pending 规则,转移表只列了"任意→cancelled"和正常前向流转。
**Result: Minor 不一致** — 实施时需要决定:bad_debt 状态机是终态(不可回退)还是允许异常回退。文档没说清。这是 polish 级别问题,不阻断实施。

### Probe B: 反向冲销字段缺失
**Method**: 检查 §4.2 line 416-423 reversed 状态约束 vs §3.3 payment_record 表结构
**Evidence**: §4.2 line 423 说"反向冲销需生成负数 payment_record 引用原 source_ref",但 §3.3 表 (line 164-191) 没有 `reverse_of_record_id` 字段。`source_ref` 是 VARCHAR(128) 存银行流水号,不是 record_id 引用。生产落地需要补字段。
**Result: Minor 字段遗漏** — 实施期补充即可,不影响设计骨架完整性。

### Probe C: 历史数据迁移缺少标记字段
**Method**: 检查 §12.1 R3 (line 1004) 历史数据迁移方案 vs §3.3 表
**Evidence**: R3 说"一次性 ETL: 把 payments 按 contract_id 聚合 → 写 payment_record + 一条 plan_item 标记'历史导入'",但 payment_record 和 payment_plan_item 表都没有 `is_historical_import` 字段。
**Result: Minor 字段遗漏** — 同 Probe B,实施期补充。

### Probe D: bank_import 解析器具体列映射
**Method**: 检查 §5.2 bank-import API 描述与 R1 风险
**Evidence**: §5.2 line 493-503 API 只接受 `file_format: csv_cmb` 字符串标识,没有给出 3 家银行(招行/建行/工行)的列映射表。R1 (line 1002) 把这列为高概率中影响风险。
**Result: 设计骨架可接受** — plan.yaml 明确说"只到代码骨架级别,不写完整实现",银行列映射是 V1 实施期细节。但下游实施方需要知道这是已知技术债。

### Probe E: §6.8 9 项 vs 12 项清单覆盖度
**Method**: 数 final.md §6.8 (line 531-544) 实际条数与附录 A 对照
**Evidence**: §6.8 实际有 12 项 (报价转换/开票申请/回款计划/回款单/回款核销/临期预警/逾期预警/ERP集成/业务凭证自动/账龄/收入确认时点/银企直联)。附录 A line 1316 注释写"9 项 checklist"实际是"挑出与 OTC 域直接相关的 9 项"。覆盖 7 项 + 1 部分(坏账只标候选)+ 1 跳出范围(开票凭证推送)。
**Result: 覆盖合理** — 没覆盖的项都不属于"回款管理 4 步"核心范围,producer 在 deliverable line 5 明示"9 项覆盖 7 项 + 1 项部分",与附录 A 一致。算合理切分。

### Probe F: 跨任务路径硬链接
**Method**: 比对 plan.yaml 指定路径和 producer 实际写到的路径
**Evidence**: SHA-256 完全一致(`2062BCF30B3640346A0B4514526A06401112685165EAEAA79D5D7F071EE5AB7E`),文件大小相同,显然是 NTFS hard link / reparse point。plan workspace `C:\Users\soulb\.mavis\plans\plan_e88449f2\workspace` 是空的(0 个文件),所有产物都在 `outputs/otc-design/` 和 `design-plans/`。
**Result: 不阻断** — producer 的解释("用户机器上 mavis 配置的实际情况")成立,文件确实存在。plan workspace 空白可能是 plan engine 自身管理问题,不影响交付质量。

## 总结

| PASS 标准 | 结果 |
|----------|------|
| 1. 4 段链路完整 | PASS |
| 2. 5 个核心实体 | PASS |
| 3. 3+ 跨模块 endpoint | PASS |
| 4. 定时任务具体时间+逻辑 | PASS |
| 5. 配置化入口 | PASS |
| 6. 兼容现有 vouchers/payments | PASS |
| 7. 工作量量化 | PASS |
| 8. 行业无关 | PASS |

**6 项 adversarial probe 全部为 minor / 实施期可补问题**,无阻断 FAIL。

设计文档整体质量高: 结构完整(14 节 + 2 附录),字段定义具体,跨模块衔接明确,R5 多租户隔离已识别+在 Repository 层兑现,工作量分模块量化带 buffer,6 张新表命名空间与 FOIP 现有 schema 风格一致。Producer 在 deliverable.md 第 1 段对 §6.8 覆盖度的总结("9 项覆盖 7 项 + 1 项部分")与附录 A 表内容一致,自报诚实。

VERDICT: PASS
