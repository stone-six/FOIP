# FOIP招投标模块（Bidding Module）详细设计

>文档编号：DESIGN-FOIP-BIDDING-V1.0
> 日期：2026-06-08
> 作者：architect-dev
>状态：已定稿（基于 P0-1任务）

---

##目录

1. [设计目标](#1-设计目标)
2. [核心实体（ER +字段表）](#2-核心实体er--字段表)
3. [状态机 +领域事件](#3-状态机--领域事件)
4. [API契约（OpenAPI风格）](#4-api-契约openapi-风格)
5. [与 FOIP现有模块的衔接点](#5-与-foip-现有模块的衔接点)
6. [关键 UI页面（草图）](#6-关键-ui-页面草图)
7. [可配置化设计（中大型通用核心体现）](#7-可配置化设计中大型通用核心体现)
8. [与 FOIP现有栈的兼容](#8-与-foip-现有栈的兼容)
9. [工作量估算](#9-工作量估算)
10. [风险 / 前置条件](#10-风险--前置条件)

---

##1. 设计目标

FOIP 当前销售域已有 `customers / opportunities / quotations / contracts` 四张表，覆盖"线索→商机→报价→合同"主线，但**缺失招投标域**——这是调研报告反直觉点1 指出的"主流 CRM 不原生支持"的薄弱区，也是反直觉点12 指出的"立项的3 种触发源主流 CRM 只覆盖2 种（赢单 /合同签订），招投标中标这条断点"。

**本设计的目标**是补齐这个缺项，提供一个**可配置**的招投标模块：

- **业务覆盖**：公开招标 /邀请招标 /询比价 /竞争性谈判 /单一来源 / 其他共6 种采购方式（**不写死工程标**，中大型通用）
- **生命周期**：8态状态机（信息登记→资格预审→标书编制→投标中→开标→评标→中标/未中标）+ 流标终态
- **衔接打通**：与 `customers / opportunities / contracts / projects / notifications`五大已有模块实现跨域联动；中标可一键转商机/合同/立项
- **可配置**：标的物属性、参与方角色、评分规则、自定义字段全部走配置而非硬编码

---

##2.核心实体（ER +字段表）

###2.1 ER 图

```mermaid
erDiagram
 %% 主实体
 sales_tenders ||--o{ sales_tender_rounds : "has"
 sales_tenders ||--o{ sales_tender_participants : "includes"
 sales_tenders ||--o{ sales_tender_documents : "stores"
 sales_tenders ||--o{ sales_tender_bids : "receives"
 sales_tenders ||--o| sales_tender_results : "announces"

 sales_tender_rounds ||--o{ sales_tender_bids : "groups"
 sales_tender_rounds ||--o{ sales_tender_evaluations : "scored_in"

 sales_tender_participants }o--|| sales_customers : "linked_to"
 sales_tender_participants }o--|| public_users : "represents"

 sales_tender_documents }o--o| sales_tender_bids : "attached_to"

 sales_tender_bids ||--o{ sales_tender_evaluations : "evaluated_by"
 sales_tender_bids }o--|| sales_customers : "from"

 sales_tender_results }o--|| sales_tender_bids : "winner"
 sales_tender_results }o--o| sales_contracts : "creates"
 sales_tender_results }o--o| sales_opportunities : "creates"
 sales_tender_results }o--o| project_projects : "creates"

 %%评估模板配置
 system_business_types ||--o{ sales_tender_evaluation_templates : "templates"
```

###2.2实体字段表

>命名风格沿用现有 sales.*（snake_case，bigint PK，JSONB存半结构化字段，软删除 `deleted_at`，多租户 `tenant_id`）。

####2.2.1 `sales_tenders` —招投标项目（主实体）

```sql
CREATE TABLE sales.tenders (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 code VARCHAR(64) NOT NULL, -- 由 code_rule引擎生成
 name VARCHAR(256) NOT NULL,
 type VARCHAR(32) NOT NULL, -- 见 §7.1枚举（公开/邀请/询比价/竞争性谈判/单一来源/其他）
 procurement_org VARCHAR(256), --采购方（招标人）名称，文本而非外键（兼容"潜在客户未入库"场景）
 procurement_contact VARCHAR(128),
 industry VARCHAR(64),
 region VARCHAR(64),
 subject_category VARCHAR(64), --标的物大类（工程/货物/服务/其他），仍可配置
 subject_description TEXT, --标的物描述
 estimated_amount DECIMAL(18,2), --预算/控制价，可空（询比价常无预算）
 currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
 publish_date DATE, --公告发布日期
 bid_open_date DATE, -- 开标日期
 bid_deadline TIMESTAMPTZ, --投标截止
 evaluation_deadline DATE, --评标截止
 delivery_deadline DATE, --交付/完工截止（工程类必有，货物可选）
 status VARCHAR(32) NOT NULL DEFAULT 'draft', -- 见 §3状态机
 evaluation_template_id BIGINT, --关联到评分规则模板（JSONB）
 custom_fields JSONB NOT NULL DEFAULT '{}', -- 自定义字段，详见 §7.3
 attachments JSONB NOT NULL DEFAULT '[]', --招标文件附件 ID列表（外键 system.attachments）
 owner_id BIGINT NOT NULL, --负责人
 source VARCHAR(64), -- 信息来源（公开平台/邀请/内部推荐...）
 external_url VARCHAR(512), --原始招标公告 URL（信息聚合场景）
 remark TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tenders_tenant ON sales.tenders(tenant_id);
CREATE INDEX idx_tenders_status ON sales.tenders(status);
CREATE INDEX idx_tenders_type ON sales.tenders(type);
CREATE INDEX idx_tenders_owner ON sales.tenders(owner_id);
CREATE UNIQUE INDEX uq_tenders_code ON sales.tenders(tenant_id, code) WHERE deleted_at IS NULL;
```

**GORM 模型：**

```go
// internal/model/tender.go
type Tender struct {
 BaseModel
 Code string `gorm:"column:code;type:varchar(64);not null;uniqueIndex:uq_tenders_code,where:deleted_at IS NULL" json:"code"`
 Name string `gorm:"column:name;type:varchar(256);not null" json:"name"`
 Type string `gorm:"column:type;type:varchar(32);not null" json:"type"`
 ProcurementOrg string `gorm:"column:procurement_org;type:varchar(256)" json:"procurement_org"`
 ProcurementContact string `gorm:"column:procurement_contact;type:varchar(128)" json:"procurement_contact"`
 Industry string `gorm:"column:industry;type:varchar(64)" json:"industry"`
 Region string `gorm:"column:region;type:varchar(64)" json:"region"`
 SubjectCategory string `gorm:"column:subject_category;type:varchar(64)" json:"subject_category"`
 SubjectDescription string `gorm:"column:subject_description;type:text" json:"subject_description"`
 EstimatedAmount *float64 `gorm:"column:estimated_amount;type:decimal(18,2)" json:"estimated_amount"`
 Currency string `gorm:"column:currency;type:varchar(8);not null;default:CNY" json:"currency"`
 PublishDate *time.Time `gorm:"column:publish_date;type:date" json:"publish_date"`
 BidOpenDate *time.Time `gorm:"column:bid_open_date;type:date" json:"bid_open_date"`
 BidDeadline *time.Time `gorm:"column:bid_deadline;type:timestamptz" json:"bid_deadline"`
 EvaluationDeadline *time.Time `gorm:"column:evaluation_deadline;type:date" json:"evaluation_deadline"`
 DeliveryDeadline *time.Time `gorm:"column:delivery_deadline;type:date" json:"delivery_deadline"`
 Status string `gorm:"column:status;type:varchar(32);not null;default:draft" json:"status"`
 EvaluationTemplateID *int64 `gorm:"column:evaluation_template_id;type:bigint;index" json:"evaluation_template_id"`
 CustomFields datatypes.JSON `gorm:"column:custom_fields;type:jsonb;not null;default:'{}'" json:"custom_fields"`
 Attachments datatypes.JSON `gorm:"column:attachments;type:jsonb;not null;default:'[]'" json:"attachments"`
 OwnerID int64 `gorm:"column:owner_id;type:bigint;not null;index" json:"owner_id"`
 Source string `gorm:"column:source;type:varchar(64)" json:"source"`
 ExternalURL string `gorm:"column:external_url;type:varchar(512)" json:"external_url"`
 Remark string `gorm:"column:remark;type:text" json:"remark"`
}
func (Tender) TableName() string { return "sales.tenders" }
```

####2.2.2 `sales_tender_rounds` —轮次/包次

> 为什么需要：项目型工程可能分多个标段；询比价可能分多轮报价。**包次**是通用抽象。

```sql
CREATE TABLE sales.tender_rounds (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL,
 code VARCHAR(64) NOT NULL, -- 例如 "R1"/"P1"
 name VARCHAR(256) NOT NULL, -- 例如 "第一标段-主体工程"
 round_type VARCHAR(32) NOT NULL DEFAULT 'section', -- section=标段 / round=轮次 / lot=分包
 budget DECIMAL(18,2), -- 该轮次预算（可空）
 bid_deadline TIMESTAMPTZ, -- 该轮次截止（覆盖 tender级别）
 sort_order INT NOT NULL DEFAULT0,
 status VARCHAR(32) NOT NULL DEFAULT 'pending',-- pending/active/closed
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tender_rounds_tender ON sales.tender_rounds(tender_id);
```

####2.2.3 `sales_tender_participants` —参与方（多对多 +角色）

```sql
CREATE TABLE sales.tender_participants (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL,
 customer_id BIGINT, -- 可空：潜在客户未入库场景
 user_id BIGINT, -- FOIP 用户（内部投标团队成员）
 participant_type VARCHAR(32) NOT NULL, -- 见 §7.2角色枚举
 company_name VARCHAR(256), --冗余字段，便于未入库客户查询
 contact_name VARCHAR(64),
 contact_phone VARCHAR(32),
 contact_email VARCHAR(128),
 qualification_status VARCHAR(32), -- pending/passed/failed（资格预审结果）
 qualification_files JSONB DEFAULT '[]', --资质文件附件
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tender_participants_tender ON sales.tender_participants(tender_id);
CREATE INDEX idx_tender_participants_customer ON sales.tender_participants(customer_id);
```

**角色 `participant_type`枚举（§7.2 中扩展）**：

- `buyer` —招标人/采购方
- `agent` —招标代理（中介机构）
- `bidder` —投标人（我方）
- `partner` —联合体/合作方
- `expert` —评标专家
- `observer` —监督方/公证方

> **关键设计**：参与方既可以是"已入库的 customer"也可以是"未入库的潜在客户"，避免每次新建招投标都要先建客户档案。`company_name` 是冗余字段提升查询性能。

####2.2.4 `sales_tender_documents` —文档（招标文件 +标书 +过程文件）

> 设计为统一文档表（多态），用 `doc_type`区分用途，避免重复建表。

```sql
CREATE TABLE sales.tender_documents (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL,
 round_id BIGINT, -- 可空，标段级文件
 bid_id BIGINT, -- 可空，投标级文件
 doc_type VARCHAR(32) NOT NULL, --详见下方枚举
 title VARCHAR(256) NOT NULL,
 attachment_id BIGINT NOT NULL, -- 外键 system.attachments
 version INT NOT NULL DEFAULT1, -- 同 doc_type 多版本留痕
 version_note VARCHAR(256), -- 版本说明（"v2:补充技术参数"）
 uploader_id BIGINT NOT NULL,
 visibility VARCHAR(32) NOT NULL DEFAULT 'internal',-- internal/buyer/all（敏感文件隔离）
 is_sealed BOOLEAN NOT NULL DEFAULT FALSE, --投标后是否封存（开标前不可改）
 sealed_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tender_documents_tender ON sales.tender_documents(tender_id);
CREATE INDEX idx_tender_documents_type ON sales.tender_documents(doc_type);
CREATE INDEX idx_tender_documents_bid ON sales.tender_documents(bid_id);
```

**doc_type枚举**：

- `tender_notice` —招标公告/招标文件
- `qualification` —资格预审文件
- `tender_response` — 我方投标响应文件（商务/技术/经济标的合并抽象，具体子类型存 custom_fields）
- `clarification` —答疑/澄清文件（双向：买方发出 + 我方提问）
- `opening_record` — 开标记录
- `evaluation_report` —评标报告
- `award_notice` — 中标公告
- `other` — 其他过程文件

####2.2.5 `sales_tender_bids` —投标/报价（每家参与方一份）

```sql
CREATE TABLE sales.tender_bids (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL,
 round_id BIGINT, -- 该投标响应哪个标段
 participant_id BIGINT NOT NULL, -- 谁投的（外键 tender_participants）
 bid_type VARCHAR(32) NOT NULL DEFAULT 'self', -- self=我方投标 / competitor=对方报价 / record=公开记录
 bid_amount DECIMAL(18,2), --报价金额（competitor 也可录入用于情报）
 currency VARCHAR(8) NOT NULL DEFAULT 'CNY',
 delivery_period VARCHAR(128), --交付周期（"90天"/"按里程碑"）
 validity_days INT, --报价有效期
 technical_score DECIMAL(5,2), -- 技术分（评标后回填）
 price_score DECIMAL(5,2), -- 价格分
 total_score DECIMAL(5,2), -- 综合分
 rank INT, --排名
 submitted_at TIMESTAMPTZ, --实际提交时间
 sealed BOOLEAN NOT NULL DEFAULT FALSE, -- 已封存（开标后禁止修改）
 custom_fields JSONB NOT NULL DEFAULT '{}', --投标响应明细（"清单计价/综合计价"差异）
 remark TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tender_bids_tender ON sales.tender_bids(tender_id);
CREATE INDEX idx_tender_bids_participant ON sales.tender_bids(participant_id);
CREATE INDEX idx_tender_bids_round ON sales.tender_bids(round_id);
```

> **bid_type 三态很关键**：不仅管我方投标（self），也管对方报价/竞争对手情报（competitor）和公开公告抓取的记录（record）。这是反直觉点8"竞争情报登记"的落地。

####2.2.6 `sales_tender_evaluations` —评标打分记录

```sql
CREATE TABLE sales.tender_evaluations (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL,
 round_id BIGINT,
 bid_id BIGINT NOT NULL, -- 给哪个 bid 打分
 evaluator_id BIGINT NOT NULL, --评标人（外键 users；可能是外部专家 user_id临时账号）
 criteria_scores JSONB NOT NULL, -- {"price":85, "tech":92, "service":88, "delivery":90}
 total_score DECIMAL(5,2) NOT NULL, -- 加权后总分
 comment TEXT,
 evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tender_evaluations_bid ON sales.tender_evaluations(bid_id);
CREATE INDEX idx_tender_evaluations_tender ON sales.tender_evaluations(tender_id);
```

> 一个 bid 可被多个专家打分（多行）；最终 bid 的 total_score 是这些行的聚合（avg/sum 由 evaluation_template.weight_mode决定）。

####2.2.7 `sales_tender_results` — 中标结果（一对一）

```sql
CREATE TABLE sales.tender_results (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 tender_id BIGINT NOT NULL UNIQUE, -- 一个 tender 只有一条 result
 round_id BIGINT, -- 多标段场景中标段
 winner_bid_id BIGINT NOT NULL, --哪个 bid 中标
 award_amount DECIMAL(18,2), --实际中标金额
 award_date DATE NOT NULL,
 award_notice_no VARCHAR(128), -- 中标公告编号
 award_notice_attachment_id BIGINT, -- 中标公告附件
 generated_opportunity_id BIGINT, -- 反向关联：自动建的商机
 generated_contract_id BIGINT, -- 反向关联：自动建的合同
 generated_project_id BIGINT, -- 反向关联：自动建的项目
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_tender_results_tender ON sales.tender_results(tender_id);
CREATE INDEX idx_tender_results_winner ON sales.tender_results(winner_bid_id);
```

####2.2.8 `sales_tender_evaluation_templates` —评分规则模板（配置项）

> 这是 §7 可配置化的核心数据。

```sql
CREATE TABLE sales.tender_evaluation_templates (
 id BIGINT PRIMARY KEY,
 tenant_id BIGINT NOT NULL DEFAULT1,
 name VARCHAR(128) NOT NULL,
 method VARCHAR(32) NOT NULL, -- comprehensive / lowest_price / value_based（见 §7.2）
 criteria JSONB NOT NULL, -- [{"key":"price","label":"价格","weight":40,"max":100}, ...]
 pass_threshold DECIMAL(5,2), -- 及格线（可选）
 weight_mode VARCHAR(32) NOT NULL DEFAULT 'avg', -- avg / sum / weighted_sum
 is_system BOOLEAN NOT NULL DEFAULT FALSE, -- 系统预置 vs 用户自定义
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tender_eval_templates_method ON sales.tender_evaluation_templates(method);
```

---

##3.状态机 +领域事件

###3.1状态枚举

| code |名称 |含义 |
|------|-----|------|
| `draft` |草稿 |刚登记，尚未发布 |
| `registered` | 信息登记 | 已发布到内部门户，等待启动 |
| `prequalifying` |资格预审 |资格预审材料提交+审核中（公开招标/邀请招标走此流程，询比价跳过） |
| `prequalified` |资格预审通过 | 通过预审可进入投标 |
| `documenting` |标书编制 | 我方在编制/上传投标响应文件 |
| `bidding` |投标中 |投标截止前 |
| `opening` | 开标 | 开标环节 |
| `evaluating` |评标 |评标打分中 |
| `awarded` | 中标 | 已中标 |
| `unawarded` | 未中标 | 已开标但未中标（流标之外的"未中"） |
| `cancelled` | 流标 |招标失败（不足3 家/撤标/废标） |
| `closed` | 已关闭 |归档 |

###3.2状态转移图（Mermaid）

```mermaid
stateDiagram-v2
 [*] --> draft: 创建
 draft --> registered: 发布/登记
 draft --> cancelled:撤销登记

 registered --> prequalifying:启动资格预审<br/>(公开/邀请招标)
 registered --> documenting:跳过预审<br/>(询比价/单一来源)

 prequalifying --> prequalified: 通过预审
 prequalifying --> unawarded: 未通过预审
 prequalifying --> cancelled:撤回/流标

 prequalified --> documenting: 进入编制
 documenting --> bidding:提交投标
 documenting --> cancelled:撤回

 bidding --> opening:截止 → 开标
 opening --> evaluating:评标启动

 evaluating --> awarded: 中标
 evaluating --> unawarded: 未中标
 evaluating --> cancelled: 流标

 awarded --> closed:归档
 unawarded --> closed:归档
 cancelled --> closed:归档
 closed --> [*]
```

> **状态机是硬编码**（11态有限枚举），由 `internal/service/tender_state_machine.go` 实现为有限状态自动机（FSM），状态转移合法性校验在 service 层。

###3.3状态转移触发的领域事件

> FOIP 当前没有独立 event bus；本设计**复用 `system.notifications` + `system.audit_logs`** 作为事件落地。后续若引入 Redis Streams / NATS，事件 emit 接口保持稳定即可。

|触发状态 |事件名 | payload |通知对象 |副作用 |
|---------|--------|---------|---------|-------|
| `draft → registered` | `tender.published` | tender_id, type | owner_id + sales_manager |写 audit_log |
| `prequalifying → prequalified` | `tender.prequalified` | tender_id, bidder_id | owner_id | — |
| `prequalifying → unawarded` | `tender.prequalification_failed` | tender_id, bidder_id, reason | owner_id + bidder | — |
| `documenting → bidding` | `tender.bid_submitted` | tender_id, bid_id, amount | owner_id + sales_director | — |
| `bidding → opening` | `tender.opened` | tender_id, bid_count | owner_id +全体投标团队 | — |
| `evaluating → awarded` | **`tender.awarded`** | tender_id, bid_id, amount | owner_id + **sales_director + finance_manager** + **project_manager**（触发立项预备） | **自动建合同 + 建商机 + 建项目 draft**（§5衔接点） |
| `evaluating → unawarded` | `tender.unawarded` | tender_id, reason | owner_id + bidder | **未中标复盘任务**（待办） |
| `evaluating → cancelled` | `tender.cancelled` | tender_id, reason | owner_id + sales_manager | — |
| `* → closed` | `tender.closed` | tender_id | owner_id |归档 |

> **实现位置**：`internal/service/tender_event_publisher.go`（封装 notification写入 + audit_log写入），handler 层在状态变更后调用。

---

##4. API契约（OpenAPI风格）

>全部走 `/api/v1/sales/tenders`命名空间（不出 sales域，便于跨域权限统一）。响应统一 `{code, data, message}`，错误码复用 `internal/pkg/errcode`。

###4.1核心 Endpoint清单（15 个）

| # | 方法 |路径 |用途 |错误码 |
|---|------|-----|------|-------|
|1 | `POST` | `/api/v1/sales/tenders` | 创建招投标 |2001/3002/3009 |
|2 | `GET` | `/api/v1/sales/tenders` |列表查询（带筛选） |2001 |
|3 | `GET` | `/api/v1/sales/tenders/{id}` |详情 |3001 |
|4 | `PUT` | `/api/v1/sales/tenders/{id}` | 更新基础信息 |3003 |
|5 | `POST` | `/api/v1/sales/tenders/{id}/status` |状态推进 |3003 |
|6 | `POST` | `/api/v1/sales/tenders/{id}/participants` | 添加参与方 |3002/3009 |
|7 | `GET` | `/api/v1/sales/tenders/{id}/participants` |参与方列表 | — |
|8 | `POST` | `/api/v1/sales/tenders/{id}/rounds` | 新增标段/轮次 |3002 |
|9 | `POST` | `/api/v1/sales/tenders/{id}/documents` | 上传招标文件/标书 |5004 |
|10 | `GET` | `/api/v1/sales/tenders/{id}/documents` |文档列表（含版本） | — |
|11 | `POST` | `/api/v1/sales/tenders/{id}/bids` |提交投标/报价 |3003/3009 |
|12 | `POST` | `/api/v1/sales/tenders/{id}/opening` | 开标 |3003 |
|13 | `POST` | `/api/v1/sales/tenders/{id}/evaluations` |录入评标打分 |3009 |
|14 | `POST` | `/api/v1/sales/tenders/{id}/result` |公布中标结果 |3003/3009 |
|15 | **`POST`** | **`/api/v1/sales/tenders/{id}/to-opportunity`** | **跨模块：转商机** |3003 |
|16 | **`POST`** | **`/api/v1/sales/tenders/{id}/to-contract`** | **跨模块：转合同** |3003 |

###4.2详细契约示例（4 个核心）

####4.2.1 创建招投标

```yaml
POST /api/v1/sales/tenders
Request:
 {
 "name": "某市智慧政务平台建设项目",
 "type": "open_bidding", #6 种采购方式之一
 "procurement_org": "某市政务服务中心",
 "procurement_contact": "张主任 /13800001111",
 "subject_category": "service", # 工程/货物/服务/其他
 "subject_description": "智慧政务 SaaS平台搭建，3 年期",
 "estimated_amount":5800000.00,
 "publish_date": "2026-06-15",
 "bid_deadline": "2026-07-10T17:00:00+08:00",
 "evaluation_template_id":3,
 "owner_id":1001,
 "custom_fields": { # 用户自定义字段
 "project_address": "某市 XX 区",
 "service_period_months":36,
 "cert_required": ["ISO9001", "CMMI3"]
 },
 "attachments": [101,102]                         #招标文件附件 ID
 }
Response201:
 {
 "code":0,
 "data": {
 "id":5001,
 "code": "TB-2026-0001",
 "status": "draft",
 "created_at": "2026-06-08T15:00:00+08:00"
 },
 "message": "created"
 }
Errors:
 -2001 (invalid param):字段校验失败
 -3009 (business rule violate): 例如 type 不在枚举内
```

####4.2.2 添加参与方

```yaml
POST /api/v1/sales/tenders/{id}/participants
Request:
 {
 "customer_id":2001, # 可空（潜在客户）
 "participant_type": "bidder", #6 种角色之一
 "company_name": "我方公司", # 未入库时必填
 "contact_name": "李经理",
 "contact_phone": "13900002222",
 "qualification_files": [201]                     #资质附件
 }
Response201:
 {
 "code":0,
 "data": { "participant_id":7001 },
 "message": "created"
 }
Errors:
 -3002:同一 tender+participant_type 已存在
 -3009: customer_id 和 company_name 同时为空
```

####4.2.3提交投标

```yaml
POST /api/v1/sales/tenders/{id}/bids
Request:
 {
 "round_id":6001, #哪个标段
 "participant_id":7001, # 我方参与方
 "bid_type": "self", # self/competitor/record
 "bid_amount":5580000.00,
 "delivery_period": "合同签订后90 天内",
 "validity_days":90,
 "documents": [301,302,303], #商务/技术/经济标附件
 "custom_fields": {
 "tech_solution": "微服务架构 +国产化数据库",
 "service_level": "7×24"
 }
 }
Response201:
 {
 "code":0,
 "data": { "bid_id":8001, "status": "submitted" },
 "message": "created"
 }
Errors:
 -3003: tender 不在 bidding状态
 -3009:报价高于 estimated_amount *0.95需审批（业务规则，可配置）
```

####4.2.4跨模块：转合同（**关键衔接**）

```yaml
POST /api/v1/sales/tenders/{id}/to-contract
Request:
 {
 "winner_bid_id":8001, #哪个 bid 中标
 "contract_template_id": null, #后续接电子签再补
 "auto_create_project": true # 中标后是否自动建项目 draft
 }
Response200:
 {
 "code":0,
 "data": {
 "contract_id":9001,
 "contract_code": "CT-2026-0001",
 "project_id":11001, # auto_create_project=true 时
 "from_tender_id":5001
 },
 "message": "success"
 }
Errors:
 -3003: tender 不在 awarded状态
 -3002:已有 contract_id，不允许重复创建
 -3006: 该 tender 已归档
```

> **业务实现细节**：在 `awarded → closed`之前调用，service 层同步创建 `sales.contracts`（status=draft）+ `project.projects`（status=draft）+写 `sales.tender_results` 反向 ID。

---

##5. 与 FOIP现有模块的衔接点

###5.1衔接关系总图

```mermaid
flowchart LR
 T[Tender<br/>sales.tenders]
 C[Customer<br/>sales.customers]
 O[Opportunity<br/>sales.opportunities]
 CT[Contract<br/>sales.contracts]
 P[Project<br/>project.projects]
 N[Notification<br/>system.notifications]
 AU[Audit Log<br/>system.audit_logs]
 A[Attachment<br/>system.attachments]

 C -.linked via.-> T
 T -- to-opportunity --> O
 T -- to-contract --> CT
 T -- auto-create --> P
 T -- state change --> N
 T -- state change --> AU
 T -- upload --> A
```

###5.2衔接点逐一说明

|源 |目标 |触发条件 | 实现方式 |
|----|------|---------|---------|
| `customers` | `tender_participants` | 创建 tender 时指定采购方/参与方 | 通过 `customer_id` 外键关联；不强制要求客户已入库（兼容潜在客户） |
| `tender.result.awarded` | `opportunities` | 用户调用 `POST /tenders/{id}/to-opportunity` | service 层创建 `opportunities`（stage=won, source=tender_winning） |
| `tender.result.awarded` | `contracts` | 用户调用 `POST /tenders/{id}/to-contract` | service 层创建 `contracts`（status=draft, opportunity_id 回填） |
| `tender.result.awarded` | `projects` | `auto_create_project=true` 时自动触发 | service 层创建 `projects`（status=draft, contract_id关联） |
| `tender.*` | `notifications` |任意状态变更 | 调用现有 `NotificationService.Create`，biz_type=tender |
| `tender.*` | `audit_logs` |任意状态变更 | 调用 `AuditService.Record`，resource_type=tender |
| `tender.documents` | `attachments` | 上传标书/招标文件 |复用现有 `attachment_service`（FOIP `system.attachments` 表 + `/data/foip/files/` 本地存储） |

###5.3 **关键决策：中标后是否触发立项？**

> 这是反直觉点12（立项的3 种触发源，主流 CRM 只覆盖2 种）要回答的问题。

**决策：默认 `auto_create_project=true`，但有2 个例外跳过**：

1. **tender.type = `inquiry_comparison`（询比价）**：询比价通常金额小、流程轻，自动立项反而臃肿；改为"中标后询问用户是否立项"
2. **tender.subject_category = `service` 且 estimated_amount <100000**：服务类小额采购不强求立项

**决策依据**：调研报告显示项目型 B2B 的"中标→立项"路径主流 CRM断点，但 FOIP 是**中大型通用**，不能一刀切。给配置项留余地，由 `business_types` 表的 `require_project_after_award`字段控制（默认 false，由用户配置业务类型时按需开启）。

**API表现**：`POST /tenders/{id}/to-contract` 请求体里的 `auto_create_project`显式入参，传入时优先；不传时按业务类型默认。

###5.4 与商机（opportunity）的角色分工

>防止歧义：商机是"销售过程中未签约的潜在订单"，招投标是"已发起采购流程的潜在订单"。两者可并存。

- **来自招投标的商机**：tender 中标 → 建商机（stage=won，source=tender）→ 建合同 → 建项目
- **独立的商机**：销售自行跟进客户，跟进到"中标"阶段可手动关联 tender（未来 P1：tender_id 作为 opportunity 外键）

---

##6.关键 UI页面（草图）

>全部用 Ant Design ProComponents。组件选型沿用架构决策：CRUD列表用 ProTable，表单用 ProForm，看板/详情定制布局手写。

###6.1页面清单（7 个）

| # |页面 |路由 | 主要组件 |核心交互 |
|---|------|-----|---------|---------|
|1 |招投标列表 | `/sales/tenders` | ProTable +状态 Tab | 多维筛选（状态/类型/时间/owner） |
|2 |招投标详情 | `/sales/tenders/:id` | Descriptions + Steps + Tabs |左侧信息/右侧时间线 |
|3 | 新建/编辑招投标 | `/sales/tenders/new` | ProForm（步骤表单） |5步：基础信息 →标段 → 时间节点 →评分规则 → 自定义字段 |
|4 |参与方管理 | `/sales/tenders/:id/participants` | ProTable + Drawer |角色分组、资质预审状态 |
|5 |标书编制/上传 | `/sales/tenders/:id/documents` | Tree + Upload + 版本对比 | 多版本留痕 + 文件预览 |
|6 |评标工作台 | `/sales/tenders/:id/evaluation` | 多 Tab +评分卡 +汇总表 | 多专家打分 + 加权汇总 |
|7 | 中标公告 | `/sales/tenders/:id/result` | Result + Statistic + 操作区 | 一键转合同/项目 |

###6.2页面草图要点

####页面1：招投标列表（ProTable +状态 Tab）

```
┌─────────────────────────────────────────────────────────────┐
│招投标管理 [+ 新建] [筛选] │
├─────────────────────────────────────────────────────────────┤
│ [全部234] [草稿12] [资格预审5] [投标中89] [评标18]      │
│ [中标23] [未中标78] [流标9]                              │
├─────────────────────────────────────────────────────────────┤
│编号 |名称 | 类型 |采购方 |预算 |截止 |状态 |负责人 │
│ TB001 | XXX |公开招标 | XX市 |580万 |7/10 |投标中 | 张三 │
│ TB002 | YYY |询比价 | XX厂 |38万 |6/30 |评标 | 李四 │
└─────────────────────────────────────────────────────────────┘
```

**关键字段**：`code / name / type（彩色 Tag） / procurement_org / estimated_amount / bid_deadline（临近高亮） / status（彩色 Tag） / owner`
**按钮**：新建 /高级筛选（类型 +行业 +截止日期范围）/导出 CSV

####页面2：招投标详情（左侧基础信息 +右侧时间线）

```
┌──────────────────────────────────────────────────────────────┐
│ TB-2026-0001 XXX 项目 [操作 ▼]  │
├────────────────────────────┬─────────────────────────────────┤
│基础信息 │状态时间线 │
│名称: XXX │ ● 已登记06-0815:00 │
│ 类型:公开招标 │ ●资格预审通过06-1010:00 │
│采购方: XX市政务服务中心 │ ●投标提交06-1214:30 │
│预算: ¥5,800,000 │ ● 开标07-1109:00 │
│截止:2026-07-1017:00 │ ○评标中... │
│ 当前状态:投标中 │ │
│ │ │
│ [Tab] 参与方文档投标评标 结果 │
└──────────────────────────────────────────────────────────────┘
```

**Tab 内容**：
-参与方：列表（角色 Tag、资质状态）
-文档：按 doc_type 分组的文档树
-投标：我方投标 +竞争对手投标分两张表
-评标：打分明细 + 总分排名
- 结果：中标公告 + 一键转合同/项目按钮

####页面3：新建招投标（ProForm步骤表单）

>5步表单，体现"中大型通用"的可配置性：

```
步骤1:基础信息（名称/类型/采购方/标的物大类）
步骤2:标段/轮次（动态增删 rows，可选跳过）
步骤3: 时间节点（公告/截止/开标/评标/交付）
步骤4:评分规则（选择模板或自定义 criteria）
步骤5: 自定义字段（根据 tender.type动态渲染）
```

**步骤4关键**：选择"综合评标法"则显示 criteria 编辑器（key/label/weight/max），选择"最低价中标法"则隐藏 criteria。

####页面5：标书编制/上传（关键差异化页面）

```
┌─────────────────────────────────────────────────────────────┐
│标书编制 [上传] [模板填充]  │
├─────────────────────────────────────────────────────────────┤
│ ▼商务标 (3 个文件) │
│ v3投标函.pdf [2026-06-1214:30 张三]  [预览][下载]│
│ v2投标函.pdf [2026-06-1110:00 张三]  [预览][对比]│
│ v1投标函.pdf [2026-06-1009:00 李四]  [预览][下载]│
│ ▼ 技术标 (5 个文件) │
│ ... │
│ ▼ 经济标 (1 个文件) │
│ ... │
└─────────────────────────────────────────────────────────────┘
```

> **关键设计**：多版本留痕（v1/v2/v3），每版本不可删（软删除），保证投标响应可追溯。"模板填充"按钮是 P1，本期只做上传+版本管理。

####页面6：评标工作台（多专家打分）

```
┌─────────────────────────────────────────────────────────────┐
│评标工作台 — TB-2026-0001 │
├─────────────────────────────────────────────────────────────┤
│评分规则: 综合评标法 (价格40% + 技术40% + 服务10% +交付10%)│
├─────────────────────────────────────────────────────────────┤
│投标方 | 技术(40%) | 价格(40%) | 服务(10%) |交付(10%) | 总分│
│ 我方 |85 |90 |88 |90 |88.0 │
│ A 公司 |92 |78 |85 |80 |83.2 │
│ B 公司 |78 |95 |82 |88 |87.0 │
│ │
│ [展开查看每专家打分明细 ▼]                                    │
└─────────────────────────────────────────────────────────────┘
```

####页面7：中标公告（一键转合同/项目）

```
┌─────────────────────────────────────────────────────────────┐
│ 中标公告 — TB-2026-0001 [关闭]    │
├─────────────────────────────────────────────────────────────┤
│ 中标方: 我方 ✓ │
│ 中标金额: ¥5,580,000 │
│ 中标日期:2026-07-15 │
│ 中标公告编号: XXGC-2026-0078 │
│附件: [中标公告.pdf]                                          │
│ │
│ ───后续动作 ─── │
│ [一键转合同]   [一键转商机]   [自动立项]                       │
│ │
│ 已生成:合同 CT-2026-0001 /商机 OPP-2026-0045 / 项目 P-001 │
└─────────────────────────────────────────────────────────────┘
```

---

##7. 可配置化设计（中大型通用核心体现）

###7.1 配置项 vs硬编码 —明确分界

| 配置项（数据驱动 /灵活） |硬编码（代码常量 /通用件） |
|----------------------|----------------------|
| **招投标类型枚举**（6 种） |状态机的11态枚举 |
| **参与方角色**（6 种） | API URL命名空间 |
| **标的物大类**（工程/货物/服务/其他） | 数据库表结构 |
| **评分规则模板**（综合/最低价/性价比 + 自定义 criteria） |错误码（1000-10099） |
| **自定义字段**（JSONB） |跨模块事件名（`tender.awarded` 等） |
| **业务类型是否要求中标后立项** |通知中心 +审计日志（系统级，不分业务） |

###7.2招投标类型枚举（6 种 — 中大型通用）

```go
// internal/model/tender_enums.go
const (
 TenderTypeOpenBidding = "open_bidding" //公开招标
 TenderTypeInvitedBidding = "invited_bidding" //邀请招标
 TenderTypeInquiryComparison = "inquiry_comparison" //询比价（**简易模式，不强制预审/保证金**）
 TenderTypeCompetitiveNegotiation = "competitive_negotiation" //竞争性谈判
 TenderTypeSingleSource = "single_source" //单一来源（**简易模式**）
 TenderTypeOther = "other" // 其他（兜底）
)
```

**类型差异化的字段可见性**（表单动态渲染）：

|字段 |公开招标 |邀请招标 |询比价 |竞争性谈判 |单一来源 |
|------|---------|---------|--------|----------|---------|
|资格预审 | ✓必填 | ✓必填 |隐藏 | ✓ 可选 |隐藏 |
|投标保证金 | ✓ 可填 | ✓ 可填 |隐藏 | ✓ 可填 |隐藏 |
|标段/轮次 | ✓ | ✓ | 可选 | 可选 |隐藏 |
|评标规则 | 综合评标 | 综合评标 |最低价 | 综合 |性价比 |
| 开标环节 | ✓必填 | ✓必填 |隐藏 | ✓ 可选 |隐藏 |

> **实现位置**：前端 `tender_type_visibility_config.ts`，后端 service 层校验必填字段。

###7.3评分规则模板（3 种内置 + 自定义）

```go
const (
 EvalMethodComprehensive = "comprehensive" // 综合评标法：价格/技术/服务多维加权
 EvalMethodLowestPrice = "lowest_price" //最低价中标法：只看价格
 EvalMethodValueBased = "value_based" //性价比法：综合 / 价格
)
```

**模板示例（JSONB存储）**：

```json
{
 "method": "comprehensive",
 "criteria": [
 {"key": "price", "label": "价格分", "weight":40, "max":100},
 {"key": "tech", "label": "技术方案", "weight":40, "max":100},
 {"key": "service", "label": "服务承诺", "weight":10, "max":100},
 {"key": "delivery", "label": "交付能力", "weight":10, "max":100}
 ],
 "pass_threshold":60,
 "weight_mode": "weighted_sum"
}
```

> 系统初始化时预置3套模板（综合/最低价/性价比），用户在系统管理 →业务类型配置中可调整。

###7.4 自定义字段（custom_fields JSONB）

>业务可扩展性的兜底字段。不写死"标书编制/投标保证金"等具体字段名，而是预留 JSONB。

**典型自定义字段场景**：

```json
// 工程类
{
 "project_address": "某市 XX 区",
 "construction_period_days":365,
 "warranty_period_months":24,
 "cert_required": ["ISO9001", "CMMI3"]
}

//货物类
{
 "delivery_location": "某市仓库",
 "warranty_period_months":36,
 "installation_required": true
}

// 服务类
{
 "service_period_months":36,
 "service_level": "7×24",
 "on_site_required": false
}
```

**实现机制**：`custom_fields` JSONB字段 + 前端动态 schema 生成器（基于 `subject_category`决定渲染哪些字段）。

###7.5业务类型级联配置（`system.business_types`扩展）

>现有 `system.business_types` 表预留扩展点。本设计新增字段：

```sql
ALTER TABLE system.business_types
 ADD COLUMN require_project_after_award BOOLEAN NOT NULL DEFAULT FALSE,
 ADD COLUMN default_evaluation_method VARCHAR(32), -- 默认评分方法
 ADD COLUMN default_tender_type VARCHAR(32); -- 该业务类型常用采购方式
```

> 由管理员在系统管理 →业务类型配置里编辑，tender 新建时按业务类型带默认值。

---

##8. 与 FOIP现有栈的兼容

###8.1 数据层兼容

|维度 | FOIP现有约定 | 本设计遵循方式 |
|------|--------------|--------------|
| Schema归属 | `sales.*` / `project.*` / `finance.*` |全部放 `sales.*`（不出 sales域） |
| 主键 | `BIGINT PRIMARY KEY`（由 snowflake 生成） |沿用 |
|公共列 | `tenant_id` + `created_at` + `updated_at` + `deleted_at` |沿用，继承 `BaseModel` |
|唯一索引 | `uniqueIndex:uq_xxx_code,where:deleted_at IS NULL` |沿用 |
| 半结构化字段 | `JSONB DEFAULT '{}' / '[]'` | `custom_fields` / `attachments` / `criteria_scores` 等沿用 |
|货币字段 | `DECIMAL(18,2)` |沿用 `estimated_amount` / `bid_amount` / `award_amount` |
|跨模块外键 | 仅存 ID（不强制 FK约束） |沿用 `customer_id` / `participant_id` 仅存 ID |

###8.2鉴权兼容

|维度 | FOIP现有 | 本设计 |
|------|----------|--------|
|认证 | JWT (golang-jwt ^5.0) |沿用，无新增 |
|授权 | Casbin RBAC |复用，新增 `tender:*`资源类型 |
|角色 | sales_manager / sales_director / finance_manager / legal_counsel 等 |沿用，tender走现有角色即可 |
| 数据权限 | tenant_id + 数据行级 |沿用，所有查询带 `tenant_id` |

**新增 Casbin策略示例**（加载到 `system.casbin_rules`）：

```
p, sales_manager, sales/tenders, GET
p, sales_manager, sales/tenders, POST
p, sales_manager, sales/tenders/*, *
p, sales_director, sales/tenders, *
p, finance_manager, sales/tenders, GET
```

###8.3通知兼容

>复用 `system.notifications` 表，写入由现有 `NotificationService.Create` 完成。

```go
// 在 tender状态变更时调用
notificationService.Create(c, &CreateNotificationRequest{
 UserID: tender.OwnerID,
 Title: "投标中标",
 Content: fmt.Sprintf("项目 %s 已中标，中标金额 %.2f 元", tender.Code, result.AwardAmount),
 Type: "success",
 BizType: "tender",
 BizID: tender.ID,
})
```

###8.4 文件存储兼容

>复用 `system.attachments` 表 + `/data/foip/files/tenders/{tender_id}/` 本地存储路径。

- **上传方式**：前端用 Ant Design Upload组件 → `POST /api/v1/system/attachments`（现有通用上传 endpoint）→拿 attachment_id →写入 `sales_tender_documents`
- **路径**：扩展现有文件存储目录结构，新增 `tenders/{tender_id}/` 子目录（不破坏现有约定）
- **大小限制**：默认50MB/文件，可在 `config.yaml` 配置 `tender.max_attachment_size`

###8.5错误码兼容

>复用 `internal/pkg/errcode`（1000-10099编号空间）。

**本设计的新增错误码**：

```go
//招投标专属（3000-3999业务逻辑错误区间）
const (
 ErrTenderInvalidStateTransition =3010 //状态机不允许的转移
 ErrTenderSealed =3011 // 文件已封存，不可修改
 ErrTenderBidExists =3012 //同一参与方已投标
 ErrTenderEvaluationIncomplete =3013 //评标未完成，无法公布结果
 ErrTenderAwardAlreadyExists =3014 // 已存在中标结果
)
```

>错误响应格式沿用 `{code, data, message}`。

###8.6编码规则兼容

>复用 `system.code_rules` 表，tender 创建时通过 `code_engine` 生成 `TB-2026-0001`。

- **新增配置项**：`biz_type=tender`，`prefix=TB`，`date_format=YYYY`，`serial_length=4`
- **生成时机**：tender service `Create` 时调用 `CodeEngine.Generate("tender")`

---

##9. 工作量估算

>假设1 人天 =8 小时；按中级 Go + 中级 React工程师估算。

|粒度 | 子项 | 人天 | 说明 |
|------|------|-----|------|
| **数据层** |8 张表 SQL迁移 |1 |写迁移文件 +索引 |
| |8 个 GORM model |1 |沿用 BaseModel |
| | repository 层 |2 |7 个 repo（不含 templates） |
| | **小计** | **4** | |
| **API 层** |8 个 DTO request +8 个 DTO response |1 |沿用现有 dto风格 |
| |8 个 service（含状态机） |4 |状态机是难点 |
| |16 个 handler + router扩展 |2 |路由挂 `/api/v1/sales/tenders` |
| | **小计** | **7** | |
| **UI 层** |7 个页面 |6 |列表/详情/表单占大头 |
| |组件（步骤表单、版本树、评分卡） |3 | ProForm步骤表单 + 自定义 JSONB渲染 |
| |菜单 +权限接入 |0.5 |沿用现有侧边栏 |
| | **小计** | **9.5** | |
| **集成层** |跨模块衔接（to-opportunity / to-contract） |2 |调 opportunity + contract service |
| | 中标→自动立项决策落地 |1 |业务类型级联 |
| |通知中心 +审计日志接入 |1 |现有 service 调用 |
| | 文件存储扩展 |0.5 | 新增 tenders 子目录 |
| | **小计** | **4.5** | |
| **测试层** |单元测试（service +状态机） |3 |状态机100%覆盖 |
| |集成测试（跨模块） |2 | to-contract 是关键路径 |
| | E2E 测试（关键流程3 个） |2 | 创建→投标→中标→转合同 |
| | **小计** | **7** | |
| **总计** | | **32 人天** |约 **6-7 周**（1 人） |

**前置 +缓冲**：+20%（评审、回归、Bug修复） → **约38 人天**，**8 周**单人交付。

---

##10.风险 / 前置条件

| # |风险 | 影响 |应对 |
|---|------|-----|------|
|1 | **状态机分支遗漏**：中大型场景下状态转移可能存在未被枚举的边界情况（如"暂停后重启"） |业务线阻塞 |状态机版本化（`version`字段）；新增状态转移无需改代码，加配置即可；提供"管理员强制转移"接口兜底 |
|2 | **跨模块事务一致性**：中标后同时建合同 + 建商机 + 建项目，部分失败回滚困难 | 数据不一致 |引入 outbox pattern（`tender_event_outbox`临时表）+异步 worker 处理；优先保证 tender状态变更原子化 |
|3 | **评标保密性**：投标文件在开标前需封存，评标专家需脱敏 | 信息泄露 | `is_sealed` + `visibility`字段；前端按角色控制下载权限；下载审计 |
|4 | **JSONB字段查询性能**：`custom_fields` JSONB字段查询可能慢 | 用户体验 | 对常用 JSONB key 建 GIN索引；查询时走 `WHERE custom_fields @> '{"key":"val"}'` |
|5 | **标书自动生成缺失**：调研报告反直觉点6提到的"NLP解析招标文件 +模板填充"未实现 | 与"头部厂商"差距 | 本期 P0 仅做"上传+版本管理"，自动生成列为 P1，不阻塞主流程 |

---

##附录 A：设计决策摘要

> 用于跟其他 P0 模块对齐。

**P0-1招投标模块 =补齐 FOIP销售域的"中标→立项"断点（反直觉点12）**。

- ✅7 张表 +1 张配置表（评分模板），全部在 `sales` schema
- ✅11态状态机（有限枚举，可配置转移合法性）
- ✅6 种采购方式枚举（不写死工程标）
- ✅ 与现有5 模块（customers / opportunities / contracts / projects / notifications）打通
- ✅ 文件存储 /编码规则 /错误码 /鉴权全部沿用现有栈
- ⏸标书自动生成 / NLP解析 → P1
- ⏸ 与千里马等招标信息聚合平台对接 → P2

---

**文档结束**
