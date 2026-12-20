import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, CalendarCheck2, CheckCircle2, Eye, Flame, Play, RotateCcw, Target,
} from 'lucide-react'
import { db, subscribeDataChanged } from '../db/db'
import type { Card, Course } from '../types'
import {
  getStudyPlan, getTodayStats, type StudyPlan, type TodayStats,
} from '../services/study'
import { GRADE_LABEL, reviewCard, type Grade } from '../services/scheduler'
import { useSettings } from '../store/SettingsContext'
import { MasteryBadge, Spinner } from '../components/common'

type Phase = 'idle' | 'reviewing' | 'done'

interface GradedCard {
  card: Card
  grade: Grade
}

const GRADES: Grade[] = ['again', 'hard', 'good', 'easy']
const GRADE_HINTS: Record<Grade, string> = {
  again: '没想起来',
  hard: '想得很吃力',
  good: '顺利想起来',
  easy: '脱口而出',
}

function formatDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}

/** 今日复习：到期卡优先 + 新卡预习，支持空格翻面与 1–4 键评分 */
export function TodayReview() {
  const { dailyGoal } = useSettings()
  const [phase, setPhase] = useState<Phase>('idle')
  const [loaded, setLoaded] = useState(false)
  const [courses, setCourses] = useState<Course[]>([])
  const [filterCourse, setFilterCourse] = useState<number | 'all'>('all')
  const [plan, setPlan] = useState<StudyPlan | null>(null)
  const [stats, setStats] = useState<TodayStats | null>(null)

  const [queue, setQueue] = useState<{ card: Card; kind: 'due' | 'new' }[]>([])
  const [idx, setIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<GradedCard[]>([])
  const [startedAt, setStartedAt] = useState(0)
  const [endedAt, setEndedAt] = useState(0)

  const loadOverview = useCallback(async () => {
    const courseId = filterCourse === 'all' ? undefined : filterCourse
    const [nextPlan, nextStats, nextCourses] = await Promise.all([
      getStudyPlan(Date.now(), { courseId, dailyGoal }),
      getTodayStats(Date.now()),
      db.courses.orderBy('created_at').reverse().toArray(),
    ])
    setPlan(nextPlan)
    setStats(nextStats)
    setCourses(nextCourses)
    setLoaded(true)
  }, [filterCourse, dailyGoal])

  useEffect(() => {
    if (phase !== 'idle') return
    void loadOverview()
    return subscribeDataChanged(() => { void loadOverview() })
  }, [phase, loadOverview])

  const breakdown = useMemo(() => {
    if (!plan) return []
    const counts = new Map<number, number>()
    for (const item of plan.items) counts.set(item.card.course_id, (counts.get(item.card.course_id) ?? 0) + 1)
    return courses
      .filter(c => counts.has(c.id!))
      .map(c => ({ id: c.id!, name: c.name, color: c.color, count: counts.get(c.id!)! }))
  }, [plan, courses])

  const start = () => {
    if (!plan || plan.items.length === 0) return
    setQueue(plan.items)
    setIdx(0)
    setRevealed(false)
    setResults([])
    setBusy(false)
    setStartedAt(Date.now())
    setEndedAt(0)
    setPhase('reviewing')
  }

  const current = phase === 'reviewing' ? queue[idx] : undefined

  const grade = async (g: Grade) => {
    if (!current || busy || !revealed) return
    setBusy(true)
    try {
      const updated = await reviewCard(current.card.id!, g)
      const nextResults = [...results, { card: updated ?? current.card, grade: g }]
      setResults(nextResults)
      if (idx + 1 >= queue.length) {
        setStats(await getTodayStats())
        setEndedAt(Date.now())
        setPhase('done')
      } else {
        setIdx(idx + 1)
        setRevealed(false)
      }
    } finally {
      setBusy(false)
    }
  }

  // 键盘快捷键：空格/回车翻面，翻面后 1–4 评分
  useEffect(() => {
    if (phase !== 'reviewing') return
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (!revealed) {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault()
          setRevealed(true)
        }
        return
      }
      const picked: Record<string, Grade> = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' }
      const g = picked[e.key]
      if (g) {
        e.preventDefault()
        void grade(g)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const backToPlan = () => {
    setLoaded(false)
    setResults([])
    setPhase('idle')
  }

  const endEarly = () => {
    if (confirm('结束本轮复习？已经评分的卡片会保留复习记录。')) backToPlan()
  }

  const reviewed = stats?.reviewed ?? 0
  const goal = stats?.dailyGoal ?? dailyGoal
  const percent = goal > 0 ? Math.min(100, Math.round((reviewed / goal) * 100)) : 0
  const estimatedMinutes = plan ? Math.max(1, Math.round(plan.items.length * 0.4)) : 0

  const remembered = results.filter(r => r.grade !== 'again').length
  const againCount = results.length - remembered

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
            <span className="flex h-9 w-9 items-center justify-center rounded-card bg-primary text-white">
              <CalendarCheck2 size={19} strokeWidth={1.8} />
            </span>
            今日复习
          </h1>
          <p className="mt-1.5 text-sm text-sub">到期复习优先，最可能忘的排最前；再用新卡预习填满今天的目标。</p>
        </div>
        {phase === 'idle' && courses.length > 1 && (
          <select
            aria-label="选择课程"
            className="input-base w-40 shrink-0"
            value={String(filterCourse)}
            onChange={e => {
              setLoaded(false)
              setFilterCourse(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }}
          >
            <option value="all">全部课程</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </header>

      {phase === 'idle' && (
        !loaded || !plan || !stats ? (
          <div className="card-surface"><Spinner text="正在整理今日计划…" /></div>
        ) : (
          <div className="space-y-4">
            <section className="card-surface">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium tracking-wide text-sub">今日进度</p>
                  <p className="mt-1">
                    <span className="text-3xl font-semibold text-ink">{stats.reviewed}</span>
                    <span className="ml-1 text-sm text-sub">/ {stats.dailyGoal} 张</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 rounded-card bg-warn/10 px-3 py-2 text-sm text-warn">
                  <Flame size={17} strokeWidth={1.9} />
                  <span>连续学习 <strong className="font-semibold">{stats.streak}</strong> 天</span>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(reviewed, goal)} aria-label="今日复习目标进度">
                <div className="h-full rounded-full bar-fill bg-primary transition-all duration-500" style={{ width: `${percent}%` }} />
              </div>
              <div className="mt-2 flex justify-between text-xs text-sub">
                <span>{percent >= 100 ? '今日目标已完成，可以继续巩固薄弱项' : '每完成一张，就离目标更近一步'}</span>
                <span>{percent}%</span>
              </div>
            </section>

            {plan.items.length > 0 ? (
              <section className="card-surface">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-ink">
                      今日待复习 <span className="text-primary">{plan.items.length}</span> 张
                    </h2>
                    <p className="mt-1 text-sm text-sub">建议用时约 {estimatedMinutes} 分钟 · 翻面后按真实回忆程度评分</p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-card bg-primary-soft text-primary">
                    <Target size={22} strokeWidth={1.8} />
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-card bg-danger/5 p-4">
                    <p className="text-xs text-sub">到期复习</p>
                    <p className="mt-1 text-2xl font-semibold text-danger">{plan.dueCount}<span className="ml-1 text-xs font-normal text-sub">张</span></p>
                    <p className="mt-0.5 text-xs text-sub">按可提取性从低到高排序</p>
                  </div>
                  <div className="rounded-card bg-primary-soft/70 p-4">
                    <p className="text-xs text-sub">新卡预习</p>
                    <p className="mt-1 text-2xl font-semibold text-primary">{plan.newIncluded}<span className="ml-1 text-xs font-normal text-sub">张</span></p>
                    <p className="mt-0.5 text-xs text-sub">
                      {plan.remainingNewSlots > 0 ? `今日新卡额度剩余 ${plan.remainingNewSlots} 张` : '今日新卡额度已用完'}
                      {plan.newCount > plan.newIncluded ? ` · 未学共 ${plan.newCount} 张` : ''}
                    </p>
                  </div>
                </div>

                {breakdown.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-sub">
                    <span>涉及课程</span>
                    {breakdown.map(b => (
                      <span key={b.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-0.5 text-ink">
                        <span className="h-2 w-2 rounded-full" style={{ background: b.color }} />
                        {b.name} · {b.count} 张
                      </span>
                    ))}
                  </div>
                )}

                <button className="btn-primary mt-6 w-full justify-center py-3 text-base" onClick={start}>
                  <Play size={17} strokeWidth={1.9} /> 开始复习 · {plan.items.length} 张
                </button>
                <p className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-xs text-sub">
                  <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-sans text-[11px]">空格</kbd> 显示答案
                  <span className="mx-1 text-line">|</span>
                  翻面后按
                  <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-sans text-[11px]">1</kbd>–<kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-sans text-[11px]">4</kbd>
                  评分
                </p>
              </section>
            ) : (
              <section className="card-surface py-10 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <CheckCircle2 size={28} strokeWidth={1.7} />
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink">
                  {stats.reviewed >= stats.dailyGoal && stats.reviewed > 0 ? '今日学习目标已达成' : '今天没有待复习的卡片'}
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-sub">
                  {stats.reviewed > 0
                    ? `今天已复习 ${stats.reviewed} 张，正确率 ${stats.accuracy}%。到期卡片已经清空，可以休息一下，或去薄弱队列再巩固一遍。`
                    : '当前没有到期卡片，也没有可预习的新卡。导入课件或在课程页手动补卡，就能开始今天的学习。'}
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <Link to="/weak" className="btn-primary"><Flame size={15} strokeWidth={1.8} /> 去薄弱队列</Link>
                  <Link to="/" className="btn-secondary">返回课程库</Link>
                </div>
              </section>
            )}
          </div>
        )
      )}

      {phase === 'reviewing' && current && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm text-sub">
            <span>第 <strong className="font-semibold text-ink">{idx + 1}</strong> / {queue.length} 张</span>
            <button className="text-xs underline underline-offset-2 hover:text-primary" onClick={endEarly}>结束本轮</button>
          </div>
          <div className="flex gap-1" aria-hidden>
            {queue.map((_, i) => {
              const done = results[i]
              return (
                <span
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    done ? (done.grade === 'again' ? 'bg-danger/70' : 'bg-primary')
                    : i === idx ? 'bg-primary/45' : 'bg-line'
                  }`}
                />
              )
            })}
          </div>

          <div className="card-surface space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs text-sub">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: courses.find(c => c.id === current.card.course_id)?.color ?? '#2F6B4F' }} />
                <span className="truncate">{courses.find(c => c.id === current.card.course_id)?.name}</span>
                <span>·</span>
                <span className="truncate">{current.card.chapter}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`tag ${current.kind === 'due' ? 'bg-warn/10 text-warn' : 'bg-primary-soft text-primary'}`}>
                  {current.kind === 'due' ? '到期复习' : '新卡预习'}
                </span>
                {current.card.mastery !== null && <MasteryBadge mastery={current.card.mastery} />}
              </div>
            </div>

            <div>
              <p className="text-xs text-sub">正面 · 先在心里回忆答案</p>
              <p className="mt-2 text-xl font-medium leading-relaxed text-ink">{current.card.front}</p>
            </div>

            {!revealed ? (
              <div className="pt-1">
                <button className="btn-primary w-full justify-center py-3" disabled={busy} onClick={() => setRevealed(true)}>
                  <Eye size={17} strokeWidth={1.8} /> 显示答案
                </button>
                <p className="mt-3 text-center text-xs text-sub">
                  先完整回忆再翻面 · 也可按 <kbd className="rounded border border-line bg-bg px-1.5 py-0.5 font-sans text-[11px]">空格</kbd>
                </p>
              </div>
            ) : (
              <div className="animate-reveal space-y-5">
                <div className="rounded-card bg-bg p-5">
                  <p className="text-xs text-sub">背面 · 参考答案{current.card.page_number ? ` · 第 ${current.card.page_number} 页` : ''}</p>
                  <p className="mt-2 text-base leading-relaxed text-ink">{current.card.back}</p>
                </div>
                <div>
                  <p className="mb-2 text-xs text-sub">这次回忆得怎么样？评分会刷新掌握度并安排下次复习</p>
                  <div className="grid grid-cols-4 gap-2">
                    {GRADES.map((g, i) => (
                      <button
                        key={g}
                        disabled={busy}
                        onClick={() => void grade(g)}
                        className={`rounded-card border px-2 py-2.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                          g === 'again' ? 'border-danger/40 text-danger hover:bg-danger/5'
                          : g === 'hard' ? 'border-warn/40 text-warn hover:bg-warn/5'
                          : 'border-primary/40 text-primary hover:bg-primary-soft'
                        }`}
                      >
                        <span className="flex items-center justify-center gap-1.5">
                          <kbd className="rounded border border-current/30 px-1 text-[10px] font-normal leading-4 opacity-70">{i + 1}</kbd>
                          {GRADE_LABEL[g]}
                        </span>
                        <span className="mt-0.5 block text-[11px] opacity-70">{GRADE_HINTS[g]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          <p className="text-center text-xs text-sub">评分只在点击后生效；中途离开也不必担心，已评分的卡片已经保存。</p>
        </div>
      )}

      {phase === 'done' && stats && (
        <section className="card-surface relative overflow-hidden py-10 text-center">
          <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary-soft/70" />
          <div className="pointer-events-none absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-warn/5" />
          <div className="relative">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft text-primary">
              <CheckCircle2 size={34} strokeWidth={1.7} />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-ink">本轮复习完成</h2>
            <p className="mt-1 text-sm text-sub">
              用时 {formatDuration(endedAt - startedAt)}，完成 {results.length} 张卡片的回忆与评分。每一次主动提取，都在加固记忆。
            </p>

            <div className="mx-auto mt-6 grid max-w-lg grid-cols-3 gap-3">
              <div className="rounded-card bg-bg p-4">
                <p className="text-xs text-sub">本轮复习</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{results.length}<span className="ml-1 text-xs font-normal text-sub">张</span></p>
              </div>
              <div className="rounded-card bg-primary-soft/70 p-4">
                <p className="text-xs text-sub">记住了</p>
                <p className="mt-1 text-2xl font-semibold text-primary">{remembered}<span className="ml-1 text-xs font-normal text-sub">张</span></p>
              </div>
              <div className="rounded-card bg-danger/5 p-4">
                <p className="text-xs text-sub">需要再巩固</p>
                <p className="mt-1 text-2xl font-semibold text-danger">{againCount}<span className="ml-1 text-xs font-normal text-sub">张</span></p>
              </div>
            </div>

            <div className="mx-auto mt-5 max-w-lg rounded-card border border-line bg-white p-4 text-left">
              <div className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-1.5 font-medium text-ink"><Target size={15} strokeWidth={1.8} className="text-primary" /> 今日目标</span>
                <span className="text-sub"><strong className="font-semibold text-ink">{stats.reviewed}</strong> / {stats.dailyGoal} 张</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bar-fill bg-primary transition-all duration-500" style={{ width: `${Math.min(100, Math.round((stats.reviewed / Math.max(1, stats.dailyGoal)) * 100))}%` }} />
              </div>
              <p className="mt-2 text-xs text-sub">
                {stats.reviewed >= stats.dailyGoal
                  ? `今日目标已达成，正确率 ${stats.accuracy}%，已连续学习 ${stats.streak} 天。`
                  : `还差 ${Math.max(0, stats.dailyGoal - stats.reviewed)} 张达成今日目标，可继续巩固薄弱项或做一轮自测。`}
              </p>
            </div>

            <div className="relative mt-7 flex flex-wrap justify-center gap-3">
              {againCount > 0 && (
                <Link to="/weak" className="btn-primary"><Flame size={15} strokeWidth={1.8} /> 巩固薄弱卡片</Link>
              )}
              <button className={againCount > 0 ? 'btn-secondary' : 'btn-primary'} onClick={backToPlan}>
                <RotateCcw size={15} strokeWidth={1.8} /> 查看今日计划
              </button>
              <Link to="/" className="btn-ghost">返回课程库 <ArrowRight size={15} strokeWidth={1.8} /></Link>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
