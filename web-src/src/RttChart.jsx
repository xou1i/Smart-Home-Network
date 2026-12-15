import { useEffect, useRef, useState } from 'react'
import { colorOf } from './lab.js'

const LO = -1, HI = 3 // log10(ms): 0.1 ms .. 1000 ms

export default function RttChart({ devices, now, selected, height = 170, windowS = 90, compact = false }) {
  const ref = useRef(null)
  const [w, setW] = useState(600)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const padL = compact ? 34 : 44, padR = compact ? 8 : 16, padT = 8, padB = compact ? 8 : 20
  const X = (t) => padL + ((t - (now - windowS)) / windowS) * (w - padL - padR)
  const Y = (ms) => padT + (1 - (Math.log10(Math.max(0.1, ms)) - LO) / (HI - LO)) * (height - padT - padB)
  const lines = devices.filter((d) => d.hist?.length && d.id !== 'home-server')

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg width={w} height={height} style={{ display: 'block' }}>
        {[0.1, 1, 10, 100, 1000].map((v) => (
          <g key={v}>
            <line x1={padL} x2={w - padR} y1={Y(v)} y2={Y(v)} stroke="#1F2630" />
            <text x={padL - 6} y={Y(v) + 3.5} textAnchor="end" className="axis">{v < 1 ? '0.1' : v}{v === 1000 ? '' : ''}</text>
          </g>
        ))}
        {!compact && <text x={padL} y={height - 4} className="axis">−{windowS}s</text>}
        {!compact && <text x={w - padR} y={height - 4} className="axis" textAnchor="end">now · ms (log)</text>}
        {lines.map((d) => {
          const pts = d.hist.filter(([t]) => t > now - windowS)
          if (!pts.length) return null
          const dim = selected && selected !== d.id
          const path = pts.map(([t, v], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join('')
          const [lt, lv] = pts[pts.length - 1]
          return (
            <g key={d.id} opacity={dim ? 0.18 : 1}>
              <path d={path} fill="none" stroke={colorOf(d.id)} strokeWidth={selected === d.id ? 2.2 : 1.3} strokeOpacity={0.9}
                    strokeLinejoin="round" strokeDasharray={d.link === 'wireless' ? '0' : '0'} />
              <circle cx={X(lt)} cy={Y(lv)} r="3" fill={colorOf(d.id)} />

            </g>
          )
        })}
      </svg>
    </div>
  )
}
