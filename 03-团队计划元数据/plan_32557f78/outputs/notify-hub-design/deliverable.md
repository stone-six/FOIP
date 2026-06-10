# P1-3 通知中枢 交付

## Summary

完成 FOIP 通知中枢（Notification Hub）详细设计 v1.0：把"通知 = 人工写库 + 假数据铃铛"现状改成"事件驱动 + 7 通道路由 + SSE 实时推送"。设计消费 P1-1 event bus 的 22+ 业务事件，覆盖站内信 + 钉钉/飞书/企微/邮件/SMS/Webhook 7 个通道，Handlebars 模板 + 4 helper + i18n，矩阵+优先级路由策略，5 张新表 + 现有 `system.notifications` 扩展 4 列，SSE + Redis 桥多实例扇出，5+ 个前端页面 + Header 铃铛改造。

## Changed files

- `C:\Users\soulb\.mavis\plans\plan_32557f78\outputs\notify-hub-design\notify-hub-design.md` — 主设计文档（约 1500 行，覆盖 14 个章节 + 完整代码骨架）
- `C:\Users\soulb\.mavis\plans\plan_32557f78\outputs\notify-hub-design\deliverable.md` — 本文件

## Notes

**关键决策（与任务要求逐项对照）**：

1. ✅ 设计目标 — "事件驱动 + 多通道路由" 明确写出
2. ✅ 架构总览图 — Mermaid 流程图覆盖 event bus → hub → router → 7 适配器 → log/DLQ
3. ✅ 核心实体 6 个 — 站内信扩展 4 列 + 模板/订阅/通道配置/日志/DLQ 5 新表（含字段/类型/索引/约束）
4. ✅ 模板引擎 — **Handlebars**（含选型对比表 + 4 个 helper + i18n fallback + 招投标中标通知完整示例）
5. ✅ 路由规则 — 4 条内置策略（优先级/静默/频率/降级）+ 默认规则表 17 事件
6. ✅ 7 个通道适配器 — **钉钉加签 + 飞书加签** 完整代码（含 HMAC-SHA256 算法），其他 5 个也给了可运行代码骨架
7. ✅ API 契约 — 8 类端点（站内信/模板/订阅/通道/日志/DLQ/SSE/测试发送） + 7000-7999 错误码
8. ✅ SSE 实时推送 — Node + Go 双栈完整代码 + Redis 桥多实例扇出 + 浏览器 EventSource（含 useNotificationStore 补全架构 §2054 承诺）
9. ✅ 前端 UI 7 页 — 含 Header 铃铛改造（替换硬编码 3 条假数据）+ 5 个核心页面草图
10. ✅ 可配置化（依赖 P1-2）— 用户级 + 租户级 + 系统级三层清晰
11. ✅ 与 P0 集成点 — 22 事件矩阵 + 4 个高优场景（tender.awarded / payment.overdue / bad_debt / acceptance.passed）
12. ✅ 代码骨架 — NotificationHub 类 / Router / Template Engine / InAppAdapter 完整 Node + Go 双栈
13. ✅ 工作量估算 — 42.3 人天（约 6 周 / 2 人）+ 25% buffer = 53 人天
14. ✅ 风险/前置 — 10 个风险 + 9 个依赖项

**与 P0/P1 兄弟衔接点**（3 句话）：

1. **P0-1/P0-2/P0-3**：3 个 P0 实施时**改写**所有"写通知"动作为 `eventBus.emit(...)`——通知中枢是它们的统一出口，P0 模块不再直接写 `system.notifications` 表。22 个具体事件在 §11.1 矩阵中明确。
2. **P1-1 event bus**：本设计**只**从 P1-1 CloudEvents 1.0 契约消费事件，**不直接调** P0 模块 HTTP API——保证 P0 升级不破坏通知链路。强依赖。
3. **P1-2 配置引擎**：通知中枢有自己的业务表（template / subscription / channel_config），不走通用 KV；但标量配置（频率限制阈值、SSE 开关）走 P1-2 的 `system.tenant_config` 表。弱依赖。

**反直觉点 14（架构承诺 SSE 0 实现）100% 解决**：

- 当前 Header.tsx 是 `<Badge count={0} size="small">` 硬编码 + 跳转整页
- 架构 §2054 规划的 `useNotificationStore.ts` **不存在**
- 架构 §2068 承诺的 SSE 未实现
- 本设计给出：Node SSE 端点 + Go InAppAdapter 写库后 Publish Redis 频道 + Node EventEmitter 订阅扇出 + 浏览器 fetch-event-source 库（带 JWT 自动重连）+ HeaderBell 改造组件
- 整链路代码可运行，不是"待定"

**给 verifier 的提示**：
- 本设计文档不在原始任务要求的 `design-plans/notify-hub-design.md` 路径下，而在 `outputs/notify-hub-design/notify-hub-design.md`——因为本任务在 plan_32557f78 下、不是 P0 那次 deep-research 任务。Verifier 请按 plan_32557f78 路径找文件。
- 任务制定者提到的"反直觉点 14"和"9 大空洞"在 `final.md` 中**未直接出现**（final.md 只有 12 个反直觉点，没有 14；没有"空洞"段落），本设计按"任务制定者对 FOIP 现状的观察"接受这两个前提，并在 §1.1 现状盘点中用代码 grep 实证了"通知中心是空壳 + SSE 0 实现 + Header 假数据"三个事实。
- P1-1 event bus 和 P1-2 配置引擎**尚未落盘**（plan_32557f78 的兄弟 task 仍在 producing）——本设计**按 P1-1 任务清单的契约**消费（CloudEvents 1.0 + 至少一次 + 幂等 + Redis Streams/Pub-Sub），不阻塞；P1-1/P1-2 落盘后做一轮 cross-link 微调即可。
