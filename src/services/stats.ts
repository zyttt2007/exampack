import { db } from '../db/db'
import type { Card, ReviewLog } from '../types'

/** 本地数据分析：热力图、连续打卡、掌握度趋势、章节对比、到期卡片 */

export interface DayCount { date: string; count: number }

const DAY = 86400000

function dayKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 最近 N 天每日复习次数（含 0 的日期，用于热力图） */
export async function dailyReviewCounts(days = 91): Promise<DayCount[]> {
  const logs = await db.review_logs.toArray()
  const map = new Map<string, number>()
  for (const log of logs) {
    const key = dayKey(log.reviewed_at)
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const result: DayCount[] = []
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(today.getTime() - i * DAY)
    result.push({ date: key, count: map.get(key) ?? 0 })
  }
  return result
}

/** 连续复习天数（今天或昨天有记录则连续计数） */
export async function studyStreak(): Promise<number> {
  const counts = await dailyReviewCounts(400)
  let streak = 0
  const active = counts.filter(d => d.count > 0)
  if (active.length === 0) return 0
  const last = active[active.length - 1].date
  const todayKey = dayKey(Date.now())
  const yesterdayKey = dayKey(Date.now() - DAY)
  if (last !== todayKey && last !== yesterdayKey) return 0
  let cursor = new Date(`${last}T00:00:00`).getTime()
  for (let i = active.length - 1; i >= 0; i--) {
    if (active[i].date !== dayKey(cursor)) break
    streak++
    cursor -= DAY
  }
  return streak
}

/** 最近 7 天平均掌握度（按当天最后一条复习日志） */
export async function masteryTrend(days = 7): Promise<{ date: string; value: number | null }[]> {
  const logs = await db.review_logs.orderBy('reviewed_at').toArray()
  const lastByDay = new Map<string, number>()
  for (const log of logs) {
    if (log.mastery_after !== null && log.mastery_after !== undefined) {
      lastByDay.set(dayKey(log.reviewed_at), log.mastery_after)
    }
  }
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const result: { date: string; value: number | null }[] = []
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(today.getTime() - i * DAY)
    result.push({ date: key, value: lastByDay.get(key) ?? null })
  }
  return result
}

/** 章节平均掌握度对比 */
export async function chapterMastery(courseId: number): Promise<{ chapter: string; avg: number; count: number }[]> {
  const cards = await db.cards.where('course_id').equals(courseId).toArray()
  const groups = new Map<string, { sum: number; count: number }>()
  for (const c of cards) {
    if (c.mastery === null) continue
    const g = groups.get(c.chapter) ?? { sum: 0, count: 0 }
    g.sum += c.mastery; g.count++
    groups.set(c.chapter, g)
  }
  return [...groups.entries()]
    .map(([chapter, g]) => ({ chapter, avg: Math.round(g.sum / g.count), count: g.count }))
    .sort((a, b) => a.avg - b.avg)
}

/** 今日到期卡片：下次复习时间已到，或未测过的卡片 */
export async function dueCards(courseId?: number): Promise<Card[]> {
  const cards = courseId
    ? await db.cards.where('course_id').equals(courseId).toArray()
    : await db.cards.toArray()
  const now = Date.now()
  return cards
    .filter(c => c.next_review === null || c.next_review <= now)
    .sort((a, b) => (a.next_review ?? 0) - (b.next_review ?? 0))
}
