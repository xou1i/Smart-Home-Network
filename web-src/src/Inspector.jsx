import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import Icon from './icons.jsx'
import RttChart from './RttChart.jsx'
import { colorOf, fmtMs, fmtMbps } from './lab.js'

const PRESETS = [['Off', 0], ['720p', 1500], ['1080p', 5000], ['4K', 25000]]

export default function Inspector({ data, selected, send }) {
  const d = data?.devices.find((x) => x.id === selected)
  return (
    <aside className="inspector">
      <AnimatePresence mode="wait">
        <motion.div key={d ? d.id : 'overview'} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.18 }}>
          {d ? <Device d={d} data={data} send={send} /> : <Overview data={data} send={send} />}
        </motion.div>
      </AnimatePresence>
    </aside>
  )
}

function Row({ k, v, mono = true }) {
  return <div className="row"><span>{k}</span>{mono ? <code>{v ?? '—'}</code> : <b>{v ?? '—'}</b>}</div>
}

function Device({ d, data, send }) {
  const c = colorOf(d.id)
  const kbps = d.cfg?.stream_kbps ?? 0
  return (
    <div className="panel-body">
      <div className="dev-head">
        <span className="dev-icon" style={{ color: c, borderColor: c }}><Icon type={d.type} size={22} /></span>
        <div>
          <h2>{d.label}</h2>
          <div className="tags">
            <span className={`link-tag ${d.link}`}>{d.link === 'wireless' ? 'Wi-Fi · dashed' : d.link === 'core' ? 'core' : 'Ethernet · solid'}</span>
            <span className="tag">{d.addr}</span>
            <span className={`tag ${d.online ? 'ok' : 'bad'}`}>{d.online ? 'online' : 'offline'}</span>
          </div>
        </div>
      </div>

      <section>
        <h3>Addressing</h3>
        <Row k="IP address" v={d.ip} />
        <Row k="MAC (from ARP)" v={d.mac} />
        <Row k="Seen by hub as" v={d.seen_ip ? `${d.seen_ip}:${d.port}` : null} />
        <Row k="Gateway" v={d.id === 'router' ? '—' : '192.168.1.1'} />
      </section>

      <section>
        <h3>Measured</h3>
        <Row k="ICMP ping (from server)" v={d.icmp == null ? null : d.icmp ? fmtMs(d.ping_ms) : 'no reply'} />
        <Row k="Application RTT" v={fmtMs(d.rtt_ms)} />
        <Row k="Throughput to server" v={fmtMbps(d.mbps)} />
        <Row k="Messages" v={d.msgs} />
        {d.hist?.length > 1 && <div className="spark"><RttChart devices={[d]} now={data.t} height={86} windowS={60} compact /></div>}
      </section>

      {Object.keys(d.readings || {}).length > 0 && (
        <section>
          <h3>Telemetry</h3>
          <div className="chips">{Object.entries(d.readings).map(([k, v]) => <span key={k} className="chip"><i>{k}</i>{String(v)}</span>)}</div>
        </section>
      )}

      {d.type === 'camera' && (
        <section>
          <h3>Video stream → server (UDP 7001)</h3>
          <div className="seg">
            {PRESETS.map(([n, v]) => (
              <button key={n} className={kbps === v ? 'on' : ''} onClick={() => send(d.id, { stream_kbps: v })}>{n}</button>
            ))}
          </div>
          <Slider min={0} max={30000} step={500} value={kbps} onCommit={(v) => send(d.id, { stream_kbps: v })} />
          <div className="hint">{(kbps / 1000).toFixed(1)} Mbps requested · server link is {data.link_mbps} Mbps</div>
        </section>
      )}
      {d.type === 'light' && (
        <section>
          <h3>Control (sent in the hub's ACK)</h3>
          <div className="seg">
            <button className={d.cfg?.on !== false ? 'on' : ''} onClick={() => send(d.id, { on: true })}>On</button>
            <button className={d.cfg?.on === false ? 'on' : ''} onClick={() => send(d.id, { on: false })}>Off</button>
          </div>
          <Slider min={5} max={100} step={1} value={d.cfg?.brightness ?? 80} onCommit={(v) => send(d.id, { brightness: v })} />
        </section>
      )}
      {d.type === 'printer' && (
        <section>
          <h3>Print job → server (TCP 7002)</h3>
          <button className="big" onClick={() => send(d.id, { print: true })}>Send a 4 MB print job</button>
        </section>
      )}
    </div>
  )
}

function Overview({ data, send }) {
  if (!data) return <div className="panel-body"><h2>Connecting…</h2></div>
  const devs = data.devices
  const avg = (f) => {
    const v = devs.filter((d) => d.online && d.rtt_ms != null && f(d)).map((d) => d.rtt_ms)
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
  }
  const wired = avg((d) => d.link === 'wired'), wifi = avg((d) => d.link === 'wireless')
  const cam = devs.find((d) => d.id === 'camera'), pr = devs.find((d) => d.id === 'printer')
  const iot = devs.some((d) => !d.primary && d.id !== 'router')
  return (
    <div className="panel-body">
      <h2>Live home network</h2>
      <p className="lede">{data.demo ? 'Every dot is a message (replayed from the lab\'s measured latency).' : 'Every dot is a real message on the network right now.'} Filled dots go to the Home Server, hollow
        dots are its ACKs. The router's port lights blink when traffic passes through its built-in switch.</p>

      <div className="kpis">
        <div><b>{fmtMs(wired)}</b><span>avg RTT · wired</span></div>
        <div><b className="cy">{fmtMs(wifi)}</b><span>avg RTT · Wi-Fi</span></div>
      </div>

      <section>
        <h3>Experiments</h3>
        {data.demo ? (
          <div className="exp">
            <div><b>{iot ? 'IoT devices on the network' : 'Add secondary IoT devices'}</b>
              <span>{iot ? 'Camera, light and sensor got their addresses by DHCP; the printer is wired.' : 'A camera, a smart light, a sensor and a printer join the LAN — watch them appear.'}</span></div>
            <button className="big" onClick={() => send('_iot', { add: !iot })}>{iot ? 'Remove IoT devices' : 'Add IoT devices'}</button>
          </div>
        ) : !iot && <div className="hint box">Add the IoT devices to the network:<br /><code>docker compose --profile iot up -d</code></div>}
        {cam && (
          <div className="exp">
            <div><b>Saturate the server link</b><span>Camera streams 4K (25 Mbps) into a 20 Mbps link. Watch every device's RTT climb.</span></div>
            <div className="seg">
              <button onClick={() => send('camera', { stream_kbps: 25000 })}>Stream 4K</button>
              <button onClick={() => send('camera', { stream_kbps: 1500 })}>Back to 720p</button>
            </div>
          </div>
        )}
        {pr && (
          <div className="exp">
            <div><b>Burst transfer</b><span>The printer pushes a 4 MB job over TCP — a short spike instead of a constant load.</span></div>
            <button className="big" onClick={() => send('printer', { print: true })}>Send print job</button>
          </div>
        )}
      </section>

      <section>
        <h3>Legend</h3>
        <div className="legend">
          <span><i className="ln solid" /> wired (Ethernet)</span>
          <span><i className="ln dash" /> wireless (Wi-Fi)</span>
          <span><i className="pk" /> message → server</span>
          <span><i className="pk hollow" /> ACK → device</span>
          <span><i className="q" /> queue at the server port</span>
        </div>
        <p className="hint">Drag any device to rearrange the map · click it to inspect.</p>
      </section>
    </div>
  )
}

function Slider({ value, onCommit, ...p }) {
  const [v, setV] = useState(value)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!busy) setV(value) }, [value, busy])
  const commit = () => { setBusy(false); onCommit(+v) }
  return <input type="range" {...p} value={v} onPointerDown={() => setBusy(true)}
                onChange={(e) => setV(+e.target.value)} onPointerUp={commit} onKeyUp={commit} />
}
