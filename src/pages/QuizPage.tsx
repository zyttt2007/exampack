import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Play } from 'lucide-react'
import { db } from '../db/db'
import type { Card, Course, QuizItem, QuizSession } from '../types'
import { generateQuizQuestion, explainWrong, type QuizQuestion } from '../services/pipeline'
import { reviewCard, type Grade } from '../services/scheduler'
import { useSettings } from '../store/SettingsContext'
import { ErrorBanner, Spinner } from '../components/common'
import { QuizAnswer } from '../components/QuizAnswer'
import { QuizResult, type ResultItem } from '../components/QuizResult'

const QUIZ_SIZE = 5
type Phase = 'setup' | 'loading' | 'answering' | 'result'
interface RT { card: Card; question?: QuizQuestion; userAnswer?: number; isCorrect?: boolean; aiComment?: { reason: string; tip: string }; commentError?: boolean }

export function QuizPage() {
  const { id } = useParams()
  const courseId = Number(id)
  const { llm } = useSettings()
  const [course, setCourse] = useState<Course | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [phase, setPhase] = useState<Phase>('setup')
  const [scope, setScope] = useState<'all' | 'chapter' | 'weak'>('all')
  const [chapter, setChapter] = useState('all')
  const [mode, setMode] = useState<'ai' | 'self'>('self')
  const [items, setItems] = useState<RT[]>([])
  const [current, setCurrent] = useState(0)
  const [sessionId, setSessionId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [finalCards, setFinalCards] = useState<Card[]>([])

  useEffect(() => {
    void db.courses.get(courseId).then(c => setCourse(c ?? null))
    void db.cards.where('course_id').equals(courseId).toArray().then(setCards)
  }, [courseId])
  const chapters = useMemo(() => [...new Set(cards.map(c => c.chapter))], [cards])

  const pickCards = (): Card[] => {
    let pool = cards
    if (scope === 'chapter' && chapter !== 'all') pool = pool.filter(c => c.chapter === chapter)
    if (scope === 'weak') pool = pool.filter(c => c.mastery !== null && c.mastery < 60)
    if (scope === 'all') {
      const weak = pool.filter(c => c.mastery !== null && c.mastery < 60)
      const untested = pool.filter(c => c.mastery === null)
      const ok = pool.filter(c => (c.mastery ?? 0) >= 60)
      pool = [...weak, ...untested, ...ok]
    } else pool = [...pool].sort((a, b) => (a.mastery ?? 999) - (b.mastery ?? 999))
    return pool.slice(0, QUIZ_SIZE)
  }

  const start = async () => {
    const picked = pickCards()
    if (picked.length === 0) { setError('当前范围内没有卡片可选。'); return }
    setError('')
    const useAI = mode === 'ai' && !!llm
    const sid = await db.quiz_sessions.add({
      course_id: courseId, scope_type: scope, scope_value: chapter === 'all' ? undefined : chapter,
      mode: useAI ? 'ai' : 'self', started_at: Date.now(),
    } as QuizSession) as number
    setSessionId(sid); setItems(picked.map(c => ({ card: c }))); setCurrent(0); setRevealed(false)
    if (!useAI) { setPhase('answering'); return }
    setPhase('loading')
    const generated: RT[] = []
    for (const card of picked) {
      try { generated.push({ card, question: await generateQuizQuestion(llm!, card.front, card.back) }) }
      catch { generated.push({ card }) }
    }
    setItems(generated); setPhase('answering')
  }

  const persistAnswer = async (rt: RT, isCorrect: boolean, grade: Grade) => {
    const updated = await reviewCard(rt.card.id!, grade, sessionId ?? undefined)
    if (updated) setItems(prev => prev.map((x, i) => (i === current ? { ...x, card: updated } : x)))
    await db.quiz_items.add({
      session_id: sessionId!, card_id: rt.card.id!,
      question_text: rt.question ? rt.question.question : rt.card.front,
      options: rt.question?.options, correct_answer: rt.question?.answer,
      user_answer: rt.question ? rt.userAnswer ?? null : null,
      is_correct: isCorrect, is_appealed: false,
    } as QuizItem)
    if (!isCorrect && llm && rt.question) {
      try {
        const c = await explainWrong(llm, rt.question.question, rt.question.options[rt.question.answer],
          rt.question.options[rt.userAnswer ?? 0], rt.card.back)
        setItems(prev => prev.map((x, i) => (i === current ? { ...x, aiComment: c } : x)))
      } catch { setItems(prev => prev.map((x, i) => (i === current ? { ...x, commentError: true } : x))) }
    }
  }

  const answerMC = async (idx: number) => {
    const item = items[current]
    if (item.isCorrect !== undefined) return
    const isCorrect = idx === item.question!.answer
    setItems(prev => prev.map((x, i) => (i === current ? { ...x, userAnswer: idx, isCorrect } : x)))
    await persistAnswer({ ...item, userAnswer: idx }, isCorrect, isCorrect ? 'good' : 'again')
  }

  const selfGrade = async (g: Grade) => {
    const isCorrect = g !== 'again'
    // 用本轮已评分的完整快照收尾，避免最后一张因状态尚未合并而被漏计
    const settled = items.map((x, i) => (i === current ? { ...x, isCorrect } : x))
    setItems(settled)
    await persistAnswer(items[current], isCorrect, g)
    if (current < items.length - 1) {
      setCurrent(current + 1)
      setRevealed(false)
    } else void finish(settled)
  }

  const next = () => {
    if (current < items.length - 1) { setCurrent(current + 1); setRevealed(false) }
    else void finish()
  }

  const finish = async (allItems: RT[] = items) => {
    if (sessionId) {
      const correct = allItems.filter(x => x.isCorrect).length
      await db.quiz_sessions.update(sessionId, { ended_at: Date.now(), score: Math.round((correct / Math.max(1, allItems.length)) * 100) })
    }
    setFinalCards(await db.cards.where('course_id').equals(courseId).toArray())
    setPhase('result')
  }

  if (!course) return <div className="p-8 text-sm text-sub">课程不存在。</div>

  if (phase === 'result') {
    const ri: ResultItem[] = items.map(x => ({
      card: finalCards.find(c => c.id === x.card.id) ?? x.card,
      questionText: x.question ? x.question.question : x.card.front,
      isCorrect: !!x.isCorrect,
      correctText: x.question ? x.question.options[x.question.answer] : undefined,
      userText: x.question ? x.question.options[x.userAnswer ?? 0] : undefined,
      aiComment: x.aiComment, commentError: x.commentError,
    }))
    return (
      <div className="mx-auto max-w-2xl px-8 py-8">
        <h1 className="mb-8 text-xl font-semibold text-ink">自测结果 · {course.name}</h1>
        <QuizResult items={ri} courseId={courseId} onRetry={() => { setPhase('setup'); setItems([]); setCurrent(0) }} />
      </div>
    )
  }

  const item = items[current]

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <header className="mb-8">
        <h1 className="text-xl font-semibold text-ink">抽卡自测 · {course.name}</h1>
        <p className="mt-0.5 text-sm text-sub">固定 5 题，答完即止。答错的卡片会掉掌握度、进薄弱队列。</p>
      </header>

      {phase === 'setup' && (
        <div className="card-surface space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">出题范围</label>
            <div className="flex gap-2">
              {([['all', '全部卡片'], ['chapter', '按章节'], ['weak', '仅薄弱项']] as const).map(([v, label]) => (
                <button key={v} onClick={() => setScope(v)}
                  className={`rounded-card border px-4 py-2 text-sm ${scope === v ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub'}`}>{label}</button>
              ))}
            </div>
          </div>
          {scope === 'chapter' && (
            <select className="input-base" value={chapter} onChange={e => setChapter(e.target.value)}>
              <option value="all">选择章节</option>
              {chapters.map(ch => <option key={ch} value={ch}>{ch}</option>)}
            </select>
          )}
          <div>
            <label className="mb-2 block text-sm font-medium text-ink">出题方式</label>
            <div className="flex gap-2">
              <button onClick={() => setMode('ai')} disabled={!llm}
                className={`rounded-card border px-4 py-2 text-sm ${mode === 'ai' ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub'} ${!llm ? 'cursor-not-allowed opacity-40' : ''}`}>
                AI 出选择题{!llm && '（未配置）'}
              </button>
              <button onClick={() => setMode('self')}
                className={`rounded-card border px-4 py-2 text-sm ${mode === 'self' ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub'}`}>
                翻卡自评（断网可用）
              </button>
            </div>
          </div>
          {error && <ErrorBanner message={error} />}
          <button className="btn-primary w-full justify-center" onClick={() => void start()}>
            <Play size={15} strokeWidth={1.8} /> 开始自测
          </button>
        </div>
      )}

      {phase === 'loading' && (
        <div className="card-surface flex flex-col items-center gap-4 py-16">
          <Spinner text="正在出题…" />
          <p className="text-xs text-sub">题目内容只来自你的卡片</p>
          <button className="btn-ghost" onClick={() => { setMode('self'); setPhase('setup') }}>网络异常？切换为仅复习模式</button>
        </div>
      )}

      {phase === 'answering' && item && (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-sm text-sub">
            <span>第 {current + 1} / {items.length} 题</span>
            <div className="flex gap-1">
              {items.map((x, i) => (
                <span key={i} className={`h-2 w-6 rounded-full ${x.isCorrect === undefined ? (i === current ? 'bg-primary' : 'bg-line') : x.isCorrect ? 'bg-primary/60' : 'bg-danger/60'}`} />
              ))}
            </div>
          </div>
          <QuizAnswer
            ui={{
              questionText: item.question ? item.question.question : item.card.front,
              options: item.question?.options,
              answer: item.question?.answer,
              userAnswer: item.userAnswer,
              isCorrect: item.isCorrect,
              cardBack: item.card.back,
              aiComment: item.aiComment,
              commentError: item.commentError,
            }}
            revealed={revealed}
            onReveal={() => setRevealed(true)}
            onPick={i => void answerMC(i)}
            onSelf={g => void selfGrade(g)}
            onNext={() => next()}
            isLast={current === items.length - 1}
          />
        </div>
      )}
    </div>
  )
}
