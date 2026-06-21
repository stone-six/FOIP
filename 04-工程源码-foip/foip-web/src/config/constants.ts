/**
 * Global constants for the FOIP frontend application.
 */

/** Application information */
export const APP_NAME = 'FOIP — 业财一体化平台';
export const APP_VERSION = '2.0.0';

/** API configuration */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';
export const API_TIMEOUT = 30000; // 30 seconds

/** Token storage keys */
export const TOKEN_KEY = 'foip_access_token';
export const REFRESH_TOKEN_KEY = 'foip_refresh_token';
export const USER_KEY = 'foip_user';

/** Pagination defaults */
export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

/** Date format */
export const DATE_FORMAT = 'YYYY-MM-DD';
export const DATETIME_FORMAT = 'YYYY-MM-DD HH:mm:ss';
export const TIME_FORMAT = 'HH:mm';

/** Amount display */
export const AMOUNT_PRECISION = 2;
// Go 后端(PostgreSQL)使用 BIGINT 存分，前端应除以100显示
// Node 后端(SQLite)使用 REAL 存元，直接显示即可
// 当前对接 Node 后端，设为 1；切换 Go 后端时改为 100
export const AMOUNT_DIVISOR = 1;

/** File upload limits */
export const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB
export const ALLOWED_FILE_TYPES = [
  '.jpg', '.jpeg', '.png', '.gif', '.pdf',
  '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.txt', '.csv', '.zip',
];

/** Theme configuration */
export const THEME = {
  primaryColor: '#1677ff',
  sidebarWidth: 240,
  sidebarCollapsedWidth: 64,
  headerHeight: 56,
};

/** Currency symbol map */
export const CURRENCY_SYMBOLS: Record<string, string> = {
  CNY: '¥',
  USD: '$',
  EUR: '€',
  JPY: '¥',
  GBP: '£',
};

/** Status color map */
export const STATUS_COLORS: Record<string, string> = {
  active: 'green',
  inactive: 'default',
  draft: 'default',
  pending: 'processing',
  approved: 'success',
  rejected: 'error',
  cancelled: 'default',
  recalled: 'warning',
  expired: 'error',
  completed: 'success',
  in_progress: 'processing',
  borrowed: 'processing',
  available: 'success',
  occupied: 'error',
  maintenance: 'warning',
};
