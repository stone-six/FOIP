# P0-1招投标模块详细设计 -交付

## Summary
完成 FOIP招投标模块的详细设计文档（47KB，10 节完整覆盖），核心是把调研报告反直觉点1（招投标非主流 CRM 原生模块）和反直觉点12（立项3触发源主流 CRM 只覆盖2 种）落到 FOIP 的可配置设计中：8 张新表（全部在 sales schema）、11态状态机、6 种采购方式枚举（不写死工程标），并打通与 customers/opportunities/contracts/projects/notifications五大已有模块的衔接。

## Changed files
- `C:\Users\soulb\.mavis\agents\mavis\workspace\.opencode\tmp\mavis-deep-research\20260608-131132-foip-crm-sales-research\design-plans\bidding-design.md` （新增，46960字节）
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\board.md` （追加进度条）
- `C:\Users\soulb\.mavis\plans\plan_e88449f2\outputs\bidding-design\deliverable.md` （本文件）

## Notes for verifier

###关键设计决策（评审时重点核对）
1. **业务定位保持中大型通用**：`tender.type`枚举是6 种采购方式（公开招标/邀请招标/询比价/竞争性谈判/单一来源/其他），不是只服务工程标；`custom_fields` JSONB兜底工程类/货物类/服务类自定义字段。
2. **可配置 vs硬编码分界**：状态机11态是硬编码（FSM 在 service 层校验），但类型/角色/评分规则/自定义字段全是配置项（第7 节明确分界表）。
3. **中标触发立项**：决策是"按业务类型配置决定"（`system.business_types.require_project_after_award`），默认 false，由用户配置；不强制自动立项，避免"询比价小额也立项"的臃肿。
4. **跨模块衔接**：3 个核心 endpoint（`to-opportunity`、`to-contract`、`status`）+ 中标后自动写 `tender_results` 反向 ID字段。
5. **FOIP现有栈兼容**：全部沿用 sales.* schema、BaseModel、JWT/Casbin、notifications、attachments、code_rule、errcode；只新增5 个3000-3999 区间的业务错误码。

###跟其他 P0 的衔接点
- **P0-2（OTC 回款管理）**：tender → contract衔接由 `to-contract`端点触发，合同创建后由 OTC 模块接管回款；本设计预留 `tender_results.generated_contract_id` 反向关联。
- **P0-3（验收触发机制）**：中标后若 `auto_create_project=true`，由 project 模块的"合同签订 → 自动立项"路径接管，再走 milestone验收链路；本设计预留 `generated_project_id`。
- **未来 P0-X（业务类型配置）**：本设计依赖 `system.business_types` 新增3 个字段（`require_project_after_award` / `default_evaluation_method` / `default_tender_type`），需要 P0-X 模块确认。
- **P1（标书自动生成/NLP）**：本期不做，标注 P1即可，本设计的 documents 表预留 doc_type扩展位。

###重点排除（避免方向跑偏）
- ❌写死"投标保证金"字段（不是所有采购方式都有保证金，已放进 custom_fields）
- ❌写死"商务标/技术标/经济标"作为独立表（合并到 `tender_documents.doc_type` + `custom_fields`）
- ❌ 接第三方 SaaS（如建文招投标云）—— FOIP自己做
- ❌标书自动生成（NLP解析招标文件）—— P1，本期只做上传+版本管理

### 工作量估算
约 **32 人天**（数据4 + API7 + UI9.5 +集成4.5 + 测试7），加20%缓冲约 **38 人天 /8 周**单人交付。

### 可验证性
-文档包含4 张表 ER 图 +完整 SQL DDL + GORM model风格 +16 个 API endpoint OpenAPI风格定义 +7 个 UI页面草图，足够支撑后续 P1实施直接开工。
- 第10 节列出5 条风险及应对策略，便于评审时识别遗漏。
