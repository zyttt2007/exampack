import { useState } from 'react'
import { Download, Trash2, Check, Sun, Moon, Laptop } from 'lucide-react'
import { clearAllData, db, exportBackupJSON, setSetting } from '../db/db'
import { testConnection } from '../services/llm'
import { download } from '../services/export'
import { ACCENTS, useSettings, type ThemeMode } from '../store/SettingsContext'

const FONT_SCALES = [
  { label: '小', value: 0.9 },
  { label: '标准', value: 1 },
  { label: '大', value: 1.15 },
  { label: '特大', value: 1.3 },
]

const DAILY_GOALS = [10, 20, 30, 50]

const PRESETS = [
  { label: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenAI', baseURL: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'Moonshot', baseURL: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
]

const THEMES: { key: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { key: 'light', label: '浅色', icon: <Sun size={16} /> },
  { key: 'dark', label: '深色', icon: <Moon size={16} /> },
  { key: 'system', label: '跟随系统', icon: <Laptop size={16} /> },
]

/** 设置页：API Key、模型、生成档位、字号、数据备份导出 */
export function SettingsPage() {
  const { llm, fontScale, dailyGoal, theme, setTheme, accent, setAccent, reload } = useSettings()
  const [baseURL, setBaseURL] = useState(llm?.baseURL ?? 'https://api.deepseek.com/v1')
  const [apiKey, setApiKey] = useState(llm?.apiKey ?? '')
  const [model, setModel] = useState(llm?.model ?? 'deepseek-chat')
  const [tier, setTier] = useState<'fast' | 'standard'>(llm?.tier ?? 'fast')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState<'idle' | 'ok' | 'fail' | 'loading'>('idle')
  const [testMsg, setTestMsg] = useState('')

  const save = async () => {
    setSaving(true)
    await db.settings.put({
      key: 'llm', value: JSON.stringify({ baseURL: baseURL.trim(), apiKey: apiKey.trim(), model: model.trim(), tier }),
    })
    await reload()
    setSaving(false)
  }

  const test = async () => {
    setTesting('loading'); setTestMsg('')
    try {
      await testConnection({ baseURL: baseURL.trim(), apiKey: apiKey.trim(), model: model.trim(), tier })
      setTesting('ok')
    } catch (e) {
      setTesting('fail')
      setTestMsg(e instanceof Error ? e.message : String(e))
    }
  }

  const backup = async () => {
    const json = await exportBackupJSON()
    download(`exampack-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json')
    alert('备份已导出。注意：备份包含你的 API Key 和全部笔记卡片，请私密保存，不要上传到公共位置。')
  }

  const clearAll = async () => {
    if (!confirm('清空全部课程、卡片和复习记录？（设置保留）此操作不可恢复，建议先导出备份。')) return
    await clearAllData()
    alert('已清空。')
  }

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <header className="mb-8">
        <h1 className="text-xl font-semibold text-ink">设置</h1>
        <p className="mt-0.5 text-sm text-sub">AI 配置保存在本机 IndexedDB（网页与桌面版相同），不会上传服务器；导出备份请妥善保管。</p>
      </header>

      <section className="card-surface mb-4 space-y-4">
        <h2 className="text-base font-medium">AI 模型（OpenAI 兼容接口）</h2>
        <div className="flex gap-2">
          {PRESETS.map(p => (
            <button key={p.label} onClick={() => { setBaseURL(p.baseURL); setModel(p.model) }}
              className="rounded-card border border-line px-3 py-1.5 text-sm text-sub hover:border-primary hover:text-primary">
              {p.label}
            </button>
          ))}
        </div>
        <div>
          <label className="mb-1 block text-sm text-sub">API 地址（Base URL）</label>
          <input className="input-base" value={baseURL} onChange={e => setBaseURL(e.target.value)} placeholder="https://api.deepseek.com/v1" />
        </div>
        <div>
          <label className="mb-1 block text-sm text-sub">API Key</label>
          <input className="input-base" type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="sk-…" />
        </div>
        <div>
          <label className="mb-1 block text-sm text-sub">模型名称</label>
          <input className="input-base" value={model} onChange={e => setModel(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-sm text-sub">生成档位</label>
          <div className="flex gap-2">
            {(['fast', 'standard'] as const).map(t => (
              <button key={t} onClick={() => setTier(t)}
                className={`rounded-card border px-4 py-2 text-sm ${tier === t ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub'}`}>
                {t === 'fast' ? '快速（每批最多 6 张）' : '标准（每批最多 10 张）'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-primary" disabled={saving || !apiKey.trim() || !baseURL.trim()} onClick={() => void save()}>
            {saving ? '保存中…' : '保存配置'}
          </button>
          <button className="btn-secondary" disabled={testing === 'loading' || !apiKey.trim()} onClick={() => void test()}>
            {testing === 'loading' ? '测试中…' : '测试连接'}
          </button>
          {testing === 'ok' && <span className="flex items-center gap-1 text-sm text-primary"><Check size={15} /> 连接正常</span>}
          {testing === 'fail' && <span className="text-sm text-danger" title={testMsg}>连接失败（悬停查看原因）</span>}
        </div>
      </section>

      <section className="card-surface mb-4 space-y-3">
        <h2 className="text-base font-medium">外观主题</h2>
        <p className="text-xs text-sub">夜间复习时深色模式更护眼；数据会自动记住选择。</p>
        <div className="flex gap-2">
          {THEMES.map(t => (
            <button key={t.key} onClick={() => void setTheme(t.key)}
              className={`flex items-center gap-2 rounded-card border px-4 py-2 text-sm transition-colors ${
                theme === t.key ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub hover:border-primary'
              }`}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <div className="pt-1">
          <p className="text-sm text-sub">强调色 <span className="ml-1 text-xs">按钮、进度条、标签会一起变</span></p>
          <div className="mt-2 flex gap-3">
            {ACCENTS.map(a => (
              <button key={a.hex} title={a.label} aria-label={`强调色：${a.label}`} aria-pressed={accent === a.hex}
                onClick={() => void setAccent(a.hex)}
                className={`h-7 w-7 rounded-full border-2 border-white shadow-soft transition-transform hover:scale-110 ${
                  accent === a.hex ? 'scale-110 outline outline-2 outline-offset-2 outline-primary/60' : ''
                }`}
                style={{ background: a.hex }} />
            ))}
          </div>
        </div>
      </section>

      <section className="card-surface mb-4 space-y-3">
        <h2 className="text-base font-medium">字号</h2>
        <div className="flex gap-2">
          {FONT_SCALES.map(f => (
            <button key={f.value} onClick={() => { void setSetting('font_scale', String(f.value)); void reload() }}
              className={`rounded-card border px-4 py-2 text-sm ${fontScale === f.value ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub'}`}>
              {f.label}
            </button>
          ))}
        </div>
      </section>

      <section className="card-surface mb-4 space-y-3">
        <div>
          <h2 className="text-base font-medium">每日学习目标</h2>
          <p className="mt-0.5 text-xs text-sub">「今日复习」会先安排全部到期卡片，再用剩余额度加入新卡预习。调整后立即生效。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {DAILY_GOALS.map(n => (
            <button key={n} onClick={() => { void (async () => { await setSetting('daily_goal', String(n)); await reload() })() }}
              className={`rounded-card border px-4 py-2 text-sm ${dailyGoal === n ? 'border-primary bg-primary-soft font-medium text-primary' : 'border-line text-sub hover:border-primary/50 hover:text-primary'}`}>
              {n} 张 / 天
            </button>
          ))}
          {!DAILY_GOALS.includes(dailyGoal) && (
            <span className="rounded-card border border-primary bg-primary-soft px-4 py-2 text-sm font-medium text-primary">当前 {dailyGoal} 张 / 天</span>
          )}
        </div>
      </section>

      <section className="card-surface space-y-4">
        <h2 className="text-base font-medium">数据</h2>
        <div className="flex flex-wrap gap-3">
          <button className="btn-secondary" onClick={() => void backup()}>
            <Download size={15} strokeWidth={1.8} /> 导出备份（JSON）
          </button>
          <button className="btn-ghost text-danger" onClick={() => void clearAll()}>
            <Trash2 size={15} strokeWidth={1.8} /> 清空全部数据
          </button>
        </div>
        <p className="text-xs text-sub">
          数据保存在本机 IndexedDB（数据库名 exampack，网页与桌面版相同）。换浏览器或清除应用数据前请先导出备份。
        </p>
      </section>
    </div>
  )
}
