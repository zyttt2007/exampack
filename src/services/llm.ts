import type { LLMConfig } from '../types'

/** LLM 客户端：走 /api/llm（Web 为开发/构建服务器中间件，桌面版为主进程本地 HTTP 代理），此文件接口不变 */

export class LLMError extends Error {
  constructor(message: string, public retryable = true) {
    super(message)
  }
}

const TIMEOUT_MS = 20000 // 超时统一 20s
const RETRY = 1 // 失败重试一次（规格约定）

interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

async function postChat(cfg: LLMConfig, messages: ChatMessage[], json: boolean): Promise<string> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/api/llm/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-llm-base': cfg.baseURL,
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: cfg.tier === 'fast' ? 0.3 : 0.5,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: ctrl.signal,
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new LLMError(`接口返回 ${res.status}${body ? `：${body.slice(0, 200)}` : ''}`)
    }
    const data = await res.json()
    const content: string | undefined = data?.choices?.[0]?.message?.content
    if (typeof content !== 'string') throw new LLMError('返回结构异常：缺少 choices[0].message.content', false)
    return content
  } catch (e) {
    if (e instanceof LLMError) throw e
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new LLMError('请求超时（20 秒），请检查网络或稍后重试')
    }
    throw new LLMError(`网络异常：${e instanceof Error ? e.message : String(e)}`)
  } finally {
    clearTimeout(timer)
  }
}

/** 清洗模型输出：去代码围栏、截取最外层 JSON 对象 */
export function extractJSON(raw: string): string {
  let s = raw.trim()
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) s = fence[1].trim()
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    // 截断补全：只有半截时补一个 }
    if (start !== -1) return s.slice(start) + '}'
    throw new LLMError('输出中不含 JSON 对象', false)
  }
  return s.slice(start, end + 1)
}

/** 强制 JSON 输出 + 校验 + 一次修复重试 */
export async function chatJSON<T>(
  cfg: LLMConfig,
  system: string,
  user: string,
  validate: (parsed: unknown) => T | null,
): Promise<T> {
  let lastErr: Error | null = null
  for (let attempt = 0; attempt <= RETRY; attempt++) {
    const raw = await postChat(cfg, [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ], true)
    try {
      const parsed = JSON.parse(extractJSON(raw))
      const validated = validate(parsed)
      if (validated !== null) return validated
      lastErr = new LLMError('JSON 结构校验未通过（已尝试修复一次）', false)
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e))
    }
  }
  throw lastErr ?? new LLMError('模型输出解析失败')
}

export async function chatText(cfg: LLMConfig, system: string, user: string): Promise<string> {
  return postChat(cfg, [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ], false)
}

/** 连通性测试（设置页"测试连接"按钮） */
export async function testConnection(cfg: LLMConfig): Promise<void> {
  await postChat(cfg, [
    { role: 'user', content: '回复"ok"两个字符，不要输出其他内容。' },
  ], false)
}
