/** 招投标模块类型定义 */

export type TenderType = 'open_bidding' | 'invited_bidding' | 'competitive_negotiation' | 'inquiry_comparison' | 'single_source' | 'other';
export type TenderStatus = 'draft' | 'registered' | 'prequalifying' | 'prequalified' | 'documenting' | 'bidding' | 'opening' | 'evaluating' | 'awarded' | 'unawarded' | 'cancelled' | 'closed';
export type ParticipantType = 'buyer' | 'agent' | 'bidder' | 'partner' | 'expert' | 'observer';
export type DocType = 'tender_notice' | 'qualification' | 'tender_response' | 'clarification' | 'opening_record' | 'evaluation_report' | 'award_notice' | 'other';
export type BidType = 'self' | 'competitor' | 'record';
export type RoundType = 'section' | 'round' | 'lot';
export type EvalMethod = 'comprehensive' | 'lowest_price' | 'value_based';

export interface Tender {
  id: string;
  code: string;
  name: string;
  type: TenderType;
  procurement_org: string;
  procurement_contact: string;
  industry: string;
  region: string;
  subject_category: string;
  subject_description: string;
  estimated_amount: number;
  currency: string;
  publish_date: string;
  bid_open_date: string;
  bid_deadline: string;
  evaluation_deadline: string;
  delivery_deadline: string;
  status: TenderStatus;
  evaluation_template_id: string;
  custom_fields: Record<string, any>;
  attachments: number[];
  owner_id: string;
  source: string;
  external_url: string;
  remark: string;
  created_at: string;
  rounds?: TenderRound[];
  participants?: TenderParticipant[];
  bids?: TenderBid[];
}

export interface TenderRound {
  id: string;
  tender_id: string;
  code: string;
  name: string;
  round_type: RoundType;
  budget: number;
  bid_deadline: string;
  sort_order: number;
  status: string;
}

export interface TenderParticipant {
  id: string;
  tender_id: string;
  customer_id: string;
  user_id: string;
  participant_type: ParticipantType;
  company_name: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  qualification_status: string;
  qualification_files: number[];
  joined_at: string;
}

export interface TenderDocument {
  id: string;
  tender_id: string;
  round_id: string;
  bid_id: string;
  doc_type: DocType;
  title: string;
  attachment_id: string;
  version: number;
  version_note: string;
  uploader_id: string;
  visibility: string;
  is_sealed: boolean;
}

export interface TenderBid {
  id: string;
  tender_id: string;
  round_id: string;
  participant_id: string;
  bid_type: BidType;
  bid_amount: number;
  currency: string;
  delivery_period: string;
  validity_days: number;
  technical_score: number;
  price_score: number;
  total_score: number;
  rank: number;
  submitted_at: string;
  sealed: boolean;
  custom_fields: Record<string, any>;
  remark: string;
}

export interface TenderEvaluation {
  id: string;
  tender_id: string;
  round_id: string;
  bid_id: string;
  evaluator_id: string;
  criteria_scores: Record<string, number>;
  total_score: number;
  comment: string;
  evaluated_at: string;
}

export interface TenderResult {
  id: string;
  tender_id: string;
  round_id: string;
  winner_bid_id: string;
  award_amount: number;
  award_date: string;
  award_notice_no: string;
  generated_opportunity_id: string;
  generated_contract_id: string;
  generated_project_id: string;
}

export interface EvaluationTemplate {
  id: string;
  name: string;
  method: EvalMethod;
  criteria: { key: string; label: string; weight: number; max: number }[];
  pass_threshold: number;
  weight_mode: string;
  is_system: boolean;
}

// ---- 状态显示配置 ----
export const TENDER_TYPE_LABELS: Record<TenderType, string> = {
  open_bidding: '公开招标',
  invited_bidding: '邀请招标',
  competitive_negotiation: '竞争性谈判',
  inquiry_comparison: '询比价',
  single_source: '单一来源',
  other: '其他',
};

export const TENDER_STATUS_CONFIG: Record<TenderStatus, { label: string; color: string }> = {
  draft: { label: '草稿', color: 'default' },
  registered: { label: '信息登记', color: 'blue' },
  prequalifying: { label: '资格预审中', color: 'cyan' },
  prequalified: { label: '资格预审通过', color: 'geekblue' },
  documenting: { label: '标书编制中', color: 'processing' },
  bidding: { label: '投标中', color: 'orange' },
  opening: { label: '开标中', color: 'volcano' },
  evaluating: { label: '评标中', color: 'gold' },
  awarded: { label: '中标', color: 'green' },
  unawarded: { label: '未中标', color: 'red' },
  cancelled: { label: '流标', color: '#d9d9d9' },
  closed: { label: '已关闭', color: '#d9d9d9' },
};

export const PARTICIPANT_TYPE_LABELS: Record<ParticipantType, string> = {
  buyer: '招标人',
  agent: '招标代理',
  bidder: '投标人',
  partner: '联合体',
  expert: '评标专家',
  observer: '监督方',
};

export const SUBJECT_CATEGORY_LABELS: Record<string, string> = {
  engineering: '工程',
  goods: '货物',
  service: '服务',
  other: '其他',
};
