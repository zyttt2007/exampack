import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Eye, Pencil, Trash2, Flag, BookOpen, ArrowLeft } from 'lucide-react'
import { db, notifyDataChanged } from '../db/db'
import type { Card } from '../types'
import { reviewCard, GRADE_LABEL, type Grade } from '../services/scheduler'
import { MasteryBadge, FlagBadge, EmptyState } from '../components/common'

const GRADES: Grade[] = ['again', 'hard', 'good', 'easy']

export function CardDetail() {
  const { cardId } = useParams()
  const id = Number(cardId)
  const navigate = useNavigate()

  const [card, setCard] = useState<Card | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [chapter, setChapter] = useState('')
  const [toast, setToast] = useState('')

  const reload = () => { void db.cards.get(id).then(c => setCard(c ?? null)) }
  useEffect(() => { setRevealed(false); setEditing(false); reload() }, [id])

  const onGrade = useCallback(async (g: Grade) => {
    const updated = await reviewCard(id, g)
    setCard(updated)
    setRevealed(false)
    setToast(`已记录「${GRADE_LABEL[g]}」，${updated ? `掌握度刷新为 ${updated.mastery}%` : ''}`)
    setTimeout(() => setToast(''), 2500)
  }, [id])

  // 键盘快捷键：空格翻面，1-4 评分
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || editing) return
      if (e.code === 'Space') { e.preventDefault(); setRevealed(true) }
      if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        void onGrade(GRADES[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, editing, onGrade])

  const save = async () => {
    if (!card || !front.trim() || !back.trim()) return
    await db.cards.update(card.id!, { front: front.trim(), back: back.trim(), chapter: chapter.trim() || card.chapter, updated_at: Date.now() })
    notifyDataChanged()
    setEditing(false)
    reload()
  }

  const remove = async () => {
    if (!card || !confirm('删除这张卡片？连同复习记录一起删除，不可恢复。')) return
    await db.transaction('rw', [db.cards, db.review_logs], async () => {
      await db.cards.delete(card.id!)
      await db.review_logs.where('card_id').equals(card.id!).delete()
    })
    notifyDataChanged()
    navigate(`/course/${card.course_id}`)
  }

  const setFlag = async (reason: 'unclear' | 'wrong') => {
    if (!card) return
    const active = card.flagged && card.flagged_reason === reason
    const next = active
      ? { flagged: false, flagged_reason: null }
      : { flagged: true, flagged_reason: reason }
    await db.cards.update(card.id!, next)
    notifyDataChanged()
    reload()
  }

  if (!card) return <div className="p-8"><EmptyState title="卡片不存在" hint="可能已被删除。" /></div>

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <div className="mb-4 flex items-center justify-between">
        <Link to={`/course/${card.course_id}`} className="btn-ghost -ml-4">
          <ArrowLeft size={15} strokeWidth={1.8} /> 返回列表
        </Link>
        <div className="flex items-center gap-2">
          <MasteryBadge mastery={card.mastery} />
          <FlagBadge card={card} />
        </div>
      </div>

      <div className="card-surface space-y-6">
        <div className="text-xs text-sub">
          {card.chapter}{card.page_number ? ` · 第 ${card.page_number} 页` : ''} · 复习 {card.reps} 次
        </div>

        {editing ? (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-sm text-sub">正面</label>
              <textarea className="input-base" rows={2} value={front} onChange={e => setFront(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">背面</label>
              <textarea className="input-base" rows={5} value={back} onChange={e => setBack(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">章节</label>
              <input className="input-base" value={chapter} onChange={e => setChapter(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setEditing(false)}>取消</button>
              <button className="btn-primary" onClick={() => void save()}>保存</button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs text-sub">正面 · 先自己回忆，再翻面</p>
              <p className="mt-2 text-lg font-medium leading-relaxed text-ink">{card.front}</p>
            </div>

            {revealed ? (
              <div className="border-t border-line pt-4">
                <p className="text-xs text-sub">背面</p>
                <p className="mt-2 text-base leading-relaxed text-ink">{card.back}</p>
                {card.source_excerpt && (
                  <div className="mt-4 rounded-card bg-bg p-4">
                    <p className="mb-1 flex items-center gap-1.5 text-xs text-sub">
                      <BookOpen size={13} strokeWidth={1.8} /> 原文对照（{card.page_number ? `第 ${card.page_number} 页` : '来源页'}
                      ，桌面版支持点开回看原页）
                    </p>
                    <p className="text-sm leading-relaxed text-sub">{card.source_excerpt}</p>
                  </div>
                )}
              </div>
            ) : (
              <button className="btn-primary w-full justify-center" onClick={() => setRevealed(true)}>
                <Eye size={16} strokeWidth={1.8} /> 显示答案
              </button>
            )}

            {revealed && (
              <div>
                <p className="mb-2 text-xs text-sub">这张卡你记得怎样？</p>
                <div className="grid grid-cols-4 gap-2">
                  {GRADES.map((g, i) => (
                    <button key={g} onClick={() => void onGrade(g)}
                      className={`rounded-card border py-2 text-sm transition-transform hover:-translate-y-0.5 ${
                        g === 'again' ? 'border-danger/40 text-danger hover:bg-danger/5'
                        : g === 'hard' ? 'border-warn/40 text-warn hover:bg-warn/5'
                        : 'border-primary/40 text-primary hover:bg-primary-soft'
                      }`}>
                      {GRADE_LABEL[g]} <kbd className="ml-1">{i + 1}</kbd>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <span className="mr-1 text-xs text-sub">标记</span>
          <button
            className={`btn-ghost px-3 text-xs ${card.flagged && card.flagged_reason !== 'wrong' ? 'bg-warn/10 text-warn' : ''}`}
            title={card.flagged && card.flagged_reason !== 'wrong' ? '再次点击取消标记' : '标记为需要再讲一遍'}
            onClick={() => void setFlag('unclear')}
          >
            <Flag size={14} strokeWidth={1.8} /> 没看懂
          </button>
          <button
            className={`btn-ghost px-3 text-xs ${card.flagged && card.flagged_reason === 'wrong' ? 'bg-danger/10 text-danger' : ''}`}
            title={card.flagged && card.flagged_reason === 'wrong' ? '再次点击取消标记' : '标记为卡片内容可能有误'}
            onClick={() => void setFlag('wrong')}
          >
            <Flag size={14} strokeWidth={1.8} /> 卡片有错
          </button>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => { setFront(card.front); setBack(card.back); setChapter(card.chapter); setEditing(true) }}>
            <Pencil size={15} strokeWidth={1.8} /> 编辑
          </button>
          <button className="btn-ghost text-danger" onClick={() => void remove()}>
            <Trash2 size={15} strokeWidth={1.8} /> 删除
          </button>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 rounded-card bg-ink px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  )
}
