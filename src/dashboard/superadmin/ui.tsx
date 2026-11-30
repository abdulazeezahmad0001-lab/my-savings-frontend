import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

/* TAKE A STEP · Staff console — shared UI: icons, avatars, custom SVG charts, modal / drawer, pager, toasts */

/* ─────────────────────────── formatting */
export const cash = (n: number) => '₦' + Number(n || 0).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const cashShort = (n: number) => {
  const a = Math.abs(n)
  const s = a >= 1e9 ? (a / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K' : String(Math.round(a))
  return (n < 0 ? '−' : '') + '₦' + s.replace('.0', '')
}
export const num = (n: number) => Number(n || 0).toLocaleString('en-NG')
export const dShort = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
export const dTime = (s: string) => new Date(s).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const clock = (ts: number) => new Date(ts * 1000).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' }).toLowerCase()
export const waited = (ts: number, nowMs = Date.now()) => {
  const s = Math.max(0, Math.floor(nowMs / 1000 - ts))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`
}
export const initials = (n: string) => (n || 'M').trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')
export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

/* ─────────────────────────── icons */
const P: Record<string, ReactNode> = {
  home: <><rect x="3" y="3" width="7" height="8" rx="2" /><rect x="14" y="3" width="7" height="5" rx="2" /><rect x="14" y="11" width="7" height="10" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 4.5 5" /></>,
  ticket: <><path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1Z" /><path d="M13 5v14" strokeDasharray="2 3" /></>,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5Z" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7Z" /><path d="M10 20a2 2 0 0 0 4 0" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z" />,
  check: <path d="M20 6 9 17l-5-5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  wallet: <><rect x="3" y="5" width="18" height="15" rx="2.5" /><path d="M3 9h18M16 14h2" /></>,
  list: <path d="M4 6h16M4 12h16M4 18h16" />,
  shield: <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z" />,
  send: <path d="m22 2-7 20-4-9-9-4Z M22 2 11 13" />,
  clip: <path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15 7" />,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7Z" />,
  chev: <path d="m6 9 6 6 6-6" />,
  right: <path d="m9 18 6-6-6-6" />,
  left: <path d="m15 18-6-6 6-6" />,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>,
  swap: <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z" />,
  trash: <><path d="M4 7h16M10 11v6M14 11v6" /><path d="M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  edit: <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></>,
  reply: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v3" />,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h12" />,
  up: <path d="M7 17 17 7M8 7h9v9" />,
  down: <path d="M17 7 7 17M7 8v9h9" />,
  sound: <><path d="M11 5 6 9H3v6h3l5 4Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>,
  mute: <><path d="M11 5 6 9H3v6h3l5 4Z" /><path d="m16 9 5 6M21 9l-5 6" /></>,
  smile: <><circle cx="12" cy="12" r="9" /><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9.5h.01M15 9.5h.01" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  more: <><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>,
  inbox: <><path d="M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z" /><path d="M3 13h5l1 3h6l1-3h5" /></>,
}
export function Icon({ name, size = 18, sw = 1.9 }: { name: keyof typeof P | string; size?: number; sw?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
}

/* ─────────────────────────── avatar with optional presence ring */
const HUES = [152, 38, 200, 262, 12, 176, 330, 95]
export function Avatar({ name, src, size = 40, ring }: { name: string; src?: string | null; size?: number; ring?: 'live' | 'warn' | 'on' | null }) {
  const h = HUES[(name.charCodeAt(0) + name.length) % HUES.length]
  const [bad, setBad] = useState(false)
  return (
    <span className={cx('sc-av', ring && `ring-${ring}`)} style={{ width: size, height: size, fontSize: size * 0.38, background: src && !bad ? '#fff' : `linear-gradient(140deg,hsl(${h} 55% 42%),hsl(${(h + 40) % 360} 60% 32%))` }}>
      {src && !bad ? <img src={src} alt="" onError={() => setBad(true)} /> : initials(name)}
    </span>
  )
}

/* ─────────────────────────── count-up */
export function useCountUp(target: number, ms = 800) {
  const [v, setV] = useState(0)
  const prev = useRef(0)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(target); prev.current = target; return }
    const from = prev.current, t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms)
      setV(from + (target - from) * (1 - Math.pow(1 - k, 3)))
      if (k < 1) raf = requestAnimationFrame(step); else prev.current = target
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

/* ─────────────────────────── charts (pure SVG — no chart library) */
const smooth = (pts: [number, number][]) => {
  if (pts.length < 2) return ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`
  }
  return d
}

/** Smooth area / line with a glowing "now" marker and a hover read-out. */
export function AreaChart({ data, color = '#0b8f55', height = 190, fmt = (n: number) => String(n), fill = true, id }: { data: { label: string; value: number }[]; color?: string; height?: number; fmt?: (n: number) => string; fill?: boolean; id: string }) {
  const W = 520, H = height, pl = 8, pr = 8, pt = 22, pb = 26
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...data.map(d => d.value)) * 1.15
  const pts = useMemo(() => data.map((d, i) => [pl + (i * (W - pl - pr)) / Math.max(1, data.length - 1), pt + (1 - d.value / max) * (H - pt - pb)] as [number, number]), [data, max, H])
  const line = smooth(pts), last = pts[pts.length - 1]
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * W
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((x - pl) / (W - pl - pr)) * (data.length - 1)))))
  }
  const hp = hover != null ? pts[hover] : null
  return (
    <svg className="sc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trend chart" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <defs>
        <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".38" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient>
      </defs>
      {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1={pl} x2={W - pr} y1={pt + (1 - f) * (H - pt - pb)} y2={pt + (1 - f) * (H - pt - pb)} className="grid" />)}
      {fill && line && <path d={`${line} L${pts[pts.length - 1][0]},${H - pb} L${pts[0][0]},${H - pb} Z`} fill={`url(#g-${id})`} />}
      <path d={line} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
      {data.map((d, i) => <text key={d.label + i} x={pts[i][0]} y={H - 7} className="lbl" textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}>{d.label}</text>)}
      {last && <><circle cx={last[0]} cy={last[1]} r="9" fill="#f4c542" opacity=".25" className="halo" /><circle cx={last[0]} cy={last[1]} r="4.5" fill="#f4c542" stroke="#fff" strokeWidth="2" /></>}
      {hp && hover != null && (
        <g>
          <line x1={hp[0]} x2={hp[0]} y1={pt - 6} y2={H - pb} className="cross" />
          <circle cx={hp[0]} cy={hp[1]} r="5.5" fill={color} stroke="#fff" strokeWidth="2.5" />
          <g transform={`translate(${Math.min(Math.max(hp[0], 56), W - 56)},${Math.max(hp[1] - 14, 14)})`}>
            <rect x="-50" y="-22" width="100" height="22" rx="7" className="tip" /><text y="-7" textAnchor="middle" className="tipt">{data[hover].label} · {fmt(data[hover].value)}</text>
          </g>
        </g>
      )}
    </svg>
  )
}

/** Paired rounded bars (money in vs out). */
export function PairBars({ data, a, b, fmt }: { data: { label: string; a: number; b: number }[]; a: { name: string; color: string }; b: { name: string; color: string }; fmt: (n: number) => string }) {
  const W = 520, H = 200, pt = 18, pb = 26, max = Math.max(1, ...data.flatMap(d => [d.a, d.b])) * 1.1
  const [hover, setHover] = useState<number | null>(null)
  const gw = (W - 16) / data.length, bw = Math.min(22, gw / 3)
  const y = (v: number) => pt + (1 - v / max) * (H - pt - pb)
  return (
    <div>
      <svg className="sc-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in versus out" onPointerLeave={() => setHover(null)}>
        {[0.5, 1].map(f => <line key={f} x1="8" x2={W - 8} y1={pt + (1 - f) * (H - pt - pb)} y2={pt + (1 - f) * (H - pt - pb)} className="grid" />)}
        {data.map((d, i) => {
          const cx0 = 8 + gw * i + gw / 2
          return (
            <g key={d.label} onPointerEnter={() => setHover(i)} opacity={hover == null || hover === i ? 1 : 0.45} style={{ transition: 'opacity .15s' }}>
              <rect x={cx0 - gw / 2 + 2} y={pt - 8} width={gw - 4} height={H - pt - pb + 8} fill="transparent" />
              <rect x={cx0 - bw - 2} y={y(d.a)} width={bw} height={Math.max(2, H - pb - y(d.a))} rx="6" fill={a.color} className="bar" style={{ animationDelay: `${i * 60}ms` }} />
              <rect x={cx0 + 2} y={y(d.b)} width={bw} height={Math.max(2, H - pb - y(d.b))} rx="6" fill={b.color} className="bar" style={{ animationDelay: `${i * 60 + 30}ms` }} />
              <text x={cx0} y={H - 7} textAnchor="middle" className="lbl">{d.label}</text>
            </g>
          )
        })}
        {hover != null && <g transform={`translate(${Math.min(Math.max(8 + gw * hover + gw / 2, 80), W - 80)},14)`}><rect x="-76" y="-14" width="152" height="22" rx="7" className="tip" /><text y="1" textAnchor="middle" className="tipt">{fmt(data[hover].a)} in · {fmt(data[hover].b)} out</text></g>}
      </svg>
      <div className="sc-legend"><span><i style={{ background: a.color }} />{a.name}</span><span><i style={{ background: b.color }} />{b.name}</span></div>
    </div>
  )
}

export const PALETTE = ['#0b8f55', '#f4c542', '#2d7ff0', '#e0665b', '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#d946ef']
/** Ring chart with a centre total and a legend that lights the matching arc. */
export function Donut({ data, centre, sub, fmt }: { data: { label: string; value: number }[]; centre: string; sub: string; fmt: (n: number) => string }) {
  const [hl, setHl] = useState<number | null>(null)
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const R = 62, C = 2 * Math.PI * R
  let acc = 0
  return (
    <div className="sc-donut">
      <svg viewBox="0 0 160 160" role="img" aria-label="Plan balances">
        <circle cx="80" cy="80" r={R} className="track" />
        {data.map((d, i) => {
          const len = (d.value / total) * C, off = acc; acc += len
          return <circle key={d.label} cx="80" cy="80" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth={hl === i ? 20 : 15} strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 80 80)" strokeLinecap="butt" opacity={hl == null || hl === i ? 1 : 0.35} style={{ transition: 'all .2s' }} onPointerEnter={() => setHl(i)} onPointerLeave={() => setHl(null)} />
        })}
        <text x="80" y="76" textAnchor="middle" className="dc">{hl != null ? fmt(data[hl].value) : centre}</text>
        <text x="80" y="94" textAnchor="middle" className="ds">{hl != null ? data[hl].label : sub}</text>
      </svg>
      <ul>
        {data.slice(0, 6).map((d, i) => (
          <li key={d.label} onPointerEnter={() => setHl(i)} onPointerLeave={() => setHl(null)} className={hl === i ? 'on' : ''}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} /><span>{d.label}</span><b>{Math.round((d.value / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Spark({ values, color = '#0b8f55' }: { values: number[]; color?: string }) {
  const W = 86, H = 30, max = Math.max(1, ...values), min = Math.min(...values)
  const pts = values.map((v, i) => [(i * W) / Math.max(1, values.length - 1), 4 + (1 - (v - min) / Math.max(1, max - min)) * (H - 8)] as [number, number])
  return <svg className="sc-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={smooth(pts)} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" /></svg>
}

/* ─────────────────────────── modal / drawer / pager / tabs */
export function Modal({ open, onClose, title, children, wide = false, foot }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; foot?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sc-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={cx('sc-modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button type="button" className="sc-x" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></header>
        <div className="body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
    </div>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', k) }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="sc-scrim side" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="sc-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button type="button" className="sc-x" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button></header>
        <div className="body">{children}</div>
      </aside>
    </div>
  )
}

export function Pager({ page, pages, total, onPage, unit = 'items' }: { page: number; pages: number; total: number; onPage: (p: number) => void; unit?: string }) {
  if (pages <= 1) return <div className="sc-pager"><span>{num(total)} {unit}</span></div>
  const from = Math.max(1, Math.min(page - 2, pages - 4)), to = Math.min(pages, from + 4)
  return (
    <div className="sc-pager">
      <span>Page {page} of {pages} · {num(total)} {unit}</span>
      <div>
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><Icon name="left" size={15} /></button>
        {Array.from({ length: to - from + 1 }, (_, i) => from + i).map(p => <button type="button" key={p} className={p === page ? 'on' : ''} onClick={() => onPage(p)}>{p}</button>)}
        <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><Icon name="right" size={15} /></button>
      </div>
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: string; count?: number }[] }) {
  return (
    <div className="sc-tabs" role="tablist">
      {items.map(i => (
        <button key={i.key} type="button" role="tab" aria-selected={value === i.key} className={value === i.key ? 'on' : ''} onClick={() => onChange(i.key)}>
          {i.label}{i.count != null && <b>{num(i.count)}</b>}
        </button>
      ))}
    </div>
  )
}

export const Empty = ({ icon = 'inbox', title, hint }: { icon?: string; title: string; hint?: string }) => (
  <div className="sc-empty"><span><Icon name={icon} size={26} /></span><b>{title}</b>{hint && <p>{hint}</p>}</div>
)
export const Skeleton = ({ rows = 4 }: { rows?: number }) => <div className="sc-skel">{Array.from({ length: rows }, (_, i) => <i key={i} style={{ width: `${92 - i * 9}%` }} />)}</div>

/* ─────────────────────────── toasts */
type Kind = 'ok' | 'err' | 'info'
interface Toast { id: number; msg: string; kind: Kind; sub?: string }
const ToastCtx = createContext<(msg: string, kind?: Kind, sub?: string) => void>(() => undefined)
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const push = useCallback((msg: string, kind: Kind = 'ok', sub?: string) => {
    const id = Date.now() + Math.random()
    setList(l => [...l.slice(-3), { id, msg, kind, sub }])
    window.setTimeout(() => setList(l => l.filter(t => t.id !== id)), 4200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="sc-toasts" role="status" aria-live="polite">
        {list.map(t => (
          <div key={t.id} className={cx('sc-toast', t.kind)}>
            <span className="ti"><Icon name={t.kind === 'err' ? 'x' : t.kind === 'info' ? 'bell' : 'check'} size={15} sw={2.4} /></span>
            <div><b>{t.msg}</b>{t.sub && <small>{t.sub}</small>}</div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

/** run an async action with busy state + error toast */
export function useAction() {
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const run = useCallback(async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key)
    try { await fn(); if (ok) toast(ok, 'ok'); return true } catch (e) { toast((e as Error).message || 'Something went wrong.', 'err'); return false } finally { setBusy(null) }
  }, [toast])
  return { busy, run }
}

/** poll helper that pauses while the tab is hidden */
export function usePoll(fn: () => void, ms: number, deps: unknown[] = []) {
  const f = useRef(fn); f.current = fn
  useEffect(() => {
    f.current()
    const id = window.setInterval(() => { if (!document.hidden) f.current() }, ms)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps])
}
