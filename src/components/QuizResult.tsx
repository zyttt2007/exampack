import { Check, X, RotateCcw, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { Card } from '../types'
import { MasteryBadge } from './common'

export interface ResultItem {
  card: Card
  questionText: string
  isCorrect: boolean
  correctText?: string
  userText?: string
  aiComment?: { reason: string; tip: string }
  commentError?: boolean
}

/** 判分与讲解页：得分、逐题对错、AI 错因、掌握度变化、再来一轮 */
export function QuizResult({ items, courseId, onRetry }: {
  items: ResultItem[]
  courseId: number
  onRetry: () => void
}) {
  const navigate = useNavigate()
  const correct = items.filter(x => x.isCorrect).length

  return (
    <div className="space-y-6">
      <div className="card-surface text-center">
        <p className="text-4xl font-semibold text-primary">{correct} / {items.length}</p>
        <p className="mt-1 text-sm text-sub">答错的卡片掌握度已下降并进入薄弱队列</p>
      </div>

      {items.map((x, i) => (
        <div key={i} className={`card-surface space-y-2 ${x.isCorrect ? '' : 'border-danger/30'}`}>
          <div className="flex items-start justify-between gap-3">
            <p className="flex-1 text-sm font-medium text-ink">{x.questionText}</p>
            {x.isCorrect
              ? <Check size={17} className="shrink-0 text-primary" />
              : <X size={17} className="shrink-0 text-danger" />}
          </div>
          {!x.isCorrect && (
            <div className="space-y-1 text-sm">
              {x.userText && <p className="text-danger">你的答案：{x.userText}</p>}
              {x.correctText && <p className="text-primary">正确答案：{x.correctText}</p>}
              {x.aiComment ? (
                <div className="mt-2 rounded-card bg-bg p-3">
                  <p className="text-sm text-ink">{x.aiComment.reason}</p>
                  <p className="mt-1 text-xs text-primary">{x.aiComment.tip}</p>
                </div>
              ) : x.commentError ? (
                <p className="mt-1 text-xs text-sub">AI 讲解加载失败，可稍后重试或先看卡片。</p>
              ) : (
                <p className="mt-1 text-xs text-sub">（未配置 AI 或讲解未生成，可翻卡片原文）</p>
              )}
            </div>
          )}
          <div className="flex items-center justify-between border-t border-line pt-2">
            <span className="text-xs text-sub">{x.card.chapter}</span>
            <div className="flex items-center gap-2">
              <MasteryBadge mastery={x.card.mastery} />
              <button className="text-xs text-primary underline underline-offset-2"
                onClick={() => navigate(`/card/${x.card.id}`)}>看卡片</button>
            </div>
          </div>
        </div>
      ))}

      <div className="flex justify-between">
        <button className="btn-secondary" onClick={onRetry}>
          <RotateCcw size={15} strokeWidth={1.8} /> 再来一轮
        </button>
        <button className="btn-primary" onClick={() => navigate(`/course/${courseId}`)}>
          返回课程 <ArrowRight size={15} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
