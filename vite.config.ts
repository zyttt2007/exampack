import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import http from 'node:http'
import https from 'node:https'
import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * 通用 LLM 代理：前端把真实 API 地址放在 x-llm-base 请求头，
 * 本中间件将 /api/llm/* 转发到对应 OpenAI 兼容端点。
 * 作用：规避浏览器 CORS、不把密钥写进前端代码。
 * 桌面版迁移时：同样的逻辑移到 Electron 主进程（net 模块），前端代码零改动。
 */
function llmProxy(): Plugin {
  const handler = (req: IncomingMessage, res: ServerResponse) => {
    const base = String(req.headers['x-llm-base'] ?? '').replace(/\/+$/, '')
    if (!/^https?:\/\//.test(base)) {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('缺少 x-llm-base 或格式非法，请先在设置中配置 API 地址')
      return
    }
    let target: URL
    try {
      target = new URL(base + req.url)
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('目标地址无法解析')
      return
    }
    const mod = target.protocol === 'https:' ? https : http
    const headers: Record<string, string | string[]> = {}
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue
      if (['host', 'x-llm-base', 'connection', 'origin', 'referer'].includes(k)) continue
      headers[k] = v
    }
    const upstream = mod.request(target, { method: req.method, headers }, (ur) => {
      res.writeHead(ur.statusCode ?? 502, ur.headers)
      ur.pipe(res)
    })
    upstream.on('error', (e) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
      }
      res.end(JSON.stringify({ error: { message: `代理请求失败：${e.message}` } }))
    })
    req.pipe(upstream)
  }
  return {
    name: 'llm-proxy',
    configureServer(server) {
      server.middlewares.use('/api/llm', handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/llm', handler)
    },
  }
}

// 部署沙箱注入 PORT 并要求绑定 0.0.0.0；allowedHosts 允许反向代理域名访问 Vite
const deployPort = Number(process.env.PORT) || 3000

export default defineConfig({
  plugins: [react(), llmProxy()],
  server: { port: deployPort, host: '0.0.0.0', allowedHosts: true, strictPort: false },
  preview: { port: deployPort, host: '0.0.0.0', allowedHosts: true, strictPort: false },
})
