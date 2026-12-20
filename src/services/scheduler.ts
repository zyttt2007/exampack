import type { Card, ReviewLog } from '../types'
import { db, notifyDataChanged } from '../db/db'

/**
 * 精简 FSRS 调度（教学实现）。
 * 公式形态参考 open-spaced-repetition/FSRS-5：
 *  - 可提取性 R(t) = exp(-t / S)，t 为距上次复习天数，S 为稳定度（天）
 *  - 成功复习：S' = S * (1 + k * (1-R) * (11-D)/9.5)
 *  - 失败复习（Again）：S' = 0.4 * S，lapses + 1
 *  - 难度 D ∈ [1,10]：Again +1.5 / Hard +0.4 / Good -0.2 / Easy -0.6
 * 桌面版可无缝替换为 ts-fsrs（npm 包），本文件即适配层。
 */

export type Grade = 'again' | 'hard' | 'good' | 'easy'
export type GradeNum = 0 | 1 | 2 | 3

const DAY = 86400000
export const GRADE_NUM: Record<Grade, GradeNum> = { again: 0, hard: 1, good: 2, easy: 3 }
export const GRADE_LABEL: Record<Grade, string> = { again: '重来', hard: '模糊', good: '记得', easy: '轻松' }

/** 复习前预测的可提取性（0-1），用于薄弱队列排序 */
export function retrievability(c: Card, now = Date.now()): number {
  if (!c.last_review || c.stability <= 0) return 0
  const t = Math.max(0, (now - c.last_review) / DAY)
  return Math.exp(-t / Math.max(0.5, c.stability))
}

/** mastery 展示映射：50% * R + 50% * 近3次正确率，再乘评分惩罚 */
function masteryAfter(nowR: number, acc3: number, grade: Grade): number {
  const penalty = grade === 'again' ? 0.7 : grade === 'hard' ? 0.9 : 1
  return Math.round(100 * (0.5 * nowR + 0.5 * acc3) * penalty)
}

export function nextStability(c: Card, grade: Grade, R: number): number {
  const D = c.difficulty
  if (c.reps === 0 && !c.last_review) {
    return grade === 'again' ? 0.4 : grade === 'hard' ? 1 : grade === 'good' ? 3 : 8
  }
  if (grade === 'again') return Math.max(0.3, c.stability * 0.4)
  const k = grade === 'hard' ? 1.4 : grade === 'good' ? 2.6 : 4.2
  const dFac = (11 - D) / 9.5
  return c.stability * (1 + k * Math.max(0.05, 1 - R) * dFac)
}

/**
 * 复习一张卡：更新 FSRS 状态 + mastery + 写 review_log（单事务）。
 * 结束条件明确：一次调用一次更新，不存在循环。
 */
export async function reviewCard(
  cardId: number, grade: Grade, sessionId?: number, now = Date.now(),
): Promise<Card | null> {
  const card = await db.cards.get(cardId)
  if (!card) return null

  const R = retrievability(card, now)
  const stability = nextStability(card, grade, R)
  const dD = { again: 1.5, hard: 0.4, good: -0.2, easy: -0.6 }[grade]
  const difficulty = Math.min(10, Math.max(1, card.difficulty + dD))

  // 近 3 次正确率（含本次）
  const recent = await db.review_logs.where('card_id').equals(cardId).reverse().limit(2).toArray()
  const outcomes = [...recent.map(l => l.is_correct), grade !== 'again']
  const acc3 = outcomes.filter(Boolean).length / outcomes.length

  const masteryBefore = card.mastery
  const mastery = masteryAfter(1, acc3, grade) // 刚复习完 R≈1，衰减由后续天数自然体现
  const next_review = now + Math.max(10 * 60000, stability * DAY)

  const updated: Card = {
    ...card,
    stability, difficulty, mastery, accuracy_recent: acc3,
    last_review: now, reps: card.reps + 1, lapses: card.lapses + (grade === 'again' ? 1 : 0),
    next_review, updated_at: now,
  }

  const log: ReviewLog = {
    card_id: cardId, session_id: sessionId,
    grade: GRADE_NUM[grade], is_correct: grade !== 'again',
    mastery_before: masteryBefore, mastery_after: mastery, reviewed_at: now,
  }

  await db.transaction('rw', [db.cards, db.review_logs], async () => {
    await db.cards.put(updated)
    await db.review_logs.add(log)
  })
  notifyDataChanged()
  return updated
}

/** 薄弱队列：mastery < 60，按最可能遗忘（R 升序）优先排序 */
export async function weakCards(courseId?: number, threshold = 60): Promise<Card[]> {
  let cards: Card[]
  if (courseId) {
    cards = await db.cards.where('course_id').equals(courseId).toArray()
  } else {
    cards = await db.cards.toArray()
  }
  return cards
    .filter(c => c.mastery !== null && c.mastery < threshold)
    .sort((a, b) => retrievability(a) - retrievability(b))
}
