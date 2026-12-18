import type { ReactNode } from 'react'
import { AlertCircle, CheckCircle2, FileQuestion } from 'lucide-react'
import type { Card } from '../types'

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-card border border-dashed border-line bg-white/60 px-6 py-16 text-center">
      <FileQuestion size={40} strokeWidth={1.4} className="mb-4 text-sub" />
      <p className="text-base font-medium text-ink">{title}</p>
      {hint && <p className="mt-1 text-sm text-sub">{hint}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function masteryLevel(mastery: number | null): { label: string; cls: string; bar: string } {
  if (mastery === null) return { label: '未测', cls: 'bg-line/60 text-sub', bar: 'bg-line' }
  if (mastery < 60) return { label: '薄弱', cls: 'bg-danger/10 text-danger', bar: 'bg-danger' }
  if (mastery < 80) return { label: '一般', cls: 'bg-warn/10 text-warn', bar: 'bg-warn' }
  return { label: '掌握', cls: 'bg-primary-soft text-primary', bar: 'bg-primary' }
}

export function MasteryBadge({ mastery }: { mastery: number | null }) {
  const lv = masteryLevel(mastery)
  return (
    <span className={`tag ${lv.cls}`}>
      {lv.label}{mastery !== null ? ` ${mastery}%` : ''}
    </span>
  )
}

export function MasteryBar({ mastery }: { mastery: number | null }) {
  const lv = masteryLevel(mastery)
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-line">
      <div className={`h-full rounded-full ${lv.bar}`} style={{ width: `${mastery ?? 0}%` }} />
    </div>
  )
}

export function StatTile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <p className="text-xs text-sub">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-sub">{sub}</p>}
    </div>
  )
}

export function StepBar({ steps, current }: { steps: string[]; current: number }) {
  return (
    <div className="flex items-center gap-2">
      {steps.map((s, i) => (
        <div key={s} className="flex items-center gap-2">
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
              i < current ? 'bg-primary text-white' : i === current ? 'bg-primary text-white ring-4 ring-primary-soft' : 'bg-line text-sub'
            }`}
          >
            {i < current ? <CheckCircle2 size={14} /> : i + 1}
          </span>
          <span className={`text-sm ${i === current ? 'font-medium text-ink' : 'text-sub'}`}>{s}</span>
          {i < steps.length - 1 && <span className="mx-1 h-px w-8 bg-line" />}
        </div>
      ))}
    </div>
  )
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-card border border-danger/30 bg-danger/5 p-4">
      <AlertCircle size={18} className="mt-0.5 shrink-0 text-danger" />
      <div className="flex-1">
        <p className="text-sm text-danger">{message}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-2 text-xs font-medium text-danger underline underline-offset-2">
            重试
          </button>
        )}
      </div>
    </div>
  )
}

export function FlagBadge({ card }: { card: Card }) {
  if (!card.flagged) return null
  const isWrong = card.flagged_reason === 'wrong'
  return (
    <span className={`tag ${isWrong ? 'bg-danger/10 text-danger' : 'bg-warn/10 text-warn'}`}>
      {isWrong ? '卡片有错' : '没看懂'}
    </span>
  )
}

export function Spinner({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-sub">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-primary" />
      {text}
    </div>
  )
}
