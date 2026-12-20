import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db, subscribeDataChanged } from '../db/db'
import { countDueCards } from '../services/study'
import { studyStreak } from '../services/stats'
import { ErrorBanner } from '../components/common'
import './starmap.css'

/* ============================================================
   知识星图：把应用的各个模块放进同一个 3D 空间
   - 模块 = 发光节点，配合关系 = 节点之间流动的光点（功能结构图）
   - 零依赖：Canvas 2D + 自写三维投影（绕 Y/X 轴旋转 → 透视缩放）
   - 拖拽旋转、悬停高亮、点击直达对应模块
   ============================================================ */

type V3 = [number, number, number]
type Tone = 'primary' | 'warn' | 'danger'

interface ModuleDef {
  id: string
  label: string
  /** 模块在 3D 空间中的位置（x 右 / y 上 / z 前） */
  pos: V3
  tone: Tone
}

interface Flow {
  from: string
  to: string
  label: string
}

/* ---------- 模块与配合关系（星图的数据源，也是功能结构图） ---------- */
const MODULES: ModuleDef[] = [
  { id: 'hub', label: '课程库', pos: [0, 0, 0], tone: 'primary' },
  { id: 'imp', label: '导入课件', pos: [-2.5, 1.0, 0.5], tone: 'primary' },
  { id: 'cards', label: '卡片库', pos: [2.1, 1.5, -0.9], tone: 'primary' },
  { id: 'review', label: '今日复习', pos: [2.6, -0.5, 0.8], tone: 'warn' },
  { id: 'quiz', label: '抽卡自测', pos: [0.5, -1.6, -1.7], tone: 'primary' },
  { id: 'weak', label: '薄弱队列', pos: [-1.9, -1.4, -0.9], tone: 'danger' },
  { id: 'today', label: '学习仪表盘', pos: [-0.2, 2.2, -1.2], tone: 'primary' },
  { id: 'search', label: '全局搜索', pos: [-1.5, 2.0, 1.5], tone: 'primary' },
  { id: 'settings', label: '设置', pos: [0.3, -2.2, 1.4], tone: 'primary' },
]

const FLOWS: Flow[] = [
  { from: 'hub', to: 'imp', label: '在课程内导入 PDF' },
  { from: 'imp', to: 'cards', label: 'AI 生成卡片，人工确认后入库' },
  { from: 'hub', to: 'cards', label: '每门课程拥有自己的卡片' },
  { from: 'cards', to: 'review', label: '到期卡片进入今日复习' },
  { from: 'cards', to: 'quiz', label: '按课程抽卡出题' },
  { from: 'review', to: 'weak', label: '评分更新掌握度' },
  { from: 'quiz', to: 'weak', label: '判分结果写入薄弱队列' },
  { from: 'weak', to: 'review', label: '最弱的卡优先回到复习' },
  { from: 'review', to: 'today', label: '复习记录汇成学习仪表盘' },
  { from: 'hub', to: 'today', label: '课程进度一览' },
  { from: 'hub', to: 'search', label: '跨课程检索卡片' },
  { from: 'settings', to: 'imp', label: '配置 AI 接口后才能出卡' },
]

const REDUCED = typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches

// Tailwind 需要完整的静态类名才会生成样式
const TONE_CLASS: Record<Tone, string> = { primary: 'bg-primary', warn: 'bg-warn', danger: 'bg-danger' }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function StarMap() {
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const countsRef = useRef<Record<string, string>>({})
  const routeRef = useRef<Record<string, string>>({})
  const hoveredRef = useRef<string | null>(null)
  const hitsRef = useRef<{ id: string; x: number; y: number; r: number }[]>([])
  // 拖拽状态用 ref 供渲染循环读取（React 状态只用于切换光标样式）
  const dragRef = useRef(false)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [empty, setEmpty] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')

  const goTo = (id: string) => navigate(routeRef.current[id] ?? '/')

  /* ---------- 读取各模块的真实数据（失败时给出提示并可重试） ---------- */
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
      const next: Record<string, string> = {
        hub: `${courses} 门课程`,
        imp: `${materials} 份课件`,
        cards: `${cards} 张卡片`,
        review: `${due} 张到期`,
        quiz: `${quizzes} 次自测`,
        weak: `${weak} 张待补`,
        today: streak > 0 ? `连续 ${streak} 天` : '今天开始',
        search: 'Ctrl + K',
        settings: '',
      }
      countsRef.current = next
      setCounts(next)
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

  useEffect(() => { hoveredRef.current = hovered }, [hovered])

  /* ---------- 渲染循环 ---------- */
  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0, H = 0
    let dpr = Math.min(2, window.devicePixelRatio || 1)
    const resize = () => {
      W = wrap.clientWidth
      H = wrap.clientHeight
      dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)

    // 漂浮微粒（动漫感的背景光尘）：在同一个 3D 空间里缓缓上升
    const dust = Array.from({ length: REDUCED ? 0 : 70 }, () => ({
      x: (Math.random() - 0.5) * 6.4,
      y: (Math.random() - 0.5) * 5.2,
      z: (Math.random() - 0.5) * 5,
      r: 0.8 + Math.random() * 2.4,
      sp: 0.06 + Math.random() * 0.16,
      ph: Math.random() * Math.PI * 2,
    }))

    let ry = -0.55, rx = -0.2 // 初始视角：略俯视
    let raf = 0, last = performance.now(), running = true
    let moved = 0, px = 0, py = 0

    const theme = () => {
      const cs = getComputedStyle(document.documentElement)
      const get = (k: string) => {
        const p = cs.getPropertyValue(`--c-${k}`).trim().split(/[\s,/]+/).filter(Boolean)
        return p.length >= 3 ? `${p[0]},${p[1]},${p[2]}` : '47,107,79'
      }
      return { primary: get('primary'), warn: get('warn'), danger: get('danger'), ink: get('ink'), sub: get('sub') }
    }

    const draw = (now: number) => {
      if (!running) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const T = theme()
      const col = (c: string, a: number) => `rgba(${c},${a})`
      const toneOf = (t: Tone) => (t === 'warn' ? T.warn : t === 'danger' ? T.danger : T.primary)

      // 无交互时缓慢自转；降低动态偏好时完全静止
      if (!REDUCED && !dragRef.current && !hoveredRef.current) ry += dt * 0.12

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      // 缩放与透视强度：保证最远/最近的节点在旋转过程中都留在画布内
      const S = Math.min(W, H) / 7.2
      const cx = Math.cos(ry), sx = Math.sin(ry)
      const cX = Math.cos(rx), sX = Math.sin(rx)

      // 三维投影：先绕 Y 轴旋转，再绕 X 轴倾斜，最后按深度做透视缩放
      const project = (p: V3) => {
        const x1 = p[0] * cx + p[2] * sx
        const z1 = -p[0] * sx + p[2] * cx
        const y2 = p[1] * cX - z1 * sX
        const z2 = p[1] * sX + z1 * cX
        const k = 6.5 / (6.5 + z2)
        return { x: W / 2 + x1 * S * k, y: H / 2 - y2 * S * k, k, z: z2 }
      }

      // 1) 背景光尘
      for (const d of dust) {
        if (!REDUCED) {
          d.y += d.sp * dt
          if (d.y > 2.7) d.y = -2.7
        }
        const q = project([d.x, d.y, d.z] as V3)
        const tw = REDUCED ? 0.5 : 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(now / 900 + d.ph))
        ctx.beginPath()
        ctx.arc(q.x, q.y, d.r * q.k, 0, Math.PI * 2)
        ctx.fillStyle = col(T.primary, tw * 0.5)
        ctx.fill()
      }

      // 2) 配合关系连线 + 沿线流动的光点
      const pts: Record<string, ReturnType<typeof project>> = {}
      const bob = MODULES.map((m, i) => (REDUCED ? 0 : Math.sin(now / 1100 + i * 1.3) * 0.06))
      MODULES.forEach((m, i) => { pts[m.id] = project([m.pos[0], m.pos[1] + bob[i], m.pos[2]]) })
      FLOWS.forEach((f, i) => {
        const a = pts[f.from], b = pts[f.to]
        const active = hoveredRef.current === f.from || hoveredRef.current === f.to
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.lineWidth = active ? 2 : 1
        ctx.strokeStyle = active ? col(T.primary, 0.9) : col(T.ink, 0.14)
        ctx.stroke()
        if (REDUCED) return
        for (let j = 0; j < 3; j++) {
          const t = (now / 2600 + j / 3 + i * 0.37) % 1
          const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t
          const k = a.k + (b.k - a.k) * t
          ctx.beginPath()
          ctx.arc(x, y, 5 * k, 0, Math.PI * 2)
          ctx.fillStyle = col(T.primary, active ? 0.22 : 0.1)
          ctx.fill()
          ctx.beginPath()
          ctx.arc(x, y, 2 * k, 0, Math.PI * 2)
          ctx.fillStyle = col(T.primary, active ? 0.95 : 0.6)
          ctx.fill()
        }
      })

      // 3) 模块节点：远的先画，近的盖在上面
      const hits: typeof hitsRef.current = []
      MODULES.map((m, i) => ({ m, i, q: pts[m.id] }))
        .sort((u, v) => v.q.z - u.q.z)
        .forEach(({ m, i, q }) => {
          const c = toneOf(m.tone)
          const k = q.k
          const hot = hoveredRef.current === m.id
          const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 38 * k)
          glow.addColorStop(0, col(c, hot ? 0.5 : 0.3))
          glow.addColorStop(1, col(c, 0))
          ctx.beginPath()
          ctx.arc(q.x, q.y, 38 * k, 0, Math.PI * 2)
          ctx.fillStyle = glow
          ctx.fill()

          if (!REDUCED) { // 呼吸光环
            const t = (now / 1600 + i * 0.3) % 1
            ctx.beginPath()
            ctx.arc(q.x, q.y, (13 + 9 * t) * k, 0, Math.PI * 2)
            ctx.strokeStyle = col(c, 0.3 * (1 - t))
            ctx.lineWidth = 1.2
            ctx.stroke()
          }

          ctx.beginPath()
          ctx.arc(q.x, q.y, (hot ? 13 : 11) * k, 0, Math.PI * 2)
          ctx.fillStyle = col(c, 1)
          ctx.fill()
          ctx.beginPath()
          ctx.arc(q.x - 3 * k, q.y - 3.5 * k, 3 * k, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(255,255,255,.55)'
          ctx.fill()
          if (hot) {
            ctx.beginPath()
            ctx.arc(q.x, q.y, 17 * k, 0, Math.PI * 2)
            ctx.strokeStyle = col(c, 0.9)
            ctx.lineWidth = 1.5
            ctx.stroke()
          }

          ctx.textAlign = 'center'
          ctx.font = `${Math.round(13 * k)}px -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`
          ctx.fillStyle = col(T.ink, 0.5 + 0.5 * k)
          ctx.fillText(m.label, q.x, q.y + 32 * k)
          const n = countsRef.current[m.id]
          if (n) {
            ctx.font = `${Math.round(11 * k)}px -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`
            ctx.fillStyle = col(T.sub, 0.45 + 0.5 * k)
            ctx.fillText(n, q.x, q.y + 48 * k)
          }
          hits.push({ id: m.id, x: q.x, y: q.y, r: 22 * k })
        })
      hitsRef.current = hits
      raf = requestAnimationFrame(draw)
    }

    const hitTest = (x: number, y: number) => {
      let best: string | null = null, bd = Infinity
      for (const h of hitsRef.current) {
        const d = Math.hypot(x - h.x, y - h.y)
        if (d < h.r && d < bd) { bd = d; best = h.id }
      }
      return best
    }
    const pos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top] as const
    }

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId)
      dragRef.current = true
      setDragging(true)
      moved = 0
      ;[px, py] = pos(e)
    }
    const onMove = (e: PointerEvent) => {
      const [x, y] = pos(e)
      if (dragRef.current) {
        ry += (x - px) * 0.006
        rx = clamp(rx - (y - py) * 0.004, -0.7, 0.7)
        moved += Math.abs(x - px) + Math.abs(y - py)
        px = x; py = y
      } else {
        setHovered(hitTest(x, y))
      }
    }
    const onUp = (e: PointerEvent) => {
      if (!dragRef.current) return
      dragRef.current = false
      setDragging(false)
      if (moved < 5) { // 几乎没移动 → 视为点击
        const [x, y] = pos(e)
        const id = hitTest(x, y)
        if (id) goTo(id)
      }
    }
    const onLeave = () => setHovered(null)
    const onVisibility = () => {
      if (document.hidden) { running = false; cancelAnimationFrame(raf) }
      else if (!running) { running = true; last = performance.now(); raf = requestAnimationFrame(draw) }
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointerleave', onLeave)
    document.addEventListener('visibilitychange', onVisibility)
    raf = requestAnimationFrame(draw)

    return () => {
      running = false
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  /* ---------- 页面 ---------- */
  return (
    <div className="mx-auto max-w-6xl px-6 py-6">
      <header className="mb-4">
        <h1 className="text-xl font-semibold text-ink">知识星图</h1>
        <p className="mt-1 text-sm text-sub">
          每个光点是一个模块，光点之间的流动线表示它们怎样配合。拖拽可旋转，点击模块直接进入。
        </p>
      </header>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={`星图数据读取失败：${error}`} onRetry={() => void load()} />
        </div>
      )}

      {empty && (
        <div className="mb-4 flex items-center justify-between gap-4 rounded-card border border-dashed border-line bg-surface/60 px-5 py-4">
          <div className="text-sm text-sub">
            还没有课程。点左侧「载入示例数据」体验完整流程，或
            <button onClick={() => navigate('/')} className="ml-1 text-primary hover:underline">去课程库新建课程</button>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div
          ref={wrapRef}
          className="relative h-[560px] overflow-hidden rounded-card border border-line bg-surface shadow-soft"
        >
          <canvas
            ref={canvasRef}
            className={`sm-canvas${dragging ? ' sm-drag' : hovered ? ' sm-hover' : ''}`}
            role="img"
            aria-label="知识星图：应用各模块及其配合关系的三维示意图，可用右侧模块列表进入各模块"
          />
          <div className="pointer-events-none absolute bottom-3 right-4 text-xs text-sub">拖拽旋转 · 点击进入</div>
        </div>

        <aside className="space-y-4">
          <section className="rounded-card border border-line bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-ink">模块</h2>
            <ul className="space-y-1">
              {MODULES.map(m => (
                <li key={m.id}>
                  <button
                    onClick={() => goTo(m.id)}
                    onMouseEnter={() => setHovered(m.id)}
                    onMouseLeave={() => setHovered(null)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
                      hovered === m.id ? 'bg-primary-soft text-primary' : 'text-ink hover:bg-primary-soft'
                    }`}
                  >
                    <span className={`sm-dot ${TONE_CLASS[m.tone]}`} />
                    <span className="flex-1">{m.label}</span>
                    {counts[m.id] && <span className="text-xs text-sub">{counts[m.id]}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-card border border-line bg-surface p-4">
            <h2 className="mb-3 text-sm font-medium text-ink">模块之间怎么配合</h2>
            <ul className="space-y-2 text-xs leading-relaxed text-sub">
              {FLOWS.map(f => {
                const name = (id: string) => MODULES.find(m => m.id === id)?.label ?? id
                const active = hovered === f.from || hovered === f.to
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
