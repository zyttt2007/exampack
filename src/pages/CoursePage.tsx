import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { FileUp, Plus, Play, Download, Layers, BarChart3, CalendarDays } from 'lucide-react'
import { db, notifyDataChanged, subscribeDataChanged } from '../db/db'
import type { Card, Course, Material } from '../types'
import { MasteryBadge, MasteryBar, FlagBadge, EmptyState, StatTile } from '../components/common'
import { CourseInsights } from '../components/CourseInsights'
import { TrendChart } from '../components/TrendChart'
import { exportCardsCSV, exportCardsMarkdown } from '../services/export'
import { masteryTrend, chapterMastery } from '../services/stats'

type MasteryFilter = 'all' | 'untested' | 'weak' | 'ok' | 'flagged'

export function CoursePage() {
  const { id } = useParams()
  const courseId = Number(id)
  const navigate = useNavigate()

  const [course, setCourse] = useState<Course | null>(null)
  const [cards, setCards] = useState<Card[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [tab, setTab] = useState<'cards' | 'stats'>('cards')
  const [chapter, setChapter] = useState('all')
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>('all')
  const [keyword, setKeyword] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [newFront, setNewFront] = useState('')
  const [newBack, setNewBack] = useState('')
  const [newChapter, setNewChapter] = useState('')
  const [trend, setTrend] = useState<Awaited<ReturnType<typeof masteryTrend>>>([])
  const [chapterStats, setChapterStats] = useState<Awaited<ReturnType<typeof chapterMastery>>>([])
  const [loading, setLoading] = useState(true)

  const reload = () => {
    setLoading(true)
    void db.courses.get(courseId).then(c => setCourse(c ?? null))
    void db.cards.where('course_id').equals(courseId).toArray().then(list => {
      setCards(list.sort((a, b) => b.updated_at - a.updated_at))
      setLoading(false)
    })
    void db.materials.where('course_id').equals(courseId).toArray().then(setMaterials)
    void masteryTrend().then(setTrend)
    void chapterMastery(courseId).then(setChapterStats)
  }

  useEffect(() => {
    reload()
    return subscribeDataChanged(reload)
  }, [courseId])

  const chapters = useMemo(() => [...new Set(cards.map(c => c.chapter))], [cards])

  const filtered = useMemo(() => {
    let list = cards
    if (chapter !== 'all') list = list.filter(c => c.chapter === chapter)
    if (masteryFilter === 'untested') list = list.filter(c => c.mastery === null)
    if (masteryFilter === 'weak') list = list.filter(c => c.mastery !== null && c.mastery < 60)
    if (masteryFilter === 'ok') list = list.filter(c => c.mastery !== null && c.mastery >= 60)
    if (masteryFilter === 'flagged') list = list.filter(c => c.flagged)
    if (keyword.trim()) {
      const k = keyword.trim().toLowerCase()
      list = list.filter(c => c.front.toLowerCase().includes(k) || c.back.toLowerCase().includes(k))
    }
    return list
  }, [cards, chapter, masteryFilter, keyword])

  const stats = useMemo(() => {
    const tested = cards.filter(c => c.mastery !== null)
    const avg = tested.length ? Math.round(tested.reduce((s, c) => s + (c.mastery ?? 0), 0) / tested.length) : 0
    const buckets = [0, 0, 0, 0, 0]
    for (const c of tested) {
      buckets[Math.min(4, Math.floor((c.mastery ?? 0) / 20))]++
    }
    return {
      total: cards.length,
      tested: tested.length,
      untested: cards.length - tested.length,
      mastered: tested.filter(c => (c.mastery ?? 0) >= 80).length,
      avg,
      weak: tested.filter(c => (c.mastery ?? 0) < 60).length,
      buckets,
    }
  }, [cards])

  const addCard = async () => {
    if (!newFront.trim() || !newBack.trim()) return
    const now = Date.now()
    await db.cards.add({
      course_id: courseId, chapter: newChapter.trim() || chapters[0] || '未分章',
      front: newFront.trim(), back: newBack.trim(),
      stability: 0, difficulty: 5, last_review: null, reps: 0, lapses: 0, next_review: null,
      mastery: null, accuracy_recent: null, flagged: false, flagged_reason: null,
      created_at: now, updated_at: now,
    })
    setNewFront(''); setNewBack(''); setShowAdd(false)
    notifyDataChanged()
    reload()
  }

  if (!course) return <div className="p-8 text-sm text-sub">课程不存在。</div>

  return (
    <div className="mx-auto max-w-4xl px-8 py-8">
      <header className="mb-6 flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="h-10 w-1.5 rounded-full" style={{ background: course.color }} />
          <div>
            <h1 className="text-xl font-semibold text-ink">{course.name}</h1>
            <p className="text-sm text-sub">{course.term} · {cards.length} 张卡片 · {materials.length} 个课件</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => navigate(`/course/${courseId}/import`)}>
            <FileUp size={15} strokeWidth={1.8} /> 导入课件
          </button>
          <button className="btn-primary" onClick={() => navigate(`/course/${courseId}/quiz`)}>
            <Play size={15} strokeWidth={1.8} /> 抽卡自测
          </button>
        </div>
      </header>

      {materials.some(m => m.parse_status === 'error' || m.parse_status === 'parsing') && (
        <div className="mb-4 rounded-card border border-warn/30 bg-warn/5 p-3 text-sm text-warn">
          {materials.filter(m => m.parse_status === 'error').map(m => (
            <p key={m.id}>「{m.filename}」解析失败：{m.error_msg}</p>
          ))}
          {materials.some(m => m.parse_status === 'parsing') && <p>有课件解析未完成，可重新导入续传。</p>}
        </div>
      )}

      <div className="mb-4 flex gap-1 border-b border-line">
        <button className={`flex items-center gap-2 px-4 py-2 text-sm ${tab === 'cards' ? 'border-b-2 border-primary font-medium text-primary' : 'text-sub'}`}
          onClick={() => setTab('cards')}>
          <Layers size={15} strokeWidth={1.8} /> 卡片
        </button>
        <button className={`flex items-center gap-2 px-4 py-2 text-sm ${tab === 'stats' ? 'border-b-2 border-primary font-medium text-primary' : 'text-sub'}`}
          onClick={() => setTab('stats')}>
          <BarChart3 size={15} strokeWidth={1.8} /> 统计
        </button>
      </div>

      {tab === 'cards' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <select className="input-base w-40" value={chapter} onChange={e => setChapter(e.target.value)}>
              <option value="all">全部章节</option>
              {chapters.map(ch => <option key={ch} value={ch}>{ch}</option>)}
            </select>
            <select className="input-base w-36" value={masteryFilter} onChange={e => setMasteryFilter(e.target.value as MasteryFilter)}>
              <option value="all">全部掌握度</option>
              <option value="untested">未测</option>
              <option value="weak">薄弱（&lt;60）</option>
              <option value="ok">已掌握（≥60）</option>
              <option value="flagged">标了记号</option>
            </select>
            <input className="input-base w-44" placeholder="本课程内搜索…" value={keyword} onChange={e => setKeyword(e.target.value)} />
            <div className="flex-1" />
            <button className="btn-ghost" onClick={() => exportCardsCSV(course, cards)}>
              <Download size={15} strokeWidth={1.8} /> CSV
            </button>
            <button className="btn-ghost" onClick={() => exportCardsMarkdown(course, cards)}>
              <Download size={15} strokeWidth={1.8} /> Markdown
            </button>
            <button className="btn-secondary" onClick={() => { setShowAdd(true); setNewChapter(chapters[0] ?? '') }}>
              <Plus size={15} strokeWidth={1.8} /> 手动补卡
            </button>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className="card-surface flex items-center gap-4 py-4">
                  <div className="skeleton h-4 w-2/3" />
                  <div className="skeleton ml-auto h-4 w-16" />
                </div>
              ))}
            </div>
          ) : cards.length === 0 ? (
            <EmptyState
              title="这个课程还没有卡片"
              hint="导入课件让 AI 生成，或点上方「手动补卡」。"
              action={<button className="btn-primary" onClick={() => navigate(`/course/${courseId}/import`)}>导入课件</button>}
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="没有符合当前筛选的卡片"
              hint="换个章节或掌握度条件试试。"
              action={<button className="btn-secondary" onClick={() => { setChapter('all'); setMasteryFilter('all'); setKeyword('') }}>清除筛选</button>}
            />
          ) : (
            <div className="space-y-2">
              {filtered.map(c => (
                <Link key={c.id} to={`/card/${c.id}`} className="card-surface flex items-center gap-4 py-4 transition-colors hover:border-primary/40">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-ink">{c.front}</p>
                      <FlagBadge card={c} />
                    </div>
                    <p className="mt-0.5 text-sm text-sub">
                      {c.chapter}{c.page_number ? ` · 第 ${c.page_number} 页` : ''}
                    </p>
                  </div>
                  <MasteryBadge mastery={c.mastery} />
                  <MasteryBar mastery={c.mastery} />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'stats' && (
        <div className="space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <StatTile label="卡片总数" value={stats.total} sub={`${stats.untested} 张尚未测试`} />
            <StatTile label="已掌握" value={stats.mastered} sub={`已测 ${stats.tested} 张`} />
            <StatTile label="平均掌握度" value={`${stats.avg}%`} sub={stats.tested ? '按已测卡片计算' : '暂无测试记录'} />
            <StatTile label="薄弱卡片" value={stats.weak} sub="掌握度低于 60%" />
          </div>
          <div className="card-surface">
            <h3 className="mb-4 text-sm font-medium">掌握度分布</h3>
            <div className="space-y-2">
              {stats.buckets.map((n, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="w-20 text-xs text-sub">{i === 4 ? '80-100%' : `${i * 20}-${i * 20 + 19}%`}</span>
                  <div className="h-4 flex-1 overflow-hidden rounded bg-bg">
                    <div className={`h-full bar-fill ${i < 3 ? 'bg-danger' : i < 4 ? 'bg-warn' : 'bg-primary'}`}
                      style={{ width: `${stats.tested ? Math.round(n / stats.tested * 100) : 0}%` }} />
                  </div>
                  <span className="w-8 text-right text-xs text-sub">{n}</span>
                </div>
              ))}
            </div>
            {stats.tested === 0 && (
              <p className="mt-3 text-xs text-sub">还没有测试记录。去「抽卡自测」或「今日复习」完成一轮，这里就会生成你的掌握度分布。</p>
            )}
          </div>
          <CourseInsights courseId={courseId} />
          <div className="grid grid-cols-2 gap-4">
            <TrendChart data={trend} />
            <div className="card-surface">
              <h3 className="mb-1 text-sm font-medium text-ink">章节掌握度对比</h3>
              <p className="mb-4 text-xs text-sub">从最薄弱的章节开始复习</p>
              {chapterStats.length === 0 ? (
                <div className="flex h-32 items-center justify-center text-sm text-sub">暂无已测卡片</div>
              ) : (
                <div className="space-y-2">
                  {chapterStats.map(ch => (
                    <div key={ch.chapter} className="flex items-center gap-3">
                      <span className="w-28 truncate text-xs text-sub" title={ch.chapter}>{ch.chapter}</span>
                      <div className="h-3 flex-1 overflow-hidden rounded bg-bg">
                        <div className={`h-full bar-fill ${ch.avg < 60 ? 'bg-danger' : ch.avg < 80 ? 'bg-warn' : 'bg-primary'}`}
                          style={{ width: `${ch.avg}%` }} />
                      </div>
                      <span className="w-10 text-right text-xs text-sub">{ch.avg}%</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex justify-between">
            <div className="flex items-center gap-2 text-xs text-sub">
              <CalendarDays size={14} />
              <input type="date" className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink"
                value={course.exam_date ? new Date(course.exam_date).toISOString().slice(0, 10) : ''}
                onChange={e => {
                  const v = e.target.value ? new Date(e.target.value).getTime() : undefined
                  void db.courses.update(courseId, { exam_date: v }).then(reload)
                }} />
              <span>考试日期</span>
            </div>
            <button className="btn-secondary" onClick={() => exportCardsCSV(course, cards)}>
              <Download size={15} strokeWidth={1.8} /> 导出复习清单（CSV，可导 Anki）
            </button>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setShowAdd(false)}>
          <div className="w-[460px] card-surface space-y-4" onClick={e => e.stopPropagation()}>
            <h2 className="text-base font-semibold">手动补卡</h2>
            <div>
              <label className="mb-1 block text-sm text-sub">正面（问题）</label>
              <textarea className="input-base" rows={2} value={newFront} onChange={e => setNewFront(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">背面（答案）</label>
              <textarea className="input-base" rows={4} value={newBack} onChange={e => setNewBack(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm text-sub">章节</label>
              <input className="input-base" value={newChapter} onChange={e => setNewChapter(e.target.value)} list="chapters" />
              <datalist id="chapters">{chapters.map(ch => <option key={ch} value={ch} />)}</datalist>
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setShowAdd(false)}>取消</button>
              <button className="btn-primary" disabled={!newFront.trim() || !newBack.trim()} onClick={() => void addCard()}>保存卡片</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
