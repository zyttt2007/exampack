import { db, getDailyGoal } from '../db/db'
import type { Card, QuizSession } from '../types'
import { retrievability } from './scheduler'

/**
 * 学习计划与统计：只读聚合 review_logs / quiz_sessions / cards。
 * 全部时间按本机自然日计算，不依赖服务器时间。
 */

const DAY = 86400000
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 在本机时区下平移若干个自然日（规避夏令时 23/25 小时日的问题） */
function shiftLocalDays(ts: number, delta: number): number {
  const d = new Date(ts)
  d.setDate(d.getDate() + delta)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function localDayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

/* ---------- 今日复习计划 ---------- */

export type PlanKind = 'due' | 'new'

export interface PlanCard {
  card: Card
  kind: PlanKind
}

export interface StudyPlan {
  items: PlanCard[]
  /** 已到期、需要当天复习的卡片数（含未学新卡之外的全部到期卡） */
  dueCount: number
  /** 尚未测试过的卡片总数 */
  newCount: number
  /** 本次计划实际纳入的新卡数量（受每日目标剩余额度限制） */
  newIncluded: number
  reviewedToday: number
  dailyGoal: number
  remainingNewSlots: number
}

/**
 * 组装今日学习计划：
 * 1. 到期复习卡全部优先，按可提取性 R 升序（最可能忘的排最前）；
 * 2. 再用「每日目标 - 今日已复习」的剩余额度纳入一定数量的新卡预习。
 */
export async function getStudyPlan(
  now = Date.now(),
  opts: { courseId?: number; dailyGoal?: number } = {},
): Promise<StudyPlan> {
  const dailyGoal = opts.dailyGoal ?? (await getDailyGoal())
  const todayStart = startOfLocalDay(now)
  const [allCards, todayLogs] = await Promise.all([
    opts.courseId !== undefined
      ? db.cards.where('course_id').equals(opts.courseId).toArray()
      : db.cards.toArray(),
    db.review_logs.where('reviewed_at').aboveOrEqual(todayStart).toArray(),
  ])

  const due = allCards
    .filter(c => c.reps > 0 && c.next_review !== null && c.next_review <= now)
    .sort((a, b) => retrievability(a, now) - retrievability(b, now) || (a.next_review ?? 0) - (b.next_review ?? 0))

  const newCards = allCards
    .filter(c => c.reps === 0)
    .sort((a, b) => a.created_at - b.created_at || (a.id ?? 0) - (b.id ?? 0))

  const reviewedToday = todayLogs.length
  const remainingNewSlots = Math.max(0, dailyGoal - reviewedToday)
  const includedNew = newCards.slice(0, remainingNewSlots)

  return {
    items: [
      ...due.map(card => ({ card, kind: 'due' as const })),
      ...includedNew.map(card => ({ card, kind: 'new' as const })),
    ],
    dueCount: due.length,
    newCount: newCards.length,
    newIncluded: includedNew.length,
    reviewedToday,
    dailyGoal,
    remainingNewSlots,
  }
}

/** 侧边栏/首页用的轻量到期数量统计 */
export async function countDueCards(now = Date.now()): Promise<number> {
  const cards = await db.cards.toArray()
  return cards.filter(c => c.reps > 0 && c.next_review !== null && c.next_review <= now).length
}

/* ---------- 今日进度与连续学习 ---------- */

export interface TodayStats {
  reviewed: number
  correct: number
  accuracy: number
  dailyGoal: number
  streak: number
}

/** 连续学习天数：从今天（今天还没学时从昨天）向前数连续有复习记录的自然日 */
export function calculateStreak(timestamps: number[], now = Date.now()): number {
  const days = new Set(timestamps.map(localDayKey))
  let cursor = startOfLocalDay(now)
  if (!days.has(localDayKey(cursor))) cursor = shiftLocalDays(cursor, -1)
  let streak = 0
  while (days.has(localDayKey(cursor))) {
    streak++
    cursor = shiftLocalDays(cursor, -1)
  }
  return streak
}

export async function getTodayStats(now = Date.now()): Promise<TodayStats> {
  const todayStart = startOfLocalDay(now)
  const [allLogs, dailyGoal] = await Promise.all([db.review_logs.toArray(), getDailyGoal()])
  const todayLogs = allLogs.filter(l => l.reviewed_at >= todayStart && l.reviewed_at <= now)
  const correct = todayLogs.filter(l => l.is_correct).length
  return {
    reviewed: todayLogs.length,
    correct,
    accuracy: todayLogs.length ? Math.round((correct / todayLogs.length) * 100) : 0,
    dailyGoal,
    streak: calculateStreak(allLogs.map(l => l.reviewed_at), now),
  }
}

/* ---------- 近 7 天复习趋势 ---------- */

export interface TrendPoint {
  date: number
  label: string
  count: number
  correct: number
}

export async function getReviewTrend(
  courseId?: number,
  days = 7,
  now = Date.now(),
): Promise<TrendPoint[]> {
  let logs = await db.review_logs.toArray()
  if (courseId !== undefined) {
    const ids = new Set((await db.cards.where('course_id').equals(courseId).primaryKeys()) as number[])
    logs = logs.filter(l => ids.has(l.card_id))
  }

  const today = startOfLocalDay(now)
  const buckets = new Map<number, TrendPoint>()
  const points: TrendPoint[] = []
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = shiftLocalDays(today, -offset)
    const point: TrendPoint = {
      date,
      label: offset === 0 ? '今天' : `周${WEEKDAYS[new Date(date).getDay()]}`,
      count: 0,
      correct: 0,
    }
    buckets.set(date, point)
    points.push(point)
  }

  const firstDay = points[0]?.date ?? today
  for (const log of logs) {
    if (log.reviewed_at < firstDay || log.reviewed_at > now) continue
    const bucket = buckets.get(startOfLocalDay(log.reviewed_at))
    if (!bucket) continue
    bucket.count++
    if (log.is_correct) bucket.correct++
  }
  return points
}

/* ---------- 最近自测记录 ---------- */

export interface QuizHistoryEntry {
  session: QuizSession
  /** 1-based 题号，用于展示「第 N 次」 */
  ordinal: number
}

export async function getQuizHistory(courseId: number, limit = 5): Promise<{ total: number; entries: QuizHistoryEntry[] }> {
  const sessions = await db.quiz_sessions.where('course_id').equals(courseId).toArray()
  const completed = sessions
    .filter(s => s.ended_at !== undefined)
    .sort((a, b) => b.started_at - a.started_at)
  const ordinalById = new Map<number, number>()
  sessions
    .slice()
    .sort((a, b) => a.started_at - b.started_at)
    .forEach((s, i) => { if (s.id !== undefined) ordinalById.set(s.id, i + 1) })
  return {
    total: completed.length,
    entries: completed.slice(0, limit).map(session => ({
      session,
      ordinal: session.id !== undefined ? ordinalById.get(session.id) ?? 0 : 0,
    })),
  }
}

/** 给首页的「下次复习」提示用：最早一张到期卡的 next_review */
export async function nextUpcomingReview(now = Date.now()): Promise<number | null> {
  const cards = await db.cards.toArray()
  const upcoming = cards
    .map(c => c.next_review)
    .filter((t): t is number => t !== null && t > now)
    .sort((a, b) => a - b)
  return upcoming[0] ?? null
}

export { DAY as DAY_MS }
