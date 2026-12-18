# ExamPack 考前复习包（Web 版）

把一学期的课件丢进去，自动变成能背、能测、能补的复习包。本仓库是 **Web 版**（先网页、后软件路线的第一阶段），桌面版（Electron + SQLite）将复用全部前端代码。

## 快速开始

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # 类型检查
npm run build      # 产出静态文件
```

首次使用：点左侧「载入示例数据」可无 API Key 体验完整流程（卡片、自测、薄弱队列、统计）。要启用 AI 出卡/出题，去「设置」填任意 OpenAI 兼容接口（DeepSeek / OpenAI / Moonshot）的 Base URL、Key、模型名。

## 架构

- React 18 + TypeScript + Vite + Tailwind（视觉规范：深绿 #2F6B4F / 背景 #FAF9F6 / 15px 行高 1.7 / 圆角 12 / 8 的倍数间距 / lucide 线性图标）
- 数据：Dexie (IndexedDB) 八张表 `courses / materials / parse_jobs / cards / quiz_sessions / quiz_items / review_logs / settings`，全部业务只经 `src/db` 访问数据——桌面版换 better-sqlite3 时上层不动
- PDF 解析：pdfjs-dist 逐页提取，`<50` 字判疑似扫描页（不做 OCR）
- AI：OpenAI 兼容 chat/completions，走 Vite 中间件 `/api/llm` 代理（规避 CORS 与密钥暴露；桌面版改走主进程 IPC）
- 调度：精简 FSRS（`src/services/scheduler.ts`），掌握度 = 50%×可提取性 + 50%×近 3 次正确率；薄弱队列 = mastery<60 按 R 升序

## 六步生成流水线

解析预览（不耗 AI）→ 章节大纲 → 分块抽卡 → Schema 校验与修复（部分接受）→ 人工确认（接受/编辑/拒绝）→ 入库。只有人工接受的卡片才会入库。

## 网页 → 桌面迁移路径（第二阶段）

1. `electron/` 主进程：创建 BrowserWindow 加载 `dist/index.html`（已用 HashRouter，file:// 可用）
2. `src/db/db.ts` 换成 better-sqlite3 + IPC 实现（表结构同构，见 `src/types.ts`）
3. LLM 代理从 Vite 中间件移到主进程 `net` 模块
4. API Key 改用 `safeStorage` 加密存储；数据放 `app.getPath('userData')`
5. electron-builder 打包（注意 better-sqlite3 需 `@electron/rebuild` 重建，构建前确认应用进程已退出）

## 边界（照 LIMITATIONS 风格写死）

- 只支持文本型 PDF；扫描件不做 OCR，检测到会明确提示
- 不解析 PPTX（PPT 请另存为 PDF）；不做视频/音频课件
- 不做多人共享题库、AI 整章笔记、手机端
- AI 生成的卡片与判分未经事实核验，提供"没看懂/卡片有错"标记入口
- 所有数据仅存本机，无任何上传/云同步
