import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { LLMConfig } from '../types'
import { DEFAULT_DAILY_GOAL, getDailyGoal, getFontScale, getLLMConfig, getSetting, setSetting } from '../db/db'

export type ThemeMode = 'light' | 'dark' | 'system'

interface SettingsState {
  llm: LLMConfig | null
  fontScale: number
  dailyGoal: number
  theme: ThemeMode
  setTheme: (t: ThemeMode) => Promise<void>
  reload: () => Promise<void>
}

const SettingsCtx = createContext<SettingsState>({
  llm: null, fontScale: 1, dailyGoal: DEFAULT_DAILY_GOAL, theme: 'light', setTheme: async () => {}, reload: async () => {},
})

const applyTheme = (theme: ThemeMode) => {
  const dark = theme === 'dark'
    || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [llm, setLlm] = useState<LLMConfig | null>(null)
  const [fontScale, setFontScale] = useState(1)
  const [dailyGoal, setDailyGoal] = useState(DEFAULT_DAILY_GOAL)
  const [theme, setThemeState] = useState<ThemeMode>('light')

  const reload = useCallback(async () => {
    const [nextLlm, nextFontScale, nextDailyGoal, savedTheme] = await Promise.all([
      getLLMConfig(), getFontScale(), getDailyGoal(), getSetting('theme', 'light'),
    ])
    setLlm(nextLlm)
    setFontScale(nextFontScale)
    setDailyGoal(nextDailyGoal)
    const themeValue = savedTheme as ThemeMode
    setThemeState(themeValue)
    applyTheme(themeValue)
  }, [])

  useEffect(() => { void reload() }, [reload])

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])

  // 跟随系统主题变化
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = () => { if (theme === 'system') applyTheme('system') }
    mq.addEventListener('change', listener)
    return () => mq.removeEventListener('change', listener)
  }, [theme])

  const setTheme = async (t: ThemeMode) => {
    await setSetting('theme', t)
    setThemeState(t)
    applyTheme(t)
  }

  return (
    <SettingsCtx.Provider value={{ llm, fontScale, dailyGoal, theme, setTheme, reload }}>
      {children}
    </SettingsCtx.Provider>
  )
}

export function useSettings(): SettingsState {
  return useContext(SettingsCtx)
}
