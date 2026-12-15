import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import Icon from './icons.jsx'
import { colorOf, portOf, fmtMs, savePos } from './lab.js'

const PORTS = ['WLAN', 'LAN1', 'LAN2', 'LAN3', 'LAN4']
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export default function Stage({ data, listeners, pos, setPos, selected, setSelected }) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const size = useRef({ w: 800, h: 600 })
  const packets = useRef([])
  const flash = useRef({})
  const leds = useRef({})
  const dataRef = useRef(data)
  const posRef = useRef(pos)
  const streamAcc = useRef({})
  dataRef.current = data
  posRef.current = pos

  // ---- resize ----
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect
      size.current = { w: width, h: height }
      const c = canvas.current, dpr = window.devicePixelRatio || 1
      c.width = width * dpr; c.height = height * dpr
      c.style.width = width + 'px'; c.style.height = height + 'px'
    })
    ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [])

  const xy = (id) => {
    const p = posRef.current[id] || [0.5, 0.5]
    return [p[0] * size.current.w, p[1] * size.current.h]
  }
  const dev = (id) => dataRef.current?.devices.find((d) => d.id === id)

  const spawn = (id, { r = 3.2, hollow = false, delay = 0, reverse = false, kind = 'msg' } = {}) => {
    const d = dev(id)
    if (!d) return
    const rtt = d.rtt_ms ?? 1
    const total = 700 + Math.min(2600, rtt * 14)
    const path = reverse ? ['home-server', 'router', id] : [id, 'router', 'home-server']
    const legs = reverse ? [total * 0.45, total * 0.55] : [total * 0.55, total * 0.45]
    if (!d.primary) r *= 0.75
    packets.current.push({ path, legs, t0: performance.now() + delay, color: colorOf(id), r, hollow,
      wifi: d.link === 'wireless', wifiEnd: reverse ? 2 : 0, seed: Math.random() * 100, crossed: false, kind })
    return total
  }

  // ---- telemetry messages become packets ----
  useEffect(() => {
    const f = (events) => {
      for (const ev of events) {
        if (ev.id === 'home-server' || ev.id === 'router') continue
        for (let i = 0; i < ev.n; i++) {
          const total = spawn(ev.id, { delay: i * 140 })
          if (total) spawn(ev.id, { delay: i * 140 + total + 30, reverse: true, hollow: true, r: 2.6 })
        }
      }
    }
    listeners.current.add(f)
    return () => listeners.current.delete(f)
  }, [listeners])

  // ---- animation loop ----
  useEffect(() => {
    let raf, last = performance.now()
    const loop = (now) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now
      const c = canvas.current, ctx = c.getContext('2d'), dpr = window.devicePixelRatio || 1
      const { w, h } = size.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      const D = dataRef.current
      if (D) {
        const devs = D.devices
        const ratio = Math.min(1.2, D.load_mbps / D.link_mbps)
        const [rx, ry] = xy('router')

        // links
        for (const d of devs) {
          if (d.id === 'router') continue
          const [x, y] = xy(d.id)
          const isServer = d.id === 'home-server'
          ctx.save()
          ctx.globalAlpha = (d.online ? 1 : 0.18) * (d.primary ? 1 : 0.45)
          if (d.link === 'wireless') {
            ctx.setLineDash([5, 7]); ctx.lineDashOffset = -now / 45
            ctx.strokeStyle = 'rgba(92,200,255,0.55)'; ctx.lineWidth = 1.4
          } else if (isServer) {
            const hot = clamp((ratio - 0.5) / 0.5, 0, 1)
            ctx.strokeStyle = `rgba(${232 + 23 * hot},${228 - 120 * hot},${216 - 170 * hot},${0.45 + 0.4 * hot})`
            ctx.lineWidth = 1.6 + 5 * Math.min(1, ratio)
          } else {
            ctx.strokeStyle = 'rgba(232,228,216,0.42)'; ctx.lineWidth = 1.6
          }
          ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(x, y); ctx.stroke()
          ctx.restore()
        }

        // queue in front of the Home Server port (bufferbloat made visible)
        const pc = devs.find((d) => d.id === 'pc1')
        const qms = pc?.online && pc.rtt_ms ? Math.max(0, pc.rtt_ms - 1) : 0
        const q = clamp(qms / 250, 0, 1)
        if (q > 0.02) {
          const [sx, sy] = xy('home-server')
          const ang = Math.atan2(ry - sy, rx - sx), n = Math.max(1, Math.round(q * 16))
          for (let i = 0; i < n; i++) {
            const dd = 70 + i * 9
            ctx.save(); ctx.translate(sx + Math.cos(ang) * dd, sy + Math.sin(ang) * dd); ctx.rotate(ang)
            ctx.fillStyle = `rgba(255,122,69,${0.9 - i * 0.03})`; ctx.fillRect(-3, -3, 6, 6); ctx.restore()
          }
          const lx = sx + Math.cos(ang) * (80 + n * 9), ly = sy + Math.sin(ang) * (80 + n * 9)
          ctx.font = '500 11px "IBM Plex Mono"'; ctx.fillStyle = '#FF9A6B'
          ctx.fillText(`queue ≈ ${Math.round(qms)} ms`, lx + 8, ly - 10)
        }

        // continuous streams (camera video, printer jobs) at their real rate
        for (const d of devs) {
          if (!d.online || d.id === 'home-server' || d.mbps < 0.05) continue
          const rate = Math.min(42, d.mbps * 1.8)
          streamAcc.current[d.id] = (streamAcc.current[d.id] || 0) + rate * dt
          while (streamAcc.current[d.id] >= 1) { streamAcc.current[d.id] -= 1; spawn(d.id, { r: 2, kind: 'stream' }) }
        }
      }

      // packets
      const keep = []
      for (const p of packets.current) {
        const t = now - p.t0
        if (t < 0) { keep.push(p); continue }
        const T = p.legs[0] + p.legs[1]
        if (t > T) continue
        keep.push(p)
        const leg = t < p.legs[0] ? 0 : 1
        if (leg === 1 && !p.crossed) {
          p.crossed = true
          for (const id of [p.path[0], p.path[2]]) { const d = dev(id); const pt = d && portOf(d); if (pt) flash.current[pt] = now }
        }
        const k = leg === 0 ? t / p.legs[0] : (t - p.legs[0]) / p.legs[1]
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
        const [ax, ay] = xy(p.path[leg]), [bx, by] = xy(p.path[leg + 1])
        let x = ax + (bx - ax) * e, y = ay + (by - ay) * e
        const onWifiLeg = p.wifi && ((p.wifiEnd === 0 && leg === 0) || (p.wifiEnd === 2 && leg === 1))
        if (onWifiLeg) {
          const L = Math.hypot(bx - ax, by - ay) || 1, wob = Math.sin(t / 55 + p.seed) * 3.2 * Math.sin(Math.PI * k)
          x += (-(by - ay) / L) * wob; y += ((bx - ax) / L) * wob
        }
        ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2)
        if (p.hollow) { ctx.strokeStyle = p.color; ctx.lineWidth = 1.2; ctx.stroke() }
        else { ctx.shadowColor = p.color; ctx.shadowBlur = p.kind === 'stream' ? 4 : 10; ctx.fillStyle = p.color; ctx.fill(); ctx.shadowBlur = 0 }
      }
      packets.current = keep.length > 900 ? keep.slice(-900) : keep

      // router port LEDs
      for (const pt of PORTS) {
        const el = leds.current[pt]
        if (!el) continue
        const a = Math.max(0, 1 - (now - (flash.current[pt] || 0)) / 260)
        el.style.opacity = 0.22 + 0.78 * a
        el.style.boxShadow = a > 0.05 ? `0 0 ${4 + 8 * a}px rgba(124,242,176,${a})` : 'none'
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // ---- dragging ----
  const drag = useRef(null)
  const onDown = (id) => (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id, sx: e.clientX, sy: e.clientY, moved: false }
  }
  const onMove = (e) => {
    const g = drag.current
    if (!g) return
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 4) g.moved = true
    if (!g.moved) return
    const r = wrap.current.getBoundingClientRect()
    setPos((p) => ({ ...p, [g.id]: [clamp((e.clientX - r.left) / r.width, 0.07, 0.93), clamp((e.clientY - r.top) / r.height, 0.08, 0.92)] }))
  }
  const onUp = () => {
    const g = drag.current
    drag.current = null
    if (!g) return
    if (g.moved) setPos((p) => (savePos(p), p))
    else setSelected((s) => (s === g.id ? null : g.id))
  }

  const devs = data?.devices || []
  const router = devs.find((d) => d.id === 'router')
  return (
    <div className="stage" ref={wrap} onPointerMove={onMove} onPointerUp={onUp}
         onPointerDown={(e) => { if (e.target === wrap.current || e.target === canvas.current) setSelected(null) }}>
      <canvas ref={canvas} className="stage-canvas" />
      <div className="stage-label">192.168.1.0/24 · one broadcast domain</div>

      {router && (
        <div className={`router ${selected === 'router' ? 'sel' : ''}`} onPointerDown={onDown('router')}
             style={{ left: `${pos.router[0] * 100}%`, top: `${pos.router[1] * 100}%` }}>
          <div className="router-head"><Icon type="router" size={18} /><span>Wireless Router</span><code>192.168.1.1</code></div>
          <div className="ports">
            {PORTS.map((p) => (
              <div key={p} className="port">
                <i ref={(el) => (leds.current[p] = el)} className={p === 'WLAN' ? 'led wlan' : 'led'} />
                <span>{p}</span>
              </div>
            ))}
          </div>
          <div className="router-foot">switch · access point · DHCP · routing</div>
        </div>
      )}

      <AnimatePresence>
        {devs.filter((d) => d.id !== 'router').map((d) => (
          <Node key={d.id} d={d} now={data.t} p={pos[d.id] || [0.5, 0.2]} sel={selected === d.id} onDown={onDown(d.id)} />
        ))}
      </AnimatePresence>
    </div>
  )
}

function Node({ d, now, p, sel, onDown }) {
  const c = colorOf(d.id)
  const fresh = d.first_seen && !d.primary && now - d.first_seen < 8
  const lightOn = d.type === 'light' && d.online && d.cfg?.on !== false
  const style = { left: `${p[0] * 100}%`, top: `${p[1] * 100}%`, x: '-50%', y: '-50%', '--c': c }
  const anim = { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.6 },
                 transition: { type: 'spring', stiffness: 260, damping: 24 } }

  if (!d.primary && d.id !== 'home-server') {
    // secondary IoT device: compact pill
    const extra = d.type === 'camera' && d.mbps > 0.05 ? d.readings?.stream
      : d.type === 'printer' && d.readings?.status === 'printing' ? 'printing'
      : d.type === 'light' ? (lightOn ? 'on' : 'off') : null
    return (
      <motion.div className={`iot ${d.online ? '' : 'off'} ${sel ? 'sel' : ''} ${fresh ? 'fresh' : ''}`} onPointerDown={onDown} style={style} {...anim}>
        <span className={`iot-icon ${lightOn ? 'lit' : ''}`}><Icon type={d.type} size={16} /></span>
        <span className="iot-text">
          <b>{d.label}</b>
          <code>{fresh ? 'joined · DHCP' : d.ip}</code>
        </span>
        {extra && <span className={`iot-extra ${d.type}`}>{extra}</span>}
      </motion.div>
    )
  }

  return (
    <motion.div className={`node ${d.online ? '' : 'off'} ${sel ? 'sel' : ''}`} onPointerDown={onDown} style={style} {...anim}>
      <div className="node-top">
        <span className="node-icon" style={{ color: c }}><Icon type={d.type} /></span>
        <span className="node-name">{d.label}</span>
        <span className={`dot ${d.online ? 'on' : ''}`} />
      </div>
      <div className="node-bottom">
        <code className="node-ip">{d.ip || '…'}</code>
        {d.id === 'home-server'
          ? <span className="muted">hub</span>
          : <b className="node-rtt">{fmtMs(d.rtt_ms)}</b>}
      </div>
    </motion.div>
  )
}
