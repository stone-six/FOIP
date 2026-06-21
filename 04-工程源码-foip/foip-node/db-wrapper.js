/**
 * SQL.js 兼容包装层 — 模拟 better-sqlite3 的同步 API
 * 
 * 由于 Node v24 环境下 better-sqlite3 无法编译（缺少 VS 编译工具链），
 * 使用纯 JS 的 sql.js (WebAssembly) 替代，通过此包装层保持原有代码风格不变。
 */

const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

let SQL = null;
let _db = null;
let _dbPath = null;

// Internal: convert JS params to SQL string (handle NULL)
function toSql(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
  if (typeof val === 'number') return val.toString();
  if (typeof val === 'boolean') return val ? '1' : '0';
  return `'${String(val).replace(/'/g, "''")}'`;
}

// Internal: build full SQL from template with ? placeholders
function buildSql(sql, params) {
  if (!params || params.length === 0) return sql;
  let idx = 0;
  return sql.replace(/\?/g, () => {
    const val = params[idx++];
    return toSql(val);
  });
}

// Internal: convert sql.js result row array to object
function rowToObject(columns, values) {
  const obj = {};
  columns.forEach((col, i) => {
    obj[col] = values[i];
  });
  return obj;
}

// Statement class — mimics better-sqlite3 Statement
class Statement {
  constructor(source, paramsList) {
    this._source = source;
    this._paramsList = paramsList || [];
  }

  // .run(params...) — execute and return { changes, lastInsertRowid }
  run(...params) {
    const sql = params.length ? buildSql(this._source, params) : this._source;
    try {
      _db.run(sql);
      const result = _db.exec('SELECT last_insert_rowid() as id, changes() as changes');
      const row = result.length ? rowToObject(result[0].columns, result[0].values[0]) : { id: 0, changes: 0 };
      return {
        changes: row.changes,
        lastInsertRowid: Number(row.id)
      };
    } catch (e) {
      // For INSERT OR IGNORE, don't throw on constraint violations
      if (e.message && e.message.includes('UNIQUE constraint')) {
        return { changes: 0, lastInsertRowid: 0 };
      }
      throw e;
    }
  }

  // .get(params...) — return first row as object, or undefined
  get(...params) {
    const sql = params.length ? buildSql(this._source, params) : this._source;
    try {
      const result = _db.exec(sql);
      if (result.length === 0 || result[0].values.length === 0) return undefined;
      return rowToObject(result[0].columns, result[0].values[0]);
    } catch (e) {
      throw e;
    }
  }

  // .all(params...) — return all rows as array of objects
  all(...params) {
    const sql = params.length ? buildSql(this._source, params) : this._source;
    try {
      const result = _db.exec(sql);
      if (result.length === 0) return [];
      return result[0].values.map(v => rowToObject(result[0].columns, v));
    } catch (e) {
      throw e;
    }
  }
}

// Database class — mimics better-sqlite3 Database
class Database {
  constructor(filePath) {
    if (!SQL) {
      throw new Error('sql.js not initialized. Call initDatabase() first (async)');
    }
    _dbPath = filePath;

    // Try to load existing database
    if (fs.existsSync(filePath)) {
      const buffer = fs.readFileSync(filePath);
      _db = new SQL.Database(buffer);
    } else {
      _db = new SQL.Database();
    }

    // Enable WAL-like behavior by saving periodically
    this._saveInterval = setInterval(() => this.save(), 30000);
  }

  // Save database to disk
  save() {
    if (_db && _dbPath) {
      const data = _db.export();
      const buffer = Buffer.from(data);
      fs.writeFileSync(_dbPath, buffer);
    }
  }

  // No-op — sql.js doesn't have PRAGMA in the same way, handled by save
  pragma() {
    // Accept and ignore pragma calls for compatibility
  }

  // Execute raw SQL (for schema creation, multi-statement)
  exec(sql) {
    _db.run(sql);
    this.save();
  }

  // Prepare a statement — returns Statement object
  prepare(sql) {
    return new Statement(sql);
  }

  // Close database
  close() {
    if (this._saveInterval) clearInterval(this._saveInterval);
    this.save();
    if (_db) {
      _db.close();
      _db = null;
    }
  }
}

// Must be called once before using Database
async function initDatabase() {
  SQL = await initSqlJs();
  return SQL;
}

module.exports = { Database, initDatabase };
