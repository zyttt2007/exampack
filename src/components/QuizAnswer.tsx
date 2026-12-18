import { Check, X } from 'lucide-react'
import type { Grade } from '../services/scheduler'
import { GRADE_LABEL } from '../services/scheduler'
import { Spinner } from './common'

export interface AnswerUI {
  questionText: string
  options?: string[]
  answer?: number
  userAnswer?: number
  isCorrect?: boolean
  cardBack: string
  aiComment?: { reason: string; tip: string }
  commentError?: boolean
}

/** 自测答题卡：AI 选择题模式 或 翻卡自评模式 */
export function QuizAnswer({ ui, revealed, onReveal, onPick, onSelf, onNext, isLast }: {
  ui: AnswerUI
  revealed: boolean
  onReveal: () => void
  onPick: (idx: number) => void
  onSelf: (g: Grade) => void
  onNext: () => void
  isLast: boolean
}) {
  const answered = ui.isCorrect !== undefined
  const isMC = !!ui.options

  return (
    <div className="card-surface space-y-5">
      <p className="text-lg font-medium leading-relaxed">{ui.questionText}</p>

      {isMC ? (
        <div className="space-y-2">
          {ui.options!.map((opt, i) => {
            const isRight = i === ui.answer
            const isPicked = i === ui.userAnswer
            return (
              <button key={i} disabled={answered} onClick={() => onPick(i)}
                className={`flex w-full items-center gap-3 rounded-card border px-4 py-3 text-left text-sm transition-colors ${
                  !answered ? 'border-line hover:border-primary hover:bg-primary-soft'
                  : isRight ? 'border-primary bg-primary-soft'
                  : isPicked ? 'border-danger bg-danger/5' : 'border-line opacity-60'
                }`}>
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs">
                  {String.fromCharCode(65 + i)}
                </span>
                <span className="flex-1">{opt}</span>
                {answered && isRight && <Check size={16} className="text-primary" />}
                {answered && isPicked && !isRight && <X size={16} className="text-danger" />}
              </button>
            )
          })}
        </div>
      ) : !revealed ? (
        <button className="btn-primary w-full justify-center" onClick={onReveal}>显示答案，自己回忆</button>
      ) : (
        <div className="rounded-card bg-bg p-4 text-sm leading-relaxed">{ui.cardBack}</div>
      )}

      {!isMC && revealed && (
        <div>
          <p className="mb-2 text-xs text-sub">回忆得怎样？</p>
          <div className="grid grid-cols-4 gap-2">
            {(['again', 'hard', 'good', 'easy'] as Grade[]).map(g => (
              <button key={g} onClick={() => onSelf(g)}
                className={`rounded-card border py-2 text-sm ${g === 'again' ? 'border-danger/40 text-danger' : g === 'hard' ? 'border-warn/40 text-warn' : 'border-primary/40 text-primary'}`}>
                {GRADE_LABEL[g]}
              </button>
            ))}
          </div>
        </div>
      )}

      {answered && isMC && (
        <div className="space-y-3 border-t border-line pt-4">
          {ui.aiComment ? (
            <div className="rounded-card bg-bg p-4">
              <p className="text-sm text-ink">{ui.aiComment.reason}</p>
              <p className="mt-1 text-xs text-primary">{ui.aiComment.tip}</p>
            </div>
          ) : ui.commentError ? (
            <p className="text-xs text-sub">AI 讲解加载失败，可稍后重试或先看卡片。</p>
          ) : !ui.isCorrect ? (
            <Spinner text="AI 正在讲错因…" />
          ) : null}
          <div className="flex justify-end">
            <button className="btn-primary" onClick={onNext}>{isLast ? '查看结果' : '下一题'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
