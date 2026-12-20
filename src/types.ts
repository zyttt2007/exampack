// 数据模型：改进方案的八张表（当前网页与桌面版均落在 IndexedDB/Dexie；SQLite 为规划中的迁移方案）

export interface Course {
  id?: number
  name: string
  term: string
  color: string
  created_at: number
  exam_date?: number // 考试日期（时间戳），用于首页倒计时
}

export type ParseStatus = 'pending' | 'parsing' | 'done' | 'error'

export interface Material {
  id?: number
  course_id: number
  filename: string
  page_count: number
  file_hash: string
  parse_status: ParseStatus
  parsed_at?: number
  error_msg?: string
}

export type PageJobStatus = 'pending' | 'processing' | 'done' | 'error' | 'skipped'

/** 页级解析任务：支撑"中途关掉再打开能接着解析" */
export interface ParseJob {
  id?: number
  material_id: number
  page_no: number
  batch_index: number
  status: PageJobStatus
  attempts: number
  error_msg?: string
}

export interface Card {
  id?: number
  course_id: number
  material_id?: number
  chapter: string
  front: string
  back: string
  page_number?: number
  source_excerpt?: string
  /* FSRS 状态（精简实现，见 services/scheduler.ts） */
  stability: number
  difficulty: number
  last_review: number | null
  reps: number
  lapses: number
  next_review: number | null
  /* 展示字段：mastery 为 0-100，null 表示未测 */
  mastery: number | null
  accuracy_recent: number | null
  flagged: boolean
  flagged_reason?: 'unclear' | 'wrong' | null
  created_at: number
  updated_at: number
}

export type QuizScope = 'all' | 'chapter' | 'weak'

export interface QuizSession {
  id?: number
  course_id: number
  scope_type: QuizScope
  scope_value?: string
  mode: 'ai' | 'self'
  started_at: number
  ended_at?: number
  score?: number
}

export interface QuizItem {
  id?: number
  session_id: number
  card_id: number
  question_text: string
  options?: string[] // 选择题选项（评审补字段）
  correct_answer?: number // 选项下标；自评模式为空
  user_answer?: number | null
  is_correct?: boolean
  ai_comment?: string
  is_appealed?: boolean
}

export interface ReviewLog {
  id?: number
  card_id: number
  session_id?: number
  grade: 0 | 1 | 2 | 3
  is_correct: boolean
  mastery_before?: number | null
  mastery_after?: number | null
  reviewed_at: number
}

export interface Setting {
  key: string
  value: string
}

export interface LLMConfig {
  baseURL: string
  apiKey: string
  model: string
  tier: 'fast' | 'standard'
}

export interface PageText {
  pageNo: number
  text: string
  charCount: number
  scanned: boolean // <50 字判为疑似扫描页
}

export interface BatchGroup {
  index: number
  fromPage: number
  toPage: number
  pages: PageText[]
}
