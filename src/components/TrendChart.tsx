/** 掌握度趋势折线图（纯 SVG，无第三方图表依赖） */
export function TrendChart({ data }: { data: { date: string; value: number | null }[] }) {
  const W = 560, H = 160, PAD = 28
  const points = data.map((d, i) => {
    const x = PAD + (i * (W - PAD * 2)) / Math.max(1, data.length - 1)
    const y = H - PAD - ((d.value ?? 0) / 100) * (H - PAD * 2)
    return { x, y, ...d }
  })
  const valid = points.filter(p => p.value !== null)
  const path = valid.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  const area = valid.length ? `${path} L ${valid[valid.length - 1].x} ${H - PAD} L ${valid[0].x} ${H - PAD} Z` : ''

  return (
    <div className="card-surface">
      <h3 className="mb-1 text-sm font-medium text-ink">平均掌握度趋势</h3>
      <p className="mb-4 text-xs text-sub">最近 7 天每日最后一次复习后的掌握度</p>
      {valid.length === 0 ? (
        <div className="flex h-32 items-center justify-center text-sm text-sub">暂无复习数据，先做一轮自测吧</div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(var(--c-primary))" stopOpacity="0.3" />
              <stop offset="100%" stopColor="rgb(var(--c-primary))" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 25, 50, 75, 100].map(v => {
            const y = H - PAD - (v / 100) * (H - PAD * 2)
            return (
              <g key={v}>
                <line x1={PAD} y1={y} x2={W - PAD} y2={y} stroke="rgb(var(--c-line))" strokeWidth="1" />
                <text x={4} y={y + 4} fill="rgb(var(--c-sub))" fontSize="10">{v}</text>
              </g>
            )
          })}
          <path d={area} fill="url(#trendFill)" />
          <path d={path} fill="none" stroke="rgb(var(--c-primary))" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {valid.map(p => (
            <g key={p.date}>
              <circle cx={p.x} cy={p.y} r="4" fill="rgb(var(--c-surface))" stroke="rgb(var(--c-primary))" strokeWidth="2" />
              <title>{`${p.date}：${p.value}%`}</title>
              <text x={p.x} y={H - 6} fill="rgb(var(--c-sub))" fontSize="10" textAnchor="middle">{p.date.slice(5)}</text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
