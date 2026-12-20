import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Play, Square, Download, MousePointer2 } from 'lucide-react'
import { db, subscribeDataChanged } from '../db/db'
import { countDueCards } from '../services/study'
import { studyStreak } from '../services/stats'
import { ErrorBanner } from '../components/common'
import { SCENES, type Tone } from './starmap/scenes'
import { SceneCanvas, type SceneCanvasHandle } from './starmap/SceneCanvas'
import './starmap.css'

/* ============================================================
   知识星图页：功能结构图 / AI 流程图 双视图
   - 3D 场景由 SceneCanvas 渲染，本文件负责数据、侧栏与讲解卡
   - 自动导览用于演示；导出 PNG 可直接作为说明文档插图
   ============================================================ */

const KIND_LABEL = { module: '模块', code: '代码决定', ai: '模型决定', human: '人决定' } as const
const KIND_TAG_CLASS = { module: 'sm-tag-module', code: 'sm-tag-code', ai: 'sm-tag-ai', human: 'sm-tag-human' } as const

export function StarMap() {
  const navigate = useNavigate()
  const canvasRef = useRef<SceneCanvasHandle>(null)
  const routeRef = useRef<Record<string, string>>({})
  const [sceneId, setSceneId] = useState<'modules' | 'ai'>('modules')
  const scene = SCENES.find(s => s.id === sceneId) ?? SCENES[0]

  const [counts, setCounts] = useState<Record<string, string>>({})
  const [empty, setEmpty] = useState(false)
  const [error, setError] = useState('')
  const [focus, setFocus] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [touring, setTouring] = useState(false)
  const [tourNode, setTourNode] = useState<string | null>(null)

  /* ---------- 模块视图的真实计数（失败可重试） ---------- */
  const load = async () => {
    try {
      const [courses, cards, due, weak, materials, quizzes, streak] = await Promise.all([
        db.courses.count(), db.cards.count(), countDueCards(),
        db.cards.filter(c => c.mastery !== null && c.mastery < 60).count(),
        db.materials.count(), db.quiz_sessions.count(), studyStreak(),
      ])
      const first = await db.courses.orderBy('created_at').reverse().first()
      const base = first ? `/course/${first.id}` : '/'
      routeRef.current = {
        hub: '/', imp: first ? `${base}/import` : '/', cards: '/', review: '/review',
        quiz: first ? `${base}/quiz` : '/', weak: '/weak', today: '/today',
        search: '/search', settings: '/settings',
      }
      setCounts({
        hub: `${courses} 门课程`, imp: `${materials} 份课件`, cards: `${cards} 张卡片`,
        review: `${due} 张到期`, quiz: `${quizzes} 次自测`, weak: `${weak} 张待补`,
        today: streak > 0 ? `连续 ${streak} 天` : '今天开始', search: 'Ctrl + K', settings: '',
      })
      setEmpty(courses === 0)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : '读取本地数据失败')
    }
  }
  useEffect(() => {
    void load()
    return subscribeDataChanged(() => void load())
  }, [])

  const switchScene = (id: 'modules' | 'ai') => {
    setSceneId(id)
    setSelected(null)
    setFocus(null)
    setTourNode(null)
  }

  const onSelect = (id: string) => {
    if (scene.id === 'modules') navigate(routeRef.current[id] ?? '/')
    else setSelected(id) // AI 流程节点不跳转，展开步骤说明
  }

  const activeId = tourNode ?? selected ?? focus
  const activeNode = scene.nodes.find(n => n.id === activeId) ?? null
  const activeLinks = activeNode
    ? scene.links.filter(l => l.from === activeNode.id || l.to === activeNode.id)
    : []

  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">知识星图</h1>
          <p className="mt-1 max-w-xl text-sm text-sub">{scene.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="sm-seg" role="tablist" aria-label="星图视图">
            {SCENES.map(s => (
              <button key={s.id} role="tab" aria-selected={sceneId === s.id}
                className={`sm-seg-btn${sceneId === s.id ? ' is-active' : ''}`}
                onClick={() => switchScene(s.id)}>
                {s.title}
              </button>
            ))}
          </div>
          <button className={`btn-secondary${touring ? ' is-on' : ''}`}
            onClick={() => setTouring(t => !t)} aria-pressed={touring}>
            {touring ? <Square size={14} /> : <Play size={14} />}
            {touring ? '结束导览' : '自动导览'}
          </button>
          <button className="btn-secondary" onClick={() => canvasRef.current?.exportPNG()}>
            <Download size={14} /> 导出 PNG
          </button>
        </div>
      </header>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={`星图数据读取失败：${error}`} onRetry={() => void load()} />
        </div>
      )}
      {empty && scene.id === 'modules' && (
        <div className="mb-4 rounded-card border border-dashed border-line bg-surface/60 px-5 py-4 text-sm text-sub">
          还没有课程。点左侧「载入示例数据」体验完整流程，或
          <button onClick={() => navigate('/')} className="ml-1 text-primary hover:underline">去课程库新建课程</button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative h-[560px] overflow-hidden rounded-card border border-line bg-surface shadow-soft">
          <SceneCanvas ref={canvasRef} scene={scene}
            captions={scene.id === 'modules' ? counts : undefined}
            focusId={focus} onFocus={setFocus} onSelect={onSelect}
            touring={touring} onTourNode={setTourNode} />

          {/* 图例 */}
          <div className="pointer-events-none absolute left-4 top-3 flex flex-wrap gap-x-4 gap-y-1">
            {scene.legend.map(g => (
              <span key={g.label} className="flex items-center gap-1.5 text-xs text-sub">
                <span className={`sm-dot sm-tone-${g.tone}`} />{g.label}
              </span>
            ))}
          </div>

          {/* 节点讲解卡：悬停 / 导览 / 点选时出现 */}
          {activeNode && (
            <div className="sm-infocard" role="status">
              <div className="mb-1 flex items-center gap-2">
                <span className={`sm-tag ${KIND_TAG_CLASS[activeNode.kind]}`}>{KIND_LABEL[activeNode.kind]}</span>
                <span className="text-sm text-ink">{activeNode.label}</span>
              </div>
              <p className="text-xs leading-relaxed text-sub">{activeNode.desc}</p>
              {activeLinks.length > 0 && (
                <ul className="mt-2 space-y-1 border-t border-line pt-2 text-xs text-sub">
                  {activeLinks.map(l => {
                    const name = (id: string) => scene.nodes.find(n => n.id === id)?.label ?? id
                    return <li key={`${l.from}-${l.to}`}>{name(l.from)} → {name(l.to)}：{l.label}</li>
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="pointer-events-none absolute bottom-3 right-4 flex items-center gap-1.5 text-xs text-sub">
            <MousePointer2 size={12} />
            {scene.id === 'modules' ? '拖拽旋转 · 点击进入' : '拖拽旋转 · 点击看步骤说明'}
          </div>
        </div>

        <aside className="space-y-4">
          <section className="rounded-card border border-line bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-ink">
              {scene.id === 'modules' ? '模块' : '流程步骤'}
            </h2>
            <ul className="space-y-1">
              {scene.nodes.map(n => (
                <li key={n.id}>
                  <button
                    onClick={() => onSelect(n.id)}
                    onMouseEnter={() => setFocus(n.id)}
                    onMouseLeave={() => setFocus(null)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
                      activeId === n.id ? 'bg-primary-soft text-primary' : 'text-ink hover:bg-primary-soft'
                    }`}
                  >
                    <span className={`sm-dot sm-tone-${n.tone}`} />
                    <span className="flex-1">{n.label}</span>
                    {scene.id === 'modules'
                      ? counts[n.id] && <span className="text-xs text-sub">{counts[n.id]}</span>
                      : <span className={`sm-tag ${KIND_TAG_CLASS[n.kind]}`}>{KIND_LABEL[n.kind]}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-card border border-line bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-ink">
              {scene.id === 'modules' ? '模块之间怎么配合' : '步骤之间怎么衔接'}
            </h2>
            <ul className="space-y-2 text-xs leading-relaxed text-sub">
              {scene.links.map(f => {
                const name = (id: string) => scene.nodes.find(n => n.id === id)?.label ?? id
                const active = activeId === f.from || activeId === f.to
                return (
                  <li key={`${f.from}-${f.to}`} className={active ? 'text-ink' : ''}>
                    <span className="text-ink">{name(f.from)} → {name(f.to)}</span>
                    <span className="block">{f.label}</span>
                  </li>
                )
              })}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
