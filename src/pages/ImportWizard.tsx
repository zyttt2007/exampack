import { useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { FileUp, FileText } from 'lucide-react'
import { db, notifyDataChanged } from '../db/db'
import type { BatchGroup, Course, Material, PageText, ParseJob } from '../types'
import { extractPdfText, fileHash, groupBatches, guessChapter } from '../services/pdf'
import { generateCards, generateOutline, attachExcerpt, type RawCard } from '../services/pipeline'
import { useSettings } from '../store/SettingsContext'
import { StepBar, ErrorBanner, Spinner } from '../components/common'
import { ConfirmStep, type ConfirmItem } from '../components/ConfirmStep'

const STEPS = ['选择文件', '解析预览', 'AI 生成', '确认入库']

interface ParsedFile {
  file: File
  hash: string
  pages: PageText[]
  batches: BatchGroup[]
  chapterHint: string
  scannedAll: boolean
  materialId?: number
}

export function ImportWizard() {
  const { id } = useParams()
  const courseId = Number(id)
  const navigate = useNavigate()
  const { llm } = useSettings()

  const [course, setCourse] = useState<Course | null>(null)
  const [step, setStep] = useState(0)
  const [files, setFiles] = useState<File[]>([])
  const [parsed, setParsed] = useState<ParsedFile[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [gen, setGen] = useState({ file: 0, total: 0, batch: 0, batches: 0, failed: 0 })
  const [confirmList, setConfirmList] = useState<ConfirmItem[]>([])
  const [dragOver, setDragOver] = useState(false)
  const abortRef = useRef(false)

  if (course === null) void db.courses.get(courseId).then(c => setCourse(c ?? null))

  const totalBatches = parsed.reduce((s, p) => s + p.batches.length, 0)

  const onPick = (list: FileList | null) => {
    if (!list) return
    const pdfs = Array.from(list).filter(f => /\.pdf$/i.test(f.name))
    if (pdfs.length === 0) {
      setError('请选择 PDF 文件（PPT 请先在 Office 里另存为 PDF）')
      return
    }
    setError('')
    setFiles(pdfs)
    setStep(1)
  }

  const runParse = async () => {
    setError('')
    setBusy(true)
    const results: ParsedFile[] = []
    try {
      for (const f of files) {
        const hash = await fileHash(f)
        const dup = await db.materials.where('file_hash').equals(hash).first()
        if (dup && !confirm(`「${f.name}」之前导入过。确定要重新解析吗？`)) continue
        const { pages, pageCount } = await extractPdfText(f)
        const usable = pages.filter(p => !p.scanned)
        const chapterHint = guessChapter(f.name, pages.slice(0, 3))
        if (usable.length === 0) {
          results.push({ file: f, hash, pages, batches: [], chapterHint, scannedAll: true })
          continue
        }
        let materialId = dup?.id
        if (!materialId) {
          materialId = await db.materials.add({
            course_id: courseId, filename: f.name, page_count: pageCount, file_hash: hash,
            parse_status: 'parsing',
          } as Material) as number
        }
        const batches = groupBatches(usable)
        const jobs: ParseJob[] = batches.map(b => ({
          material_id: materialId!, page_no: b.fromPage, batch_index: b.index, status: 'pending', attempts: 0,
        }))
        await db.parse_jobs.bulkAdd(jobs)
        results.push({ file: f, hash, pages, batches, chapterHint, scannedAll: false, materialId })
      }
      setParsed(results)
      setStep(2)
    } catch (e) {
      setError(`解析失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  const runGenerate = async () => {
    if (!llm) return
    abortRef.current = false
    setBusy(true)
    const all: ConfirmItem[] = []
    let failed = 0
    const workable = parsed.filter(p => !p.scannedAll && p.batches.length > 0)
    setGen({ file: 0, total: workable.length, batch: 0, batches: 0, failed: 0 })
    try {
      for (let fi = 0; fi < workable.length; fi++) {
        if (abortRef.current) break
        const pf = workable[fi]
        for (let bi = 0; bi < pf.batches.length; bi++) {
          if (abortRef.current) break
          setGen({ file: fi + 1, total: workable.length, batch: bi + 1, batches: pf.batches.length, failed })
          const batch = pf.batches[bi]
          const job = await db.parse_jobs.where('[material_id+batch_index]').equals([pf.materialId!, batch.index]).first()
          try {
            const outline = await generateOutline(llm, course?.name ?? '', batch)
            const rawCards = await generateCards(llm, course?.name ?? '', pf.chapterHint, outline, batch)
            for (const c of attachExcerpt(rawCards, batch.pages)) all.push({ card: c, fileIdx: fi, status: 'accept' })
            if (job?.id) await db.parse_jobs.update(job.id, { status: 'done', attempts: job.attempts + 1 })
          } catch (e) {
            failed++
            setGen(prev => ({ ...prev, failed }))
            if (job?.id) await db.parse_jobs.update(job.id, {
              status: 'error', attempts: job.attempts + 1,
              error_msg: e instanceof Error ? e.message : String(e),
            })
          }
        }
      }
      setConfirmList(all)
      setStep(3)
    } finally {
      setBusy(false)
    }
  }

  const saveAll = async () => {
    setBusy(true)
    const now = Date.now()
    try {
      await db.transaction('rw', [db.cards, db.materials, db.parse_jobs], async () => {
        for (const pf of parsed) {
          if (!pf.materialId) continue
          await db.materials.update(pf.materialId, { parse_status: 'done', parsed_at: now })
          await db.parse_jobs.where('material_id').equals(pf.materialId).modify(j => {
            if (j.status === 'pending') j.status = 'skipped'
          })
        }
        for (const c of confirmList.filter(x => x.status === 'accept')) {
          await db.cards.add({
            course_id: courseId,
            material_id: parsed[c.fileIdx]?.materialId,
            chapter: c.card.chapter || parsed[c.fileIdx]?.chapterHint || '未分章',
            front: c.card.front, back: c.card.back,
            page_number: c.card.page, source_excerpt: c.card.excerpt,
            stability: 0, difficulty: 5, last_review: null, reps: 0, lapses: 0, next_review: null,
            mastery: null, accuracy_recent: null, flagged: false, flagged_reason: null,
            created_at: now, updated_at: now,
          })
        }
      })
      notifyDataChanged()
      navigate(`/course/${courseId}`)
    } finally {
      setBusy(false)
    }
  }

  if (!course) return <div className="p-8 text-sm text-sub">课程不存在。</div>

  return (
    <div className="mx-auto max-w-3xl px-8 py-8">
      <header className="mb-8">
        <h1 className="text-xl font-semibold text-ink">导入课件 · {course.name}</h1>
        <p className="mb-6 mt-0.5 text-sm text-sub">解析预览 → 章节大纲 → 分块抽卡 → 校验修复 → 人工确认 → 入库</p>
        <StepBar steps={STEPS} current={step} />
      </header>

      {step === 0 && (
        <div className="space-y-4">
          <div
            className={`flex cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-16 transition-colors ${dragOver ? 'border-primary bg-primary-soft' : 'border-line bg-white'}`}
            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); onPick(e.dataTransfer.files) }}
            onClick={() => document.getElementById('file-input')?.click()}
          >
            <FileUp size={36} strokeWidth={1.4} className="mb-3 text-sub" />
            <p className="text-base text-ink">把 PDF 课件拖到这里，或点击选择</p>
            <p className="mt-1 text-sm text-sub">可多选 · 支持文本型 PDF · PPT 请先另存为 PDF</p>
            <input id="file-input" type="file" accept=".pdf,application/pdf" multiple hidden
              onChange={e => onPick(e.target.files)} />
          </div>
          {error && <ErrorBanner message={error} />}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {files.map(f => (
            <div key={f.name} className="card-surface flex items-center gap-3 py-4">
              <FileText size={18} className="text-sub" />
              <span className="flex-1 truncate text-sm">{f.name}</span>
              <span className="text-xs text-sub">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
            </div>
          ))}
          {busy && <Spinner text="正在逐页提取文字…" />}
          {!busy && (
            <div className="flex justify-between">
              <button className="btn-ghost" onClick={() => setStep(0)}>返回重选</button>
              <button className="btn-primary" onClick={() => void runParse()}>开始解析（不消耗 AI 额度）</button>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          {parsed.map((p, i) => (
            <div key={i} className="card-surface">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText size={16} className="text-sub" />
                  <span className="text-sm font-medium">{p.file.name}</span>
                </div>
                <span className="text-xs text-sub">{p.pages.length} 页 · {p.batches.length} 批</span>
              </div>
              {p.scannedAll ? (
                <div className="mt-3 rounded-card bg-warn/10 p-3 text-sm text-warn">
                  这个文件没解析出文字，可能是扫描版，换一个试试。扫描件不在当前版本支持范围内（不做 OCR）。
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-1.5 text-sm">
                  <p className="text-sub">识别章节：<span className="text-ink">{p.chapterHint}</span></p>
                  <p className="text-sub">
                    有效文本页 {p.pages.filter(x => !x.scanned).length} / {p.pages.length}
                    {p.pages.some(x => x.scanned) && (
                      <span className="ml-2 text-warn">（{p.pages.filter(x => x.scanned).length} 页疑似扫描，已跳过）</span>
                    )}
                  </p>
                  <div className="mt-1 flex gap-1 overflow-hidden rounded">
                    {p.pages.map(pg => (
                      <span key={pg.pageNo} title={`第 ${pg.pageNo} 页，${pg.charCount} 字`}
                        className={`h-1.5 flex-1 ${pg.scanned ? 'bg-warn' : 'bg-primary/60'}`} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="card-surface space-y-3">
              <Spinner text={`正在出卡：文件 ${gen.file}/${gen.total}，批次 ${gen.batch}/${gen.batches}`} />
              <div className="h-2 overflow-hidden rounded-full bg-line">
                <div className="h-full bg-primary transition-all"
                  style={{ width: `${Math.round(((gen.file - 1) * gen.batches + gen.batch) / Math.max(1, gen.total * Math.max(1, gen.batches)) * 100)}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs text-sub">
                <span>失败 {gen.failed} 批（自动跳过，可稍后重试或手动补卡）</span>
                <button className="underline underline-offset-2" onClick={() => { abortRef.current = true }}>中断生成</button>
              </div>
            </div>
          )}
          {!busy && (
            <div className="flex justify-between">
              <button className="btn-ghost" onClick={() => setStep(1)}>返回</button>
              <div className="flex gap-2">
                {!llm && <button className="btn-secondary" onClick={() => navigate('/settings')}>先去配置 AI</button>}
                {llm && (
                  <button className="btn-primary" disabled={totalBatches === 0} onClick={() => void runGenerate()}>
                    开始 AI 生成（{totalBatches} 批）
                  </button>
                )}
              </div>
            </div>
          )}
          {!llm && !busy && (
            <p className="text-sm text-sub">未配置 AI 也可稍后在卡片列表「手动补卡」，解析结果已保留。</p>
          )}
        </div>
      )}

      {step === 3 && (
        <ConfirmStep
          items={confirmList}
          onChange={setConfirmList}
          onDone={() => void saveAll()}
          onBack={() => setStep(2)}
          busy={busy}
        />
      )}
    </div>
  )
}
