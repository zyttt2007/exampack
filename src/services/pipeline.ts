import type { BatchGroup, LLMConfig, PageText } from '../types'
import { chatJSON } from './llm'

/**
 * 六步流水线的 AI 部分（步骤 3-4）：
 *   ① 解析预览（pdf.ts，不调 AI） ② 章节大纲 ③ 分块抽卡
 *   ④ Schema 校验与修复 ⑤ 人工确认（UI） ⑥ 入库（db 层）
 * 代码决定：分页、分批、校验、重试；模型决定：卡片写什么。
 */

export interface RawCard {
  front: string
  back: string
  chapter: string
  page: number
  excerpt?: string
}

const CARDS_PER_BATCH_FAST = 6
const CARDS_PER_BATCH_STD = 10

function isValidCard(c: unknown): c is RawCard {
  if (!c || typeof c !== 'object') return false
  const o = c as Record<string, unknown>
  return typeof o.front === 'string' && o.front.trim().length > 0
    && typeof o.back === 'string' && o.back.trim().length > 0
    && typeof o.chapter === 'string'
    && typeof o.page === 'number'
}

const outlineSystem = `你是一名教材考点分析助手。用户给你一段课件文本，你只输出 JSON。
任务：提炼本段文本的 3-5 个核心概念（用于后续出卡片），每个概念不超过 15 个字。
输出格式（严格遵守，只输出 JSON，不要任何解释）：
{"outline":["概念1","概念2"]}`

export async function generateOutline(
  cfg: LLMConfig, courseName: string, group: BatchGroup,
): Promise<string[]> {
  const text = group.pages.map(p => `【第${p.pageNo}页】${p.text}`).join('\n').slice(0, 6000)
  return chatJSON<string[]>(
    cfg,
    outlineSystem,
    `课程：${courseName}\n文本范围：第 ${group.fromPage}-${group.toPage} 页\n\n${text}`,
    parsed => {
      const o = parsed as { outline?: unknown }
      if (Array.isArray(o.outline) && o.outline.every(x => typeof x === 'string') && o.outline.length > 0) {
        return o.outline as string[]
      }
      return null
    },
  )
}

const cardsSystem = `你是一名命题严谨的复习卡片生成器。根据课件原文生成知识卡片（正面是问题、背面是答案）。

规则：
1. 只依据给定原文生成，原文没有的内容绝不写。
2. 每张卡片一个知识点，正面必须是完整的问句或名词，背面 50-120 字。
3. 为每张卡片标注来源页码 page 和所在章节 chapter。
4. 正确反例（禁止出现的做法）："请结合你的知识扩展""请出一道相关的题"——你不得扩展教材外知识。
5. 输出 JSON 数组，格式（严格遵守）：
{"cards":[{"front":"问题","back":"答案","chapter":"章节","page":页码}]}`

export async function generateCards(
  cfg: LLMConfig, courseName: string, chapterHint: string, outline: string[], group: BatchGroup,
): Promise<RawCard[]> {
  const maxCards = cfg.tier === 'fast' ? CARDS_PER_BATCH_FAST : CARDS_PER_BATCH_STD
  const text = group.pages.map(p => `【第${p.pageNo}页】${p.text}`).join('\n').slice(0, 6000)
  return chatJSON<RawCard[]>(
    cfg,
    cardsSystem,
    `课程：${courseName}\n本节要点：${outline.join('、')}\n章节提示：${chapterHint}\n最多生成 ${maxCards} 张卡片。\n\n原文：\n${text}`,
    parsed => {
      const o = parsed as { cards?: unknown }
      if (!Array.isArray(o.cards)) return null
      const valid = (o.cards as unknown[]).filter(isValidCard)
      // 部分接受：能解析几条算几条，不让格式问题拖垮整批
      return valid.length > 0 ? valid : null
    },
  )
}

/** 与 RawCard 匹配原文摘录（用于详情页"原文对照"） */
export function attachExcerpt(cards: RawCard[], pages: PageText[]): RawCard[] {
  return cards.map(c => {
    const page = pages.find(p => p.pageNo === c.page)
    if (!page) return c
    const key = c.front.replace(/[？?。.,，、]/g, '').slice(0, 6)
    const idx = page.text.indexOf(key.slice(0, 4))
    const excerpt = idx >= 0
      ? page.text.slice(Math.max(0, idx - 20), Math.min(page.text.length, idx + 90))
      : page.text.slice(0, 100)
    return { ...c, excerpt: `……${excerpt}……` }
  })
}

/* ---------- B'：出题（选择题） ---------- */

export interface QuizQuestion {
  question: string
  options: string[]
  answer: number
}

const quizSystem = `你根据给定的知识卡片出一道单选题，用于大学生期末自测。

规则：
1. 题目内容必须来自卡片本身，不得自由发挥。
2. 正确选项来自卡片背面；三个干扰项必须与卡片同主题、似是而非。
3. 禁止出现"请结合你的知识扩展"之类的发散写法。
4. 输出 JSON（严格遵守）：
{"question":"题干","options":["A内容","B内容","C内容","D内容"],"answer":正确选项下标0-3}`

export async function generateQuizQuestion(
  cfg: LLMConfig, front: string, back: string,
): Promise<QuizQuestion> {
  return chatJSON<QuizQuestion>(
    cfg,
    quizSystem,
    `卡片正面：${front}\n卡片背面：${back}\n\n请依据这张卡片出一道单选题。`,
    parsed => {
      const o = parsed as Record<string, unknown>
      if (typeof o.question === 'string' && Array.isArray(o.options)) {
        const opts = o.options as unknown[]
        if (opts.length === 4 && opts.every(x => typeof x === 'string') && typeof o.answer === 'number' && o.answer >= 0 && o.answer < 4) {
          return { question: o.question, options: opts as string[], answer: o.answer }
        }
      }
      return null
    },
  )
}

/* ---------- C'：讲错因（只讲这一题，不发散） ---------- */

export interface AIComment { reason: string; tip: string }

const commentSystem = `你是判分讲评助手。用户做错了一道题，你只讲这一题，禁止扩展成课堂、禁止补充题目外知识。

输出 JSON（严格遵守）：
{"reason":"错在哪，一到两句话","tip":"一句话提醒"}`

export async function explainWrong(
  cfg: LLMConfig, question: string, correctAnswer: string, userAnswer: string, cardBack: string,
): Promise<AIComment> {
  return chatJSON<AIComment>(
    cfg,
    commentSystem,
    `题目：${question}\n正确答案：${correctAnswer}\n学生答案：${userAnswer}\n卡片原文答案：${cardBack}`,
    parsed => {
      const o = parsed as Record<string, unknown>
      if (typeof o.reason === 'string' && typeof o.tip === 'string') {
        return { reason: o.reason, tip: o.tip }
      }
      return null
    },
  )
}
