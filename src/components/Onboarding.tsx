import { useState } from 'react'
import { FileUp, Wand2, CalendarCheck2, ArrowRight } from 'lucide-react'
import { seedDemoData } from '../db/seed'
import './onboarding.css'

/* ============================================================
   首次使用引导（指南要求：第一次打开有引导或示例数据）
   - 只出现一次，localStorage 记录 exampack.onboarded
   - 一键载入示例数据（带加载与失败反馈），或自己开始
   - 三步说明依次浮入；降低动态偏好时直接呈现
   ============================================================ */

const KEY = 'exampack.onboarded'

const STEPS = [
  { icon: FileUp, title: '导入课件', text: '新建一门课程，把 PDF 课件丢进来。' },
  { icon: Wand2, title: 'AI 抽卡，你来确认', text: '模型按原文出题卡，你勾选、修改后才入库。' },
  { icon: CalendarCheck2, title: '复习与自测', text: '到期卡片进今日复习，答错的进薄弱队列优先回补。' },
]

export function Onboarding({ onSeeded }: { onSeeded?: () => void }) {
  // 只在首次打开时显示；读 localStorage 失败时按"已看过"处理，不挡住使用
  const [visible, setVisible] = useState(() => {
    try { return !localStorage.getItem(KEY) } catch { return false }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!visible) return null

  const done = () => {
    try { localStorage.setItem(KEY, '1') } catch { /* 隐私模式下不写也不影响使用 */ }
    setVisible(false)
  }

  const loadDemo = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await seedDemoData()
      onSeeded?.()
      done()
    } catch (e) {
      setError(`示例数据载入失败：${e instanceof Error ? e.message : String(e)}。可以重试，或点「我自己开始」手动新建课程。`)
      setBusy(false)
    }
  }

  return (
    <div className="ob-mask" role="dialog" aria-modal="true" aria-label="首次使用引导">
      <div className="ob-card">
        <p className="text-xs text-sub">欢迎使用 ExamPack</p>
        <h2 className="mt-1 text-lg font-semibold text-ink">把一份课件，变成一套记得住的复习</h2>
        <p className="mt-2 text-sm leading-relaxed text-sub">
          第一次来只需要知道三件事：
        </p>

        <ol className="mt-4 space-y-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="ob-step" style={{ animationDelay: `${120 + i * 120}ms` }}>
              <span className="ob-step-icon"><s.icon size={17} strokeWidth={1.8} /></span>
              <div>
                <p className="text-sm text-ink">{i + 1}. {s.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-sub">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>

        {error && <p className="mt-3 text-xs leading-relaxed text-danger">{error}</p>}

        <div className="mt-5 flex flex-col gap-2">
          <button className="btn-primary w-full justify-center" onClick={loadDemo} disabled={busy}>
            {busy ? '正在载入示例数据…' : '载入示例数据，直接看看'}
            {!busy && <ArrowRight size={15} />}
          </button>
          <button className="btn-ghost w-full justify-center text-sm" onClick={done} disabled={busy}>
            我自己开始
          </button>
        </div>
        <p className="mt-3 text-center text-xs text-sub">
          只提示这一次。示例数据之后可在「设置 → 数据」里清空。
        </p>
      </div>
    </div>
  )
}
