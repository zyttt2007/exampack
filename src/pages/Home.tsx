import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight, CalendarCheck2, Database, FileUp, Flame, Layers, Plus, Sparkles, Trash2, TrendingUp, Trophy,
} from 'lucide-react'
import { db, notifyDataChanged, subscribeDataChanged } from '../db/db'
import { seedDemoData } from '../db/seed'
import {
  getReviewTrend, getStudyPlan, getTodayStats,
  type StudyPlan, type TodayStats, type TrendPoint,
} from '../services/study'
import { EmptyState, Spinner } from '../components/common'
import { StudyTrend } from '../components/StudyTrend'
import type { Course } from '../types'

const COLORS = ['#2F6B4F', '#B07D2B', '#5B6C9F', '#9F5B77', '#5B9F7A', '#8A6B4F']

interface CourseStat {
  cards: number
  weak: number
  mastered: number
  tested: number
  avg: number | null
}

const STAT_TONES: Record<'primary' | 'danger' | 'warn', string> = {
  primary: 'bg-primary-soft text-primary',
  danger: 'bg-danger/10 text-danger',
  warn: 'bg-warn/10 text-warn',
}

function OverviewStat({ icon, label, value, sub, tone }: {
  icon: ReactNode; label: string; value: string | number; sub?: string; tone: 'primary' | 'danger' | 'warn'
}) {
  return (
    <div className="flex items-start gap-3 rounded-card border border-line bg-white p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-card ${STAT_TONES[tone]}`}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs text-sub">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold leading-tight text-ink">{value}</p>
        {sub && <p className="mt-1 truncate text-xs text-sub" title={sub}>{sub}</p>}
      </div>
    </div>
  )
}

export function Home() {
  const [courses, setCourses] = useState<(Course & CourseStat)[]>([])
  const [loaded, setLoaded] = useState(false)
  const [today, setToday] = useState<TodayStats | null>(null)
  const [plan, setPlan] = useState<StudyPlan | null>(null)
  const [trend, setTrend] = useState<TrendPoint[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [term, setTerm] = useState('2026 秋季学期')
  const [color, setColor] = useState(COLORS[0])
  const navigate = useNavigate()

  const refresh = async () => {
    const now = Date.now()
    const list = await db.courses.orderBy('created_at').reverse().toArray()
    const withStats = await Promise.all(list.map(async c => {
      const cards = await db.cards.where('course_id').equals(c.id!).toArray()
      const tested = cards.filter(x => x.mastery !== null)
      const totalMastery = tested.reduce((sum, x) => sum + (x.mastery ?? 0), 0)
      return {
        ...c,
        cards: cards.length,
        weak: tested.filter(x => (x.mastery ?? 0) < 60).length,
        mastered: tested.filter(x => (x.mastery ?? 0) >= 80).length,
        tested: tested.length,
        avg: tested.length ? Math.round(totalMastery / tested.length) : null,
      }
    }))
    const [nextToday, nextPlan, nextTrend] = await Promise.all([
      getTodayStats(now),
      getStudyPlan(now),
      getReviewTrend(undefined, 7, now),
    ])
    setCourses(withStats)
    setToday(nextToday)
    setPlan(nextPlan)
    setTrend(nextTrend)
    setLoaded(true)
  }

  useEffect(() => {
    void refresh()
    return subscribeDataChanged(() => { void refresh() })
  }, [])

  const create = async () => {
    if (!name.trim()) return
    const id = await db.courses.add({
      name: name.trim(), term: term.trim(), color, created_at: Date.now(),
    })
    notifyDataChanged()
    navigate(`/course/${id}/import`)
  }

  const remove = async (c: Course & CourseStat) => {
    if (!confirm(`删除课程「${c.name}」？其下 ${c.cards} 张卡片和解析记录会一并删除，不可恢复。`)) return
    const cid = c.id!
    await db.transaction('rw', [db.courses, db.materials, db.parse_jobs, db.cards, db.review_logs, db.quiz_sessions, db.quiz_items], async () => {
      const cardIds = (await db.cards.where('course_id').equals(cid).toArray()).map(x => x.id!)
      const sessionIds = (await db.quiz_sessions.where('course_id').equals(cid).toArray()).map(x => x.id!)
      const matIds = (await db.materials.where('course_id').equals(cid).primaryKeys())
      await Promise.all([
        db.courses.delete(cid),
        db.materials.where('course_id').equals(cid).delete(),
        db.cards.where('course_id').equals(cid).delete(),
        cardIds.length ? db.review_logs.where('card_id').anyOf(cardIds).delete() : Promise.resolve(),
        sessionIds.length ? db.quiz_items.where('session_id').anyOf(sessionIds).delete() : Promise.resolve(),
        db.quiz_sessions.where('course_id').equals(cid).delete(),
      ])
      if (matIds.length) await db.parse_jobs.where('material_id').anyOf(matIds).delete()
    })
    notifyDataChanged()
    void refresh()
  }

  const loadDemo = async () => {
    const existing = await db.courses.count()
    if (existing > 0 && !confirm('已存在课程数据，仍要载入示例数据吗？（会追加）')) return
    await seedDemoData()
    void refresh()
  }

  const totalCards = courses.reduce((sum, c) => sum + c.cards, 0)
  const totalWeak = courses.reduce((sum, c) => sum + c.weak, 0)
  const totalMastered = courses.reduce((sum, c) => sum + c.mastered, 0)
  const planCount = plan?.items.length ?? 0
  const reviewed = today?.reviewed ?? 0
  const goal = today?.dailyGoal ?? 20
  const percent = goal > 0 ? Math.min(100, Math.round((reviewed / goal) * 100)) : 0
  const ringRadius = 44
  const ringCircumference = 2 * Math.PI * ringRadius
  const trendTotal = trend.reduce((sum, d) => sum + d.count, 0)
  const trendCorrect = trend.reduce((sum, d) => sum + d.correct, 0)
  const trendAccuracy = trendTotal ? Math.round((trendCorrect / trendTotal) * 100) : 0

  return (
    <div className="mx-auto max-w-5xl px-8 py-8">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink">课程库</h1>
          <p className="mt-0.5 text-sm text-sub">把一学期的课件变成能背、能测、能补的复习包</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>
          <FileUp size={16} strokeWidth={1.8} />
          导入课件
        </button>
      </header>

      {!loaded ? (
        <div className="card-surface"><Spinner text="正在加载课程与学习进度…" /></div>
      ) : courses.length === 0 ? (
        <EmptyState
          title="还没有课程，点右上角导入课件"
          hint="支持文本型 PDF（PPT 请先另存为 PDF）。也可以先载入示例数据体验完整流程。"
          action={
            <button className="btn-secondary" onClick={() => void loadDemo()}>
              <Database size={15} strokeWidth={1.8} />
              载入示例数据
            </button>
          }
        />
      ) : (
        <>
          {/* 今日学习概览 */}
          <section className="relative mb-4 overflow-hidden rounded-card bg-primary p-6 text-white shadow-sm">
            <div className="pointer-events-none absolute -right-14 -top-24 h-72 w-72 rounded-full bg-white/5" />
            <div className="pointer-events-none absolute -bottom-28 right-28 h-56 w-56 rounded-full bg-white/5" />
            <div className="relative flex items-center justify-between gap-8">
              <div className="min-w-0 flex-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs text-white/90">
                  <Sparkles size={13} strokeWidth={1.8} /> 今日学习计划
                </span>
                <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white">
                  {planCount > 0
                    ? `今天有 ${planCount} 张卡片待复习`
                    : reviewed > 0 ? '今日目标已达成' : '今天暂无待复习卡片'}
                </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/80">
                  {planCount > 0
                    ? `到期复习 ${plan?.dueCount ?? 0} 张 · 新卡预习 ${plan?.newIncluded ?? 0} 张 · 今日已复习 ${reviewed} 张`
                    : reviewed > 0
                      ? `今天已复习 ${reviewed} 张，正确率 ${today?.accuracy ?? 0}%。可以去薄弱队列再巩固一遍。`
                      : '可以导入新课件，或先做一轮抽卡自测检验掌握度。'}
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <Link to="/review" className="inline-flex items-center gap-2 rounded-card bg-white px-4 py-2 text-sm font-medium text-primary transition-colors hover:bg-white/90">
                    <CalendarCheck2 size={16} strokeWidth={1.8} />
                    {planCount > 0 ? '开始今日复习' : '查看今日计划'}
                    <ArrowRight size={14} strokeWidth={2} />
                  </Link>
                  <Link to="/weak" className="inline-flex items-center gap-2 rounded-card border border-white/25 px-4 py-2 text-sm text-white/90 transition-colors hover:bg-white/10">
                    <Flame size={15} strokeWidth={1.8} />
                    薄弱队列{totalWeak > 0 ? ` · ${totalWeak}` : ''}
                  </Link>
                </div>
              </div>

              <div className="relative h-32 w-32 shrink-0" aria-label={`今日复习进度 ${reviewed} / ${goal}`}>
                <svg viewBox="0 0 112 112" className="h-32 w-32 -rotate-90">
                  <circle cx="56" cy="56" r={ringRadius} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="8" />
                  <circle
                    cx="56" cy="56" r={ringRadius} fill="none" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringCircumference * (1 - percent / 100)}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-semibold leading-none text-white">
                    {reviewed}<span className="text-sm font-normal text-white/70">/{goal}</span>
                  </span>
                  <span className="mt-1.5 text-[11px] text-white/75">今日已复习</span>
                </div>
              </div>
            </div>
          </section>

          {/* 学习数据一览 */}
          <div className="mb-4 grid grid-cols-4 gap-4">
            <OverviewStat icon={<Layers size={19} strokeWidth={1.8} />} label="卡片总数" value={totalCards} sub={`${courses.length} 门课程`} tone="primary" />
            <OverviewStat icon={<Trophy size={19} strokeWidth={1.8} />} label="已掌握" value={totalMastered} sub={totalCards ? `占全部卡片 ${Math.round((totalMastered / Math.max(1, totalCards)) * 100)}%` : '掌握度达到 80%'} tone="primary" />
            <OverviewStat icon={<Flame size={19} strokeWidth={1.8} />} label="待巩固" value={totalWeak} sub="掌握度低于 60%" tone="danger" />
            <OverviewStat icon={<CalendarCheck2 size={19} strokeWidth={1.8} />} label="连续学习" value={`${today?.streak ?? 0} 天`} sub={reviewed > 0 ? `今日已复习 ${reviewed} 张` : '今天还没开始复习'} tone="warn" />
          </div>

          <div className="mb-3 mt-8 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">我的课程</h2>
            <span className="text-xs text-sub">共 {courses.length} 门 · 点击课程查看卡片与统计</span>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {courses.map(c => (
              <div key={c.id} className="group card-surface relative flex flex-col p-5 transition-shadow hover:shadow-sm">
                <span className="absolute bottom-5 left-0 top-5 w-1 rounded-r-full" style={{ background: c.color }} />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 pl-2">
                    <Link to={`/course/${c.id}`} className="block truncate text-base font-medium text-ink hover:text-primary">
                      {c.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-sub">{c.term} · {c.cards} 张卡片</p>
                  </div>
                  <button
                    className="shrink-0 rounded-card p-1 text-sub opacity-0 transition-all hover:bg-danger/10 hover:text-danger focus:opacity-100 group-hover:opacity-100"
                    onClick={() => void remove(c)}
                    title="删除课程"
                    aria-label={`删除课程 ${c.name}`}
                  >
                    <Trash2 size={16} strokeWidth={1.8} />
                  </button>
                </div>

                <div className="mt-4 pl-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-sub">平均掌握度</span>
                    <span className="font-medium text-ink">{c.avg === null ? '暂无记录' : `${c.avg}%`}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${c.avg ?? 0}%`, background: c.color }} />
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 pl-2 text-xs">
                  {c.tested > 0 ? (
                    <>
                      <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-primary">已掌握 {c.mastered}</span>
                      {c.weak > 0 && <span className="rounded-full bg-danger/10 px-2.5 py-0.5 text-danger">待巩固 {c.weak}</span>}
                      {c.weak === 0 && <span className="rounded-full bg-bg px-2.5 py-0.5 text-sub">已测 {c.tested} 张</span>}
                    </>
                  ) : (
                    <span className="rounded-full bg-line/60 px-2.5 py-0.5 text-sub">尚未测试</span>
                  )}
                  <span className="flex-1" />
                  <Link to={`/course/${c.id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline hover:underline-offset-2">
                    进入课程 <ArrowRight size={13} strokeWidth={1.9} />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <section className="card-surface mt-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-medium text-ink">
                  <TrendingUp size={15} strokeWidth={1.8} className="text-primary" /> 近 7 天学习节奏
                </h3>
                <p className="mt-0.5 text-xs text-sub">
                  {trendTotal ? `共复习 ${trendTotal} 次 · 正确率 ${trendAccuracy}%` : '还没有复习记录，完成一次翻卡评分后会出现在这里'}
                </p>
              </div>
              {trendTotal > 0 && (
                <span className="rounded-full bg-primary-soft px-3 py-0.5 text-xs font-medium text-primary">已复习 {trendTotal} 次</span>
              )}
            </div>
            <div className="mt-4 max-w-2xl"><StudyTrend data={trend} /></div>
          </section>
        </>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[2px]" onClick={() => setShowCreate(false)}>
          <div className="w-[420px] card-surface space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-base font-semibold">新建课程</h2>
            <div>
              <label className="mb-1 block text-sm text-sub">课程名称</label>
              <input className="input-base" autoFocus value={name} onChange={e => setName(e.target.value)}
                placeholder="如：微观经济学" onKeyDown={e => e.key === 'Enter' && void create()} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">学期</label>
              <input className="input-base" value={term} onChange={e => setTerm(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">课程色</label>
              <div className="flex gap-2">
                {COLORS.map(c => (
                  <button key={c} onClick={() => setColor(c)} aria-label={`选择课程颜色 ${c}`}
                    className={`h-8 w-8 rounded-card border-2 ${color === c ? 'border-ink' : 'border-transparent'}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost" onClick={() => setShowCreate(false)}>取消</button>
              <button className="btn-primary" disabled={!name.trim()} onClick={() => void create()}>
                <Plus size={15} strokeWidth={1.8} />
                创建并导入课件
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
