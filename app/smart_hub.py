"""Smart Home Control Center — runs on the Home Server (192.168.1.10).

  tcp/7000  multi-threaded device hub: each device keeps one connection open and
            sends JSON telemetry; the hub ACKs every message (devices measure RTT)
            and piggybacks the device's config (camera bitrate, light on/off, print jobs).
  udp/7001  camera video stream sink   (counts bytes -> real throughput)
  tcp/7002  printer/file-transfer sink (counts bytes -> real throughput)
  tcp/8080  web UI (React build in ./web) + JSON API
  ICMP      background reachability + ARP table (MAC addresses)
Standard library only.
"""
import json, os, socket, subprocess, threading, time
from collections import deque, defaultdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HUB_PORT, STREAM_PORT, SINK_PORT = 7000, 7001, 7002
WEB_PORT = int(os.getenv("WEB_PORT", 8080))
LINK_MBPS = float(os.getenv("SERVER_LINK_MBPS", 20))
HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "web")

# name: (label, type, ip, link, addressing, primary?)
KNOWN = {
    "router":      ("Wireless Router",   "router", "192.168.1.1",   "core",     "Static", True),
    "home-server": ("Home Server",       "server", "192.168.1.10",  "wired",    "Static", True),
    "pc1":         ("PC1 (desktop)",     "pc",     "192.168.1.20",  "wired",    "Static", True),
    "laptop":      ("User 1 laptop",     "laptop", "192.168.1.102", "wireless", "DHCP",   True),
    "smartphone":  ("User 2 smartphone", "phone",  "192.168.1.101", "wireless", "DHCP",   True),
    "camera":      ("IP Camera",         "camera", "192.168.1.110", "wireless", "DHCP",   False),
    "smart-light": ("Smart Light",       "light",  "192.168.1.111", "wireless", "DHCP",   False),
    "sensor":      ("Climate Sensor",    "sensor", "192.168.1.112", "wireless", "DHCP",   False),
    "printer":     ("Network Printer",   "printer","192.168.1.40",  "wired",    "Static", False),
}
DEFAULT_CFG = {"camera": {"stream_kbps": 1500}, "smart-light": {"on": True, "brightness": 80},
               "printer": {"print_id": 0}}

lock = threading.Lock()
started = time.time()
log = deque(maxlen=120)
cfg = {k: dict(v) for k, v in DEFAULT_CFG.items()}
bytes_by_ip = defaultdict(int)
mbps_by_ip = defaultdict(float)
total_mbps = 0.0


def new_state(name):
    label, typ, ip, link, addr, primary = KNOWN.get(name, (name, "device", None, "wireless", "DHCP", False))
    return {"id": name, "label": label, "type": typ, "ip": ip, "link": link, "addr": addr,
            "primary": primary, "discovered": primary, "icmp": None, "ping_ms": None, "mac": None,
            "agent": False, "last": 0, "seen_ip": None, "port": None, "rtt_ms": None,
            "hist": deque(maxlen=120), "msgs": 0, "readings": {}, "first_seen": None}


state = {k: new_state(k) for k in KNOWN}


def add_log(kind, text):
    with lock:
        log.appendleft({"t": time.time(), "kind": kind, "text": text})


# ---------------- device hub ----------------
def handle(conn, addr):
    name = None
    buf = b""
    try:
        while True:
            chunk = conn.recv(4096)
            if not chunk:
                break
            buf += chunk
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                msg = json.loads(line.decode())
                if name is None:
                    name = msg["device"]
                    with lock:
                        s = state.setdefault(name, new_state(name))
                        fresh = not s["discovered"]
                        s["discovered"] = True
                        s["first_seen"] = s["first_seen"] or time.time()
                        if s["ip"] is None:
                            s["ip"] = addr[0]
                    add_log("join" if fresh else "conn",
                            f"{name} {'joined the network' if fresh else 'connected'} from {addr[0]}:{addr[1]}")
                now = time.time()
                with lock:
                    reply = {"ack": msg["seq"], "t": msg["t"], "cfg": cfg.get(name, {})}
                conn.sendall((json.dumps(reply) + "\n").encode())
                with lock:
                    s = state[name]
                    s.update(agent=True, last=now, seen_ip=addr[0], port=addr[1],
                             readings=msg.get("readings", {}))
                    s["msgs"] += 1
                    if msg.get("rtt_ms") is not None:
                        s["rtt_ms"] = msg["rtt_ms"]
                        s["hist"].append((round(now, 2), msg["rtt_ms"]))
    except (OSError, ValueError, KeyError) as e:
        add_log("err", f"{addr[0]}: {e.__class__.__name__}")
    finally:
        conn.close()
        if name:
            with lock:
                state[name]["agent"] = False
            add_log("leave", f"{name} disconnected")


def tcp_server(port, handler, backlog=32):
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", port))
    srv.listen(backlog)
    while True:
        c, a = srv.accept()
        threading.Thread(target=handler, args=(c, a), daemon=True).start()


def sink(conn, addr):
    """Printer / file transfer: count every byte received."""
    who = ip_name(addr[0])
    add_log("job", f"{who} started a transfer to the server")
    total = 0
    try:
        while True:
            b = conn.recv(65536)
            if not b:
                break
            total += len(b)
            with lock:
                bytes_by_ip[addr[0]] += len(b)
    finally:
        conn.close()
    add_log("job", f"{who} finished: {total / 1e6:.1f} MB received")


def udp_stream():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 << 20)
    s.bind(("0.0.0.0", STREAM_PORT))
    while True:
        data, addr = s.recvfrom(65535)
        with lock:
            bytes_by_ip[addr[0]] += len(data)


def rate_loop():
    global total_mbps
    last = time.time()
    while True:
        time.sleep(0.5)
        now = time.time()
        dt = now - last
        last = now
        with lock:
            seen = set(bytes_by_ip) | set(mbps_by_ip)
            for ip in seen:
                r = bytes_by_ip.pop(ip, 0) * 8 / dt / 1e6
                mbps_by_ip[ip] = 0.5 * mbps_by_ip[ip] + 0.5 * r   # light smoothing
            total_mbps = sum(mbps_by_ip.values())


def ip_name(ip):
    with lock:
        for k, s in state.items():
            if ip in (s["ip"], s["seen_ip"]):
                return k
    return ip


# ---------------- ICMP + ARP ----------------
def ping_loop():
    while True:
        with lock:
            targets = [(k, s["ip"]) for k, s in state.items() if s["discovered"] and s["ip"]]
        for k, ip in targets:
            ok, ms = False, None
            try:
                r = subprocess.run(["ping", "-c", "1", "-W", "1", ip], capture_output=True, text=True, timeout=3)
                ok = r.returncode == 0
                if ok and "time=" in r.stdout:
                    ms = float(r.stdout.split("time=")[1].split()[0])
            except Exception:
                pass
            with lock:
                state[k]["icmp"], state[k]["ping_ms"] = ok, ms
        try:
            for line in open("/proc/net/arp").read().splitlines()[1:]:
                p = line.split()
                if p[3] != "00:00:00:00:00:00":
                    with lock:
                        for s in state.values():
                            if s["ip"] == p[0]:
                                s["mac"] = p[3]
        except OSError:
            pass
        time.sleep(1.5)


# ---------------- HTTP ----------------
CT = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
      ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".json": "application/json"}


def snapshot():
    now = time.time()
    with lock:
        devs = []
        for k, s in state.items():
            if not s["discovered"]:
                continue
            online = bool(s["agent"] and now - s["last"] < 5) if k not in ("router", "home-server") else bool(s["icmp"] or os.getenv("NO_PING") == "1")
            mb = mbps_by_ip.get(s["ip"], 0) + (mbps_by_ip.get(s["seen_ip"], 0) if s["seen_ip"] != s["ip"] else 0)
            devs.append({x: s[x] for x in ("id", "label", "type", "ip", "link", "addr", "primary", "icmp",
                                           "ping_ms", "mac", "seen_ip", "port", "rtt_ms", "msgs", "readings")}
                        | {"online": online, "mbps": round(mb, 3), "hist": list(s["hist"])[-90:],
                           "cfg": cfg.get(k, {}), "first_seen": s["first_seen"]})
        return {"t": now, "uptime": int(now - started), "link_mbps": LINK_MBPS,
                "load_mbps": round(total_mbps, 3), "devices": devs, "log": list(log)[:60]}


class Web(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, body, ctype, code=200):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/state"):
            return self.reply(json.dumps(snapshot()).encode(), "application/json")
        path = self.path.split("?")[0]
        root = WEB if os.path.isdir(WEB) else None
        if root:
            f = os.path.normpath(os.path.join(root, path.lstrip("/") or "index.html"))
            if not f.startswith(root) or not os.path.isfile(f):
                f = os.path.join(root, "index.html")
        else:
            f = os.path.join(HERE, "dashboard.html")
        with open(f, "rb") as fh:
            self.reply(fh.read(), CT.get(os.path.splitext(f)[1], "application/octet-stream"))

    def do_POST(self):
        if self.path != "/api/cmd":
            return self.reply(b"{}", "application/json", 404)
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        dev, change = body.get("device"), body.get("set", {})
        with lock:
            c = cfg.setdefault(dev, {})
            if change.get("print"):
                c["print_id"] = c.get("print_id", 0) + 1
            else:
                c.update(change)
            out = dict(c)
        add_log("cmd", f"command → {dev}: {json.dumps(change)}")
        self.reply(json.dumps(out).encode(), "application/json")


if __name__ == "__main__":
    threading.Thread(target=tcp_server, args=(HUB_PORT, handle), daemon=True).start()
    threading.Thread(target=tcp_server, args=(SINK_PORT, sink), daemon=True).start()
    threading.Thread(target=udp_stream, daemon=True).start()
    threading.Thread(target=rate_loop, daemon=True).start()
    if os.getenv("NO_PING") != "1":
        threading.Thread(target=ping_loop, daemon=True).start()
    add_log("conn", "Smart Hub started on 192.168.1.10")
    print(f"[HUB] tcp/{HUB_PORT} udp/{STREAM_PORT} tcp/{SINK_PORT}  web http://0.0.0.0:{WEB_PORT}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", WEB_PORT), Web).serve_forever()
