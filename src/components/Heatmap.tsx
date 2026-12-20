import type { DayCount } from '../services/stats'

/** GitHub 风格复习热力图：13 周 × 7 天，颜色深浅表示当天复习量 */
export function Heatmap({ data }: { data: DayCount[] }) {
  const weeks: DayCount[][] = []
  for (let i = 0; i < data.length; i += 7) weeks.push(data.slice(i, i + 7))

  const level = (count: number) => {
    if (count === 0) return 'bg-line/50'
    if (count <= 2) return 'bg-primary/25'
    if (count <= 5) return 'bg-primary/50'
    if (count <= 10) return 'bg-primary/75'
    return 'bg-primary'
  }

  const total = data.reduce((s, d) => s + d.count, 0)
  const activeDays = data.filter(d => d.count > 0).length

  return (
    <div className="card-surface">
      <div className="mb-4 flex items-baseline justify-between">
        <div>
          <h3 className="text-sm font-medium text-ink">复习热力图</h3>
          <p className="text-xs text-sub">最近 13 周 · 累计 {total} 次复习 · {activeDays} 天有记录</p>
        </div>
        <div className="flex items-center gap-1 text-[10px] text-sub">
          少
          {[0, 1, 2, 3, 4].map(i => (
            <span key={i} className={`h-2.5 w-2.5 rounded-[2px] ${level(i * 3)}`} />
          ))}
          多
        </div>
      </div>

      <div className="flex gap-[3px] overflow-x-auto pb-1">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-[3px]">
            {Array.from({ length: 7 }).map((_, di) => {
              const day = week[di]
              return (
                <span
                  key={di}
                  title={day ? `${day.date}：复习 ${day.count} 次` : ''}
                  className={`h-2.5 w-2.5 rounded-[2px] transition-transform hover:scale-125 ${day ? level(day.count) : 'bg-transparent'}`}
                />
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
