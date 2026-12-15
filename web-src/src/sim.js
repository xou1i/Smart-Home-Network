// Demo mode: a simulation of the lab, calibrated on the real measurements taken with
// Docker + Wireshark (wired ~0.1–0.6 ms, Wi-Fi ~8–15 ms with jitter, 20 Mbps server link).
// Used only when the real Smart Hub (/api/state) is not reachable, e.g. on a static host.

const LINK = 20
const BASE = [
  ['router', 'Wireless Router', 'router', '192.168.1.1', 'core', 'Static', true, null, 0, 0],
  ['home-server', 'Home Server', 'server', '192.168.1.10', 'wired', 'Static', true, 'c2:1c:2a:e1:8b:dd', 0, 0],
  ['pc1', 'PC1 (desktop)', 'pc', '192.168.1.20', 'wired', 'Static', true, '12:28:54:58:4b:80', 0.5, 0.08],
  ['laptop', 'User 1 laptop', 'laptop', '192.168.1.102', 'wireless', 'DHCP', true, '02:00:c0:a8:01:66', 9, 3.5],
  ['smartphone', 'User 2 smartphone', 'phone', '192.168.1.101', 'wireless', 'DHCP', true, '02:00:c0:a8:01:65', 12.5, 5.5],
]
const IOT = [
  ['camera', 'IP Camera', 'camera', '192.168.1.110', 'wireless', 'DHCP', false, '02:00:c0:a8:01:6e', 6.5, 3],
  ['smart-light', 'Smart Light', 'light', '192.168.1.111', 'wireless', 'DHCP', false, '02:00:c0:a8:01:6f', 10, 5],
  ['sensor', 'Climate Sensor', 'sensor', '192.168.1.112', 'wireless', 'DHCP', false, '02:00:c0:a8:01:70', 15, 8],
  ['printer', 'Network Printer', 'printer', '192.168.1.40', 'wired', 'Static', false, '02:42:c0:a8:01:28', 0.45, 0.07],
]

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) }

export function createSim() {
  const t0 = Date.now() / 1000
  const S = {
    devs: new Map(), log: [], cfg: { camera: { stream_kbps: 1500 }, 'smart-light': { on: true, brightness: 80 }, printer: { print_id: 0 } },
    queue: 0, printUntil: 0, pages: 0, temp: 22.6, hum: 46, batt: { laptop: 84, smartphone: 71 }, tick: 0,
  }
  const log = (kind, text) => { S.log.unshift({ t: Date.now() / 1000, kind, text }); S.log.length = Math.min(S.log.length, 60) }
  const add = (row, now) => {
    const [id, label, type, ip, link, addr, primary, mac, base, jit] = row
    const port = 30000 + Math.floor(Math.random() * 30000)
    S.devs.set(id, { id, label, type, ip, link, addr, primary, mac, base, jit, port, msgs: 0, hist: [], rtt_ms: null,
      ping_ms: null, first_seen: now, phase: Math.random() })
  }
  BASE.forEach((r) => add(r, t0 - 60))
  log('conn', 'Smart Hub started on 192.168.1.10')
  ;['pc1', 'laptop', 'smartphone'].forEach((id) => { const d = S.devs.get(id); log('conn', `${id} connected from ${d.ip}:${d.port}`) })

  const readings = (d) => {
    const c = S.cfg[d.id] || {}
    switch (d.type) {
      case 'pc': return { cpu: `${8 + Math.floor(Math.random() * 30)}%`, room: `${(22 + Math.random() * 2).toFixed(1)}°C` }
      case 'laptop': case 'phone': {
        S.batt[d.id] = Math.max(5, S.batt[d.id] - 0.01)
        const r = { battery: `${Math.round(S.batt[d.id])}%`, signal: `${-66 + Math.floor(Math.random() * 18)} dBm` }
        if (d.type === 'phone') r.steps = 5200 + Math.floor((Date.now() / 1000) % 3000)
        return r
      }
      case 'camera': { const k = c.stream_kbps || 0; return { stream: k === 0 ? 'off' : k <= 2000 ? '720p' : k <= 6000 ? '1080p' : '4K', bitrate: `${(k / 1000).toFixed(1)} Mbps`, fps: k ? 30 : 0 } }
      case 'light': return c.on === false ? { power: 'off', brightness: `${c.brightness ?? 80}%`, draw: '0.4 W' } : { power: 'on', brightness: `${c.brightness ?? 80}%`, draw: `${(9 * (c.brightness ?? 80) / 100).toFixed(1)} W` }
      case 'sensor': S.temp += (Math.random() - 0.5) * 0.3; S.hum += (Math.random() - 0.5) * 0.8
        return { temp: `${S.temp.toFixed(1)}°C`, humidity: `${Math.round(S.hum)}%`, motion: Math.random() < 0.15 }
      case 'printer': return { status: Date.now() / 1000 < S.printUntil ? 'printing' : 'idle', pages: S.pages }
      default: return {}
    }
  }

  function step() {
    const now = Date.now() / 1000
    S.tick++
    // offered load toward the server
    const cam = S.devs.has('camera') ? (S.cfg.camera.stream_kbps || 0) / 1000 : 0
    const printing = S.devs.has('printer') && now < S.printUntil
    const offered = cam + (printing ? 18 : 0) + 0.05
    // queue in front of the 20 Mbps port: grows when overloaded, drains otherwise (bufferbloat)
    const target = offered > LINK ? Math.min(240, 160 + (offered - LINK) * 12) : offered > LINK * 0.85 ? 12 : 0
    S.queue += (target - S.queue) * (target > S.queue ? 0.22 : 0.35)
    const share = Math.min(1, LINK / offered)

    for (const d of S.devs.values()) {
      if (d.id === 'router' || d.id === 'home-server') { d.online = true; continue }
      d.online = true
      d.mbps = d.id === 'camera' ? cam * share : d.id === 'printer' && printing ? 18 * share : 0
      // one message per second per device (ticks are 0.5 s)
      if ((S.tick + Math.round(d.phase * 2)) % 2 === 0) {
        const wifiTail = d.link === 'wireless' && Math.random() < 0.06 ? 30 + Math.random() * 120 : 0
        const rtt = Math.max(d.link === 'wireless' ? 0.4 : 0.15, d.base + gauss() * d.jit) + wifiTail + S.queue * (0.85 + Math.random() * 0.3)
        d.rtt_ms = +rtt.toFixed(2)
        d.hist.push([+now.toFixed(2), d.rtt_ms]); if (d.hist.length > 120) d.hist.shift()
        d.msgs++
        d.ping_ms = +(Math.max(0.05, d.base * 0.9 + gauss() * d.jit * 0.8) + S.queue * 0.5).toFixed(3)
      }
    }
    const devices = [...S.devs.values()].map((d) => ({
      id: d.id, label: d.label, type: d.type, ip: d.ip, link: d.link, addr: d.addr, primary: d.primary,
      icmp: true, ping_ms: d.id === 'router' ? 0.1 : d.id === 'home-server' ? 0.04 : d.ping_ms, mac: d.mac,
      seen_ip: d.id === 'router' || d.id === 'home-server' ? null : d.ip, port: d.port, rtt_ms: d.rtt_ms, msgs: d.msgs,
      readings: d.id === 'router' || d.id === 'home-server' ? {} : readings(d), online: d.online, mbps: +(d.mbps || 0).toFixed(3),
      hist: d.hist.slice(-90), cfg: S.cfg[d.id] || {}, first_seen: d.first_seen,
    }))
    const load = devices.reduce((a, d) => a + d.mbps, 0)
    return { demo: true, t: now, uptime: Math.floor(now - t0) + 60, link_mbps: LINK, load_mbps: +load.toFixed(3),
      iot: S.devs.has('camera'), devices, log: S.log.slice(0, 60) }
  }

  function cmd(device, set) {
    if (device === '_iot') {
      const now = Date.now() / 1000
      if (set.add) {
        IOT.forEach((r, i) => setTimeout(() => {
          if (S.devs.has(r[0])) return
          add(r, Date.now() / 1000)
          const d = S.devs.get(r[0])
          log('join', `${d.id} joined the network from ${d.ip}:${d.port}${d.addr === 'DHCP' ? ' (DHCP lease)' : ''}`)
        }, i * 450))
      } else {
        IOT.forEach(([id]) => { if (S.devs.delete(id)) log('leave', `${id} disconnected`) })
        S.cfg.camera.stream_kbps = 1500
      }
      return
    }
    const c = (S.cfg[device] ||= {})
    if (set.print) {
      c.print_id = (c.print_id || 0) + 1
      S.printUntil = Date.now() / 1000 + 2.2
      S.pages += 2 + Math.floor(Math.random() * 5)
      log('job', 'printer started a transfer to the server')
      setTimeout(() => log('job', 'printer finished: 4.2 MB received'), 2300)
    } else Object.assign(c, set)
    log('cmd', `command → ${device}: ${JSON.stringify(set)}`)
  }
  return { step, cmd }
}
