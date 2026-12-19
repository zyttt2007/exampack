import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileUp, Plus, Trash2, ArrowRight, Database, Flame, CalendarDays, Layers3, Target, Clock3 } from 'lucide-react'
import { db } from '../db/db'
import { seedDemoData } from '../db/seed'
import type { Course } from '../types'
import { EmptyState, StatTile } from '../components/common'
import { Heatmap } from '../components/Heatmap'
import { dailyReviewCounts, studyStreak, dueCards } from '../services/stats'
import { useSettings } from '../store/SettingsContext'

const COLORS = ['#2F6B4F', '#B07D2B', '#5B6C9F', '#9F5B77', '#5B9F7A', '#8A6B4F']
interface CourseStat { cards: number; weak: number; due: number }

function daysUntil(ts?: number): string | null {
  if (!ts) return null
  const d = Math.ceil((ts - Date.now()) / 86400000)
  if (d < 0) return '已结束'
  if (d === 0) return '就是今天'
  return `还有 ${d} 天`
}

export function Home() {
  const [courses, setCourses] = useState<(Course & CourseStat)[]>([])
  const [heatmap, setHeatmap] = useState<Awaited<ReturnType<typeof dailyReviewCounts>>>([])
  const [streak, setStreak] = useState(0)
  const [due, setDue] = useState(0)
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [term, setTerm] = useState('2026 秋季学期')
  const [examDate, setExamDate] = useState('')
  const [color, setColor] = useState(COLORS[0])
  const navigate = useNavigate()
  const { theme } = useSettings()

  const refresh = async () => {
    const list = await db.courses.orderBy('created_at').reverse().toArray()
    const withStats = await Promise.all(list.map(async c => {
      const cards = await db.cards.where('course_id').equals(c.id!).count()
      const weak = await db.cards.where('course_id').equals(c.id!).filter(x => x.mastery !== null && x.mastery < 60).count()
      const dueCount = (await dueCards(c.id)).length
      return { ...c, cards, weak, due: dueCount }
    }))
    setCourses(withStats)
    setHeatmap(await dailyReviewCounts())
    setStreak(await studyStreak())
    setDue((await dueCards()).length)
  }

  useEffect(() => { void refresh() }, [])

  const create = async () => {
    if (!name.trim()) return
    const id = await db.courses.add({
      name: name.trim(), term: term.trim(), color, created_at: Date.now(),
      exam_date: examDate ? new Date(examDate).getTime() : undefined,
    })
    navigate(`/course/${id}/import`)
  }

  const remove = async (c: Course & CourseStat) => {
    if (!confirm(`删除课程「${c.name}」？其下 ${c.cards} 张卡片和解析记录会一并删除，不可恢复。`)) return
    const cid = c.id!
    await db.transaction('rw', [db.courses, db.materials, db.parse_jobs, db.cards, db.review_logs, db.quiz_sessions, db.quiz_items], async () => {
      const cardIds = (await db.cards.where('course_id').equals(cid).toArray()).map(x => x.id!)
      const sessionIds = (await db.quiz_sessions.where('course_id').equals(cid).toArray()).map(x => x.id!)
      const matIds = await db.materials.where('course_id').equals(cid).primaryKeys()
      await Promise.all([
        db.courses.delete(cid),
        db.materials.where('course_id').equals(cid).delete(),
        db.cards.where('course_id').equals(cid).delete(),
        db.review_logs.where('card_id').anyOf(cardIds).delete(),
        db.quiz_items.where('session_id').anyOf(sessionIds).delete(),
        db.quiz_sessions.where('course_id').equals(cid).delete(),
      ])
      if (matIds.length) await db.parse_jobs.where('material_id').anyOf(matIds).delete()
    })
    void refresh()
  }

  const loadDemo = async () => {
    const existing = await db.courses.count()
    if (existing > 0 && !confirm('已存在课程数据，仍要载入示例数据吗？（会追加）')) return
    await seedDemoData()
    void refresh()
  }

  const totalCards = courses.reduce((s, c) => s + c.cards, 0)
  const totalWeak = courses.reduce((s, c) => s + c.weak, 0)
  const hour = new Date().getHours()
  const greet = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'

  return (
    <div className="mx-auto max-w-5xl px-8 py-8">
      <header className="mb-8 flex items-start justify-between">
        <div className="animate-fade-in">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{greet}，开始今天的复习 <span className="text-primary">·</span></h1>
          <p className="mt-1 text-sm text-sub">
            {theme === 'dark' ? '夜间模式已开启，长时间看卡片更护眼。' : '把课件变成能背、能测、能补的复习包。'}
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}><FileUp size={16} strokeWidth={1.8} /> 导入课件</button>
      </header>

      <div className="mb-4 grid grid-cols-4 gap-4">
        <StatTile label="今日待复习" value={due} sub="到期 + 未测卡片" />
        <StatTile label="连续复习" value={`${streak} 天`} sub="保持住节奏" />
        <StatTile label="薄弱卡片" value={totalWeak} sub="掌握度低于 60" />
        <StatTile label="卡片总数" value={totalCards} sub={`${courses.length} 门课程`} />
      </div>

      <div className="mb-8 grid grid-cols-3 gap-4">
        <div className="col-span-2"><Heatmap data={heatmap} /></div>
        <div className="card-surface flex flex-col justify-between">
          <div>
            <p className="mb-3 flex items-center gap-2 text-sm font-medium text-ink"><Clock3 size={16} className="text-primary" /> 快捷开始</p>
            <div className="space-y-2">
              <button className="btn-secondary w-full justify-start" onClick={() => navigate('/weak')}>
                <Flame size={15} strokeWidth={1.8} /> 进入薄弱队列
                {totalWeak > 0 && <span className="ml-auto tag bg-danger/10 text-danger">{totalWeak}</span>}
              </button>
              {courses[0] && (
                <button className="btn-secondary w-full justify-start" onClick={() => navigate(`/course/${courses[0].id}/quiz`)}>
                  <Target size={15} strokeWidth={1.8} /> 抽卡自测 5 题
                </button>
              )}
            </div>
          </div>
          <p className="mt-4 text-xs text-sub">提示：按 <kbd>Ctrl</kbd> + <kbd>K</kbd> 可全局搜索卡片</p>
        </div>
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-medium text-ink"><Layers3 size={16} className="text-primary" /> 我的课程</h2>
      </div>

      {courses.length === 0 ? (
        <EmptyState
          title="还没有课程，点右上角导入课件"
          hint="支持文本型 PDF（PPT 请先另存为 PDF）。也可以先载入示例数据体验完整流程。"
          action={<button className="btn-secondary" onClick={loadDemo}><Database size={15} strokeWidth={1.8} /> 载入示例数据</button>}
        />
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {courses.map(c => {
            const left = daysUntil(c.exam_date)
            const urgent = left && (left === '就是今天' || /^还有 [0-7] 天$/.test(left))
            return (
              <div key={c.id} className="group card-surface relative animate-slide-up p-5 transition-all hover:-translate-y-0.5 hover:shadow-pop">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <span className="h-9 w-1.5 rounded-full" style={{ background: c.color }} />
                    <div>
                      <Link to={`/course/${c.id}`} className="text-base font-medium text-ink hover:text-primary">{c.name}</Link>
                      <p className="text-xs text-sub">{c.term}</p>
                    </div>
                  </div>
                  <button className="text-sub opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
                    onClick={() => void remove(c)} title="删除课程"><Trash2 size={16} strokeWidth={1.8} /></button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="tag bg-primary-soft text-primary">{c.cards} 张卡片</span>
                  {c.weak > 0 && <span className="tag bg-danger/10 text-danger">{c.weak} 张薄弱</span>}
                  {c.due > 0 && <span className="tag bg-warn/10 text-warn">{c.due} 张待复习</span>}
                  {left && <span className={`tag flex items-center gap-1 ${urgent ? 'bg-danger/10 text-danger' : 'bg-line/50 text-sub'}`}><CalendarDays size={12} /> 考试{left}</span>}
                </div>
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span className="text-sub">第 {Math.max(1, Math.ceil(c.cards / 10))} 轮复习进行中</span>
                  <Link to={`/course/${c.id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:gap-2">进入 <ArrowRight size={14} /></Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setShowCreate(false)}>
          <div className="w-[440px] card-surface animate-slide-up space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-base font-semibold">新建课程</h2>
            <div>
              <label className="mb-1 block text-sm text-sub">课程名称</label>
              <input className="input-base" autoFocus value={name} onChange={e => setName(e.target.value)}
                placeholder="如：微观经济学" onKeyDown={e => e.key === 'Enter' && void create()} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm text-sub">学期</label>
                <input className="input-base" value={term} onChange={e => setTerm(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-sm text-sub">考试日期（可选）</label>
                <input type="date" className="input-base" value={examDate} onChange={e => setExamDate(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">课程色</label>
              <div className="flex gap-2">
                {COLORS.map(c => (
                  <button key={c} onClick={() => setColor(c)}
                    className={`h-8 w-8 rounded-card border-2 ${color === c ? 'border-ink' : 'border-transparent'}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost" onClick={() => setShowCreate(false)}>取消</button>
              <button className="btn-primary" onClick={() => void create()}><Plus size={15} strokeWidth={1.8} /> 创建并导入课件</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
