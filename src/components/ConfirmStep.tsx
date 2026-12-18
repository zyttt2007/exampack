import { useState } from 'react'
import { Check, X, Pencil } from 'lucide-react'
import type { RawCard } from '../services/pipeline'
import { EmptyState } from './common'

export type ConfirmStatus = 'accept' | 'edit' | 'reject'
export interface ConfirmItem { card: RawCard; fileIdx: number; status: ConfirmStatus }

/** 步骤 4：生成结果人工确认。只有接受的卡片才会入库。 */
export function ConfirmStep({ items, onChange, onDone, onBack, busy }: {
  items: ConfirmItem[]
  onChange: (items: ConfirmItem[]) => void
  onDone: () => void
  onBack: () => void
  busy: boolean
}) {
  const [editing, setEditing] = useState<number | null>(null)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const accepted = items.filter(x => x.status === 'accept').length

  const set = (i: number, patch: Partial<ConfirmItem>) =>
    onChange(items.map((x, xi) => (xi === i ? { ...x, ...patch } : x)))

  if (items.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState
          title="没有生成任何卡片"
          hint="可能是网络异常或该批文本太短。可重新导入，或稍后手动补卡。"
          action={<button className="btn-secondary" onClick={onBack}>返回重试</button>}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-sub">
          共生成 <span className="font-medium text-ink">{items.length}</span> 张，已接受
          <span className="font-medium text-primary"> {accepted}</span> 张，拒绝 {items.length - accepted} 张
        </p>
        <span className="text-xs text-sub">只有接受的卡片会入库</span>
      </div>

      {items.map((c, i) => (
        <div key={i} className={`card-surface space-y-2 ${c.status === 'reject' ? 'opacity-50' : ''}`}>
          {editing === i ? (
            <div className="space-y-3">
              <textarea className="input-base" rows={2} value={front} onChange={e => setFront(e.target.value)} />
              <textarea className="input-base" rows={4} value={back} onChange={e => setBack(e.target.value)} />
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" onClick={() => setEditing(null)}>取消</button>
                <button className="btn-primary" onClick={() => {
                  set(i, { card: { ...c.card, front, back }, status: 'accept' })
                  setEditing(null)
                }}>保存</button>
              </div>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{c.card.front}</p>
                <p className="mt-1 text-sm text-sub">{c.card.back}</p>
                <p className="mt-2 text-xs text-sub">{c.card.chapter} · 第 {c.card.page} 页</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button title="接受" className="rounded-card p-1.5 text-primary hover:bg-primary-soft"
                  onClick={() => set(i, { status: 'accept' })}>
                  <Check size={17} />
                </button>
                <button title="编辑" className="rounded-card p-1.5 text-sub hover:bg-primary-soft"
                  onClick={() => { setFront(c.card.front); setBack(c.card.back); setEditing(i) }}>
                  <Pencil size={16} />
                </button>
                <button title="拒绝" className="rounded-card p-1.5 text-danger hover:bg-danger/10"
                  onClick={() => set(i, { status: 'reject' })}>
                  <X size={17} />
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      <div className="flex justify-between pt-2">
        <button className="btn-ghost" disabled={busy} onClick={onBack}>返回</button>
        <button className="btn-primary" disabled={busy} onClick={onDone}>
          {accepted} 张入库
        </button>
      </div>
    </div>
  )
}
