import { HashRouter, Route, Routes } from 'react-router-dom'
// HashRouter：桌面阶段 Electron file:// 加载时无需服务器路由重写，网页→软件零改动
import { SettingsProvider } from './store/SettingsContext'
import { AuthProvider, useAuth } from './store/AuthContext'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { StarMap } from './pages/StarMap'
import { ImportWizard } from './pages/ImportWizard'
import { CoursePage } from './pages/CoursePage'
import { CardDetail } from './pages/CardDetail'
import { QuizPage } from './pages/QuizPage'
import { WeakQueue } from './pages/WeakQueue'
import { Today } from './pages/Today'
import { SearchPage } from './pages/SearchPage'
import { SettingsPage } from './pages/SettingsPage'
import { TodayReview } from './pages/TodayReview'

/**
 * 登录门控：
 * - 启动读 auth.session（30 天），未过期直接进应用，不显示登录页
 * - 本地模式（离线入口）与登录态平权，都进入完整应用
 * - 退出登录 / 退出本地模式后回到登录页
 */
function AuthGate() {
  const { status } = useAuth()
  if (status === 'loading') {
    return <div className="flex h-screen items-center justify-center bg-bg text-sm text-sub">正在加载…</div>
  }
  if (status === 'login') return <Login />
  return (
    <HashRouter>
      <SettingsProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/map" element={<StarMap />} />
            <Route path="/review" element={<TodayReview />} />
            <Route path="/course/:id" element={<CoursePage />} />
            <Route path="/course/:id/import" element={<ImportWizard />} />
            <Route path="/course/:id/quiz" element={<QuizPage />} />
            <Route path="/card/:cardId" element={<CardDetail />} />
            <Route path="/weak" element={<WeakQueue />} />
            <Route path="/today" element={<Today />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Home />} />
          </Route>
        </Routes>
      </SettingsProvider>
    </HashRouter>
  )
}

export function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  )
}
