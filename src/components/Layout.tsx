import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BookOpenCheck, CalendarCheck2, Clock3, Flame, GraduationCap, Search, Settings, Database, Moon, Sun, Laptop, LogOut, Orbit } from 'lucide-react'
import { db, subscribeDataChanged } from '../db/db'
import { seedDemoData } from '../db/seed'
import { countDueCards } from '../services/study'
import type { Course } from '../types'
import { useSettings, type ThemeMode } from '../store/SettingsContext'
import { Onboarding } from './Onboarding'
import { useAuth } from '../store/AuthContext'

function NavItem({ to, icon, label, badge, badgeTone = 'danger', dot, end }: {
  to: string; icon: React.ReactNode; label: string; badge?: number; badgeTone?: 'danger' | 'primary'; dot?: boolean; end?: boolean
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-card px-3 py-2 text-sm transition-all ${
          isActive ? 'bg-primary-soft font-medium text-primary shadow-soft' : 'text-ink hover:bg-primary-soft'
        }`
      }
    >
      {icon}
      <span className="flex-1">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className={`rounded-full px-2 py-0.5 text-xs ${badgeTone === 'danger' ? 'bg-danger text-white' : 'bg-primary-soft text-primary'}`}>{badge}</span>
      )}
      {dot && <span className="h-2 w-2 rounded-full bg-danger" title="尚未配置 AI" />}
    </NavLink>
  )
}

const THEMES: { key: ThemeMode; icon: React.ReactNode; label: string }[] = [
  { key: 'light', icon: <Sun size={14} />, label: '浅色' },
  { key: 'dark', icon: <Moon size={14} />, label: '深色' },
  { key: 'system', icon: <Laptop size={14} />, label: '跟随系统' },
]

export function Layout() {
  const [courses, setCourses] = useState<Course[]>([])
  const [weakCount, setWeakCount] = useState(0)
  const [dueCount, setDueCount] = useState(0)
  const [keyword, setKeyword] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const { llm, theme, setTheme } = useSettings()
  const { email, isGuest, logout } = useAuth()

  const refresh = () => {
    void db.courses.orderBy('created_at').reverse().toArray().then(setCourses)
    void db.cards.filter(c => c.mastery !== null && c.mastery < 60).count().then(setWeakCount)
    void countDueCards().then(setDueCount)
  }

  useEffect(() => {
    refresh()
    return subscribeDataChanged(refresh)
  }, [])

  // Ctrl+K 全局搜索
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        document.getElementById('global-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (keyword.trim()) navigate(`/search?q=${encodeURIComponent(keyword.trim())}`)
  }

  const loadDemo = async () => {
    const existing = await db.courses.count()
    if (existing > 0 && !confirm('已存在课程数据，仍要载入示例数据吗？（会追加）')) return
    await seedDemoData()
    refresh()
  }

  return (
    <div className="relative flex h-screen overflow-hidden">
      {/* 底图：四团缓慢漂移的绿色光斑，玻璃材质的模糊对象 */}
      <div className="bg-blobs" aria-hidden="true"><i className="bb1" /><i className="bb2" /><i className="bb3" /><i className="bb4" /></div>
      <aside className="glass-side relative z-10 flex w-60 shrink-0 flex-col border-r border-line">
        <Link to="/" className="flex items-center gap-3 px-6 pb-4 pt-6">
          <span className="flex h-10 w-10 items-center justify-center rounded-card bg-primary text-white shadow-soft">
            <BookOpenCheck size={20} strokeWidth={1.8} />
          </span>
          <span>
            <span className="block text-base font-semibold text-ink">ExamPack</span>
            <span className="block text-xs text-sub">考前复习包</span>
          </span>
        </Link>

        <div className="px-4 pb-2">
          <form onSubmit={onSearch} className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
            <input
              id="global-search"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="搜索卡片 Ctrl+K"
              className="w-full rounded-card border border-line bg-bg py-1.5 pl-9 pr-3 text-sm outline-none transition-colors focus:border-primary"
            />
          </form>
        </div>

        <nav className="mt-2 space-y-1 px-4">
          <NavItem to="/" icon={<GraduationCap size={17} strokeWidth={1.8} />} label="课程库" end />
          <NavItem to="/map" icon={<Orbit size={17} strokeWidth={1.8} />} label="知识星图" />
          <NavItem to="/today" icon={<Clock3 size={17} strokeWidth={1.8} />} label="学习仪表盘" />
          <NavItem to="/review" icon={<CalendarCheck2 size={17} strokeWidth={1.8} />} label="今日复习" badge={dueCount || undefined} badgeTone="primary" />
          <NavItem to="/weak" icon={<Flame size={17} strokeWidth={1.8} />} label="薄弱队列" badge={weakCount || undefined} />
          <NavItem to="/settings" icon={<Settings size={17} strokeWidth={1.8} />} label="设置" dot={!llm} />
        </nav>

        <div className="mt-6 px-6 pb-1 text-xs font-medium tracking-wide text-sub">我的课程</div>
        <div className="flex-1 space-y-1 overflow-y-auto px-4 py-1">
          {courses.map(c => (
            <Link
              key={c.id}
              to={`/course/${c.id}`}
              className="flex items-center gap-2.5 rounded-card px-3 py-2 text-sm text-ink transition-colors hover:bg-primary-soft"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
              <span className="truncate">{c.name}</span>
            </Link>
          ))}
        </div>

        {/* 主题切换 */}
        <div className="mx-4 mb-2 flex gap-1 rounded-card bg-bg p-1">
          {THEMES.map(t => (
            <button key={t.key} title={t.label} onClick={() => void setTheme(t.key)}
              className={`flex flex-1 items-center justify-center rounded-lg py-1.5 transition-colors ${
                theme === t.key ? 'bg-surface text-primary shadow-sm' : 'text-sub hover:text-ink'
              }`}>
              {t.icon}
            </button>
          ))}
        </div>

        <div className="border-t border-line p-4">
          {/* 登录状态：邮箱或本地模式，退出后回到登录页 */}
          <div className="mb-3 flex items-center gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${isGuest ? 'bg-primary' : 'bg-warn'}`}
              title={isGuest ? '本地模式' : '已登录'}
            />
            <span className="flex-1 truncate text-xs text-sub" title={email ?? '本地模式'}>
              {email ?? '本地模式 · 数据在本机'}
            </span>
            <button
              onClick={logout}
              title={isGuest ? '退出本地模式，返回登录页' : '退出登录，返回登录页'}
              className="rounded-lg p-1.5 text-sub transition-colors hover:bg-primary-soft hover:text-ink"
            >
              <LogOut size={14} strokeWidth={1.8} />
            </button>
          </div>
          <button onClick={loadDemo} className="btn-ghost w-full justify-center text-xs">
            <Database size={14} strokeWidth={1.8} />
            载入示例数据
          </button>
        </div>
      </aside>

      <main className="relative z-10 flex-1 overflow-y-auto">
        {/* 以路径为 key：切换页面时重挂载并播放上浮淡入动画（已适配降低动态偏好） */}
        <div key={location.pathname} className="animate-rise">
          <Outlet />
        </div>
      </main>

      {/* 首次使用引导：只出现一次，可一键载入示例数据 */}
      <Onboarding onSeeded={refresh} />
    </div>
  )
}
