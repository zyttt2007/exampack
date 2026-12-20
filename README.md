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

## 学习功能

- **今日学习仪表盘**：首页汇总今日进度环、连续学习天数、卡片总量、已掌握 / 待巩固数量，以及各课程的平均掌握度与薄弱卡片数。
- **今日复习（`#/review`）**：到期卡片全部优先、按可提取性从低到高排序，再用「每日目标 − 今日已复习」的剩余额度加入新卡预习。支持按课程筛选、分段进度条、完成总结；中途离开时已评分的卡片即时保存。
- **翻卡快捷键**：复习时按 `空格` 或 `回车` 翻面；翻面后按 `1` 重来 / `2` 模糊 / `3` 记得 / `4` 轻松。评分会更新 FSRS 状态、掌握度、薄弱队列和下次复习时间。
- **每日学习目标**：设置页可选 10 / 20 / 30 / 50 张/天，立即生效；首页与今日复习页同步展示进度和连续学习天数。
- **课程统计增强**：除掌握度分布外，新增近 7 天复习节奏（复习次数、正确率）和最近自测成绩记录。
- **卡片标记**：卡片详情可标记「没看懂」或「卡片有错」，再次点击取消，标记会同步到课程列表与 CSV 导出。

## 架构

- React 18 + TypeScript + Vite + Tailwind（视觉规范：深绿 #2F6B4F / 背景 #FAF9F6 / 15px 行高 1.7 / 圆角 12 / 8 的倍数间距 / lucide 线性图标）
- 数据：Dexie (IndexedDB) 八张表 `courses / materials / parse_jobs / cards / quiz_sessions / quiz_items / review_logs / settings`，全部业务只经 `src/db` 访问数据——桌面版换 better-sqlite3 时上层不动
- PDF 解析：pdfjs-dist 逐页提取，`<50` 字判疑似扫描页（不做 OCR）
- AI：OpenAI 兼容 chat/completions，走 Vite 中间件 `/api/llm` 代理（规避 CORS 与密钥暴露；桌面版改走主进程 IPC）
- 调度：精简 FSRS（`src/services/scheduler.ts`），掌握度 = 50%×可提取性 + 50%×近 3 次正确率；薄弱队列 = mastery<60 按 R 升序

## 六步生成流水线

解析预览（不耗 AI）→ 章节大纲 → 分块抽卡 → Schema 校验与修复（部分接受）→ 人工确认（接受/编辑/拒绝）→ 入库。只有人工接受的卡片才会入库。

## 迭代记录

**登录入口（login.html 移植为应用门控）**
- 改了什么：新增 `src/store/AuthContext.tsx` 登录态门控——启动读 `auth.session`（30 天），未过期直达应用；新增 `src/pages/Login.tsx` + `login.css`（独立作用域），四角色动效登录页（视差/随机眨眼/聚焦联动气泡/五态状态机/连错 5 次锁 60s），`prefers-reduced-motion` 降级可完整使用；侧栏底部显示登录状态并可退出
- 登录不是门槛：「先不登录，直接开始」进入本地模式，导入/卡片/答题/队列全功能可用（标签页内刷新保持）
- 认证接缝：真实后端接入只需替换 `AuthContext.authenticate()`（当前演示规则：任意邮箱 + 密码 123456）；绝不存明文密码

**第二轮（UI 高级化 + 功能加厚）**
- 改了什么：深色模式（CSS 变量主题系统）、仪表盘首页（考试倒计时/复习热力图/连续打卡）、今日复习页（键盘快捷键）、统计升级（掌握度趋势折线/章节对比）、骨架屏、Markdown 导出
- 为什么改：对标《个人标志性成果提交要求》——界面要有设计感、功能要高于阶段作业、要有一眼能看出的迭代差异
- 效果：界面从 8 个增至 9 个，功能模块从 4 个增至 5 个，主题 3 档，键盘操作 4 组

**第一轮（主线跑通）**：导入解析、卡片 CRUD、自测判分、薄弱队列、SQLite 同构八表、GitHub 首版提交。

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
