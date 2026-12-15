import { useState } from 'react'
import { motion } from 'motion/react'
import Stage from './Stage.jsx'
import Inspector from './Inspector.jsx'
import RttChart from './RttChart.jsx'
import { useLab, loadPos, colorOf, fmtMbps, DEFAULT_POS, savePos } from './lab.js'

const KIND = { join: 'JOIN', leave: 'LEFT', conn: 'TCP', cmd: 'CMD', job: 'XFER', err: 'ERR' }

export default function App() {
  const { data, offline, send, listeners } = useLab()
  const [pos, setPos] = useState(loadPos)
  const [selected, setSelected] = useState(null)
  const load = data ? data.load_mbps / data.link_mbps : 0
  const online = data ? data.devices.filter((d) => d.online).length : 0

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="mark" />
          <div><b>Home LAN</b><span>Network Observatory · Mini Smart Home Network</span></div>
          {data?.demo && <span className="demo-chip" title="This hosted copy simulates the lab using the latency, jitter and loss measured on the real Docker network. Run the repo with docker compose to see live data.">Interactive demo · calibrated on real lab measurements</span>}
          {data && !data.demo && <span className="demo-chip live">Live · Docker lab</span>}
        </div>
        <div className="meters">
          <div className="meter">
            <span>Server link</span>
            <div className="bar"><motion.i animate={{ width: `${Math.min(100, load * 100)}%` }}
              style={{ background: load > 0.85 ? '#FF7A45' : load > 0.5 ? '#F2C14E' : '#7CF2B0' }} /></div>
            <code>{fmtMbps(data?.load_mbps)} / {data?.link_mbps ?? 20} Mbps</code>
          </div>
          <div className="stat"><code>{online}</code><span>online</span></div>
          <div className="stat"><code>{data ? `${Math.floor(data.uptime / 60)}:${String(data.uptime % 60).padStart(2, '0')}` : '—'}</code><span>hub uptime</span></div>
          <button className="ghost" onClick={() => { setPos({ ...DEFAULT_POS }); savePos({}) }}>Reset layout</button>
        </div>
      </header>

      {offline && <div className="banner">Hub unreachable — is the lab running? <code>docker compose up -d</code></div>}

      <main>
        <Stage data={data} listeners={listeners} pos={pos} setPos={setPos} selected={selected} setSelected={setSelected} />
        <Inspector data={data} selected={selected} send={send} />
      </main>

      <footer>
        <div className="card chart">
          <div className="card-head">
            <h3>Round-trip time · ms</h3>
            <div className="keys">
              {data?.devices.filter((d) => d.hist?.length && d.id !== 'home-server').map((d) => (
                <button key={d.id} className={`${selected === d.id ? 'on' : ''} ${d.primary ? '' : 'sec'}`} onClick={() => setSelected(selected === d.id ? null : d.id)}>
                  <i style={{ background: colorOf(d.id) }} />{d.label.replace(/ \(desktop\)/, '')}
                  <code>{d.rtt_ms == null ? '' : d.rtt_ms < 10 ? d.rtt_ms.toFixed(1) : Math.round(d.rtt_ms)}</code>
                </button>
              ))}
            </div>
          </div>
          {data && <RttChart devices={data.devices.filter((d) => d.primary || d.id === selected)} now={data.t} selected={selected} height={150} />}
        </div>
        <div className="card log">
          <div className="card-head"><h3>Events</h3></div>
          <div className="log-list">
            {data?.log.map((e, i) => (
              <div key={e.t + e.text} className={`ev ${e.kind}`}>
                <code>{new Date(e.t * 1000).toLocaleTimeString([], { hour12: false })}</code>
                <span className="k">{KIND[e.kind] || e.kind}</span>
                <span>{e.text}</span>
              </div>
            ))}
          </div>
        </div>
      </footer>
    </div>
  )
}
