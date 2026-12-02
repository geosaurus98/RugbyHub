import { useId, type ReactNode } from 'react';

const COLOURS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', '#c9486b', '#7a8b2a', '#2a8b8b', '#8b5a2a', '#5a5a8b', '#8b2a5a'];
export const colour = (i: number) => COLOURS[i % COLOURS.length]!;

export interface Series { name: string; colour?: string; points: { x: number; y: number | undefined }[] }
const nice = (lo: number, hi: number) => { const pad = (hi - lo || 1) * 0.08; return [lo - pad, hi + pad] as const; };

/** Multi-series line chart. `undefined` y-values leave gaps (missing data is never drawn as zero). */
export function LineChart({ series, xLabel, yLabel, xTicks, height = 220, yFormat = (v: number) => v.toFixed(0), title }: { series: Series[]; xLabel?: string; yLabel?: string; xTicks?: { x: number; label: string }[]; height?: number; yFormat?: (v: number) => string; title: string }) {
  const W = 640, H = height, m = { l: 44, r: 12, t: 10, b: 28 };
  const pts = series.flatMap((s) => s.points.filter((p): p is { x: number; y: number } => p.y !== undefined));
  if (!pts.length) return <div className="empty">No data to chart.</div>;
  const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))];
  const [y0, y1] = nice(Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y)));
  const sx = (x: number) => m.l + ((x - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
  const sy = (y: number) => H - m.b - ((y - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
  const yt = Array.from({ length: 5 }, (_, i) => y0 + ((y1 - y0) * i) / 4);
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
        <title>{title}</title>
        {yt.map((v, i) => <g key={i}><line className="grid-line" x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} /><text x={m.l - 6} y={sy(v) + 3} textAnchor="end">{yFormat(v)}</text></g>)}
        <line className="axis" x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} />
        {xTicks?.map((t) => <text key={t.x} x={sx(t.x)} y={H - 10} textAnchor="middle">{t.label}</text>)}
        {yLabel && <text x={4} y={10}>{yLabel}</text>}
        {xLabel && <text x={W - m.r} y={H - 1} textAnchor="end">{xLabel}</text>}
        {series.map((s, i) => {
          const segs: string[] = [];
          let cur = '';
          for (const p of s.points) { if (p.y === undefined) { if (cur) segs.push(cur); cur = ''; } else cur += `${cur ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`; }
          if (cur) segs.push(cur);
          return <g key={s.name}>{segs.map((d, j) => <path key={j} d={d} fill="none" stroke={s.colour ?? colour(i)} strokeWidth={2} strokeLinejoin="round" />)}</g>;
        })}
      </svg>
      {series.length > 1 && <figcaption className="legend">{series.map((s, i) => <span key={s.name}><i style={{ background: s.colour ?? colour(i) }} />{s.name}</span>)}</figcaption>}
    </figure>
  );
}

/** Horizontal bars with labels (e.g. probabilities). */
export function BarList({ rows, format = (v: number) => `${(v * 100).toFixed(0)}%`, max }: { rows: { label: ReactNode; value: number; colour?: string; note?: string }[]; format?: (v: number) => string; max?: number }) {
  const m = max ?? Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px,140px) 1fr 52px', gap: 8, alignItems: 'center', margin: '4px 0', fontSize: '.88rem' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ background: 'var(--panel2)', borderRadius: 4, height: 10, position: 'relative' }}><span style={{ position: 'absolute', inset: 0, width: `${Math.max(0, Math.min(100, (r.value / m) * 100))}%`, background: r.colour ?? 'var(--pitch)', borderRadius: 4 }} /></span>
          <span className="right" title={r.note}>{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function Histogram({ values, bins = 24, markers = [], title, xLabel }: { values: number[]; bins?: number; markers?: { x: number; label: string }[]; title: string; xLabel?: string }) {
  if (!values.length) return <div className="empty">No data.</div>;
  const W = 640, H = 180, m = { l: 30, r: 10, t: 14, b: 24 };
  const lo = Math.min(...values), hi = Math.max(...values), bw = (hi - lo || 1) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) counts[Math.min(bins - 1, Math.floor((v - lo) / bw))]!++;
  const cmax = Math.max(...counts);
  const sx = (x: number) => m.l + ((x - lo) / (hi - lo || 1)) * (W - m.l - m.r);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title}>
      <title>{title}</title>
      {counts.map((c, i) => { const x = m.l + (i / bins) * (W - m.l - m.r), w = (W - m.l - m.r) / bins - 1, h = (c / cmax) * (H - m.t - m.b); return <rect key={i} x={x} y={H - m.b - h} width={w} height={h} fill={lo + (i + 0.5) * bw >= 0 ? 'var(--pitch)' : 'var(--loss)'} opacity={0.85} />; })}
      <line className="axis" x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} />
      {[lo, (lo + hi) / 2, hi].map((v, i) => <text key={i} x={sx(v)} y={H - 8} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>{v.toFixed(0)}</text>)}
      {markers.map((mk) => mk.x >= lo && mk.x <= hi && <g key={mk.label}><line x1={sx(mk.x)} x2={sx(mk.x)} y1={m.t} y2={H - m.b} stroke="var(--accent)" strokeWidth={2} /><text x={sx(mk.x) + 3} y={m.t + 8}>{mk.label}</text></g>)}
      {xLabel && <text x={W - m.r} y={10} textAnchor="end">{xLabel}</text>}
    </svg>
  );
}

export function Radar({ axes, series, size = 280, title }: { axes: string[]; series: { name: string; values: (number | undefined)[]; colour?: string }[]; size?: number; title: string }) {
  const c = size / 2, R = size / 2 - 38, n = axes.length;
  const ang = (i: number) => (-Math.PI / 2) + (2 * Math.PI * i) / n;
  const pt = (i: number, v: number) => [c + Math.cos(ang(i)) * R * v, c + Math.sin(ang(i)) * R * v] as const;
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title} style={{ maxWidth: 380, margin: '0 auto' }}>
        <title>{title}</title>
        {[0.25, 0.5, 0.75, 1].map((r) => <polygon key={r} points={axes.map((_, i) => pt(i, r).join(',')).join(' ')} fill="none" className="grid-line" />)}
        {axes.map((a, i) => { const [x, y] = pt(i, 1.14); return <g key={a}><line className="grid-line" x1={c} y1={c} x2={pt(i, 1)[0]} y2={pt(i, 1)[1]} /><text x={x} y={y} textAnchor="middle" dominantBaseline="middle">{a}</text></g>; })}
        {series.map((s, si) => (
          <polygon key={s.name} points={s.values.map((v, i) => pt(i, (v ?? 0) / 100).join(',')).join(' ')} fill={s.colour ?? colour(si)} fillOpacity={0.2} stroke={s.colour ?? colour(si)} strokeWidth={2} />
        ))}
      </svg>
      <figcaption className="legend" style={{ justifyContent: 'center' }}>{series.map((s, i) => <span key={s.name}><i style={{ background: s.colour ?? colour(i) }} />{s.name}</span>)}<span>Axes with no data are drawn at the centre and listed as unavailable.</span></figcaption>
    </figure>
  );
}

export function Calibration({ bins, title }: { bins: { predicted: number; observed: number; n: number }[]; title: string }) {
  const S = 240, m = 30;
  const sx = (v: number) => m + v * (S - m - 8), sy = (v: number) => S - m - v * (S - m - 8);
  const id = useId();
  return (
    <svg className="chart" viewBox={`0 0 ${S} ${S}`} role="img" aria-label={title} style={{ maxWidth: 320 }}>
      <title>{title}</title>
      <rect x={m} y={8} width={S - m - 8} height={S - m - 8} fill="none" className="axis" />
      <line x1={sx(0)} y1={sy(0)} x2={sx(1)} y2={sy(1)} stroke="var(--muted)" strokeDasharray="4 4" />
      {bins.map((b, i) => <circle key={`${id}${i}`} cx={sx(b.predicted)} cy={sy(b.observed)} r={3 + Math.sqrt(b.n) / 2} fill="var(--accent)" opacity={0.8}><title>{`predicted ${(b.predicted * 100).toFixed(0)}%, observed ${(b.observed * 100).toFixed(0)}% (n=${b.n})`}</title></circle>)}
      <text x={S / 2} y={S - 6} textAnchor="middle">predicted home-win probability</text>
      <text x={8} y={S / 2} transform={`rotate(-90 8 ${S / 2})`} textAnchor="middle">observed</text>
    </svg>
  );
}
