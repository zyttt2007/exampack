import type { Card, Course } from '../types'

function csvEscape(s: string): string {
  const v = (s ?? '').replace(/\r?\n/g, ' ')
  return /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** 导出复习清单 CSV（可导入 Anki / Excel，规格定的格式） */
export function exportCardsCSV(course: Course, cards: Card[]): void {
  const header = ['章节', '正面', '背面', '页码', '掌握度', '标记']
  const rows = cards.map(c => [
    c.chapter, c.front, c.back,
    c.page_number ? String(c.page_number) : '',
    c.mastery === null ? '未测' : `${c.mastery}%`,
    c.flagged ? (c.flagged_reason === 'wrong' ? '卡片有错' : '没看懂') : '',
  ])
  const csv = '\uFEFF' + [header, ...rows].map(r => r.map(csvEscape).join(',')).join('\r\n')
  download(`${course.name}-复习清单.csv`, csv, 'text/csv;charset=utf-8')
  // 版权提示（规格约定）
  alert('导出的清单含课件摘录内容，仅供本人复习使用，请勿公开传播。')
}

/** 导出 Markdown 复习笔记（按章节分组，便于二次编辑） */
export function exportCardsMarkdown(course: Course, cards: Card[]): void {
  const groups = new Map<string, Card[]>()
  for (const c of cards) {
    const list = groups.get(c.chapter) ?? []
    list.push(c)
    groups.set(c.chapter, list)
  }
  const lines = [`# ${course.name} · 复习笔记`, '', `> 导出时间：${new Date().toLocaleString('zh-CN')}`, '']
  for (const [chapter, list] of groups) {
    lines.push(`## ${chapter}`, '')
    for (const c of list) {
      const mastery = c.mastery === null ? '未测' : `${c.mastery}%`
      lines.push(`### ${c.front}`, '')
      lines.push(c.back, '')
      lines.push(`> 掌握度 ${mastery}${c.page_number ? ` · 课件第 ${c.page_number} 页` : ''}${c.flagged ? ' · ⚑ 已标记' : ''}`, '')
    }
  }
  download(`${course.name}-复习笔记.md`, lines.join('\n'), 'text/markdown;charset=utf-8')
}
