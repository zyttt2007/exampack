import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { LLMConfig } from '../types'
import { DEFAULT_DAILY_GOAL, getDailyGoal, getFontScale, getLLMConfig, getSetting, setSetting } from '../db/db'

export type ThemeMode = 'light' | 'dark' | 'system'

/** 可选强调色：按钮、进度条、标签、导航徽标全部跟随 */
export const ACCENTS = [
  { label: '墨绿', hex: '#12694F' },
  { label: '靛蓝', hex: '#1F5FA6' },
  { label: '赭金', hex: '#8A5A16' },
  { label: '青莲', hex: '#6B3F9E' },
  { label: '玫红', hex: '#B23A5B' },
] as const

export const DEFAULT_ACCENT = ACCENTS[0].hex

interface SettingsState {
  llm: LLMConfig | null
  fontScale: number
  dailyGoal: number
  theme: ThemeMode
  accent: string
  setTheme: (t: ThemeMode) => Promise<void>
  setAccent: (hex: string) => Promise<void>
  reload: () => Promise<void>
}

const SettingsCtx = createContext<SettingsState>({
  llm: null, fontScale: 1, dailyGoal: DEFAULT_DAILY_GOAL, theme: 'light', accent: DEFAULT_ACCENT,
  setTheme: async () => {}, setAccent: async () => {}, reload: async () => {},
})

const hexToRgb = (hex: string): number[] | null => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null
}
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t))

/** 深色模式下把强调色提亮，保证在深绿玻璃上可读 */
const applyPalette = (dark: boolean, accent: string) => {
  const c = hexToRgb(accent) ?? hexToRgb(DEFAULT_ACCENT)!
  const white = [255, 255, 255]
  const black = [12, 24, 20]
  const s = (v: number[]) => v.join(' ')
  const st = document.documentElement.style
  if (dark) {
    st.setProperty('--c-primary', s(mix(c, white, .28)))
    st.setProperty('--c-primary-dark', s(c))
    st.setProperty('--c-primary-hover', s(mix(c, white, .45)))
    st.setProperty('--c-primary-soft', s(mix(c, black, .78)))
  } else {
    st.setProperty('--c-primary', s(c))
    st.setProperty('--c-primary-dark', s(mix(c, black, .18)))
    st.setProperty('--c-primary-hover', s(mix(c, black, .08)))
    st.setProperty('--c-primary-soft', s(mix(c, white, .9)))
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [llm, setLlm] = useState<LLMConfig | null>(null)
  const [fontScale, setFontScale] = useState(1)
  const [dailyGoal, setDailyGoal] = useState(DEFAULT_DAILY_GOAL)
  const [theme, setThemeState] = useState<ThemeMode>('light')
  const [accent, setAccentState] = useState<string>(DEFAULT_ACCENT)

  const isDark = (t: ThemeMode) =>
    t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  const applyTheme = useCallback((t: ThemeMode, hex: string) => {
    const dark = isDark(t)
    document.documentElement.classList.toggle('dark', dark)
    applyPalette(dark, hex)
  }, [])

  const reload = useCallback(async () => {
    const [nextLlm, nextFontScale, nextDailyGoal, savedTheme, savedAccent] = await Promise.all([
      getLLMConfig(), getFontScale(), getDailyGoal(), getSetting('theme', 'light'), getSetting('accent', DEFAULT_ACCENT),
    ])
    setLlm(nextLlm)
    setFontScale(nextFontScale)
    setDailyGoal(nextDailyGoal)
    const themeValue = savedTheme as ThemeMode
    const accentValue = hexToRgb(savedAccent) ? savedAccent : DEFAULT_ACCENT
    setThemeState(themeValue)
    setAccentState(accentValue)
    applyTheme(themeValue, accentValue)
  }, [applyTheme])

  useEffect(() => { void reload() }, [reload])

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])

  // 跟随系统主题变化
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = () => { if (theme === 'system') applyTheme('system', accent) }
    mq.addEventListener('change', listener)
    return () => mq.removeEventListener('change', listener)
  }, [theme, accent, applyTheme])

  // 外观改动先立即生效，再写入本机；即使存储失败，界面也已切换
  const setTheme = async (t: ThemeMode) => {
    setThemeState(t)
    applyTheme(t, accent)
    try { await setSetting('theme', t) } catch { /* 存储不可用时保留本次会话内的选择 */ }
  }

  const setAccent = async (hex: string) => {
    setAccentState(hex)
    applyTheme(theme, hex)
    try { await setSetting('accent', hex) } catch { /* 存储不可用时保留本次会话内的选择 */ }
  }

  return (
    <SettingsCtx.Provider value={{ llm, fontScale, dailyGoal, theme, accent, setTheme, setAccent, reload }}>
      {children}
    </SettingsCtx.Provider>
  )
}

export function useSettings(): SettingsState {
  return useContext(SettingsCtx)
}
