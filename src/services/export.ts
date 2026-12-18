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
