import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, Clock3, CheckCircle2 } from 'lucide-react'
import { db } from '../db/db'
import type { Card, Course } from '../types'
import { dueCards } from '../services/stats'
import { reviewCard, GRADE_LABEL, type Grade } from '../services/scheduler'
import { MasteryBadge, EmptyState } from '../components/common'

const GRADES: Grade[] = ['again', 'hard', 'good', 'easy']

/** 今日复习：到期卡片 + 未测卡片，逐张翻面评分，支持键盘快捷键 */
export function Today() {
  const [courses, setCourses] = useState<Course[]>([])
  const [queue, setQueue] = useState<Card[]>([])
  const [idx, setIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [done, setDone] = useState(0)
  const [toast, setToast] = useState('')

  const load = async () => {
    setCourses(await db.courses.toArray())
    const q = await dueCards()
    setQueue(q)
    setIdx(0)
    setRevealed(false)
    setDone(0)
  }

  useEffect(() => { void load() }, [])

  const grade = useCallback(async (g: Grade) => {
    const card = queue[idx]
    if (!card || !revealed) return
    await reviewCard(card.id!, g)
    setToast(`已记录「${GRADE_LABEL[g]}」`)
    setTimeout(() => setToast(''), 1800)
    setDone(d => d + 1)
    setRevealed(false)
    const q = await dueCards()
    setQueue(q)
    if (idx >= q.length) setIdx(Math.max(0, q.length - 1))
  }, [queue, idx, revealed])

  // 键盘快捷键：空格翻面，1-4 评分
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (e.code === 'Space') { e.preventDefault(); setRevealed(true) }
      if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        void grade(GRADES[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, grade])

  const current = queue[idx]

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink"><Clock3 size={20} className="text-primary" strokeWidth={1.8} /> 今日复习</h1>
        <p className="mt-0.5 text-sm text-sub">到期卡片优先 · 空格翻面 · 按 1-4 评分 · 断网也能用</p>
      </header>

      {queue.length === 0 ? (
        <EmptyState
          title="今天没有到期的卡片"
          hint="所有卡片都复习完了，或者去自测一轮制造一些新的薄弱卡片。"
          action={<Link to="/" className="btn-primary">返回课程库</Link>}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm text-sub">
            <span>第 {idx + 1} / {queue.length} 张 · 本轮已完成 {done} 张</span>
            <button className="underline underline-offset-2" onClick={() => { setRevealed(false); setIdx(i => (i + 1) % queue.length) }}>跳过这张</button>
          </div>

          <div className="card-surface animate-slide-up space-y-5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-sub">{courses.find(c => c.id === current.course_id)?.name} · {current.chapter}</span>
              <MasteryBadge mastery={current.mastery} />
            </div>
            <p className="text-lg font-medium leading-relaxed">{current.front}</p>
            {!revealed ? (
              <button className="btn-primary w-full justify-center" onClick={() => setRevealed(true)}>
                <Eye size={16} strokeWidth={1.8} /> 显示答案 <kbd className="ml-1">空格</kbd>
              </button>
            ) : (
              <>
                <p className="border-t border-line pt-4 text-base leading-relaxed">{current.back}</p>
                <div>
                  <p className="mb-2 text-xs text-sub">记得怎样？评分后按遗忘曲线安排下次复习</p>
                  <div className="grid grid-cols-4 gap-2">
                    {GRADES.map((g, i) => (
                      <button key={g} onClick={() => void grade(g)}
                        className={`rounded-card border py-2 text-sm transition-transform hover:-translate-y-0.5 ${g === 'again' ? 'border-danger/40 text-danger' : g === 'hard' ? 'border-warn/40 text-warn' : 'border-primary/40 text-primary'}`}>
                        {GRADE_LABEL[g]} <kbd className="ml-1">{i + 1}</kbd>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {done > 0 && (
            <p className="flex items-center justify-center gap-2 text-sm text-primary"><CheckCircle2 size={15} /> 本轮已复习 {done} 张，队列实时缩短</p>
          )}
        </div>
      )}

      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 rounded-card bg-ink px-4 py-2 text-sm text-white shadow-pop">{toast}</div>
      )}
    </div>
  )
}
