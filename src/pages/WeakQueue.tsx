import { useCallback, useEffect, useState } from 'react'
import { Eye, Flame } from 'lucide-react'
import { db } from '../db/db'
import type { Card, Course } from '../types'
import { weakCards, reviewCard, GRADE_LABEL, type Grade } from '../services/scheduler'
import { MasteryBadge, EmptyState } from '../components/common'

/** 薄弱队列：只有掌握度 <60 的卡，按最可能遗忘排序。复习达标自动出队，队列变短。 */
export function WeakQueue() {
  const [courses, setCourses] = useState<Course[]>([])
  const [filterCourse, setFilterCourse] = useState<number | 'all'>('all')
  const [queue, setQueue] = useState<Card[]>([])
  const [idx, setIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [toast, setToast] = useState('')

  const load = async () => {
    setCourses(await db.courses.toArray())
    const q = await weakCards(filterCourse === 'all' ? undefined : filterCourse)
    setQueue(q)
    setIdx(0)
    setRevealed(false)
  }

  useEffect(() => { void load() }, [filterCourse])

  const current = queue[idx]

  const grade = useCallback(async (g: Grade) => {
    if (!current) return
    await reviewCard(current.id!, g)
    setToast(`已记录「${GRADE_LABEL[g]}」`)
    setTimeout(() => setToast(''), 2000)
    setRevealed(false)
    const q = await weakCards(filterCourse === 'all' ? undefined : filterCourse)
    setQueue(q)
    if (idx >= q.length) setIdx(Math.max(0, q.length - 1))
  }, [current, filterCourse, idx])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if (e.code === 'Space') { e.preventDefault(); setRevealed(true) }
      if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        void grade((['again', 'hard', 'good', 'easy'] as Grade[])[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, grade])

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <header className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
            <Flame size={20} className="text-danger" strokeWidth={1.8} /> 薄弱队列
          </h1>
          <p className="mt-0.5 text-sm text-sub">只有掌握度低于 60 的卡片 · 排在最可能忘的前面 · 断网也能复习</p>
        </div>
        <select className="input-base w-36" value={String(filterCourse)} onChange={e => setFilterCourse(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">全部课程</option>
          {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </header>

      {queue.length === 0 ? (
        <EmptyState
          title="没有薄弱卡片"
          hint="掌握度低于 60 的卡片会出现在这里。答错自测、复习评「重来」都会让卡片掉进队列。"
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm text-sub">
            <span>第 {idx + 1} / {queue.length} 张</span>
            <button className="underline underline-offset-2" onClick={() => setIdx(i => (i + 1) % queue.length)}>跳过这张</button>
          </div>

          <div className="card-surface space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-sub">{current.chapter}</span>
              <MasteryBadge mastery={current.mastery} />
            </div>
            <p className="text-lg font-medium leading-relaxed">{current.front}</p>
            {!revealed ? (
              <button className="btn-primary w-full justify-center" onClick={() => setRevealed(true)}>
                <Eye size={16} strokeWidth={1.8} /> 显示答案
              </button>
            ) : (
              <>
                <p className="border-t border-line pt-4 text-base leading-relaxed">{current.back}</p>
                <div>
                  <p className="mb-2 text-xs text-sub">记得怎样？评分后掌握度刷新，达到 60 自动出队</p>
                  <div className="grid grid-cols-4 gap-2">
                    {(['again', 'hard', 'good', 'easy'] as Grade[]).map(g => (
                      <button key={g} onClick={() => void grade(g)}
                        className={`rounded-card border py-2 text-sm ${g === 'again' ? 'border-danger/40 text-danger' : g === 'hard' ? 'border-warn/40 text-warn' : 'border-primary/40 text-primary'}`}>
                        {GRADE_LABEL[g]}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 rounded-card bg-ink px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
