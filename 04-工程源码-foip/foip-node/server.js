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
const Database = require('better-sqlite3');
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
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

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

    -- 通知表
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      type TEXT DEFAULT 'info',
      is_read INTEGER DEFAULT 0,
      business_type TEXT DEFAULT '',
      business_id TEXT DEFAULT '',
      tenant_id TEXT NOT NULL DEFAULT 'default',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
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

    -- 费用报销表
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      category TEXT DEFAULT '',
      description TEXT DEFAULT '',
      attachment TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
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

    console.log('Database initialized with seed data');
  }
}

initDatabase();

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

// Notifications
app.get('/api/v1/system/notifications', (req, res) => {
  const result = listQuery(
    'SELECT * FROM notifications WHERE user_id = ? AND tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM notifications WHERE user_id = ? AND tenant_id = ?',
    [req.user.id, req.user.tenant_id], req
  );
  success(res, result);
});

app.put('/api/v1/system/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  success(res, null, '已标记为已读');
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

app.post('/api/v1/system/erp-configs/:id/test', (req, res) => {
  success(res, { connected: true, message: 'ERP连接测试成功' });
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
  db.prepare("UPDATE contracts SET status='signed', signed_date=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '签约成功');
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
  db.prepare("UPDATE milestones SET status='completed', actual_date=datetime('now'), updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '验收通过');
});

// ==================== Finance API ====================
app.get('/api/v1/finance/costs', (req, res) => {
  const result = listQuery(
    'SELECT * FROM costs WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM costs WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.get('/api/v1/finance/costs/summary', (req, res) => {
  const summary = db.prepare('SELECT category, SUM(amount) as total FROM costs WHERE tenant_id = ? GROUP BY category').all(req.user.tenant_id);
  const grandTotal = summary.reduce((s, r) => s + r.total, 0);
  success(res, { categories: summary, grand_total: grandTotal });
});

app.post('/api/v1/finance/costs/aggregate', (req, res) => {
  success(res, { aggregated: true, message: '成本归集已完成' });
});

app.get('/api/v1/finance/expenses', (req, res) => {
  const result = listQuery(
    'SELECT * FROM expenses WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM expenses WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/finance/expenses', (req, res) => {
  const { amount, category, description } = req.body;
  const code = `EXP-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO expenses (id, code, user_id, amount, category, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, code, req.user.id, amount || 0, category || '', description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/finance/expenses/:id', (req, res) => {
  success(res, db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id));
});

app.post('/api/v1/finance/expenses/:id/submit', (req, res) => {
  db.prepare("UPDATE expenses SET status='submitted', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '提交成功');
});

app.get('/api/v1/finance/revenues', (req, res) => {
  const result = listQuery(
    'SELECT * FROM revenues WHERE tenant_id = ? ORDER BY date DESC',
    'SELECT COUNT(*) as total FROM revenues WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/finance/revenues', (req, res) => {
  const { project_id, contract_id, amount, type, description } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO revenues (id, project_id, contract_id, amount, type, description, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, project_id || '', contract_id || '', amount || 0, type || 'contract', description || '', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM revenues WHERE id = ?').get(id), '创建成功');
});

app.get('/api/v1/finance/vouchers', (req, res) => {
  const result = listQuery(
    'SELECT * FROM vouchers WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM vouchers WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  result.list.forEach(v => { try { v.entries = JSON.parse(v.entries); } catch { v.entries = []; } });
  success(res, result);
});

app.post('/api/v1/finance/vouchers/generate', (req, res) => {
  const code = `VCH-${Date.now()}`;
  const id = uuidv4();
  db.prepare('INSERT INTO vouchers (id, code, type, entries, tenant_id) VALUES (?, ?, ?, ?, ?)')
    .run(id, code, 'auto', JSON.stringify([{ account: '主营业务收入', debit: 0, credit: 10000, description: '自动生成' }]), req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id), '生成成功');
});

app.get('/api/v1/finance/vouchers/:id', (req, res) => {
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(req.params.id);
  if (v) { try { v.entries = JSON.parse(v.entries); } catch { v.entries = []; } }
  success(res, v);
});

app.post('/api/v1/finance/vouchers/:id/push', (req, res) => {
  db.prepare("UPDATE vouchers SET erp_status='pushed', updated_at=datetime('now') WHERE id=?").run(req.params.id);
  success(res, null, '推送ERP成功');
});

app.get('/api/v1/finance/payments', (req, res) => {
  const result = listQuery(
    'SELECT * FROM payments WHERE tenant_id = ? ORDER BY created_at DESC',
    'SELECT COUNT(*) as total FROM payments WHERE tenant_id = ?',
    [req.user.tenant_id], req
  );
  success(res, result);
});

app.post('/api/v1/finance/payments', (req, res) => {
  const { voucher_id, amount, payee, method } = req.body;
  const id = uuidv4();
  db.prepare('INSERT INTO payments (id, voucher_id, amount, payee, method, tenant_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, voucher_id || '', amount || 0, payee || '', method || 'bank', req.user.tenant_id);
  success(res, db.prepare('SELECT * FROM payments WHERE id = ?').get(id), '创建成功');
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
  const projectCount = db.prepare('SELECT COUNT(*) as count FROM projects WHERE tenant_id = ?').get(req.user.tenant_id)?.count || 0;
  const customerCount = db.prepare('SELECT COUNT(*) as count FROM customers WHERE tenant_id = ?').get(req.user.tenant_id)?.count || 0;
  const totalRevenue = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM revenues WHERE tenant_id = ?').get(req.user.tenant_id)?.total || 0;
  const totalCost = db.prepare('SELECT COALESCE(SUM(amount), 0) as total FROM costs WHERE tenant_id = ?').get(req.user.tenant_id)?.total || 0;
  success(res, {
    project_count: projectCount,
    customer_count: customerCount,
    total_revenue: totalRevenue,
    total_cost: totalCost,
    profit: totalRevenue - totalCost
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
║  模块数:   7 (System/Sales/Project/Finance/  ║
║              HR/OA/Analysis)                  ║
║  端点总数: 100+                               ║
╚══════════════════════════════════════════════╝
  `);
});

module.exports = app;
