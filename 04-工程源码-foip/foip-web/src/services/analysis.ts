import request from './request';
import type { ApiResponse } from '@/types/api';

export interface DashboardSummary {
  project_count: number;
  customer_count: number;
  total_revenue: number;
  total_cost: number;
  profit: number;
}

export interface TrendItem {
  month: string;
  revenue: number;
  cost: number;
  profit: number;
}

export interface CostBreakdownItem {
  category: string;
  amount: number;
  percentage: number;
}

const analysisService = {
  /** Get dashboard summary */
  getSummary: () =>
    request.get<ApiResponse<DashboardSummary>>('/api/v1/analysis/dashboard/summary'),

  /** Get revenue trend by months */
  getRevenueTrend: (months?: number) =>
    request.get<ApiResponse<TrendItem[]>>('/api/v1/analysis/dashboard/revenue-trend', {
      params: { months: months || 12 },
    }),

  /** Get cost breakdown */
  getCostBreakdown: () =>
    request.get<ApiResponse<CostBreakdownItem[]>>('/api/v1/analysis/dashboard/cost-breakdown'),

  /** Get profit by unit */
  getProfitByUnit: () =>
    request.get<ApiResponse<Record<string, { revenue: number; cost: number; profit: number }>>>(
      '/api/v1/analysis/dashboard/profit-by-unit',
    ),

  /** Get cashflow */
  getCashflow: () =>
    request.get<ApiResponse<Record<string, number>>>('/api/v1/analysis/dashboard/cashflow'),
};

export default analysisService;
