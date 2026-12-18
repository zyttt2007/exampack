import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { BatchGroup, PageText } from '../types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export const SCANNED_PAGE_THRESHOLD = 50 // <50 字判为疑似扫描页（规格风险章节约定）

/** 解析本地 PDF 为逐页文本。分页喂入流水线，不整册塞给模型。 */
export async function extractPdfText(
  file: File,
  onProgress?: (pageNo: number, total: number) => void,
): Promise<{ pages: PageText[]; pageCount: number }> {
  const buf = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise
  const pages: PageText[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    const text = content.items
      .map(item => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    const charCount = text.replace(/\s/g, '').length
    pages.push({ pageNo: i, text, charCount, scanned: charCount < SCANNED_PAGE_THRESHOLD })
    onProgress?.(i, doc.numPages)
  }
  await doc.destroy()
  return { pages, pageCount: pages.length }
}

/** 将页分组为批次（默认 6 页/批，跳过疑似扫描页的整批降级提示由调用方处理） */
export function groupBatches(pages: PageText[], size = 6): BatchGroup[] {
  const groups: BatchGroup[] = []
  for (let i = 0; i < pages.length; i += size) {
    const chunk = pages.slice(i, i + size)
    groups.push({
      index: groups.length,
      fromPage: chunk[0].pageNo,
      toPage: chunk[chunk.length - 1].pageNo,
      pages: chunk,
    })
  }
  return groups
}

export async function fileHash(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

/** 粗略识别章节名：取文档前若干页中的"第X讲/第X章"字样，失败返回文件名去扩展名 */
export function guessChapter(filename: string, firstPages: PageText[]): string {
  for (const p of firstPages) {
    const m = p.text.match(/第[一二三四五六七八九十百\d]+\s*[讲章课][^\s。，、]{0,20}/)
    if (m) return m[0].trim()
  }
  return filename.replace(/\.pdf$/i, '').trim()
}
