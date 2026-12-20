'use strict'

/**
 * ExamPack 桌面版主进程
 *
 * 设计：本地单进程 HTTP 服务（127.0.0.1 随机端口）+ BrowserWindow。
 * - 静态文件来自 vite build 产物 dist/，因此 HashRouter、Dexie/IndexedDB 与 Web 版完全一致
 * - /api/llm/* 由主进程用 Node net(http/https) 转发，沿用 Vite 中间件的 x-llm-base 约定
 * - 不启用 nodeIntegration，渲染进程仍只有浏览器能力
 */

const { app, BrowserWindow, Menu, shell } = require('electron')
const http = require('node:http')
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')

const DIST = path.join(__dirname, '..', 'dist')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
}

let server = null
let mainWindow = null

function log(level, message, extra) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    ...(extra || {}),
  })
  if (level === 'error') console.error(line)
  else console.log(line)
}

function sendFile(res, filePath, status = 200) {
  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(status, { 'content-type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}

function serveStatic(req, res) {
  let pathname
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('请求路径非法')
    return
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html'

  const filePath = path.resolve(DIST, '.' + pathname)
  if (filePath !== DIST && !filePath.startsWith(DIST + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isFile()) {
      sendFile(res, filePath)
      return
    }
    // HashRouter 的路由交给前端，未知路径回落到首页
    const fallback = path.join(DIST, 'index.html')
    fs.stat(fallback, (fallbackErr, fallbackStat) => {
      if (!fallbackErr && fallbackStat.isFile()) {
        sendFile(res, fallback)
        return
      }
      log('error', '缺少构建产物', { dist: DIST })
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('未找到构建产物，请先执行 npm run build')
    })
  })
}

function proxyLlm(req, res) {
  const base = String(req.headers['x-llm-base'] ?? '').replace(/\/+$/, '')
  if (!/^https?:\/\//.test(base)) {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('缺少 x-llm-base 或格式非法，请先在设置中配置 API 地址')
    return
  }

  const upstreamPath = req.url.replace(/^\/api\/llm/, '') || '/'
  let target
  try {
    target = new URL(base + upstreamPath)
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('目标地址无法解析')
    return
  }

  const mod = target.protocol === 'https:' ? https : http
  const headers = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (['host', 'x-llm-base', 'connection', 'origin', 'referer'].includes(key)) continue
    headers[key] = value
  }

  const upstream = mod.request(target, { method: req.method, headers }, (upstreamRes) => {
    res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
    upstreamRes.pipe(res)
  })
  upstream.on('error', (error) => {
    log('error', 'LLM 代理请求失败', { message: error.message })
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' })
    }
    res.end(JSON.stringify({ error: { message: `代理请求失败：${error.message}` } }))
  })
  req.pipe(upstream)
}

/**
 * 固定本地服务端口：IndexedDB 按 origin（含端口）隔离，随机端口会导致
 * 每次重启都换一个空库，用户配置与课程数据“看似丢失”。这里把端口固定下来，
 * 并在 userData 下记住实际端口；若被占用则顺延，仍写入文件供下次复用。
 */
const PORT_FILE = path.join(app.getPath('userData'), 'server-port.txt')

function readSavedPort() {
  try {
    const value = parseInt(fs.readFileSync(PORT_FILE, 'utf8').trim(), 10)
    if (Number.isInteger(value) && value >= 1024 && value <= 65535) return value
  } catch {}
  return 50775
}

function createLocalServer() {
  return new Promise((resolve, reject) => {
    const localServer = http.createServer((req, res) => {
      if (req.url && req.url.startsWith('/api/llm')) {
        proxyLlm(req, res)
        return
      }
      serveStatic(req, res)
    })
    const preferred = readSavedPort()
    const tryListen = (port, attempts) => {
      const onError = (err) => {
        if (err.code === 'EADDRINUSE' && attempts > 0) {
          localServer.removeListener('error', onError)
          tryListen(port + 1, attempts - 1)
        } else {
          reject(err)
        }
      }
      localServer.once('error', onError)
      localServer.listen(port, '127.0.0.1', () => {
        localServer.removeListener('error', onError)
        try { fs.writeFileSync(PORT_FILE, String(port)) } catch {}
        log('info', '本地服务已启动', { port })
        resolve({ localServer, port })
      })
    }
    tryListen(preferred, 20)
  })
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: 'ExamPack 考前复习包',
    backgroundColor: '#0f1115',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    log('error', '页面加载失败', { code, description })
  })

  return mainWindow.loadURL(`http://127.0.0.1:${port}/`)
}

async function bootstrap() {
  Menu.setApplicationMenu(null)
  const { localServer, port } = await createLocalServer()
  server = localServer
  await createWindow(port)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(port)
  })
}

app.whenReady().then(bootstrap).catch((error) => {
  log('error', '启动失败', { message: error.message })
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  if (server) server.close()
})
