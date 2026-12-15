import { useEffect, useRef, useState } from 'react'

export const COLORS = {
  'home-server': '#E8E4D8', router: '#E8E4D8',
  pc1: '#F2C14E', laptop: '#5CC8FF', smartphone: '#A493FF',
  camera: '#FF7A45', 'smart-light': '#FFD98A', sensor: '#4FD1A5', printer: '#F072B6',
}
export const colorOf = (id) => COLORS[id] || '#9AA3AE'

// default layout, normalised 0..1 (wireless left/top, wired right/bottom)
export const DEFAULT_POS = {
  router: [0.5, 0.5],
  laptop: [0.13, 0.24], smartphone: [0.13, 0.76], pc1: [0.87, 0.24], 'home-server': [0.87, 0.76],
  camera: [0.33, 0.09], sensor: [0.67, 0.09], 'smart-light': [0.33, 0.91], printer: [0.67, 0.91],
}

// which physical port of the router a device uses
const LAN = ['home-server', 'pc1', 'printer']
export const portOf = (d) => (d.link === 'wireless' ? 'WLAN' : d.id === 'router' ? null : `LAN${LAN.indexOf(d.id) + 1 || 4}`)

export const fmtMs = (v) => (v == null ? '—' : v < 1 ? `${v.toFixed(2)} ms` : v < 100 ? `${v.toFixed(1)} ms` : `${Math.round(v)} ms`)
export const fmtMbps = (v) => (v == null ? '—' : v < 0.05 ? '0 Mbps' : v < 10 ? `${v.toFixed(2)} Mbps` : `${v.toFixed(1)} Mbps`)

export function useLab() {
  const [data, setData] = useState(null)
  const [offline, setOffline] = useState(false)
  const prev = useRef({})
  const listeners = useRef(new Set())
  const mode = useRef('probe') // probe -> live | demo
  const sim = useRef(null)

  useEffect(() => {
    let alive = true
    const publish = (j) => {
      const events = []
      for (const d of j.devices) {
        const p = prev.current[d.id]
        if (p != null && d.msgs > p) events.push({ id: d.id, n: Math.min(3, d.msgs - p) })
        prev.current[d.id] = d.msgs
      }
      listeners.current.forEach((f) => f(events, j))
      setData(j)
    }
    const tick = async () => {
      if (mode.current === 'demo') return publish(sim.current.step())
      try {
        const r = await fetch('./api/state', { cache: 'no-store' })
        const j = await r.json()
        if (!alive) return
        mode.current = 'live'
        publish(j)
        setOffline(false)
      } catch {
        if (!alive) return
        if (mode.current === 'probe') {       // no hub here (static hosting): run the calibrated demo
          const { createSim } = await import('./sim.js')
          sim.current = createSim()
          mode.current = 'demo'
          publish(sim.current.step())
        } else setOffline(true)
      }
    }
    tick()
    const iv = setInterval(tick, 500)
    return () => { alive = false; clearInterval(iv) }
  }, [])

  const send = (device, set) => {
    if (mode.current === 'demo') return Promise.resolve(sim.current.cmd(device, set))
    return fetch('./api/cmd', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device, set }) })
  }

  return { data, offline, send, listeners }
}

export function loadPos() {
  try { return { ...DEFAULT_POS, ...JSON.parse(localStorage.getItem('lan-pos-v2') || '{}') } } catch { return { ...DEFAULT_POS } }
}
export function savePos(p) {
  try { localStorage.setItem('lan-pos-v2', JSON.stringify(p)) } catch { /* storage unavailable */ }
}
