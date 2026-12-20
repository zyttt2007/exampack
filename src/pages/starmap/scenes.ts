/* ============================================================
   星图场景数据：功能结构图 + AI 流程图
   两个场景共用同一套 3D 渲染器（SceneCanvas）。
   节点 desc 是自动导览与点击详情的讲解文案。
   ============================================================ */

export type V3 = [number, number, number]
export type Tone = 'primary' | 'warn' | 'danger' | 'ink'
/** module/code=圆形，ai=圆形+旋转虚线环，human=圆角方块 */
export type NodeKind = 'module' | 'code' | 'ai' | 'human'

export interface SceneNode {
  id: string
  label: string
  pos: V3
  tone: Tone
  kind: NodeKind
  /** 一句话讲解（导览与详情用） */
  desc: string
  /** 节点下方的第二行小字（模块视图里被真实计数覆盖） */
  caption?: string
}

export interface SceneLink {
  from: string
  to: string
  label: string
}

export interface Scene {
  id: 'modules' | 'ai'
  title: string
  subtitle: string
  nodes: SceneNode[]
  links: SceneLink[]
  /** 图例：颜色含义 */
  legend: { tone: Tone; label: string }[]
  exportName: string
}

/* ---------- 场景一：功能结构（模块怎么配合） ---------- */
const MODULE_NODES: SceneNode[] = [
  { id: 'hub', label: '课程库', pos: [0, 0, 0], tone: 'primary', kind: 'module',
    desc: '所有内容的入口：新建课程、查看掌握度与章节对比，进入导入、自测。' },
  { id: 'imp', label: '导入课件', pos: [-2.5, 1.0, 0.5], tone: 'primary', kind: 'module',
    desc: '上传 PDF 后由 AI 生成卡片。需要先在设置里配置 AI 接口，失败批次可重试。' },
  { id: 'cards', label: '卡片库', pos: [2.1, 1.5, -0.9], tone: 'primary', kind: 'module',
    desc: '人工确认后的卡片在这里，可编辑、删除、标记，也能导出 CSV 或 Markdown。' },
  { id: 'review', label: '今日复习', pos: [2.6, -0.5, 0.8], tone: 'warn', kind: 'module',
    desc: '按间隔重复算法挑出今天到期的卡片，翻卡评分，支持键盘快捷键。' },
  { id: 'quiz', label: '抽卡自测', pos: [0.5, -1.6, -1.7], tone: 'primary', kind: 'module',
    desc: 'AI 依据卡片出单选题，答错后给出错因与提醒，结果写回掌握度。' },
  { id: 'weak', label: '薄弱队列', pos: [-1.9, -1.4, -0.9], tone: 'danger', kind: 'module',
    desc: '掌握度低于 60 的卡片自动汇入，最弱的优先回到复习，形成补差闭环。' },
  { id: 'today', label: '学习仪表盘', pos: [-0.2, 2.2, -1.2], tone: 'primary', kind: 'module',
    desc: '今日计划、连续学习天数、热力图与近七天节奏，让进度看得见。' },
  { id: 'search', label: '全局搜索', pos: [-1.5, 2.0, 1.5], tone: 'primary', kind: 'module',
    desc: '跨课程检索卡片，Ctrl+K 随时唤起，无结果时给出换关键词的提示。' },
  { id: 'settings', label: '设置', pos: [0.3, -2.2, 1.4], tone: 'primary', kind: 'module',
    desc: 'AI 接口、每日目标、外观主题与数据备份，清空数据需二次确认。' },
]

const MODULE_LINKS: SceneLink[] = [
  { from: 'hub', to: 'imp', label: '在课程内导入 PDF' },
  { from: 'imp', to: 'cards', label: 'AI 生成卡片，人工确认后入库' },
  { from: 'hub', to: 'cards', label: '每门课程拥有自己的卡片' },
  { from: 'cards', to: 'review', label: '到期卡片进入今日复习' },
  { from: 'cards', to: 'quiz', label: '按课程抽卡出题' },
  { from: 'review', to: 'weak', label: '评分更新掌握度' },
  { from: 'quiz', to: 'weak', label: '判分结果写入薄弱队列' },
  { from: 'weak', to: 'review', label: '最弱的卡优先回到复习' },
  { from: 'review', to: 'today', label: '复习记录汇成学习仪表盘' },
  { from: 'hub', to: 'today', label: '课程进度一览' },
  { from: 'hub', to: 'search', label: '跨课程检索卡片' },
  { from: 'settings', to: 'imp', label: '配置 AI 接口后才能出卡' },
]

/* ---------- 场景二：AI 流程（哪些步由代码决定，哪些由模型决定） ---------- */
/** 螺旋上升的一条链路：导入在顶端，自测在底部 */
const helix = (i: number, total: number): V3 => {
  const a = i * 1.02 + 0.4
  const r = 2.15
  return [Math.cos(a) * r, 2.05 - (i / (total - 1)) * 4.0, Math.sin(a) * r]
}

const AI_STEPS: Omit<SceneNode, 'pos'>[] = [
  { id: 'parse', label: '① 解析课件', tone: 'primary', kind: 'code',
    desc: '代码：PDF 按页提取文本并分批，不调模型。失败时提示解析失败，可重新选择文件。' },
  { id: 'outline', label: '② 章节大纲', tone: 'warn', kind: 'ai',
    desc: '模型：输入课程名与本批原文，只输出 3-5 个核心概念的 JSON，作为下一步的上下文。' },
  { id: 'cards', label: '③ 分块抽卡', tone: 'warn', kind: 'ai',
    desc: '模型：提示词限定"只依据原文、每卡一个知识点、标注页码章节"，禁止扩展教材外知识。' },
  { id: 'schema', label: '④ 校验修复', tone: 'primary', kind: 'code',
    desc: '代码：逐张校验字段，格式不对的丢弃、能解析的保留，不让一条坏数据拖垮整批。' },
  { id: 'confirm', label: '⑤ 人工确认', tone: 'ink', kind: 'human',
    desc: '人：逐张勾选、修改或删除。入不入库由你决定，模型不能替你入库。' },
  { id: 'store', label: '⑥ 写入本地库', tone: 'primary', kind: 'code',
    desc: '代码：事务写入 IndexedDB 的 cards 表，关掉应用数据仍在，可备份导出。' },
  { id: 'quiz', label: '⑦ 出题与讲评', tone: 'warn', kind: 'ai',
    desc: '模型：依据卡片出单选题；答错时只讲这一题的错因与提醒，不发散。失败不阻塞手动评分。' },
]

const AI_LINKS: SceneLink[] = [
  { from: 'parse', to: 'outline', label: '分页文本（≤6000 字/批）' },
  { from: 'outline', to: 'cards', label: '大纲作为抽卡上下文' },
  { from: 'cards', to: 'schema', label: 'JSON 数组，逐张校验' },
  { from: 'schema', to: 'confirm', label: '只把合法卡片交给人' },
  { from: 'confirm', to: 'store', label: '勾选后才入库' },
  { from: 'store', to: 'quiz', label: '卡片成为出题素材' },
  { from: 'quiz', to: 'store', label: '判分写回掌握度' },
]

export const SCENES: Scene[] = [
  {
    id: 'modules',
    title: '功能结构图',
    subtitle: '每个光点是一个模块，流动的连线表示它们怎样配合。拖拽旋转，点击模块直接进入。',
    nodes: MODULE_NODES,
    links: MODULE_LINKS,
    legend: [
      { tone: 'primary', label: '内容与工具模块' },
      { tone: 'warn', label: '今日待办' },
      { tone: 'danger', label: '需要补强的薄弱点' },
    ],
    exportName: 'exampack-功能结构图',
  },
  {
    id: 'ai',
    title: 'AI 流程图',
    subtitle: '从一份课件到可复习的卡片：绿色由代码决定，琥珀色由模型决定，灰色由人决定。点击节点看每步的输入输出与失败处理。',
    nodes: AI_STEPS.map((s, i) => ({ ...s, pos: helix(i, AI_STEPS.length) })),
    links: AI_LINKS,
    legend: [
      { tone: 'primary', label: '代码决定：分页、校验、入库' },
      { tone: 'warn', label: '模型决定：大纲、卡片、出题讲评' },
      { tone: 'ink', label: '人决定：哪些卡片入库' },
    ],
    exportName: 'exampack-AI流程图',
  },
]
