import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useAuth } from '../store/AuthContext'
import './login.css'

/* ============================================================
   登录页（React 移植版，原 login.html 单文件设计稿）
   分节：常量与状态 / 动效 / 校验 / 角色联动 / 存储 / 提交状态机 / 离线入口
   ============================================================ */

/* ---------- 1. 常量与状态 ---------- */
const EMAIL_RE = /^\S+@\S+\.\S+$/
const MAX_FAILS = 5
const LOCK_MS = 60000
const REQ_TIMEOUT = 15000 // 请求超时按失败处理
const SUCCESS_HOLD = 600 // 成功保持转圈时长
const REDUCED = typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches

type Phase = 'idle' | 'submitting' | 'fail' | 'success' | 'locked'
type CharState = 'email' | 'password' | 'peek' | 'fail' | 'success' | null

/** 四个角色：颜色 / 高矮 / 浮动周期与相位 / 入场延迟 / 倾斜角（聚焦邮箱右转，聚焦密码后仰） */
const CHARS = [
  { color: 'var(--lg-gold)', h: 60, w: 48, float: '3.2s', phase: '-.5s', enter: '0ms', tilt: '2deg', lean: '-2deg', z: 4 },
  { color: 'var(--lg-mint)', h: 76, w: 52, float: '3.7s', phase: '-1.9s', enter: '100ms', tilt: '2.6deg', lean: '-2.6deg', z: 3 },
  { color: 'var(--lg-coral)', h: 94, w: 56, float: '4.1s', phase: '-3.1s', enter: '200ms', tilt: '3.2deg', lean: '-3.2deg', z: 2 },
  { color: 'var(--lg-silver)', h: 112, w: 60, float: '4.3s', phase: '-2.4s', enter: '300ms', tilt: '3.8deg', lean: '-3.8deg', z: 1 },
]

function emailError(v: string) {
  if (!v.trim()) return '邮箱不能为空'
  if (!EMAIL_RE.test(v.trim())) return '邮箱格式不对，应形如 name@example.com'
  return ''
}
function pwError(v: string) {
  if (!v) return '密码不能为空'
  if (v.length < 6) return '密码至少 6 位'
  return ''
}

export function Login() {
  const auth = useAuth()

  // 状态机与表单状态
  const [phase, setPhaseState] = useState<Phase>('idle')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [emailErr, setEmailErr] = useState('')
  const [pwErr, setPwErr] = useState('')
  const [emailFocus, setEmailFocus] = useState(false)
  const [pwFocus, setPwFocus] = useState(false)
  const [remember, setRemember] = useState(() => auth.readRemember())
  const [pwVisible, setPwVisible] = useState(false)
  const [capsOn, setCapsOn] = useState(false)
  const [charState, setCharState] = useState<CharState>(null)
  const [shake, setShake] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [bubble, setBubble] = useState<string | null>(null)
  const [lockLeft, setLockLeft] = useState(0)
  const [blink, setBlink] = useState<{ c: number; e: number } | null>(null)

  // 只在事件回调里改写的 ref 状态（不触发渲染）
  const phaseRef = useRef<Phase>('idle')
  const failCounts = useRef<Record<string, number>>({})
  const lockUntilRef = useRef(0)
  const timers = useRef<number[]>([])
  const rootRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const parallaxRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const pwRef = useRef<HTMLInputElement>(null)

  const setPhase = (p: Phase) => {
    phaseRef.current = p
    setPhaseState(p)
  }
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }

  /* ---------- 2. 动效（视差 / 瞳孔 / 浮入 / 浮动 / 眨眼） ---------- */
  // 舞台等比缩放
  useEffect(() => {
    const fit = () => {
      const el = stageRef.current
      if (!el) return
      const s = Math.min(1, (innerWidth - 32) / 920, (innerHeight - 32) / 560)
      el.style.setProperty('--lg-fit', s.toFixed(3))
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])

  // 指针视差 + 瞳孔跟随 + 随机眨眼（降低动态偏好时整体跳过）
  useEffect(() => {
    if (REDUCED) return
    const pupils = Array.from(rootRef.current?.querySelectorAll('.lg-pupil') ?? [])
    const onMove = (e: PointerEvent) => {
      const px = (e.clientX / innerWidth - 0.5) * 2
      const py = (e.clientY / innerHeight - 0.5) * 2
      if (parallaxRef.current) {
        parallaxRef.current.style.transform =
          `translate(${(px * 12).toFixed(2)}px, ${(py * 8).toFixed(2)}px)`
      }
      for (const p of pupils) {
        const r = (p.parentElement as HTMLElement).getBoundingClientRect()
        const dx = (e.clientX - (r.left + r.width / 2)) / r.width
        const dy = (e.clientY - (r.top + r.height / 2)) / r.height
        const ox = Math.max(-1, Math.min(1, dx)) * 3.2
        const oy = Math.max(-1, Math.min(1, dy)) * 3.2
        ;(p as HTMLElement).style.transform = `translate(${ox.toFixed(2)}px, ${oy.toFixed(2)}px)`
      }
    }
    addEventListener('pointermove', onMove)
    return () => removeEventListener('pointermove', onMove)
  }, [])

  // 随机眨眼：2.6–6 秒随机挑一只，150ms 回弹
  useEffect(() => {
    if (REDUCED) return
    let cancelled = false
    let t = 0
    const schedule = () => {
      t = window.setTimeout(() => {
        if (cancelled) return
        if (phaseRef.current === 'idle' || phaseRef.current === 'success') {
          setBlink({ c: Math.floor(Math.random() * CHARS.length), e: Math.random() < 0.5 ? 0 : 1 })
          t = window.setTimeout(() => { if (!cancelled) setBlink(null) }, 150)
        }
        schedule()
      }, 2600 + Math.random() * 3400)
    }
    schedule()
    return () => { cancelled = true; clearTimeout(t) }
  }, [])

  // 组件卸载时清掉所有悬挂定时器
  useEffect(() => () => {
    timers.current.forEach(clearTimeout)
    clearTimeout(bubbleTimerRef.current)
  }, [])

  // 锁定倒计时：250ms 刷新按钮文案，到点自动解锁
  useEffect(() => {
    if (phase !== 'locked') return
    const tick = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((lockUntilRef.current - Date.now()) / 1000))
      setLockLeft(left)
      if (Date.now() >= lockUntilRef.current) {
        clearInterval(tick)
        lockUntilRef.current = 0
        setPhase('idle')
        setBubble(null)
      }
    }, 250)
    return () => clearInterval(tick)
  }, [phase])

  /* ---------- 3. 校验：输入中不报错；失焦只校验该项；提交一次报全部 ---------- */
  const validateEmail = (v: string) => { const m = emailError(v); setEmailErr(m); return !m }
  const validatePw = (v: string) => { const m = pwError(v); setPwErr(m); return !m }

  const onEmailInput = (v: string) => {
    setEmail(v)
    if (emailError(v) === '') setEmailErr('') // 已合规后自动收掉上一条错误
  }
  const onPwInput = (v: string) => {
    setPw(v)
    if (pwError(v) === '') setPwErr('')
  }

  const capsCheck = (e: React.KeyboardEvent) => {
    setCapsOn(!!(e.getModifierState && e.getModifierState('CapsLock'))) // 大写提醒不算错误
  }

  /* ---------- 4. 角色联动：聚焦 / 偷看 / 失败 / 成功 + 气泡 ---------- */
  const bubbleTimerRef = useRef(0)
  const showBubble = (text: string, ms = 1600) => {
    clearTimeout(bubbleTimerRef.current)
    setBubble(text)
    bubbleTimerRef.current = window.setTimeout(() => setBubble(null), ms)
  }
  const charClass = charState ? `s-${charState}` : ''

  const onEmailFocus = () => {
    setEmailFocus(true)
    setEmailErr('')
    if (phaseRef.current === 'idle') { setCharState('email'); setBubble(null) }
  }
  const onPwFocus = () => {
    setPwFocus(true)
    setPwErr('')
    if (phaseRef.current === 'idle') { setCharState('password'); showBubble('不看，我们捂眼', 1800) }
  }
  const onFieldBlur = () => {
    setEmailFocus(false); setPwFocus(false); setCapsOn(false)
    if (phaseRef.current === 'idle') setCharState(null)
  }
  const onTogglePw = () => {
    setPwVisible(v => !v)
    if (phaseRef.current === 'idle') {
      setCharState('peek')
      showBubble('偷看一秒…', 1200)
      later(() => {
        setCharState(document.activeElement === pwRef.current ? 'password' : null)
      }, 900)
    }
    pwRef.current?.focus()
  }

  /* ---------- 5. 存储：记住我勾选状态持久化；邮箱回填；密码永不落盘 ---------- */
  useEffect(() => {
    if (remember) {
      const saved = auth.peekSessionEmail()
      if (saved) setEmail(saved)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleRemember = () => {
    setRemember(r => {
      auth.writeRemember(!r)
      return !r
    })
  }

  /* ---------- 6. 提交状态机：idle / submitting / fail / success / locked ---------- */
  const failLogin = (msg: string) => {
    setPhase('fail')
    setPwErr(msg)
    setCharState('fail')
    showBubble('看不见…', 1200)
    if (!REDUCED) {
      setShake(true)
      window.setTimeout(() => setShake(false), 240) // 只抖一次
    }
    const n = (failCounts.current[email.trim()] || 0) + 1
    failCounts.current[email.trim()] = n
    if (n >= MAX_FAILS) {
      lockUntilRef.current = Date.now() + LOCK_MS
      failCounts.current[email.trim()] = 0
      setPhase('locked')
      setLockLeft(Math.ceil(LOCK_MS / 1000))
    }
    later(() => {
      pwRef.current?.focus()
      pwRef.current?.select() // 失败保留内容并整段选中密码，方便重输
    }, REDUCED ? 0 : 230)
  }

  const submitLogin = async () => {
    // 仅空闲与失败态可发起；提交中/成功/锁定态一律忽略，重复点击与回车不会触发两次
    if (phaseRef.current !== 'idle' && phaseRef.current !== 'fail') return
    if (Date.now() < lockUntilRef.current) return
    const e1 = validateEmail(email)
    const e2 = validatePw(pw)
    if (!e1 || !e2) return // 提交时一次报全部

    setPhase('submitting')
    setBubble(null)
    setCharState(null)

    const target = email.trim()
    const res = await Promise.race([
      auth.authenticate(target, pw).then(ok => ({ ok })),
      new Promise<{ ok: false }>(r => setTimeout(() => r({ ok: false }), REQ_TIMEOUT)),
    ])
    if (!res.ok) {
      failLogin('邮箱或密码不对') // 服务端原因统一文案，不区分账号是否存在
      return
    }

    // 成功：保持转圈 → 笑眼跳两下 → 卡片淡出缩到 98% → 进入应用
    setPhase('success')
    failCounts.current[target] = 0
    if (remember) auth.saveSession(target)
    setCharState('success')
    showBubble('欢迎回来', 1400)
    later(() => setDismissed(true), REDUCED ? 0 : SUCCESS_HOLD)
    later(() => auth.login(target), REDUCED ? 0 : SUCCESS_HOLD + 420)
  }

  /* ---------- 7. 离线入口：本地模式为一等公民，全功能可用，登录不是门槛 ---------- */
  const busy = phase === 'submitting' || phase === 'success'

  return (
    <div className="login-root" ref={rootRef}>
      <div className="lg-stage" ref={stageRef}>
        <div className={`lg-card${dismissed ? ' lg-dismiss' : ''}`}>
          {/* ---------- 左：角色舞台 ---------- */}
          <section className="lg-left" aria-hidden="true">
            <div className={`lg-bubble${bubble ? ' lg-show' : ''}`}>{bubble}</div>
            <div className="lg-parallax" ref={parallaxRef}>
              <div className={`lg-chars ${charClass}`}>
                {CHARS.map((c, ci) => (
                  <div className="lg-char" key={ci} style={{
                    '--lg-body': c.color, '--lg-h': `${c.h}px`, '--lg-w': `${c.w}px`,
                    '--lg-float': c.float, '--lg-phase': c.phase, '--lg-enter': c.enter,
                    '--lg-tiltdeg': c.tilt, '--lg-lean': c.lean, zIndex: c.z,
                  } as CSSProperties}>
                    <div className="lg-float">
                      <div className="lg-enter">
                        <div className="lg-jump">
                          <div className="lg-tilt">
                            <div className="lg-body">
                              <div className="lg-eyes">
                                {[0, 1].map(ei => (
                                  <div className={`lg-eye-wrap${blink && blink.c === ci && blink.e === ei ? ' lg-blink' : ''}`} key={ei}>
                                    <div className="lg-eye"><i className="lg-pupil" /></div>
                                    <i className="lg-lid" /><i className="lg-smile" />
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="lg-baseline" />
          </section>

          {/* ---------- 右：表单 ---------- */}
          <section className="lg-right">
            <h1>欢迎回来</h1>
            <p className="lg-sub">登录以同步你的学习进度 · 也可以直接以本地模式开始</p>
            <form className={`lg-form${shake ? ' lg-shake' : ''}`} ref={formRef} noValidate
              onSubmit={e => { e.preventDefault(); void submitLogin() }}>
              <div className="lg-field">
                <label htmlFor="login-email">邮箱</label>
                <div className={`lg-input-wrap${emailFocus ? ' lg-focus' : ''}`}>
                  <input id="login-email" type="email" autoComplete="username"
                    placeholder="you@example.com" value={email}
                    onChange={e => onEmailInput(e.target.value)}
                    onFocus={onEmailFocus} onBlur={() => { onFieldBlur(); if (email) validateEmail(email) }} />
                  <div className="lg-focus-line" />
                </div>
                <div className={`lg-err${emailErr ? ' lg-on' : ''}`}>{emailErr}</div>
              </div>

              <div className="lg-field lg-pw">
                <label htmlFor="login-pw">密码</label>
                <div className={`lg-input-wrap${pwFocus ? ' lg-focus' : ''}`}>
                  <input id="login-pw" ref={pwRef} type={pwVisible ? 'text' : 'password'}
                    autoComplete="current-password" placeholder="至少 6 位" value={pw}
                    onChange={e => onPwInput(e.target.value)}
                    onFocus={onPwFocus} onBlur={() => { onFieldBlur(); if (pw) validatePw(pw) }}
                    onKeyDown={capsCheck} onKeyUp={capsCheck} />
                  <button type="button" className="lg-pw-toggle" onClick={onTogglePw}>
                    {pwVisible ? '隐藏' : '显示'}
                  </button>
                  <div className="lg-focus-line" />
                </div>
                <div className={`lg-err${pwErr ? ' lg-on' : ''}`}>{pwErr}</div>
                <div className={`lg-caps-note${capsOn ? ' lg-on' : ''}`}>大写锁定已开启</div>
              </div>

              <div className={`lg-remember${remember ? ' lg-on' : ''}`} role="checkbox" tabIndex={0}
                aria-checked={remember}
                onClick={toggleRemember}
                onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleRemember() } }}>
                <span className="lg-check" /><span>记住我 30 天</span>
              </div>

              <button type="submit" className="lg-btn lg-btn-primary"
                disabled={phase === 'submitting' || phase === 'success' || phase === 'locked'}>
                {busy
                  ? <span className="lg-spinner" />
                  : phase === 'locked' ? `已锁定 ${lockLeft}s` : '登录'}
              </button>
              <button type="button" className="lg-btn lg-btn-ghost"
                onClick={() => showBubble('演示版：Google 登录未接入', 1800)}>
                使用 Google 登录
              </button>
              <div className="lg-divider">演示账号：任意邮箱 + 密码 123456 即成功</div>

              <div className="lg-footlinks">
                <div className="lg-link-row">
                  <span>还没有账号？</span>
                  <a href="#" onClick={e => { e.preventDefault(); showBubble('演示版：注册未开放，可直接本地开始', 2200) }}>注册</a>
                </div>
                <div className="lg-link-row">
                  <span>不想登录？</span>
                  <button type="button" className="lg-offline" onClick={() => auth.loginAsGuest()}>
                    先不登录，直接开始
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}
