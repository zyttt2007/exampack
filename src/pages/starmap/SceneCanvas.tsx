import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import type { Scene, Tone, V3 } from './scenes'

/* ============================================================
   通用 3D 场景画布（零依赖，Canvas 2D + 自写三维投影）
   - 拖拽旋转 / 悬停高亮 / 点击选择
   - 自动导览：相机缓慢环绕，逐个聚焦节点并通知父级显示讲解
   - exportPNG：把当前视图铺上图例与标题导出，可直接放进说明文档
   - 只读写 transform 无关的像素，不动 DOM 布局；尊重 prefers-reduced-motion
   ============================================================ */

export interface SceneCanvasHandle {
  exportPNG: () => void
}

interface Props {
  scene: Scene
  /** 节点第二行小字（真实数据计数），缺省用节点自带 caption */
  captions?: Record<string, string>
  focusId: string | null
  onFocus: (id: string | null) => void
  onSelect: (id: string) => void
  touring: boolean
  onTourNode: (id: string | null) => void
  onDraggingChange?: (dragging: boolean) => void
}

const REDUCED = typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const FONT = '-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif'

/** 读 CSS 主题变量（形如 "47 107 79"），转成 "r,g,b" */
function readTheme() {
  const cs = getComputedStyle(document.documentElement)
  const get = (k: string, fallback: string) => {
    const p = cs.getPropertyValue(`--c-${k}`).trim().split(/[\s,/]+/).filter(Boolean)
    return p.length >= 3 ? `${p[0]},${p[1]},${p[2]}` : fallback
  }
  return {
    primary: get('primary', '47,107,79'),
    warn: get('warn', '176,124,46'),
    danger: get('danger', '178,74,62'),
    ink: get('ink', '34,36,38'),
    sub: get('sub', '120,124,128'),
    bg: get('bg', '247,246,243'),
    surface: get('surface', '255,255,255'),
    line: get('line', '225,223,218'),
  }
}

export const SceneCanvas = forwardRef<SceneCanvasHandle, Props>(function SceneCanvas(props, ref) {
  const { scene } = props
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hitsRef = useRef<{ id: string; x: number; y: number; r: number }[]>([])
  const dragRef = useRef(false)
  // 最新 props 经 ref 传给渲染循环，避免回调变化时重建画布
  const live = useRef(props)
  live.current = props
  const focusRef = useRef<string | null>(null)
  focusRef.current = props.focusId
  const tourNodeRef = useRef<string | null>(null)

  useImperativeHandle(ref, () => ({
    exportPNG: () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const T = readTheme()
      const w = canvas.width, h = canvas.height
      const scale = w / Math.max(1, canvas.clientWidth)
      const out = document.createElement('canvas')
      out.width = w
      out.height = h + Math.round(96 * scale) // 顶部留标题区
      const c = out.getContext('2d')
      if (!c) return
      c.fillStyle = `rgb(${T.bg})`
      c.fillRect(0, 0, out.width, out.height)
      // 标题与副标题
      c.fillStyle = `rgb(${T.ink})`
      c.font = `${Math.round(22 * scale)}px ${FONT}`
      c.textAlign = 'left'
      c.fillText(`ExamPack · ${scene.title}`, 24 * scale, 36 * scale)
      c.fillStyle = `rgb(${T.sub})`
      c.font = `${Math.round(12 * scale)}px ${FONT}`
      c.fillText('节点为模块或步骤，连线为数据与控制权流向', 24 * scale, 58 * scale)
      // 图例
      let lx = 24 * scale
      for (const g of scene.legend) {
        c.beginPath()
        c.arc(lx + 5 * scale, 78 * scale, 5 * scale, 0, Math.PI * 2)
        c.fillStyle = `rgb(${T[g.tone]})`
        c.fill()
        c.fillStyle = `rgb(${T.sub})`
        c.fillText(g.label, lx + 16 * scale, 82 * scale)
        lx += (c.measureText(g.label).width + 46 * scale)
      }
      c.drawImage(canvas, 0, Math.round(96 * scale))
      const a = document.createElement('a')
      a.href = out.toDataURL('image/png')
      a.download = `${scene.exportName}.png`
      a.click()
    },
  }), [scene])

  useEffect(() => { tourNodeRef.current = null }, [scene.id])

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

    // 背景光尘：同一 3D 空间里缓缓上升的微粒
    const dust = Array.from({ length: REDUCED ? 0 : 70 }, () => ({
      x: (Math.random() - 0.5) * 6.4,
      y: (Math.random() - 0.5) * 5.2,
      z: (Math.random() - 0.5) * 5,
      r: 0.8 + Math.random() * 2.4,
      sp: 0.06 + Math.random() * 0.16,
      ph: Math.random() * Math.PI * 2,
    }))

    let ry = -0.55, rx = -0.2
    let raf = 0, last = performance.now(), running = true
    let moved = 0, px = 0, py = 0
    // 导览状态
    let tourIdx = -1, tourClock = 0

    const draw = (now: number) => {
      if (!running) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const T = readTheme()
      const col = (c: string, a: number) => `rgba(${c},${a})`
      const toneOf = (t: Tone) => T[t]
      const { nodes, links } = live.current.scene
      const touring = live.current.touring

      // 导览：每 3.2 秒推进一个节点，并把节点 id 通知父级显示讲解卡
      if (touring) {
        tourClock += dt
        if (tourClock > 3.2 || tourIdx < 0) {
          tourClock = 0
          tourIdx = (tourIdx + 1) % nodes.length
          tourNodeRef.current = nodes[tourIdx].id
          live.current.onTourNode(nodes[tourIdx].id)
        }
      } else if (tourNodeRef.current !== null) {
        tourNodeRef.current = null
        live.current.onTourNode(null)
      }
      const focus = tourNodeRef.current ?? focusRef.current

      if (!REDUCED && !dragRef.current && !focusRef.current) {
        ry += dt * (touring ? 0.22 : 0.12)
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      const S = Math.min(W, H) / 7.2
      const cx = Math.cos(ry), sx = Math.sin(ry)
      const cX = Math.cos(rx), sX = Math.sin(rx)

      // 三维投影：绕 Y 轴旋转 → 绕 X 轴倾斜 → 按深度透视缩放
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

      // 2) 连线 + 沿线流动的光点
      const pts: Record<string, ReturnType<typeof project>> = {}
      const bob = nodes.map((_, i) => (REDUCED ? 0 : Math.sin(now / 1100 + i * 1.3) * 0.06))
      nodes.forEach((n, i) => { pts[n.id] = project([n.pos[0], n.pos[1] + bob[i], n.pos[2]]) })
      links.forEach((f, i) => {
        const a = pts[f.from], b = pts[f.to]
        if (!a || !b) return
        const active = focus === f.from || focus === f.to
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

      // 3) 节点：远的先画，近的盖在上面
      const hits: typeof hitsRef.current = []
      nodes.map((n, i) => ({ n, i, q: pts[n.id] }))
        .sort((u, v) => v.q.z - u.q.z)
        .forEach(({ n, i, q }) => {
          const c = toneOf(n.tone)
          const k = q.k
          const hot = focus === n.id
          const R = (hot ? 14 : 11) * k
          const glow = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 38 * k)
          glow.addColorStop(0, col(c, hot ? 0.55 : 0.3))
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

          if (n.kind === 'ai' && !REDUCED) {
            // 模型节点：旋转的虚线环，一眼区分"这一步由 AI 决定"
            ctx.save()
            ctx.beginPath()
            ctx.setLineDash([4 * k, 5 * k])
            ctx.lineDashOffset = -now / 40
            ctx.arc(q.x, q.y, 19 * k, 0, Math.PI * 2)
            ctx.strokeStyle = col(c, 0.75)
            ctx.lineWidth = 1.3
            ctx.stroke()
            ctx.restore()
          }

          ctx.beginPath()
          if (n.kind === 'human') {
            // 人工节点：圆角方块
            const s = R * 1.05
            ctx.roundRect(q.x - s, q.y - s, s * 2, s * 2, 5 * k)
          } else {
            ctx.arc(q.x, q.y, R, 0, Math.PI * 2)
          }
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

          hits.push({ id: n.id, x: q.x, y: q.y, r: 24 * k })
        })

      // 4) 标签层：统一绘制并做碰撞避让，旋转到任意角度都不会互相压住
      const boxes: { x: number; y: number; w: number; h: number }[] = []
      nodes.map((n, i) => ({ n, q: pts[n.id] }))
        .sort((a, b) => a.q.y - b.q.y)
        .forEach(({ n, q }) => {
          const k = q.k
          const hot = focus === n.id
          ctx.font = `${Math.round(13 * k)}px ${FONT}`
          const w = ctx.measureText(n.label).width + 14 * k
          const cap = live.current.captions?.[n.id] ?? n.caption
          const h = cap ? 38 * k : 22 * k
          let ly = q.y + 24 * k
          let placed = { x: q.x - w / 2, y: ly, w, h }
          for (let t = 0; t < 5; t++) {
            placed = { x: q.x - w / 2, y: ly, w, h }
            if (!boxes.some(b => placed.x < b.x + b.w && placed.x + placed.w > b.x &&
              placed.y < b.y + b.h && placed.y + placed.h > b.y)) break
            ly += 16 * k
          }
          boxes.push(placed)
          // 半透明底色，避免连线与光点穿过文字
          ctx.beginPath()
          ctx.roundRect(placed.x, placed.y, placed.w, placed.h, 5 * k)
          ctx.fillStyle = col(T.surface, 0.88)
          ctx.fill()
          ctx.strokeStyle = col(T.line, 0.75)
          ctx.lineWidth = 1
          ctx.stroke()
          ctx.textAlign = 'center'
          ctx.font = `${Math.round(13 * k)}px ${FONT}`
          ctx.fillStyle = col(T.ink, hot ? 1 : 0.75 + 0.25 * k)
          ctx.fillText(n.label, q.x, placed.y + 14 * k)
          if (cap) {
            ctx.font = `${Math.round(11 * k)}px ${FONT}`
            ctx.fillStyle = col(T.sub, 0.7 + 0.3 * k)
            ctx.fillText(cap, q.x, placed.y + 29 * k)
          }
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
      canvas.classList.add('sm-drag')
      live.current.onDraggingChange?.(true)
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
        const id = hitTest(x, y)
        canvas.classList.toggle('sm-hover', !!id)
        live.current.onFocus(id)
      }
    }
    const onUp = (e: PointerEvent) => {
      if (!dragRef.current) return
      dragRef.current = false
      canvas.classList.remove('sm-drag')
      live.current.onDraggingChange?.(false)
      if (moved < 5) {
        const [x, y] = pos(e)
        const id = hitTest(x, y)
        if (id) live.current.onSelect(id)
      }
    }
    const onLeave = () => live.current.onFocus(null)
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
  }, [scene])

  return (
    <div ref={wrapRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="sm-canvas" role="img"
        aria-label={`${scene.title}三维示意图，也可用右侧列表查看与进入`} />
    </div>
  )
})
