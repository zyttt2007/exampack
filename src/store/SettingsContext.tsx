import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { LLMConfig } from '../types'
import { getFontScale, getLLMConfig } from '../db/db'

interface SettingsState {
  llm: LLMConfig | null
  fontScale: number
  reload: () => Promise<void>
}

const SettingsCtx = createContext<SettingsState>({ llm: null, fontScale: 1, reload: async () => {} })

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [llm, setLlm] = useState<LLMConfig | null>(null)
  const [fontScale, setFontScale] = useState(1)

  const reload = async () => {
    setLlm(await getLLMConfig())
    setFontScale(await getFontScale())
  }

  useEffect(() => { void reload() }, [])

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])

  return (
    <SettingsCtx.Provider value={{ llm, fontScale, reload }}>
      {children}
    </SettingsCtx.Provider>
  )
}

export function useSettings(): SettingsState {
  return useContext(SettingsCtx)
}
