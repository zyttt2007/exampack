import { useEffect, useState } from 'react'
import { BarChart3, Clock } from 'lucide-react'
import { subscribeDataChanged } from '../db/db'
import {
  getQuizHistory, getReviewTrend, type QuizHistoryEntry, type TrendPoint,
} from '../services/study'
import type { QuizSession } from '../types'
import { StudyTrend } from './StudyTrend'

function sessionTime(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${hh}:${mm}`
}

function scopeLabel(session: QuizSession): string {
  if (session.scope_type === 'weak') return '仅薄弱项'
  if (session.scope_type === 'chapter') return session.scope_value || '按章节'
  return '全部卡片'
}

/** 课程统计页的增强区块：近 7 天复习节奏 + 最近自测成绩 */
export function CourseInsights({ courseId }: { courseId: number }) {
  const [trend, setTrend] = useState<TrendPoint[]>([])
  const [history, setHistory] = useState<{ total: number; entries: QuizHistoryEntry[] }>({ total: 0, entries: [] })

  useEffect(() => {
    let alive = true
    const load = async () => {
      const [nextTrend, nextHistory] = await Promise.all([
        getReviewTrend(courseId),
        getQuizHistory(courseId, 5),
      ])
      if (!alive) return
      setTrend(nextTrend)
      setHistory(nextHistory)
    }
    void load()
    const unsubscribe = subscribeDataChanged(() => void load())
    return () => { alive = false; unsubscribe() }
  }, [courseId])

  const totalReviews = trend.reduce((sum, d) => sum + d.count, 0)
  const correctReviews = trend.reduce((sum, d) => sum + d.correct, 0)
  const accuracy = totalReviews ? Math.round((correctReviews / totalReviews) * 100) : 0

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card-surface">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-medium text-ink">
              <BarChart3 size={15} strokeWidth={1.8} className="text-primary" /> 近 7 天复习节奏
            </h3>
            <p className="mt-0.5 text-xs text-sub">
              {totalReviews
                ? `共复习 ${totalReviews} 次 · 正确率 ${accuracy}%`
                : '每次翻卡评分都会记录在这里'}
            </p>
          </div>
          {totalReviews > 0 && (
            <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
              {totalReviews} 次
            </span>
          )}
        </div>
        <StudyTrend data={trend} />
      </section>

      <section className="card-surface">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-medium text-ink">
              <Clock size={15} strokeWidth={1.8} className="text-primary" /> 最近自测
            </h3>
            <p className="mt-0.5 text-xs text-sub">每次完成「抽卡自测」后保留得分</p>
          </div>
          {history.total > 0 && (
            <span className="rounded-full bg-bg px-2.5 py-0.5 text-xs text-sub">已完成 {history.total} 次</span>
          )}
        </div>

        {history.entries.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-card bg-bg/70 px-4 py-10 text-center">
            <p className="text-sm text-sub">还没有自测记录</p>
            <p className="mt-1 text-xs text-sub/80">回到课程页点「抽卡自测」，完成后这里会出现成绩</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {history.entries.map(({ session, ordinal }) => {
              const score = session.score ?? 0
              const tone = score >= 80
                ? 'bg-primary-soft text-primary'
                : score >= 60 ? 'bg-warn/10 text-warn' : 'bg-danger/10 text-danger'
              return (
                <li key={session.id} className="flex items-center gap-3 rounded-card bg-bg/70 px-3 py-2.5">
                  <span className={`flex h-10 w-14 shrink-0 items-baseline justify-center gap-0.5 rounded-card pt-2 text-sm font-semibold ${tone}`}>
                    {score}<span className="text-[10px] font-normal">分</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">
                      第 {ordinal} 次 · {session.mode === 'ai' ? 'AI 选择题' : '翻卡自评'}
                    </p>
                    <p className="truncate text-xs text-sub">{scopeLabel(session)} · {sessionTime(session.started_at)}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
