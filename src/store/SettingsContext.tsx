import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { LLMConfig } from '../types'
import { DEFAULT_DAILY_GOAL, getDailyGoal, getFontScale, getLLMConfig } from '../db/db'

interface SettingsState {
  llm: LLMConfig | null
  fontScale: number
  dailyGoal: number
  reload: () => Promise<void>
}

const SettingsCtx = createContext<SettingsState>({
  llm: null, fontScale: 1, dailyGoal: DEFAULT_DAILY_GOAL, reload: async () => {},
})

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [llm, setLlm] = useState<LLMConfig | null>(null)
  const [fontScale, setFontScale] = useState(1)
  const [dailyGoal, setDailyGoal] = useState(DEFAULT_DAILY_GOAL)

  const reload = async () => {
    const [nextLlm, nextFontScale, nextDailyGoal] = await Promise.all([
      getLLMConfig(), getFontScale(), getDailyGoal(),
    ])
    setLlm(nextLlm)
    setFontScale(nextFontScale)
    setDailyGoal(nextDailyGoal)
  }

  useEffect(() => { void reload() }, [])

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])

  return (
    <SettingsCtx.Provider value={{ llm, fontScale, dailyGoal, reload }}>
      {children}
    </SettingsCtx.Provider>
  )
}

export function useSettings(): SettingsState {
  return useContext(SettingsCtx)
}
