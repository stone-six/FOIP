/**
 * FOIP — 业财一体化平台
 * Node.js/Express 后端服务
 * 
 * 包含完整的 RESTful API + SQLite 数据库 + JWT 认证 + SPA 静态文件托管
 * 启动后前端和后端合二为一，一个端口跑全部
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const { Database, initDatabase: initSqlJsDb } = require('./db-wrapper');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;

// ==================== Config ====================
const JWT_ACCESS_SECRET = process.env.JWT_SECRET || 'foip-access-secret-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'foip-refresh-secret-change-in-production';
const JWT_ACCESS_TTL = '2h';
const JWT_REFRESH_TTL = '12h';

// ==================== Database ====================
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'foip.db');
let db = null;

// ==================== Database Schema ====================
function initDatabase() {
  db.exec(`
    -- 用户表
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      real_name TEXT NOT NULL DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      avatar TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      org_id TEXT DEFAULT '',
      role_id TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 角色表
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT DEFAULT '',
      permissions TEXT DEFAULT '[]',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 组织架构表
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 客户表
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      industry TEXT DEFAULT '',
      region TEXT DEFAULT '',
      level TEXT DEFAULT 'C',
      status TEXT NOT NULL DEFAULT 'active',
      contact_person TEXT DEFAULT '',
      contact_phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 客户联系人表
    CREATE TABLE IF NOT EXISTS customer_contacts (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      name TEXT NOT NULL,
      title TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      is_primary INTEGER DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    -- 商机表
    CREATE TABLE IF NOT EXISTS opportunities (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      customer_id TEXT,
      stage TEXT NOT NULL DEFAULT 'initial',
      amount REAL DEFAULT 0,
      expected_close_date TEXT DEFAULT '',
      probability INTEGER DEFAULT 10,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 报价单表
    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      opportunity_id TEXT,
      customer_id TEXT,
      items TEXT DEFAULT '[]',
      total_amount REAL DEFAULT 0,
      discount REAL DEFAULT 0,
      final_amount REAL DEFAULT 0,
      gross_margin REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 合同表
    CREATE TABLE IF NOT EXISTS contracts (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      quotation_id TEXT,
      customer_id TEXT,
      amount REAL DEFAULT 0,
      signed_date TEXT DEFAULT '',
      start_date TEXT DEFAULT '',
      end_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      attachment TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 项目表
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      contract_id TEXT,
      customer_id TEXT,
      type TEXT DEFAULT 'project',
      status TEXT NOT NULL DEFAULT 'planning',
      budget REAL DEFAULT 0,
      actual_cost REAL DEFAULT 0,
      start_date TEXT DEFAULT '',
      end_date TEXT DEFAULT '',
      manager_id TEXT DEFAULT '',
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- WBS表
    CREATE TABLE IF NOT EXISTS wbs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      parent_id TEXT DEFAULT '',
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      budget REAL DEFAULT 0,
      actual_cost REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );

    -- 任务表
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      wbs_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      assignee_id TEXT DEFAULT '',
      priority TEXT DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      start_date TEXT DEFAULT '',
      end_date TEXT DEFAULT '',
      estimated_hours REAL DEFAULT 0,
      actual_hours REAL DEFAULT 0,
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (wbs_id) REFERENCES wbs(id)
    );

    -- 里程碑表
    CREATE TABLE IF NOT EXISTS milestones (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      planned_date TEXT DEFAULT '',
      actual_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );

    -- 工时表
    CREATE TABLE IF NOT EXISTS timesheets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      task_id TEXT,
      project_id TEXT,
      date TEXT NOT NULL,
      hours REAL NOT NULL DEFAULT 0,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 审批模板表
    CREATE TABLE IF NOT EXISTS approval_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL,
      nodes TEXT DEFAULT '[]',
      design TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'active',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 审批实例表
    CREATE TABLE IF NOT EXISTS approval_instances (
      id TEXT PRIMARY KEY,
      template_id TEXT,
      business_type TEXT NOT NULL,
      business_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      current_node TEXT DEFAULT '',
      submitter_id TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 编码规则表
    CREATE TABLE IF NOT EXISTS code_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      prefix TEXT NOT NULL,
      date_format TEXT DEFAULT 'YYYYMMDD',
      seq_length INTEGER DEFAULT 4,
      current_seq INTEGER DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 业务类型表
    CREATE TABLE IF NOT EXISTS business_types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 通知表（Notify Hub 扩展版：4 新列）
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      type TEXT DEFAULT 'info',
      is_read INTEGER DEFAULT 0,
      business_type TEXT DEFAULT '',
      business_id TEXT DEFAULT '',
      channel TEXT DEFAULT 'in_app',
      event_type TEXT DEFAULT '',
      template_code TEXT DEFAULT '',
      send_status TEXT DEFAULT 'sent',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- === Notify Hub 专属表 ===
    -- 通知模板
    CREATE TABLE IF NOT EXISTS notify_templates (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      event_type TEXT NOT NULL,
      title_template TEXT NOT NULL DEFAULT '',
      content_template TEXT NOT NULL DEFAULT '',
      variables TEXT DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 用户订阅偏好
    CREATE TABLE IF NOT EXISTS notify_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, event_type, channel)
    );

    -- 频率限制记录
    CREATE TABLE IF NOT EXISTS notify_rate_limits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      channel TEXT NOT NULL,
      last_sent_at TEXT NOT NULL,
      count_window INTEGER NOT NULL DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      UNIQUE(user_id, event_type, channel)
    );

    -- 静默时段
    CREATE TABLE IF NOT EXISTS notify_quiet_hours (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      start_time TEXT NOT NULL DEFAULT '22:00',
      end_time TEXT NOT NULL DEFAULT '08:00',
      timezone TEXT NOT NULL DEFAULT 'Asia/Shanghai',
      is_enabled INTEGER NOT NULL DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id)
    );

    -- 事务性事件发件箱（P0-D 共享前置）
    -- 所有跨服务/跨模块调用的统一出站通道
    CREATE TABLE IF NOT EXISTS event_outbox (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_id TEXT NOT NULL UNIQUE,
      payload TEXT NOT NULL DEFAULT '{}',
      headers TEXT NOT NULL DEFAULT '{}',
      partition_key TEXT NOT NULL DEFAULT '',
      target_stream TEXT NOT NULL DEFAULT 'events:domain',
      status TEXT NOT NULL DEFAULT 'pending',
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT DEFAULT '',
      next_retry_at TEXT DEFAULT '',
      dispatched_at TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_pending ON event_outbox(status, next_retry_at);
    CREATE INDEX IF NOT EXISTS idx_outbox_aggregate ON event_outbox(tenant_id, aggregate_type, aggregate_id);

    -- 死信队列
    CREATE TABLE IF NOT EXISTS event_dlq (
      id TEXT PRIMARY KEY,
      outbox_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      aggregate_type TEXT NOT NULL,
      aggregate_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      event_id TEXT NOT NULL,
      payload TEXT NOT NULL DEFAULT '{}',
      last_error TEXT DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      moved_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (outbox_id) REFERENCES event_outbox(id)
    );

    -- 事件订阅
    CREATE TABLE IF NOT EXISTS event_subscriptions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      event_type TEXT NOT NULL,
      handler_name TEXT NOT NULL,
      config TEXT NOT NULL DEFAULT '{}',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(tenant_id, event_type, handler_name)
    );

    -- 租户级配置（P0-D 共享前置）
    -- 统一的租户维度配置 KV 存储
    CREATE TABLE IF NOT EXISTS tenant_config (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      config_key TEXT NOT NULL,
      config_value TEXT NOT NULL DEFAULT '',
      value_type TEXT NOT NULL DEFAULT 'string',
      description TEXT DEFAULT '',
      module TEXT NOT NULL DEFAULT 'system',
      is_encrypted INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(tenant_id, config_key)
    );

    -- ERP配置表
    CREATE TABLE IF NOT EXISTS erp_configs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      vendor TEXT NOT NULL,
      config TEXT DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'active',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Config Engine: Schema定义
    CREATE TABLE IF NOT EXISTS config_schemas (
      id TEXT PRIMARY KEY,
      module TEXT NOT NULL,
      key TEXT NOT NULL,
      label TEXT DEFAULT '',
      schema TEXT NOT NULL DEFAULT '{}',
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(module, key, tenant_id)
    );

    -- Config Engine: 配置值
    CREATE TABLE IF NOT EXISTS config_values (
      id TEXT PRIMARY KEY,
      module TEXT NOT NULL DEFAULT '',
      key TEXT NOT NULL,
      value TEXT NOT NULL DEFAULT '',
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(key, tenant_id)
    );

    -- Config Engine: 版本快照
    CREATE TABLE IF NOT EXISTS config_versions (
      id TEXT PRIMARY KEY,
      snapshot TEXT NOT NULL DEFAULT '{}',
      description TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 费用报销表
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      project_id TEXT,
      dept_id TEXT,
      type TEXT NOT NULL DEFAULT 'other',
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      expense_date TEXT NOT NULL DEFAULT (date('now')),
      description TEXT DEFAULT '',
      attachment TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      erp_resp_id TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 收入记录表
    CREATE TABLE IF NOT EXISTS revenues (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      contract_id TEXT,
      amount REAL NOT NULL DEFAULT 0,
      type TEXT DEFAULT 'contract',
      date TEXT NOT NULL DEFAULT (datetime('now')),
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 成本记录表
    CREATE TABLE IF NOT EXISTS costs (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      category TEXT DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      date TEXT NOT NULL DEFAULT (datetime('now')),
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 凭证表
    CREATE TABLE IF NOT EXISTS vouchers (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      type TEXT DEFAULT 'auto',
      entries TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'draft',
      erp_status TEXT DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 付款表
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      voucher_id TEXT,
      amount REAL NOT NULL DEFAULT 0,
      payee TEXT DEFAULT '',
      method TEXT DEFAULT 'bank',
      status TEXT NOT NULL DEFAULT 'pending',
      paid_date TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 员工表
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      employee_no TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      department TEXT DEFAULT '',
      position TEXT DEFAULT '',
      hire_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 工时费率表
    CREATE TABLE IF NOT EXISTS rates (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      rate REAL NOT NULL DEFAULT 0,
      effective_from TEXT NOT NULL DEFAULT (date('now')),
      effective_to TEXT,
      description TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 费用审批表
    CREATE TABLE IF NOT EXISTS expense_approvals (
      id TEXT PRIMARY KEY,
      expense_id TEXT NOT NULL,
      node TEXT NOT NULL DEFAULT 'level_1',
      approver_id TEXT DEFAULT '',
      approver_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      comment TEXT DEFAULT '',
      approved_at TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 费用发票表
    CREATE TABLE IF NOT EXISTS expense_invoices (
      id TEXT PRIMARY KEY,
      expense_id TEXT NOT NULL,
      file_name TEXT DEFAULT '',
      file_path TEXT DEFAULT '',
      invoice_no TEXT DEFAULT '',
      invoice_amount REAL DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ===== OA 模块表 =====

    -- 公告表
    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      is_top INTEGER DEFAULT 0,
      publisher_id TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 公告阅读记录表
    CREATE TABLE IF NOT EXISTS announcement_readers (
      id TEXT PRIMARY KEY,
      announcement_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      read_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (announcement_id) REFERENCES announcements(id)
    );

    -- 考勤表
    CREATE TABLE IF NOT EXISTS attendances (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      check_in_time TEXT DEFAULT '',
      check_out_time TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'normal',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 请假表
    CREATE TABLE IF NOT EXISTS leaves (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'annual',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      days REAL NOT NULL DEFAULT 0,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 加班表
    CREATE TABLE IF NOT EXISTS overtimes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      hours REAL NOT NULL DEFAULT 0,
      reason TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 出差表
    CREATE TABLE IF NOT EXISTS business_trips (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      destination TEXT NOT NULL,
      purpose TEXT DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      estimated_cost REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 会议室表
    CREATE TABLE IF NOT EXISTS meeting_rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      capacity INTEGER DEFAULT 10,
      location TEXT DEFAULT '',
      equipment TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 会议预订表
    CREATE TABLE IF NOT EXISTS meeting_bookings (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      attendees TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'confirmed',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (room_id) REFERENCES meeting_rooms(id)
    );

    -- 资产表
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      category TEXT DEFAULT '',
      model TEXT DEFAULT '',
      location TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'idle',
      value REAL DEFAULT 0,
      purchase_date TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 资产借还记录表
    CREATE TABLE IF NOT EXISTS asset_borrows (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      borrow_date TEXT NOT NULL DEFAULT (datetime('now')),
      expected_return_date TEXT DEFAULT '',
      actual_return_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'borrowed',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 资产盘点表
    CREATE TABLE IF NOT EXISTS asset_inventories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      date TEXT NOT NULL DEFAULT (datetime('now')),
      status TEXT NOT NULL DEFAULT 'in_progress',
      result TEXT DEFAULT '{}',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 印章表
    CREATE TABLE IF NOT EXISTS seals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT UNIQUE NOT NULL,
      type TEXT DEFAULT 'official',
      keeper_id TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'available',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 印章借用表
    CREATE TABLE IF NOT EXISTS seal_borrows (
      id TEXT PRIMARY KEY,
      seal_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      purpose TEXT DEFAULT '',
      borrow_date TEXT NOT NULL DEFAULT (datetime('now')),
      expected_return_date TEXT DEFAULT '',
      actual_return_date TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 车辆表
    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      plate_number TEXT UNIQUE NOT NULL,
      brand TEXT DEFAULT '',
      model TEXT DEFAULT '',
      seats INTEGER DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'available',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 司机表
    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      license_type TEXT DEFAULT 'C1',
      status TEXT NOT NULL DEFAULT 'available',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 车辆调度表
    CREATE TABLE IF NOT EXISTS vehicle_dispatches (
      id TEXT PRIMARY KEY,
      vehicle_id TEXT NOT NULL,
      driver_id TEXT DEFAULT '',
      user_id TEXT NOT NULL,
      destination TEXT NOT NULL,
      purpose TEXT DEFAULT '',
      start_time TEXT NOT NULL,
      end_time TEXT DEFAULT '',
      mileage REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 接待表
    CREATE TABLE IF NOT EXISTS receptions (
      id TEXT PRIMARY KEY,
      visitor_org TEXT NOT NULL,
      visitor_count INTEGER DEFAULT 1,
      visitor_names TEXT DEFAULT '',
      purpose TEXT DEFAULT '',
      host_id TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 商机公海/私海表
    CREATE TABLE IF NOT EXISTS opportunity_pools (
      id TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL,
      pool_type TEXT DEFAULT 'public',
      owner_id TEXT,
      claimed_at TEXT,
      last_follow_at TEXT,
      follow_count INTEGER DEFAULT 0,
      protection_until TEXT,
      tenant_id TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- 商机跟进记录表
    CREATE TABLE IF NOT EXISTS opportunity_follows (
      id TEXT PRIMARY KEY,
      opportunity_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      content TEXT NOT NULL,
      follow_type TEXT DEFAULT 'note',
      next_follow_date TEXT,
      tenant_id TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- 商机阶段定义表
    CREATE TABLE IF NOT EXISTS opportunity_stages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      probability INTEGER DEFAULT 0,
      sort_order INTEGER DEFAULT 0,
      is_end TINYINT DEFAULT 0,
      tenant_id TEXT NOT NULL
    );

    -- ===== OTC 回款管理表 (finance_ar) =====

    -- 账期模板
    CREATE TABLE IF NOT EXISTS payment_terms_templates (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'installment',
      installments TEXT NOT NULL DEFAULT '[]',
      description TEXT DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 回款计划头
    CREATE TABLE IF NOT EXISTS payment_plans (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'contract',
      source_id TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      total_amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      terms_template_code TEXT DEFAULT '',
      installment_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      start_date TEXT NOT NULL,
      end_date TEXT DEFAULT '',
      owner_id TEXT NOT NULL,
      remark TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 回款计划明细
    CREATE TABLE IF NOT EXISTS payment_plan_items (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      sequence_num INTEGER NOT NULL,
      name TEXT DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'date',
      trigger_ref_id TEXT DEFAULT '',
      received_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      overdue_days INTEGER NOT NULL DEFAULT 0,
      last_remind_at TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (plan_id) REFERENCES payment_plans(id)
    );

    -- 回款记录（实收）
    CREATE TABLE IF NOT EXISTS payment_records (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      contract_id TEXT NOT NULL,
      plan_item_id TEXT DEFAULT '',
      customer_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      payment_date TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT (datetime('now')),
      payment_method TEXT DEFAULT 'bank_transfer',
      bank_account TEXT DEFAULT '',
      payer TEXT DEFAULT '',
      matched_amount REAL NOT NULL DEFAULT 0,
      unmatched_amount REAL NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'manual',
      source_ref TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending_match',
      remark TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 回款核销
    CREATE TABLE IF NOT EXISTS payment_matches (
      id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      match_type TEXT NOT NULL DEFAULT 'manual',
      match_rule_id TEXT DEFAULT '',
      matched_by TEXT NOT NULL,
      matched_at TEXT NOT NULL DEFAULT (datetime('now')),
      remark TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (record_id) REFERENCES payment_records(id)
    );

    -- 逾期规则配置
    CREATE TABLE IF NOT EXISTS payment_overdue_rules (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL DEFAULT 'global',
      scope_id TEXT DEFAULT '',
      priority INTEGER NOT NULL DEFAULT 0,
      pre_due_days TEXT NOT NULL DEFAULT '[7,3,1]',
      overdue_intervals TEXT NOT NULL DEFAULT '[1,7,15,30,60]',
      notify_channels TEXT NOT NULL DEFAULT '["in_app","email"]',
      notify_recipients TEXT NOT NULL DEFAULT '["owner","finance"]',
      is_active INTEGER NOT NULL DEFAULT 1,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 账龄快照
    CREATE TABLE IF NOT EXISTS payment_aging_snapshots (
      id TEXT PRIMARY KEY,
      snapshot_date TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'CNY',
      bucket_current REAL NOT NULL DEFAULT 0,
      bucket_1_30 REAL NOT NULL DEFAULT 0,
      bucket_31_60 REAL NOT NULL DEFAULT 0,
      bucket_61_90 REAL NOT NULL DEFAULT 0,
      bucket_91_120 REAL NOT NULL DEFAULT 0,
      bucket_120_plus REAL NOT NULL DEFAULT 0,
      total_overdue REAL NOT NULL DEFAULT 0,
      bad_debt_candidate_amount REAL NOT NULL DEFAULT 0,
      plan_item_count INTEGER NOT NULL DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ===== 招投标管理表 (sales) =====

    -- 招投标项目主表
    CREATE TABLE IF NOT EXISTS tenders (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'open_bidding',
      procurement_org TEXT DEFAULT '',
      procurement_contact TEXT DEFAULT '',
      industry TEXT DEFAULT '',
      region TEXT DEFAULT '',
      subject_category TEXT DEFAULT 'service',
      subject_description TEXT DEFAULT '',
      estimated_amount REAL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      publish_date TEXT DEFAULT '',
      bid_open_date TEXT DEFAULT '',
      bid_deadline TEXT DEFAULT '',
      evaluation_deadline TEXT DEFAULT '',
      delivery_deadline TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      evaluation_template_id TEXT DEFAULT '',
      custom_fields TEXT NOT NULL DEFAULT '{}',
      attachments TEXT NOT NULL DEFAULT '[]',
      owner_id TEXT NOT NULL DEFAULT '',
      source TEXT DEFAULT '',
      external_url TEXT DEFAULT '',
      remark TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 标段/轮次
    CREATE TABLE IF NOT EXISTS tender_rounds (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      round_type TEXT NOT NULL DEFAULT 'section',
      budget REAL DEFAULT 0,
      bid_deadline TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 参与方
    CREATE TABLE IF NOT EXISTS tender_participants (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL,
      customer_id TEXT DEFAULT '',
      user_id TEXT DEFAULT '',
      participant_type TEXT NOT NULL,
      company_name TEXT DEFAULT '',
      contact_name TEXT DEFAULT '',
      contact_phone TEXT DEFAULT '',
      contact_email TEXT DEFAULT '',
      qualification_status TEXT DEFAULT 'pending',
      qualification_files TEXT NOT NULL DEFAULT '[]',
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 文档
    CREATE TABLE IF NOT EXISTS tender_documents (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL,
      round_id TEXT DEFAULT '',
      bid_id TEXT DEFAULT '',
      doc_type TEXT NOT NULL,
      title TEXT NOT NULL,
      attachment_id TEXT NOT NULL DEFAULT '',
      version INTEGER NOT NULL DEFAULT 1,
      version_note TEXT DEFAULT '',
      uploader_id TEXT NOT NULL,
      visibility TEXT NOT NULL DEFAULT 'internal',
      is_sealed INTEGER NOT NULL DEFAULT 0,
      sealed_at TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 投标/报价
    CREATE TABLE IF NOT EXISTS tender_bids (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL,
      round_id TEXT DEFAULT '',
      participant_id TEXT NOT NULL,
      bid_type TEXT NOT NULL DEFAULT 'self',
      bid_amount REAL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      delivery_period TEXT DEFAULT '',
      validity_days INTEGER DEFAULT 0,
      technical_score REAL DEFAULT 0,
      price_score REAL DEFAULT 0,
      total_score REAL DEFAULT 0,
      rank INTEGER DEFAULT 0,
      submitted_at TEXT DEFAULT '',
      sealed INTEGER NOT NULL DEFAULT 0,
      custom_fields TEXT NOT NULL DEFAULT '{}',
      remark TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 评标打分
    CREATE TABLE IF NOT EXISTS tender_evaluations (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL,
      round_id TEXT DEFAULT '',
      bid_id TEXT NOT NULL,
      evaluator_id TEXT NOT NULL,
      criteria_scores TEXT NOT NULL DEFAULT '{}',
      total_score REAL NOT NULL DEFAULT 0,
      comment TEXT DEFAULT '',
      evaluated_at TEXT NOT NULL DEFAULT (datetime('now')),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 中标结果
    CREATE TABLE IF NOT EXISTS tender_results (
      id TEXT PRIMARY KEY,
      tender_id TEXT NOT NULL UNIQUE,
      round_id TEXT DEFAULT '',
      winner_bid_id TEXT NOT NULL,
      award_amount REAL DEFAULT 0,
      award_date TEXT NOT NULL,
      award_notice_no TEXT DEFAULT '',
      award_notice_attachment_id TEXT DEFAULT '',
      generated_opportunity_id TEXT DEFAULT '',
      generated_contract_id TEXT DEFAULT '',
      generated_project_id TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tender_id) REFERENCES tenders(id)
    );

    -- 评分模板
    CREATE TABLE IF NOT EXISTS tender_evaluation_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'comprehensive',
      criteria TEXT NOT NULL DEFAULT '[]',
      pass_threshold REAL DEFAULT 0,
      weight_mode TEXT NOT NULL DEFAULT 'avg',
      is_system INTEGER NOT NULL DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ===== 验收管理表 (acceptance) =====

    -- 验收单主表
    CREATE TABLE IF NOT EXISTS acceptances (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      acceptance_type TEXT NOT NULL DEFAULT 'goods',
      status TEXT NOT NULL DEFAULT 'draft',
      contract_id TEXT DEFAULT '',
      project_id TEXT DEFAULT '',
      milestone_id TEXT DEFAULT '',
      customer_id TEXT NOT NULL DEFAULT '',
      planned_date TEXT DEFAULT '',
      submitted_at TEXT DEFAULT '',
      customer_sent_at TEXT DEFAULT '',
      customer_signed_at TEXT DEFAULT '',
      finalized_at TEXT DEFAULT '',
      archived_at TEXT DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'CNY',
      description TEXT DEFAULT '',
      internal_remark TEXT DEFAULT '',
      rejection_reason TEXT DEFAULT '',
      criterion_tpl_id TEXT DEFAULT '',
      sign_method TEXT NOT NULL DEFAULT 'esign',
      trigger_config TEXT NOT NULL DEFAULT '{}',
      i18n_overrides TEXT NOT NULL DEFAULT '{}',
      attachment_ids TEXT NOT NULL DEFAULT '[]',
      owner_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 验收明细
    CREATE TABLE IF NOT EXISTS acceptance_items (
      id TEXT PRIMARY KEY,
      acceptance_id TEXT NOT NULL,
      name TEXT NOT NULL,
      item_type TEXT NOT NULL DEFAULT 'quantity',
      expected_value TEXT NOT NULL,
      actual_value TEXT DEFAULT '',
      item_result TEXT NOT NULL DEFAULT 'pending',
      score REAL DEFAULT 0,
      comment TEXT DEFAULT '',
      weight REAL NOT NULL DEFAULT 0,
      is_required INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (acceptance_id) REFERENCES acceptances(id)
    );

    -- 验收标准模板
    CREATE TABLE IF NOT EXISTS acceptance_criterion_tpls (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      apply_to TEXT NOT NULL DEFAULT 'all',
      criteria_def TEXT NOT NULL DEFAULT '[]',
      pass_rule TEXT NOT NULL DEFAULT 'all_required',
      pass_threshold REAL NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 签署记录
    CREATE TABLE IF NOT EXISTS acceptance_signatures (
      id TEXT PRIMARY KEY,
      acceptance_id TEXT NOT NULL,
      sign_role TEXT NOT NULL DEFAULT 'customer',
      signer_name TEXT NOT NULL,
      signer_contact TEXT DEFAULT '',
      signer_user_id TEXT DEFAULT '',
      sign_method TEXT NOT NULL DEFAULT 'esign',
      sign_status TEXT NOT NULL DEFAULT 'pending',
      signature_image_url TEXT DEFAULT '',
      signature_hash TEXT DEFAULT '',
      signed_at TEXT DEFAULT '',
      comment TEXT DEFAULT '',
      sent_at TEXT DEFAULT '',
      viewed_at TEXT DEFAULT '',
      expired_at TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (acceptance_id) REFERENCES acceptances(id)
    );

    -- 验收结果
    CREATE TABLE IF NOT EXISTS acceptance_results (
      id TEXT PRIMARY KEY,
      acceptance_id TEXT NOT NULL UNIQUE,
      overall_result TEXT NOT NULL DEFAULT 'pending',
      total_items INTEGER NOT NULL DEFAULT 0,
      passed_items INTEGER NOT NULL DEFAULT 0,
      failed_items INTEGER NOT NULL DEFAULT 0,
      waived_items INTEGER NOT NULL DEFAULT 0,
      weighted_score REAL DEFAULT 0,
      triggered_events TEXT NOT NULL DEFAULT '[]',
      final_comment TEXT DEFAULT '',
      decided_by TEXT NOT NULL DEFAULT '',
      decided_at TEXT NOT NULL DEFAULT (datetime('now')),
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (acceptance_id) REFERENCES acceptances(id)
    );

    -- 后续动作追踪
    CREATE TABLE IF NOT EXISTS acceptance_followups (
      id TEXT PRIMARY KEY,
      acceptance_id TEXT NOT NULL,
      action_type TEXT NOT NULL DEFAULT 'state_change',
      target_module TEXT NOT NULL DEFAULT 'system',
      target_id TEXT DEFAULT '',
      action_status TEXT NOT NULL DEFAULT 'pending',
      triggered_at TEXT DEFAULT '',
      completed_at TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      skip_reason TEXT DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_retry_at TEXT DEFAULT '',
      idempotency_key TEXT NOT NULL,
      trigger_condition TEXT NOT NULL DEFAULT '{}',
      payload TEXT NOT NULL DEFAULT '{}',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (acceptance_id) REFERENCES acceptances(id)
    );
  `);

  // Add new columns to opportunities table if they don't exist
  const oppColumns = db.prepare("PRAGMA table_info('opportunities')").all().map(c => c.name);
  const newColumns = {
    pool_type: "TEXT DEFAULT 'public'",
    owner_id: 'TEXT',
    stage_code: "TEXT DEFAULT 'initial_contact'",
    source: 'TEXT',
    expected_amount: 'REAL',
    expected_close_date: 'TEXT',
    lost_reason: 'TEXT'
  };
  for (const [col, type] of Object.entries(newColumns)) {
    if (!oppColumns.includes(col)) {
      db.prepare(`ALTER TABLE opportunities ADD COLUMN ${col} ${type}`).run();
    }
  }

  // Seed default admin user
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (!existing) {
    const hashedPassword = bcrypt.hashSync('admin123', 10);
    db.prepare(`INSERT INTO users (id, username, password, real_name, email, is_admin, role_id) VALUES (?, ?, ?, ?, ?, 1, ?)`)
      .run(uuidv4(), 'admin', hashedPassword, '系统管理员', 'admin@foip.local', 'admin-role');

    // Seed default role
    const roleId = uuidv4();
    db.prepare(`INSERT INTO roles (id, name, code, description, permissions) VALUES (?, ?, ?, ?, ?)`)
      .run(roleId, '超级管理员', 'admin', '系统超级管理员', JSON.stringify(['*']));
    db.prepare(`UPDATE users SET role_id = ? WHERE username = 'admin'`).run(roleId);

    // Seed default org
    db.prepare(`INSERT INTO organizations (id, name, parent_id, sort_order) VALUES (?, ?, ?, 0)`)
      .run(uuidv4(), '总公司', '');

    // Seed default approval template
    db.prepare(`INSERT INTO approval_templates (id, name, code, type, nodes) VALUES (?, ?, ?, ?, ?)`)
      .run(uuidv4(), '默认审批流程', 'default_approval', 'general', JSON.stringify([
        { step: 1, name: '直属上级审批', approver_role: 'manager' },
        { step: 2, name: '部门负责人审批', approver_role: 'dept_head' }
      ]));

    // Seed default business types
    const btypes = ['产品销售', '技术服务', '项目交付', '管理咨询', '其他'];
    btypes.forEach(name => {
      db.prepare(`INSERT INTO business_types (id, name, code) VALUES (?, ?, ?)`)
        .run(uuidv4(), name, name.toLowerCase().replace(/\s+/g, '_'));
    });

    // Seed default code rules
    const codeRules = [
      ['客户编码', 'customer', 'CUST'],
      ['商机编码', 'opportunity', 'OPP'],
      ['报价编码', 'quotation', 'QT'],
      ['合同编码', 'contract', 'CTR'],
      ['项目编码', 'project', 'PRJ'],
      ['费用编码', 'expense', 'EXP'],
      ['凭证编码', 'voucher', 'VCH']
    ];
    codeRules.forEach(([name, entity, prefix]) => {
      db.prepare(`INSERT INTO code_rules (id, name, entity_type, prefix) VALUES (?, ?, ?, ?)`)
        .run(uuidv4(), name, entity, prefix);
    });

    // Seed demo customers
    for (let i = 1; i <= 5; i++) {
      const custId = uuidv4();
      db.prepare(`INSERT INTO customers (id, code, name, industry, region, level) VALUES (?, ?, ?, ?, ?, ?)`)
        .run(custId, `CUST-${String(i).padStart(4, '0')}`, `客户${i}有限公司`, '制造业', '华东', 'A');
      db.prepare(`INSERT INTO customer_contacts (id, customer_id, name, title, phone, email, is_primary) VALUES (?, ?, ?, ?, ?, ?, 1)`)
        .run(uuidv4(), custId, `联系人${i}`, '采购经理', `1380000${String(i).padStart(4, '0')}`, `contact${i}@customer${i}.com`);
    }

    // Seed demo projects
    for (let i = 1; i <= 3; i++) {
      const projId = uuidv4();
      db.prepare(`INSERT INTO projects (id, code, name, type, status, budget, start_date) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(projId, `PRJ-${String(i).padStart(4, '0')}`, `项目${i} — 数字化升级`, 'project', 'in_progress', 500000, '2026-01-01');

      // WBS for each project
      for (let j = 1; j <= 3; j++) {
        const wbsId = uuidv4();
        db.prepare(`INSERT INTO wbs (id, project_id, code, name, sort_order, budget) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(wbsId, projId, `WBS-${i}.${j}`, `阶段${j}`, j, 100000);

        // Tasks for each WBS
        for (let k = 1; k <= 2; k++) {
          db.prepare(`INSERT INTO tasks (id, wbs_id, code, name, priority, status) VALUES (?, ?, ?, ?, ?, ?)`)
            .run(uuidv4(), wbsId, `TASK-${i}.${j}.${k}`, `任务${k}`, 'medium', 'todo');
        }
      }

      // Milestones for each project
      db.prepare(`INSERT INTO milestones (id, project_id, name, planned_date, status) VALUES (?, ?, ?, ?, ?)`)
        .run(uuidv4(), projId, '项目启动', '2026-01-15', 'completed');
      db.prepare(`INSERT INTO milestones (id, project_id, name, planned_date, status) VALUES (?, ?, ?, ?, ?)`)
        .run(uuidv4(), projId, '中期评审', '2026-04-01', 'pending');
    }

    // Seed demo meeting rooms
    const rooms = [
      ['大会议室A', 30, '3楼', '投影仪,视频会议'],
      ['小会议室B', 8, '2楼', '白板'],
      ['洽谈室C', 4, '1楼', ''],
    ];
    rooms.forEach(([name, cap, loc, equip]) => {
      db.prepare(`INSERT INTO meeting_rooms (id, name, capacity, location, equipment) VALUES (?, ?, ?, ?, ?)`)
        .run(uuidv4(), name, cap, loc, equip);
    });

    // Seed demo assets
    const assetItems = [
      ['ASSET-001', 'ThinkPad X1', '笔记本电脑', '联想', 'A座3楼'],
      ['ASSET-002', '投影仪 EPSON', '投影设备', 'EPSON', '大会议室A'],
      ['ASSET-003', '服务器 Dell R750', '服务器', 'Dell', '机房'],
    ];
    assetItems.forEach(([code, name, cat, model, loc]) => {
      db.prepare(`INSERT INTO assets (id, code, name, category, model, location, value) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(uuidv4(), code, name, cat, model, loc, 15000);
    });

    // Seed demo vehicles
    db.prepare(`INSERT INTO vehicles (id, plate_number, brand, model, seats) VALUES (?, ?, ?, ?, ?)`)
      .run(uuidv4(), '京A88888', '奥迪', 'A6L', 5);
    db.prepare(`INSERT INTO vehicles (id, plate_number, brand, model, seats) VALUES (?, ?, ?, ?, ?)`)
      .run(uuidv4(), '京B66666', '别克', 'GL8', 7);

    // Seed demo seals
    db.prepare(`INSERT INTO seals (id, name, code, type) VALUES (?, ?, ?, ?)`)
      .run(uuidv4(), '公司公章', 'SEAL_OFFICIAL', 'official');
    db.prepare(`INSERT INTO seals (id, name, code, type) VALUES (?, ?, ?, ?)`)
      .run(uuidv4(), '合同专用章', 'SEAL_CONTRACT', 'contract');

    // Seed demo announcement
    db.prepare(`INSERT INTO announcements (id, title, content, is_top) VALUES (?, ?, ?, 1)`)
      .run(uuidv4(), '欢迎使用FOIP业财一体化平台', '<p>FOIP系统已正式上线运行，请各部门同事尽快熟悉系统操作。</p><p>如有任何问题，请联系系统管理员。</p>');

    // Seed default opportunity stages
    const stages = [
      ['初步接触', 'initial_contact', 10, 1, 0],
      ['需求分析', 'needs_analysis', 25, 2, 0],
      ['方案报价', 'solution_proposal', 50, 3, 0],
      ['谈判磋商', 'negotiation', 75, 4, 0],
      ['赢单', 'won', 100, 5, 1],
      ['输单', 'lost', 0, 6, 1]
    ];
    stages.forEach(([name, code, probability, sort_order, is_end]) => {
      db.prepare('INSERT INTO opportunity_stages (id, name, code, probability, sort_order, is_end, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), name, code, probability, sort_order, is_end, 'default');
    });

    // Seed demo opportunities with mixed pool types
    const demoOpps = [
      { code: 'OPP-00001', name: '企业ERP系统升级', customer_id: '', pool_type: 'public', owner_id: null, stage_code: 'initial_contact', source: '线上推广', expected_amount: 500000, expected_close_date: '2026-09-30' },
      { code: 'OPP-00002', name: '智慧园区安防项目', customer_id: '', pool_type: 'private', owner_id: null, stage_code: 'needs_analysis', source: '客户转介绍', expected_amount: 1200000, expected_close_date: '2026-08-15' },
      { code: 'OPP-00003', name: '云计算平台搭建', customer_id: '', pool_type: 'public', owner_id: null, stage_code: 'solution_proposal', source: '招标信息', expected_amount: 3000000, expected_close_date: '2026-11-01' },
      { code: 'OPP-00004', name: '数据分析中台建设', customer_id: '', pool_type: 'private', owner_id: null, stage_code: 'negotiation', source: '展会获取', expected_amount: 800000, expected_close_date: '2026-07-20' },
      { code: 'OPP-00005', name: '移动办公APP开发', customer_id: '', pool_type: 'public', owner_id: null, stage_code: 'initial_contact', source: '合作伙伴推荐', expected_amount: 350000, expected_close_date: '2026-10-15' }
    ];
    demoOpps.forEach(opp => {
      const oppId = uuidv4();
      db.prepare(`INSERT INTO opportunities (id, code, name, customer_id, stage_code, pool_type, owner_id, source, expected_amount, expected_close_date, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(oppId, opp.code, opp.name, opp.customer_id, opp.stage_code, opp.pool_type, opp.owner_id, opp.source, opp.expected_amount, opp.expected_close_date, 'default', '');
      // Create pool record
      db.prepare(`INSERT INTO opportunity_pools (id, opportunity_id, pool_type, owner_id, tenant_id) VALUES (?, ?, ?, ?, ?)`)
        .run(uuidv4(), oppId, opp.pool_type, opp.owner_id, 'default');
    });

    // Seed default payment terms templates
    const termsTemplates = [
      { code: 'ONE-SHOT', name: '一次性全款', type: 'one_shot', installments: '[{"ratio":1.0,"offset_days":0,"name":"全款"}]', is_system: 1 },
      { code: '50-50', name: '50-50货前货后', type: 'installment', installments: '[{"ratio":0.5,"offset_days":0,"name":"预付"},{"ratio":0.5,"offset_days":30,"name":"到货"}]', is_system: 1 },
      { code: '30-30-40', name: '30-30-40三期', type: 'installment', installments: '[{"ratio":0.3,"offset_days":0,"name":"预付款"},{"ratio":0.3,"offset_days":30,"name":"验收款"},{"ratio":0.4,"offset_days":60,"name":"质保金"}]', is_system: 1 },
      { code: '30-30-30-10', name: '30-30-30-10四期', type: 'installment', installments: '[{"ratio":0.3,"offset_days":0,"name":"首期"},{"ratio":0.3,"offset_days":30,"name":"二期"},{"ratio":0.3,"offset_days":60,"name":"三期"},{"ratio":0.1,"offset_days":90,"name":"尾款"}]', is_system: 1 },
      { code: 'MILESTONE', name: '里程碑挂钩', type: 'milestone_linked', installments: '[{"ratio":0.3,"trigger":"contract_sign","name":"签约款"},{"ratio":0.5,"trigger":"milestone_acceptance","name":"验收款"},{"ratio":0.2,"trigger":"final_acceptance","name":"终验款"}]', is_system: 1 }
    ];
    termsTemplates.forEach(t => {
      const existing = db.prepare('SELECT id FROM payment_terms_templates WHERE code = ?').get(t.code);
      if (!existing) {
        db.prepare('INSERT INTO payment_terms_templates (id, code, name, type, installments, is_system) VALUES (?, ?, ?, ?, ?, ?)')
          .run(uuidv4(), t.code, t.name, t.type, t.installments, t.is_system);
      }
    });

    // Seed default overdue rule (global)
    const existingRule = db.prepare("SELECT id FROM payment_overdue_rules WHERE scope = 'global'").get();
    if (!existingRule) {
      db.prepare(`INSERT INTO payment_overdue_rules (id, scope, priority, pre_due_days, overdue_intervals, notify_channels, notify_recipients) VALUES (?, 'global', 0, '[7,3,1]', '[1,7,15,30,60]', '["in_app","email"]', '["owner","finance"]')`)
        .run(uuidv4());
    }

    // Seed demo payment records (linked to existing contracts)
    const existingContracts = db.prepare('SELECT id, amount as contract_amount, customer_id FROM contracts LIMIT 5').all();
    existingContracts.forEach((ct, idx) => {
      const planExisting = db.prepare('SELECT id FROM payment_plans WHERE source_id = ?').get(ct.id);
      if (!planExisting && ct.contract_amount > 0) {
        const planId = uuidv4();
        const planCode = `PP-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(idx + 1).padStart(4, '0')}`;
        const terms = JSON.parse(db.prepare("SELECT installments FROM payment_terms_templates WHERE code = '30-30-40'").get().installments);
        const startDate = '2026-06-01';

        db.prepare(`INSERT INTO payment_plans (id, code, name, source_type, source_id, customer_id, total_amount, terms_template_code, installment_count, status, start_date, owner_id) VALUES (?, ?, ?, 'contract', ?, ?, ?, '30-30-40', ?, 'active', ?, ?)`)
          .run(planId, planCode, `合同${idx + 1}回款计划`, ct.id, ct.customer_id || '', ct.contract_amount, terms.length, startDate, '');

        let cumulativeDays = 0;
        terms.forEach((term, tIdx) => {
          const itemAmount = Math.round(ct.contract_amount * term.ratio * 100) / 100;
          cumulativeDays += term.offset_days || 0;
          const dueDate = new Date(startDate);
          dueDate.setDate(dueDate.getDate() + cumulativeDays);

          const itemId = uuidv4();
          db.prepare(`INSERT INTO payment_plan_items (id, plan_id, sequence_num, name, amount, due_date, trigger_type, status, overdue_days) VALUES (?, ?, ?, ?, ?, ?, 'date', ?, ?)`)
            .run(itemId, planId, tIdx + 1, term.name || `第${tIdx + 1}期`, itemAmount, dueDate.toISOString().slice(0, 10), 'pending', 0);

          // Simulate some received payments
          if (tIdx === 0) {
            const recCode = `PR-${new Date().toISOString().slice(0, 7).replace('-', '')}-${String(idx * 3 + 1).padStart(4, '0')}`;
            const recId = uuidv4();
            db.prepare(`INSERT INTO payment_records (id, code, contract_id, plan_item_id, customer_id, amount, payment_date, payment_method, matched_amount, unmatched_amount, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'bank_transfer', ?, ?, 'partial')`)
              .run(recId, recCode, ct.id, itemId, ct.customer_id || '', itemAmount, dueDate.toISOString().slice(0, 10), itemAmount, 0);
            db.prepare("UPDATE payment_plan_items SET received_amount = ?, status = 'received' WHERE id = ?")
              .run(itemAmount, itemId);
          }
        });
      }
    });

    // Seed bidding evaluation templates
    const evalTemplates = [
      { name: '综合评分法(标准)', method: 'comprehensive', criteria: '[{"key":"price","label":"价格","weight":40,"max":100},{"key":"tech","label":"技术方案","weight":35,"max":100},{"key":"service","label":"服务能力","weight":15,"max":100},{"key":"delivery","label":"交付能力","weight":10,"max":100}]', is_system: 1 },
      { name: '最低价法', method: 'lowest_price', criteria: '[{"key":"price","label":"价格","weight":100,"max":100}]', is_system: 1 },
    ];
    evalTemplates.forEach(t => {
      const existing = db.prepare('SELECT id FROM tender_evaluation_templates WHERE name = ?').get(t.name);
      if (!existing) {
        db.prepare('INSERT INTO tender_evaluation_templates (id, name, method, criteria, is_system) VALUES (?, ?, ?, ?, ?)')
          .run(uuidv4(), t.name, t.method, t.criteria, t.is_system);
      }
    });

    // Seed default tenant config (P0-D 共享前置)
    const defaultTenantConfigs = [
      { key: 'company_name', value: '示例科技有限公司', type: 'string', mod: 'system', desc: '公司名称' },
      { key: 'default_currency', value: 'CNY', type: 'string', mod: 'finance', desc: '默认币种' },
      { key: 'timezone', value: 'Asia/Shanghai', type: 'string', mod: 'system', desc: '时区' },
      { key: 'fiscal_year_start', value: '01-01', type: 'string', mod: 'finance', desc: '财年开始日期' },
      { key: 'approval_enabled', value: 'true', type: 'boolean', mod: 'system', desc: '是否启用审批流' },
      { key: 'erp_sync_enabled', value: 'false', type: 'boolean', mod: 'finance', desc: '是否启用ERP同步' },
      { key: 'expense_require_invoice', value: 'true', type: 'boolean', mod: 'finance', desc: '报销是否需要发票' },
      { key: 'expense_approval_threshold', value: '5000', type: 'number', mod: 'finance', desc: '报销审批阈值(元)' },
      { key: 'max_login_attempts', value: '5', type: 'number', mod: 'system', desc: '最大登录尝试次数' },
      { key: 'session_timeout_minutes', value: '120', type: 'number', mod: 'system', desc: '会话超时(分钟)' },
      { key: 'password_min_length', value: '8', type: 'number', mod: 'system', desc: '密码最小长度' },
      { key: 'password_require_special', value: 'true', type: 'boolean', mod: 'system', desc: '密码是否要求特殊字符' },
      { key: 'tender_auto_close_days', value: '30', type: 'number', mod: 'bidding', desc: '招标自动关闭天数' },
      { key: 'payment_overdue_days', value: '30', type: 'number', mod: 'otc', desc: '回款逾期警告天数' },
      { key: 'acceptance_auto_archive_days', value: '90', type: 'number', mod: 'acceptance', desc: '验收自动归档天数' },
    ];
    defaultTenantConfigs.forEach(c => {
      const existing = db.prepare('SELECT id FROM tenant_config WHERE config_key = ? AND tenant_id = ?').get(c.key, 'default');
      if (!existing) {
        db.prepare('INSERT INTO tenant_config (id, tenant_id, config_key, config_value, value_type, module, description) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(uuidv4(), 'default', c.key, c.value, c.type, c.mod, c.desc);
      }
    });

    // Seed 25 个预置 config_key (P1-2 Config Engine)
    // 分 7 大域：tender(6) + otc(6) + acceptance(5) + customer(2) + opportunity(1) + contract(1) + system(4)
    const seedConfigKeys = [
      // ===== tender.* (6) =====
      { key: 'tender.types', label: '招投标采购方式', type: 'list', module: 'tender', value: JSON.stringify([
        { value: 'open_bidding', label: '公开招标' },
        { value: 'invited_bidding', label: '邀请招标' },
        { value: 'inquiry_comparison', label: '询比价' },
        { value: 'competitive_negotiation', label: '竞争性谈判' },
        { value: 'single_source', label: '单一来源' },
        { value: 'other', label: '其他' },
      ]) },
      { key: 'tender.scoring.methods', label: '评标方法', type: 'list', module: 'tender', value: JSON.stringify([
        { value: 'comprehensive', label: '综合评分法' },
        { value: 'lowest_price', label: '最低价法' },
        { value: 'value_based', label: '性价比法' },
      ]) },
      { key: 'tender.participant.roles', label: '参与方角色', type: 'list', module: 'tender', value: JSON.stringify([
        { value: 'self', label: '我方' },
        { value: 'competitor', label: '竞争对手' },
        { value: 'partner', label: '合作方' },
        { value: 'consultant', label: '咨询方' },
        { value: 'expert', label: '评审专家' },
        { value: 'other', label: '其他' },
      ]) },
      { key: 'tender.scoring.criteria', label: '评分维度模板', type: 'json', module: 'tender', value: JSON.stringify({
        comprehensive: [
          { key: 'price', label: '价格', weight: 40, max: 100 },
          { key: 'tech', label: '技术方案', weight: 35, max: 100 },
          { key: 'service', label: '服务能力', weight: 15, max: 100 },
          { key: 'delivery', label: '交付能力', weight: 10, max: 100 },
        ],
        lowest_price: [
          { key: 'price', label: '价格', weight: 100, max: 100 },
        ],
      }) },
      { key: 'tender.type_field_visibility', label: '采购方式字段可见性', type: 'json', module: 'tender', value: JSON.stringify({
        open_bidding: { prequalification: 'required', bid_deposit: 'optional', rounds: 'visible', scoring: 'comprehensive', opening: 'required' },
        invited_bidding: { prequalification: 'hidden', bid_deposit: 'optional', rounds: 'visible', scoring: 'comprehensive', opening: 'required' },
        inquiry_comparison: { prequalification: 'hidden', bid_deposit: 'hidden', rounds: 'hidden', scoring: 'lowest_price', opening: 'hidden' },
        competitive_negotiation: { prequalification: 'hidden', bid_deposit: 'hidden', rounds: 'visible', scoring: 'value_based', opening: 'hidden' },
        single_source: { prequalification: 'hidden', bid_deposit: 'hidden', rounds: 'hidden', scoring: 'value_based', opening: 'hidden' },
      }) },
      { key: 'tender.custom_field_schema', label: '自定义字段Schema', type: 'json', module: 'tender', value: JSON.stringify([]) },

      // ===== otc.* (6) =====
      { key: 'otc.accounting_period.templates', label: '账期模板', type: 'json', module: 'otc', value: JSON.stringify([
        { code: '30-30-40', name: '3:3:4 标准', ratios: [0.3, 0.3, 0.4] },
        { code: '30-70', name: '3:7 预付', ratios: [0.3, 0.7] },
        { code: '100', name: '全额预付', ratios: [1.0] },
        { code: '50-50', name: '5:5 分期', ratios: [0.5, 0.5] },
      ]) },
      { key: 'otc.overdue.rules', label: '逾期规则', type: 'json', module: 'otc', value: JSON.stringify([
        { days: 7, level: 'reminder', action: '站内信提醒' },
        { days: 15, level: 'warning', action: '邮件+站内信' },
        { days: 30, level: 'escalation', action: '短信+邮件+抄送上级' },
        { days: 60, level: 'legal', action: '法务介入' },
      ]) },
      { key: 'otc.match.tolerance', label: '自动核销容差', type: 'number', module: 'otc', value: '0.01' },
      { key: 'otc.bad_debt.threshold', label: '坏账阈值(天)', type: 'number', module: 'otc', value: '180' },
      { key: 'otc.aging.buckets', label: '账龄分桶', type: 'json', module: 'otc', value: JSON.stringify([
        { label: '0-30天', min: 0, max: 30 },
        { label: '31-60天', min: 31, max: 60 },
        { label: '61-90天', min: 61, max: 90 },
        { label: '91-120天', min: 91, max: 120 },
        { label: '120天以上', min: 121, max: 99999 },
      ]) },
      { key: 'otc.bank_import.parsers', label: '银行流水解析器', type: 'json', module: 'otc', value: JSON.stringify([
        { bank: 'ICBC', label: '工商银行', parser: 'icbc_csv', enabled: true },
        { bank: 'CCB', label: '建设银行', parser: 'ccb_csv', enabled: true },
        { bank: 'BOC', label: '中国银行', parser: 'boc_csv', enabled: true },
      ]) },

      // ===== acceptance.* (5) =====
      { key: 'acceptance.types', label: '验收类型', type: 'list', module: 'acceptance', value: JSON.stringify([
        { value: 'goods', label: '货物验收' },
        { value: 'service', label: '服务验收' },
        { value: 'phase', label: '阶段验收' },
        { value: 'final', label: '终验' },
      ]) },
      { key: 'acceptance.criteria.templates', label: '验收标准模板', type: 'json', module: 'acceptance', value: JSON.stringify({
        goods: [
          { key: 'quantity', label: '到货数量', type: 'quantity', expected: '100%', weight: 0.4, required: true },
          { key: 'appearance', label: '外观完好', type: 'spec', expected: '无破损', weight: 0.3, required: true },
          { key: 'spec', label: '规格符合', type: 'spec', expected: '与合同一致', weight: 0.3, required: true },
        ],
        service: [
          { key: 'sla', label: 'SLA达成率', type: 'sla', expected: '99.5%', weight: 0.4, required: true },
          { key: 'satisfaction', label: '客户满意度', type: 'subjective', expected: '>=8分', weight: 0.3, required: false },
          { key: 'docs', label: '交付文档完整', type: 'spec', expected: '全部提交', weight: 0.3, required: true },
        ],
      }) },
      { key: 'acceptance.signature.methods', label: '签署方式', type: 'list', module: 'acceptance', value: JSON.stringify([
        { value: 'digital', label: '电子签章' },
        { value: 'physical', label: '纸质签字' },
        { value: 'sms_code', label: '短信验证码' },
      ]) },
      { key: 'acceptance.trigger.actions', label: '触发动作', type: 'list', module: 'acceptance', value: JSON.stringify([
        { value: 'notify', label: '通知相关方' },
        { value: 'final_invoice', label: '触发终验发票' },
        { value: 'close_project', label: '关闭项目' },
        { value: 'archive', label: '归档' },
      ]) },
      { key: 'acceptance.trigger.defaults', label: '触发默认配置', type: 'json', module: 'acceptance', value: JSON.stringify({
        auto_archive_days: 90,
        final_invoice_template: 'FINAL-INV',
        notify_channels: ['in_app', 'email'],
        reopen_allowed: true,
        reopen_days_limit: 30,
      }) },

      // ===== customer.* (2) =====
      { key: 'customer.levels', label: '客户等级', type: 'list', module: 'customer', value: JSON.stringify([
        { value: 'A', label: 'A级-战略' },
        { value: 'B', label: 'B级-重点' },
        { value: 'C', label: 'C级-普通' },
        { value: 'D', label: 'D级-潜在' },
      ]) },
      { key: 'customer.industry_tags', label: '行业标签', type: 'list', module: 'customer', value: JSON.stringify([
        { value: 'gov', label: '政府' },
        { value: 'finance', label: '金融' },
        { value: 'manufacture', label: '制造' },
        { value: 'education', label: '教育' },
        { value: 'healthcare', label: '医疗' },
        { value: 'retail', label: '零售' },
        { value: 'it', label: '信息技术' },
        { value: 'energy', label: '能源' },
      ]) },

      // ===== opportunity.* (1) =====
      { key: 'opportunity.stages', label: '商机阶段', type: 'json', module: 'opportunity', value: JSON.stringify([
        { code: 'initial_contact', label: '初步接触', order: 1, win_rate: 10 },
        { code: 'requirement', label: '需求确认', order: 2, win_rate: 25 },
        { code: 'proposal', label: '方案报价', order: 3, win_rate: 40 },
        { code: 'negotiation', label: '商务谈判', order: 4, win_rate: 60 },
        { code: 'won', label: '赢单', order: 5, win_rate: 100 },
        { code: 'lost', label: '输单', order: 6, win_rate: 0 },
      ]) },

      // ===== contract.* (1) =====
      { key: 'contract.terms.templates', label: '合同条款模板', type: 'json', module: 'contract', value: JSON.stringify([
        { code: 'standard', label: '标准合同', payment_terms: '30-30-40', acceptance_days: 30 },
        { code: 'prepaid', label: '预付合同', payment_terms: '50-50', acceptance_days: 15 },
        { code: 'subscription', label: '订阅合同', payment_terms: 'monthly', acceptance_days: 7 },
      ]) },

      // ===== system.* (4) =====
      { key: 'system.ui.theme', label: 'UI主题', type: 'json', module: 'system', value: JSON.stringify({
        primaryColor: '#1677ff',
        borderRadius: 6,
        compactMode: false,
      }) },
      { key: 'system.i18n', label: '国际化配置', type: 'json', module: 'system', value: JSON.stringify({
        default_locale: 'zh-CN',
        supported_locales: ['zh-CN', 'en-US'],
        date_format: 'YYYY-MM-DD',
      }) },
      { key: 'system.notification.channels', label: '通知通道配置', type: 'json', module: 'system', value: JSON.stringify({
        in_app: { enabled: true },
        email: { enabled: false, provider: 'smtp' },
        sms: { enabled: false },
        dingtalk: { enabled: false },
        feishu: { enabled: false },
        wecom: { enabled: false },
      }) },
      { key: 'system.cache.ttl', label: '缓存TTL配置', type: 'json', module: 'system', value: JSON.stringify({
        default_seconds: 300,
        config_value_seconds: 600,
        user_session_seconds: 7200,
      }) },
    ];

    const insertSchema = db.prepare('INSERT OR IGNORE INTO config_schemas (id, module, key, label, schema, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insertValue = db.prepare('INSERT OR IGNORE INTO config_values (id, module, key, value, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?)');

    seedConfigKeys.forEach(c => {
      const schemaId = uuidv4();
      const valueId = uuidv4();
      const schema = JSON.stringify({ type: c.type, key: c.key, module: c.module });
      try {
        insertSchema.run(schemaId, c.module, c.key, c.label, schema, `预置配置: ${c.label}`, 'default');
        insertValue.run(valueId, c.module, c.key, c.value, `预置值: ${c.label}`, 'default');
      } catch (e) {
        // 已存在则跳过（UNIQUE 冲突）
      }
    });

    // Seed demo tenders
    const demoTenders = [
      { code: 'TB-2026-0001', name: '智慧政务平台建设项目', type: 'open_bidding', procurement_org: '某市政务服务中心', subject_category: 'service', estimated_amount: 5800000, status: 'evaluating', publish_date: '2026-06-15', bid_deadline: '2026-07-10' },
      { code: 'TB-2026-0002', name: '工业园区安防监控系统', type: 'invited_bidding', procurement_org: '某工业园管委会', subject_category: 'goods', estimated_amount: 1200000, status: 'bidding', publish_date: '2026-06-20', bid_deadline: '2026-07-15' },
      { code: 'TB-2026-0003', name: '企业ERP系统采购', type: 'competitive_negotiation', procurement_org: '某制造集团', subject_category: 'goods', estimated_amount: 3500000, status: 'draft', publish_date: '2026-07-01', bid_deadline: '2026-08-01' },
    ];
    demoTenders.forEach(t => {
      const existing = db.prepare('SELECT id FROM tenders WHERE code = ?').get(t.code);
      if (!existing) {
        db.prepare(`INSERT INTO tenders (id, code, name, type, procurement_org, subject_category, estimated_amount, status, publish_date, bid_deadline, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(uuidv4(), t.code, t.name, t.type, t.procurement_org, t.subject_category, t.estimated_amount, t.status, t.publish_date, t.bid_deadline, '');
      }
    });

    // Seed acceptance criterion templates
    const acceptanceTemplates = [
      { name: '货物验收(标准)', apply_to: 'goods', criteria_def: '[{"name":"到货数量","type":"quantity","expected":"100%","weight":0.4,"required":true},{"name":"外观完好","type":"spec","expected":"无破损","weight":0.3,"required":true},{"name":"规格符合","type":"spec","expected":"与合同一致","weight":0.3,"required":true}]', is_system: 1 },
      { name: '服务验收(标准)', apply_to: 'service', criteria_def: '[{"name":"SLA达成率","type":"sla","expected":"99.5%","weight":0.4,"required":true},{"name":"客户满意度","type":"subjective","expected":">=8分","weight":0.3,"required":false},{"name":"交付文档完整","type":"spec","expected":"全部提交","weight":0.3,"required":true}]', is_system: 1 },
      { name: '项目阶段验收', apply_to: 'phase', criteria_def: '[{"name":"里程碑达成","type":"spec","expected":"按计划完成","weight":0.5,"required":true},{"name":"交付物质量","type":"subjective","expected":">=8分","weight":0.3,"required":true},{"name":"文档归档","type":"spec","expected":"完整","weight":0.2,"required":true}]', is_system: 1 },
    ];
    acceptanceTemplates.forEach(t => {
      const existing = db.prepare('SELECT id FROM acceptance_criterion_tpls WHERE name = ?').get(t.name);
      if (!existing) {
        db.prepare('INSERT INTO acceptance_criterion_tpls (id, name, apply_to, criteria_def, is_system) VALUES (?, ?, ?, ?, ?)')
          .run(uuidv4(), t.name, t.apply_to, t.criteria_def, t.is_system);
      }
    });

    // Seed demo acceptances
    const demoAcceptances = [
      { code: 'AC-2026-0001', title: 'ERP系统第一期验收', acceptance_type: 'phase', status: 'reviewing', amount: 500000 },
      { code: 'AC-2026-0002', title: '服务器设备到货验收', acceptance_type: 'goods', status: 'draft', amount: 200000 },
    ];
    demoAcceptances.forEach(a => {
      const existing = db.prepare('SELECT id FROM acceptances WHERE code = ?').get(a.code);
      if (!existing) {
        const id = uuidv4();
        db.prepare('INSERT INTO acceptances (id, code, title, acceptance_type, status, amount, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(id, a.code, a.title, a.acceptance_type, a.status, a.amount, '');
        // Add sample items for first acceptance
        if (a.code === 'AC-2026-0001') {
          db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, actual_value, item_result, weight, is_required, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(uuidv4(), id, '系统功能完整性', 'spec', '全部功能模块通过', '已通过95%', 'pending', 0.5, 1, 1);
          db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, actual_value, item_result, weight, is_required, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(uuidv4(), id, '性能指标', 'sla', '响应时间<200ms', '平均180ms', 'passed', 0.3, 1, 2);
          db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, actual_value, item_result, weight, is_required, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(uuidv4(), id, '客户满意度', 'subjective', '>=8分', '', 'pending', 0.2, 0, 3);
        }
      }
    });

    console.log('Database initialized with seed data');
  }
}

// ==================== Bootstrap ====================
async function bootstrap() {
  await initSqlJsDb();
  db = new Database(DB_PATH);
  db.pragma();

  initDatabase();

  // Migrate existing notifications table with Notify Hub columns
  try { db.exec(`ALTER TABLE notifications ADD COLUMN channel TEXT DEFAULT 'in_app'`); } catch {}
  try { db.exec(`ALTER TABLE notifications ADD COLUMN event_type TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE notifications ADD COLUMN template_code TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE notifications ADD COLUMN send_status TEXT DEFAULT 'sent'`); } catch {}

  // Migrate existing expenses table with ERP integration columns
  try { db.exec(`ALTER TABLE expenses ADD COLUMN erp_resp_id TEXT DEFAULT ''`); } catch {}
  try { db.exec(`ALTER TABLE expenses ADD COLUMN type TEXT NOT NULL DEFAULT 'other'`); } catch {}
  try { db.exec(`ALTER TABLE expenses ADD COLUMN expense_date TEXT NOT NULL DEFAULT (date('now'))`); } catch {}
  try { db.exec(`ALTER TABLE expenses ADD COLUMN currency TEXT NOT NULL DEFAULT 'CNY'`); } catch {}
  try { db.exec(`ALTER TABLE expenses ADD COLUMN project_id TEXT`); } catch {}
  try { db.exec(`ALTER TABLE expenses ADD COLUMN dept_id TEXT`); } catch {}

  // tenant_config 新增列兼容（module, is_active）
  try { db.exec(`ALTER TABLE tenant_config ADD COLUMN module TEXT NOT NULL DEFAULT 'system'`); } catch {}
  try { db.exec(`ALTER TABLE tenant_config ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1`); } catch {}

// ==================== ERP Adapter Helpers ====================

/**
 * Submit an expense to the configured ERP system.
 * Returns the ERP-side expense ID on success.
 */
async function submitExpenseToERP(vendor, config, expenseData) {
  const timeout = config.timeout || 30000;

  switch (vendor) {
    // ===== Yonyou NC =====
    case 'yonyou_nc': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('用友NC: base_url 未配置');

      // Step 1: get token
      const tokenResp = await axios.post(`${baseUrl}/nccloud/opm/login`, {
        usercode: config.username,
        password: config.password,
      }, { timeout });
      const token = tokenResp.data?.data?.token;
      if (!token) throw new Error('用友NC: 获取token失败');

      // Step 2: submit expense
      const resp = await axios.post(`${baseUrl}/nccloud/er/expense/save`, {
        code: expenseData.code,
        type: expenseData.type,
        amount: expenseData.amount,
        currency: expenseData.currency,
        user_id: String(expenseData.user_id),
        dept_id: expenseData.dept_id ? String(expenseData.dept_id) : '',
      }, {
        headers: { access_token: token, 'Content-Type': 'application/json' },
        timeout,
      });
      return resp.data?.data?.expense_id || `nc_expense_${expenseData.code}`;
    }

    // ===== Yonyou U8C =====
    case 'yonyou_u8c': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('用友U8C: base_url 未配置');
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');

      const resp = await axios.post(`${baseUrl}/api/er/expense`, {
        code: expenseData.code,
        type: expenseData.type,
        amount: expenseData.amount,
        currency: expenseData.currency,
        user_id: String(expenseData.user_id),
        dept_id: expenseData.dept_id ? String(expenseData.dept_id) : '',
      }, {
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        timeout,
      });
      return resp.data?.expense_id || `u8c_expense_${expenseData.code}`;
    }

    // ===== Kingdee Cloud =====
    case 'kingdee_cloud': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('金蝶云: base_url 未配置');

      const resp = await axios.post(`${baseUrl}/jdy/v2/er/expense/save`, {
        code: expenseData.code,
        type: expenseData.type,
        amount: expenseData.amount,
        currency: expenseData.currency,
        user_id: String(expenseData.user_id),
        dept_id: expenseData.dept_id ? String(expenseData.dept_id) : '',
      }, {
        headers: {
          'Content-Type': 'application/json',
          'X-App-ID': config.app_id || '',
          'X-App-Secret': config.app_secret || '',
        },
        timeout,
      });
      return resp.data?.data?.id || `kingdee_expense_${expenseData.code}`;
    }

    // ===== SAP S/4HANA =====
    case 'sap_s4': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('SAP S/4HANA: base_url 未配置');
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');

      const resp = await axios.post(`${baseUrl}/sap/opu/odata/sap/API_EXPENSEPOSTING/ExpenseReport`, {
        CompanyCode: config.client_id || '',
        DocumentDate: new Date().toISOString().slice(0, 10),
        PostingDate: new Date().toISOString().slice(0, 10),
        DocumentHeaderText: expenseData.code,
        Reference: expenseData.code,
        ExpenseType: expenseData.type,
        Amount: expenseData.amount,
        Currency: expenseData.currency,
        UserID: String(expenseData.user_id),
        DeptID: expenseData.dept_id ? String(expenseData.dept_id) : '',
      }, {
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
          'X-CSRF-Token': 'Fetch',
        },
        timeout,
      });
      return resp.data?.d?.ExpenseDocument || `sap_expense_${expenseData.code}`;
    }

    default:
      throw new Error(`不支持的ERP类型: ${vendor}`);
  }
}

/**
 * Push an accounting voucher to the configured ERP system.
 */
async function pushVoucherToERP(vendor, config, voucherData) {
  const timeout = config.timeout || 30000;

  switch (vendor) {
    case 'yonyou_nc': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('用友NC: base_url 未配置');

      const tokenResp = await axios.post(`${baseUrl}/nccloud/opm/login`, {
        usercode: config.username,
        password: config.password,
      }, { timeout });
      const token = tokenResp.data?.data?.token;
      if (!token) throw new Error('用友NC: 获取token失败');

      await axios.post(`${baseUrl}/nccloud/gl/voucher/save`, voucherData, {
        headers: { access_token: token, 'Content-Type': 'application/json' },
        timeout,
      });
      return;
    }

    case 'yonyou_u8c': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('用友U8C: base_url 未配置');
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');

      await axios.post(`${baseUrl}/api/gl/voucher`, voucherData, {
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        timeout,
      });
      return;
    }

    case 'kingdee_cloud': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('金蝶云: base_url 未配置');

      await axios.post(`${baseUrl}/jdy/v2/fi/voucher/save`, voucherData, {
        headers: {
          'Content-Type': 'application/json',
          'X-App-ID': config.app_id || '',
          'X-App-Secret': config.app_secret || '',
        },
        timeout,
      });
      return;
    }

    case 'sap_s4': {
      const baseUrl = config.base_url;
      if (!baseUrl) throw new Error('SAP S/4HANA: base_url 未配置');
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');

      await axios.post(`${baseUrl}/sap/opu/odata/sap/API_GLACCOUNTPOSTING/JournalEntry`, voucherData, {
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
          'X-CSRF-Token': 'Fetch',
        },
        timeout,
      });
      return;
    }

    default:
      throw new Error(`不支持的ERP类型: ${vendor}`);
  }
}

// ==================== Middleware (global, before routes) ====================
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Origin', 'Content-Type', 'Accept', 'Authorization', 'X-Request-ID'],
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (req.path.startsWith('/api/') || req.path === '/health') {
      console.log(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
    }
  });
  next();
});

// Static files (no auth required) — disable caching for dev
const staticDir = process.env.FOIP_STATIC_DIR || path.join(__dirname, 'dist');
app.use('/assets', express.static(path.join(staticDir, 'assets'), {
  setHeaders: (res) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
}));
app.use('/vite.svg', (req, res) => {
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(staticDir, 'vite.svg'));
});

// JWT Auth middleware — checks every request, skips non-API and auth endpoints
app.use((req, res, next) => {
  // Only apply auth to /api/* routes
  if (!req.path.startsWith('/api/')) {
    return next();
  }
  // Skip auth for login and refresh endpoints
  if (req.path === '/api/v1/auth/login' || req.path === '/api/v1/auth/refresh') {
    return next();
  }
  
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ code: 401, message: '未登录或Token已过期' });
  }
  
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_ACCESS_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ code: 401, message: 'Token无效或已过期' });
  }
});

// ==================== Health Check ====================
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'foip-node', version: '1.0.0' });
});

// ==================== Auth API ====================
app.post('/api/v1/auth/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.json({ code: 400, message: '用户名和密码不能为空', data: null });
  }
  
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND status = ?').get(username, 'active');
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.json({ code: 401, message: '用户名或密码错误', data: null });
  }
  
  const accessToken = jwt.sign(
    { id: user.id, username: user.username, real_name: user.real_name, tenant_id: user.tenant_id, is_admin: user.is_admin },
    JWT_ACCESS_SECRET,
    { expiresIn: JWT_ACCESS_TTL }
  );
  const refreshToken = jwt.sign(
    { id: user.id, type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_TTL }
  );
  
  res.json({
    code: 0,
    message: '登录成功',
    data: {
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user.id,
        username: user.username,
        display_name: user.real_name || user.username,
        real_name: user.real_name,
        email: user.email,
        phone: user.phone || '',
        avatar_url: user.avatar || '',
        avatar: user.avatar || '',
        is_admin: user.is_admin,
        role_id: user.role_id,
        roles: user.role_id ? [user.role_id] : [],
        permissions: user.is_admin ? ['*'] : [],
        tenant_id: user.tenant_id
      }
    }
  });
});

app.post('/api/v1/auth/refresh', (req, res) => {
  const { refresh_token } = req.body;
  if (!refresh_token) {
    return res.json({ code: 400, message: '缺少refresh_token' });
  }
  try {
    const decoded = jwt.verify(refresh_token, JWT_REFRESH_SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(decoded.id);
    if (!user) return res.json({ code: 401, message: '用户不存在' });
    
    const accessToken = jwt.sign(
      { id: user.id, username: user.username, real_name: user.real_name, tenant_id: user.tenant_id, is_admin: user.is_admin },
      JWT_ACCESS_SECRET,
      { expiresIn: JWT_ACCESS_TTL }
    );
    res.json({ code: 0, data: { access_token: accessToken } });
  } catch {
    res.json({ code: 401, message: 'refresh_token无效' });
  }
});

app.post('/api/v1/auth/logout', (req, res) => {
  res.json({ code: 0, message: '已退出登录' });
});

app.get('/api/v1/auth/me', (req, res) => {
  const user = db.prepare('SELECT id, username, real_name, email, phone, avatar, is_admin, role_id, org_id, tenant_id FROM users WHERE id = ?').get(req.user.id);
  res.json({ code: 0, data: user });
});

// ==================== Helper Functions ====================
function success(res, data, message = 'ok') {
  res.json({ code: 0, message, data });
}

function fail(res, message = '操作失败', httpStatus = 400) {
  res.status(httpStatus).json({ code: -1, message, data: null });
}

function paginated(stmt, query, page = 1, pageSize = 20) {
  const offset = (page - 1) * pageSize;
  const total = db.prepare(`SELECT COUNT(*) as total FROM (${stmt.source})`).get(...stmt.iterateParams())?.total || 0;
  const list = db.prepare(`${stmt.source} LIMIT ? OFFSET ?`).all(...stmt.iterateParams(), pageSize, offset);
  return { list, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

// Simple paginated query helper
function listQuery(baseSQL, countSQL, params, req) {
  const page = parseInt(req.query.page) || 1;
  const pageSize = parseInt(req.query.page_size) || 20;
  const offset = (page - 1) * pageSize;
  const total = db.prepare(countSQL).get(...params)?.total || 0;
  const list = db.prepare(`${baseSQL} LIMIT ? OFFSET ?`).all(...params, pageSize, offset);
  return { list, total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
}

// ==================== System Management API ====================
app.get('/api/v1/system/users', (req, res) => {
  const params = [req.user.tenant_id];
  const result = listQuery(
    'SELECT id, username, real_name, email, phone, status, is_admin, role_id, org_id, created_at FROM users WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM users WHERE tenant_id = ?',
    params, req
  );
  success(res, result);
});

app.post('/api/v1/system/users', (req, res) => {
  const { username, password, real_name, email, phone, role_id, org_id } = req.body;
  if (!username || !password) return res.json({ code: 400, message: '用户名和密码不能为空' });
  
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) return res.json({ code: 400, message: '用户名已存在' });
  
  const id = uuidv4();
  const hashed = bcrypt.hashSync(password, 10);
  db.prepare(`INSERT INTO users (id, username, password, real_name, email, phone, role_id, org_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, username, hashed, real_name || '', email || '', phone || '', role_id || '', org_id || '', req.user.tenant_id);
  const user = db.prepare('SELECT id, username, real_name, email, phone, status, is_admin, role_id, org_id, created_at FROM users WHERE id = ?').get(id);
  success(res, user, '创建成功');
});

app.put('/api/v1/system/users/:id', (req, res) => {
  const { real_name, email, phone, role_id, org_id, status } = req.body;
  db.prepare(`UPDATE users SET real_name = COALESCE(?, real_name), email = COALESCE(?, email), phone = COALESCE(?, phone), role_id = COALESCE(?, role_id), org_id = COALESCE(?, org_id), status = COALESCE(?, status), updated_at = datetime('now') WHERE id = ?`)
    .run(real_name, email, phone, role_id, org_id, status, req.params.id);
  const user = db.prepare('SELECT id, username, real_name, email, phone, status, is_admin, role_id, org_id FROM users WHERE id = ?').get(req.params.id);
  success(res, user, '更新成功');
});

app.put('/api/v1/system/users/:id/status', (req, res) => {
  const { status } = req.body;
  db.prepare('UPDATE users SET status = ?, updated_at = datetime(\'now\') WHERE id = ?').run(status, req.params.id);
  success(res, null, '状态更新成功');
});

// Roles
app.get('/api/v1/system/roles', (req, res) => {
  const roles = db.prepare('SELECT * FROM roles WHERE tenant_id = ?').all(req.user.tenant_id);
  roles.forEach(r => { try { r.permissions = JSON.parse(r.permissions); } catch { r.permissions = []; } });
  success(res, { list: roles, total: roles.length });
});

app.post('/api/v1/system/roles', (req, res) => {
  const { name, code, description, permissions } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO roles (id, name, code, description, permissions, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name, code, description || '', JSON.stringify(permissions || []), req.user.tenant_id);
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
  success(res, role, '创建成功');
});

app.put('/api/v1/system/roles/:id', (req, res) => {
  const { name, description } = req.body;
  db.prepare('UPDATE roles SET name = COALESCE(?, name), description = COALESCE(?, description) WHERE id = ?')
    .run(name, description, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/system/roles/:id/permissions', (req, res) => {
  const { permissions } = req.body;
  db.prepare('UPDATE roles SET permissions = ? WHERE id = ?').run(JSON.stringify(permissions || []), req.params.id);
  success(res, null, '权限更新成功');
});

app.delete('/api/v1/system/roles/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM roles WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '角色不存在', 404);
  db.prepare('DELETE FROM roles WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// Organizations
app.get('/api/v1/system/organizations', (req, res) => {
  const orgs = db.prepare('SELECT * FROM organizations WHERE tenant_id = ? ORDER BY sort_order').all(req.user.tenant_id);
  success(res, orgs);
});

app.post('/api/v1/system/organizations', (req, res) => {
  const { name, parent_id, sort_order } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO organizations (id, name, parent_id, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, parent_id || '', sort_order || 0, req.user.tenant_id);
  const org = db.prepare('SELECT * FROM organizations WHERE id = ?').get(id);
  success(res, org, '创建成功');
});

app.put('/api/v1/system/organizations/:id', (req, res) => {
  const { name, parent_id, sort_order } = req.body;
  db.prepare('UPDATE organizations SET name = COALESCE(?, name), parent_id = COALESCE(?, parent_id), sort_order = COALESCE(?, sort_order) WHERE id = ?')
    .run(name, parent_id, sort_order, req.params.id);
  success(res, null, '更新成功');
});

// Approval Templates
app.get('/api/v1/system/approval-templates', (req, res) => {
  const templates = db.prepare('SELECT * FROM approval_templates WHERE tenant_id = ?').all(req.user.tenant_id);
  templates.forEach(t => { try { t.nodes = JSON.parse(t.nodes); t.design = JSON.parse(t.design); } catch { t.nodes = []; t.design = {}; } });
  success(res, templates);
});

app.post('/api/v1/system/approval-templates', (req, res) => {
  const { name, code, type, nodes, design } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO approval_templates (id, name, code, type, nodes, design, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, name, code, type, JSON.stringify(nodes || []), JSON.stringify(design || {}), req.user.tenant_id);
  const template = db.prepare('SELECT * FROM approval_templates WHERE id = ?').get(id);
  success(res, template, '创建成功');
});

app.put('/api/v1/system/approval-templates/:id', (req, res) => {
  const { name, type, nodes } = req.body;
  db.prepare('UPDATE approval_templates SET name = COALESCE(?, name), type = COALESCE(?, type), nodes = COALESCE(?, nodes), updated_at = datetime(\'now\') WHERE id = ?')
    .run(name, type, nodes ? JSON.stringify(nodes) : undefined, req.params.id);
  success(res, null, '更新成功');
});

app.get('/api/v1/system/approval-templates/:id/design', (req, res) => {
  const template = db.prepare('SELECT design FROM approval_templates WHERE id = ?').get(req.params.id);
  success(res, template ? JSON.parse(template.design || '{}') : {});
});

app.put('/api/v1/system/approval-templates/:id/design', (req, res) => {
  db.prepare('UPDATE approval_templates SET design = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(JSON.stringify(req.body || {}), req.params.id);
  success(res, null, '设计更新成功');
});

app.delete('/api/v1/system/approval-templates/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM approval_templates WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '模板不存在', 404);
  db.prepare('DELETE FROM approval_templates WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// Code Rules
app.get('/api/v1/system/code-rules', (req, res) => {
  const rules = db.prepare('SELECT * FROM code_rules WHERE tenant_id = ?').all(req.user.tenant_id);
  success(res, rules);
});

app.post('/api/v1/system/code-rules', (req, res) => {
  const { name, entity_type, prefix, date_format, seq_length } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO code_rules (id, name, entity_type, prefix, date_format, seq_length, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, name, entity_type, prefix, date_format || 'YYYYMMDD', seq_length || 4, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM code_rules WHERE id = ?').get(id), '创建成功');
});

app.delete('/api/v1/system/code-rules/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM code_rules WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '编码规则不存在', 404);
  db.prepare('DELETE FROM code_rules WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// Business Types
app.get('/api/v1/system/business-types', (req, res) => {
  success(res, db.prepare('SELECT * FROM business_types WHERE tenant_id = ?').all(req.user.tenant_id));
});

app.post('/api/v1/system/business-types', (req, res) => {
  const { name, code, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO business_types (id, name, code, description, tenant_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, code, description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM business_types WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/system/business-types/:id', (req, res) => {
  const { name, description } = req.body;
  db.prepare('UPDATE business_types SET name = COALESCE(?, name), description = COALESCE(?, description) WHERE id = ?')
    .run(name, description, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/system/business-types/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM business_types WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '业务类型不存在', 404);
  db.prepare('DELETE FROM business_types WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// ==================== Notify Hub APIs ====================

// 通知列表（支持筛选）
app.get('/api/v1/system/notifications', (req, res) => {
  const { is_read, type, channel, event_type } = req.query;
  let where = 'WHERE user_id = ? AND tenant_id = ?';
  const params = [req.user.id, req.user.tenant_id];

  if (is_read !== undefined && is_read !== '') {
    where += ' AND is_read = ?';
    params.push(parseInt(is_read));
  }
  if (type) { where += ' AND type = ?'; params.push(type); }
  if (channel) { where += ' AND channel = ?'; params.push(channel); }
  if (event_type) { where += ' AND event_type = ?'; params.push(event_type); }

  const result = listQuery(
    `SELECT * FROM notifications ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as total FROM notifications ${where}`,
    params, req
  );
  success(res, result);
});

// 未读数
app.get('/api/v1/system/notifications/unread-count', (req, res) => {
  const row = db.prepare(
    'SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND tenant_id = ? AND is_read = 0'
  ).get(req.user.id, req.user.tenant_id);
  success(res, { count: row?.count || 0 });
});

// 标记已读
app.put('/api/v1/system/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  success(res, null, '已标记为已读');
});

// 全部已读
app.put('/api/v1/system/notifications/read-all', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND tenant_id = ? AND is_read = 0')
    .run(req.user.id, req.user.tenant_id);
  success(res, null, '已全部标记为已读');
});

// 删除通知
app.delete('/api/v1/system/notifications/:id', (req, res) => {
  db.prepare('DELETE FROM notifications WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  success(res, null, '已删除');
});

// SSE 实时推送端点
let sseClients = new Map(); // userId -> Set<res>

app.get('/api/v1/system/notifications/stream', (req, res) => {
  const token = req.query.token;
  if (!token) {
    return res.status(401).json({ code: 1001, message: 'Missing token' });
  }
  try {
    const decoded = jwt.verify(token, JWT_ACCESS_SECRET);
    req.user = decoded;
  } catch {
    return res.status(401).json({ code: 1001, message: 'Invalid token' });
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*',
  });

  // Send initial connection event
  res.write(`event: connected\ndata: {"status":"connected"}\n\n`);

  const userId = req.user.id;
  if (!sseClients.has(userId)) {
    sseClients.set(userId, new Set());
  }
  sseClients.get(userId).add(res);

  // Heartbeat every 30s
  const heartbeat = setInterval(() => {
    res.write(`: heartbeat\n\n`);
  }, 30000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const clients = sseClients.get(userId);
    if (clients) {
      clients.delete(res);
      if (clients.size === 0) sseClients.delete(userId);
    }
  });
});

// SSE 广播辅助函数
function notifySSE(userId, data) {
  const clients = sseClients.get(userId);
  if (!clients) return;
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  clients.forEach(client => {
    try { client.write(payload); } catch { /* client disconnected */ }
  });
}

// === 订阅偏好管理 ===

// 获取我的订阅列表
app.get('/api/v1/system/notification-subscriptions', (req, res) => {
  const subs = db.prepare(
    'SELECT * FROM notify_subscriptions WHERE user_id = ? AND tenant_id = ? ORDER BY event_type, channel'
  ).all(req.user.id, req.user.tenant_id);
  success(res, subs);
});

// 批量更新订阅
app.put('/api/v1/system/notification-subscriptions', (req, res) => {
  const { subscriptions } = req.body; // [{event_type, channel, is_enabled}]
  if (!Array.isArray(subscriptions)) {
    return res.status(400).json({ code: 2001, message: 'subscriptions must be an array' });
  }

  const upsert = db.prepare(
    `INSERT INTO notify_subscriptions (id, user_id, event_type, channel, is_enabled, tenant_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(user_id, event_type, channel) DO UPDATE SET is_enabled = ?, updated_at = datetime('now')`
  );

  const tx = db.transaction(() => {
    for (const s of subscriptions) {
      upsert.run(uuidv4(), req.user.id, s.event_type, s.channel, s.is_enabled ? 1 : 0, req.user.tenant_id, s.is_enabled ? 1 : 0);
    }
  });
  tx();
  success(res, null, '订阅更新成功');
});

// 可订阅事件清单
app.get('/api/v1/system/notification-subscriptions/events', (req, res) => {
  const events = [
    { event_type: 'tender.bid_submitted', name: '投标提交', module: '招投标', channels: ['in_app'] },
    { event_type: 'tender.bid_opened', name: '开标通知', module: '招投标', channels: ['in_app'] },
    { event_type: 'tender.awarded', name: '中标通知', module: '招投标', channels: ['in_app', 'email'] },
    { event_type: 'tender.lost', name: '未中标通知', module: '招投标', channels: ['in_app'] },
    { event_type: 'otc.payment.plan.created', name: '回款计划生成', module: 'OTC回款', channels: ['in_app'] },
    { event_type: 'otc.payment.record.created', name: '到账记录', module: 'OTC回款', channels: ['in_app'] },
    { event_type: 'otc.payment.matched', name: '核销完成', module: 'OTC回款', channels: ['in_app'] },
    { event_type: 'otc.payment.due_soon', name: '临期提醒', module: 'OTC回款', channels: ['in_app', 'email'] },
    { event_type: 'otc.payment.overdue', name: '逾期提醒', module: 'OTC回款', channels: ['in_app', 'email'] },
    { event_type: 'otc.payment.overdue_15d', name: '逾期15天', module: 'OTC回款', channels: ['in_app', 'email'] },
    { event_type: 'otc.payment.overdue_30d', name: '逾期30天', module: 'OTC回款', channels: ['in_app', 'email'] },
    { event_type: 'acceptance.submitted', name: '验收单提交', module: '验收管理', channels: ['in_app'] },
    { event_type: 'acceptance.customer_confirming', name: '待客户签署', module: '验收管理', channels: ['in_app'] },
    { event_type: 'acceptance.passed', name: '验收通过', module: '验收管理', channels: ['in_app', 'email'] },
    { event_type: 'acceptance.failed', name: '验收不通过', module: '验收管理', channels: ['in_app'] },
    { event_type: 'contract.created', name: '合同创建', module: '合同管理', channels: ['in_app'] },
    { event_type: 'contract.signed', name: '合同签署', module: '合同管理', channels: ['in_app'] },
    { event_type: 'contract.expiring', name: '合同临期', module: '合同管理', channels: ['in_app', 'email'] },
    { event_type: 'project.created', name: '项目立项', module: '项目管理', channels: ['in_app'] },
    { event_type: 'project.milestone_completed', name: '里程碑完成', module: '项目管理', channels: ['in_app'] },
    { event_type: 'approval.assigned', name: '审批待办', module: '审批流程', channels: ['in_app'] },
    { event_type: 'approval.completed', name: '审批完成', module: '审批流程', channels: ['in_app'] },
  ];
  success(res, events);
});

// === 通知模板管理（管理员） ===

app.get('/api/v1/system/notification-templates', (req, res) => {
  const templates = db.prepare(
    'SELECT * FROM notify_templates WHERE tenant_id = ? ORDER BY event_type, channel'
  ).all(req.user.tenant_id);
  success(res, templates);
});

app.get('/api/v1/system/notification-templates/:id', (req, res) => {
  const tpl = db.prepare('SELECT * FROM notify_templates WHERE id = ? AND tenant_id = ?')
    .get(req.params.id, req.user.tenant_id);
  if (!tpl) return res.status(404).json({ code: 3001, message: '模板不存在' });
  success(res, tpl);
});

app.put('/api/v1/system/notification-templates/:id', (req, res) => {
  const { name, title_template, content_template, is_active } = req.body;
  db.prepare(
    `UPDATE notify_templates SET
      name = COALESCE(?, name),
      title_template = COALESCE(?, title_template),
      content_template = COALESCE(?, content_template),
      is_active = COALESCE(?, is_active),
      updated_at = datetime('now')
    WHERE id = ? AND tenant_id = ?`
  ).run(name, title_template, content_template, is_active != null ? (is_active ? 1 : 0) : null, req.params.id, req.user.tenant_id);
  success(res, null, '模板更新成功');
});

// 模板预览
app.post('/api/v1/system/notification-templates/:id/preview', (req, res) => {
  const tpl = db.prepare('SELECT * FROM notify_templates WHERE id = ? AND tenant_id = ?')
    .get(req.params.id, req.user.tenant_id);
  if (!tpl) return res.status(404).json({ code: 3001, message: '模板不存在' });

  const vars = req.body.variables || {};
  let title = tpl.title_template;
  let content = tpl.content_template;

  // Simple variable substitution ({{var}})
  for (const [key, value] of Object.entries(vars)) {
    const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
    title = title.replace(regex, String(value));
    content = content.replace(regex, String(value));
  }

  success(res, { title, content });
});

// === 静默时段 ===

app.get('/api/v1/system/notification-quiet-hours', (req, res) => {
  const qh = db.prepare('SELECT * FROM notify_quiet_hours WHERE user_id = ? AND tenant_id = ?')
    .get(req.user.id, req.user.tenant_id);
  success(res, qh || { start_time: '22:00', end_time: '08:00', timezone: 'Asia/Shanghai', is_enabled: false });
});

app.put('/api/v1/system/notification-quiet-hours', (req, res) => {
  const { start_time, end_time, timezone, is_enabled } = req.body;
  db.prepare(
    `INSERT INTO notify_quiet_hours (id, user_id, start_time, end_time, timezone, is_enabled, tenant_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       start_time = COALESCE(?, start_time),
       end_time = COALESCE(?, end_time),
       timezone = COALESCE(?, timezone),
       is_enabled = COALESCE(?, is_enabled),
       updated_at = datetime('now')`
  ).run(
    uuidv4(), req.user.id, start_time, end_time, timezone, is_enabled ? 1 : 0, req.user.tenant_id,
    start_time, end_time, timezone, is_enabled != null ? (is_enabled ? 1 : 0) : null
  );
  success(res, null, '静默时段设置更新成功');
});

// License
app.get('/api/v1/system/license', (req, res) => {
  success(res, { activated: true, customer_name: '演示版', expires_at: '2099-12-31', max_users: 9999, modules: ['*'] });
});

app.post('/api/v1/system/license/activate', (req, res) => {
  success(res, null, 'License激活成功');
});

// ERP Configs
app.get('/api/v1/system/erp-configs', (req, res) => {
  success(res, db.prepare('SELECT * FROM erp_configs WHERE tenant_id = ?').all(req.user.tenant_id));
});

app.post('/api/v1/system/erp-configs', (req, res) => {
  const { name, vendor, config } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO erp_configs (id, name, vendor, config, tenant_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, vendor, JSON.stringify(config || {}), req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM erp_configs WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/system/erp-configs/:id', (req, res) => {
  const { name, vendor, config } = req.body;
  db.prepare('UPDATE erp_configs SET name = COALESCE(?, name), vendor = COALESCE(?, vendor), config = COALESCE(?, config), updated_at = datetime(\'now\') WHERE id = ?')
    .run(name, vendor, config ? JSON.stringify(config) : undefined, req.params.id);
  success(res, null, '更新成功');
});

app.post('/api/v1/system/erp-configs/:id/test', async (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM erp_configs WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
    if (!row) return fail(res, '配置不存在', 404);

    const config = JSON.parse(row.config || '{}');
    const vendor = row.vendor;
    const timeout = config.timeout || 10000;
    const start = Date.now();

    // Perform actual connectivity check based on vendor
    if (vendor === 'yonyou_nc') {
      const baseUrl = config.base_url;
      if (!baseUrl) return fail(res, 'base_url 未配置', 400);
      await axios.post(`${baseUrl}/nccloud/opm/login`, {
        usercode: config.username,
        password: config.password,
      }, { timeout });
    } else if (vendor === 'yonyou_u8c') {
      const baseUrl = config.base_url;
      if (!baseUrl) return fail(res, 'base_url 未配置', 400);
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');
      await axios.get(`${baseUrl}/api/er/health`, {
        headers: { Authorization: `Basic ${auth}` },
        timeout,
      });
    } else if (vendor === 'kingdee_cloud') {
      const baseUrl = config.base_url;
      if (!baseUrl) return fail(res, 'base_url 未配置', 400);
      await axios.get(`${baseUrl}/jdy/v2/sys/status`, {
        headers: {
          'X-App-ID': config.app_id || '',
          'X-App-Secret': config.app_secret || '',
        },
        timeout,
      });
    } else if (vendor === 'sap_s4') {
      const baseUrl = config.base_url;
      if (!baseUrl) return fail(res, 'base_url 未配置', 400);
      const auth = Buffer.from(`${config.username}:${config.password}`).toString('base64');
      await axios.get(`${baseUrl}/sap/opu/odata/iwfnd/CATALOGSERVICE/ServiceCollection/$count`, {
        headers: { Authorization: `Basic ${auth}` },
        timeout,
      });
    } else {
      return fail(res, `不支持的ERP类型: ${vendor}`, 400);
    }

    const latency = Date.now() - start;
    success(res, { ok: true, message: '连接成功', latency_ms: latency });
  } catch (err) {
    const latency = Date.now() - start;
    const msg = err.response ? `HTTP ${err.response.status}` : (err.message || '连接失败');
    success(res, { ok: false, message: `连接失败: ${msg}`, latency_ms: latency });
  }
});

app.delete('/api/v1/system/erp-configs/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM erp_configs WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '配置不存在', 404);
  db.prepare('DELETE FROM erp_configs WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// ==================== Outbox & Tenant Config (P0-D 共享前置) ====================

// 写入 outbox 事件（业务模块调用）
app.post('/api/v1/system/outbox/events', (req, res) => {
  const { aggregate_type, aggregate_id, event_type, payload, headers, partition_key } = req.body;
  if (!aggregate_type || !aggregate_id || !event_type) return fail(res, 'aggregate_type, aggregate_id, event_type 必填', 400);
  const id = uuidv4();
  const eventId = uuidv4();
  const partitionKey = partition_key || `${aggregate_type}-${aggregate_id}`;
  db.prepare(`INSERT INTO event_outbox (id, tenant_id, aggregate_type, aggregate_id, event_type, event_id, payload, headers, partition_key, target_stream, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'events:domain', 'pending')`)
    .run(id, req.user.tenant_id, aggregate_type, String(aggregate_id), event_type, eventId, JSON.stringify(payload || {}), JSON.stringify(headers || {}), partitionKey);
  success(res, { id, event_id: eventId }, '事件已入队');
});

// 查询待处理 outbox 事件
app.get('/api/v1/system/outbox/events', (req, res) => {
  const { status, aggregate_type, aggregate_id, limit } = req.query;
  let sql = 'SELECT * FROM event_outbox WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (status) { sql += ' AND status = ?'; params.push(status); }
  if (aggregate_type) { sql += ' AND aggregate_type = ?'; params.push(aggregate_type); }
  if (aggregate_id) { sql += ' AND aggregate_id = ?'; params.push(aggregate_id); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(parseInt(limit) || 50);
  const rows = db.prepare(sql).all(...params);
  rows.forEach(r => { try { r.payload = JSON.parse(r.payload); r.headers = JSON.parse(r.headers); } catch {} });
  success(res, rows);
});

// 重试失败的 outbox 事件
app.post('/api/v1/system/outbox/events/:id/retry', (req, res) => {
  const row = db.prepare('SELECT * FROM event_outbox WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '事件不存在', 404);
  db.prepare("UPDATE event_outbox SET status='pending', retry_count = retry_count + 1, last_error = '', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  success(res, null, '已重新入队');
});

// 查看 DLQ
app.get('/api/v1/system/outbox/dlq', (req, res) => {
  const rows = db.prepare('SELECT * FROM event_dlq WHERE tenant_id = ? ORDER BY moved_at DESC LIMIT 100').all(req.user.tenant_id);
  rows.forEach(r => { try { r.payload = JSON.parse(r.payload); } catch {} });
  success(res, rows);
});

// 手动移入 DLQ
app.post('/api/v1/system/outbox/events/:id/move-to-dlq', (req, res) => {
  const row = db.prepare('SELECT * FROM event_outbox WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '事件不存在', 404);
  const dlqId = uuidv4();
  db.prepare(`INSERT INTO event_dlq (id, outbox_id, tenant_id, aggregate_type, aggregate_id, event_type, event_id, payload, last_error, retry_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(dlqId, row.id, row.tenant_id, row.aggregate_type, row.aggregate_id, row.event_type, row.event_id, row.payload, row.last_error || '手动移入DLQ', row.retry_count);
  db.prepare("UPDATE event_outbox SET status = 'dead', updated_at = datetime('now') WHERE id = ?").run(row.id);
  success(res, { dlq_id: dlqId }, '已移入死信队列');
});

// DLQ 重放
app.post('/api/v1/system/outbox/dlq/:dlqId/replay', (req, res) => {
  const dlqRow = db.prepare('SELECT * FROM event_dlq WHERE id = ? AND tenant_id = ?').get(req.params.dlqId, req.user.tenant_id);
  if (!dlqRow) return fail(res, '死信记录不存在', 404);
  const newId = uuidv4();
  db.prepare(`INSERT INTO event_outbox (id, tenant_id, aggregate_type, aggregate_id, event_type, event_id, payload, headers, partition_key, target_stream, status, retry_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, 'events:domain', 'pending', 0)`)
    .run(newId, dlqRow.tenant_id, dlqRow.aggregate_type, dlqRow.aggregate_id, dlqRow.event_type, dlqRow.event_id, dlqRow.payload, `${dlqRow.aggregate_type}-${dlqRow.aggregate_id}`);
  db.prepare('DELETE FROM event_dlq WHERE id = ?').run(req.params.dlqId);
  success(res, { outbox_id: newId }, '已重新入队');
});

// 事件重放（按 aggregate）
app.post('/api/v1/system/outbox/events/replay', (req, res) => {
  const { aggregate_type, aggregate_id, from_id } = req.body;
  if (!aggregate_type || !aggregate_id) return fail(res, 'aggregate_type/aggregate_id 必填', 400);
  let sql = 'SELECT * FROM event_outbox WHERE tenant_id = ? AND aggregate_type = ? AND aggregate_id = ?';
  const params = [req.user.tenant_id, aggregate_type, aggregate_id];
  if (from_id) { sql += ' AND id >= ?'; params.push(from_id); }
  sql += ' ORDER BY created_at ASC';
  const rows = db.prepare(sql).all(...params);
  rows.forEach(r => {
    db.prepare("UPDATE event_outbox SET status = 'pending', retry_count = 0, last_error = '', updated_at = datetime('now') WHERE id = ?").run(r.id);
  });
  success(res, { replayed: rows.length }, `已重放 ${rows.length} 条事件`);
});

// ==================== Event Bus SDK (P1-1) ====================

// CloudEvents 格式的 emit 辅助函数
const emitEvent = (tenantId, aggregateType, aggregateId, eventType, data) => {
  const id = uuidv4();
  const eventId = uuidv4();
  const payload = {
    id: eventId,
    type: eventType,
    source: 'foip-node',
    data: data || {},
    tenant_id: tenantId,
    aggregate_type: aggregateType,
    aggregate_id: String(aggregateId),
    timestamp: new Date().toISOString(),
  };
  db.prepare(`INSERT INTO event_outbox (id, tenant_id, aggregate_type, aggregate_id, event_type, event_id, payload, headers, partition_key, target_stream, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, 'events:domain', 'pending')`)
    .run(id, tenantId, aggregateType, String(aggregateId), eventType, eventId, JSON.stringify(payload), `${aggregateType}-${aggregateId}`);
  return { id, event_id: eventId };
};

// 事件订阅处理器注册表
const eventHandlers = {};

// 注册事件处理器
const subscribeEvent = (eventType, handler) => {
  if (!eventHandlers[eventType]) eventHandlers[eventType] = [];
  eventHandlers[eventType].push(handler);
  // 确保 subscription 表有记录
  const handlerName = handler.name || `handler_${Date.now()}`;
  db.prepare(`INSERT OR IGNORE INTO event_subscriptions (id, tenant_id, event_type, handler_name, config, is_enabled)
    VALUES (?, 'default', ?, ?, '{}', 1)`)
    .run(uuidv4(), eventType, handlerName);
};

// 事件总线 SSE 客户端池（与通知 SSE 分离）
const eventSSEClients = new Map();

// 向所有事件总线 SSE 客户端广播事件
const broadcastEventSSE = (event) => {
  const data = `data: ${JSON.stringify(event)}\n\n`;
  eventSSEClients.forEach((res, clientId) => {
    try { res.write(data); } catch { eventSSEClients.delete(clientId); }
  });
};

// SSE 端点 — 前端实时事件流
app.get('/api/v1/system/events/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);
  const clientId = uuidv4();
  eventSSEClients.set(clientId, res);
  req.on('close', () => eventSSEClients.delete(clientId));
});

// Outbox Worker — 内置定时轮询器
let outboxWorkerInterval = null;
const startOutboxWorker = (intervalMs = 1000) => {
  if (outboxWorkerInterval) return;
  console.log('[EventBus] Outbox Worker started (interval: ' + intervalMs + 'ms)');
  outboxWorkerInterval = setInterval(() => {
    try {
      const rows = db.prepare(
        `SELECT * FROM event_outbox WHERE status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
         ORDER BY created_at ASC LIMIT 20`
      ).all();
      if (!rows.length) return;
      rows.forEach(row => {
        try {
          let payload;
          try { payload = JSON.parse(row.payload); } catch { payload = {}; }

          // 1. 分发给匹配的订阅处理器
          const handlers = eventHandlers[row.event_type] || [];
          handlers.forEach(handler => {
            try {
              handler({ ...payload, _outbox_id: row.id, _tenant_id: row.tenant_id });
            } catch (e) {
              console.error(`[EventBus] Handler error for ${row.event_type}:`, e.message);
            }
          });

          // 2. 广播 SSE 给前端
          broadcastEventSSE(payload);

          // 3. 标记为已发布
          db.prepare("UPDATE event_outbox SET status = 'published', dispatched_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(row.id);
        } catch (err) {
          const newRetry = (row.retry_count || 0) + 1;
          if (newRetry >= 5) {
            // 移入 DLQ
            const dlqId = uuidv4();
            db.prepare(`INSERT INTO event_dlq (id, outbox_id, tenant_id, aggregate_type, aggregate_id, event_type, event_id, payload, last_error, retry_count)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
              .run(dlqId, row.id, row.tenant_id, row.aggregate_type, row.aggregate_id, row.event_type, row.event_id, row.payload, err.message, newRetry);
            db.prepare("UPDATE event_outbox SET status = 'dead', retry_count = ?, last_error = ?, updated_at = datetime('now') WHERE id = ?")
              .run(newRetry, err.message, row.id);
          } else {
            // 指数退避
            const delaySec = Math.min(Math.pow(2, newRetry) * 5, 600);
            const nextRetry = new Date(Date.now() + delaySec * 1000).toISOString().replace('T', ' ').slice(0, 19);
            db.prepare("UPDATE event_outbox SET status = 'pending', retry_count = ?, last_error = ?, next_retry_at = ?, updated_at = datetime('now') WHERE id = ?")
              .run(newRetry, err.message, nextRetry, row.id);
          }
        }
      });
    } catch (e) {
      console.error('[EventBus] Worker tick error:', e.message);
    }
  }, intervalMs);
};

// 停止 Outbox Worker
const stopOutboxWorker = () => {
  if (outboxWorkerInterval) { clearInterval(outboxWorkerInterval); outboxWorkerInterval = null; }
};

// 事件日志查询
app.get('/api/v1/system/events/log', (req, res) => {
  const { aggregate_type, event_type, limit } = req.query;
  let sql = "SELECT * FROM event_outbox WHERE status = 'published' AND tenant_id = ?";
  const params = [req.user.tenant_id];
  if (aggregate_type) { sql += ' AND aggregate_type = ?'; params.push(aggregate_type); }
  if (event_type) { sql += ' AND event_type = ?'; params.push(event_type); }
  sql += ' ORDER BY dispatched_at DESC LIMIT ?';
  params.push(parseInt(limit) || 50);
  const rows = db.prepare(sql).all(...params);
  rows.forEach(r => { try { r.payload = JSON.parse(r.payload); } catch {} });
  success(res, rows);
});

// 订阅管理
app.get('/api/v1/system/events/subscriptions', (req, res) => {
  const rows = db.prepare('SELECT * FROM event_subscriptions WHERE tenant_id = ? AND is_enabled = 1 ORDER BY event_type').all(req.user.tenant_id);
  success(res, rows);
});

app.post('/api/v1/system/events/subscriptions', (req, res) => {
  const { event_type, handler_name, config } = req.body;
  if (!event_type || !handler_name) return fail(res, 'event_type/handler_name 必填', 400);
  const id = uuidv4();
  db.prepare(`INSERT OR REPLACE INTO event_subscriptions (id, tenant_id, event_type, handler_name, config, is_enabled)
    VALUES (?, ?, ?, ?, ?, 1)`)
    .run(id, req.user.tenant_id, event_type, handler_name, JSON.stringify(config || {}));
  success(res, { id, event_type, handler_name }, '订阅已注册');
});

app.delete('/api/v1/system/events/subscriptions/:id', (req, res) => {
  db.prepare("UPDATE event_subscriptions SET is_enabled = 0, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?")
    .run(req.params.id, req.user.tenant_id);
  success(res, null, '订阅已禁用');
});

// Outbox Worker 控制
app.post('/api/v1/system/outbox/worker/start', (req, res) => {
  startOutboxWorker(req.body.interval_ms || 1000);
  success(res, { running: true, interval_ms: req.body.interval_ms || 1000 }, 'Worker 已启动');
});

app.post('/api/v1/system/outbox/worker/stop', (req, res) => {
  stopOutboxWorker();
  success(res, { running: false }, 'Worker 已停止');
});

app.get('/api/v1/system/outbox/worker/status', (req, res) => {
  success(res, { running: !!outboxWorkerInterval, sse_clients: eventSSEClients.size, registered_handlers: Object.keys(eventHandlers).length });
});

// ===== 内置跨模块事件订阅 (P1-1 Event Bus) =====

// contract.signed → 自动生成回款计划
subscribeEvent('contract.signed', (event) => {
  const tenantId = event._tenant_id || event.tenant_id;
  const contractId = event.aggregate_id || event.data?.contract_id;
  if (!contractId) return;
  // 检查是否已有活跃回款计划
  const existingPlan = db.prepare("SELECT id FROM payment_plans WHERE source_id = ? AND source_type = 'contract' AND status = 'active' AND tenant_id = ?").get(contractId, tenantId);
  if (existingPlan) return;
  // 获取合同信息
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(contractId);
  if (!contract || !contract.amount) return;
  // 使用默认模板生成回款计划
  try {
    const template = db.prepare("SELECT * FROM payment_terms_templates WHERE code = '30-30-40'").get();
    if (!template) return;
    const terms = JSON.parse(template.installments);
    const planId = uuidv4();
    const planCode = `PP-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    db.prepare(`INSERT INTO payment_plans (id, code, name, source_type, source_id, customer_id, total_amount, terms_template_code, installment_count, status, start_date, owner_id, tenant_id) VALUES (?, ?, ?, 'contract', ?, ?, ?, '30-30-40', ?, 'active', date('now'), ?, ?)`)
      .run(planId, planCode, `${contract.name || '合同'}回款计划`, contractId, contract.customer_id || '', contract.amount, terms.length, 'system', tenantId);
    const startDate = new Date();
    terms.forEach((term, idx) => {
      const itemId = uuidv4();
      const itemAmount = term.amount || Math.round(contract.amount * (term.ratio || 0) * 100) / 100;
      const dueDate = new Date(startDate);
      dueDate.setDate(dueDate.getDate() + (term.days || 0));
      db.prepare(`INSERT INTO payment_plan_items (id, plan_id, sequence_num, name, amount, due_date, status, tenant_id) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`)
        .run(itemId, planId, idx + 1, term.name || `第${idx + 1}期`, itemAmount, dueDate.toISOString().slice(0, 10), tenantId);
    });
    console.log(`[EventBus] contract.signed → 自动生成回款计划 ${planCode} (contract: ${contract.code || contractId})`);
  } catch (e) {
    console.error('[EventBus] contract.signed handler error:', e.message);
  }
});

// project.milestone_completed → 通知项目关联方
subscribeEvent('project.milestone_completed', (event) => {
  console.log(`[EventBus] project.milestone_completed: ${event.data?.milestone_name} (project: ${event.data?.project_id})`);
  // 实际场景：触发验收流程、通知客户、更新合同里程碑等
});

// payment.confirmed → 更新回款计划项状态、触发账龄刷新
subscribeEvent('payment.confirmed', (event) => {
  console.log(`[EventBus] payment.confirmed: record=${event.data?.record_id}, matched=${event.data?.matched_amount}`);
  // 实际场景：更新 dashboard 缓存、发送通知、触发账龄快照等
});

// acceptance.passed → 触发 OTC refresh-from-trigger（P0-3 → P0-2 关键钩子）
subscribeEvent('acceptance.passed', (event) => {
  const tenantId = event._tenant_id || event.tenant_id;
  const acceptanceId = event.aggregate_id;
  if (!acceptanceId) return;
  try {
    const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(acceptanceId);
    if (!acceptance || !acceptance.contract_id) return;
    // 查找该合同关联的回款计划中待回款的 plan items
    const pendingItems = db.prepare(`
      SELECT pi.* FROM payment_plan_items pi
      JOIN payment_plans pp ON pi.plan_id = pp.id
      WHERE pp.source_id = ? AND pp.source_type = 'contract' AND pp.status = 'active'
      AND pi.status IN ('pending', 'partial') AND pp.tenant_id = ?
      ORDER BY pi.sequence_num ASC
    `).all(acceptance.contract_id, tenantId);
    if (!pendingItems.length) return;
    // 刷新第一个未收到的 plan_item due_date（验收通过 → 30天后）
    const firstPending = pendingItems[0];
    const newDueDate = new Date();
    newDueDate.setDate(newDueDate.getDate() + 30);
    const newDueDateStr = newDueDate.toISOString().slice(0, 10);
    db.prepare(`UPDATE payment_plan_items SET due_date = ?, trigger_type = 'acceptance', trigger_ref_id = ?, trigger_time = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
      .run(newDueDateStr, acceptanceId, firstPending.id);
    console.log(`[EventBus] acceptance.passed → refresh OTC plan_item ${firstPending.id} due_date → ${newDueDateStr}`);
  } catch (e) {
    console.error('[EventBus] acceptance.passed handler error:', e.message);
  }
});

// ==================== Tenant Config ====================

// 获取租户配置
app.get('/api/v1/system/tenant-config', (req, res) => {
  const { key } = req.query;
  const sql = key
    ? 'SELECT * FROM tenant_config WHERE tenant_id = ? AND config_key = ?'
    : 'SELECT * FROM tenant_config WHERE tenant_id = ? ORDER BY config_key';
  const params = key ? [req.user.tenant_id, key] : [req.user.tenant_id];
  const rows = db.prepare(sql).all(...params);
  // 过滤加密字段的值
  rows.forEach(r => { if (r.is_encrypted) r.config_value = '***ENCRYPTED***'; });
  success(res, key ? (rows[0] || null) : rows);
});

// 设置/更新租户配置
app.put('/api/v1/system/tenant-config', (req, res) => {
  const { config_key, config_value, value_type, description, is_encrypted } = req.body;
  if (!config_key) return fail(res, 'config_key 必填', 400);
  const existing = db.prepare('SELECT * FROM tenant_config WHERE tenant_id = ? AND config_key = ?').get(req.user.tenant_id, config_key);
  if (existing) {
    db.prepare("UPDATE tenant_config SET config_value=?, value_type=COALESCE(?,value_type), description=COALESCE(?,description), is_encrypted=COALESCE(?,is_encrypted), updated_at=datetime('now') WHERE tenant_id=? AND config_key=?")
      .run(String(config_value ?? ''), value_type, description, is_encrypted ?? existing.is_encrypted, req.user.tenant_id, config_key);
  } else {
    const id = uuidv4();
    db.prepare('INSERT INTO tenant_config (id, tenant_id, config_key, config_value, value_type, description, is_encrypted) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, req.user.tenant_id, config_key, String(config_value ?? ''), value_type || 'string', description || '', is_encrypted ? 1 : 0);
  }
  success(res, db.prepare('SELECT * FROM tenant_config WHERE tenant_id = ? AND config_key = ?').get(req.user.tenant_id, config_key), existing ? '更新成功' : '创建成功');
});

// 删除租户配置
app.delete('/api/v1/system/tenant-config/:key', (req, res) => {
  db.prepare('DELETE FROM tenant_config WHERE tenant_id = ? AND config_key = ?').run(req.user.tenant_id, req.params.key);
  success(res, null, '删除成功');
});

// ==================== Config Engine (P1-2) ====================
// Config Schemas
app.get('/api/v1/system/config/schemas', (req, res) => {
  const rows = db.prepare('SELECT * FROM config_schemas WHERE tenant_id = ? ORDER BY module, key').all(req.user.tenant_id);
  rows.forEach(r => { try { r.schema = JSON.parse(r.schema); } catch { r.schema = {}; } });
  success(res, rows);
});

app.post('/api/v1/system/config/schemas', (req, res) => {
  const { module, key, label, schema, description } = req.body;
  if (!module || !key) return fail(res, 'module 和 key 必填', 400);
  const id = uuidv4();
  db.prepare('INSERT INTO config_schemas (id, module, key, label, schema, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, module, key, label || '', JSON.stringify(schema || {}), description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM config_schemas WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/system/config/schemas/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM config_schemas WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '配置Schema不存在', 404);
  try { row.schema = JSON.parse(row.schema); } catch { row.schema = {}; }
  success(res, row);
});

app.put('/api/v1/system/config/schemas/:id', (req, res) => {
  const { module, key, label, schema, description } = req.body;
  const row = db.prepare('SELECT * FROM config_schemas WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '配置Schema不存在', 404);
  db.prepare("UPDATE config_schemas SET module=COALESCE(?,module), key=COALESCE(?,key), label=COALESCE(?,label), schema=COALESCE(?,schema), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?")
    .run(module, key, label, schema ? JSON.stringify(schema) : null, description, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/system/config/schemas/:id', (req, res) => {
  db.prepare('DELETE FROM config_schemas WHERE id = ? AND tenant_id = ?').run(req.params.id, req.user.tenant_id);
  success(res, null, '删除成功');
});

// Config Values
app.get('/api/v1/system/config/values', (req, res) => {
  const { module } = req.query;
  const sql = module
    ? 'SELECT * FROM config_values WHERE tenant_id = ? AND module = ? ORDER BY module, key'
    : 'SELECT * FROM config_values WHERE tenant_id = ? ORDER BY module, key';
  const params = module ? [req.user.tenant_id, module] : [req.user.tenant_id];
  const rows = db.prepare(sql).all(...params);
  rows.forEach(r => { try { r.value = JSON.parse(r.value); } catch { /* keep as string */ } });
  success(res, rows);
});

app.get('/api/v1/system/config/values/:key', (req, res) => {
  const row = db.prepare('SELECT * FROM config_values WHERE key = ? AND tenant_id = ?').get(req.params.key, req.user.tenant_id);
  if (!row) return fail(res, '配置值不存在', 404);
  try { row.value = JSON.parse(row.value); } catch { /* keep as string */ }
  success(res, row);
});

app.put('/api/v1/system/config/values/:key', (req, res) => {
  const { module, value, description } = req.body;
  const existing = db.prepare('SELECT * FROM config_values WHERE key = ? AND tenant_id = ?').get(req.params.key, req.user.tenant_id);
  const valStr = typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
  if (existing) {
    db.prepare("UPDATE config_values SET value=?, description=COALESCE(?,description), updated_at=datetime('now') WHERE key=? AND tenant_id=?")
      .run(valStr, description, req.params.key, req.user.tenant_id);
  } else {
    const id = uuidv4();
    db.prepare('INSERT INTO config_values (id, module, key, value, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, module || '', req.params.key, valStr, description || '', req.user.tenant_id);
  }
  success(res, db.prepare('SELECT * FROM config_values WHERE key = ? AND tenant_id = ?').get(req.params.key, req.user.tenant_id), existing ? '更新成功' : '创建成功');
});

app.get('/api/v1/system/config/modules/:module', (req, res) => {
  const schemas = db.prepare('SELECT * FROM config_schemas WHERE module = ? AND tenant_id = ? ORDER BY key').all(req.params.module, req.user.tenant_id);
  const values = db.prepare('SELECT * FROM config_values WHERE module = ? AND tenant_id = ? ORDER BY key').all(req.params.module, req.user.tenant_id);
  schemas.forEach(s => { try { s.schema = JSON.parse(s.schema); } catch { s.schema = {}; } });
  values.forEach(v => { try { v.value = JSON.parse(v.value); } catch { /* keep as string */ } });
  success(res, { module: req.params.module, schemas, values });
});

// Config Versions
app.get('/api/v1/system/config/versions', (req, res) => {
  const rows = db.prepare('SELECT * FROM config_versions WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.tenant_id);
  rows.forEach(r => { try { r.snapshot = JSON.parse(r.snapshot); } catch { r.snapshot = {}; } });
  success(res, rows);
});

app.get('/api/v1/system/config/versions/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM config_versions WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '配置版本不存在', 404);
  try { row.snapshot = JSON.parse(row.snapshot); } catch { row.snapshot = {}; }
  success(res, row);
});

// ==================== Sales Management API ====================
// Customers
app.get('/api/v1/sales/customers', (req, res) => {
  const result = listQuery(
    'SELECT * FROM customers WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM customers WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/sales/customers', (req, res) => {
  const { name, industry, region, level, contact_person, contact_phone, address } = req.body;
  const code = `CUST-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO customers (id, code, name, industry, region, level, contact_person, contact_phone, address, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, name, industry || '', region || '', level || 'C', contact_person || '', contact_phone || '', address || '', req.user.tenant_id, req.user.id);
  success(res, db.prepare('SELECT * FROM customers WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/sales/customers/:id', (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.json({ code: 404, message: '客户不存在' });
  success(res, customer);
});

app.put('/api/v1/sales/customers/:id', (req, res) => {
  const { name, industry, region, level, contact_person, contact_phone, address } = req.body;
  db.prepare(`UPDATE customers SET name=COALESCE(?,name), industry=COALESCE(?,industry), region=COALESCE(?,region), level=COALESCE(?,level), contact_person=COALESCE(?,contact_person), contact_phone=COALESCE(?,contact_phone), address=COALESCE(?,address), updated_at=datetime('now') WHERE id=?`)
    .run(name, industry, region, level, contact_person, contact_phone, address, req.params.id);
  success(res, db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id), '更新成功');
});

app.delete('/api/v1/sales/customers/:id', (req, res) => {
  db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

app.get('/api/v1/sales/customers/:id/contacts', (req, res) => {
  const contacts = db.prepare('SELECT * FROM customer_contacts WHERE customer_id = ?').all(req.params.id);
  success(res, contacts);
});

app.post('/api/v1/sales/customers/:id/contacts', (req, res) => {
  const { name, title, phone, email, is_primary } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO customer_contacts (id, customer_id, name, title, phone, email, is_primary, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, name, title || '', phone || '', email || '', is_primary ? 1 : 0, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM customer_contacts WHERE id = ?').get(id), '创建成功');
});

// Opportunities
app.get('/api/v1/sales/opportunities', (req, res) => {
  const result = listQuery(
    'SELECT * FROM opportunities WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM opportunities WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/sales/opportunities', (req, res) => {
  const { name, customer_id, stage, amount, expected_close_date, description } = req.body;
  const code = `OPP-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO opportunities (id, code, name, customer_id, stage, amount, expected_close_date, description, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, name, customer_id || '', stage || 'initial', amount || 0, expected_close_date || '', description || '', req.user.tenant_id, req.user.id);
  success(res, db.prepare('SELECT * FROM opportunities WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/sales/opportunities/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/sales/opportunities/:id', (req, res) => {
  const { name, stage, amount, expected_close_date, description } = req.body;
  db.prepare(`UPDATE opportunities SET name=COALESCE(?,name), stage=COALESCE(?,stage), amount=COALESCE(?,amount), expected_close_date=COALESCE(?,expected_close_date), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?`)
    .run(name, stage, amount, expected_close_date, description, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/sales/opportunities/:id/stage', (req, res) => {
  const { stage } = req.body;
  db.prepare("UPDATE opportunities SET stage = ?, updated_at = datetime('now') WHERE id = ?").run(stage, req.params.id);
  success(res, null, '阶段推进成功');
});

app.put('/api/v1/sales/opportunities/:id/lose', (req, res) => {
  const { lost_reason } = req.body;
  db.prepare("UPDATE opportunities SET status = 'lost', lost_reason = COALESCE(?, lost_reason), stage_code = 'lost', updated_at = datetime('now') WHERE id = ?").run(lost_reason || '', req.params.id);
  success(res, null, '已标记为丢单');
});

// Pool Management
app.get('/api/v1/sales/opportunities/pools', (req, res) => {
  const poolType = req.query.pool_type || 'all';
  let sql = 'SELECT * FROM opportunities WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (poolType === 'public') {
    sql += ' AND pool_type = ?';
    params.push('public');
  } else if (poolType === 'private') {
    sql += ' AND pool_type = ?';
    params.push('private');
  }
  sql += ' ORDER BY created_at DESC';
  const result = listQuery(sql, sql.replace('SELECT *', 'SELECT COUNT(*) as total'), params, req);
  success(res, result);
});

app.post('/api/v1/sales/opportunities/:id/claim', (req, res) => {
  const opp = db.prepare('SELECT * FROM opportunities WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!opp) return res.json({ code: 404, message: '商机不存在' });
  if (opp.pool_type === 'private' && opp.owner_id) {
    return res.json({ code: 400, message: '该商机已被认领' });
  }
  db.prepare("UPDATE opportunities SET pool_type = 'private', owner_id = ?, updated_at = datetime('now') WHERE id = ?").run(req.user.id, req.params.id);
  // Upsert pool record
  const existing = db.prepare('SELECT id FROM opportunity_pools WHERE opportunity_id = ?').get(req.params.id);
  if (existing) {
    db.prepare("UPDATE opportunity_pools SET pool_type = 'private', owner_id = ?, claimed_at = datetime('now'), protection_until = datetime('now', '+7 days'), follow_count = 0 WHERE opportunity_id = ?")
      .run(req.user.id, req.params.id);
  } else {
    db.prepare("INSERT INTO opportunity_pools (id, opportunity_id, pool_type, owner_id, claimed_at, protection_until, follow_count, tenant_id) VALUES (?, ?, 'private', ?, datetime('now'), datetime('now', '+7 days'), 0, ?)")
      .run(uuidv4(), req.params.id, req.user.id, req.user.tenant_id);
  }
  success(res, db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id), '认领成功');
});

app.post('/api/v1/sales/opportunities/:id/release', (req, res) => {
  const opp = db.prepare('SELECT * FROM opportunities WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!opp) return res.json({ code: 404, message: '商机不存在' });
  if (opp.owner_id !== req.user.id) {
    return res.json({ code: 403, message: '无权释放他人商机' });
  }
  db.prepare("UPDATE opportunities SET pool_type = 'public', owner_id = NULL, updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare("UPDATE opportunity_pools SET pool_type = 'public', owner_id = NULL, claimed_at = NULL, protection_until = NULL WHERE opportunity_id = ?").run(req.params.id);
  success(res, db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id), '已释放到公海');
});

app.post('/api/v1/sales/opportunities/:id/reassign', (req, res) => {
  if (!req.user.is_admin) return res.json({ code: 403, message: '仅管理员可操作' });
  const { user_id } = req.body;
  if (!user_id) return res.json({ code: 400, message: '请指定目标用户' });
  const opp = db.prepare('SELECT * FROM opportunities WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!opp) return res.json({ code: 404, message: '商机不存在' });
  db.prepare("UPDATE opportunities SET pool_type = 'private', owner_id = ?, updated_at = datetime('now') WHERE id = ?").run(user_id, req.params.id);
  const existing = db.prepare('SELECT id FROM opportunity_pools WHERE opportunity_id = ?').get(req.params.id);
  if (existing) {
    db.prepare("UPDATE opportunity_pools SET pool_type = 'private', owner_id = ?, claimed_at = datetime('now'), protection_until = datetime('now', '+7 days'), follow_count = 0 WHERE opportunity_id = ?")
      .run(user_id, req.params.id);
  } else {
    db.prepare("INSERT INTO opportunity_pools (id, opportunity_id, pool_type, owner_id, claimed_at, protection_until, follow_count, tenant_id) VALUES (?, ?, 'private', ?, datetime('now'), datetime('now', '+7 days'), 0, ?)")
      .run(uuidv4(), req.params.id, user_id, req.user.tenant_id);
  }
  success(res, db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id), '分配成功');
});

app.get('/api/v1/sales/opportunities/public-count', (req, res) => {
  const result = db.prepare("SELECT COUNT(*) as count FROM opportunities WHERE pool_type = 'public' AND tenant_id = ?").get(req.user.tenant_id);
  success(res, { count: result.count });
});

app.post('/api/v1/sales/opportunities/auto-reclaim', (req, res) => {
  if (!req.user.is_admin) return res.json({ code: 403, message: '仅管理员可操作' });
  const opps = db.prepare(`SELECT o.id FROM opportunities o
    INNER JOIN opportunity_pools p ON o.id = p.opportunity_id
    WHERE o.pool_type = 'private' AND o.tenant_id = ?
    AND p.last_follow_at < datetime('now', '-15 days')
    AND (p.protection_until IS NULL OR p.protection_until < datetime('now'))`).all(req.user.tenant_id);
  if (opps.length === 0) {
    return success(res, { reclaimed: 0 }, '没有需要回收的商机');
  }
  const reclaim = db.prepare("UPDATE opportunities SET pool_type = 'public', owner_id = NULL, updated_at = datetime('now') WHERE id = ?");
  const reclaimPool = db.prepare("UPDATE opportunity_pools SET pool_type = 'public', owner_id = NULL, claimed_at = NULL, protection_until = NULL WHERE opportunity_id = ?");
  const tx = db.transaction(() => {
    opps.forEach(o => {
      reclaim.run(o.id);
      reclaimPool.run(o.id);
    });
  });
  tx();
  success(res, { reclaimed: opps.length }, `成功回收${opps.length}个商机`);
});

// Follow-ups
app.get('/api/v1/sales/opportunities/:id/follows', (req, res) => {
  const follows = db.prepare('SELECT * FROM opportunity_follows WHERE opportunity_id = ? ORDER BY created_at DESC').all(req.params.id);
  success(res, follows);
});

app.post('/api/v1/sales/opportunities/:id/follows', (req, res) => {
  const { content, follow_type, next_follow_date } = req.body;
  if (!content) return res.json({ code: 400, message: '跟进内容不能为空' });
  const id = uuidv4();
  db.prepare('INSERT INTO opportunity_follows (id, opportunity_id, user_id, content, follow_type, next_follow_date, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, req.user.id, content, follow_type || 'note', next_follow_date || '', req.user.tenant_id);
  // Update pool follow stats
  db.prepare("UPDATE opportunity_pools SET last_follow_at = datetime('now'), follow_count = follow_count + 1 WHERE opportunity_id = ?").run(req.params.id);
  success(res, db.prepare('SELECT * FROM opportunity_follows WHERE id = ?').get(id), '添加成功');
});

// Stages
app.get('/api/v1/sales/opportunities/stages', (req, res) => {
  const stages = db.prepare('SELECT * FROM opportunity_stages WHERE tenant_id = ? ORDER BY sort_order ASC').all(req.user.tenant_id);
  success(res, stages);
});

app.put('/api/v1/sales/opportunities/:id/stage', (req, res) => {
  const { stage_code } = req.body;
  if (!stage_code) return res.json({ code: 400, message: '请指定阶段编码' });
  const stage = db.prepare('SELECT * FROM opportunity_stages WHERE code = ? AND tenant_id = ?').get(stage_code, req.user.tenant_id);
  if (!stage) return res.json({ code: 400, message: '无效的阶段编码' });
  db.prepare("UPDATE opportunities SET stage_code = ?, updated_at = datetime('now') WHERE id = ?").run(stage_code, req.params.id);
  success(res, null, '阶段更新成功');
});

// Quotations
app.get('/api/v1/sales/quotations', (req, res) => {
  const result = listQuery(
    'SELECT * FROM quotations WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM quotations WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  result.list.forEach(q => { try { q.items = JSON.parse(q.items); } catch { q.items = []; } });
  success(res, result);
});

app.post('/api/v1/sales/quotations', (req, res) => {
  const { opportunity_id, customer_id, items, amount, currency, valid_until, remark } = req.body;
  const code = `QT-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO quotations (id, code, opportunity_id, customer_id, items, amount, currency, valid_until, remark, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, opportunity_id || '', customer_id || '', JSON.stringify(items || []), amount || 0, currency || 'CNY', valid_until || '', remark || '', req.user.tenant_id, req.user.id);
  success(res, db.prepare('SELECT * FROM quotations WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/sales/quotations/:id', (req, res) => {
  const q = db.prepare('SELECT * FROM quotations WHERE id = ?').get(req.params.id);
  if (!q) return fail(res, '报价单不存在', 404);
  try { q.items = JSON.parse(q.items); } catch { q.items = []; }
  success(res, q);
});

app.put('/api/v1/sales/quotations/:id', (req, res) => {
  const { opportunity_id, customer_id, items, amount, currency, valid_until, remark } = req.body;
  db.prepare("UPDATE quotations SET opportunity_id=COALESCE(?,opportunity_id), customer_id=COALESCE(?,customer_id), items=COALESCE(?,items), amount=COALESCE(?,amount), currency=COALESCE(?,currency), valid_until=COALESCE(?,valid_until), remark=COALESCE(?,remark), updated_at=datetime('now') WHERE id=?")
    .run(opportunity_id, customer_id, items ? JSON.stringify(items) : null, amount, currency, valid_until, remark, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/sales/quotations/:id', (req, res) => {
  db.prepare('DELETE FROM quotations WHERE id = ? AND tenant_id = ?').run(req.params.id, req.user.tenant_id);
  success(res, null, '删除成功');
});

app.post('/api/v1/sales/quotations/:id/submit', (req, res) => {
  db.prepare("UPDATE quotations SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '提交成功');
});

// 报价毛利率计算
app.post('/api/v1/sales/quotations/calculate-margin', (req, res) => {
  const { items, overhead_rate, tax_rate } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) return fail(res, '报价项不能为空', 400);

  const overheadPct = (overhead_rate || 0) / 100;
  const taxPct = (tax_rate || 0) / 100;

  let totalRevenue = 0;
  let totalCost = 0;
  const detail = items.map(item => {
    const qty = item.quantity || 0;
    const unitPrice = item.unit_price || 0;
    const unitCost = item.unit_cost || 0;
    const revenue = qty * unitPrice;
    const cost = qty * unitCost;
    totalRevenue += revenue;
    totalCost += cost;
    return {
      name: item.name || '',
      quantity: qty,
      unit_price: unitPrice,
      unit_cost: unitCost,
      revenue: Math.round(revenue * 100) / 100,
      cost: Math.round(cost * 100) / 100,
      margin: Math.round((revenue - cost) * 100) / 100,
      margin_pct: revenue > 0 ? Math.round((revenue - cost) / revenue * 10000) / 100 : 0,
    };
  });

  const overheadCost = totalRevenue * overheadPct;
  const taxCost = totalRevenue * taxPct;
  const netCost = totalCost + overheadCost + taxCost;
  const grossMargin = totalRevenue - netCost;

  success(res, {
    items: detail,
    total_revenue: Math.round(totalRevenue * 100) / 100,
    total_direct_cost: Math.round(totalCost * 100) / 100,
    overhead_cost: Math.round(overheadCost * 100) / 100,
    tax_cost: Math.round(taxCost * 100) / 100,
    net_cost: Math.round(netCost * 100) / 100,
    gross_margin: Math.round(grossMargin * 100) / 100,
    gross_margin_pct: totalRevenue > 0 ? Math.round(grossMargin / totalRevenue * 10000) / 100 : 0,
    overhead_rate: overhead_rate || 0,
    tax_rate: tax_rate || 0,
  });
});

// Contracts
app.get('/api/v1/sales/contracts', (req, res) => {
  const result = listQuery(
    'SELECT * FROM contracts WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM contracts WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/sales/contracts', (req, res) => {
  const { name, quotation_id, customer_id, amount, start_date, end_date } = req.body;
  const code = `CTR-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO contracts (id, code, name, quotation_id, customer_id, amount, start_date, end_date, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, name, quotation_id || '', customer_id || '', amount || 0, start_date || '', end_date || '', req.user.tenant_id, req.user.id);
  success(res, db.prepare('SELECT * FROM contracts WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/sales/contracts/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM contracts WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/sales/contracts/:id', (req, res) => {
  const { name, amount, start_date, end_date } = req.body;
  db.prepare("UPDATE contracts SET name=COALESCE(?,name), amount=COALESCE(?,amount), start_date=COALESCE(?,start_date), end_date=COALESCE(?,end_date), updated_at=datetime('now') WHERE id=?")
    .run(name, amount, start_date, end_date, req.params.id);
  success(res, null, '更新成功');
});

app.post('/api/v1/sales/contracts/:id/submit', (req, res) => {
  db.prepare("UPDATE contracts SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '提交成功');
});

app.post('/api/v1/sales/contracts/:id/sign', (req, res) => {
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(req.params.id);
  if (!contract) return fail(res, 404, '合同不存在');
  db.prepare("UPDATE contracts SET status='signed', signed_date=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.params.id);
  // EventBus: 合同签署事件
  emitEvent(req.user.tenant_id, 'contract', contract.id, 'contract.signed', {
    contract_code: contract.code, contract_name: contract.name, amount: contract.amount, customer_id: contract.customer_id
  });
  success(res, null, '签约成功');
});

// ==================== Bidding (招投标) API ====================

// -- 招投标项目 CRUD --
app.get('/api/v1/sales/tenders', (req, res) => {
  const result = listQuery(
    'SELECT * FROM tenders WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM tenders WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  result.list.forEach(t => {
    try { t.custom_fields = JSON.parse(t.custom_fields); } catch { t.custom_fields = {}; }
    try { t.attachments = JSON.parse(t.attachments); } catch { t.attachments = []; }
  });
  success(res, result);
});

app.get('/api/v1/sales/tenders/:id', (req, res) => {
  const tender = db.prepare('SELECT * FROM tenders WHERE id = ?').get(req.params.id);
  if (!tender) return fail(res, 404, '招投标项目不存在');
  try { tender.custom_fields = JSON.parse(tender.custom_fields); } catch { tender.custom_fields = {}; }
  try { tender.attachments = JSON.parse(tender.attachments); } catch { tender.attachments = []; }
  tender.rounds = db.prepare('SELECT * FROM tender_rounds WHERE tender_id = ? ORDER BY sort_order').all(req.params.id);
  tender.participants = db.prepare('SELECT * FROM tender_participants WHERE tender_id = ?').all(req.params.id);
  tender.bids = db.prepare('SELECT * FROM tender_bids WHERE tender_id = ?').all(req.params.id);
  success(res, tender);
});

app.post('/api/v1/sales/tenders', (req, res) => {
  const { name, type, procurement_org, procurement_contact, industry, region, subject_category, subject_description,
    estimated_amount, publish_date, bid_deadline, evaluation_template_id, custom_fields, attachments, source, remark } = req.body;
  if (!name || !type) return fail(res, 400, '名称和采购方式必填');
  const id = uuidv4();
  const code = `TB-${new Date().getFullYear()}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  db.prepare(`INSERT INTO tenders (id, code, name, type, procurement_org, procurement_contact, industry, region, subject_category, subject_description, estimated_amount, publish_date, bid_deadline, evaluation_template_id, custom_fields, attachments, source, remark, owner_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, code, name, type, procurement_org || '', procurement_contact || '', industry || '', region || '', subject_category || 'service', subject_description || '',
      estimated_amount || 0, publish_date || '', bid_deadline || '', evaluation_template_id || '', JSON.stringify(custom_fields || {}), JSON.stringify(attachments || []), source || '', remark || '', req.user.id, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tenders WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/sales/tenders/:id', (req, res) => {
  const { name, type, procurement_org, subject_description, estimated_amount, publish_date, bid_deadline, custom_fields, remark } = req.body;
  db.prepare(`UPDATE tenders SET name=COALESCE(?,name), type=COALESCE(?,type), procurement_org=COALESCE(?,procurement_org), subject_description=COALESCE(?,subject_description), estimated_amount=COALESCE(?,estimated_amount), publish_date=COALESCE(?,publish_date), bid_deadline=COALESCE(?,bid_deadline), custom_fields=COALESCE(?,custom_fields), remark=COALESCE(?,remark), updated_at=datetime('now') WHERE id=?`)
    .run(name, type, procurement_org, subject_description, estimated_amount, publish_date, bid_deadline, custom_fields ? JSON.stringify(custom_fields) : null, remark, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/sales/tenders/:id', (req, res) => {
  const tender = db.prepare('SELECT * FROM tenders WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!tender) return fail(res, '招投标项目不存在', 404);
  if (tender.status !== 'draft') return fail(res, '仅草稿状态可删除', 409);
  db.prepare('DELETE FROM tenders WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// 状态推进
app.post('/api/v1/sales/tenders/:id/status', (req, res) => {
  const { status } = req.body;
  if (!status) return fail(res, 400, '状态必填');
  const validStatuses = ['draft', 'registered', 'prequalifying', 'prequalified', 'documenting', 'bidding', 'opening', 'evaluating', 'awarded', 'unawarded', 'cancelled', 'closed'];
  if (!validStatuses.includes(status)) return fail(res, 400, '无效状态');
  db.prepare("UPDATE tenders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, req.params.id);
  success(res, null, `状态已更新为 ${status}`);
});

// -- 标段/轮次 --
app.get('/api/v1/sales/tenders/:id/rounds', (req, res) => {
  success(res, db.prepare('SELECT * FROM tender_rounds WHERE tender_id = ? ORDER BY sort_order').all(req.params.id));
});

app.post('/api/v1/sales/tenders/:id/rounds', (req, res) => {
  const { code, name, round_type, budget, bid_deadline, sort_order } = req.body;
  if (!code || !name) return fail(res, 400, '编号和名称必填');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_rounds (id, tender_id, code, name, round_type, budget, bid_deadline, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, code, name, round_type || 'section', budget || 0, bid_deadline || '', sort_order || 0, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_rounds WHERE id = ?').get(id), '创建成功');
});

// -- 参与方 --
app.get('/api/v1/sales/tenders/:id/participants', (req, res) => {
  const rows = db.prepare('SELECT * FROM tender_participants WHERE tender_id = ?').all(req.params.id);
  rows.forEach(r => { try { r.qualification_files = JSON.parse(r.qualification_files); } catch { r.qualification_files = []; } });
  success(res, rows);
});

app.post('/api/v1/sales/tenders/:id/participants', (req, res) => {
  const { customer_id, participant_type, company_name, contact_name, contact_phone, contact_email, qualification_files } = req.body;
  if (!participant_type) return fail(res, 400, '参与方类型必填');
  if (!customer_id && !company_name) return fail(res, 400, '客户或公司名称至少填一项');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_participants (id, tender_id, customer_id, participant_type, company_name, contact_name, contact_phone, contact_email, qualification_files, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, customer_id || '', participant_type, company_name || '', contact_name || '', contact_phone || '', contact_email || '', JSON.stringify(qualification_files || []), req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_participants WHERE id = ?').get(id), '添加成功');
});

// -- 文档 --
app.get('/api/v1/sales/tenders/:id/documents', (req, res) => {
  success(res, db.prepare('SELECT * FROM tender_documents WHERE tender_id = ? ORDER BY created_at DESC').all(req.params.id));
});

app.post('/api/v1/sales/tenders/:id/documents', (req, res) => {
  const { round_id, doc_type, title, attachment_id, version_note, visibility } = req.body;
  if (!doc_type || !title) return fail(res, 400, '文档类型和标题必填');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_documents (id, tender_id, round_id, doc_type, title, attachment_id, version_note, visibility, uploader_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, round_id || '', doc_type, title, attachment_id || '', version_note || '', visibility || 'internal', req.user.id, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_documents WHERE id = ?').get(id), '上传成功');
});

// -- 投标/报价 --
app.get('/api/v1/sales/tenders/:id/bids', (req, res) => {
  const rows = db.prepare('SELECT tb.*, tp.company_name, tp.company_name as participant_name FROM tender_bids tb LEFT JOIN tender_participants tp ON tb.participant_id = tp.id WHERE tb.tender_id = ? AND tb.tenant_id = ? ORDER BY tb.created_at DESC')
    .all(req.params.id, req.user.tenant_id);
  rows.forEach(r => { try { r.custom_fields = JSON.parse(r.custom_fields); } catch { r.custom_fields = {}; } });
  success(res, rows);
});

app.post('/api/v1/sales/tenders/:id/bids', (req, res) => {
  const { round_id, participant_id, bid_type, bid_amount, delivery_period, validity_days, custom_fields, remark } = req.body;
  if (!participant_id) return fail(res, 400, '参与方必填');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_bids (id, tender_id, round_id, participant_id, bid_type, bid_amount, delivery_period, validity_days, custom_fields, remark, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, round_id || '', participant_id, bid_type || 'self', bid_amount || 0, delivery_period || '', validity_days || 0, JSON.stringify(custom_fields || {}), remark || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_bids WHERE id = ?').get(id), '提交成功');
});

// -- 开标 --
app.post('/api/v1/sales/tenders/:id/opening', (req, res) => {
  const tender = db.prepare('SELECT * FROM tenders WHERE id = ?').get(req.params.id);
  if (!tender) return fail(res, 404, '招投标项目不存在');
  if (tender.status !== 'bidding') return fail(res, 409, '只有投标中状态可开标');
  db.prepare("UPDATE tenders SET status = 'opening', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  success(res, null, '开标完成');
});

// -- 评标 --
app.get('/api/v1/sales/tenders/:id/evaluations', (req, res) => {
  const rows = db.prepare('SELECT te.*, tb.bid_amount, tp.company_name as participant_name FROM tender_evaluations te LEFT JOIN tender_bids tb ON te.bid_id = tb.id LEFT JOIN tender_participants tp ON tb.participant_id = tp.id WHERE te.tender_id = ? AND te.tenant_id = ? ORDER BY te.created_at DESC')
    .all(req.params.id, req.user.tenant_id);
  rows.forEach(r => { try { r.criteria_scores = JSON.parse(r.criteria_scores); } catch { r.criteria_scores = {}; } });
  success(res, rows);
});

app.post('/api/v1/sales/tenders/:id/evaluations', (req, res) => {
  const { round_id, bid_id, criteria_scores, total_score, comment } = req.body;
  if (!bid_id) return fail(res, 400, '投标必填');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_evaluations (id, tender_id, round_id, bid_id, evaluator_id, criteria_scores, total_score, comment, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, round_id || '', bid_id, req.user.id, JSON.stringify(criteria_scores || {}), total_score || 0, comment || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_evaluations WHERE id = ?').get(id), '评标记录已保存');
});

// -- 中标结果 --
app.get('/api/v1/sales/tenders/:id/result', (req, res) => {
  const result = db.prepare(`
    SELECT tr.*, tb.bid_amount, tp.company_name as winner_name
    FROM tender_results tr
    LEFT JOIN tender_bids tb ON tr.winner_bid_id = tb.id
    LEFT JOIN tender_participants tp ON tb.participant_id = tp.id
    WHERE tr.tender_id = ?
  `).get(req.params.id);
  if (!result) return fail(res, '暂无中标结果', 404);
  success(res, result);
});

app.post('/api/v1/sales/tenders/:id/result', (req, res) => {
  const { winner_bid_id, award_amount, award_date, award_notice_no } = req.body;
  if (!winner_bid_id || !award_date) return fail(res, 400, '中标投标和日期必填');

  // Check not already awarded
  const existing = db.prepare('SELECT id FROM tender_results WHERE tender_id = ?').get(req.params.id);
  if (existing) return fail(res, 409, '已存在中标结果');

  const id = uuidv4();
  db.prepare('INSERT INTO tender_results (id, tender_id, winner_bid_id, award_amount, award_date, award_notice_no, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, winner_bid_id, award_amount || 0, award_date, award_notice_no || '', req.user.tenant_id);

  // Update tender status to awarded
  db.prepare("UPDATE tenders SET status = 'awarded', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  // Update winning bid
  db.prepare("UPDATE tender_bids SET rank = 1 WHERE id = ?").run(winner_bid_id);

  success(res, db.prepare('SELECT * FROM tender_results WHERE id = ?').get(id), '中标结果已公布');
});

// -- 跨模块：转合同 --
app.post('/api/v1/sales/tenders/:id/to-contract', (req, res) => {
  const tender = db.prepare('SELECT * FROM tenders WHERE id = ?').get(req.params.id);
  if (!tender) return fail(res, 404, '招投标项目不存在');
  if (tender.status !== 'awarded') return fail(res, 409, '只有中标状态可转合同');

  const { winner_bid_id } = req.body;
  const result = db.prepare('SELECT * FROM tender_results WHERE tender_id = ?').get(req.params.id);
  if (!result) return fail(res, 404, '请先公布中标结果');

  // Create contract
  const contractId = uuidv4();
  const contractCode = `CT-${new Date().getFullYear()}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  db.prepare(`INSERT INTO contracts (id, code, name, customer_id, amount, status, tenant_id) VALUES (?, ?, ?, ?, ?, 'draft', ?)`)
    .run(contractId, contractCode, `${tender.name}合同`, '', result.award_amount || tender.estimated_amount || 0, req.user.tenant_id);

  // Update tender result
  db.prepare('UPDATE tender_results SET generated_contract_id = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(contractId, result.id);

  // Create project draft if needed
  let projectId = null;
  if (req.body.auto_create_project) {
    projectId = uuidv4();
    const projCode = `PRJ-${new Date().getFullYear()}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    db.prepare(`INSERT INTO projects (id, code, name, type, status, budget, tenant_id) VALUES (?, ?, ?, 'project', 'draft', ?, ?)`)
      .run(projectId, projCode, `${tender.name}项目`, result.award_amount || tender.estimated_amount || 0, req.user.tenant_id);
    db.prepare('UPDATE tender_results SET generated_project_id = ? WHERE id = ?').run(projectId, result.id);
  }

  success(res, {
    contract_id: contractId, contract_code: contractCode,
    project_id: projectId,
    from_tender_id: req.params.id
  }, '合同和项目已创建');
});

// -- 跨模块：转商机 --
app.post('/api/v1/sales/tenders/:id/to-opportunity', (req, res) => {
  const tender = db.prepare('SELECT * FROM tenders WHERE id = ?').get(req.params.id);
  if (!tender) return fail(res, 404, '招投标项目不存在');

  const oppId = uuidv4();
  const oppCode = `OPP-${new Date().getFullYear()}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  db.prepare(`INSERT INTO opportunities (id, code, name, customer_id, stage_code, pool_type, source, expected_amount, expected_close_date, tenant_id, created_by) VALUES (?, ?, ?, ?, 'initial_contact', 'public', ?, ?, ?, ?, ?)`)
    .run(oppId, oppCode, tender.name, '', '招标信息', tender.estimated_amount || 0, tender.bid_deadline || '', req.user.tenant_id, req.user.id);

  const result = db.prepare('SELECT * FROM tender_results WHERE tender_id = ?').get(req.params.id);
  if (result) {
    db.prepare('UPDATE tender_results SET generated_opportunity_id = ? WHERE id = ?').run(oppId, result.id);
  }

  success(res, { opportunity_id: oppId, opportunity_code: oppCode }, '商机已创建');
});

// -- 评分模板 --
app.get('/api/v1/sales/evaluation-templates', (req, res) => {
  const rows = db.prepare('SELECT * FROM tender_evaluation_templates WHERE tenant_id = ? ORDER BY name').all(req.user.tenant_id);
  rows.forEach(r => { try { r.criteria = JSON.parse(r.criteria); } catch { r.criteria = []; } });
  success(res, rows);
});

app.post('/api/v1/sales/evaluation-templates', (req, res) => {
  const { name, method, criteria, pass_threshold, weight_mode } = req.body;
  if (!name) return fail(res, 400, '模板名称必填');
  const id = uuidv4();
  db.prepare('INSERT INTO tender_evaluation_templates (id, name, method, criteria, pass_threshold, weight_mode, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, name, method || 'comprehensive', JSON.stringify(criteria || []), pass_threshold || 0, weight_mode || 'avg', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tender_evaluation_templates WHERE id = ?').get(id), '创建成功');
});

// ==================== Acceptance API ====================
// 验收单列表
app.get('/api/v1/acceptance/acceptances', (req, res) => {
  const { status, acceptance_type, contract_id, project_id, customer_id, keyword } = req.query;
  const params = [req.user.tenant_id];
  let where = 'WHERE a.tenant_id = ?';
  if (status) { where += ' AND a.status = ?'; params.push(status); }
  if (acceptance_type) { where += ' AND a.acceptance_type = ?'; params.push(acceptance_type); }
  if (contract_id) { where += ' AND a.contract_id = ?'; params.push(contract_id); }
  if (project_id) { where += ' AND a.project_id = ?'; params.push(project_id); }
  if (customer_id) { where += ' AND a.customer_id = ?'; params.push(customer_id); }
  if (keyword) { where += ' AND (a.title LIKE ? OR a.code LIKE ?)'; params.push(`%${keyword}%`, `%${keyword}%`); }

  const result = listQuery(
    `SELECT a.* FROM acceptances a ${where} ORDER BY a.created_at DESC`,
    `SELECT COUNT(*) as total FROM acceptances a ${where}`,
    params, req
  );
  success(res, result);
});

// 验收单详情（含 items + signatures + result + followups）
app.get('/api/v1/acceptance/acceptances/:id', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });

  acceptance.items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ? ORDER BY sort_order').all(req.params.id);
  acceptance.signatures = db.prepare('SELECT * FROM acceptance_signatures WHERE acceptance_id = ? ORDER BY created_at').all(req.params.id);
  acceptance.result = db.prepare('SELECT * FROM acceptance_results WHERE acceptance_id = ?').get(req.params.id);
  acceptance.followups = db.prepare('SELECT * FROM acceptance_followups WHERE acceptance_id = ? ORDER BY created_at').all(req.params.id);

  // Parse JSON fields
  try { acceptance.trigger_config = JSON.parse(acceptance.trigger_config); } catch {}
  try { acceptance.attachment_ids = JSON.parse(acceptance.attachment_ids); } catch {}
  try { acceptance.i18n_overrides = JSON.parse(acceptance.i18n_overrides); } catch {}
  acceptance.items.forEach(it => {
    try { it.criteria_def = it.criteria_def ? JSON.parse(it.criteria_def) : null; } catch {}
  });
  acceptance.followups.forEach(f => {
    try { f.trigger_condition = JSON.parse(f.trigger_condition); } catch {}
    try { f.payload = JSON.parse(f.payload); } catch {}
  });
  if (acceptance.result) {
    try { acceptance.result.triggered_events = JSON.parse(acceptance.result.triggered_events); } catch {}
  }

  success(res, acceptance);
});

// 创建验收单
app.post('/api/v1/acceptance/acceptances', (req, res) => {
  const { title, acceptance_type, contract_id, project_id, milestone_id, customer_id,
    planned_date, amount, currency, description, criterion_tpl_id, sign_method,
    trigger_config, items } = req.body;
  if (!title) return res.json({ code: 400, message: '验收单标题必填' });
  if (!customer_id) return res.json({ code: 400, message: '客户必填' });

  const id = uuidv4();
  const code = `AC-${new Date().getFullYear()}-${String(Date.now()).slice(-8)}`;

  db.prepare(`INSERT INTO acceptances (id, code, title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, currency, description, criterion_tpl_id, sign_method, trigger_config, owner_id, created_by, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, code, title, acceptance_type || 'goods', contract_id || '', project_id || '', milestone_id || '', customer_id, planned_date || '', amount || 0, currency || 'CNY', description || '', criterion_tpl_id || '', sign_method || 'esign', JSON.stringify(trigger_config || {}), req.user.id, req.user.id, req.user.tenant_id);

  // Add items if provided
  if (items && Array.isArray(items)) {
    items.forEach((item, idx) => {
      db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), id, item.name, item.item_type || 'quantity', item.expected_value || '', item.weight || 0, item.is_required ? 1 : 0, idx + 1, req.user.tenant_id);
    });
  }

  // Write followup for creation
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), id, 'state_change', 'completed', `acceptance-${id}-created`, JSON.stringify({ from_status: null, to_status: 'draft' }), req.user.tenant_id);

  success(res, db.prepare('SELECT * FROM acceptances WHERE id = ?').get(id), '创建成功');
});

// 更新验收单（仅 draft/reviewing 状态）
app.put('/api/v1/acceptance/acceptances/:id', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['draft', 'reviewing'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可编辑' });

  const { title, acceptance_type, contract_id, project_id, milestone_id, customer_id,
    planned_date, amount, description, internal_remark, criterion_tpl_id, sign_method,
    trigger_config } = req.body;
  db.prepare(`UPDATE acceptances SET title=COALESCE(?,title), acceptance_type=COALESCE(?,acceptance_type), contract_id=COALESCE(?,contract_id), project_id=COALESCE(?,project_id), milestone_id=COALESCE(?,milestone_id), customer_id=COALESCE(?,customer_id), planned_date=COALESCE(?,planned_date), amount=COALESCE(?,amount), description=COALESCE(?,description), internal_remark=COALESCE(?,internal_remark), criterion_tpl_id=COALESCE(?,criterion_tpl_id), sign_method=COALESCE(?,sign_method), trigger_config=COALESCE(?,trigger_config), updated_at=datetime('now') WHERE id=?`)
    .run(title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, description, internal_remark, criterion_tpl_id, sign_method, trigger_config ? JSON.stringify(trigger_config) : null, req.params.id);
  success(res, db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id), '更新成功');
});

// 删除验收单（仅 draft）
app.delete('/api/v1/acceptance/acceptances/:id', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '只有草稿状态可删除' });
  db.prepare('DELETE FROM acceptance_items WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_signatures WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_followups WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_results WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptances WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// 取消验收单
app.post('/api/v1/acceptance/acceptances/:id/cancel', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (['archived', 'cancelled'].includes(acceptance.status)) return res.json({ code: 409, message: '终态不可取消' });

  const oldStatus = acceptance.status;
  db.prepare("UPDATE acceptances SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-cancelled`, JSON.stringify({ from_status: oldStatus, to_status: 'cancelled', reason: req.body.reason || '' }), req.user.tenant_id);
  success(res, null, '已取消');
});

// 内部提交
app.post('/api/v1/acceptance/acceptances/:id/submit', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '只有草稿状态可提交' });

  // Check all items have values
  const items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ?').all(req.params.id);
  if (items.length === 0) return res.json({ code: 422, message: '请先添加验收明细' });

  db.prepare("UPDATE acceptances SET status = 'submitted', submitted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-submitted`, JSON.stringify({ from_status: 'draft', to_status: 'submitted' }), req.user.tenant_id);
  success(res, null, '已提交');
});

// 内部审核
app.post('/api/v1/acceptance/acceptances/:id/review', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['submitted', 'reviewing'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可审核' });

  const { action, comment } = req.body;
  const oldStatus = acceptance.status;
  if (action === 'approve') {
    const newStatus = oldStatus === 'submitted' ? 'reviewing' : 'customer_confirming';
    db.prepare("UPDATE acceptances SET status = ?, updated_at = datetime('now') WHERE id = ?").run(newStatus, req.params.id);
    if (newStatus === 'customer_confirming') {
      db.prepare("UPDATE acceptances SET customer_sent_at = datetime('now') WHERE id = ?").run(req.params.id);
    }
    db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-review-approved`, JSON.stringify({ from_status: oldStatus, to_status: newStatus, comment }), req.user.tenant_id);
    success(res, null, newStatus === 'customer_confirming' ? '审核通过，已发送客户' : '审核通过');
  } else if (action === 'reject') {
    db.prepare("UPDATE acceptances SET status = 'draft', rejection_reason = ?, updated_at = datetime('now') WHERE id = ?").run(comment || '', req.params.id);
    db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-review-rejected`, JSON.stringify({ from_status: oldStatus, to_status: 'draft', comment }), req.user.tenant_id);
    success(res, null, '已退回');
  } else {
    return res.json({ code: 400, message: 'action 必须是 approve 或 reject' });
  }
});

// 添加验收明细
app.post('/api/v1/acceptance/acceptances/:id/items', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['draft', 'reviewing'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可添加明细' });

  const { name, item_type, expected_value, weight, is_required } = req.body;
  if (!name) return res.json({ code: 400, message: '明细名称必填' });

  const maxOrder = db.prepare('SELECT MAX(sort_order) as max FROM acceptance_items WHERE acceptance_id = ?').get(req.params.id)?.max || 0;
  const id = uuidv4();
  db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, name, item_type || 'quantity', expected_value || '', weight || 0, is_required ? 1 : 0, maxOrder + 1, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM acceptance_items WHERE id = ?').get(id), '添加成功');
});

// 删除验收明细
app.delete('/api/v1/acceptance/acceptances/:id/items/:itemId', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['draft', 'reviewing'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可删除明细' });

  db.prepare('DELETE FROM acceptance_items WHERE id = ? AND acceptance_id = ?').run(req.params.itemId, req.params.id);
  success(res, null, '删除成功');
});

// 客户签署（核心接口）
app.post('/api/v1/acceptance/acceptances/:id/sign', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'customer_confirming') return res.json({ code: 409, message: '当前状态不可签署' });

  const { sign_method, signer_name, signer_contact, comment, item_values } = req.body;
  if (!signer_name) return res.json({ code: 400, message: '签署人姓名必填' });

  // 1. Write signature
  const sigId = uuidv4();
  db.prepare(`INSERT INTO acceptance_signatures (id, acceptance_id, sign_role, signer_name, signer_contact, sign_method, sign_status, signed_at, comment, tenant_id) VALUES (?, ?, 'customer', ?, ?, ?, 'signed', datetime('now'), ?, ?)`)
    .run(sigId, req.params.id, signer_name, signer_contact || '', sign_method || acceptance.sign_method, comment || '', req.user.tenant_id);

  // 2. Update item values
  if (item_values && Array.isArray(item_values)) {
    item_values.forEach(iv => {
      if (iv.item_id) {
        db.prepare("UPDATE acceptance_items SET actual_value = COALESCE(?, actual_value), score = COALESCE(?, score), updated_at = datetime('now') WHERE id = ? AND acceptance_id = ?")
          .run(iv.actual_value, iv.score, iv.item_id, req.params.id);
      }
    });
  }

  // 3. Calculate overall result
  const items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ?').all(req.params.id);
  const totalItems = items.length;
  const requiredItems = items.filter(i => i.is_required === 1);
  const allRequiredPassed = requiredItems.length === 0 || requiredItems.every(i => i.item_result === 'passed' || i.actual_value);
  let passedItems = 0, failedItems = 0, waivedItems = 0;

  items.forEach(item => {
    if (item.actual_value) {
      // Simple pass logic: if actual_value is filled and (for required items) not empty
      if (item.is_required === 1) {
        passedItems++;
        db.prepare("UPDATE acceptance_items SET item_result = 'passed', updated_at = datetime('now') WHERE id = ?").run(item.id);
      } else {
        passedItems++;
        db.prepare("UPDATE acceptance_items SET item_result = 'passed', updated_at = datetime('now') WHERE id = ?").run(item.id);
      }
    }
  });

  // Weighted score
  let weightedScore = 0, totalWeight = 0;
  items.forEach(item => {
    if (item.score > 0 && item.weight > 0) {
      weightedScore += item.score * item.weight;
      totalWeight += item.weight;
    }
  });
  if (totalWeight > 0) weightedScore = weightedScore / totalWeight;

  // Determine overall result
  let overallResult = 'passed';
  if (failedItems > 0) {
    const hasRequiredFailed = requiredItems.some(i => !i.actual_value);
    overallResult = hasRequiredFailed ? 'failed' : 'partial_passed';
  }

  // 4. Write result
  const resultId = uuidv4();
  db.prepare(`INSERT OR REPLACE INTO acceptance_results (id, acceptance_id, overall_result, total_items, passed_items, failed_items, waived_items, weighted_score, triggered_events, decided_by, decided_at, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)`)
    .run(resultId, req.params.id, overallResult, totalItems, passedItems, failedItems, waivedItems, Math.round(weightedScore * 100) / 100, '[]', req.user.id, req.user.tenant_id);

  // 5. Update acceptance status
  db.prepare("UPDATE acceptances SET status = ?, customer_signed_at = datetime('now'), finalized_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .run(overallResult, req.params.id);

  // 6. Write followup for signing and result
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-signed`, JSON.stringify({ from_status: 'customer_confirming', to_status: overallResult, comment }), req.user.tenant_id);

  // 7. Create followup actions based on trigger_config
  let triggerConfig = {};
  try { triggerConfig = JSON.parse(acceptance.trigger_config); } catch {}
  const actions = (triggerConfig[`on_${overallResult}`] || []).filter(a => a.enabled !== false);
  if (actions.length === 0) {
    // Default actions
    if (overallResult === 'passed') {
      actions.push({ action: 'final_invoice', enabled: true, params: {} });
      actions.push({ action: 'close_project', enabled: true, params: {} });
    } else if (overallResult === 'partial_passed') {
      actions.push({ action: 'rectify_ticket', enabled: true, params: { sla_days: 7 } });
    } else if (overallResult === 'failed') {
      actions.push({ action: 'rollback_execution', enabled: true, params: {} });
    }
  }
  actions.forEach(a => {
    db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, target_module, action_status, idempotency_key, trigger_condition, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(uuidv4(), req.params.id, a.action || a, a.action === 'final_invoice' ? 'finance_ar' : a.action === 'close_project' || a.action === 'rollback_execution' ? 'project' : 'system', 'pending', `acceptance-${req.params.id}-${a.action || a}`, JSON.stringify({ on_pass: overallResult === 'passed', on_partial: overallResult === 'partial_passed', enabled: true }), JSON.stringify(a.params || {}), req.user.tenant_id);
  });

  success(res, {
    acceptance_id: req.params.id,
    signature_id: sigId,
    overall_result: overallResult,
    total_items: totalItems,
    passed_items: passedItems,
    failed_items: failedItems,
    weighted_score: weightedScore
  }, '签署完成');
  // EventBus: 验收通过事件
  if (overallResult === 'passed') {
    emitEvent(req.user.tenant_id, 'acceptance', req.params.id, 'acceptance.passed', {
      acceptance_code: acceptance.code, title: acceptance.title, contract_id: acceptance.contract_id,
      project_id: acceptance.project_id, total_items: totalItems, passed_items: passedItems,
    });
  }
});

// 归档
app.post('/api/v1/acceptance/acceptances/:id/archive', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['passed', 'partial_passed', 'failed'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可归档' });

  // Check all followups are completed or skipped
  const pendingFollowups = db.prepare("SELECT COUNT(*) as cnt FROM acceptance_followups WHERE acceptance_id = ? AND action_type != 'state_change' AND action_status = 'pending'").get(req.params.id);
  if (pendingFollowups.cnt > 0) return res.json({ code: 409, message: `还有 ${pendingFollowups.cnt} 个后续动作未完成，请先处理` });

  const oldStatus = acceptance.status;
  db.prepare("UPDATE acceptances SET status = 'archived', archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'archive', 'completed', `acceptance-${req.params.id}-archived`, JSON.stringify({ from_status: oldStatus, to_status: 'archived' }), req.user.tenant_id);
  success(res, null, '已归档');
});

// 重新打开
app.post('/api/v1/acceptance/acceptances/:id/reopen', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'archived') return res.json({ code: 409, message: '只有已归档的验收单可重新打开' });

  // Find the last non-archived status
  const lastFollowup = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'state_change' ORDER BY created_at DESC LIMIT 3").all(req.params.id);
  let prevStatus = 'customer_confirming';
  for (const f of lastFollowup) {
    try {
      const p = JSON.parse(f.payload);
      if (p.to_status && p.to_status !== 'archived') { prevStatus = p.to_status; break; }
    } catch {}
  }

  db.prepare("UPDATE acceptances SET status = ?, archived_at = '', updated_at = datetime('now') WHERE id = ?").run(prevStatus, req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-reopened`, JSON.stringify({ from_status: 'archived', to_status: prevStatus }), req.user.tenant_id);
  success(res, null, '已重新打开');
});

// 手动触发尾款开票
app.post('/api/v1/acceptance/acceptances/:id/trigger-final-invoice', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'passed') return res.json({ code: 409, message: '只有已通过的验收单可触发尾款开票' });

  // Check if already triggered
  const existing = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'final_invoice' AND action_status = 'completed'").get(req.params.id);
  if (existing) return res.json({ code: 409, message: '尾款开票已触发过' });

  // Create followup (simulated trigger - in real system would call OTC API)
  const followupId = uuidv4();
  db.prepare("INSERT INTO acceptance_followups (id, acceptance_id, action_type, target_module, action_status, triggered_at, idempotency_key, payload, tenant_id) VALUES (?, ?, 'final_invoice', 'finance_ar', 'completed', datetime('now'), ?, ?, ?)")
    .run(followupId, req.params.id, `acceptance-${req.params.id}-final-invoice-manual`, JSON.stringify({ remark: '手动触发尾款开票' }), req.user.tenant_id);

  success(res, { followup_id: followupId }, '尾款开票已触发');
});

// 手动触发项目关闭
app.post('/api/v1/acceptance/acceptances/:id/close-project', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'passed') return res.json({ code: 409, message: '只有已通过的验收单可触发项目关闭' });
  if (!acceptance.project_id) return res.json({ code: 422, message: '该验收单未关联项目' });

  const existing = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'close_project' AND action_status = 'completed'").get(req.params.id);
  if (existing) return res.json({ code: 409, message: '项目关闭已触发过' });

  const followupId = uuidv4();
  db.prepare("INSERT INTO acceptance_followups (id, acceptance_id, action_type, target_module, action_status, triggered_at, idempotency_key, payload, tenant_id) VALUES (?, ?, 'close_project', 'project', 'completed', datetime('now'), ?, ?, ?)")
    .run(followupId, req.params.id, `acceptance-${req.params.id}-close-project-manual`, JSON.stringify({ project_id: acceptance.project_id }), req.user.tenant_id);

  // Update project status
  db.prepare("UPDATE projects SET status = 'completed', updated_at = datetime('now') WHERE id = ?").run(acceptance.project_id);

  success(res, { followup_id: followupId, project_id: acceptance.project_id }, '项目已关闭');
});

// 从里程碑创建验收单
app.post('/api/v1/acceptance/from-milestone/:milestoneId', (req, res) => {
  const milestone = db.prepare('SELECT * FROM milestones WHERE id = ?').get(req.params.milestoneId);
  if (!milestone) return res.json({ code: 404, message: '里程碑不存在' });
  if (milestone.status !== 'completed') return res.json({ code: 422, message: '里程碑未完成' });

  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(milestone.project_id);
  if (!project) return res.json({ code: 404, message: '关联项目不存在' });

  const id = uuidv4();
  const code = `AC-${new Date().getFullYear()}-${String(Date.now()).slice(-8)}`;
  const plannedDate = milestone.end_date ? new Date(new Date(milestone.end_date).getTime() + 7 * 86400000).toISOString().slice(0, 10) : '';

  // Find matching criterion template for phase type
  const phaseTpl = db.prepare("SELECT id FROM acceptance_criterion_tpls WHERE apply_to = 'phase' AND is_system = 1 LIMIT 1").get();

  db.prepare(`INSERT INTO acceptances (id, code, title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, criterion_tpl_id, owner_id, created_by, tenant_id) VALUES (?, ?, ?, 'phase', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, code, `${milestone.name}阶段验收`, project.contract_id || '', project.id, req.params.milestoneId, project.customer_id || '', plannedDate, milestone.budget || 0, phaseTpl ? phaseTpl.id : '', req.user.id, req.user.id, req.user.tenant_id);

  // Copy milestone items as acceptance items (if applicable)
  db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), id, '里程碑交付物完成', 'spec', milestone.acceptance_criteria || '按计划完成', 1, 1, 1, req.user.tenant_id);

  // Write followup
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), id, 'state_change', 'completed', `acceptance-${id}-created-from-milestone`, JSON.stringify({ from_status: null, to_status: 'draft', from_milestone_id: req.params.milestoneId }), req.user.tenant_id);

  success(res, db.prepare('SELECT * FROM acceptances WHERE id = ?').get(id), '验收单已从里程碑创建');
});

// 验收标准模板列表
app.get('/api/v1/acceptance/criterion-templates', (req, res) => {
  const { apply_to, is_active } = req.query;
  const params = [req.user.tenant_id];
  let where = 'WHERE tenant_id = ?';
  if (apply_to) { where += ' AND apply_to = ?'; params.push(apply_to); }
  if (is_active !== undefined) { where += ' AND is_active = ?'; params.push(is_active === 'true' ? 1 : 0); }
  const rows = db.prepare(`SELECT * FROM acceptance_criterion_tpls ${where} ORDER BY is_system DESC, name`).all(...params);
  rows.forEach(r => { try { r.criteria_def = JSON.parse(r.criteria_def); } catch {} });
  success(res, rows);
});

// 创建验收标准模板
app.post('/api/v1/acceptance/criterion-templates', (req, res) => {
  const { name, apply_to, criteria_def, pass_rule, pass_threshold } = req.body;
  if (!name) return res.json({ code: 400, message: '模板名称必填' });
  const id = uuidv4();
  db.prepare('INSERT INTO acceptance_criterion_tpls (id, name, apply_to, criteria_def, pass_rule, pass_threshold, created_by, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, name, apply_to || 'all', JSON.stringify(criteria_def || []), pass_rule || 'all_required', pass_threshold || 0, req.user.id, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM acceptance_criterion_tpls WHERE id = ?').get(id), '创建成功');
});

// 后续动作追踪
app.get('/api/v1/acceptance/followups', (req, res) => {
  const { acceptance_id, action_status, action_type } = req.query;
  const params = [req.user.tenant_id];
  let where = 'WHERE f.tenant_id = ?';
  if (acceptance_id) { where += ' AND f.acceptance_id = ?'; params.push(acceptance_id); }
  if (action_status) { where += ' AND f.action_status = ?'; params.push(action_status); }
  if (action_type) { where += ' AND f.action_type = ?'; params.push(action_type); }

  const result = listQuery(
    `SELECT f.*, a.code as acceptance_code, a.title as acceptance_title FROM acceptance_followups f LEFT JOIN acceptances a ON f.acceptance_id = a.id ${where} ORDER BY f.created_at DESC`,
    `SELECT COUNT(*) as total FROM acceptance_followups f ${where}`,
    params, req
  );
  result.list.forEach(f => {
    try { f.payload = JSON.parse(f.payload); } catch {}
    try { f.trigger_condition = JSON.parse(f.trigger_condition); } catch {}
  });
  success(res, result);
});

// 重试失败的后续动作
app.post('/api/v1/acceptance/followups/:id/retry', (req, res) => {
  const followup = db.prepare('SELECT * FROM acceptance_followups WHERE id = ?').get(req.params.id);
  if (!followup) return res.json({ code: 404, message: '后续动作不存在' });
  if (followup.action_status !== 'failed') return res.json({ code: 409, message: '只有失败状态可重试' });

  const newRetryCount = (followup.retry_count || 0) + 1;
  // Simulated retry - mark as triggered
  db.prepare("UPDATE acceptance_followups SET action_status = 'triggered', retry_count = ?, last_retry_at = datetime('now'), error_message = '', updated_at = datetime('now') WHERE id = ?")
    .run(newRetryCount, req.params.id);
  // Immediately complete (simulated)
  db.prepare("UPDATE acceptance_followups SET action_status = 'completed', completed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .run(req.params.id);

  success(res, db.prepare('SELECT * FROM acceptance_followups WHERE id = ?').get(req.params.id), '重试成功');
});

// 跳过后续动作
app.post('/api/v1/acceptance/followups/:id/skip', (req, res) => {
  const followup = db.prepare('SELECT * FROM acceptance_followups WHERE id = ?').get(req.params.id);
  if (!followup) return res.json({ code: 404, message: '后续动作不存在' });
  if (['completed', 'cancelled'].includes(followup.action_status)) return res.json({ code: 409, message: '已完成/已取消状态不可跳过' });

  db.prepare("UPDATE acceptance_followups SET action_status = 'skipped', skip_reason = ?, updated_at = datetime('now') WHERE id = ?")
    .run(req.body.reason || '手动跳过', req.params.id);
  success(res, null, '已跳过');
});

// 删除验收标准模板
app.delete('/api/v1/acceptance/criterion-templates/:id', (req, res) => {
  const tpl = db.prepare('SELECT * FROM acceptance_criterion_tpls WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!tpl) return fail(res, 404, '模板不存在');
  if (tpl.is_system) return fail(res, 409, '系统模板不可删除');
  db.prepare('DELETE FROM acceptance_criterion_tpls WHERE id = ?').run(req.params.id);
  success(res, null, '已删除');
});

// ===== 短路径别名（对齐 Go 端 /api/v1/acceptance）=====
// 核心 CRUD
app.get('/api/v1/acceptance', (req, res) => {
  const result = listQuery(
    `SELECT a.*, c.name as customer_name, p.name as project_name FROM acceptances a LEFT JOIN customers c ON a.customer_id = c.id LEFT JOIN projects p ON a.project_id = p.id WHERE a.tenant_id = ? ORDER BY a.created_at DESC`,
    'SELECT COUNT(*) as total FROM acceptances WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});
app.post('/api/v1/acceptance', (req, res) => {
  const { title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, criterion_tpl_id, trigger_config, attachment_ids, i18n_overrides, items } = req.body;
  if (!title) return res.json({ code: 400, message: '验收单标题必填' });
  const id = uuidv4();
  const code = `AC-${new Date().getFullYear()}-${String(Date.now()).slice(-8)}`;
  db.prepare(`INSERT INTO acceptances (id, code, title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, criterion_tpl_id, trigger_config, attachment_ids, i18n_overrides, owner_id, created_by, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, code, title, acceptance_type || 'goods', contract_id || '', project_id || '', milestone_id || '', customer_id || '', planned_date || '', amount || 0, criterion_tpl_id || '', JSON.stringify(trigger_config || {}), JSON.stringify(attachment_ids || []), JSON.stringify(i18n_overrides || {}), req.user.id, req.user.id, req.user.tenant_id);
  if (items && items.length) {
    items.forEach((item, idx) => {
      db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), id, item.name, item.item_type || 'quantity', item.expected_value || '', item.weight || 0, item.is_required ? 1 : 0, idx + 1, req.user.tenant_id);
    });
  }
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), id, 'state_change', 'completed', `acceptance-${id}-created`, JSON.stringify({ from_status: null, to_status: 'draft' }), req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM acceptances WHERE id = ?').get(id), '创建成功');
});
app.get('/api/v1/acceptance/:id', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  acceptance.items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ? ORDER BY sort_order').all(req.params.id);
  acceptance.signatures = db.prepare('SELECT * FROM acceptance_signatures WHERE acceptance_id = ? ORDER BY created_at').all(req.params.id);
  acceptance.result = db.prepare('SELECT * FROM acceptance_results WHERE acceptance_id = ?').get(req.params.id);
  acceptance.followups = db.prepare('SELECT * FROM acceptance_followups WHERE acceptance_id = ? ORDER BY created_at').all(req.params.id);
  try { acceptance.trigger_config = JSON.parse(acceptance.trigger_config); } catch {}
  try { acceptance.attachment_ids = JSON.parse(acceptance.attachment_ids); } catch {}
  try { acceptance.i18n_overrides = JSON.parse(acceptance.i18n_overrides); } catch {}
  success(res, acceptance);
});
app.put('/api/v1/acceptance/:id', (req, res) => {
  const { title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, criterion_tpl_id, trigger_config, attachment_ids, i18n_overrides, items } = req.body;
  const existing = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!existing) return res.json({ code: 404, message: '验收单不存在' });
  if (existing.status !== 'draft') return res.json({ code: 409, message: '仅草稿状态可编辑' });
  db.prepare(`UPDATE acceptances SET title=COALESCE(?,title), acceptance_type=COALESCE(?,acceptance_type), contract_id=COALESCE(?,contract_id), project_id=COALESCE(?,project_id), milestone_id=COALESCE(?,milestone_id), customer_id=COALESCE(?,customer_id), planned_date=COALESCE(?,planned_date), amount=COALESCE(?,amount), criterion_tpl_id=COALESCE(?,criterion_tpl_id), trigger_config=COALESCE(?,trigger_config), attachment_ids=COALESCE(?,attachment_ids), i18n_overrides=COALESCE(?,i18n_overrides), updated_at=datetime('now') WHERE id=?`)
    .run(title, acceptance_type, contract_id, project_id, milestone_id, customer_id, planned_date, amount, criterion_tpl_id, trigger_config ? JSON.stringify(trigger_config) : null, attachment_ids ? JSON.stringify(attachment_ids) : null, i18n_overrides ? JSON.stringify(i18n_overrides) : null, req.params.id);
  if (items) {
    db.prepare('DELETE FROM acceptance_items WHERE acceptance_id = ?').run(req.params.id);
    items.forEach((item, idx) => {
      db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(uuidv4(), req.params.id, item.name, item.item_type || 'quantity', item.expected_value || '', item.weight || 0, item.is_required ? 1 : 0, idx + 1, req.user.tenant_id);
    });
  }
  success(res, null, '更新成功');
});
app.delete('/api/v1/acceptance/:id', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '只有草稿状态可删除' });
  db.prepare('DELETE FROM acceptance_items WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_signatures WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_followups WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptance_results WHERE acceptance_id = ?').run(req.params.id);
  db.prepare('DELETE FROM acceptances WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});
// 状态流转别名
app.post('/api/v1/acceptance/:id/cancel', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (['archived', 'cancelled'].includes(acceptance.status)) return res.json({ code: 409, message: '终态不可取消' });
  const oldStatus = acceptance.status;
  db.prepare("UPDATE acceptances SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-cancelled`, JSON.stringify({ from_status: oldStatus, to_status: 'cancelled' }), req.user.tenant_id);
  success(res, null, '已取消');
});
app.post('/api/v1/acceptance/:id/submit', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '只有草稿状态可提交' });
  const items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ?').all(req.params.id);
  if (items.length === 0) return res.json({ code: 422, message: '请先添加验收明细' });
  db.prepare("UPDATE acceptances SET status = 'submitted', submitted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-submitted`, JSON.stringify({ from_status: 'draft', to_status: 'submitted' }), req.user.tenant_id);
  success(res, null, '已提交');
});
app.post('/api/v1/acceptance/:id/review', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['submitted', 'reviewing'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可审核' });
  const { action, comment } = req.body;
  const oldStatus = acceptance.status;
  if (action === 'approve') {
    const newStatus = oldStatus === 'submitted' ? 'reviewing' : 'customer_confirming';
    db.prepare("UPDATE acceptances SET status = ?, updated_at = datetime('now') WHERE id = ?").run(newStatus, req.params.id);
    if (newStatus === 'customer_confirming') {
      db.prepare("UPDATE acceptances SET customer_sent_at = datetime('now') WHERE id = ?").run(req.params.id);
    }
    db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-review-approved`, JSON.stringify({ from_status: oldStatus, to_status: newStatus, comment }), req.user.tenant_id);
    success(res, null, newStatus === 'customer_confirming' ? '审核通过，已发送客户' : '审核通过');
  } else if (action === 'reject') {
    db.prepare("UPDATE acceptances SET status = 'draft', rejection_reason = ?, updated_at = datetime('now') WHERE id = ?").run(comment || '', req.params.id);
    db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-review-rejected`, JSON.stringify({ from_status: oldStatus, to_status: 'draft', comment }), req.user.tenant_id);
    success(res, null, '已退回');
  } else {
    return res.json({ code: 400, message: 'action 必须是 approve 或 reject' });
  }
});
app.post('/api/v1/acceptance/:id/sign', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'customer_confirming') return res.json({ code: 409, message: '当前状态不可签署' });
  const { signer_name, signer_role, sign_method, comment, item_results } = req.body;
  if (!signer_name) return res.json({ code: 400, message: '签署人姓名必填' });
  const sigId = uuidv4();
  db.prepare('INSERT INTO acceptance_signatures (id, acceptance_id, signer_name, signer_role, sign_method, comment, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(sigId, req.params.id, signer_name, signer_role || 'customer', sign_method || 'electronic', comment || '', req.user.tenant_id);
  const items = db.prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ? ORDER BY sort_order').all(req.params.id);
  let totalItems = items.length, passedItems = 0, failedItems = 0, weightedScore = 0;
  if (item_results && item_results.length) {
    const resultMap = {};
    item_results.forEach(r => { resultMap[r.item_id] = r.pass ? 'passed' : 'failed'; });
    items.forEach(item => {
      const result = resultMap[item.id];
      if (result === 'passed') { passedItems++; weightedScore += item.weight || 0; }
      else if (result === 'failed') failedItems++;
    });
  }
  let overallResult = totalItems > 0 ? (passedItems === totalItems ? 'passed' : passedItems > 0 ? 'partial_passed' : 'failed') : 'passed';
  const resultId = uuidv4();
  db.prepare('INSERT INTO acceptance_results (id, acceptance_id, overall_result, total_items, passed_items, failed_items, weighted_score, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(resultId, req.params.id, overallResult, totalItems, passedItems, failedItems, weightedScore, req.user.tenant_id);
  db.prepare("UPDATE acceptances SET status = ?, customer_signed_at = datetime('now'), finalized_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
    .run(overallResult, req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-signed`, JSON.stringify({ from_status: 'customer_confirming', to_status: overallResult, comment }), req.user.tenant_id);
  success(res, { acceptance_id: req.params.id, signature_id: sigId, overall_result: overallResult, total_items: totalItems, passed_items: passedItems, failed_items: failedItems, weighted_score: weightedScore }, '签署完成');
  if (overallResult === 'passed') {
    emitEvent(req.user.tenant_id, 'acceptance', req.params.id, 'acceptance.passed', {
      acceptance_code: acceptance.code, title: acceptance.title, contract_id: acceptance.contract_id,
      project_id: acceptance.project_id, total_items: totalItems, passed_items: passedItems,
    });
  }
});
app.post('/api/v1/acceptance/:id/archive', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (!['passed', 'partial_passed', 'failed'].includes(acceptance.status)) return res.json({ code: 409, message: '当前状态不可归档' });
  const pendingFollowups = db.prepare("SELECT COUNT(*) as cnt FROM acceptance_followups WHERE acceptance_id = ? AND action_type != 'state_change' AND action_status = 'pending'").get(req.params.id);
  if (pendingFollowups.cnt > 0) return res.json({ code: 409, message: `还有 ${pendingFollowups.cnt} 个后续动作未完成` });
  const oldStatus = acceptance.status;
  db.prepare("UPDATE acceptances SET status = 'archived', archived_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'archive', 'completed', `acceptance-${req.params.id}-archived`, JSON.stringify({ from_status: oldStatus, to_status: 'archived' }), req.user.tenant_id);
  success(res, null, '已归档');
});
app.post('/api/v1/acceptance/:id/reopen', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'archived') return res.json({ code: 409, message: '只有已归档的验收单可重新打开' });
  const lastFollowup = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'state_change' ORDER BY created_at DESC LIMIT 3").all(req.params.id);
  let prevStatus = 'customer_confirming';
  for (const f of lastFollowup) {
    try { const p = JSON.parse(f.payload); if (p.to_status && p.to_status !== 'archived') { prevStatus = p.to_status; break; } } catch {}
  }
  db.prepare("UPDATE acceptances SET status = ?, archived_at = '', updated_at = datetime('now') WHERE id = ?").run(prevStatus, req.params.id);
  db.prepare('INSERT INTO acceptance_followups (id, acceptance_id, action_type, action_status, idempotency_key, payload, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(uuidv4(), req.params.id, 'state_change', 'completed', `acceptance-${req.params.id}-reopened`, JSON.stringify({ from_status: 'archived', to_status: prevStatus }), req.user.tenant_id);
  success(res, null, '已重新打开');
});
app.post('/api/v1/acceptance/:id/trigger-final-invoice', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'passed') return res.json({ code: 409, message: '只有已通过的验收单可触发尾款开票' });
  const existing = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'final_invoice' AND action_status = 'completed'").get(req.params.id);
  if (existing) return res.json({ code: 409, message: '尾款开票已触发过' });
  const followupId = uuidv4();
  db.prepare("INSERT INTO acceptance_followups (id, acceptance_id, action_type, target_module, action_status, triggered_at, idempotency_key, payload, tenant_id) VALUES (?, ?, 'final_invoice', 'finance_ar', 'completed', datetime('now'), ?, ?, ?)")
    .run(followupId, req.params.id, `acceptance-${req.params.id}-final-invoice-manual`, JSON.stringify({ remark: '手动触发尾款开票' }), req.user.tenant_id);
  success(res, { followup_id: followupId }, '尾款开票已触发');
});
app.post('/api/v1/acceptance/:id/close-project', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'passed') return res.json({ code: 409, message: '只有已通过的验收单可触发项目关闭' });
  if (!acceptance.project_id) return res.json({ code: 422, message: '该验收单未关联项目' });
  const existing = db.prepare("SELECT * FROM acceptance_followups WHERE acceptance_id = ? AND action_type = 'close_project' AND action_status = 'completed'").get(req.params.id);
  if (existing) return res.json({ code: 409, message: '项目关闭已触发过' });
  const followupId = uuidv4();
  db.prepare("INSERT INTO acceptance_followups (id, acceptance_id, action_type, target_module, action_status, triggered_at, idempotency_key, payload, tenant_id) VALUES (?, ?, 'close_project', 'project', 'completed', datetime('now'), ?, ?, ?)")
    .run(followupId, req.params.id, `acceptance-${req.params.id}-close-project-manual`, JSON.stringify({ project_id: acceptance.project_id }), req.user.tenant_id);
  db.prepare("UPDATE projects SET status = 'completed', updated_at = datetime('now') WHERE id = ?").run(acceptance.project_id);
  success(res, { followup_id: followupId, project_id: acceptance.project_id }, '项目已关闭');
});
app.post('/api/v1/acceptance/:id/items', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '仅草稿状态可添加明细' });
  const { items } = req.body;
  if (!items || !items.length) return res.json({ code: 400, message: '明细必填' });
  const maxSort = db.prepare('SELECT MAX(sort_order) as m FROM acceptance_items WHERE acceptance_id = ?').get(req.params.id);
  let idx = (maxSort?.m || 0) + 1;
  const ids = [];
  items.forEach(item => {
    const itemId = uuidv4();
    db.prepare('INSERT INTO acceptance_items (id, acceptance_id, name, item_type, expected_value, weight, is_required, sort_order, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(itemId, req.params.id, item.name, item.item_type || 'quantity', item.expected_value || '', item.weight || 0, item.is_required ? 1 : 0, idx++, req.user.tenant_id);
    ids.push(itemId);
  });
  success(res, { item_ids: ids }, '明细已添加');
});
app.delete('/api/v1/acceptance/:id/items/:itemId', (req, res) => {
  const acceptance = db.prepare('SELECT * FROM acceptances WHERE id = ?').get(req.params.id);
  if (!acceptance) return res.json({ code: 404, message: '验收单不存在' });
  if (acceptance.status !== 'draft') return res.json({ code: 409, message: '仅草稿状态可删除明细' });
  db.prepare('DELETE FROM acceptance_items WHERE id = ? AND acceptance_id = ?').run(req.params.itemId, req.params.id);
  success(res, null, '已删除');
});

// ==================== Project Management API ====================
app.get('/api/v1/project/projects', (req, res) => {
  const result = listQuery(
    'SELECT * FROM projects WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM projects WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/project/projects', (req, res) => {
  const { name, contract_id, customer_id, type, budget, start_date, end_date, manager_id, description } = req.body;
  const code = `PRJ-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO projects (id, code, name, contract_id, customer_id, type, budget, start_date, end_date, manager_id, description, tenant_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, name, contract_id || '', customer_id || '', type || 'project', budget || 0, start_date || '', end_date || '', manager_id || '', description || '', req.user.tenant_id, req.user.id);
  success(res, db.prepare('SELECT * FROM projects WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/project/projects/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/project/projects/:id', (req, res) => {
  const { name, type, budget, start_date, end_date, manager_id, description } = req.body;
  db.prepare("UPDATE projects SET name=COALESCE(?,name), type=COALESCE(?,type), budget=COALESCE(?,budget), start_date=COALESCE(?,start_date), end_date=COALESCE(?,end_date), manager_id=COALESCE(?,manager_id), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?")
    .run(name, type, budget, start_date, end_date, manager_id, description, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/project/projects/:id/status', (req, res) => {
  const { status } = req.body;
  db.prepare("UPDATE projects SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, req.params.id);
  success(res, null, '状态更新成功');
});

// WBS
app.get('/api/v1/project/projects/:id/wbs', (req, res) => {
  const wbsList = db.prepare('SELECT * FROM wbs WHERE project_id = ? ORDER BY sort_order').all(req.params.id);
  success(res, wbsList);
});

// 初始化 WBS（基于模板生成标准 WBS 结构）
app.post('/api/v1/project/projects/:id/wbs/init', (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) return fail(res, '项目不存在', 404);

  // 检查是否已有 WBS
  const existing = db.prepare('SELECT COUNT(*) as count FROM wbs WHERE project_id = ?').get(req.params.id);
  if (existing && existing.count > 0) return fail(res, 'WBS 已初始化，如需重新初始化请先清空', 409);

  // 标准 WBS 模板：启动→需求→设计→开发→测试→部署→验收
  const phases = [
    { name: '项目启动', sort_order: 1, budget_pct: 0.05 },
    { name: '需求分析', sort_order: 2, budget_pct: 0.10 },
    { name: '系统设计', sort_order: 3, budget_pct: 0.10 },
    { name: '开发实施', sort_order: 4, budget_pct: 0.40 },
    { name: '系统测试', sort_order: 5, budget_pct: 0.15 },
    { name: '部署上线', sort_order: 6, budget_pct: 0.10 },
    { name: '验收交付', sort_order: 7, budget_pct: 0.10 },
  ];

  const totalBudget = project.budget || 0;
  const insertStmt = db.prepare('INSERT INTO wbs (id, project_id, parent_id, code, name, sort_order, budget, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');

  const created = [];
  const txn = db.transaction(() => {
    phases.forEach(p => {
      const id = uuidv4();
      const budget = Math.round(totalBudget * p.budget_pct * 100) / 100;
      insertStmt.run(id, req.params.id, '', `WBS-${p.sort_order}`, p.name, p.sort_order, budget, req.user.tenant_id);
      created.push({ id, name: p.name, sort_order: p.sort_order, budget });
    });
  });
  txn();

  success(res, created, 'WBS 初始化完成');
});

app.post('/api/v1/project/projects/:id/wbs', (req, res) => {
  const { parent_id, name, sort_order, budget } = req.body;
  const code = `WBS-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO wbs (id, project_id, parent_id, code, name, sort_order, budget, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, parent_id || '', code, name, sort_order || 0, budget || 0, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM wbs WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/project/wbs/:id', (req, res) => {
  const { name, sort_order, budget, status } = req.body;
  db.prepare("UPDATE wbs SET name=COALESCE(?,name), sort_order=COALESCE(?,sort_order), budget=COALESCE(?,budget), status=COALESCE(?,status), updated_at=datetime('now') WHERE id=?")
    .run(name, sort_order, budget, status, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/project/wbs/:id', (req, res) => {
  db.prepare('DELETE FROM wbs WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

app.put('/api/v1/project/wbs/:id/move', (req, res) => {
  const { parent_id, sort_order } = req.body;
  db.prepare("UPDATE wbs SET parent_id = COALESCE(?, parent_id), sort_order = COALESCE(?, sort_order), updated_at = datetime('now') WHERE id = ?")
    .run(parent_id, sort_order, req.params.id);
  success(res, null, '移动成功');
});

// Tasks
app.get('/api/v1/project/wbs/:id/tasks', (req, res) => {
  const tasks = db.prepare('SELECT * FROM tasks WHERE wbs_id = ? ORDER BY created_at').all(req.params.id);
  success(res, tasks);
});

app.post('/api/v1/project/wbs/:id/tasks', (req, res) => {
  const { name, assignee_id, priority, start_date, end_date, estimated_hours, description } = req.body;
  const code = `TASK-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO tasks (id, wbs_id, code, name, assignee_id, priority, start_date, end_date, estimated_hours, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, code, name, assignee_id || '', priority || 'medium', start_date || '', end_date || '', estimated_hours || 0, description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM tasks WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/project/tasks/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/project/tasks/:id', (req, res) => {
  const { name, assignee_id, priority, start_date, end_date, estimated_hours, description } = req.body;
  db.prepare("UPDATE tasks SET name=COALESCE(?,name), assignee_id=COALESCE(?,assignee_id), priority=COALESCE(?,priority), start_date=COALESCE(?,start_date), end_date=COALESCE(?,end_date), estimated_hours=COALESCE(?,estimated_hours), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?")
    .run(name, assignee_id, priority, start_date, end_date, estimated_hours, description, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/project/tasks/:id/status', (req, res) => {
  const { status, actual_hours } = req.body;
  db.prepare("UPDATE tasks SET status = ?, actual_hours = COALESCE(?, actual_hours), updated_at = datetime('now') WHERE id = ?")
    .run(status, actual_hours, req.params.id);
  success(res, null, '状态更新成功');
});

// Timesheets
app.get('/api/v1/project/timesheets', (req, res) => {
  const result = listQuery(
    'SELECT * FROM timesheets WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM timesheets WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/project/timesheets', (req, res) => {
  const { task_id, project_id, date, hours, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO timesheets (id, user_id, task_id, project_id, date, hours, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, task_id || '', project_id || '', date, hours || 0, description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM timesheets WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/project/timesheets/:id', (req, res) => {
  const { date, hours, description } = req.body;
  db.prepare("UPDATE timesheets SET date=COALESCE(?,date), hours=COALESCE(?,hours), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?")
    .run(date, hours, description, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/project/timesheets/:id', (req, res) => {
  db.prepare('DELETE FROM timesheets WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

app.post('/api/v1/project/timesheets/submit', (req, res) => {
  const { ids } = req.body;
  if (ids && ids.length) {
    const stmt = db.prepare("UPDATE timesheets SET status='submitted', updated_at=datetime('now') WHERE id IN (" + ids.map(() => '?').join(',') + ")");
    stmt.run(...ids);
  }
  success(res, null, '批量提交成功');
});

app.get('/api/v1/project/timesheets/approvals', (req, res) => {
  success(res, db.prepare("SELECT * FROM timesheets WHERE status='submitted' AND tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/project/timesheets/:id/approve', (req, res) => {
  db.prepare("UPDATE timesheets SET status='approved', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/project/timesheets/:id/reject', (req, res) => {
  db.prepare("UPDATE timesheets SET status='rejected', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '已驳回');
});

// Milestones
app.get('/api/v1/project/projects/:id/milestones', (req, res) => {
  success(res, db.prepare('SELECT * FROM milestones WHERE project_id = ? ORDER BY planned_date').all(req.params.id));
});

app.post('/api/v1/project/projects/:id/milestones', (req, res) => {
  const { name, planned_date, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO milestones (id, project_id, name, planned_date, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, name, planned_date || '', description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM milestones WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/project/milestones/:id', (req, res) => {
  const { name, planned_date, description } = req.body;
  db.prepare("UPDATE milestones SET name=COALESCE(?,name), planned_date=COALESCE(?,planned_date), description=COALESCE(?,description), updated_at=datetime('now') WHERE id=?")
    .run(name, planned_date, description, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/project/milestones/:id/accept', (req, res) => {
  const milestone = db.prepare('SELECT * FROM milestones WHERE id = ?').get(req.params.id);
  if (!milestone) return fail(res, 404, '里程碑不存在');
  db.prepare("UPDATE milestones SET status='completed', actual_date=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.params.id);
  // EventBus: 里程碑完成事件
  emitEvent(req.user.tenant_id, 'milestone', milestone.id, 'project.milestone_completed', {
    milestone_name: milestone.name, project_id: milestone.project_id
  });
  success(res, null, '验收通过');
});

// ==================== Finance API ====================

// -- 费用报销 CRUD --
app.get('/api/v1/finance/expenses', (req, res) => {
  const { status, user_id, type, start_date, end_date } = req.query;
  let where = 'WHERE e.tenant_id = ?';
  const params = [req.user.tenant_id];
  if (status) { where += ' AND e.status = ?'; params.push(status); }
  if (user_id) { where += ' AND e.user_id = ?'; params.push(user_id); }
  if (type) { where += ' AND e.type = ?'; params.push(type); }
  if (start_date) { where += ' AND e.created_at >= ?'; params.push(start_date); }
  if (end_date) { where += ' AND e.created_at <= ?'; params.push(end_date + ' 23:59:59'); }
  const countSql = `SELECT COUNT(*) as total FROM expenses e ${where}`;
  const dataSql = `SELECT e.* FROM expenses e ${where} ORDER BY e.created_at DESC`;
  const result = listQuery(dataSql, countSql, params, req);
  success(res, result);
});

app.post('/api/v1/finance/expenses', (req, res) => {
  const { amount, type, expense_date, description, currency, project_id, dept_id } = req.body;
  const code = `EXP-${Date.now()}`;
  const id = uuidv4();
  db.prepare(`INSERT INTO expenses (id, code, user_id, project_id, dept_id, type, amount, currency, expense_date, description, status, tenant_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, datetime('now'))`)
    .run(id, code, req.user.id, project_id || null, dept_id || null,
      type || 'other', amount || 0, currency || 'CNY',
      expense_date || new Date().toISOString().slice(0, 10), description || '',
      req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/finance/expenses/:id', (req, res) => {
  const exp = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!exp) return fail(res, '报销单不存在', 404);
  success(res, exp);
});

app.put('/api/v1/finance/expenses/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (row.status !== 'draft') return fail(res, '仅草稿状态可编辑');
  const { amount, type, expense_date, description, currency, project_id, dept_id } = req.body;
  db.prepare(`UPDATE expenses SET
    amount=?, type=?, expense_date=?, description=?, currency=?,
    project_id=?, dept_id=?, updated_at=datetime('now')
    WHERE id=?`)
    .run(
      amount ?? row.amount,
      type ?? row.type,
      expense_date ?? row.expense_date,
      description ?? row.description,
      currency ?? row.currency,
      project_id ?? row.project_id,
      dept_id ?? row.dept_id,
      req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '更新成功');
});

app.delete('/api/v1/finance/expenses/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (row.status !== 'draft') return fail(res, '仅草稿状态可删除');
  db.prepare('DELETE FROM expenses WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// -- 费用流程操作 --
app.post('/api/v1/finance/expenses/:id/submit', async (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (row.status !== 'draft') return fail(res, '仅草稿可提交');

  // Step 1: Push to ERP if configured
  const erpConfig = db.prepare("SELECT * FROM erp_configs WHERE tenant_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1").get(req.user.tenant_id);
  if (erpConfig) {
    try {
      const cfg = JSON.parse(erpConfig.config || '{}');
      const expenseData = {
        code: row.code,
        type: row.type || row.category || '',
        amount: row.amount || 0,
        currency: row.currency || 'CNY',
        user_id: parseInt(row.user_id) || 0,
        dept_id: row.dept_id ? parseInt(row.dept_id) : null,
      };

      const erpRespID = await submitExpenseToERP(erpConfig.vendor, cfg, expenseData);
      if (erpRespID) {
        db.prepare("UPDATE expenses SET erp_resp_id = ? WHERE id = ?").run(erpRespID, req.params.id);
      }
    } catch (err) {
      console.error(`[ERP] Submit expense failed for ${row.code}:`, err.message);
      return fail(res, `ERP 提交失败: ${err.message}`);
    }
  }

  // Step 2: Mark as submitted
  db.prepare("UPDATE expenses SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '提交成功');
});

app.post('/api/v1/finance/expenses/:id/revoke', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (!['submitted', 'approved_1', 'approved_2'].includes(row.status)) return fail(res, '当前状态不可撤回');
  db.prepare("UPDATE expenses SET status='draft', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '已撤回');
});

app.post('/api/v1/finance/expenses/:id/resubmit', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (row.status !== 'rejected') return fail(res, '仅驳回状态可重提交');
  db.prepare("UPDATE expenses SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  // Reset previous rejections
  db.prepare("UPDATE expense_approvals SET status='pending', comment='', approved_at='' WHERE expense_id=? AND status='rejected'").run(req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '已重新提交');
});

// -- 审批记录 --
app.get('/api/v1/finance/expenses/:id/approvals', (req, res) => {
  const list = db.prepare('SELECT * FROM expense_approvals WHERE expense_id = ? ORDER BY created_at').all(req.params.id);
  success(res, list);
});

app.post('/api/v1/finance/expenses/:id/approvals', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  const { node, approver_id, approver_name } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO expense_approvals (id, expense_id, node, approver_id, approver_name, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, node || 'level_1', approver_id || '', approver_name || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM expense_approvals WHERE id = ?').get(id), '审批记录已创建');
});

// -- 审批操作 --
app.post('/api/v1/finance/expenses/:id/approve', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  const { comment } = req.body;
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  // Find pending approval for current user
  const approval = db.prepare("SELECT * FROM expense_approvals WHERE expense_id=? AND approver_id=? AND status='pending' ORDER BY created_at LIMIT 1")
    .get(req.params.id, req.user.id);
  let nextStatus = row.status;
  if (row.status === 'submitted') nextStatus = 'approved_1';
  else if (row.status === 'approved_1') nextStatus = 'approved_2';
  else if (row.status === 'approved_2') nextStatus = 'approved';
  if (approval) {
    db.prepare("UPDATE expense_approvals SET status='approved', comment=?, approved_at=? WHERE id=?")
      .run(comment || '', now, approval.id);
  } else {
    // Auto-create approval record
    const aid = uuidv4();
    db.prepare('INSERT INTO expense_approvals (id, expense_id, node, approver_id, approver_name, status, comment, approved_at, tenant_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(aid, req.params.id, 'level_1', req.user.id, '', 'approved', comment || '', now, req.user.tenant_id);
  }
  db.prepare('UPDATE expenses SET status=?, updated_at=? WHERE id=?').run(nextStatus, now, req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '审批通过');
});

app.post('/api/v1/finance/expenses/:id/reject', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  if (!['submitted', 'approved_1', 'approved_2'].includes(row.status)) return fail(res, '当前状态不可驳回');
  const { comment } = req.body;
  if (!comment) return fail(res, '驳回必须填写意见');
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const approval = db.prepare("SELECT * FROM expense_approvals WHERE expense_id=? AND approver_id=? AND status='pending' ORDER BY created_at LIMIT 1")
    .get(req.params.id, req.user.id);
  if (approval) {
    db.prepare("UPDATE expense_approvals SET status='rejected', comment=?, approved_at=? WHERE id=?")
      .run(comment, now, approval.id);
  } else {
    const aid = uuidv4();
    db.prepare('INSERT INTO expense_approvals (id, expense_id, node, approver_id, approver_name, status, comment, approved_at, tenant_id) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(aid, req.params.id, 'level_1', req.user.id, '', 'rejected', comment, now, req.user.tenant_id);
  }
  db.prepare('UPDATE expenses SET status=?, updated_at=? WHERE id=?').run('rejected', now, req.params.id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id), '已驳回');
});

// -- 审批列表 --
app.get('/api/v1/finance/approvals', (req, res) => {
  const { status } = req.query;
  let where = 'WHERE e.tenant_id = ?';
  const params = [req.user.tenant_id];
  if (status) { where += ' AND e.status = ?'; params.push(status); }
  where += ' AND e.status IN (\'submitted\',\'approved_1\',\'approved_2\')';
  const result = listQuery(
    `SELECT e.* FROM expenses e ${where} ORDER BY e.created_at DESC`,
    `SELECT COUNT(*) as total FROM expenses e ${where}`,
    params, req
  );
  success(res, result);
});

// -- 发票上传 --
app.post('/api/v1/finance/expenses/:id/invoices', (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '报销单不存在', 404);
  const id = uuidv4();
  const { file_name, file_path, invoice_no, invoice_amount } = req.body;
  db.prepare('INSERT INTO expense_invoices (id, expense_id, file_name, file_path, invoice_no, invoice_amount, tenant_id) VALUES (?,?,?,?,?,?,?)')
    .run(id, req.params.id, file_name || '', file_path || '', invoice_no || '', invoice_amount || 0, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM expense_invoices WHERE expense_id = ?').all(req.params.id), '发票上传成功');
});

app.get('/api/v1/finance/expenses/:id/invoices', (req, res) => {
  const list = db.prepare('SELECT * FROM expense_invoices WHERE expense_id = ?').all(req.params.id);
  success(res, list);
});

// -- 成本管理 --
app.get('/api/v1/finance/costs', (req, res) => {
  const { project_id } = req.query;
  let where = 'WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (project_id) { where += ' AND project_id = ?'; params.push(project_id); }
  const result = listQuery(
    `SELECT * FROM costs ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as total FROM costs ${where}`,
    params, req
  );
  success(res, result);
});

app.get('/api/v1/finance/costs/summary', (req, res) => {
  const { project_id, dimension, start_date, end_date } = req.query;
  let where = 'WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (project_id) { where += ' AND project_id = ?'; params.push(project_id); }
  if (start_date) { where += ' AND date >= ?'; params.push(start_date); }
  if (end_date) { where += ' AND date <= ?'; params.push(end_date); }
  const summary = db.prepare(`SELECT COALESCE(${dimension === 'project_id' ? 'project_id' : 'category'}, '未分类') as label, SUM(amount) as total FROM costs ${where} GROUP BY label`).all(...params);
  const grandTotal = summary.reduce((s, r) => s + r.total, 0);
  success(res, { categories: summary, grand_total: grandTotal });
});

app.post('/api/v1/finance/costs/aggregate', (req, res) => {
  const { source_type, source_ids, dimension, period } = req.body;
  // Batch cost aggregation: insert cost records for given sources
  const ids = source_ids || [];
  let count = 0;
  ids.forEach(sid => {
    const id = uuidv4();
    db.prepare('INSERT INTO costs (id, project_id, category, amount, description, tenant_id, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(id, sid, source_type || 'expense', 0, dimension || '', req.user.tenant_id);
    count++;
  });
  success(res, { aggregated: true, count, message: `已归集 ${count} 条成本记录` });
});

// -- 收入管理 --
app.get('/api/v1/finance/revenues', (req, res) => {
  const { contract_id } = req.query;
  let where = 'WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (contract_id) { where += ' AND contract_id = ?'; params.push(contract_id); }
  const result = listQuery(
    `SELECT * FROM revenues ${where} ORDER BY date DESC`,
    `SELECT COUNT(*) as total FROM revenues ${where}`,
    params, req
  );
  success(res, result);
});

app.post('/api/v1/finance/revenues', (req, res) => {
  const { project_id, contract_id, amount, type, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO revenues (id, project_id, contract_id, amount, type, date, description, tenant_id) VALUES (?, ?, ?, ?, ?, datetime(\'now\'), ?, ?)')
    .run(id, project_id || '', contract_id || '', amount || 0, type || 'contract', description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM revenues WHERE id = ?').get(id), '创建成功');
});

// -- 凭证管理 --
app.get('/api/v1/finance/vouchers', (req, res) => {
  const { period, status } = req.query;
  let where = 'WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (period) { where += ' AND code LIKE ?'; params.push(`VCH-${period}%`); }
  if (status) { where += ' AND status = ?'; params.push(status); }
  const result = listQuery(
    `SELECT * FROM vouchers ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as total FROM vouchers ${where}`,
    params, req
  );
  result.list.forEach(v => { try { v.entries = JSON.parse(v.entries || '[]'); } catch { v.entries = []; } });
  success(res, result);
});

app.post('/api/v1/finance/vouchers/generate', (req, res) => {
  const { period, source_type } = req.body;
  const code = `VCH-${period || Date.now()}`;
  const id = uuidv4();
  const entries = [
    { account_code: '1001', account_name: '库存现金', dr_cr: 'debit', amount: 0, summary: source_type || '自动生成' },
    { account_code: '6001', account_name: '主营业务收入', dr_cr: 'credit', amount: 0, summary: source_type || '自动生成' },
  ];
  db.prepare('INSERT INTO vouchers (id, code, type, entries, tenant_id, created_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
    .run(id, code, 'auto', JSON.stringify(entries), req.user.tenant_id);
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);
  v.entries = entries;
  success(res, [v], '生成成功');
});

app.get('/api/v1/finance/vouchers/:id', (req, res) => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(req.params.id);
  if (!v) return fail(res, '凭证不存在', 404);
  try { v.entries = JSON.parse(v.entries || '[]'); } catch { v.entries = []; }
  success(res, v);
});

app.post('/api/v1/finance/vouchers/:id/push', async (req, res) => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(req.params.id);
  if (!v) return fail(res, '凭证不存在', 404);

  // Step 1: Push to ERP if configured
  const erpConfig = db.prepare("SELECT * FROM erp_configs WHERE tenant_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1").get(req.user.tenant_id);
  if (erpConfig) {
    try {
      const cfg = JSON.parse(erpConfig.config || '{}');
      let entries = [];
      try { entries = JSON.parse(v.entries || '[]'); } catch {}

      const voucherData = {
        code: v.code || '',
        period: v.period || '',
        voucher_date: new Date().toISOString().slice(0, 10),
        total_debit: v.total_debit || 0,
        total_credit: v.total_credit || 0,
        entries: entries.map(e => ({
          account_code: e.account_code || '',
          account_name: e.account_name || '',
          dr_cr: e.dr_cr || 'debit',
          amount: e.amount || 0,
          summary: e.summary || '',
        })),
      };

      await pushVoucherToERP(erpConfig.vendor, cfg, voucherData);
    } catch (err) {
      console.error(`[ERP] Push voucher failed for ${v.code}:`, err.message);
      return fail(res, `ERP 凭证推送失败: ${err.message}`);
    }
  }

  // Step 2: Mark as pushed
  db.prepare("UPDATE vouchers SET erp_status='pushed', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '推送ERP成功');
});

// -- 付款管理 --
app.get('/api/v1/finance/payments', (req, res) => {
  const { contract_id } = req.query;
  let where = 'WHERE tenant_id = ?';
  const params = [req.user.tenant_id];
  if (contract_id) { where += ' AND voucher_id = ?'; params.push(contract_id); }
  const result = listQuery(
    `SELECT * FROM payments ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as total FROM payments ${where}`,
    params, req
  );
  success(res, result);
});

app.post('/api/v1/finance/payments', (req, res) => {
  const { voucher_id, contract_id, amount, payee, method, payment_date, status } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO payments (id, voucher_id, amount, payee, method, status, paid_date, tenant_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime(\'now\'))')
    .run(id, voucher_id || contract_id || '', amount || 0, payee || '', method || 'bank', status || 'pending', payment_date || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM payments WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/finance/payments/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM payments WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '付款记录不存在', 404);
  success(res, row);
});

app.put('/api/v1/finance/payments/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM payments WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '付款记录不存在', 404);
  const { amount, payee, method, payment_date, status } = req.body;
  db.prepare(`UPDATE payments SET
    amount=?, payee=?, method=?, paid_date=?, status=?, updated_at=datetime('now')
    WHERE id=?`)
    .run(amount ?? row.amount, payee ?? row.payee, method ?? row.method,
      payment_date ?? row.paid_date, status ?? row.status, req.params.id);
  success(res, db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id), '更新成功');
});

app.delete('/api/v1/finance/payments/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM payments WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '付款记录不存在', 404);
  db.prepare('DELETE FROM payments WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// ==================== OTC 回款管理 API (finance_ar) ====================

// -- 账期模板 --
app.get('/api/v1/finance-ar/terms-templates', (req, res) => {
  const rows = db.prepare('SELECT * FROM payment_terms_templates WHERE tenant_id = ? AND is_active = 1 ORDER BY code').all(req.user.tenant_id);
  rows.forEach(r => { try { r.installments = JSON.parse(r.installments); } catch { r.installments = []; } });
  success(res, rows);
});

app.post('/api/v1/finance-ar/terms-templates', (req, res) => {
  const { code, name, type, installments, description, is_active } = req.body;
  if (!code || !name || !type || !installments) return fail(res, 400, 'code/name/type/installments 必填');
  if (!['one_shot', 'installment', 'milestone_linked', 'custom'].includes(type)) return fail(res, 400, 'type 取值: one_shot/installment/milestone_linked/custom');

  const existing = db.prepare('SELECT id FROM payment_terms_templates WHERE code = ? AND tenant_id = ?').get(code, req.user.tenant_id);
  if (existing) {
    db.prepare(`UPDATE payment_terms_templates SET name = ?, type = ?, installments = ?, description = ?, is_active = COALESCE(?, is_active), updated_at = datetime('now') WHERE id = ?`)
      .run(name, type, JSON.stringify(installments), description || '', is_active !== undefined ? is_active : null, existing.id);
    return success(res, db.prepare('SELECT * FROM payment_terms_templates WHERE id = ?').get(existing.id), '更新成功');
  }

  const id = uuidv4();
  db.prepare(`INSERT INTO payment_terms_templates (id, code, name, type, installments, description, is_active, is_system, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`)
    .run(id, code, name, type, JSON.stringify(installments), description || '', is_active !== undefined ? is_active : 1, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM payment_terms_templates WHERE id = ?').get(id), '创建成功');
});

// -- 回款计划 --
app.get('/api/v1/finance-ar/payment-plans', (req, res) => {
  const result = listQuery(
    'SELECT p.*, c.name as customer_name FROM payment_plans p LEFT JOIN customers c ON p.customer_id = c.id WHERE p.tenant_id = ? ORDER BY p.created_at DESC',
    'SELECT COUNT(*) as total FROM payment_plans WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.get('/api/v1/finance-ar/payment-plans/:id', (req, res) => {
  const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(req.params.id);
  if (!plan) return fail(res, 404, '计划不存在');
  const items = db.prepare('SELECT * FROM payment_plan_items WHERE plan_id = ? ORDER BY sequence_num').all(plan.id);
  success(res, { ...plan, items });
});

// 从合同自动生成回款计划（核心功能）
app.post('/api/v1/finance-ar/payment-plans/from-contract/:contractId', (req, res) => {
  const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(req.params.contractId);
  if (!contract) return fail(res, 404, '合同不存在');

  const { terms_template_code = '30-30-40', start_date = new Date().toISOString().slice(0, 10) } = req.body;

  const existingPlan = db.prepare("SELECT id FROM payment_plans WHERE source_id = ? AND source_type = 'contract' AND status = 'active'").get(req.params.contractId);
  if (existingPlan) return fail(res, 409, '该合同已存在活跃回款计划');

  const template = db.prepare('SELECT * FROM payment_terms_templates WHERE code = ?').get(terms_template_code);
  if (!template) return fail(res, 404, '账期模板不存在');

  let terms;
  try { terms = JSON.parse(template.installments); } catch { return fail(res, 500, '模板数据格式错误'); }
  if (!terms.length) return fail(res, 400, '模板无分期定义');

  const totalAmount = contract.amount || 0;
  const planId = uuidv4();
  const planCode = `PP-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

  db.prepare(`INSERT INTO payment_plans (id, code, name, source_type, source_id, customer_id, total_amount, terms_template_code, installment_count, status, start_date, owner_id, tenant_id) VALUES (?, ?, ?, 'contract', ?, ?, ?, ?, ?, 'active', ?, ?, ?)`)
    .run(planId, planCode, `${contract.name || '合同'}回款计划`, req.params.contractId, contract.customer_id || '', totalAmount, terms_template_code, terms.length, start_date, req.user.id, req.user.tenant_id);

  const items = [];
  let cumulativeDays = 0;
  terms.forEach((term, idx) => {
    let ratio = term.ratio || 0;
    let itemAmount = Math.round(totalAmount * ratio * 100) / 100;
    cumulativeDays += term.offset_days || 0;

    const dueDate = new Date(start_date);
    dueDate.setDate(dueDate.getDate() + cumulativeDays);

    // Last period absorbs rounding difference
    if (idx === terms.length - 1) {
      const sumSoFar = items.reduce((s, it) => s + it.amount, 0);
      itemAmount = Math.round((totalAmount - sumSoFar) * 100) / 100;
    }

    const itemId = uuidv4();
    db.prepare(`INSERT INTO payment_plan_items (id, plan_id, sequence_num, name, amount, due_date, trigger_type, status, tenant_id) VALUES (?, ?, ?, ?, ?, ?, 'date', 'pending', ?)`)
      .run(itemId, planId, idx + 1, term.name || `第${idx + 1}期`, itemAmount, dueDate.toISOString().slice(0, 10), req.user.tenant_id);

    items.push({
      id: itemId, sequence: idx + 1, name: term.name || `第${idx + 1}期`,
      amount: itemAmount, due_date: dueDate.toISOString().slice(0, 10), status: 'pending'
    });
  });

  success(res, { plan_id: planId, items, total: totalAmount }, '回款计划生成成功');
});

app.post('/api/v1/finance-ar/payment-plans/:id/cancel', (req, res) => {
  const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(req.params.id);
  if (!plan) return fail(res, 404, '计划不存在');
  if (plan.status !== 'active') return fail(res, 409, '只有活跃状态可作废');

  db.prepare("UPDATE payment_plans SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  db.prepare("UPDATE payment_plan_items SET status = 'cancelled', updated_at = datetime('now') WHERE plan_id = ? AND status IN ('pending','partial','overdue')").run(req.params.id);
  success(res, null, '计划已作废');
});

// 手动创建回款计划（无合同关联）
app.post('/api/v1/finance-ar/payment-plans', (req, res) => {
  const { source_type, source_id, terms_template_code, start_date, owner_id, remark, name: planName } = req.body;
  if (!source_type || !source_id || !start_date) return fail(res, 400, 'source_type/source_id/start_date 必填');
  if (!['contract', 'order', 'manual'].includes(source_type)) return fail(res, 400, 'source_type 取值: contract/order/manual');

  const owner = owner_id || req.user.id;
  const templateCode = terms_template_code || '30-30-40';
  const template = db.prepare('SELECT * FROM payment_terms_templates WHERE code = ?').get(templateCode);
  if (!template) return fail(res, 404, '账期模板不存在');

  let terms;
  try { terms = JSON.parse(template.installments); } catch { return fail(res, 500, '模板数据格式错误'); }
  if (!terms.length) return fail(res, 400, '模板无分期定义');

  // 从来源获取金额
  let totalAmount = 0;
  let customerId = '';
  if (source_type === 'contract') {
    const contract = db.prepare('SELECT * FROM contracts WHERE id = ?').get(source_id);
    if (!contract) return fail(res, 404, '合同不存在');
    totalAmount = contract.amount || 0;
    customerId = contract.customer_id || '';
  } else if (source_type === 'order') {
    // 从 sales_orders 获取金额
    const order = db.prepare('SELECT * FROM sales_orders WHERE id = ?').get(source_id);
    if (!order) return fail(res, 404, '订单不存在');
    totalAmount = order.total_amount || 0;
    customerId = order.customer_id || '';
  } else {
    // manual: 从请求体取金额
    totalAmount = req.body.total_amount || 0;
    customerId = req.body.customer_id || '';
  }

  if (totalAmount <= 0) return fail(res, 400, '金额必须大于 0');

  const planId = uuidv4();
  const planCode = `PP-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

  db.prepare(`INSERT INTO payment_plans (id, code, name, source_type, source_id, customer_id, total_amount, terms_template_code, installment_count, status, start_date, owner_id, remark, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`)
    .run(planId, planCode, planName || '回款计划', source_type, source_id, customerId, totalAmount, templateCode, terms.length, start_date, owner, remark || '', req.user.tenant_id);

  const items = [];
  const startDate = new Date(start_date);
  terms.forEach((term, idx) => {
    const itemId = uuidv4();
    const itemAmount = term.amount || Math.round(totalAmount * (term.ratio || 0) * 100) / 100;
    const dueDate = new Date(startDate);
    dueDate.setDate(dueDate.getDate() + (term.days || 0));
    db.prepare(`INSERT INTO payment_plan_items (id, plan_id, sequence_num, name, amount, due_date, status, tenant_id) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`)
      .run(itemId, planId, idx + 1, term.name || `第${idx + 1}期`, itemAmount, dueDate.toISOString().slice(0, 10), req.user.tenant_id);
    items.push({ id: itemId, sequence_num: idx + 1, name: term.name || `第${idx + 1}期`, amount: itemAmount, due_date: dueDate.toISOString().slice(0, 10), status: 'pending' });
  });

  success(res, { plan_id: planId, plan_code: planCode, items, total: totalAmount }, '回款计划创建成功');
});

// 独立查询计划项
app.get('/api/v1/finance-ar/payment-plans/:id/items', (req, res) => {
  const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(req.params.id);
  if (!plan) return fail(res, 404, '计划不存在');

  let query = 'SELECT * FROM payment_plan_items WHERE plan_id = ?';
  const params = [req.params.id];
  if (req.query.status) {
    query += ' AND status = ?';
    params.push(req.query.status);
  }
  query += ' ORDER BY sequence_num ASC';
  const items = db.prepare(query).all(...params);
  success(res, items);
});

// 验收触发刷新 plan_item due_date
app.post('/api/v1/finance-ar/payment-plans/items/:itemId/refresh-from-trigger', (req, res) => {
  const item = db.prepare('SELECT pi.*, pp.status as plan_status FROM payment_plan_items pi JOIN payment_plans pp ON pi.plan_id = pp.id WHERE pi.id = ?').get(req.params.itemId);
  if (!item) return fail(res, 404, '计划项不存在');
  if (item.plan_status !== 'active') return fail(res, 409, '计划非活跃状态不可刷新');
  if (!['pending', 'partial'].includes(item.status)) return fail(res, 409, '仅待回款/部分回款可刷新');

  const { trigger_type, trigger_ref_id } = req.body;
  if (!trigger_type || !trigger_ref_id) return fail(res, 400, 'trigger_type/trigger_ref_id 必填');
  if (!['milestone', 'delivery', 'acceptance'].includes(trigger_type)) return fail(res, 400, 'trigger_type 取值: milestone/delivery/acceptance');

  // 计算新 due_date = 触发日期 + 30 天（默认缓冲期）
  const newDueDate = new Date();
  newDueDate.setDate(newDueDate.getDate() + 30);
  const newDueDateStr = newDueDate.toISOString().slice(0, 10);

  db.prepare(`UPDATE payment_plan_items SET due_date = ?, trigger_type = ?, trigger_ref_id = ?, trigger_time = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .run(newDueDateStr, trigger_type, trigger_ref_id, req.params.itemId);

  success(res, {
    item_id: req.params.itemId,
    old_due_date: item.due_date,
    new_due_date: newDueDateStr,
    trigger_type,
    trigger_ref_id,
  }, 'due_date 已刷新');
});

// 计划状态管理
app.put('/api/v1/finance-ar/payment-plans/:id/status', (req, res) => {
  const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(req.params.id);
  if (!plan) return fail(res, 404, '计划不存在');

  const { status } = req.body;
  if (!status) return fail(res, 400, 'status 必填');
  if (!['active', 'paused', 'closed', 'cancelled'].includes(status)) return fail(res, 400, 'status 取值: active/paused/closed/cancelled');

  // 状态流转规则
  const allowedTransitions = {
    active: ['paused', 'closed', 'cancelled'],
    paused: ['active', 'closed', 'cancelled'],
    closed: [],
    cancelled: [],
  };

  if (!allowedTransitions[plan.status]?.includes(status)) {
    return fail(res, 409, `不允许从 ${plan.status} 流转到 ${status}`);
  }

  db.prepare(`UPDATE payment_plans SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, req.params.id);
  if (status === 'cancelled' || status === 'closed') {
    db.prepare(`UPDATE payment_plan_items SET status = 'cancelled', updated_at = datetime('now') WHERE plan_id = ? AND status IN ('pending','partial','overdue')`).run(req.params.id);
  }

  success(res, { ...plan, status }, '状态已更新');
});

// -- 回款记录 --
app.get('/api/v1/finance-ar/payment-records', (req, res) => {
  const result = listQuery(
    `SELECT r.*, c.name as customer_name, ct.code as contract_code, ct.name as contract_name
     FROM payment_records r
     LEFT JOIN customers c ON r.customer_id = c.id
     LEFT JOIN contracts ct ON r.contract_id = ct.id
     WHERE r.tenant_id = ? ORDER BY r.received_at DESC`,
    'SELECT COUNT(*) as total FROM payment_records WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.get('/api/v1/finance-ar/payment-records/unmatched', (req, res) => {
  const rows = db.prepare(
    `SELECT r.*, c.name as customer_name, ct.code as contract_code
     FROM payment_records r
     LEFT JOIN customers c ON r.customer_id = c.id
     LEFT JOIN contracts ct ON r.contract_id = ct.id
     WHERE r.tenant_id = ? AND r.status IN ('pending_match','partial')
     ORDER BY r.received_at DESC`
  ).all(req.user.tenant_id);
  success(res, rows);
});

app.get('/api/v1/finance-ar/payment-records/:id', (req, res) => {
  const record = db.prepare('SELECT * FROM payment_records WHERE id = ?').get(req.params.id);
  if (!record) return fail(res, 404, '回款记录不存在');
  const matches = db.prepare('SELECT * FROM payment_matches WHERE record_id = ?').all(record.id);
  success(res, { ...record, matches });
});

app.post('/api/v1/finance-ar/payment-records', (req, res) => {
  const { contract_id, plan_item_id, customer_id, amount, payment_date, payment_method, bank_account, payer, remark } = req.body;
  if (!contract_id || !amount) return fail(res, 400, '合同和金额必填');

  const id = uuidv4();
  const code = `PR-${new Date().toISOString().slice(0, 7).replace('-', '')}-${Date.now().toString(36).slice(-4).toUpperCase()}`;

  db.prepare(`INSERT INTO payment_records (id, code, contract_id, plan_item_id, customer_id, amount, payment_date, payment_method, bank_account, payer, unmatched_amount, source, status, created_by, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', 'pending_match', ?, ?)`)
    .run(id, code, contract_id, plan_item_id || '', customer_id || '', amount, payment_date || new Date().toISOString().slice(0, 10),
      payment_method || 'bank_transfer', bank_account || '', payer || '', amount, req.user.id, req.user.tenant_id);

  success(res, db.prepare('SELECT * FROM payment_records WHERE id = ?').get(id), '录入成功');
});

app.post('/api/v1/finance-ar/payment-records/:id/reverse', (req, res) => {
  const record = db.prepare('SELECT * FROM payment_records WHERE id = ?').get(req.params.id);
  if (!record) return fail(res, 404, '回款记录不存在');
  if (record.status === 'reversed') return fail(res, 409, '已作废');

  db.prepare("UPDATE payment_records SET status = 'reversed', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  success(res, null, '已作废');
});

app.delete('/api/v1/finance-ar/payment-records/:id', (req, res) => {
  const record = db.prepare('SELECT * FROM payment_records WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!record) return fail(res, '回款记录不存在', 404);
  if (record.status !== 'reversed') return fail(res, '仅已作废的记录可删除', 409);
  db.prepare('DELETE FROM payment_records WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// 手动逾期扫描
app.post('/api/v1/finance-ar/scan-overdue', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const rules = db.prepare('SELECT * FROM payment_overdue_rules WHERE tenant_id = ? AND is_active = 1 ORDER BY severity').all(req.user.tenant_id);
  const overdueItems = [];

  // 扫描所有 pending 状态的计划项
  const pendingItems = db.prepare(`
    SELECT pi.*, pp.code as plan_code, pp.customer_id, pp.status as plan_status
    FROM payment_plan_items pi
    JOIN payment_plans pp ON pi.plan_id = pp.id
    WHERE pi.status = 'pending' AND pp.status = 'active' AND pp.tenant_id = ?
  `).all(req.user.tenant_id);

  pendingItems.forEach(item => {
    const daysOverdue = Math.floor((new Date(today).getTime() - new Date(item.due_date).getTime()) / 86400000);
    if (daysOverdue <= 0) return;

    // 匹配逾期规则
    let matchedRule = null;
    for (const rule of rules) {
      try { rule.pre_due_days = JSON.parse(rule.pre_due_days); } catch { rule.pre_due_days = []; }
      const maxDays = Math.max(...(rule.pre_due_days || [0]));
      if (daysOverdue >= maxDays) matchedRule = rule;
    }

    if (matchedRule && item.status === 'pending') {
      db.prepare("UPDATE payment_plan_items SET status = 'overdue', updated_at = datetime('now') WHERE id = ?").run(item.id);
      overdueItems.push({
        plan_item_id: item.id,
        plan_code: item.plan_code,
        amount: item.amount,
        due_date: item.due_date,
        days_overdue: daysOverdue,
        rule_level: matchedRule.level,
      });
    }
  });

  // 自动标记坏账（超过 bad_debt.threshold 天）
  const badDebtConfig = db.prepare("SELECT config_value FROM tenant_config WHERE tenant_id = ? AND config_key = 'otc.bad_debt.threshold'").get(req.user.tenant_id);
  const badDebtDays = parseInt(badDebtConfig?.config_value) || 180;
  const badDebtCutoff = new Date(Date.now() - badDebtDays * 86400000).toISOString().slice(0, 10);

  const badDebtUpdated = db.prepare("UPDATE payment_plan_items SET status = 'bad_debt', updated_at = datetime('now') WHERE status = 'overdue' AND due_date < ? AND plan_id IN (SELECT id FROM payment_plans WHERE tenant_id = ?)")
    .run(badDebtCutoff, req.user.tenant_id);

  success(res, {
    scanned_at: today,
    total_pending: pendingItems.length,
    overdue_count: overdueItems.length,
    bad_debt_count: badDebtUpdated.changes || 0,
    overdue_items: overdueItems,
  });
});

// -- 回款核销 --
app.get('/api/v1/finance-ar/payment-matches', (req, res) => {
  const result = listQuery(
    `SELECT m.*, r.code as record_code, r.amount as record_amount
     FROM payment_matches m
     LEFT JOIN payment_records r ON m.record_id = r.id
     WHERE m.tenant_id = ? ORDER BY m.matched_at DESC`,
    'SELECT COUNT(*) as total FROM payment_matches WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

// 手动核销（核心工作台动作）
app.post('/api/v1/finance-ar/payment-matches', (req, res) => {
  const { record_id, items, remark } = req.body;
  if (!record_id || !items || !items.length) return fail(res, 400, '回款记录和核销项必填');

  const record = db.prepare('SELECT * FROM payment_records WHERE id = ?').get(record_id);
  if (!record) return fail(res, 404, '回款记录不存在');
  if (record.status === 'reversed') return fail(res, 409, '已作废的回款不可核销');

  const unmatchedAmount = record.amount - (record.matched_amount || 0);
  const totalMatchAmount = items.reduce((s, it) => s + (it.amount || 0), 0);

  if (totalMatchAmount > unmatchedAmount + 0.01) {
    return fail(res, 422, `核销金额(${totalMatchAmount})超过未核销金额(${unmatchedAmount})`);
  }

  const matchIds = [];
  for (const item of items) {
    const { target_type, target_id, amount: matchAmount } = item;
    if (!target_type || !target_id || !matchAmount) continue;

    // Check duplicate
    const dup = db.prepare('SELECT id FROM payment_matches WHERE record_id = ? AND target_type = ? AND target_id = ?').get(record_id, target_type, target_id);
    if (dup) return fail(res, 409, `目标 ${target_type}:${target_id} 已被核销`);

    const matchId = uuidv4();
    db.prepare(`INSERT INTO payment_matches (id, record_id, target_type, target_id, amount, match_type, matched_by, remark, tenant_id) VALUES (?, ?, ?, ?, ?, 'manual', ?, ?, ?)`)
      .run(matchId, record_id, target_type, target_id, matchAmount, req.user.id, remark || '', req.user.tenant_id);
    matchIds.push(matchId);

    // Update plan_item received_amount
    if (target_type === 'plan_item') {
      db.prepare('UPDATE payment_plan_items SET received_amount = received_amount + ?, updated_at = datetime(\'now\') WHERE id = ?')
        .run(matchAmount, target_id);
      const item = db.prepare('SELECT * FROM payment_plan_items WHERE id = ?').get(target_id);
      if (item) {
        const newStatus = item.received_amount + matchAmount >= item.amount ? 'received' : 'partial';
        db.prepare('UPDATE payment_plan_items SET status = ?, updated_at = datetime(\'now\') WHERE id = ?')
          .run(newStatus, target_id);
      }
    }
  }

  // Update record matched_amount
  const newMatched = record.matched_amount + totalMatchAmount;
  const newStatus = newMatched >= record.amount ? 'matched' : 'partial';
  db.prepare('UPDATE payment_records SET matched_amount = ?, unmatched_amount = ?, status = ?, updated_at = datetime(\'now\') WHERE id = ?')
    .run(newMatched, record.amount - newMatched, newStatus, record_id);

  success(res, { match_ids: matchIds, matched_amount: totalMatchAmount }, '核销成功');
  // EventBus: 付款确认事件
  emitEvent(req.user.tenant_id, 'payment', record_id, 'payment.confirmed', {
    record_id, matched_amount: totalMatchAmount, contract_id: record.contract_id
  });
});

app.delete('/api/v1/finance-ar/payment-matches/:id', (req, res) => {
  const match = db.prepare('SELECT * FROM payment_matches WHERE id = ?').get(req.params.id);
  if (!match) return fail(res, 404, '核销记录不存在');

  // 24h window check
  const matchTime = new Date(match.matched_at).getTime();
  if (Date.now() - matchTime > 24 * 60 * 60 * 1000) {
    return fail(res, 409, '超过24小时不可撤销核销');
  }

  const record = db.prepare('SELECT * FROM payment_records WHERE id = ?').get(match.record_id);

  // Reverse plan_item if applicable
  if (match.target_type === 'plan_item') {
    db.prepare('UPDATE payment_plan_items SET received_amount = MAX(0, received_amount - ?), updated_at = datetime(\'now\') WHERE id = ?')
      .run(match.amount, match.target_id);
    const item = db.prepare('SELECT * FROM payment_plan_items WHERE id = ?').get(match.target_id);
    if (item && item.received_amount - match.amount <= 0) {
      db.prepare("UPDATE payment_plan_items SET status = 'pending', updated_at = datetime('now') WHERE id = ?").run(match.target_id);
    }
  }

  // Update record
  if (record) {
    const newMatched = Math.max(0, record.matched_amount - match.amount);
    const newStatus = newMatched <= 0 ? 'pending_match' : 'partial';
    db.prepare('UPDATE payment_records SET matched_amount = ?, unmatched_amount = ?, status = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(newMatched, record.amount - newMatched, newStatus, match.record_id);
  }

  db.prepare('DELETE FROM payment_matches WHERE id = ?').run(req.params.id);
  success(res, null, '核销已撤销');
});

// -- 预警与逾期规则 --
app.get('/api/v1/finance-ar/overdue-rules', (req, res) => {
  const rows = db.prepare('SELECT * FROM payment_overdue_rules WHERE tenant_id = ? AND is_active = 1 ORDER BY priority DESC').all(req.user.tenant_id);
  rows.forEach(r => {
    try { r.pre_due_days = JSON.parse(r.pre_due_days); } catch { r.pre_due_days = [7, 3, 1]; }
    try { r.overdue_intervals = JSON.parse(r.overdue_intervals); } catch { r.overdue_intervals = [1, 7, 15, 30, 60]; }
    try { r.notify_channels = JSON.parse(r.notify_channels); } catch { r.notify_channels = ['in_app', 'email']; }
    try { r.notify_recipients = JSON.parse(r.notify_recipients); } catch { r.notify_recipients = ['owner', 'finance']; }
  });
  success(res, rows);
});

app.post('/api/v1/finance-ar/overdue-rules', (req, res) => {
  const { scope, scope_id, pre_due_days, overdue_intervals, notify_channels, notify_recipients } = req.body;
  const id = uuidv4();
  db.prepare(`INSERT INTO payment_overdue_rules (id, scope, scope_id, pre_due_days, overdue_intervals, notify_channels, notify_recipients, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, scope || 'global', scope_id || '', JSON.stringify(pre_due_days || [7, 3, 1]), JSON.stringify(overdue_intervals || [1, 7, 15, 30, 60]),
      JSON.stringify(notify_channels || ['in_app', 'email']), JSON.stringify(notify_recipients || ['owner', 'finance']), req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM payment_overdue_rules WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/finance-ar/overdue-rules/:id', (req, res) => {
  const { pre_due_days, overdue_intervals, notify_channels, notify_recipients, is_active } = req.body;
  const existing = db.prepare('SELECT * FROM payment_overdue_rules WHERE id = ?').get(req.params.id);
  if (!existing) return fail(res, 404, '规则不存在');

  db.prepare(`UPDATE payment_overdue_rules SET
    pre_due_days = COALESCE(?, pre_due_days),
    overdue_intervals = COALESCE(?, overdue_intervals),
    notify_channels = COALESCE(?, notify_channels),
    notify_recipients = COALESCE(?, notify_recipients),
    is_active = COALESCE(?, is_active),
    updated_at = datetime('now')
    WHERE id = ?`)
    .run(
      pre_due_days ? JSON.stringify(pre_due_days) : null,
      overdue_intervals ? JSON.stringify(overdue_intervals) : null,
      notify_channels ? JSON.stringify(notify_channels) : null,
      notify_recipients ? JSON.stringify(notify_recipients) : null,
      is_active !== undefined ? is_active : null,
      req.params.id
    );
  success(res, null, '更新成功');
});

// 临期/逾期预警列表
app.get('/api/v1/finance-ar/alerts/upcoming', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const preDueDays = 7; // from global rule

  const upcoming = db.prepare(
    `SELECT i.*, p.code as plan_code, p.name as plan_name, p.customer_id, c.name as customer_name
     FROM payment_plan_items i
     LEFT JOIN payment_plans p ON i.plan_id = p.id
     LEFT JOIN customers c ON p.customer_id = c.id
     WHERE i.tenant_id = ? AND i.status IN ('pending','partial')
       AND i.due_date >= ? AND i.due_date <= date(?, '+' || ? || ' days')
     ORDER BY i.due_date ASC`
  ).all(req.user.tenant_id, today, today, preDueDays);

  const overdue = db.prepare(
    `SELECT i.*, p.code as plan_code, p.name as plan_name, p.customer_id, c.name as customer_name
     FROM payment_plan_items i
     LEFT JOIN payment_plans p ON i.plan_id = p.id
     LEFT JOIN customers c ON p.customer_id = c.id
     WHERE i.tenant_id = ? AND i.status = 'overdue'
       AND i.due_date < ?
     ORDER BY i.due_date ASC`
  ).all(req.user.tenant_id, today);

  // Calculate overdue_days for overdue items
  overdue.forEach(o => {
    o.overdue_days = Math.floor((new Date(today) - new Date(o.due_date)) / (1000 * 60 * 60 * 24));
  });

  success(res, { upcoming, overdue, total: upcoming.length + overdue.length });
});

// -- 账龄分析 --
app.get('/api/v1/finance-ar/aging/by-customer', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const items = db.prepare(
    `SELECT i.*, p.customer_id, c.name as customer_name, p.code as plan_code
     FROM payment_plan_items i
     LEFT JOIN payment_plans p ON i.plan_id = p.id
     LEFT JOIN customers c ON p.customer_id = c.id
     WHERE i.tenant_id = ? AND i.status IN ('pending','partial','overdue') AND i.due_date < ?
     ORDER BY c.name, i.due_date`
  ).all(req.user.tenant_id, today);

  const byCustomer = {};
  items.forEach(item => {
    const daysOverdue = Math.floor((new Date(today) - new Date(item.due_date)) / (1000 * 60 * 60 * 24));
    const unpaid = item.amount - (item.received_amount || 0);
    let bucket = 'current';
    if (daysOverdue <= 0) bucket = 'current';
    else if (daysOverdue <= 30) bucket = '1_30';
    else if (daysOverdue <= 60) bucket = '31_60';
    else if (daysOverdue <= 90) bucket = '61_90';
    else if (daysOverdue <= 120) bucket = '91_120';
    else bucket = '120_plus';

    const key = item.customer_id || 'unknown';
    if (!byCustomer[key]) {
      byCustomer[key] = {
        customer_id: key,
        customer_name: item.customer_name || '未知客户',
        buckets: { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '91_120': 0, '120_plus': 0 },
        total_overdue: 0,
        items: []
      };
    }
    byCustomer[key].buckets[bucket] = Math.round((byCustomer[key].buckets[bucket] + unpaid) * 100) / 100;
    if (daysOverdue > 0) {
      byCustomer[key].total_overdue = Math.round((byCustomer[key].total_overdue + unpaid) * 100) / 100;
    }
    byCustomer[key].items.push({
      plan_item_id: item.id,
      plan_code: item.plan_code,
      amount: item.amount,
      unpaid,
      due_date: item.due_date,
      days_overdue: daysOverdue,
      bucket
    });
  });

  success(res, Object.values(byCustomer));
});

app.get('/api/v1/finance-ar/aging/by-bucket', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const items = db.prepare(
    `SELECT i.amount, i.received_amount, i.due_date
     FROM payment_plan_items i
     WHERE i.tenant_id = ? AND i.status IN ('pending','partial','overdue') AND i.due_date < ?`
  ).all(req.user.tenant_id, today);

  const summary = { current: 0, '1_30': 0, '31_60': 0, '61_90': 0, '91_120': 0, '120_plus': 0, grand_total: 0 };
  items.forEach(item => {
    const daysOverdue = Math.floor((new Date(today) - new Date(item.due_date)) / (1000 * 60 * 60 * 24));
    const unpaid = item.amount - (item.received_amount || 0);
    let bucket = 'current';
    if (daysOverdue <= 0) bucket = 'current';
    else if (daysOverdue <= 30) bucket = '1_30';
    else if (daysOverdue <= 60) bucket = '31_60';
    else if (daysOverdue <= 90) bucket = '61_90';
    else if (daysOverdue <= 120) bucket = '91_120';
    else bucket = '120_plus';
    summary[bucket] = Math.round((summary[bucket] + unpaid) * 100) / 100;
    summary.grand_total = Math.round((summary.grand_total + unpaid) * 100) / 100;
  });

  success(res, summary);
});

app.get('/api/v1/finance-ar/aging/snapshots', (req, res) => {
  const snapshots = db.prepare(
    `SELECT s.*, c.name as customer_name
     FROM payment_aging_snapshots s
     LEFT JOIN customers c ON s.customer_id = c.id
     WHERE s.tenant_id = ? ORDER BY s.snapshot_date DESC LIMIT 100`
  ).all(req.user.tenant_id);
  success(res, snapshots);
});

app.post('/api/v1/finance-ar/aging/snapshot-now', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const items = db.prepare(
    `SELECT i.amount, i.received_amount, i.due_date, p.customer_id
     FROM payment_plan_items i
     LEFT JOIN payment_plans p ON i.plan_id = p.id
     WHERE i.tenant_id = ? AND i.status IN ('pending','partial','overdue') AND i.due_date < ?`
  ).all(req.user.tenant_id, today);

  const byCustomer = {};
  items.forEach(item => {
    const custId = item.customer_id || 'unknown';
    if (!byCustomer[custId]) {
      byCustomer[custId] = {
        bucket_current: 0, bucket_1_30: 0, bucket_31_60: 0, bucket_61_90: 0, bucket_91_120: 0, bucket_120_plus: 0,
        total_overdue: 0, bad_debt_candidate_amount: 0, plan_item_count: 0
      };
    }
    const daysOverdue = Math.floor((new Date(today) - new Date(item.due_date)) / (1000 * 60 * 60 * 24));
    const unpaid = item.amount - (item.received_amount || 0);
    byCustomer[custId].plan_item_count++;

    if (daysOverdue <= 0) byCustomer[custId].bucket_current += unpaid;
    else if (daysOverdue <= 30) { byCustomer[custId].bucket_1_30 += unpaid; byCustomer[custId].total_overdue += unpaid; }
    else if (daysOverdue <= 60) { byCustomer[custId].bucket_31_60 += unpaid; byCustomer[custId].total_overdue += unpaid; }
    else if (daysOverdue <= 90) { byCustomer[custId].bucket_61_90 += unpaid; byCustomer[custId].total_overdue += unpaid; }
    else if (daysOverdue <= 120) { byCustomer[custId].bucket_91_120 += unpaid; byCustomer[custId].total_overdue += unpaid; }
    else {
      byCustomer[custId].bucket_120_plus += unpaid;
      byCustomer[custId].total_overdue += unpaid;
      byCustomer[custId].bad_debt_candidate_amount += unpaid;
    }
  });

  let count = 0;
  for (const [custId, data] of Object.entries(byCustomer)) {
    const id = uuidv4();
    db.prepare(`INSERT INTO payment_aging_snapshots (id, snapshot_date, customer_id, currency, bucket_current, bucket_1_30, bucket_31_60, bucket_61_90, bucket_91_120, bucket_120_plus, total_overdue, bad_debt_candidate_amount, plan_item_count, tenant_id)
      VALUES (?, ?, ?, 'CNY', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, today, custId,
        Math.round(data.bucket_current * 100) / 100,
        Math.round(data.bucket_1_30 * 100) / 100,
        Math.round(data.bucket_31_60 * 100) / 100,
        Math.round(data.bucket_61_90 * 100) / 100,
        Math.round(data.bucket_91_120 * 100) / 100,
        Math.round(data.bucket_120_plus * 100) / 100,
        Math.round(data.total_overdue * 100) / 100,
        Math.round(data.bad_debt_candidate_amount * 100) / 100,
        data.plan_item_count,
        req.user.tenant_id);
    count++;
  }

  success(res, { snapshot_date: today, customer_count: count }, `账龄快照已生成 (${count} 个客户)`);
});

// ==================== HR API ====================
app.get('/api/v1/hr/employees', (req, res) => {
  const result = listQuery(
    'SELECT * FROM employees WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM employees WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/hr/employees', (req, res) => {
  const { employee_no, name, department, position, hire_date } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO employees (id, employee_no, name, department, position, hire_date, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, employee_no || `EMP-${Date.now()}`, name, department || '', position || '', hire_date || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM employees WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/hr/employees/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM employees WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/hr/employees/:id', (req, res) => {
  const { name, department, position, hire_date, status } = req.body;
  db.prepare("UPDATE employees SET name=COALESCE(?,name), department=COALESCE(?,department), position=COALESCE(?,position), hire_date=COALESCE(?,hire_date), status=COALESCE(?,status), updated_at=datetime('now') WHERE id=?")
    .run(name, department, position, hire_date, status, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/hr/employees/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM employees WHERE id = ? AND tenant_id = ?').get(req.params.id, req.user.tenant_id);
  if (!row) return fail(res, '员工不存在', 404);
  db.prepare('DELETE FROM employees WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

// Rates (工时费率)
app.get('/api/v1/hr/employees/:id/rates', (req, res) => {
  const rates = db.prepare('SELECT * FROM rates WHERE employee_id = ? AND tenant_id = ? ORDER BY effective_from DESC').all(req.params.id, req.user.tenant_id);
  success(res, rates);
});

app.post('/api/v1/hr/rates', (req, res) => {
  const { employee_id, rate, effective_from, effective_to, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO rates (id, employee_id, rate, effective_from, effective_to, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, employee_id, rate || 0, effective_from || new Date().toISOString().slice(0, 10), effective_to || null, description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM rates WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/hr/organizations', (req, res) => {
  success(res, db.prepare('SELECT * FROM organizations WHERE tenant_id = ? ORDER BY sort_order').all(req.user.tenant_id));
});

app.post('/api/v1/hr/organizations', (req, res) => {
  const { name, parent_id } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO organizations (id, name, parent_id, tenant_id) VALUES (?, ?, ?, ?)')
    .run(id, name, parent_id || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM organizations WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/hr/organizations/:id', (req, res) => {
  const { name, parent_id } = req.body;
  db.prepare('UPDATE organizations SET name = COALESCE(?, name), parent_id = COALESCE(?, parent_id) WHERE id = ?')
    .run(name, parent_id, req.params.id);
  success(res, null, '更新成功');
});

// ==================== OA API ====================
// Announcements
app.get('/api/v1/oa/announcements', (req, res) => {
  const result = listQuery(
    'SELECT * FROM announcements WHERE tenant_id = ? ORDER BY is_top DESC, created_at DESC',
    'SELECT COUNT(*) as total FROM announcements WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/oa/announcements', (req, res) => {
  const { title, content, is_top } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO announcements (id, title, content, is_top, publisher_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, title, content || '', is_top ? 1 : 0, req.user.id, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM announcements WHERE id = ?').get(id), '发布成功');
});

app.get('/api/v1/oa/announcements/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM announcements WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/oa/announcements/:id', (req, res) => {
  const { title, content } = req.body;
  db.prepare("UPDATE announcements SET title=COALESCE(?,title), content=COALESCE(?,content), updated_at=datetime('now') WHERE id=?")
    .run(title, content, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/oa/announcements/:id/top', (req, res) => {
  const ann = db.prepare('SELECT is_top FROM announcements WHERE id = ?').get(req.params.id);
  db.prepare("UPDATE announcements SET is_top = ?, updated_at = datetime('now') WHERE id = ?").run(ann.is_top ? 0 : 1, req.params.id);
  success(res, null, '置顶状态切换成功');
});

app.delete('/api/v1/oa/announcements/:id', (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

app.get('/api/v1/oa/announcements/:id/readers', (req, res) => {
  success(res, db.prepare('SELECT * FROM announcement_readers WHERE announcement_id = ?').all(req.params.id));
});

// Attendance
app.get('/api/v1/oa/attendances', (req, res) => {
  const { date } = req.query;
  const sql = date
    ? 'SELECT * FROM attendances WHERE user_id = ? AND date = ? AND tenant_id = ? ORDER BY created_at DESC'
    : 'SELECT * FROM attendances WHERE user_id = ? AND tenant_id = ? ORDER BY date DESC';
  const params = date ? [req.user.id, date, req.user.tenant_id] : [req.user.id, req.user.tenant_id];
  success(res, db.prepare(sql).all(...params));
});

app.post('/api/v1/oa/attendances/check-in', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const existing = db.prepare('SELECT id FROM attendances WHERE user_id = ? AND date = ?').get(req.user.id, today);
  if (existing) return res.json({ code: 400, message: '今日已签到' });
  const id = uuidv4();
  db.prepare("INSERT INTO attendances (id, user_id, date, check_in_time, tenant_id) VALUES (?, ?, ?, datetime('now','localtime'), ?)")
    .run(id, req.user.id, today, req.user.tenant_id);
  success(res, null, '签到成功');
});

app.post('/api/v1/oa/attendances/check-out', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  db.prepare("UPDATE attendances SET check_out_time = datetime('now','localtime') WHERE user_id = ? AND date = ? AND check_out_time = ''")
    .run(req.user.id, today);
  success(res, null, '签退成功');
});

app.get('/api/v1/oa/attendances/report', (req, res) => {
  const result = db.prepare(`SELECT date, COUNT(*) as count FROM attendances WHERE user_id = ? AND tenant_id = ? GROUP BY date ORDER BY date DESC LIMIT 30`)
    .all(req.user.id, req.user.tenant_id);
  success(res, result);
});

// Leaves
app.get('/api/v1/oa/leaves', (req, res) => {
  success(res, db.prepare('SELECT * FROM leaves WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC').all(req.user.id, req.user.tenant_id));
});

app.post('/api/v1/oa/leaves', (req, res) => {
  const { type, start_date, end_date, days, reason } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO leaves (id, user_id, type, start_date, end_date, days, reason, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, type || 'annual', start_date, end_date, days || 0, reason || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM leaves WHERE id = ?').get(id), '提交成功');
});

app.get('/api/v1/oa/leaves/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM leaves WHERE id = ?').get(req.params.id));
});

app.get('/api/v1/oa/leaves/approvals', (req, res) => {
  success(res, db.prepare("SELECT * FROM leaves WHERE status='pending' AND tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/leaves/:id/approve', (req, res) => {
  db.prepare("UPDATE leaves SET status='approved', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/leaves/:id/reject', (req, res) => {
  db.prepare("UPDATE leaves SET status='rejected', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '已驳回');
});

// Overtime
app.get('/api/v1/oa/overtimes', (req, res) => {
  success(res, db.prepare('SELECT * FROM overtimes WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC').all(req.user.id, req.user.tenant_id));
});

app.post('/api/v1/oa/overtimes', (req, res) => {
  const { date, start_time, end_time, hours, reason } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO overtimes (id, user_id, date, start_time, end_time, hours, reason, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, date, start_time, end_time, hours || 0, reason || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM overtimes WHERE id = ?').get(id), '提交成功');
});

app.get('/api/v1/oa/overtimes/approvals', (req, res) => {
  success(res, db.prepare("SELECT * FROM overtimes WHERE status='pending' AND tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/overtimes/:id/approve', (req, res) => {
  db.prepare("UPDATE overtimes SET status='approved', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/overtimes/:id/reject', (req, res) => {
  db.prepare("UPDATE overtimes SET status='rejected', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '已驳回');
});

// Business Trips
app.get('/api/v1/oa/business-trips', (req, res) => {
  success(res, db.prepare('SELECT * FROM business_trips WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC').all(req.user.id, req.user.tenant_id));
});

app.post('/api/v1/oa/business-trips', (req, res) => {
  const { destination, purpose, start_date, end_date, estimated_cost } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO business_trips (id, user_id, destination, purpose, start_date, end_date, estimated_cost, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, req.user.id, destination, purpose || '', start_date, end_date, estimated_cost || 0, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM business_trips WHERE id = ?').get(id), '提交成功');
});

app.get('/api/v1/oa/business-trips/approvals', (req, res) => {
  success(res, db.prepare("SELECT * FROM business_trips WHERE status='pending' AND tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/business-trips/:id/approve', (req, res) => {
  db.prepare("UPDATE business_trips SET status='approved', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/business-trips/:id/reject', (req, res) => {
  db.prepare("UPDATE business_trips SET status='rejected', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '已驳回');
});

// Meeting Rooms
app.get('/api/v1/oa/meeting-rooms', (req, res) => {
  const rooms = db.prepare('SELECT * FROM meeting_rooms WHERE tenant_id = ?').all(req.user.tenant_id);
  success(res, { list: rooms, total: rooms.length });
});

app.post('/api/v1/oa/meeting-rooms', (req, res) => {
  const { name, capacity, location, equipment } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO meeting_rooms (id, name, capacity, location, equipment, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name, capacity || 10, location || '', equipment || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM meeting_rooms WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/oa/meeting-rooms/:id', (req, res) => {
  const { name, capacity, location, equipment, status } = req.body;
  db.prepare('UPDATE meeting_rooms SET name=COALESCE(?,name), capacity=COALESCE(?,capacity), location=COALESCE(?,location), equipment=COALESCE(?,equipment), status=COALESCE(?,status) WHERE id=?')
    .run(name, capacity, location, equipment, status, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/oa/meeting-rooms/:id', (req, res) => {
  db.prepare('DELETE FROM meeting_rooms WHERE id = ?').run(req.params.id);
  success(res, null, '删除成功');
});

app.get('/api/v1/oa/meeting-rooms/:id/bookings', (req, res) => {
  success(res, db.prepare('SELECT * FROM meeting_bookings WHERE room_id = ? ORDER BY date DESC, start_time DESC').all(req.params.id));
});

// Meeting Bookings
app.post('/api/v1/oa/meeting-bookings', (req, res) => {
  const { room_id, title, date, start_time, end_time, attendees } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO meeting_bookings (id, room_id, user_id, title, date, start_time, end_time, attendees, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, room_id, req.user.id, title, date, start_time, end_time, attendees || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM meeting_bookings WHERE id = ?').get(id), '预订成功');
});

app.put('/api/v1/oa/meeting-bookings/:id', (req, res) => {
  const { title, date, start_time, end_time, attendees } = req.body;
  db.prepare('UPDATE meeting_bookings SET title=COALESCE(?,title), date=COALESCE(?,date), start_time=COALESCE(?,start_time), end_time=COALESCE(?,end_time), attendees=COALESCE(?,attendees) WHERE id=?')
    .run(title, date, start_time, end_time, attendees, req.params.id);
  success(res, null, '更新成功');
});

app.delete('/api/v1/oa/meeting-bookings/:id', (req, res) => {
  db.prepare('DELETE FROM meeting_bookings WHERE id = ?').run(req.params.id);
  success(res, null, '取消成功');
});

app.get('/api/v1/oa/meeting-bookings/calendar', (req, res) => {
  const { date } = req.query;
  const sql = date
    ? 'SELECT mb.*, mr.name as room_name FROM meeting_bookings mb JOIN meeting_rooms mr ON mb.room_id = mr.id WHERE mb.date = ? AND mb.tenant_id = ?'
    : 'SELECT mb.*, mr.name as room_name FROM meeting_bookings mb JOIN meeting_rooms mr ON mb.room_id = mr.id WHERE mb.tenant_id = ?';
  const params = date ? [date, req.user.tenant_id] : [req.user.tenant_id];
  success(res, db.prepare(sql).all(...params));
});

app.post('/api/v1/oa/meeting-bookings/check-conflict', (req, res) => {
  const { room_id, date, start_time, end_time } = req.body;
  const conflicts = db.prepare(`SELECT * FROM meeting_bookings WHERE room_id = ? AND date = ? AND status = 'confirmed' AND ((start_time <= ? AND end_time > ?) OR (start_time < ? AND end_time >= ?) OR (start_time >= ? AND end_time <= ?))`)
    .all(room_id, date, start_time, start_time, end_time, end_time, start_time, end_time);
  success(res, { has_conflict: conflicts.length > 0, conflicts });
});

// Assets
app.get('/api/v1/oa/assets', (req, res) => {
  const result = listQuery(
    'SELECT * FROM assets WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM assets WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/oa/assets', (req, res) => {
  const { name, code, category, model, location, value, purchase_date } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO assets (id, code, name, category, model, location, value, purchase_date, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, code || `ASSET-${Date.now()}`, name, category || '', model || '', location || '', value || 0, purchase_date || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM assets WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/oa/assets/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM assets WHERE id = ?').get(req.params.id));
});

app.put('/api/v1/oa/assets/:id', (req, res) => {
  const { name, category, model, location, value } = req.body;
  db.prepare("UPDATE assets SET name=COALESCE(?,name), category=COALESCE(?,category), model=COALESCE(?,model), location=COALESCE(?,location), value=COALESCE(?,value), updated_at=datetime('now') WHERE id=?")
    .run(name, category, model, location, value, req.params.id);
  success(res, null, '更新成功');
});

app.put('/api/v1/oa/assets/:id/status', (req, res) => {
  const { status } = req.body;
  db.prepare("UPDATE assets SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, req.params.id);
  success(res, null, '状态更新成功');
});

app.post('/api/v1/oa/assets/:id/borrow', (req, res) => {
  const id = uuidv4();
  db.prepare('INSERT INTO asset_borrows (id, asset_id, user_id, tenant_id) VALUES (?, ?, ?, ?)').run(id, req.params.id, req.user.id, req.user.tenant_id);
  db.prepare("UPDATE assets SET status='borrowed', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '借用成功');
});

app.post('/api/v1/oa/assets/:id/return', (req, res) => {
  db.prepare("UPDATE asset_borrows SET actual_return_date=datetime('now'), status='returned' WHERE asset_id=? AND user_id=? AND status='borrowed'")
    .run(req.params.id, req.user.id);
  db.prepare("UPDATE assets SET status='idle', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '归还成功');
});

// Asset Inventories
app.get('/api/v1/oa/asset-inventories', (req, res) => {
  success(res, db.prepare('SELECT * FROM asset_inventories WHERE tenant_id = ? ORDER BY created_at DESC').all(req.user.tenant_id));
});

app.post('/api/v1/oa/asset-inventories', (req, res) => {
  const { name } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO asset_inventories (id, name, tenant_id) VALUES (?, ?, ?)').run(id, name, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM asset_inventories WHERE id = ?').get(id), '创建成功');
});

// Asset Borrows
app.get('/api/v1/oa/asset-borrows', (req, res) => {
  const rows = db.prepare(`
    SELECT ab.*, a.name as asset_name, a.code as asset_code
    FROM asset_borrows ab
    LEFT JOIN assets a ON ab.asset_id = a.id
    WHERE ab.tenant_id = ?
    ORDER BY ab.created_at DESC
  `).all(req.user.tenant_id);
  success(res, rows);
});

// Seals
app.get('/api/v1/oa/seals', (req, res) => {
  const seals = db.prepare('SELECT * FROM seals WHERE tenant_id = ?').all(req.user.tenant_id);
  success(res, { list: seals, total: seals.length });
});

app.post('/api/v1/oa/seals', (req, res) => {
  const { name, code, type, keeper_id } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO seals (id, name, code, type, keeper_id, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, name, code, type || 'official', keeper_id || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM seals WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/oa/seals/:id', (req, res) => {
  const { name, type, keeper_id } = req.body;
  db.prepare('UPDATE seals SET name=COALESCE(?,name), type=COALESCE(?,type), keeper_id=COALESCE(?,keeper_id) WHERE id=?')
    .run(name, type, keeper_id, req.params.id);
  success(res, null, '更新成功');
});

app.post('/api/v1/oa/seals/:id/borrow', (req, res) => {
  const { purpose, expected_return_date } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO seal_borrows (id, seal_id, user_id, purpose, expected_return_date, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, req.params.id, req.user.id, purpose || '', expected_return_date || '', req.user.tenant_id);
  db.prepare("UPDATE seals SET status='borrowed' WHERE id=?").run(req.params.id);
  success(res, null, '借用申请已提交');
});

app.post('/api/v1/oa/seals/:id/return', (req, res) => {
  db.prepare("UPDATE seal_borrows SET actual_return_date=datetime('now'), status='returned' WHERE seal_id=? AND user_id=? AND status='approved'")
    .run(req.params.id, req.user.id);
  db.prepare("UPDATE seals SET status='available' WHERE id=?").run(req.params.id);
  success(res, null, '归还成功');
});

// Seal Borrow Approvals
app.get('/api/v1/oa/seal-borrows/approvals', (req, res) => {
  success(res, db.prepare("SELECT sb.*, s.name as seal_name FROM seal_borrows sb JOIN seals s ON sb.seal_id = s.id WHERE sb.status='pending' AND sb.tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/seal-borrows/:id/approve', (req, res) => {
  db.prepare("UPDATE seal_borrows SET status='approved' WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/seal-borrows/:id/reject', (req, res) => {
  db.prepare("UPDATE seal_borrows SET status='rejected' WHERE id=?").run(req.params.id);
  // Release seal back to available
  const borrow = db.prepare('SELECT seal_id FROM seal_borrows WHERE id = ?').get(req.params.id);
  if (borrow) db.prepare("UPDATE seals SET status='available' WHERE id=?").run(borrow.seal_id);
  success(res, null, '已驳回');
});

// Vehicles
app.get('/api/v1/oa/vehicles', (req, res) => {
  const vehicles = db.prepare('SELECT * FROM vehicles WHERE tenant_id = ?').all(req.user.tenant_id);
  success(res, { list: vehicles, total: vehicles.length });
});

app.post('/api/v1/oa/vehicles', (req, res) => {
  const { plate_number, brand, model, seats } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO vehicles (id, plate_number, brand, model, seats, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, plate_number, brand || '', model || '', seats || 5, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id), '创建成功');
});

app.put('/api/v1/oa/vehicles/:id', (req, res) => {
  const { brand, model, seats, status } = req.body;
  db.prepare('UPDATE vehicles SET brand=COALESCE(?,brand), model=COALESCE(?,model), seats=COALESCE(?,seats), status=COALESCE(?,status) WHERE id=?')
    .run(brand, model, seats, status, req.params.id);
  success(res, null, '更新成功');
});

// Drivers
app.get('/api/v1/oa/drivers', (req, res) => {
  success(res, db.prepare('SELECT * FROM drivers WHERE tenant_id = ?').all(req.user.tenant_id));
});

app.post('/api/v1/oa/drivers', (req, res) => {
  const { name, phone, license_type } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO drivers (id, name, phone, license_type, tenant_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, name, phone || '', license_type || 'C1', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM drivers WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/oa/drivers/:id/schedule', (req, res) => {
  success(res, db.prepare("SELECT * FROM vehicle_dispatches WHERE driver_id = ? AND status != 'completed' ORDER BY start_time").all(req.params.id));
});

// Vehicle Dispatches
app.get('/api/v1/oa/vehicle-dispatches', (req, res) => {
  const rows = db.prepare(`
    SELECT vd.*, v.plate_number, v.brand as vehicle_brand, d.name as driver_name
    FROM vehicle_dispatches vd
    LEFT JOIN vehicles v ON vd.vehicle_id = v.id
    LEFT JOIN drivers d ON vd.driver_id = d.id
    WHERE vd.tenant_id = ?
    ORDER BY vd.created_at DESC
  `).all(req.user.tenant_id);
  success(res, rows);
});

app.post('/api/v1/oa/vehicle-dispatches', (req, res) => {
  const { vehicle_id, driver_id, destination, purpose, start_time, end_time } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO vehicle_dispatches (id, vehicle_id, driver_id, user_id, destination, purpose, start_time, end_time, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, vehicle_id, driver_id || '', req.user.id, destination, purpose || '', start_time, end_time || '', req.user.tenant_id);
  db.prepare("UPDATE vehicles SET status='dispatched' WHERE id=?").run(vehicle_id);
  success(res, null, '派车申请已提交');
});

app.get('/api/v1/oa/vehicle-dispatches/approvals', (req, res) => {
  success(res, db.prepare("SELECT vd.*, v.plate_number, d.name as driver_name FROM vehicle_dispatches vd LEFT JOIN vehicles v ON vd.vehicle_id = v.id LEFT JOIN drivers d ON vd.driver_id = d.id WHERE vd.status='pending' AND vd.tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/vehicle-dispatches/:id/approve', (req, res) => {
  db.prepare("UPDATE vehicle_dispatches SET status='approved' WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/vehicle-dispatches/:id/reject', (req, res) => {
  const dispatch = db.prepare('SELECT vehicle_id FROM vehicle_dispatches WHERE id = ?').get(req.params.id);
  db.prepare("UPDATE vehicle_dispatches SET status='rejected' WHERE id=?").run(req.params.id);
  if (dispatch) db.prepare("UPDATE vehicles SET status='available' WHERE id=?").run(dispatch.vehicle_id);
  success(res, null, '已驳回');
});

app.put('/api/v1/oa/vehicle-dispatches/:id/mileage', (req, res) => {
  const { mileage } = req.body;
  db.prepare('UPDATE vehicle_dispatches SET mileage = ?, status = \'completed\' WHERE id = ?').run(mileage || 0, req.params.id);
  const dispatch = db.prepare('SELECT vehicle_id FROM vehicle_dispatches WHERE id = ?').get(req.params.id);
  if (dispatch) db.prepare("UPDATE vehicles SET status='available' WHERE id=?").run(dispatch.vehicle_id);
  success(res, null, '里程登记成功');
});

// Receptions
app.get('/api/v1/oa/receptions', (req, res) => {
  success(res, db.prepare('SELECT * FROM receptions WHERE host_id = ? AND tenant_id = ? ORDER BY created_at DESC').all(req.user.id, req.user.tenant_id));
});

app.post('/api/v1/oa/receptions', (req, res) => {
  const { visitor_org, visitor_count, visitor_names, purpose, date } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO receptions (id, visitor_org, visitor_count, visitor_names, purpose, host_id, date, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, visitor_org, visitor_count || 1, visitor_names || '', purpose || '', req.user.id, date, req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM receptions WHERE id = ?').get(id), '提交成功');
});

app.get('/api/v1/oa/receptions/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM receptions WHERE id = ?').get(req.params.id));
});

app.get('/api/v1/oa/receptions/approvals', (req, res) => {
  success(res, db.prepare("SELECT * FROM receptions WHERE status='pending' AND tenant_id = ?").all(req.user.tenant_id));
});

app.post('/api/v1/oa/receptions/:id/approve', (req, res) => {
  db.prepare("UPDATE receptions SET status='approved', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '审批通过');
});

app.post('/api/v1/oa/receptions/:id/reject', (req, res) => {
  db.prepare("UPDATE receptions SET status='rejected', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '已驳回');
});

// ==================== Analysis API ====================
app.get('/api/v1/analysis/dashboard/summary', (req, res) => {
  const tenantId = req.user.tenant_id;
  const projectCount = db.prepare('SELECT COUNT(*) as count FROM projects WHERE tenant_id = ?').get(tenantId)?.count || 0;
  const customerCount = db.prepare('SELECT COUNT(*) as count FROM customers WHERE tenant_id = ?').get(tenantId)?.count || 0;
  const totalRevenue = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM revenues WHERE tenant_id = ?').get(tenantId)?.total || 0;
  const totalCost = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM costs WHERE tenant_id = ?').get(tenantId)?.total || 0;
  const totalPayment = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM payments WHERE tenant_id = ?').get(tenantId)?.total || 0;

  // 环比计算：当月 vs 上月
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const thisMonthRevenue = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM revenues WHERE tenant_id = ? AND date >= ?").get(tenantId, `${thisMonth}-01`)?.total || 0;
  const lastMonthRevenue = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM revenues WHERE tenant_id = ? AND date >= ? AND date < ?").get(tenantId, `${lastMonth}-01`, `${thisMonth}-01`)?.total || 0;
  const revenueChange = lastMonthRevenue > 0 ? ((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue * 100) : 0;

  const thisMonthCost = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM costs WHERE tenant_id = ? AND date >= ?").get(tenantId, `${thisMonth}-01`)?.total || 0;
  const lastMonthCost = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM costs WHERE tenant_id = ? AND date >= ? AND date < ?").get(tenantId, `${lastMonth}-01`, `${thisMonth}-01`)?.total || 0;
  const costChange = lastMonthCost > 0 ? ((thisMonthCost - lastMonthCost) / lastMonthCost * 100) : 0;

  const grossMargin = totalRevenue > 0 ? ((totalRevenue - totalCost) / totalRevenue * 100) : 0;
  const netProfit = totalRevenue - totalCost;

  success(res, {
    project_count: projectCount,
    customer_count: customerCount,
    total_revenue: totalRevenue,
    total_cost: totalCost,
    total_payment: totalPayment,
    gross_margin: Math.round(grossMargin * 10) / 10,
    net_profit: netProfit,
    revenue_change: Math.round(revenueChange * 10) / 10,
    cost_change: Math.round(costChange * 10) / 10,
    profit: netProfit,
  });
});

app.get('/api/v1/analysis/dashboard/revenue-trend', (req, res) => {
  const trend = db.prepare("SELECT strftime('%Y-%m', date) as month, SUM(amount) as amount FROM revenues WHERE tenant_id = ? GROUP BY month ORDER BY month LIMIT 12")
    .all(req.user.tenant_id);
  success(res, trend);
});

app.get('/api/v1/analysis/dashboard/cost-breakdown', (req, res) => {
  const breakdown = db.prepare('SELECT category, SUM(amount) as amount FROM costs WHERE tenant_id = ? GROUP BY category').all(req.user.tenant_id);
  success(res, breakdown);
});

app.get('/api/v1/analysis/dashboard/profit-by-unit', (req, res) => {
  const profit = db.prepare(`SELECT p.id, p.name, COALESCE((SELECT SUM(r.amount) FROM revenues r WHERE r.project_id = p.id), 0) as revenue, COALESCE((SELECT SUM(c.amount) FROM costs c WHERE c.project_id = p.id), 0) as cost FROM projects p WHERE p.tenant_id = ?`)
    .all(req.user.tenant_id);
  success(res, profit.map(p => ({ ...p, profit: p.revenue - p.cost })));
});

app.get('/api/v1/analysis/dashboard/cashflow', (req, res) => {
  const cashflow = db.prepare("SELECT strftime('%Y-%m', date) as month, SUM(CASE WHEN type='revenue' THEN amount ELSE 0 END) as inflow, SUM(CASE WHEN type='expense' THEN amount ELSE 0 END) as outflow FROM (SELECT date, amount, 'revenue' as type FROM revenues WHERE tenant_id = ? UNION ALL SELECT created_at as date, amount, 'expense' as type FROM expenses WHERE tenant_id = ?) GROUP BY month ORDER BY month LIMIT 12")
    .all(req.user.tenant_id, req.user.tenant_id);
  success(res, cashflow);
});

// ==================== Payment Kanban / Cron API ====================

// 付款看板统计
app.get('/api/v1/finance/payments/kanban', (req, res) => {
  const tenantId = req.user.tenant_id;
  const today = new Date().toISOString().slice(0, 10);

  // 到期应付 (pending, paid_date <= today)
  const due = db.prepare("SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date <= ?").get(tenantId, today);
  // 即将到期 (pending, paid_date within 7 days)
  const soonDue = db.prepare("SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date > ? AND paid_date <= date(?, '+7 days')").get(tenantId, today, today);
  // 已逾期 (pending, paid_date < today)
  const overdue = db.prepare("SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date < ?").get(tenantId, today);
  // 已付
  const paid = db.prepare("SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as count FROM payments WHERE tenant_id = ? AND status = 'confirmed'").get(tenantId);

  success(res, {
    due: { amount: due.total || 0, count: due.count || 0 },
    soon_due: { amount: soonDue.total || 0, count: soonDue.count || 0 },
    overdue: { amount: overdue.total || 0, count: overdue.count || 0 },
    paid: { amount: paid.total || 0, count: paid.count || 0 },
  });
});

// 到期付款列表
app.get('/api/v1/finance/payments/due', (req, res) => {
  const tenantId = req.user.tenant_id;
  const today = new Date().toISOString().slice(0, 10);
  const result = listQuery(
    "SELECT * FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date <= ? ORDER BY paid_date ASC",
    "SELECT COUNT(*) as total FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date <= ?",
    [tenantId, today], req
  );
  success(res, result);
});

// 逾期付款列表
app.get('/api/v1/finance/payments/overdue', (req, res) => {
  const tenantId = req.user.tenant_id;
  const today = new Date().toISOString().slice(0, 10);
  const result = listQuery(
    "SELECT * FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date < ? ORDER BY paid_date ASC",
    "SELECT COUNT(*) as total FROM payments WHERE tenant_id = ? AND status = 'pending' AND paid_date < ?",
    [tenantId, today], req
  );
  success(res, result);
});

// 定时扫描（手动触发 / 供外部 cron 调用）
app.post('/api/v1/cron/scan-payments', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  // 自动标记逾期超过30天仍未付的
  const overdueCutoff = new Date();
  overdueCutoff.setDate(overdueCutoff.getDate() - 30);
  const cutoffDate = overdueCutoff.toISOString().slice(0, 10);

  const updated = db.prepare("UPDATE payments SET status='cancelled', updated_at=datetime('now') WHERE status='pending' AND paid_date < ?").run(cutoffDate);
  // 更新到期的付款状态为已到期
  const dueUpdated = db.prepare("UPDATE payments SET status='overdue', updated_at=datetime('now') WHERE status='pending' AND paid_date < ?").run(today);

  success(res, {
    scanned: true,
    cancelled_count: updated.changes || 0,
    overdue_count: dueUpdated.changes || 0,
    scanned_at: new Date().toISOString(),
  });
});

// Aging snapshot: records current AR aging breakdown for audit
app.post('/api/v1/cron/aging-snapshot', (req, res) => {
  const now = new Date().toISOString().slice(0, 10);
  // Buckets: current (0-30), 31-60, 61-90, 90+ days
  const buckets = {
    current: db.prepare("SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM payments WHERE status='pending' AND paid_date >= ?").get(now),
    overdue_31_60: db.prepare("SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM payments WHERE status='pending' AND paid_date < ? AND paid_date >= ?").get(now, new Date(Date.now() - 60*86400000).toISOString().slice(0, 10)),
    overdue_61_90: db.prepare("SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM payments WHERE status='pending' AND paid_date < ? AND paid_date >= ?").get(new Date(Date.now() - 60*86400000).toISOString().slice(0, 10), new Date(Date.now() - 90*86400000).toISOString().slice(0, 10)),
    overdue_90_plus: db.prepare("SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total FROM payments WHERE status='pending' AND paid_date < ?").get(new Date(Date.now() - 90*86400000).toISOString().slice(0, 10)),
  };
  success(res, { snapshot_date: now, buckets });
});

// Scan bad debt: mark payments overdue > 180 days as bad debt
app.post('/api/v1/cron/scan-bad-debt', (req, res) => {
  const cutoff = new Date(Date.now() - 180 * 86400000).toISOString().slice(0, 10);
  const updated = db.prepare("UPDATE payments SET status='bad_debt', updated_at=datetime('now') WHERE status IN ('pending','overdue') AND paid_date < ?").run(cutoff);
  success(res, { bad_debt_count: updated.changes || 0, cutoff_date: cutoff, scanned_at: new Date().toISOString() });
});

// Auto reconcile: match payments to contracts by amount + date proximity
app.post('/api/v1/cron/auto-reconcile', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  // Simple auto-reconcile: confirm payments that match contract amount exactly within 7 days
  const confirmed = db.prepare(`
    UPDATE payments SET status='confirmed', updated_at=datetime('now')
    WHERE status='pending' AND paid_date <= ? AND id IN (
      SELECT p.id FROM payments p
      INNER JOIN contracts c ON c.id = p.contract_id
      WHERE p.status='pending' AND p.amount = c.amount AND p.paid_date >= date('now', '-7 days')
    )
  `).run(today);
  success(res, { reconciled_count: confirmed.changes || 0, reconciled_at: new Date().toISOString() });
});

// 付款确认
app.put('/api/v1/finance/payments/:id/confirm', (req, res) => {
  const row = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id);
  if (!row) return fail(res, '付款记录不存在', 404);
  db.prepare("UPDATE payments SET status='confirmed', paid_date=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id), '付款已确认');
});

// 账款账龄分析
app.get('/api/v1/finance/payments/aging', (req, res) => {
  const tenantId = req.user.tenant_id;
  const today = new Date().toISOString().slice(0, 10);
  const aging = db.prepare(`
    SELECT
      CASE
        WHEN paid_date >= ? THEN '0-30天'
        WHEN paid_date >= date(?, '-30 days') THEN '31-60天'
        WHEN paid_date >= date(?, '-90 days') THEN '61-90天'
        ELSE '90天以上'
      END as bucket,
      COUNT(*) as count,
      COALESCE(SUM(amount), 0) as amount
    FROM payments
    WHERE tenant_id = ? AND status = 'pending'
    GROUP BY bucket
    ORDER BY bucket
  `).all(today, today, today, tenantId);
  success(res, aging);
});

// ==================== SPA Fallback (after all API routes) ====================
// Serve index.html for all non-API, non-static GET requests (SPA routing)
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api/') && !req.path.startsWith('/assets/')) {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.sendFile(path.join(staticDir, 'index.html'));
  } else {
    res.status(404).json({ code: 404, message: 'Not Found' });
  }
});

// ==================== Error Handler ====================
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ code: 500, message: '服务器内部错误' });
});

// ==================== Start Server ====================
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`
╔══════════════════════════════════════════════╗
║         FOIP — 业财一体化平台 v1.0           ║
║           Node.js / Express 后端              ║
╠══════════════════════════════════════════════╣
║  服务地址: http://0.0.0.0:${PORT}              ║
║  登录账号: admin / admin123                  ║
║  数据库:   SQLite (foip.db)                  ║
║  API前缀:  /api/v1                           ║
║  模块数:   8 (System/Sales/Project/Finance/  ║
║              Finance-AR/HR/OA/Analysis)       ║
║  端点总数: 120+                               ║
║  EventBus: Outbox Worker + SSE 实时推送       ║
╚══════════════════════════════════════════════╝
  `);
    // 自动启动 Outbox Worker
    startOutboxWorker(1000);
  });
}

// Run bootstrap
bootstrap().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

module.exports = app;
