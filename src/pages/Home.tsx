import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileUp, Plus, Trash2, ArrowRight, Database } from 'lucide-react'
import { db } from '../db/db'
import { seedDemoData } from '../db/seed'
import type { Course } from '../types'
import { EmptyState } from '../components/common'

const COLORS = ['#2F6B4F', '#B07D2B', '#5B6C9F', '#9F5B77', '#5B9F7A', '#8A6B4F']

interface CourseStat { cards: number; weak: number }

export function Home() {
  const [courses, setCourses] = useState<(Course & CourseStat)[]>([])
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [term, setTerm] = useState('2026 秋季学期')
  const [color, setColor] = useState(COLORS[0])
  const navigate = useNavigate()

  const refresh = async () => {
    const list = await db.courses.orderBy('created_at').reverse().toArray()
    const withStats = await Promise.all(list.map(async c => {
      const cards = await db.cards.where('course_id').equals(c.id!).count()
      const weak = await db.cards.where('course_id').equals(c.id!).filter(x => x.mastery !== null && x.mastery < 60).count()
      return { ...c, cards, weak }
    }))
    setCourses(withStats)
  }

  useEffect(() => { void refresh() }, [])

  const create = async () => {
    if (!name.trim()) return
    const id = await db.courses.add({
      name: name.trim(), term: term.trim(), color, created_at: Date.now(),
    })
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

  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <header className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-ink">课程库</h1>
          <p className="mt-0.5 text-sm text-sub">把一学期的课件变成能背、能测、能补的复习包</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>
          <FileUp size={16} strokeWidth={1.8} />
          导入课件
        </button>
      </header>

      {courses.length === 0 ? (
        <EmptyState
          title="还没有课程，点右上角导入课件"
          hint="支持文本型 PDF（PPT 请先另存为 PDF）。也可以先载入示例数据体验完整流程。"
          action={
            <button className="btn-secondary" onClick={loadDemo}>
              <Database size={15} strokeWidth={1.8} />
              载入示例数据
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {courses.map(c => (
            <div key={c.id} className="group card-surface flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="h-8 w-1.5 rounded-full" style={{ background: c.color }} />
                  <div>
                    <Link to={`/course/${c.id}`} className="text-base font-medium text-ink hover:text-primary">
                      {c.name}
                    </Link>
                    <p className="text-xs text-sub">{c.term}</p>
                  </div>
                </div>
                <button
                  className="text-sub opacity-0 transition-opacity hover:text-danger group-hover:opacity-100"
                  onClick={() => void remove(c)}
                  title="删除课程"
                >
                  <Trash2 size={16} strokeWidth={1.8} />
                </button>
              </div>
              <div className="flex items-center justify-between text-sm text-sub">
                <span>{c.cards} 张卡片{c.weak > 0 ? `，${c.weak} 张薄弱` : ''}</span>
                <Link to={`/course/${c.id}`} className="inline-flex items-center gap-1 font-medium text-primary">
                  进入 <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setShowCreate(false)}>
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
                  <button key={c} onClick={() => setColor(c)}
                    className={`h-8 w-8 rounded-card border-2 ${color === c ? 'border-ink' : 'border-transparent'}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button className="btn-ghost" onClick={() => setShowCreate(false)}>取消</button>
              <button className="btn-primary" onClick={() => void create()}>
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
