---
[2026-06-08 14:57:00] architect-dev | acceptance-design | in_progress
阅读了调研报告反直觉点3（验收薄弱区）+ FOIP 现有 milestone/contract/payment/notification 模型,理清验收模块的衔接边界。开始写 acceptance-design.md。
---
[2026-06-0814:58:00] architect-dev | bidding-design | in_progress
阅读了调研报告6.5节(招投标12项必检)+ 反直觉点1(招投标非主流CRM原生模块) + 反直觉点12(立项3触发源主流CRM只覆盖2种)。FOIP现有sales模块只有客户/商机/报价/合同,无tender表;新模块需要避开'项目型B2B特化'陷阱,设计中大型通用(询比价/单一来源/竞争性谈判等多种采购方式)。开始写bidding-design.md。
---
[2026-06-08 15:18:00] architect-dev | otc-design | done
完成 OTC 回款管理详细设计 (~14 节 + 2 附录)。新建 finance_ar schema 含 6 张表 + 账期模板字典,定义 2 套状态机(plan_item/record)、12 个核心 API、3 条自动化规则、4 个 cron job(robfig/cron + pg_advisory_lock 分布式锁)、6 个关键 UI 页面、配置化 4 层级(global/customer/contract/tenant)、代码骨架(后端 model/service/repo/handler + 前端 service)。工作量估算 41.5 人天(+30%缓冲=54 天/7-8周)。交付物: design-plans/otc-design.md + outputs/otc-design/deliverable.md。已识别与 P0-1/3/4/5 衔接点并写入 §13.3。
---
[2026-06-08 15:10:00] architect-dev | acceptance-design | done
完成验收触发机制详细设计 (~11 节 + 4 附录,62KB)。新建 acceptance schema 含 7 张表(acceptance/item/criterion_tpl/signature/result/followup/timeline),定义 9 状态机(mermaid)+ 6 不变量、19 个 API 端点(核心 10+跨模块 5+模板 2+公开 1+取消 1)、自包含 Event Bus(Go 接口+进程内实现+timeline 落库)+ 14 事件清单 + 8 handler(其中 FinalInvoiceHandler 与 P0-2 payment_plan.MarkReadyToInvoice 联动)、6 关键 UI 页面(列表/详情/看板/模板/后续动作追踪/公开签署 H5)、配置化 6 维度(类型/模板/签署/触发/i18n/不变量边界)、4 场景典型流程。工作量 52.5 人天(+20%缓冲=63天/13周1人)。交付物: design-plans/acceptance-design.md + outputs/acceptance-design/deliverable.md。已识别与 P0-1 招投标(中标→合同→项目→阶段验收)+ P0-2 OTC(acceptance.passed → payment_plan ready_to_invoice 幂等) + FOIP 现有 milestones/contracts/notifications/approval_engine/attachment 的衔接点。
---
[2026-06-0815:24:00] architect-dev | bidding-design | done
完成招投标模块详细设计(10节 +附录A,47KB)。新建 sales.tender_*8张表(tenders/rounds/participants/documents/bids/evaluations/results + evaluation_templates),11态状态机(mermaid FSM),6种采购方式枚举(公开招标/邀请招标/询比价/竞争性谈判/单一来源/其他)+3种评分规则模板(综合/最低价/性价比)+ custom_fields JSONB兜底。16个API(核心13+跨模块3 to-opportunity/to-contract/to-project),与FOIP现有5模块打通(customers/opportunities/contracts/projects/notifications)。中标后是否自动立项:按business_types.require_project_after_award配置决定(默认false,避免询比价臃肿)。沿用现有BaseModel/JWT/Casbin/notifications/attachments/code_rule/errcode栈,仅新增5个3000-3999业务错误码。工作量32人天(+20%缓冲=38天/8周单人)。交付物: design-plans/bidding-design.md + design-plans/deliverable.md + outputs/bidding-design/deliverable.md。已识别与P0-2 OTC(contract回款接管)/ P0-3 acceptance(中标→合同→项目→阶段验收)/ P0-X业务类型配置(3个新字段)/ P1标书自动生成的衔接点。
---
[2026-06-08 15:38:00] architect-dev | acceptance-design | done
完成验收触发机制设计 v2 (重写,~12节 + 3附录,75KB)。修复 v1 关键错误：自创的 `payment_plan.MarkReadyToInvoice()` 接口与 P0-2 OTC 实际 API 不兼容。v2 改用 P0-2 真实接口 `POST /api/v1/finance-ar/payment-plans/items/{itemId}/refresh-from-trigger` (用 X-Idempotency-Key + outbox 异步模式)。Event Bus 与 P0-1 决策一致：复用 system.notifications + audit_logs + outbox_events (不再自创进程内事件总线)。新建 acceptance.* schema 6 张表 (acceptance/item/criterion_tpl/signature/result/followup, timeline 合并入 followup.payload), 9 状态机 + 6 不变量, 19 个 API 端点, 14 事件 + 6 handler (FinalInvoiceHandler/CloseProject/Retrospective/CustomerReconcile/RectifyTicket/Rollback, 后 2 个 P2 留接口). P0-1 衔接走 4 步间接链路 (tender→contract→project→milestone→acceptance), 不自创 tender→acceptance 端点。6 关键 UI 页面, 5 维可配置化, 4 场景典型流程。工作量 47 人天 (+20% buffer = 56.5 天 ≈ 11 周/1 人 或 6 周/2 人)。交付物: design-plans/acceptance-design.md (v2 替换) + outputs/acceptance-design/deliverable.md。

---
[2026-06-08 15:55:00] architect-dev | cross-check | in_progress
读完了 3 个 P0 设计(bidding 32d/otc 41.5d/acceptance 47d)+ 调研报告 + FOIP 现有 schema(contracts/milestones/payments/audit_logs WORM/无 outbox_events/无 tenant_config)。开始写 roundmap.md。

---
[2026-06-08 15:58:00] architect-dev | cross-check | done
完成 3 个 P0 综合路线图 (roundmap.md, 42KB)。9 节内容:13 条跨 P0 接口矩阵(11 OK + 2 松散)、7 处冲突(2 P0 + 3 P1 + 2 P2)、4 组合场景、P0/P1/P2 路线图、实施顺序(阶段0 → P0-2 → P0-1 → P0-3 → 联调 → P1)、195.5 人天 / 6.5 人 × 12 周、风险与回退。关键结论:1) outbox_events + tenant_config 必须本轮补;2) 实施顺序 P0-2 → P0-1(并行)→ P0-3;3) 只做 1 个选 P0-2。已写 deliverable.md。准备回报 parent。
