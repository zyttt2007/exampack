import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

/* ============================================================
   认证 / 登录态门控
   - 启动先读 auth.session：未过期（30 天）直接进入应用，不显示登录页
   - 本地模式（离线入口）是一等公民：不登录也能完整使用全部功能
   - 任何情况都不存明文密码；session 只含 { email, expires }
   ============================================================ */

export interface AuthSession {
  email: string
  expires: number // 毫秒时间戳
}

export type AuthStatus = 'loading' | 'login' | 'app'

const KEY_SESSION = 'auth.session'
const KEY_REMEMBER = 'auth.remember'
const SESSION_DAYS = 30
/** 本地模式在标签页内保持（刷新不踢回登录页）；新开标签页仍需过登录页 */
const GUEST_KEY = 'exampack:guest'

interface AuthContextValue {
  status: AuthStatus
  /** 已登录邮箱；本地模式为 null */
  email: string | null
  isGuest: boolean
  readRemember: () => boolean
  writeRemember: (on: boolean) => void
  /** 读取已存 session 里的邮箱（用于「记住我」回填），不校验过期 */
  peekSessionEmail: () => string | null
  /** 登录成功且勾选记住我时落盘 30 天会话 */
  saveSession: (email: string) => void
  /**
   * 认证请求接缝：当前为演示实现（任意邮箱 + 密码 123456 成功，延迟 900ms 模拟网络）。
   * 接入真实后端时只改这一个函数，登录页状态机无需变动。
   */
  authenticate: (email: string, password: string) => Promise<boolean>
  login: (email: string) => void
  loginAsGuest: () => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readValidSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(KEY_SESSION)
    if (!raw) return null
    const data = JSON.parse(raw) as AuthSession
    if (data && data.expires > Date.now() && data.email) return data
    localStorage.removeItem(KEY_SESSION)
  } catch {
    try { localStorage.removeItem(KEY_SESSION) } catch { /* 忽略 */ }
  }
  return null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [email, setEmail] = useState<string | null>(null)
  const [isGuest, setIsGuest] = useState(false)

  useEffect(() => {
    const session = readValidSession()
    if (session) {
      setEmail(session.email)
      setStatus('app')
      return
    }
    try {
      if (sessionStorage.getItem(GUEST_KEY) === '1') {
        setIsGuest(true)
        setStatus('app')
        return
      }
    } catch { /* 忽略 */ }
    setStatus('login')
  }, [])

  const value: AuthContextValue = {
    status,
    email,
    isGuest,
    readRemember: () => {
      try { return localStorage.getItem(KEY_REMEMBER) === '1' } catch { return false }
    },
    writeRemember: (on) => {
      try { localStorage.setItem(KEY_REMEMBER, on ? '1' : '0') } catch { /* 忽略 */ }
    },
    peekSessionEmail: () => {
      try {
        const s = JSON.parse(localStorage.getItem(KEY_SESSION) || 'null') as AuthSession | null
        return s && s.email ? s.email : null
      } catch { return null }
    },
    saveSession: (email) => {
      const data: AuthSession = { email, expires: Date.now() + SESSION_DAYS * 86400000 }
      try { localStorage.setItem(KEY_SESSION, JSON.stringify(data)) } catch { /* 忽略 */ }
    },
    authenticate: (email, password) =>
      new Promise((resolve) => {
        setTimeout(() => resolve(password === '123456'), 900)
      }),
    login: (email) => {
      setEmail(email)
      setIsGuest(false)
      setStatus('app')
    },
    loginAsGuest: () => {
      try { sessionStorage.setItem(GUEST_KEY, '1') } catch { /* 忽略 */ }
      setEmail(null)
      setIsGuest(true)
      setStatus('app')
    },
    logout: () => {
      try {
        localStorage.removeItem(KEY_SESSION)
        sessionStorage.removeItem(GUEST_KEY)
      } catch { /* 忽略 */ }
      setEmail(null)
      setIsGuest(false)
      setStatus('login')
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}
