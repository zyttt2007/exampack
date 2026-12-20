import type { TrendPoint } from '../services/study'

/** 近 N 天复习量柱状图（纯 CSS，无额外图表依赖） */
export function StudyTrend({ data }: { data: TrendPoint[] }) {
  const max = Math.max(1, ...data.map(d => d.count))
  const total = data.reduce((sum, d) => sum + d.count, 0)
  const correct = data.reduce((sum, d) => sum + d.correct, 0)
  const accuracy = total ? Math.round((correct / total) * 100) : 0

  return (
    <div
      role="img"
      aria-label={`近 ${data.length} 天共复习 ${total} 次，正确率 ${accuracy}%`}
    >
      <div className="flex items-end gap-2">
        {data.map(d => {
          const isToday = d.label === '今天'
          return (
            <div key={d.date} className="group flex flex-1 flex-col items-center gap-1.5">
              <span className={`h-4 text-[11px] leading-4 ${d.count ? 'text-ink' : 'text-sub/40'}`}>{d.count}</span>
              <div className="flex h-20 w-full items-end justify-center" title={`${d.label}：复习 ${d.count} 次，正确 ${d.correct} 次`}>
                <div
                  className={`w-full max-w-[34px] rounded-t-[6px] transition-all duration-300 ${
                    d.count === 0 ? 'bg-line/70'
                    : isToday ? 'bg-primary'
                    : 'bg-primary/40 group-hover:bg-primary/70'
                  }`}
                  style={{ height: `${d.count === 0 ? 3 : Math.max(10, Math.round((d.count / max) * 100))}%` }}
                />
              </div>
              <span className={`text-[11px] ${isToday ? 'font-medium text-primary' : 'text-sub'}`}>{d.label}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
