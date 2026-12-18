import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { db } from '../db/db'
import type { Card, Course } from '../types'
import { MasteryBadge, EmptyState } from '../components/common'

/** 全局搜索（Ctrl+K 聚焦输入） */
export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const [results, setResults] = useState<(Card & { course?: Course })[]>([])
  const [courses, setCourses] = useState<Course[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    void db.courses.toArray().then(setCourses)
  }, [])

  useEffect(() => {
    const run = async () => {
      if (!q.trim()) { setResults([]); return }
      setLoading(true)
      const k = q.trim().toLowerCase()
      const cards = await db.cards.filter(c =>
        c.front.toLowerCase().includes(k) || c.back.toLowerCase().includes(k)).toArray()
      setResults(cards)
      setLoading(false)
    }
    void run()
  }, [q, courses])

  return (
    <div className="mx-auto max-w-2xl px-8 py-8">
      <header className="mb-6">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink">
          <Search size={20} strokeWidth={1.8} /> 搜索卡片
        </h1>
        {q && <p className="mt-0.5 text-sm text-sub">关键词「{q}」，命中 {results.length} 张</p>}
      </header>

      {loading && <p className="text-sm text-sub">搜索中…</p>}

      {!q && (
        <EmptyState title="输入关键词搜索全部卡片" hint="按 Ctrl+K 可在任意页面唤起搜索。" />
      )}

      {q && !loading && results.length === 0 && (
        <EmptyState title={`没有找到与「${q}」相关的卡片`} hint="换个短一点的关键词试试。" />
      )}

      <div className="space-y-2">
        {results.map(c => (
          <Link key={c.id} to={`/card/${c.id}`} className="card-surface block py-4 transition-colors hover:border-primary/40">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 flex-1 truncate font-medium text-ink">{c.front}</p>
              <MasteryBadge mastery={c.mastery} />
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-sub">{c.back}</p>
            <p className="mt-2 text-xs text-sub">
              {courses.find(x => x.id === c.course_id)?.name ?? ''} · {c.chapter}
            </p>
          </Link>
        ))}
      </div>
    </div>
  )
}
