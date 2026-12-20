import Dexie, { type Table } from 'dexie'
import type {
  Card, Course, Material, ParseJob, QuizItem, QuizSession, ReviewLog, Setting, LLMConfig,
} from '../types'

/**
 * 存储层说明（迁移路线）：
 * Web 阶段 = Dexie/IndexedDB；桌面阶段 = better-sqlite3（主进程）+ IPC。
 * 所有业务代码只依赖本文件导出的函数与类型，替换实现时上层不动。
 */
class ExamDB extends Dexie {
  courses!: Table<Course, number>
  materials!: Table<Material, number>
  parse_jobs!: Table<ParseJob, number>
  cards!: Table<Card, number>
  quiz_sessions!: Table<QuizSession, number>
  quiz_items!: Table<QuizItem, number>
  review_logs!: Table<ReviewLog, number>
  settings!: Table<Setting, string>

  constructor() {
    super('exampack')
    this.version(1).stores({
      courses: '++id, name, created_at',
      materials: '++id, course_id, file_hash, parse_status',
      parse_jobs: '++id, material_id, [material_id+batch_index]',
      cards: '++id, course_id, chapter, flagged, mastery, next_review, updated_at',
      quiz_sessions: '++id, course_id, started_at',
      quiz_items: '++id, session_id, card_id',
      review_logs: '++id, card_id, session_id, reviewed_at',
      settings: 'key',
    })
  }
}

export const db = new ExamDB()

/* ---------- settings 读写 ---------- */

export async function getSetting(key: string, fallback = ''): Promise<string> {
  const row = await db.settings.get(key)
  return row?.value ?? fallback
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value })
}

export async function getLLMConfig(): Promise<LLMConfig | null> {
  const raw = await getSetting('llm')
  if (!raw) return null
  try {
    const cfg = JSON.parse(raw) as LLMConfig
    if (cfg.baseURL && cfg.apiKey && cfg.model) return cfg
    return null
  } catch {
    return null
  }
}

export async function saveLLMConfig(cfg: LLMConfig): Promise<void> {
  await setSetting('llm', JSON.stringify(cfg))
}

export async function getFontScale(): Promise<number> {
  const v = Number(await getSetting('font_scale', '1'))
  return Number.isFinite(v) && v > 0 ? v : 1
}

export const DEFAULT_DAILY_GOAL = 20

/** 每日计划复习量（张）。到期复习优先，剩余额度用于新卡预习。 */
export async function getDailyGoal(): Promise<number> {
  const v = Number(await getSetting('daily_goal', String(DEFAULT_DAILY_GOAL)))
  return Number.isFinite(v) && v > 0 ? Math.min(500, Math.round(v)) : DEFAULT_DAILY_GOAL
}

/* ---------- 跨页面数据变更通知 ---------- */

export const DATA_CHANGED_EVENT = 'exampack:data-changed'

/** 业务数据变化后广播，侧边栏计数、首页概览等随之刷新 */
export function notifyDataChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_CHANGED_EVENT))
}

export function subscribeDataChanged(listener: () => void): () => void {
  window.addEventListener(DATA_CHANGED_EVENT, listener)
  return () => window.removeEventListener(DATA_CHANGED_EVENT, listener)
}

/* ---------- 备份 ---------- */

export async function exportBackupJSON(): Promise<string> {
  const dump = {
    version: 1,
    exported_at: new Date().toISOString(),
    courses: await db.courses.toArray(),
    materials: await db.materials.toArray(),
    parse_jobs: await db.parse_jobs.toArray(),
    cards: await db.cards.toArray(),
    quiz_sessions: await db.quiz_sessions.toArray(),
    quiz_items: await db.quiz_items.toArray(),
    review_logs: await db.review_logs.toArray(),
    // 注意：settings 含 API Key，导出时提示用户私密保存（桌面版将用 safeStorage 加密）
    settings: await db.settings.toArray(),
  }
  return JSON.stringify(dump, null, 2)
}

export async function clearAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.courses, db.materials, db.parse_jobs, db.cards, db.quiz_sessions, db.quiz_items, db.review_logs],
    async () => {
      await Promise.all([
        db.courses.clear(), db.materials.clear(), db.parse_jobs.clear(), db.cards.clear(),
        db.quiz_sessions.clear(), db.quiz_items.clear(), db.review_logs.clear(),
      ])
    },
  )
  notifyDataChanged()
}
