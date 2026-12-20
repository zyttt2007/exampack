import { HashRouter, Route, Routes } from 'react-router-dom'
// HashRouter：桌面阶段 Electron file:// 加载时无需服务器路由重写，网页→软件零改动
import { SettingsProvider } from './store/SettingsContext'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { ImportWizard } from './pages/ImportWizard'
import { CoursePage } from './pages/CoursePage'
import { CardDetail } from './pages/CardDetail'
import { QuizPage } from './pages/QuizPage'
import { WeakQueue } from './pages/WeakQueue'
import { Today } from './pages/Today'
import { SearchPage } from './pages/SearchPage'
import { SettingsPage } from './pages/SettingsPage'
import { TodayReview } from './pages/TodayReview'

export function App() {
  return (
    <HashRouter>
      <SettingsProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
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
