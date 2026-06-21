# FOIP — 业财一体化平台 系统架构设计

**文档编号：** ARCH-FOIP-2026-V2.0
**日期：** 2026-06-03
**状态：** 已修订（基于 Q1-Q9 用户决策）
**架构师：** Bob
**对应 PRD：** PRD-FOIP-2026-V1.0

---

## 目录

1. [实现方案与框架选型](#1-实现方案与框架选型)
2. [文件列表及相对路径](#2-文件列表及相对路径)
3. [数据结构与接口](#3-数据结构与接口)
4. [程序调用流程](#4-程序调用流程)
5. [任务列表](#5-任务列表)
6. [依赖包列表](#6-依赖包列表)
7. [共享知识（跨文件约定）](#7-共享知识跨文件约定)
8. [待明确事项](#8-待明确事项)

---

## 1. 实现方案与框架选型

### 1.1 整体架构概览

```
┌──────────────────────────────────────────────────────────────────────┐
│                          Nginx / Gateway                              │
├──────────────────────────────────────────────────────────────────────┤
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐  │
│  │ 销售管理  │ │ 项目管理  │ │ 财务管理  │ │ 人力资源  │ │ OA行政办公│  │
│  │  Module  │ │  Module  │ │  Module  │ │  Module  │ │  Module   │  │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘ └─────┬─────┘  │
│       │            │            │            │             │         │
│  ┌────┴────────────┴────────────┴────────────┴─────────────┴──────┐  │
│  │       共享服务层（审批引擎 / 消息中心 / License 服务）          │  │
│  └──────────────────────────────┬─────────────────────────────────┘  │
│                                 │                                     │
│  ┌──────────────────────────────┴─────────────────────────────────┐  │
│  │         系统管理模块（RBAC / 编码规则 / 配置中心）               │  │
│  └──────────────────────────────┬─────────────────────────────────┘  │
│                                 │                                     │
│  ┌──────────────────────────────┴─────────────────────────────────┐  │
│  │                    PostgreSQL + Redis + 本地文件存储             │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                       │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │               ERP 适配层（用友 NC/U8C | 金蝶云星空 | SAP S/4）  │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### 1.2 技术选型决策

#### 前端技术栈

| 技术 | 版本 | 选型理由 |
|------|------|---------|
| **Vite** | ^5.4 | 极快的 HMR 和构建速度，React 生态最佳构建工具 |
| **React** | ^18.3 | 生态成熟、社区庞大、TypeScript 支持完善 |
| **TypeScript** | ^5.5 | 类型安全，大型企业项目必备 |
| **Ant Design** | ^5.20 | 企业级后台 UI 最成熟方案，Table/Form/Tree 等复杂组件开箱即用 |
| **Ant Design ProComponents** | ^2.12 | ProTable/ProForm/ProLayout 提供开箱即用的 CRUD 页面模板，极大减少重复代码 |
| **Tailwind CSS** | ^3.4 | 原子化 CSS 快速布局，与 Ant Design 互补使用 |
| **React Router** | ^6.26 | React 生态标准路由方案 |
| **TanStack Query** | ^5.51 | 服务端状态管理，缓存/去重/重试/乐观更新，替代 Redux 处理 API 数据 |
| **Zustand** | ^4.5 | 轻量客户端状态管理，用于 UI 状态和全局偏好 |
| **React Hook Form** | ^7.52 | 高性能表单，与 ProForm 互补（复杂业务表单用 ProForm，轻量用 RHF） |
| **Zod** | ^3.23 | 运行时类型校验，前端表单校验 + API 响应校验 |
| **React Flow** | ^12.0 | 审批流可视化编排（拖拽节点 + 条件分支连线） |
| **Recharts** | ^2.12 | 轻量 React 图表库，满足看板/分析需求 |
| **dayjs** | ^1.11 | 轻量日期处理，Ant Design 内置依赖 |
| **Axios** | ^1.7 | HTTP 客户端，拦截器支持 token 刷新 |

**组件选型策略（Q9 决策）：**
- **ProComponents（ProTable/ProForm/ProLayout）** 作为 CRUD 列表页、表单页、布局的标准方案，覆盖 80% 的页面
- **经营分析看板页** 单独手写（使用 Recharts + Tailwind CSS），因为需要高度定制的可视化布局
- **审批流设计器** 使用 React Flow 实现可视化拖拽编排
- **文件上传** 使用 Ant Design Upload 组件，后端对接本地文件存储

#### 后端技术栈

| 技术 | 版本 | 选型理由 |
|------|------|---------|
| **Go** | ^1.22 | 高性能、低资源消耗、部署简单（单二进制）、并发模型优秀 |
| **Gin** | ^1.10 | 最成熟的 Go Web 框架，中间件生态丰富，性能优异 |
| **GORM** | ^1.25 | Go 生态最成熟的 ORM，支持 PostgreSQL 全部特性 |
| **Go Modules** | - | Go 原生依赖管理 |
| **JWT (golang-jwt)** | ^5.0 | 无状态认证，适合前后端分离架构 |
| **Casbin** | ^2.0 | 灵活的 RBAC/ABAC 权限引擎，支持动态策略 |
| **Zap** | ^1.27 | 高性能结构化日志 |
| **Viper** | ^1.19 | 配置管理，支持 YAML/ENV/远程配置 |
| **Wire** | ^0.6 | Google 依赖注入代码生成，编译时 DI |
| **go-expr** | ^1.16 | 表达式引擎，用于审批流条件分支求值（如 `amount > 1000000 && department == 'sales'`） |

**后端技术决策理由：**
- Go 的单二进制部署特性天然适合私有化部署场景（Q4 决策）
- 高性能低内存占用，适合中小企业的服务器资源
- 强类型 + 编译检查，降低运行时错误
- Gin 框架的中间件模型非常适合构建审批流、权限拦截、License 校验等横切关注点
- go-expr 表达式引擎支持审批流条件分支的运行时求值（Q8 决策）

#### 数据库与基础设施

| 技术 | 版本 | 选型理由 |
|------|------|---------|
| **PostgreSQL** | ^16 | 最强大的开源关系数据库，JSONB、窗口函数、CTE、行级安全等特性 |
| **Redis** | ^7 | 缓存、Session、消息队列、分布式锁 |
| **Docker Compose** | - | 私有化单机部署的标准编排方式 |

**PostgreSQL 关键特性支撑：**
- **JSONB**：存储审批流模板（可视化编排结果）、编码规则、业务类型定义、License 策略等半结构化数据
- **窗口函数 + CTE**：复杂的成本归集、利润分析、经营看板的聚合查询
- **行级安全 (RLS)**：实现多租户数据权限隔离（Q3 预留）
- **事务隔离**：确保财务数据的 ACID 特性
- **物化视图**：经营看板的预计算缓存

### 1.3 私有化部署方案（Q4 决策）

#### 部署架构

```
┌──────────────────────────────────────────────────────────┐
│                   客户服务器 (Linux / Windows)            │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │              Docker Compose Stack                    │  │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────────────┐    │  │
│  │  │ foip-web  │ │foip-server│ │   PostgreSQL 16  │    │  │
│  │  │ (Nginx)   │ │  (Go)    │ │   + Redis 7      │    │  │
│  │  └──────────┘ └──────────┘ └──────────────────┘    │  │
│  │  ┌──────────────────────────────────────────────┐  │  │
│  │  │          文件存储卷 (本地磁盘)                 │  │  │
│  │  │   /data/foip/files/                           │  │  │
│  │  │   ├── contracts/    # 合同附件                 │  │  │
│  │  │   ├── expenses/     # 报销凭证                 │  │  │
│  │  │   ├── assets/       # 资产照片                 │  │  │
│  │  │   ├── seals/        # 印章证照扫描件           │  │  │
│  │  │   └── backups/      # 自动备份                 │  │  │
│  │  └──────────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

#### 离线安装包结构

```
foip-install-v2.0.0/
├── install.sh                    # Linux 一键安装脚本
├── install.bat                   # Windows 安装脚本
├── docker-compose.prod.yml       # 生产环境编排
├── images/                       # Docker 镜像离线包
│   ├── foip-server.tar.gz
│   ├── foip-web.tar.gz
│   ├── postgres-16.tar.gz
│   └── redis-7.tar.gz
├── config.yaml.template          # 配置文件模板
├── init-db.sql                   # 数据库初始化脚本
└── license.key.example           # License 文件示例
```

#### License 授权机制

```
License 模块设计:
├── internal/license/
│   ├── license.go                # License 文件解析与验证
│   ├── signer.go                 # RSA 签名验证（服务端私钥签名，公钥内置）
│   ├── middleware.go             # License 校验中间件（过期/用户数/模块限制）
│   └── generator/                # License 生成工具（独立 CLI，内部使用）
│       └── main.go
```

**License 内容结构（JSONB 存储）：**

```json
{
  "customer_id": "CUST-2026-0001",
  "customer_name": "XX科技有限公司",
  "issued_at": "2026-06-01T00:00:00Z",
  "expires_at": "2027-06-01T00:00:00Z",
  "max_users": 100,
  "modules": ["sales", "project", "finance", "hr", "oa", "analysis", "system"],
  "features": {
    "erp_adapter": ["yonyou_u8c"],
    "multi_org": false,
    "timesheet": true
  },
  "signature": "RSA-SHA256 签名值"
}
```

**校验策略：**
- 服务启动时加载 License 文件，验证签名和有效期
- 每次 API 请求通过中间件校验（仅校验模块权限，不重复验签）
- 用户数超限时拒绝新建用户，已有用户不受影响
- License 到期前 30 天/7 天/1 天通过通知中心告警
- License 到期后服务进入只读模式（禁止写操作）

### 1.4 ERP 适配层设计（Q5 决策）

采用**策略模式**设计统一适配层，各厂商实现统一接口。

```mermaid
classDiagram
    class IERPAdapter {
        <<interface>>
        +PushVoucher(voucher VoucherData) string, error
        +SubmitExpense(expense ExpenseData) string, error
        +QueryAccount(accountCode string) AccountInfo, error
        +HealthCheck() HealthStatus, error
        +Type() string
    }

    class VoucherData {
        +Code string
        +Period string
        +VoucherDate string
        +TotalDebit int64
        +TotalCredit int64
        +Entries []VoucherEntryData
    }

    class VoucherEntryData {
        +AccountCode string
        +AccountName string
        +DrCr string
        +Amount int64
        +Summary string
    }

    class ExpenseData {
        +Code string
        +Type string
        +Amount int64
        +Currency string
        +UserID int64
        +DeptID *int64
    }

    class AccountInfo {
        +Code string
        +Name string
        +Type string
    }

    class HealthStatus {
        +OK bool
        +Message string
        +Latency int64
    }

    class YonyouNCAdapter {
        +PushVoucher(voucher VoucherData) string, error
        +SubmitExpense(expense ExpenseData) string, error
        +QueryAccount(accountCode string) AccountInfo, error
        +HealthCheck() HealthStatus, error
        +Type() string
    }

    class YonyouU8CAdapter {
        +PushVoucher(voucher VoucherData) string, error
        +SubmitExpense(expense ExpenseData) string, error
        +QueryAccount(accountCode string) AccountInfo, error
        +HealthCheck() HealthStatus, error
        +Type() string
    }

    class KingdeeCloudAdapter {
        +PushVoucher(voucher VoucherData) string, error
        +SubmitExpense(expense ExpenseData) string, error
        +QueryAccount(accountCode string) AccountInfo, error
        +HealthCheck() HealthStatus, error
        +Type() string
    }

    class SAPS4Adapter {
        +PushVoucher(voucher VoucherData) string, error
        +SubmitExpense(expense ExpenseData) string, error
        +QueryAccount(accountCode string) AccountInfo, error
        +HealthCheck() HealthStatus, error
        +Type() string
    }

    class ERPAdapterManager {
        +GetAdapter(erpType) IERPAdapter
        +RegisterAdapter(erpType, adapter)
    }

    IERPAdapter <|.. YonyouNCAdapter
    IERPAdapter <|.. YonyouU8CAdapter
    IERPAdapter <|.. KingdeeCloudAdapter
    IERPAdapter <|.. SAPS4Adapter
    ERPAdapterManager --> IERPAdapter
    IERPAdapter ..> VoucherData : uses
    IERPAdapter ..> ExpenseData : uses
    IERPAdapter ..> AccountInfo : returns
    IERPAdapter ..> HealthStatus : returns
```

**适配层核心文件：**

```
foip-server/internal/adapter/
├── erp_adapter.go               # IERPAdapter 接口定义
├── adapter_manager.go           # 适配器注册与获取
├── yonyou_nc_adapter.go         # 用友 NC 适配器
├── yonyou_u8c_adapter.go        # 用友 U8C 适配器
├── kingdee_cloud_adapter.go     # 金蝶云星空适配器
└── sap_s4_adapter.go            # SAP S/4HANA 适配器
```

### 1.5 审批流引擎增强（Q7/Q8 决策）

#### 可视化流程设计器

前端使用 **React Flow** 实现拖拽式流程设计器，设计结果序列化为 JSON Schema 存储于 `approval_template.nodes (JSONB)`。

#### 条件分支表达式引擎

后端使用 **go-expr** 实现运行时的条件表达式求值，支持以下操作数：

| 操作数 | 说明 | 示例 |
|--------|------|------|
| `amount` | 业务单据金额 | `amount > 1000000` |
| `department` | 申请人部门编码 | `department == 'sales'` |
| `role` | 申请人角色 | `role in ['manager', 'director']` |
| `biz_type` | 业务类型 | `biz_type == 'project'` |
| `custom_fields` | 自定义字段 | `custom_fields.urgency == 'high'` |

**审批流模板 JSON Schema（可视化设计器输出）：**

```json
{
  "name": "合同审批标准流程",
  "biz_type": "contract",
  "nodes": [
    {
      "id": "node-1",
      "type": "approval",
      "label": "销售经理审批",
      "position": {"x": 100, "y": 50},
      "config": {
        "approval_type": "single",
        "approver_role": "sales_manager",
        "timeout_hours": 48,
        "escalate_to_role": "sales_director"
      }
    },
    {
      "id": "node-2",
      "type": "approval",
      "label": "法务+财务会签",
      "position": {"x": 100, "y": 200},
      "config": {
        "approval_type": "countersign",
        "approver_roles": ["finance_manager", "legal_counsel"],
        "timeout_hours": 72
      }
    },
    {
      "id": "node-3",
      "type": "condition",
      "label": "金额>100万?",
      "position": {"x": 100, "y": 350},
      "config": {
        "expression": "amount > 1000000",
        "true_branch": "node-4",
        "false_branch": null
      }
    },
    {
      "id": "node-4",
      "type": "approval",
      "label": "CEO审批",
      "position": {"x": 100, "y": 500},
      "config": {
        "approval_type": "single",
        "approver_role": "ceo",
        "timeout_hours": 48
      }
    }
  ],
  "edges": [
    {"source": "node-1", "target": "node-2", "label": "通过"},
    {"source": "node-2", "target": "node-3", "label": "通过"},
    {"source": "node-3", "target": "node-4", "label": "是"},
    {"source": "node-3", "target": null, "label": "否（结束）"}
  ]
}
```

### 1.6 文件存储方案（Q6 决策）

采用**本地文件存储**，目录结构如下：

```
/data/foip/files/
├── contracts/{contract_id}/      # 合同附件
├── expenses/{expense_id}/        # 报销凭证
├── assets/{asset_id}/            # 资产照片/标签
├── seals/{seal_id}/              # 印章证照扫描件
├── avatars/{user_id}/            # 用户头像
├── announcements/{ann_id}/       # 公告附件
└── backups/                      # 数据库自动备份
    └── {YYYY-MM-DD}/
```

**文件管理约定：**
- 文件名使用 Snowflake ID + 原始扩展名，避免冲突和路径遍历
- 文件元数据（原始文件名、大小、MIME 类型、上传者）存储在数据库 `attachments` 表
- 通过 Gin 静态文件服务或专用 `/files/` 端点提供访问（经过权限校验）
- 备份策略：每日凌晨自动 pg_dump，保留最近 30 天备份

### 1.7 架构模式

| 层次 | 模式 | 说明 |
|------|------|------|
| **前端** | 功能模块化 SPA | 按七大业务模块组织路由和组件，共享公共组件和 Hooks |
| **后端** | 模块化单体 | MVP 阶段采用模块化单体架构，通过清晰的包边界实现模块隔离，后期可按模块拆分为微服务 |
| **数据库** | 单库多 Schema | 每个业务模块一个 Schema，共享 `public` Schema 存放跨模块实体 |
| **API 风格** | RESTful | 标准 REST API，统一响应格式 `{code, data, message}` |
| **认证** | JWT Bearer Token | 无状态认证，Token 有效期 24h，支持 Refresh Token |
| **权限** | RBAC（Casbin） | 功能权限 + 数据权限，策略可动态配置 |
| **审批流** | 状态机引擎 + 表达式引擎 | 支持可视化编排 + 条件分支路由 |
| **部署** | Docker Compose 单机 | 私有化部署，离线安装包 + License 授权 |
| **ERP 对接** | 策略模式适配层 | 统一接口，多厂商实现 |

### 1.8 关键决策总结

| 问题 | 决策 | 理由 |
|------|------|------|
| Q1: MVP 业务模式 | 先支持项目型，预留产品型/混合型扩展点 | 项目型最复杂，先行验证核心链路 |
| Q2: 产品型工时 | 工时管理作为可选模块，按业务类型开关 | `BusinessType.require_timesheet` 字段控制 |
| Q3: 多组织/多法人 | 单组织优先，所有表预留 `tenant_id` | 通过 PostgreSQL RLS 实现未来多租户隔离 |
| Q4: 部署方式 | **私有化部署**（Docker Compose + 离线安装包 + License） | 企业数据安全要求 |
| Q5: ERP 对接 | 统一适配层 + 用友NC/U8C、金蝶云星空、SAP S/4 | 策略模式，按需加载 |
| Q6: 文件存储 | 本地存储 + 定期备份 | 私有化部署场景最简方案 |
| Q7: 审批流可视化 | **React Flow 拖拽式流程设计器** | 所见即所得，JSON Schema 存储 |
| Q8: 条件分支 | go-expr 表达式引擎，支持金额/部门/角色等多维度 | 编译时安全，运行时高效 |
| Q9: 前端组件 | **ProComponents + 经营看板手写** | ProTable/ProForm 覆盖 80% 页面，看板定制 |

---

## 2. 文件列表及相对路径

### 2.1 前端项目结构

```
foip-web/
├── index.html                          # 入口 HTML
├── package.json                        # 依赖声明
├── tsconfig.json                       # TypeScript 配置
├── tsconfig.node.json                  # Node 环境 TS 配置
├── vite.config.ts                      # Vite 构建配置
├── tailwind.config.ts                  # Tailwind CSS 配置
├── postcss.config.js                   # PostCSS 配置
├── .env                                # 环境变量（开发）
├── .env.production                     # 环境变量（生产）
├── .eslintrc.cjs                       # ESLint 配置
├── .prettierrc                         # Prettier 配置
│
└── src/
    ├── main.tsx                        # React 入口，挂载 App
    ├── App.tsx                         # 根组件，路由 + 全局 Provider
    ├── vite-env.d.ts                   # Vite 类型声明
    │
    ├── assets/                         # 静态资源
    │   └── logo.svg                    # Logo
    │
    ├── types/                          # 全局类型定义
    │   ├── index.ts                    # 类型导出汇总
    │   ├── api.ts                      # API 响应通用类型
    │   ├── common.ts                   # 通用枚举/常量类型
    │   ├── user.ts                     # 用户/角色/权限类型
    │   ├── customer.ts                 # 客户相关类型
    │   ├── opportunity.ts              # 商机相关类型
    │   ├── quotation.ts                # 报价相关类型
    │   ├── contract.ts                 # 合同相关类型
    │   ├── project.ts                  # 项目/WBS/任务/工时类型
    │   ├── finance.ts                  # 财务相关类型（成本/收入/凭证/回款）
    │   ├── hr.ts                       # 人力资源类型
    │   ├── oa.ts                       # OA 行政办公类型（公告/考勤/会议室/资产/印章/用车/接待）
    │   ├── system.ts                   # 系统管理类型（审批流/编码规则/消息/License）
    │   └── erp.ts                      # ERP 适配相关类型
    │
    ├── config/                         # 前端配置
    │   ├── index.ts                    # 配置导出
    │   ├── routes.tsx                   # 路由配置（按七大模块组织）
    │   ├── menu.tsx                    # 侧边栏菜单配置
    │   └── constants.ts               # 前端常量（日期格式、分页默认值等）
    │
    ├── stores/                         # Zustand 状态管理
    │   ├── index.ts                    # Store 导出
    │   ├── useAuthStore.ts             # 认证状态（token, userInfo）
    │   ├── useAppStore.ts              # 全局 UI 状态（侧边栏折叠、主题）
    │   └── useNotificationStore.ts     # 通知状态
    │
    ├── hooks/                          # 自定义 Hooks
    │   ├── index.ts                    # Hooks 导出
    │   ├── useAuth.ts                  # 认证相关 Hook
    │   ├── usePermission.ts            # 权限判断 Hook
    │   ├── usePagination.ts            # 分页参数 Hook
    │   └── useDebounce.ts              # 防抖 Hook
    │
    ├── services/                       # API 请求层（TanStack Query + Axios）
    │   ├── index.ts                    # 统一导出
    │   ├── request.ts                  # Axios 实例 + 拦截器
    │   ├── auth.ts                     # 认证 API（登录/登出/刷新 Token）
    │   ├── customer.ts                 # 客户 API
    │   ├── opportunity.ts              # 商机 API
    │   ├── quotation.ts                # 报价 API
    │   ├── contract.ts                 # 合同 API
    │   ├── project.ts                  # 项目/WBS/任务 API
    │   ├── timesheet.ts                # 工时 API
    │   ├── cost.ts                     # 成本归集 API
    │   ├── expense.ts                  # 费用报销 API
    │   ├── revenue.ts                  # 收入确认 API
    │   ├── voucher.ts                  # 凭证 API
    │   ├── payment.ts                  # 回款 API
    │   ├── employee.ts                 # 员工 API
    │   ├── organization.ts             # 组织架构 API
    │   ├── role.ts                     # 角色权限 API
    │   ├── approval.ts                 # 审批流 API（含流程设计器数据）
    │   ├── notification.ts             # 消息通知 API
    │   ├── codeRule.ts                 # 编码规则 API
    │   ├── dashboard.ts                # 经营看板 API
    │   ├── config.ts                   # 系统配置 API
    │   ├── license.ts                  # License 信息 API
    │   ├── erp.ts                      # ERP 适配 API
    │   ├── announcement.ts             # 公告 API
    │   ├── attendance.ts               # 考勤 API
    │   ├── meetingRoom.ts              # 会议室 API
    │   ├── asset.ts                    # 资产 API
    │   ├── seal.ts                     # 印章证照 API
    │   ├── vehicle.ts                  # 公务用车 API
    │   └── reception.ts                # 接待管理 API
    │
    ├── pages/                          # 页面组件（按七大模块组织）
    │   ├── login/                      # 登录页
    │   │   └── LoginPage.tsx
    │   ├── dashboard/                  # 首页/工作台
    │   │   └── DashboardPage.tsx
    │   │
    │   ├── sales/                      # 销售管理模块
    │   │   ├── customer/               # 客户管理
    │   │   │   ├── CustomerList.tsx    # 客户列表页（ProTable）
    │   │   │   └── CustomerDetail.tsx  # 客户详情页（含联系人）
    │   │   ├── opportunity/            # 商机管理
    │   │   │   ├── OpportunityList.tsx # 商机列表页（ProTable）
    │   │   │   └── OpportunityDetail.tsx # 商机详情页
    │   │   ├── quotation/              # 报价管理
    │   │   │   ├── QuotationList.tsx   # 报价列表页（ProTable）
    │   │   │   └── QuotationDetail.tsx # 报价详情/编辑页
    │   │   └── contract/               # 合同管理
    │   │       ├── ContractList.tsx    # 合同列表页（ProTable）
    │   │       └── ContractDetail.tsx  # 合同详情页
    │   │
    │   ├── project/                    # 项目管理模块
    │   │   ├── initiation/             # 立项管理
    │   │   │   ├── InitiationList.tsx  # 立项列表页（ProTable）
    │   │   │   └── InitiationForm.tsx  # 立项申请页（ProForm）
    │   │   ├── wbs/                    # WBS / 任务管理
    │   │   │   ├── ProjectWbs.tsx      # 项目 WBS 页（树形+甘特图）
    │   │   │   └── TaskDetail.tsx      # 任务详情页
    │   │   └── timesheet/              # 工时填报
    │   │       ├── TimesheetEntry.tsx  # 工时填报页
    │   │       └── TimesheetApproval.tsx # 工时审批页
    │   │
    │   ├── finance/                    # 财务管理模块
    │   │   ├── expense/                # 费用报销
    │   │   │   ├── ExpenseList.tsx     # 报销列表（ProTable）
    │   │   │   └── ExpenseForm.tsx     # 报销申请（ProForm）
    │   │   ├── revenue/                # 收入确认
    │   │   │   └── RevenueList.tsx     # 收入确认列表（ProTable）
    │   │   ├── voucher/                # 凭证管理
    │   │   │   ├── VoucherList.tsx     # 凭证列表（ProTable）
    │   │   │   └── VoucherDetail.tsx   # 凭证详情
    │   │   └── payment/                # 回款管理
    │   │       └── PaymentList.tsx     # 回款列表（ProTable）
    │   │
    │   ├── hr/                         # 人力资源模块
    │   │   ├── employee/               # 员工管理
    │   │   │   ├── EmployeeList.tsx    # 员工列表（ProTable）
    │   │   │   └── EmployeeDetail.tsx  # 员工详情
    │   │   └── organization/           # 组织架构
    │   │       └── OrgTree.tsx         # 组织架构树
    │   │
    │   ├── oa/                         # OA 行政办公模块（新增）
    │   │   ├── announcement/           # 公告管理
    │   │   │   ├── AnnouncementList.tsx   # 公告列表（ProTable）
    │   │   │   └── AnnouncementForm.tsx   # 公告发布/编辑（ProForm）
    │   │   ├── attendance/             # 考勤管理
    │   │   │   ├── AttendanceRecord.tsx   # 打卡记录
    │   │   │   ├── LeaveForm.tsx          # 请假申请（ProForm）
    │   │   │   ├── OvertimeForm.tsx       # 加班申请（ProForm）
    │   │   │   ├── BusinessTripForm.tsx   # 出差申请（ProForm）
    │   │   │   └── AttendanceReport.tsx   # 考勤统计报表
    │   │   ├── meetingRoom/            # 会议室管理
    │   │   │   ├── MeetingRoomList.tsx    # 会议室列表
    │   │   │   ├── MeetingRoomForm.tsx    # 会议室配置
    │   │   │   ├── BookingCalendar.tsx    # 预约日历视图
    │   │   │   └── BookingForm.tsx        # 预约申请
    │   │   ├── asset/                  # 资产管理
    │   │   │   ├── AssetList.tsx         # 资产列表（ProTable）
    │   │   │   ├── AssetForm.tsx         # 资产入库/编辑（ProForm）
    │   │   │   ├── AssetBorrow.tsx       # 领用/归还操作
    │   │   │   └── AssetInventory.tsx    # 盘点任务
    │   │   ├── seal/                   # 印章证照管理
    │   │   │   ├── SealList.tsx          # 印章证照列表（ProTable）
    │   │   │   ├── SealForm.tsx          # 印章证照登记（ProForm）
    │   │   │   └── SealBorrow.tsx        # 借用申请
    │   │   ├── vehicle/                # 公务用车
    │   │   │   ├── VehicleList.tsx       # 车辆列表
    │   │   │   ├── VehicleForm.tsx       # 车辆登记
    │   │   │   ├── DispatchForm.tsx      # 调度申请
    │   │   │   └── DriverSchedule.tsx    # 司机排班
    │   │   └── reception/              # 接待管理
    │   │       ├── ReceptionList.tsx     # 接待列表（ProTable）
    │   │       └── ReceptionForm.tsx     # 接待申请（ProForm，联动会议室+用车+用餐）
    │   │
    │   ├── analysis/                   # 经营分析模块
    │   │   └── dashboard/
    │   │       └── BusinessDashboard.tsx # 经营看板（手写定制布局）
    │   │
    │   └── system/                     # 系统管理模块
    │       ├── role/                   # 角色权限
    │       │   └── RoleConfig.tsx      # 角色权限配置
    │       ├── approval/               # 审批流配置
    │       │   ├── ApprovalTemplateList.tsx  # 审批流模板列表
    │       │   └── ApprovalDesigner.tsx      # 可视化流程设计器（React Flow）
    │       ├── codeRule/               # 编码规则
    │       │   └── CodeRuleConfig.tsx  # 编码规则配置
    │       ├── config/                 # 系统配置
    │       │   ├── BusinessTypeConfig.tsx # 业务类型配置
    │       │   └── LicenseInfo.tsx        # License 信息与激活
    │       ├── erp/                    # ERP 适配配置
    │       │   └── ErpAdapterConfig.tsx   # ERP 连接配置与测试
    │       └── notification/           # 消息中心
    │           └── NotificationCenter.tsx # 消息通知中心
    │
    └── components/                     # 公共组件
        ├── layout/                     # 布局组件
        │   ├── AppLayout.tsx           # 主布局（ProLayout + 侧边栏+顶栏+内容区）
        │   ├── Sidebar.tsx             # 侧边栏
        │   └── Header.tsx              # 顶栏
        ├── common/                     # 通用组件
        │   ├── PageContainer.tsx       # 页面容器（面包屑+标题+内容）
        │   ├── SearchForm.tsx          # 通用搜索表单
        │   ├── StatusTag.tsx           # 状态标签
        │   ├── AmountDisplay.tsx       # 金额显示（元，千分位）
        │   ├── ConfirmButton.tsx       # 确认按钮（带二次确认弹窗）
        │   ├── EmptyState.tsx          # 空状态占位
        │   └── ReadTracker.tsx         # 已读/未读追踪组件（公告）
        ├── business/                   # 业务组件
        │   ├── ApprovalActions.tsx     # 审批操作按钮组
        │   ├── ApprovalTimeline.tsx    # 审批时间线
        │   ├── BusinessTypeSelector.tsx # 业务类型选择器
        │   ├── OrgTreeSelect.tsx       # 组织架构树选择
        │   ├── UserSelect.tsx          # 用户选择器
        │   ├── ProjectSelect.tsx       # 项目选择器
        │   ├── FileUpload.tsx          # 文件上传（合同附件等）
        │   └── ResourceConflictCheck.tsx # 资源冲突检测提示（会议室/车辆）
        └── chart/                      # 图表组件
            ├── SummaryCard.tsx         # 指标卡片
            ├── TrendChart.tsx          # 趋势图
            └── PieDonutChart.tsx       # 饼图/环形图
```

### 2.2 后端项目结构

```
foip-server/
├── go.mod                              # Go Module 声明
├── go.sum                              # 依赖校验
├── Dockerfile                          # Docker 构建
├── docker-compose.yml                  # 本地开发环境
├── docker-compose.prod.yml             # 生产部署编排
├── config.yaml                         # 默认配置文件
├── config.prod.yaml.template           # 生产配置模板
│
├── cmd/
│   ├── server/
│   │   └── main.go                     # 服务入口，依赖注入，启动 HTTP Server
│   └── license-gen/
│       └── main.go                     # License 生成工具（内部 CLI）
│
├── internal/
│   ├── config/                         # 配置加载
│   │   └── config.go                   # Viper 配置结构体 + 加载逻辑
│   │
│   ├── middleware/                     # HTTP 中间件
│   │   ├── auth.go                     # JWT 认证中间件
│   │   ├── permission.go               # RBAC 权限中间件
│   │   ├── license.go                  # License 校验中间件
│   │   ├── logger.go                   # 请求日志中间件
│   │   ├── recovery.go                 # Panic 恢复中间件
│   │   └── cors.go                     # CORS 中间件
│   │
│   ├── router/                         # 路由注册
│   │   └── router.go                   # 统一路由注册（按七大模块分组）
│   │
│   ├── model/                          # 数据模型（GORM）
│   │   ├── base.go                     # 基础模型（ID, CreatedAt, UpdatedAt, DeletedAt, TenantID）
│   │   ├── user.go                     # 用户
│   │   ├── role.go                     # 角色
│   │   ├── permission.go               # 权限策略
│   │   ├── organization.go             # 组织/部门
│   │   ├── employee.go                 # 员工
│   │   ├── rate.go                     # 费率
│   │   ├── customer.go                 # 客户
│   │   ├── contact.go                  # 联系人
│   │   ├── opportunity.go              # 商机
│   │   ├── quotation.go                # 报价单 + 报价明细
│   │   ├── contract.go                 # 合同
│   │   ├── project.go                  # 项目/立项
│   │   ├── wbs.go                      # WBS 节点
│   │   ├── task.go                     # 任务
│   │   ├── timesheet.go                # 工时记录
│   │   ├── milestone.go                # 里程碑
│   │   ├── expense.go                  # 费用报销
│   │   ├── cost_record.go              # 成本归集记录
│   │   ├── revenue_record.go           # 收入确认记录
│   │   ├── voucher.go                  # 记账凭证
│   │   ├── payment.go                  # 回款记录
│   │   ├── approval_template.go        # 审批流模板（含可视化编排 JSON）
│   │   ├── approval_instance.go        # 审批实例
│   │   ├── code_rule.go                # 编码规则
│   │   ├── business_type.go            # 业务类型定义
│   │   ├── notification.go             # 消息通知
│   │   ├── audit_log.go                # 审计日志
│   │   ├── attachment.go               # 附件/文件元数据
│   │   ├── license.go                  # License 信息
│   │   ├── announcement.go             # 公告
│   │   ├── announcement_read.go        # 公告已读记录
│   │   ├── attendance.go               # 考勤打卡记录
│   │   ├── leave.go                    # 请假申请
│   │   ├── overtime.go                 # 加班申请
│   │   ├── business_trip.go            # 出差申请
│   │   ├── meeting_room.go             # 会议室
│   │   ├── meeting_booking.go          # 会议室预约
│   │   ├── meeting_equipment.go        # 会议室设备
│   │   ├── asset.go                    # 固定资产
│   │   ├── asset_borrow.go             # 资产领用/归还记录
│   │   ├── asset_inventory.go          # 盘点任务与结果
│   │   ├── seal.go                     # 印章/证照
│   │   ├── seal_borrow.go              # 印章证照借用记录
│   │   ├── vehicle.go                  # 车辆信息
│   │   ├── vehicle_dispatch.go         # 车辆调度记录
│   │   ├── driver.go                   # 司机信息
│   │   ├── driver_schedule.go          # 司机排班
│   │   ├── reception.go                # 接待申请
│   │   └── reception_resource.go       # 接待资源关联（会议室/车辆/用餐）
│   │
│   ├── repository/                     # 数据访问层（GORM 查询封装）
│   │   ├── user_repo.go
│   │   ├── role_repo.go
│   │   ├── organization_repo.go
│   │   ├── employee_repo.go
│   │   ├── customer_repo.go
│   │   ├── opportunity_repo.go
│   │   ├── quotation_repo.go
│   │   ├── contract_repo.go
│   │   ├── project_repo.go
│   │   ├── wbs_repo.go
│   │   ├── task_repo.go
│   │   ├── timesheet_repo.go
│   │   ├── expense_repo.go
│   │   ├── cost_repo.go
│   │   ├── revenue_repo.go
│   │   ├── voucher_repo.go
│   │   ├── payment_repo.go
│   │   ├── approval_repo.go
│   │   ├── code_rule_repo.go
│   │   ├── notification_repo.go
│   │   ├── audit_repo.go
│   │   ├── attachment_repo.go
│   │   ├── license_repo.go
│   │   ├── announcement_repo.go
│   │   ├── attendance_repo.go
│   │   ├── meeting_room_repo.go
│   │   ├── asset_repo.go
│   │   ├── seal_repo.go
│   │   ├── vehicle_repo.go
│   │   └── reception_repo.go
│   │
│   ├── service/                        # 业务逻辑层
│   │   ├── auth_service.go             # 认证服务（登录/Token 刷新）
│   │   ├── user_service.go             # 用户管理
│   │   ├── role_service.go             # 角色权限服务
│   │   ├── org_service.go              # 组织架构服务
│   │   ├── employee_service.go         # 员工管理服务
│   │   ├── rate_service.go             # 费率管理
│   │   ├── customer_service.go         # 客户管理
│   │   ├── opportunity_service.go      # 商机管理
│   │   ├── quotation_service.go        # 报价服务（含毛利测算）
│   │   ├── contract_service.go         # 合同管理
│   │   ├── project_service.go          # 项目/立项服务
│   │   ├── wbs_service.go              # WBS 服务
│   │   ├── task_service.go             # 任务管理
│   │   ├── timesheet_service.go        # 工时填报/审批
│   │   ├── expense_service.go          # 费用报销
│   │   ├── cost_service.go             # 成本归集服务
│   │   ├── revenue_service.go          # 收入确认服务
│   │   ├── voucher_service.go          # 凭证生成与推送（调用 ERP 适配层）
│   │   ├── payment_service.go          # 回款管理
│   │   ├── approval_engine.go          # 审批流引擎（状态机 + 条件分支）
│   │   ├── code_rule_service.go        # 编码规则引擎
│   │   ├── notification_service.go     # 消息通知服务
│   │   ├── dashboard_service.go        # 经营看板数据聚合
│   │   ├── business_type_service.go    # 业务类型配置服务
│   │   ├── audit_service.go            # 审计日志服务
│   │   ├── attachment_service.go       # 文件管理服务
│   │   ├── license_service.go          # License 验证与激活服务
│   │   ├── announcement_service.go     # 公告管理服务
│   │   ├── attendance_service.go       # 考勤管理服务
│   │   ├── meeting_room_service.go     # 会议室管理 + 冲突检测
│   │   ├── asset_service.go            # 资产管理服务
│   │   ├── seal_service.go             # 印章证照管理服务
│   │   ├── vehicle_service.go          # 公务用车调度服务
│   │   └── reception_service.go        # 接待管理服务（资源联动）
│   │
│   ├── handler/                        # HTTP 处理层（Controller）
│   │   ├── auth_handler.go
│   │   ├── user_handler.go
│   │   ├── role_handler.go
│   │   ├── org_handler.go
│   │   ├── employee_handler.go
│   │   ├── customer_handler.go
│   │   ├── opportunity_handler.go
│   │   ├── quotation_handler.go
│   │   ├── contract_handler.go
│   │   ├── project_handler.go
│   │   ├── wbs_handler.go
│   │   ├── task_handler.go
│   │   ├── timesheet_handler.go
│   │   ├── expense_handler.go
│   │   ├── cost_handler.go
│   │   ├── revenue_handler.go
│   │   ├── voucher_handler.go
│   │   ├── payment_handler.go
│   │   ├── approval_handler.go
│   │   ├── code_rule_handler.go
│   │   ├── notification_handler.go
│   │   ├── dashboard_handler.go
│   │   ├── config_handler.go
│   │   ├── license_handler.go
│   │   ├── announcement_handler.go
│   │   ├── attendance_handler.go
│   │   ├── meeting_room_handler.go
│   │   ├── asset_handler.go
│   │   ├── seal_handler.go
│   │   ├── vehicle_handler.go
│   │   └── reception_handler.go
│   │
│   ├── dto/                            # 数据传输对象
│   │   ├── request/                    # 请求 DTO
│   │   │   ├── auth_request.go
│   │   │   ├── user_request.go
│   │   │   ├── customer_request.go
│   │   │   ├── opportunity_request.go
│   │   │   ├── quotation_request.go
│   │   │   ├── contract_request.go
│   │   │   ├── project_request.go
│   │   │   ├── wbs_request.go
│   │   │   ├── task_request.go
│   │   │   ├── timesheet_request.go
│   │   │   ├── expense_request.go
│   │   │   ├── revenue_request.go
│   │   │   ├── payment_request.go
│   │   │   ├── approval_request.go
│   │   │   ├── common.go              # 分页/排序/搜索通用请求
│   │   │   ├── config_request.go
│   │   │   ├── license_request.go
│   │   │   ├── announcement_request.go
│   │   │   ├── attendance_request.go
│   │   │   ├── meeting_room_request.go
│   │   │   ├── asset_request.go
│   │   │   ├── seal_request.go
│   │   │   ├── vehicle_request.go
│   │   │   └── reception_request.go
│   │   └── response/                   # 响应 DTO
│   │       ├── common.go              # 统一响应 {Code, Data, Message}
│   │       ├── user_response.go
│   │       ├── customer_response.go
│   │       ├── opportunity_response.go
│   │       ├── quotation_response.go
│   │       ├── contract_response.go
│   │       ├── project_response.go
│   │       ├── wbs_response.go
│   │       ├── task_response.go
│   │       ├── timesheet_response.go
│   │       ├── expense_response.go
│   │       ├── revenue_response.go
│   │       ├── voucher_response.go
│   │       ├── payment_response.go
│   │       ├── dashboard_response.go
│   │       ├── config_response.go
│   │       ├── license_response.go
│   │       ├── announcement_response.go
│   │       ├── attendance_response.go
│   │       ├── meeting_room_response.go
│   │       ├── asset_response.go
│   │       ├── seal_response.go
│   │       ├── vehicle_response.go
│   │       └── reception_response.go
│   │
│   ├── engine/                         # 核心引擎（独立可测试）
│   │   ├── approval_engine.go          # 审批状态机引擎（含条件分支求值）
│   │   ├── condition_engine.go         # 条件表达式引擎（go-expr 封装）
│   │   ├── code_engine.go              # 编码生成引擎
│   │   ├── cost_engine.go              # 成本计算引擎
│   │   └── revenue_engine.go           # 收入确认引擎
│   │
│   ├── adapter/                        # 外部系统适配层（新增）
│   │   ├── erp_adapter.go             # IERPAdapter 接口定义
│   │   ├── adapter_manager.go         # 适配器注册与获取
│   │   ├── yonyou_nc_adapter.go       # 用友 NC 适配器
│   │   ├── yonyou_u8c_adapter.go      # 用友 U8C 适配器
│   │   ├── kingdee_cloud_adapter.go   # 金蝶云星空适配器
│   │   └── sap_s4_adapter.go          # SAP S/4HANA 适配器
│   │
│   ├── license/                        # License 模块（新增）
│   │   ├── license.go                 # License 文件解析与验证
│   │   ├── signer.go                  # RSA 签名验证
│   │   └── middleware.go              # License 校验中间件
│   │
│   └── pkg/                            # 内部工具包
│       ├── response/                   # 统一响应工具
│       │   └── response.go
│       ├── errcode/                    # 错误码定义
│       │   └── errcode.go
│       ├── jwt/                        # JWT 工具
│       │   └── jwt.go
│       ├── validator/                  # 参数校验
│       │   └── validator.go
│       ├── snowflake/                  # 雪花 ID 生成
│       │   └── snowflake.go
│       ├── pagination/                 # 分页工具
│       │   └── pagination.go
│       └── fileutil/                   # 文件工具（新增）
│           └── fileutil.go            # 文件存储/读取/路径安全校验
│
├── migrations/                         # 数据库迁移（SQL 文件）
│   ├── 001_init_schema.sql            # 初始表结构（全部核心表 + OA 表 + erp_resp_id）
│   ├── 002_outbox_and_shared.sql      # 发件箱与共享参数表
│   ├── 003_config_engine.sql          # 编码规则与配置引擎表
│   └── 004_p0_modules.sql             # P0 模块表（合同/预算/费用/项目管理）
│
└── scripts/                            # 脚本
    ├── gen_jwt_secret.sh               # JWT 密钥生成
    ├── backup_db.sh                    # 数据库备份脚本
    └── build_offline.sh               # 离线安装包构建脚本
```

---

## 3. 数据结构与接口

### 3.1 核心数据模型（ER 图）

```mermaid
erDiagram
    %% ========== 系统管理 ==========
    User ||--o{ UserRole : has
    User }o--|| Organization : belongs_to
    User ||--o{ ApprovalAction : performs
    User ||--o{ Notification : receives
    User ||--o{ AuditLog : generates

    Role ||--o{ UserRole : assigned
    Role ||--o{ RolePermission : has

    Organization ||--o{ Organization : parent
    Organization ||--o{ Employee : has

    BusinessType ||--o{ Project : configures
    BusinessType ||--o{ CodeRule : uses

    ApprovalTemplate ||--o{ ApprovalInstance : generates
    ApprovalTemplate ||--o{ ApprovalNode : contains

    %% ========== License ==========
    License ||--o{ LicenseModule : includes

    %% ========== 人力资源 ==========
    Employee ||--o{ Rate : has
    Employee }o--|| Organization : belongs_to
    Employee ||--o{ Timesheet : fills
    Employee ||--o{ Expense : submits
    Employee ||--o{ Attendance : clocks

    Rate }o--|| Employee : for

    %% ========== 销售管理 ==========
    Customer ||--o{ Contact : has
    Customer ||--o{ Opportunity : generates
    Customer ||--o{ Contract : signs

    Opportunity ||--o{ Quotation : produces
    Opportunity }o--|| Customer : belongs_to

    Quotation ||--o{ QuotationItem : contains
    Quotation ||--o| Contract : converts_to

    Contract ||--o| Opportunity : from
    Contract ||--|| Project : creates
    Contract ||--o{ Payment : receives

    %% ========== 项目管理 ==========
    Project ||--o{ WBS : decomposed_into
    Project }o--|| Contract : from
    Project ||--o{ Milestone : has
    Project ||--o{ CostRecord : accumulates

    WBS ||--o{ WBS : parent
    WBS ||--o{ Task : contains

    Task ||--o{ Timesheet : tracked_by
    Task }o--|| WBS : belongs_to

    Timesheet }o--|| Task : for
    Timesheet }o--|| Employee : by

    Milestone ||--o{ RevenueRecord : triggers

    %% ========== 财务管理 ==========
    Timesheet ||--o{ CostRecord : generates
    Expense ||--o{ CostRecord : generates

    CostRecord }o--|| Project : charged_to
    CostRecord ||--o| VoucherItem : maps_to

    RevenueRecord }o--|| Contract : from
    RevenueRecord ||--o| VoucherItem : maps_to

    Voucher ||--o{ VoucherItem : contains

    Payment }o--|| Contract : against

    ApprovalInstance ||--o{ Contract : approves
    ApprovalInstance ||--o{ Project : approves
    ApprovalInstance ||--o{ Expense : approves
    ApprovalInstance ||--o{ Timesheet : approves
    ApprovalInstance ||--o{ Leave : approves
    ApprovalInstance ||--o{ Overtime : approves
    ApprovalInstance ||--o{ BusinessTrip : approves
    ApprovalInstance ||--o{ MeetingBooking : approves
    ApprovalInstance ||--o{ AssetBorrow : approves
    ApprovalInstance ||--o{ SealBorrow : approves
    ApprovalInstance ||--o{ VehicleDispatch : approves
    ApprovalInstance ||--o{ Reception : approves

    %% ========== OA 行政办公 ==========
    Announcement ||--o{ AnnouncementRead : tracked_by
    Announcement }o--|| User : published_by

    Employee ||--o{ Leave : applies
    Employee ||--o{ Overtime : applies
    Employee ||--o{ BusinessTrip : applies

    MeetingRoom ||--o{ MeetingEquipment : has
    MeetingRoom ||--o{ MeetingBooking : reserved
    MeetingBooking }o--|| User : booked_by

    Asset ||--o{ AssetBorrow : borrowed
    Asset ||--o{ AssetInventory : inventoried
    Asset }o--|| Organization : belongs_to

    Seal ||--o{ SealBorrow : borrowed
    SealBorrow }o--|| User : borrowed_by

    Vehicle ||--o{ VehicleDispatch : dispatched
    VehicleDispatch }o--|| Driver : driven_by
    Driver ||--o{ DriverSchedule : scheduled

    Reception ||--o{ ReceptionResource : links
    Reception }o--|| User : applied_by

    %% ========== ERP 适配 ==========
    ERPConfig ||--o{ Voucher : pushes_to

    %% ========== 审计 ==========
    AuditLog }o--|| User : by
```

### 3.2 OA 行政办公域实体定义

```mermaid
classDiagram
    class Announcement {
        +int64 ID
        +string Title
        +string Content
        +string Type
        +string Status
        +bool IsTop
        +int64 PublisherID
        +jsonb VisibleDepts
        +jsonb VisibleRoles
        +time PublishedAt
        +time RevokedAt
    }

    class AnnouncementRead {
        +int64 ID
        +int64 AnnouncementID
        +int64 UserID
        +time ReadAt
    }

    class Attendance {
        +int64 ID
        +int64 EmployeeID
        +date WorkDate
        +time ClockIn
        +time ClockOut
        +string ClockInType
        +string ClockOutType
        +string Status
    }

    class Leave {
        +int64 ID
        +string Code
        +int64 EmployeeID
        +string LeaveType
        +date StartDate
        +date EndDate
        +decimal Days
        +string Reason
        +string Status
    }

    class Overtime {
        +int64 ID
        +string Code
        +int64 EmployeeID
        +date WorkDate
        +decimal Hours
        +string Reason
        +string Status
    }

    class BusinessTrip {
        +int64 ID
        +string Code
        +int64 EmployeeID
        +date StartDate
        +date EndDate
        +string Destination
        +string Purpose
        +decimal EstimatedCost
        +string Status
    }

    class MeetingRoom {
        +int64 ID
        +string Name
        +string Location
        +int Capacity
        +string Status
        +jsonb Facilities
    }

    class MeetingEquipment {
        +int64 ID
        +int64 RoomID
        +string Name
        +string Status
    }

    class MeetingBooking {
        +int64 ID
        +int64 RoomID
        +int64 UserID
        +string Title
        +date BookingDate
        +time StartTime
        +time EndTime
        +string Status
    }

    class Asset {
        +int64 ID
        +string Code
        +string Name
        +string Category
        +string Model
        +int64 OrgID
        +int64 CustodianID
        +string Status
        +decimal OriginalValue
        +date PurchaseDate
        +string Location
        +string Barcode
    }

    class AssetBorrow {
        +int64 ID
        +int64 AssetID
        +int64 UserID
        +string Type
        +date BorrowDate
        +date ExpectedReturnDate
        +date ActualReturnDate
        +string Status
    }

    class AssetInventory {
        +int64 ID
        +string TaskName
        +int64 OrgID
        +date StartDate
        +date EndDate
        +string Status
        +jsonb Result
    }

    class Seal {
        +int64 ID
        +string Name
        +string Type
        +string Code
        +int64 CustodianID
        +string Status
        +string Location
    }

    class SealBorrow {
        +int64 ID
        +string Code
        +int64 SealID
        +int64 UserID
        +string Purpose
        +date BorrowDate
        +date ExpectedReturnDate
        +date ActualReturnDate
        +string Status
        +jsonb Attachments
    }

    class Vehicle {
        +int64 ID
        +string PlateNumber
        +string Brand
        +string Model
        +string Type
        +int Seats
        +string Status
        +decimal CurrentMileage
    }

    class Driver {
        +int64 ID
        +string Name
        +string LicenseType
        +string Phone
        +string Status
    }

    class DriverSchedule {
        +int64 ID
        +int64 DriverID
        +date WorkDate
        +string Shift
        +string Status
    }

    class VehicleDispatch {
        +int64 ID
        +string Code
        +int64 VehicleID
        +int64 DriverID
        +int64 UserID
        +date UseDate
        +time StartTime
        +time EndTime
        +string Destination
        +string Purpose
        +decimal StartMileage
        +decimal EndMileage
        +decimal Cost
        +string Status
    }

    class Reception {
        +int64 ID
        +string Code
        +int64 UserID
        +string VisitorOrg
        +string VisitorNames
        +int VisitorCount
        +date ReceptionDate
        +time StartTime
        +time EndTime
        +string Purpose
        +bool NeedMeetingRoom
        +bool NeedVehicle
        +bool NeedDining
        +string Status
    }

    class ReceptionResource {
        +int64 ID
        +int64 ReceptionID
        +string ResourceType
        +int64 ResourceID
        +string Status
    }

    Announcement --> AnnouncementRead : tracked_by
    MeetingRoom --> MeetingEquipment : has
    MeetingRoom --> MeetingBooking : reserved
    Asset --> AssetBorrow : borrowed
    Asset --> AssetInventory : inventoried
    Seal --> SealBorrow : borrowed
    Vehicle --> VehicleDispatch : dispatched
    VehicleDispatch --> Driver : driven_by
    Driver --> DriverSchedule : scheduled
    Reception --> ReceptionResource : links
```

### 3.3 核心 API 契约

#### 通用约定

```
Base URL: /api/v1
Content-Type: application/json
Authorization: Bearer <jwt_token>
```

**统一响应格式：**

```json
{
  "code": 0,
  "data": {},
  "message": "success"
}
```

**分页请求/响应：**

```json
// Request
{ "page": 1, "page_size": 20, "sort_by": "created_at", "sort_order": "desc", "filters": {} }

// Response
{ "code": 0, "data": { "list": [], "total": 100, "page": 1, "page_size": 20 }, "message": "success" }
```

#### 认证模块

| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/auth/login` | 用户登录 |
| POST | `/auth/refresh` | 刷新 Token |
| POST | `/auth/logout` | 登出 |
| GET | `/auth/me` | 获取当前用户信息 |

#### 销售管理模块

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/customers` | 客户列表（分页+搜索） |
| POST | `/customers` | 创建客户 |
| GET | `/customers/:id` | 客户详情 |
| PUT | `/customers/:id` | 更新客户 |
| DELETE | `/customers/:id` | 删除客户 |
| GET | `/customers/:id/contacts` | 客户联系人列表 |
| POST | `/customers/:id/contacts` | 添加联系人 |
| GET | `/opportunities` | 商机列表 |
| POST | `/opportunities` | 创建商机 |
| GET | `/opportunities/:id` | 商机详情 |
| PUT | `/opportunities/:id` | 更新商机（含阶段推进） |
| PUT | `/opportunities/:id/lost` | 标记输单 |
| GET | `/quotations` | 报价单列表 |
| POST | `/quotations` | 创建报价单 |
| GET | `/quotations/:id` | 报价单详情（含毛利测算） |
| PUT | `/quotations/:id` | 更新报价单 |
| POST | `/quotations/:id/submit` | 提交报价审批 |
| GET | `/contracts` | 合同列表 |
| POST | `/contracts` | 创建合同 |
| GET | `/contracts/:id` | 合同详情 |
| PUT | `/contracts/:id` | 更新合同 |
| POST | `/contracts/:id/submit` | 提交合同审批 |

#### 项目管理模块

| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/projects` | 创建立项 |
| GET | `/projects` | 项目列表 |
| GET | `/projects/:id` | 项目详情 |
| PUT | `/projects/:id` | 更新项目 |
| POST | `/projects/:id/submit` | 提交立项审批 |
| GET | `/projects/:id/wbs` | 项目 WBS 树 |
| POST | `/projects/:id/wbs` | 添加 WBS 节点 |
| PUT | `/wbs/:id` | 更新 WBS 节点 |
| DELETE | `/wbs/:id` | 删除 WBS 节点 |
| GET | `/wbs/:id/tasks` | WBS 下的任务列表 |
| POST | `/tasks` | 创建任务 |
| GET | `/tasks/:id` | 任务详情 |
| PUT | `/tasks/:id` | 更新任务 |
| PUT | `/tasks/:id/status` | 更新任务状态 |
| POST | `/timesheets` | 填报工时 |
| GET | `/timesheets` | 工时列表 |
| PUT | `/timesheets/:id` | 修改工时 |
| POST | `/timesheets/:id/submit` | 提交工时审批 |
| GET | `/timesheets/approvals` | 待审批工时列表 |
| POST | `/timesheets/:id/approve` | 审批工时 |
| POST | `/timesheets/:id/reject` | 驳回工时 |

#### 财务管理模块

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/costs` | 成本记录列表 |
| GET | `/costs/summary` | 成本汇总（按维度） |
| POST | `/costs/aggregate` | 手动触发成本归集 |
| GET | `/expenses` | 费用报销列表 |
| POST | `/expenses` | 创建报销申请 |
| GET | `/expenses/:id` | 报销详情 |
| POST | `/expenses/:id/submit` | 提交报销审批 |
| GET | `/revenues` | 收入确认列表 |
| POST | `/revenues` | 创建收入确认 |
| GET | `/vouchers` | 凭证列表 |
| POST | `/vouchers/generate` | 自动生成凭证 |
| GET | `/vouchers/:id` | 凭证详情 |
| POST | `/vouchers/:id/push` | 推送凭证至 ERP |
| GET | `/payments` | 回款列表 |
| POST | `/payments` | 录入回款 |

#### 系统管理模块

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/users` | 用户列表 |
| POST | `/users` | 创建用户 |
| PUT | `/users/:id` | 更新用户 |
| PUT | `/users/:id/status` | 启停用户 |
| GET | `/roles` | 角色列表 |
| POST | `/roles` | 创建角色 |
| PUT | `/roles/:id` | 更新角色 |
| PUT | `/roles/:id/permissions` | 配置角色权限 |
| GET | `/organizations` | 组织架构树 |
| POST | `/organizations` | 创建组织节点 |
| PUT | `/organizations/:id` | 更新组织节点 |
| GET | `/approval-templates` | 审批流模板列表 |
| POST | `/approval-templates` | 创建审批流模板 |
| PUT | `/approval-templates/:id` | 更新审批流模板 |
| GET | `/approval-templates/:id/design` | 获取流程设计数据（React Flow JSON） |
| PUT | `/approval-templates/:id/design` | 保存流程设计数据 |
| GET | `/code-rules` | 编码规则列表 |
| POST | `/code-rules` | 创建编码规则 |
| GET | `/business-types` | 业务类型列表 |
| POST | `/business-types` | 创建业务类型 |
| PUT | `/business-types/:id` | 更新业务类型 |
| GET | `/notifications` | 消息列表 |
| PUT | `/notifications/:id/read` | 标记已读 |
| GET | `/license` | License 信息与状态 |
| POST | `/license/activate` | 激活 License（上传 license.key） |
| GET | `/erp-configs` | ERP 连接配置列表 |
| POST | `/erp-configs` | 创建 ERP 连接配置 |
| PUT | `/erp-configs/:id` | 更新 ERP 连接配置 |
| POST | `/erp-configs/:id/test` | 测试 ERP 连接 |

#### 经营分析模块

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/dashboard/summary` | 经营概览（核心指标卡片） |
| GET | `/dashboard/revenue-trend` | 收入趋势 |
| GET | `/dashboard/cost-breakdown` | 成本结构 |
| GET | `/dashboard/profit-by-unit` | 按业务单元利润 |
| GET | `/dashboard/cashflow` | 现金流概览 |

#### OA 行政办公模块（新增）

##### 公告管理

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/announcements` | 公告列表（ProTable） |
| POST | `/announcements` | 发布公告 |
| GET | `/announcements/:id` | 公告详情（含已读统计） |
| PUT | `/announcements/:id` | 编辑公告 |
| POST | `/announcements/:id/top` | 置顶/取消置顶 |
| POST | `/announcements/:id/revoke` | 撤回公告 |
| POST | `/announcements/:id/read` | 标记已读 |
| GET | `/announcements/:id/read-stats` | 已读/未读统计（按部门） |

**POST /announcements**

```json
// Request
{
  "title": "关于2026年度预算编制工作的通知",
  "content": "<p>各部门请于6月15日前提交...</p>",
  "type": "notice",
  "is_top": true,
  "visible_depts": [1, 2, 3],
  "visible_roles": []
}

// Response
{
  "code": 0,
  "data": {
    "id": 42,
    "status": "published",
    "published_at": "2026-06-03T10:00:00Z",
    "target_user_count": 85
  }
}
```

##### 考勤管理

| 方法 | 端点 | 说明 |
|------|------|------|
| POST | `/attendance/clock` | 打卡（上班/下班） |
| GET | `/attendance/records` | 个人打卡记录 |
| GET | `/attendance/report` | 考勤统计报表 |
| GET | `/leaves` | 请假列表 |
| POST | `/leaves` | 申请请假 |
| POST | `/leaves/:id/submit` | 提交请假审批 |
| GET | `/overtimes` | 加班列表 |
| POST | `/overtimes` | 申请加班 |
| POST | `/overtimes/:id/submit` | 提交加班审批 |
| GET | `/business-trips` | 出差列表 |
| POST | `/business-trips` | 申请出差 |
| POST | `/business-trips/:id/submit` | 提交出差审批 |

##### 会议室管理

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/meeting-rooms` | 会议室列表 |
| POST | `/meeting-rooms` | 创建会议室 |
| PUT | `/meeting-rooms/:id` | 更新会议室 |
| GET | `/meeting-rooms/:id/equipment` | 会议室设备清单 |
| POST | `/meeting-rooms/:id/equipment` | 添加设备 |
| GET | `/meeting-bookings` | 预约列表 |
| POST | `/meeting-bookings` | 创建预约（自动冲突检测） |
| PUT | `/meeting-bookings/:id` | 修改预约 |
| POST | `/meeting-bookings/:id/cancel` | 取消预约 |
| GET | `/meeting-bookings/calendar` | 日历视图数据（日期+会议室维度） |
| POST | `/meeting-bookings/check-conflict` | 冲突检测 |

**POST /meeting-bookings（含冲突检测）**

```json
// Request
{
  "room_id": 3,
  "title": "Q2经营分析会",
  "booking_date": "2026-06-05",
  "start_time": "14:00",
  "end_time": "16:00"
}

// Response（无冲突）
{ "code": 0, "data": { "id": 128, "status": "confirmed" } }

// Response（有冲突）
{
  "code": 3001,
  "data": {
    "conflicts": [{
      "booking_id": 127,
      "title": "产品评审会",
      "user_name": "张三",
      "start_time": "15:00",
      "end_time": "17:00"
    }]
  },
  "message": "该时段与已有预约冲突"
}
```

##### 资产管理

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/assets` | 资产列表（ProTable） |
| POST | `/assets` | 资产入库 |
| GET | `/assets/:id` | 资产详情 |
| PUT | `/assets/:id` | 编辑资产 |
| POST | `/assets/:id/retire` | 资产报废 |
| POST | `/assets/:id/print-label` | 打印资产标签 |
| POST | `/asset-borrows` | 资产领用 |
| POST | `/asset-borrows/:id/return` | 资产归还 |
| GET | `/asset-inventories` | 盘点任务列表 |
| POST | `/asset-inventories` | 创建盘点任务 |
| PUT | `/asset-inventories/:id` | 更新盘点结果 |

##### 印章证照管理

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/seals` | 印章证照列表（ProTable） |
| POST | `/seals` | 登记印章/证照 |
| PUT | `/seals/:id` | 更新信息 |
| GET | `/seal-borrows` | 借用记录列表 |
| POST | `/seal-borrows` | 申请借用 |
| POST | `/seal-borrows/:id/submit` | 提交借用审批 |
| POST | `/seal-borrows/:id/return` | 归还登记 |

##### 公务用车

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/vehicles` | 车辆列表 |
| POST | `/vehicles` | 登记车辆 |
| PUT | `/vehicles/:id` | 更新车辆信息 |
| GET | `/drivers` | 司机列表 |
| POST | `/drivers` | 添加司机 |
| GET | `/driver-schedules` | 司机排班 |
| POST | `/driver-schedules` | 设置排班 |
| GET | `/vehicle-dispatches` | 调度记录列表 |
| POST | `/vehicle-dispatches` | 申请用车 |
| POST | `/vehicle-dispatches/:id/submit` | 提交用车审批 |
| PUT | `/vehicle-dispatches/:id/mileage` | 录入里程与费用 |

##### 接待管理

| 方法 | 端点 | 说明 |
|------|------|------|
| GET | `/receptions` | 接待列表（ProTable） |
| POST | `/receptions` | 创建接待申请 |
| GET | `/receptions/:id` | 接待详情（含关联资源） |
| POST | `/receptions/:id/submit` | 提交接待审批 |
| PUT | `/receptions/:id` | 更新接待信息 |

**POST /receptions（含资源联动）**

```json
// Request
{
  "visitor_org": "XX科技有限公司",
  "visitor_names": "李总、王经理、张工",
  "visitor_count": 3,
  "reception_date": "2026-06-10",
  "start_time": "09:00",
  "end_time": "17:00",
  "purpose": "项目合作洽谈",
  "need_meeting_room": true,
  "need_vehicle": true,
  "need_dining": true,
  "resources": [
    { "resource_type": "meeting_room", "resource_id": 3 },
    { "resource_type": "vehicle", "resource_id": 1 }
  ]
}

// Response
{
  "code": 0,
  "data": {
    "id": 56,
    "code": "REC-20260603-00001",
    "status": "draft",
    "resource_conflicts": []
  }
}
```

---

## 4. 程序调用流程

### 4.1 核心业务链路：商机 → 报价 → 合同 → 立项 → 交付 → 财务

```mermaid
sequenceDiagram
    actor Sales as 销售人员
    actor PM as 项目经理
    actor Finance as 财务人员
    participant SalesPage as 销售管理页面
    participant QuotationSvc as QuotationService
    participant ContractSvc as ContractService
    participant ApprovalEngine as ApprovalEngine
    participant ProjectSvc as ProjectService
    participant TimesheetSvc as TimesheetService
    participant CostEngine as CostEngine
    participant RevenueSvc as RevenueService
    participant VoucherSvc as VoucherService
    participant ERPAdapter as ERP适配层
    participant DB as PostgreSQL

    %% 阶段一：商机到报价
    Sales->>SalesPage: 创建商机，填写客户/预计金额/阶段
    SalesPage->>DB: INSERT opportunity
    DB-->>SalesPage: opportunity_id

    Sales->>SalesPage: 基于商机创建报价单
    SalesPage->>QuotationSvc: CreateQuotation(opportunity_id, items)
    QuotationSvc->>DB: SELECT rate FROM rates WHERE employee...
    QuotationSvc->>QuotationSvc: 计算成本预估 = Σ(quantity × unit_cost)
    QuotationSvc->>QuotationSvc: 计算毛利 = total_amount - cost_estimate
    QuotationSvc->>QuotationSvc: 计算毛利率 = gross_margin / total_amount
    QuotationSvc->>DB: INSERT quotation + quotation_items
    DB-->>QuotationSvc: quotation_id
    QuotationSvc-->>SalesPage: 报价单（含毛利测算）

    %% 阶段二：报价审批
    Sales->>SalesPage: 提交报价审批
    SalesPage->>ApprovalEngine: StartApproval(biz_type=quotation, biz_id)
    ApprovalEngine->>DB: SELECT approval_template WHERE biz_type='quotation'
    ApprovalEngine->>DB: INSERT approval_instance
    ApprovalEngine-->>SalesPage: 审批已启动

    Note over ApprovalEngine: 审批流程：销售经理 → 财务总监 → (CEO if amount>1000000)

    ApprovalEngine->>ApprovalEngine: 逐级审批流转 + 条件分支求值
    ApprovalEngine->>DB: UPDATE approval_instance status=approved
    ApprovalEngine-->>QuotationSvc: 审批通过回调

    %% 阶段三：报价转合同
    QuotationSvc->>ContractSvc: CreateContractFromQuotation(quotation_id)
    ContractSvc->>DB: SELECT quotation + items
    ContractSvc->>DB: INSERT contract (携带报价信息)
    ContractSvc->>DB: UPDATE quotation status=converted
    ContractSvc-->>SalesPage: 合同已创建

    %% 阶段四：合同审批
    Sales->>SalesPage: 提交合同审批
    SalesPage->>ApprovalEngine: StartApproval(biz_type=contract, biz_id)
    Note over ApprovalEngine: 合同审批流程（可含法务/财务会签 + 条件分支）
    ApprovalEngine-->>SalesPage: 合同审批通过

    %% 阶段五：立项
    Sales->>PM: 通知合同已签约
    PM->>SalesPage: 发起立项申请
    SalesPage->>ProjectSvc: CreateProject(contract_id, biz_type)
    ProjectSvc->>DB: SELECT contract WHERE id=contract_id
    ProjectSvc->>DB: SELECT business_type WHERE code=biz_type
    ProjectSvc->>ProjectSvc: 加载业务类型对应的 WBS 模板
    ProjectSvc->>DB: INSERT project + 预置 WBS 节点
    ProjectSvc->>DB: INSERT approval_instance (立项审批)
    ProjectSvc-->>SalesPage: 项目已创建，待审批

    ApprovalEngine->>DB: 立项审批通过
    ApprovalEngine-->>ProjectSvc: 审批通过回调
    ProjectSvc->>DB: UPDATE project status=active

    %% 阶段六：任务执行与工时填报
    PM->>SalesPage: 细化 WBS，分配任务
    Note over PM: 任务分配至具体执行人

    loop 每日工时填报
        Sales->>SalesPage: 填报工时（任务、日期、小时数）
        SalesPage->>TimesheetSvc: CreateTimesheet(task_id, hours, date)
        TimesheetSvc->>DB: INSERT timesheet
        TimesheetSvc-->>SalesPage: 工时已保存

        Sales->>SalesPage: 提交工时审批
        SalesPage->>ApprovalEngine: StartApproval(biz_type=timesheet, biz_id)
        ApprovalEngine->>DB: PM 审批工时
        ApprovalEngine-->>TimesheetSvc: 工时审批通过回调

        TimesheetSvc->>CostEngine: AggregateCost(timesheet_id)
        CostEngine->>DB: SELECT rate FROM rates WHERE employee_id, date
        CostEngine->>CostEngine: cost = hours × rate
        CostEngine->>DB: INSERT cost_record (type=labor, amount=cost)
        CostEngine-->>TimesheetSvc: 成本已归集
    end

    %% 阶段七：费用报销
    Sales->>SalesPage: 提交差旅报销
    SalesPage->>ApprovalEngine: StartApproval(biz_type=expense, biz_id)
    ApprovalEngine->>DB: 报销审批通过
    ApprovalEngine-->>CostEngine: 审批通过回调
    CostEngine->>DB: INSERT cost_record (type=expense, amount)

    %% 阶段八：收入确认
    Note over PM: 里程碑验收完成
    PM->>SalesPage: 确认里程碑
    SalesPage->>RevenueSvc: RecognizeRevenue(contract_id, milestone_id)
    RevenueSvc->>DB: SELECT revenue_rule FROM business_type
    RevenueSvc->>RevenueSvc: 按规则计算本次确认金额
    RevenueSvc->>DB: INSERT revenue_record
    RevenueSvc-->>SalesPage: 收入已确认

    %% 阶段九：关账与凭证生成
    Finance->>SalesPage: 月底关账
    SalesPage->>VoucherSvc: GenerateVouchers(period, org_id)
    VoucherSvc->>DB: SELECT cost_records WHERE period
    VoucherSvc->>DB: SELECT revenue_records WHERE period
    VoucherSvc->>VoucherSvc: 按科目映射表生成借贷分录
    VoucherSvc->>DB: INSERT voucher + voucher_items
    VoucherSvc-->>SalesPage: 凭证已生成

    Finance->>SalesPage: 推送凭证至 ERP
    SalesPage->>VoucherSvc: PushVoucher(voucher_id, erp_type)
    VoucherSvc->>ERPAdapter: GetAdapter(erp_type)
    ERPAdapter->>ERPAdapter: 转换为 ERP 适配格式
    ERPAdapter-->>VoucherSvc: 推送结果
    VoucherSvc->>DB: UPDATE voucher is_pushed=true
    VoucherSvc-->>SalesPage: 已推送至 ERP

    %% 阶段十：回款
    Finance->>SalesPage: 录入回款
    SalesPage->>DB: INSERT payment
    SalesPage->>DB: UPDATE contract (更新已回款金额)
    SalesPage-->>Finance: 回款已录入，应收已核销
```

### 4.1.1 费用报销提交流程（含 ERP 直推）

```mermaid
sequenceDiagram
    actor Employee as 员工
    participant Web as foip-web
    participant ExpenseSvc as ExpenseService
    participant DB as PostgreSQL
    participant AdapterMgr as ERPAdapterManager
    participant ERP as ERP系统

    Employee->>Web: 填写报销单并提交
    Web->>ExpenseSvc: POST /expenses/:id/submit

    %% 校验阶段
    ExpenseSvc->>DB: SELECT expense WHERE id AND status='draft'
    alt 报销单不存在或非草稿
        ExpenseSvc-->>Web: 400 不可提交
        Web-->>Employee: 提交失败
    end

    %% 查询ERP配置
    ExpenseSvc->>DB: SELECT * FROM erp_configs WHERE vendor=?
    alt 未配置ERP
        ExpenseSvc->>DB: UPDATE expense SET status='submitted'
        ExpenseSvc-->>Web: 200 提交成功（无ERP）
        Web-->>Employee: 提交成功
    else 已配置ERP
        %% 构造ExpenseData
        ExpenseSvc->>ExpenseSvc: 构造 ExpenseData{code, type, amount, currency, user_id, dept_id}

        %% 调用ERP适配器
        ExpenseSvc->>AdapterMgr: GetAdapter(erp_type)
        AdapterMgr-->>ExpenseSvc: IERPAdapter实例
        ExpenseSvc->>ERP: SubmitExpense(ExpenseData)

        alt ERP推送成功
            ERP-->>ExpenseSvc: erp_resp_id
            ExpenseSvc->>DB: UPDATE expense SET status='submitted', erp_resp_id=?
            ExpenseSvc-->>Web: 200 提交成功 + erp_resp_id
            Web-->>Employee: 提交成功（已推送ERP）
        else ERP推送失败
            ERP-->>ExpenseSvc: error
            Note over ExpenseSvc: fail-fast：不修改状态<br/>保持草稿状态
            ExpenseSvc-->>Web: 500 ERP推送失败
            Web-->>Employee: 提交失败，ERP不可达
        end
    end
```

**关键设计决策（Fail-Fast）：**
- ERP 推送失败时，报销单保持 `draft` 状态不变，不进入 `submitted` 状态
- 避免产生"已提交但未推送 ERP"的不一致状态
- 前端展示 `erp_resp_id` 作为 ERP 回执号，便于追踪

### 4.2 审批流引擎核心流程（含条件分支）

```mermaid
sequenceDiagram
    participant Biz as 业务模块
    participant Engine as ApprovalEngine
    participant CondEngine as ConditionEngine
    participant DB as PostgreSQL
    participant Notify as NotificationService

    Biz->>Engine: StartApproval(bizType, bizID)
    Engine->>DB: SELECT template WHERE biz_type AND is_active
    Engine->>DB: INSERT approval_instance (status=pending, current_node=0)
    Engine->>Engine: 初始化 NodeStates [{node_index, status:pending, approvers:[]}]
    Engine->>Notify: 通知第一级审批人
    Engine-->>Biz: instance_id

    loop 每个审批节点
        Note over Engine: 审批人操作：通过/驳回/转审/加签

        alt 通过
            Engine->>Engine: node_state.status = approved
            Engine->>Engine: current_node_index++
            Engine->>DB: SELECT next_node FROM template WHERE node_index = current_node_index

            alt 下一节点是条件节点
                Engine->>CondEngine: Evaluate(expression, biz_context)
                CondEngine->>CondEngine: go-expr 运行时求值
                CondEngine-->>Engine: true/false
                alt 条件为 true
                    Engine->>Engine: 进入条件节点的 true_branch
                else 条件为 false
                    Engine->>Engine: 进入条件节点的 false_branch 或跳过
                end
            else 下一节点是审批节点
                Engine->>Notify: 通知下一级审批人
            else 所有节点完成
                Engine->>DB: UPDATE instance status=approved
                Engine->>Notify: 通知申请人：审批通过
                Engine-->>Biz: 回调：审批通过
            end

        else 驳回
            Engine->>DB: UPDATE instance status=rejected
            Engine->>Notify: 通知申请人：审批驳回
            Engine-->>Biz: 回调：审批驳回

        else 转审
            Engine->>Engine: 当前审批人指定替代审批人
            Engine->>Notify: 通知替代审批人

        else 加签
            Engine->>Engine: 当前审批人添加额外审批人
            Engine->>Notify: 通知加签审批人

        else 超时升级
            Engine->>Engine: 定时检查 timeout_hours
            Engine->>Notify: 通知升级审批人
        end
    end
```

### 4.3 OA 核心链路：会议室预约 + 冲突检测

```mermaid
sequenceDiagram
    actor User as 员工
    participant OAPage as OA管理页面
    participant RoomSvc as MeetingRoomService
    participant DB as PostgreSQL
    participant Notify as NotificationService

    User->>OAPage: 打开会议室预约日历
    OAPage->>RoomSvc: GetCalendar(date_range)
    RoomSvc->>DB: SELECT bookings JOIN rooms WHERE booking_date BETWEEN
    RoomSvc-->>OAPage: 日历数据 [{room_id, time_slots, bookings}]

    User->>OAPage: 选择会议室+时段，提交预约
    OAPage->>RoomSvc: CheckConflict(room_id, date, start_time, end_time)
    RoomSvc->>DB: SELECT bookings WHERE room_id AND date AND time overlaps
    alt 存在冲突
        RoomSvc-->>OAPage: 返回冲突详情 [{booking_id, title, user_name, time}]
        OAPage-->>User: 展示冲突信息，建议修改时间
    else 无冲突
        RoomSvc-->>OAPage: 无冲突
        OAPage->>RoomSvc: CreateBooking(room_id, date, start_time, end_time)
        RoomSvc->>DB: INSERT meeting_booking
        RoomSvc->>Notify: 通知参会人员
        RoomSvc-->>OAPage: 预约成功
    end
```

### 4.4 License 校验流程

```mermaid
sequenceDiagram
    participant Admin as 系统管理员
    participant Server as foip-server
    participant LicenseMod as License模块
    participant DB as PostgreSQL
    participant Notify as NotificationService

    Note over Server: 服务启动
    Server->>LicenseMod: LoadLicense()
    LicenseMod->>DB: SELECT license FROM licenses ORDER BY created_at DESC LIMIT 1
    alt License 文件存在
        LicenseMod->>LicenseMod: RSA 签名验证
        alt 签名有效
            LicenseMod->>LicenseMod: 检查有效期、用户数、模块权限
            LicenseMod-->>Server: License 验证通过，加载模块开关
        else 签名无效
            LicenseMod-->>Server: License 无效，服务进入只读模式
        end
    else License 文件不存在
        LicenseMod-->>Server: 无 License，服务拒绝启动（提示激活）
    end

    Note over Server: 运行中
    Admin->>Server: POST /license/activate (上传 license.key)
    Server->>LicenseMod: Activate(license_file)
    LicenseMod->>LicenseMod: RSA 签名验证
    LicenseMod->>DB: INSERT license
    LicenseMod-->>Server: 激活成功，重新加载模块开关

    Note over Server: 每次 API 请求
    Server->>LicenseMod: CheckLicense(module)
    alt 模块未授权
        LicenseMod-->>Server: 403 Forbidden
    else 用户数超限
        LicenseMod-->>Server: 403 Forbidden (仅限 POST/PUT)
    else 通过
        LicenseMod-->>Server: OK
    end

    Note over LicenseMod: 定时检查（每日）
    LicenseMod->>DB: SELECT license
    alt 距到期 <= 30天
        LicenseMod->>Notify: 发送 License 到期预警
    end
```

---

## 5. 任务列表

### 5.1 任务概览

| 任务 ID | 任务名称 | 优先级 | 预估工时 | 依赖 |
|---------|---------|--------|---------|------|
| T01 | 项目基础设施搭建 | P0 | 2天 | - |
| T02 | 数据层与核心引擎 | P0 | 3天 | T01 |
| T03 | 系统管理与人力资源模块 | P0 | 3天 | T02 |
| T04 | 销售管理与项目管理模块 | P0 | 4天 | T03 |
| T05 | OA 行政办公模块 | P0 | 3天 | T03 |
| T06 | 财务管理与经营分析模块 | P0 | 4天 | T04, T05 |

### 5.2 详细任务

#### T01：项目基础设施搭建

**源文件：**

```
后端：
  foip-server/go.mod, go.sum
  foip-server/cmd/server/main.go
  foip-server/cmd/license-gen/main.go
  foip-server/internal/config/config.go
  foip-server/internal/middleware/{auth,license,logger,recovery,cors,permission}.go
  foip-server/internal/router/router.go
  foip-server/internal/pkg/{response,errcode,jwt,snowflake,pagination,fileutil}/*.go
  foip-server/internal/model/base.go
  foip-server/internal/license/{license,signer}.go
  foip-server/config.yaml, config.prod.yaml.template
  foip-server/docker-compose.yml, docker-compose.prod.yml
  foip-server/Dockerfile

前端：
  foip-web/package.json, tsconfig.json, tsconfig.node.json
  foip-web/vite.config.ts, tailwind.config.ts, postcss.config.js
  foip-web/index.html, .env, .env.production
  foip-web/.eslintrc.cjs, .prettierrc
  foip-web/src/main.tsx, src/App.tsx, src/vite-env.d.ts
  foip-web/src/config/{routes,menu,constants}.tsx
  foip-web/src/services/request.ts
  foip-web/src/stores/{useAuthStore,useAppStore}.ts
  foip-web/src/components/layout/{AppLayout,Sidebar,Header}.tsx
  foip-web/src/types/{index,api,common}.ts
  foip-web/src/hooks/{index,useAuth,useDebounce}.ts
```

**依赖：** 无
**优先级：** P0
**说明：**
- 初始化 Go Module，安装 Gin/GORM/Viper/Zap/Casbin/JWT/go-expr 依赖
- 初始化 Vite + React + TypeScript 项目，安装 Ant Design/ProComponents/Tailwind/TanStack Query/Zustand/React Flow 依赖
- 实现 JWT 认证中间件、CORS 中间件、请求日志、Panic 恢复、License 校验中间件
- 实现 License 模块（RSA 签名验证、文件解析、模块开关）
- 实现统一响应格式 `{code, data, message}`、错误码体系、雪花 ID 生成
- 实现文件工具（路径安全校验、目录自动创建）
- 实现 Axios 实例（拦截器：Token 注入、401 刷新、统一错误处理）
- 实现前端布局框架（ProLayout + Sidebar/Header），路由骨架（七大模块），Zustand AuthStore
- 编写 docker-compose.yml（PostgreSQL 16 + Redis 7）
- 编写 docker-compose.prod.yml（生产部署：卷挂载、文件存储、备份）
- 创建数据库迁移文件：001_init_schema.sql（所有核心表 + OA 表）
- 实现 License 生成 CLI 工具（`cmd/license-gen`）

---

#### T02：数据层与核心引擎

**源文件：**

```
后端：
  foip-server/internal/model/{user,role,permission,organization,employee,rate,
    customer,contact,opportunity,quotation,contract,
    project,wbs,task,timesheet,milestone,
    expense,cost_record,revenue_record,voucher,payment,
    approval_template,approval_instance,code_rule,business_type,
    notification,audit_log,attachment,license,
    announcement,announcement_read,attendance,leave,overtime,business_trip,
    meeting_room,meeting_booking,meeting_equipment,
    asset,asset_borrow,asset_inventory,
    seal,seal_borrow,
    vehicle,vehicle_dispatch,driver,driver_schedule,
    reception,reception_resource}.go
  foip-server/internal/repository/{全部 *_repo.go}（覆盖上述所有 model）
  foip-server/internal/engine/{approval_engine,condition_engine,code_engine,cost_engine,revenue_engine}.go
  foip-server/internal/adapter/{erp_adapter,adapter_manager,
    yonyou_nc_adapter,yonyou_u8c_adapter,kingdee_cloud_adapter,sap_s4_adapter}.go
  foip-server/internal/dto/request/common.go
  foip-server/internal/dto/response/common.go

前端：
  foip-web/src/types/{user,customer,opportunity,quotation,contract,
    project,finance,hr,oa,system,erp}.ts
  foip-web/src/services/{全部 service 文件}（覆盖所有后端端点）
  foip-web/src/hooks/usePermission.ts
```

**依赖：** T01（项目基础设施）
**优先级：** P0
**说明：**
- 实现全部 50+ GORM 数据模型（含 OA 域 20+ 新增模型），包含外键、索引、JSONB 字段
- 所有模型预留 `tenant_id` 字段（Q3 多租户预留）
- 实现全部 Repository 层（CRUD + 分页查询 + 条件筛选）
- 实现审批流引擎（状态机：会签/或签/转审/加签/超时升级）
- 实现条件表达式引擎（go-expr 封装，支持 amount/department/role/biz_type/custom_fields 操作数）
- 实现编码规则引擎（前缀 + 日期格式 + 流水号）
- 实现成本计算引擎（工时 × 费率 → 成本归集）
- 实现收入确认引擎（时点法/时段法/完工百分比）
- 实现 ERP 适配层接口定义 + 适配器管理器 + 4 个厂商适配器骨架
- 前端类型定义完整覆盖所有实体（含 OA 域和 ERP 类型）
- 前端 API Service 层完整覆盖（每个 Service 对应后端一组端点）

---

#### T03：系统管理与人力资源模块

**源文件：**

```
后端：
  foip-server/internal/handler/{auth,user,role,org,employee,
    approval,code_rule,notification,config,license}.go 相关 handler
  foip-server/internal/service/{auth_service,user_service,role_service,org_service,
    employee_service,rate_service,business_type_service,code_rule_service,
    notification_service,audit_service,attachment_service,license_service}.go
  foip-server/internal/dto/request/{auth,user,config,license}_request.go
  foip-server/internal/dto/response/{user,config,license}_response.go
  foip-server/migrations/002_seed_data.sql
  foip-server/migrations/003_sample_config.sql

前端：
  foip-web/src/pages/login/LoginPage.tsx
  foip-web/src/pages/system/role/RoleConfig.tsx
  foip-web/src/pages/system/approval/{ApprovalTemplateList,ApprovalDesigner}.tsx
  foip-web/src/pages/system/codeRule/CodeRuleConfig.tsx
  foip-web/src/pages/system/config/{BusinessTypeConfig,LicenseInfo}.tsx
  foip-web/src/pages/system/erp/ErpAdapterConfig.tsx
  foip-web/src/pages/system/notification/NotificationCenter.tsx
  foip-web/src/pages/hr/employee/{EmployeeList,EmployeeDetail}.tsx
  foip-web/src/pages/hr/organization/OrgTree.tsx
  foip-web/src/components/business/{ApprovalActions,ApprovalTimeline,
    BusinessTypeSelector,OrgTreeSelect,UserSelect}.tsx
  foip-web/src/components/common/{PageContainer,SearchForm,StatusTag,
    AmountDisplay,ConfirmButton,EmptyState}.tsx
  foip-web/src/stores/useNotificationStore.ts
  foip-web/src/hooks/usePagination.ts
```

**依赖：** T02（数据层与核心引擎）
**优先级：** P0
**说明：**
- 实现登录/登出/Token 刷新全套认证流程
- 实现用户 CRUD、角色 CRUD、权限分配（Casbin 策略）
- 实现组织架构树管理（多级组织、部门、岗位）
- 实现员工管理（CRUD + 费率配置）
- 实现审批流模板配置 + 可视化流程设计器（React Flow 拖拽编排）
- 实现编码规则配置
- 实现业务类型配置（含核算规则、WBS 模板定义、工时开关）
- 实现消息通知中心（站内通知 + SSE 实时推送）
- 实现 License 信息查看与激活页面
- 实现 ERP 连接配置与测试页面
- 实现审计日志自动记录（GORM Hook）
- 实现文件管理服务（上传/下载/元数据存储）
- 实现前端登录页面
- 实现前端角色权限配置页（权限矩阵）
- 实现前端审批流可视化设计器（React Flow）
- 实现前端编码规则配置页
- 实现前端业务类型配置页 + License 激活页 + ERP 配置页
- 实现前端消息通知中心
- 实现前端员工管理与组织架构树
- 实现公共业务组件
- 编写种子数据（默认管理员角色、权限策略、OA 基础配置）

---

#### T04：销售管理与项目管理模块

**源文件：**

```
后端：
  foip-server/internal/handler/{customer,opportunity,quotation,contract,
    project,wbs,task,timesheet}_handler.go
  foip-server/internal/service/{customer_service,opportunity_service,
    quotation_service,contract_service,project_service,wbs_service,
    task_service,timesheet_service}.go
  foip-server/internal/dto/request/{customer,opportunity,quotation,contract,
    project,wbs,task,timesheet}_request.go
  foip-server/internal/dto/response/{customer,opportunity,quotation,contract,
    project,wbs,task,timesheet}_response.go

前端：
  foip-web/src/pages/sales/customer/{CustomerList,CustomerDetail}.tsx
  foip-web/src/pages/sales/opportunity/{OpportunityList,OpportunityDetail}.tsx
  foip-web/src/pages/sales/quotation/{QuotationList,QuotationDetail}.tsx
  foip-web/src/pages/sales/contract/{ContractList,ContractDetail}.tsx
  foip-web/src/pages/project/initiation/{InitiationList,InitiationForm}.tsx
  foip-web/src/pages/project/wbs/{ProjectWbs,TaskDetail}.tsx
  foip-web/src/pages/project/timesheet/{TimesheetEntry,TimesheetApproval}.tsx
  foip-web/src/components/business/{ProjectSelect,FileUpload}.tsx
```

**依赖：** T03（系统管理与人力资源模块）
**优先级：** P0
**说明：**
- 实现客户管理全套 API（CRUD + 联系人管理 + 编码自动生成）
- 实现商机管理全套 API（阶段推进、输单记录、赢率评估）
- 实现报价管理全套 API（产品报价/人天报价/混合报价 + 毛利自动测算）
- 实现合同管理全套 API（创建、审批、变更记录、合同→立项自动关联）
- 实现报价提交审批 → 审批通过（含条件分支）→ 自动生成合同的完整链路
- 实现立项管理全套 API（审批流 + 业务类型判定 + WBS 模板加载）
- 实现 WBS 树管理 API（多级节点 CRUD + 排序）
- 实现任务管理 API（CRUD + 状态流转 + 指派人）
- 实现工时填报与审批 API（日填报 + 提交审批 + PM 审批）
- 实现工时审批通过 → 自动触发成本归集
- 前端全部使用 ProTable/ProForm 实现（除 WBS 树形页面和工时填报页）

---

#### T05：OA 行政办公模块（新增）

**源文件：**

```
后端：
  foip-server/internal/handler/{announcement,attendance,meeting_room,
    asset,seal,vehicle,reception}_handler.go
  foip-server/internal/service/{announcement_service,attendance_service,
    meeting_room_service,asset_service,seal_service,
    vehicle_service,reception_service}.go
  foip-server/internal/dto/request/{announcement,attendance,meeting_room,
    asset,seal,vehicle,reception}_request.go
  foip-server/internal/dto/response/{announcement,attendance,meeting_room,
    asset,seal,vehicle,reception}_response.go

前端：
  foip-web/src/pages/oa/announcement/{AnnouncementList,AnnouncementForm}.tsx
  foip-web/src/pages/oa/attendance/{AttendanceRecord,LeaveForm,
    OvertimeForm,BusinessTripForm,AttendanceReport}.tsx
  foip-web/src/pages/oa/meetingRoom/{MeetingRoomList,MeetingRoomForm,
    BookingCalendar,BookingForm}.tsx
  foip-web/src/pages/oa/asset/{AssetList,AssetForm,AssetBorrow,AssetInventory}.tsx
  foip-web/src/pages/oa/seal/{SealList,SealForm,SealBorrow}.tsx
  foip-web/src/pages/oa/vehicle/{VehicleList,VehicleForm,DispatchForm,DriverSchedule}.tsx
  foip-web/src/pages/oa/reception/{ReceptionList,ReceptionForm}.tsx
  foip-web/src/components/common/ReadTracker.tsx
  foip-web/src/components/business/ResourceConflictCheck.tsx
```

**依赖：** T03（系统管理与人力资源模块）
**优先级：** P0
**说明：**
- 实现公告管理全套 API（发布/编辑/置顶/撤回 + 按部门/角色可见范围 + 已读/未读追踪）
- 实现考勤管理全套 API（打卡记录 + 请假/加班/出差申请与审批 + 考勤统计报表）
- 实现会议室管理全套 API（会议室 CRUD + 设备清单 + 预约日历视图 + 冲突检测算法）
- 实现资产管理全套 API（入库/领用/归还/报废 + 资产标签打印数据 + 盘点任务）
- 实现印章证照管理全套 API（登记 + 借用申请与审批 + 使用记录追溯）
- 实现公务用车全套 API（车辆登记 + 司机管理 + 排班 + 调度申请与审批 + 里程费用记录）
- 实现接待管理全套 API（接待申请 + 会议室/用车/用餐资源联动预约 + 审批）
- OA 模块所有审批业务统一接入审批流引擎（复用条件分支能力）
- 前端全部使用 ProTable/ProForm 实现（除日历视图使用定制组件）

---

#### T06：财务管理与经营分析模块

**源文件：**

```
后端：
  foip-server/internal/handler/{expense,cost,revenue,voucher,payment}_handler.go
  foip-server/internal/service/{expense_service,cost_service,
    revenue_service,voucher_service,payment_service,dashboard_service}.go
  foip-server/internal/dto/request/{expense,revenue,payment}_request.go
  foip-server/internal/dto/response/{expense,revenue,voucher,payment,dashboard}_response.go
  foip-server/internal/handler/dashboard_handler.go

前端：
  foip-web/src/pages/finance/expense/{ExpenseList,ExpenseForm}.tsx
  foip-web/src/pages/finance/revenue/RevenueList.tsx
  foip-web/src/pages/finance/voucher/{VoucherList,VoucherDetail}.tsx
  foip-web/src/pages/finance/payment/PaymentList.tsx
  foip-web/src/pages/analysis/dashboard/BusinessDashboard.tsx
  foip-web/src/pages/dashboard/DashboardPage.tsx
  foip-web/src/components/chart/{SummaryCard,TrendChart,PieDonutChart}.tsx
```

**依赖：** T04（销售管理与项目管理模块）、T05（OA 行政办公模块）
**优先级：** P0
**说明：**
- 实现费用报销全套 API（申请、审批、关联项目/部门、多币种）
- 实现成本归集查询 API（按维度汇总：项目/产品/部门/客户）
- 实现收入确认全套 API（可配置规则：时点法/时段法/完工百分比）
- 实现凭证自动生成 API（月底关账：汇总成本+收入 → 按科目映射表生成借贷分录）
- 实现凭证推送至 ERP（通过适配层调用具体厂商适配器）
- 实现回款管理全套 API（录入、核销应收、部分回款、逾期预警）
- 实现经营看板数据聚合 API（收入/成本/利润/现金流 + 环比 + 下钻）
- 前端费用报销/收入/凭证/回款列表使用 ProTable
- 经营看板页手写定制布局（Recharts + Tailwind CSS）
- 首页工作台（汇总待办 + 关键指标 + 快捷入口）

### 5.3 任务依赖图

```mermaid
graph TD
    T01["T01: 项目基础设施<br/>前端脚手架 + 后端骨架<br/>中间件 + License + 数据库初始化"]
    T02["T02: 数据层与核心引擎<br/>全部 50+ Model + Repository<br/>审批/条件/编码/成本/收入引擎<br/>ERP 适配层接口"]
    T03["T03: 系统管理与人力资源<br/>认证 + RBAC + 组织架构<br/>审批流设计器 + 编码规则<br/>License激活 + ERP配置"]
    T04["T04: 销售管理与项目管理<br/>客户→商机→报价→合同<br/>立项→WBS→任务→工时"]
    T05["T05: OA 行政办公模块<br/>公告 + 考勤 + 会议室<br/>资产 + 印章 + 用车 + 接待"]
    T06["T06: 财务管理与经营分析<br/>报销 + 成本 + 收入确认<br/>凭证 + ERP推送 + 回款 + 看板"]

    T01 --> T02
    T02 --> T03
    T03 --> T04
    T03 --> T05
    T04 --> T06
    T05 --> T06
```

---

## 6. 依赖包列表

### 6.1 前端依赖（foip-web/package.json）

```
{
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.26.0",
    "antd": "^5.20.0",
    "@ant-design/icons": "^5.4.0",
    "@ant-design/pro-components": "^2.12.0",
    "tailwindcss": "^3.4.10",
    "@tanstack/react-query": "^5.51.0",
    "zustand": "^4.5.4",
    "axios": "^1.7.4",
    "react-hook-form": "^7.52.0",
    "@hookform/resolvers": "^3.9.0",
    "zod": "^3.23.8",
    "dayjs": "^1.11.12",
    "recharts": "^2.12.7",
    "reactflow": "^12.0.0",
    "classnames": "^2.5.1"
  },
  "devDependencies": {
    "typescript": "^5.5.4",
    "vite": "^5.4.0",
    "@vitejs/plugin-react": "^4.3.1",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "eslint": "^8.57.0",
    "@typescript-eslint/eslint-plugin": "^7.18.0",
    "@typescript-eslint/parser": "^7.18.0",
    "eslint-plugin-react-hooks": "^4.6.2",
    "prettier": "^3.3.3",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.41"
  }
}
```

**关键依赖说明：**
- `@ant-design/pro-components@^2.12.0` — ProTable/ProForm/ProLayout，覆盖 80% CRUD 页面
- `reactflow@^12.0.0` — 审批流可视化流程设计器（Q7 决策）
- `recharts@^2.12.7` — 经营看板图表（手写定制布局）

### 6.2 后端依赖（foip-server/go.mod）

```
require (
    github.com/gin-gonic/gin v1.10.0
    github.com/gin-contrib/cors v1.7.2
    gorm.io/gorm v1.25.11
    gorm.io/driver/postgres v1.5.9
    github.com/golang-jwt/jwt/v5 v5.2.1
    github.com/casbin/casbin/v2 v2.98.0
    github.com/casbin/gorm-adapter/v3 v3.28.0
    github.com/expr-lang/expr v1.16.9
    go.uber.org/zap v1.27.0
    github.com/spf13/viper v1.19.0
    github.com/google/wire v0.6.0
    github.com/bwmarrin/snowflake v0.3.0
    github.com/go-playground/validator/v10 v10.22.0
    github.com/redis/go-redis/v9 v9.6.1
    golang.org/x/crypto v0.26.0
)
```

**关键依赖说明：**
- `github.com/expr-lang/expr v1.16.9` — 条件表达式引擎，用于审批流条件分支求值（Q8 决策）
- `github.com/google/wire v0.6.0` — 编译时依赖注入，管理 Service/Repository/Adapter 的组装

---

## 7. 共享知识（跨文件约定）

### 7.1 命名规范

| 类别 | 规范 | 示例 |
|------|------|------|
| **Go 包名** | 小写，单数，无下划线 | `repository`, `service`, `handler`, `adapter` |
| **Go 文件名** | snake_case | `customer_service.go`, `approval_engine.go` |
| **Go 接口** | 名词或名词+er | `CustomerRepository`, `IERPAdapter` |
| **Go 结构体** | PascalCase | `CustomerService`, `CreateQuotationRequest` |
| **Go 方法** | PascalCase（导出）/ camelCase（私有） | `FindByID()`, `calculateMargin()` |
| **TypeScript 文件名** | PascalCase（组件）/ camelCase（工具） | `CustomerList.tsx`, `useAuth.ts` |
| **TypeScript 接口** | PascalCase，无 I 前缀 | `Customer`, `QuotationItem` |
| **TypeScript 函数** | camelCase | `fetchCustomers`, `usePagination` |
| **React 组件** | PascalCase | `CustomerList`, `ApprovalDesigner` |
| **数据库表名** | snake_case，复数 | `customers`, `meeting_bookings` |
| **数据库列名** | snake_case，单数 | `created_at`, `gross_margin_rate` |
| **JSON 字段** | snake_case | `"total_amount"`, `"biz_type"` |
| **URL 路径** | kebab-case | `/approval-templates`, `/meeting-rooms` |
| **Git 分支** | feature/module-name | `feature/oa-announcement` |

### 7.2 目录约定

| 约定 | 说明 |
|------|------|
| **前端按七大模块组织 pages** | `pages/{module}/{feature}/` 结构，每 feature 含列表页和详情页 |
| **后端分层架构** | `handler → service → repository → model`，单向依赖 |
| **引擎独立可测试** | `internal/engine/` 下的引擎不依赖 HTTP 层，可单独单元测试 |
| **适配层独立** | `internal/adapter/` 不依赖业务 service，仅被 voucher_service 调用 |
| **License 独立** | `internal/license/` 作为独立模块，不依赖其他业务逻辑 |
| **DTO 分离请求/响应** | `dto/request/` 和 `dto/response/` 分离，避免循环依赖 |

### 7.3 API 响应格式

所有 API 响应统一使用以下格式：

```json
{
  "code": 0,
  "data": {},
  "message": "success"
}
```

**错误码约定：**

| 范围 | 含义 |
|------|------|
| 0 | 成功 |
| 1000-1999 | 认证错误（Token 过期、无效、权限不足） |
| 10000-10099 | License 错误（未激活、过期、超限、模块未授权） |
| 2000-2999 | 参数校验错误 |
| 3000-3999 | 业务逻辑错误（状态不允许、数据不存在、资源冲突） |
| 4000-4999 | 审批流错误 |
| 5000-5999 | 系统内部错误 |
| 6000-6999 | ERP 适配错误（连接失败、推送失败） |

### 7.4 错误处理约定

- **后端**：Handler 层捕获所有错误，通过 `pkg/response` 统一返回。Service 层返回 Go error，Repository 层返回 `gorm.ErrRecordNotFound`。
- **前端**：Axios 响应拦截器统一处理 401（跳转登录）、403（License 限制提示）、5xx（全局提示）。TanStack Query 的 `onError` 处理业务错误码并展示 `message.error()`。
- **金额**：所有金额字段在数据库中存储为 `DECIMAL(18,2)`，单位为"元"。前端显示使用 `AmountDisplay` 组件，自动千分位格式化。
- **License**：License 到期后所有写操作返回 403，读操作正常。前端全局拦截 403-License 错误码，展示续费提示。

### 7.5 前端路由约定

| 路由 | 页面 | 所需权限 |
|------|------|---------|
| `/login` | 登录页 | 无 |
| `/dashboard` | 工作台 | `dashboard:view` |
| **销售管理** | | |
| `/sales/customers` | 客户列表 | `customer:list` |
| `/sales/customers/:id` | 客户详情 | `customer:view` |
| `/sales/opportunities` | 商机列表 | `opportunity:list` |
| `/sales/opportunities/:id` | 商机详情 | `opportunity:view` |
| `/sales/quotations` | 报价列表 | `quotation:list` |
| `/sales/quotations/:id` | 报价详情 | `quotation:view` |
| `/sales/contracts` | 合同列表 | `contract:list` |
| `/sales/contracts/:id` | 合同详情 | `contract:view` |
| **项目管理** | | |
| `/project/initiations` | 立项列表 | `project:list` |
| `/project/initiations/new` | 立项申请 | `project:create` |
| `/project/:id/wbs` | WBS 管理 | `project:view` |
| `/project/tasks/:id` | 任务详情 | `task:view` |
| `/project/timesheets` | 工时填报 | `timesheet:create` |
| `/project/timesheets/approvals` | 工时审批 | `timesheet:approve` |
| **财务管理** | | |
| `/finance/expenses` | 费用报销 | `expense:list` |
| `/finance/expenses/new` | 报销申请 | `expense:create` |
| `/finance/revenues` | 收入确认 | `revenue:list` |
| `/finance/vouchers` | 凭证管理 | `voucher:list` |
| `/finance/payments` | 回款管理 | `payment:list` |
| **人力资源** | | |
| `/hr/employees` | 员工管理 | `employee:list` |
| `/hr/organization` | 组织架构 | `org:view` |
| **OA 行政办公** | | |
| `/oa/announcements` | 公告管理 | `announcement:list` |
| `/oa/announcements/new` | 发布公告 | `announcement:create` |
| `/oa/attendance` | 考勤记录 | `attendance:view` |
| `/oa/attendance/report` | 考勤报表 | `attendance:report` |
| `/oa/leaves` | 请假管理 | `leave:list` |
| `/oa/overtimes` | 加班管理 | `overtime:list` |
| `/oa/business-trips` | 出差管理 | `biztrip:list` |
| `/oa/meeting-rooms` | 会议室管理 | `meetingroom:list` |
| `/oa/meeting-rooms/bookings` | 预约日历 | `meetingroom:book` |
| `/oa/assets` | 资产管理 | `asset:list` |
| `/oa/assets/inventory` | 盘点管理 | `asset:inventory` |
| `/oa/seals` | 印章证照管理 | `seal:list` |
| `/oa/vehicles` | 车辆管理 | `vehicle:list` |
| `/oa/vehicles/dispatches` | 车辆调度 | `vehicle:dispatch` |
| `/oa/receptions` | 接待管理 | `reception:list` |
| **经营分析** | | |
| `/analysis/dashboard` | 经营看板 | `dashboard:view` |
| **系统管理** | | |
| `/system/roles` | 角色权限 | `role:manage` |
| `/system/approvals` | 审批流配置 | `approval:manage` |
| `/system/approvals/:id/design` | 流程设计器 | `approval:manage` |
| `/system/code-rules` | 编码规则 | `coderule:manage` |
| `/system/business-types` | 业务类型 | `config:manage` |
| `/system/license` | License 管理 | `system:admin` |
| `/system/erp-config` | ERP 连接配置 | `system:admin` |
| `/system/notifications` | 消息中心 | 无（登录即可） |

### 7.6 数据库约定

- 主键统一使用 `BIGINT`，由 Snowflake 算法生成
- 所有表包含 `created_at`、`updated_at`、`deleted_at`（软删除）
- 所有表预留 `tenant_id` 字段（BIGINT, DEFAULT 1），为未来多租户做准备（Q3 预留）
- JSONB 字段用于存储可配置的半结构化数据（审批流设计器 JSON、编码规则、License 策略等）
- 金额字段统一 `DECIMAL(18,2)`
- 所有外键建立索引
- 状态字段使用 `VARCHAR(32)`，不设枚举类型（便于扩展）

### 7.7 安全约定

- 所有密码使用 `bcrypt` 哈希存储
- JWT Token 有效期 24 小时，Refresh Token 有效期 7 天
- License 使用 RSA-2048 签名，公钥编译进二进制
- 敏感操作（删除、审批、关账、License 变更）必须记录审计日志
- 审计日志表设置 `BEFORE UPDATE/DELETE` 触发器阻止篡改（WORM 特性）
- API 请求参数必须校验（Go: validator/v10, TS: Zod）
- SQL 注入防护：GORM 参数化查询，禁止拼接 SQL
- 文件上传路径校验：拒绝 `..` 等路径遍历字符，文件名统一使用 Snowflake ID 重命名

---

## 8. 待明确事项

以下事项需要用户/团队确认后才能最终确定：

| # | 事项 | 当前决策 | 影响范围 | 确认方 |
|---|------|---------|---------|--------|
| B1 | 经营分析看板的具体指标和图表类型？ | 当前设计了 5 个核心端点（概览/趋势/成本/利润/现金流），具体图表类型可在实现阶段细化 | BusinessDashboard 页面 | 产品经理 |
| B2 | 考勤打卡是否需要对接硬件考勤机？ | 当前设计为 Web 端打卡，如需对接考勤机需增加数据导入模块 | Attendance 模块 | 产品经理 |
| B3 | 资产标签打印的格式标准？ | 当前设计返回标签打印数据（JSON），由前端生成打印页。具体标签模板（一维码/二维码/排版）待确认 | Asset 模块 | 产品经理 |
| B4 | 离线安装包的目标操作系统？ | 当前支持 Linux（Docker）和 Windows（Docker Desktop），是否需要支持纯 Windows Server（无 Docker）？ | 部署方案 | 技术负责人 |
| B5 | License 的计费模式细节？ | 当前设计为"按用户数 + 按模块"模式，具体定价和试用期策略待确认 | License 模块 | 产品经理/商务 |
| B6 | 前端 E2E 测试框架？ | 建议 Playwright，待团队确认 | 测试基础设施 | 技术负责人 |
| B7 | CI/CD 流水线工具？ | 建议 GitHub Actions / GitLab CI，待确认代码托管平台 | DevOps 配置 | 技术负责人 |

---

*文档结束。本架构设计基于 PRD-FOIP-2026-V1.0 和 Q1-Q9 用户决策，由架构师 Bob 修订完成。*
