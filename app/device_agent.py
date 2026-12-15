"""Agent for every smart-home device. Keeps one TCP connection to the Smart Hub,
sends JSON telemetry every second, measures RTT from the hub's ACK, and obeys the
config the hub sends back.

  python3 device_agent.py <name> <type>
  types: pc laptop phone camera light sensor printer
  camera  -> real UDP video-like stream to hub:7001 at cfg.stream_kbps
  printer -> on a new print job, a real 4 MB TCP transfer to hub:7002
"""
import json, os, random, socket, sys, threading, time

HUB_IP = os.getenv("HUB_IP", "192.168.1.10")
BIND = (os.getenv("BIND_IP"), 0) if os.getenv("BIND_IP") else None  # local testing only
NAME = sys.argv[1] if len(sys.argv) > 1 else socket.gethostname()
TYPE = sys.argv[2] if len(sys.argv) > 2 else "pc"
cfg = {}
st = {"temp": 22.5, "hum": 45.0, "pages": 0, "printing": False, "batt": random.randint(60, 95)}


def camera_stream():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    if BIND:
        s.bind(BIND)
    payload = os.urandom(1200)
    tick, credit = 0.005, 0.0
    while True:
        kbps = float(cfg.get("stream_kbps", 0))
        credit += kbps * 1000 / 8 * tick
        while credit >= len(payload):
            try:
                s.sendto(payload, (HUB_IP, 7001))
            except OSError:
                pass
            credit -= len(payload)
        if kbps == 0:
            credit = 0
        time.sleep(tick)


def print_job():
    st["printing"] = True
    try:
        with socket.create_connection((HUB_IP, 7002), timeout=10, source_address=BIND) as s:
            chunk = os.urandom(64 * 1024)
            for _ in range(64):                     # 4 MB
                s.sendall(chunk)
        st["pages"] += random.randint(2, 6)
    except OSError as e:
        print(f"[{NAME}] print job failed: {e}", flush=True)
    st["printing"] = False


def readings():
    if TYPE == "pc":
        return {"cpu": f"{random.randint(8, 40)}%", "room": f"{random.uniform(22, 24):.1f}°C"}
    if TYPE in ("laptop", "phone"):
        st["batt"] = max(5, st["batt"] - random.random() * 0.05)
        r = {"battery": f"{st['batt']:.0f}%", "signal": f"{random.randint(-66, -48)} dBm"}
        if TYPE == "phone":
            r["steps"] = 5000 + int(time.time()) % 3000
        return r
    if TYPE == "camera":
        k = float(cfg.get("stream_kbps", 0))
        res = "off" if k == 0 else "720p" if k <= 2000 else "1080p" if k <= 6000 else "4K"
        return {"stream": res, "bitrate": f"{k / 1000:.1f} Mbps", "fps": 0 if k == 0 else 30}
    if TYPE == "light":
        on = cfg.get("on", True)
        return {"power": "on" if on else "off", "brightness": f"{cfg.get('brightness', 80)}%",
                "draw": f"{9 * cfg.get('brightness', 80) / 100:.1f} W" if on else "0.4 W"}
    if TYPE == "sensor":
        st["temp"] += random.uniform(-0.15, 0.15)
        st["hum"] += random.uniform(-0.4, 0.4)
        return {"temp": f"{st['temp']:.1f}°C", "humidity": f"{st['hum']:.0f}%",
                "motion": random.random() < 0.15}
    if TYPE == "printer":
        return {"status": "printing" if st["printing"] else "idle", "pages": st["pages"]}
    return {}


def main():
    if TYPE == "camera":
        threading.Thread(target=camera_stream, daemon=True).start()
    last_print = None
    while True:
        try:
            s = socket.create_connection((HUB_IP, 7000), timeout=5, source_address=BIND)
            s.settimeout(10)
            print(f"[{NAME}] connected to hub from {s.getsockname()}", flush=True)
            f = s.makefile("r")
            seq, rtt = 0, None
            while True:
                seq += 1
                msg = {"device": NAME, "type": TYPE, "seq": seq, "t": time.time(), "rtt_ms": rtt,
                       "readings": readings()}
                s.sendall((json.dumps(msg) + "\n").encode())
                ack = json.loads(f.readline())
                rtt = round((time.time() - ack["t"]) * 1000, 2)
                cfg.clear()
                cfg.update(ack.get("cfg", {}))
                pid = cfg.get("print_id")
                if TYPE == "printer" and last_print is not None and pid != last_print:
                    threading.Thread(target=print_job, daemon=True).start()
                last_print = pid
                time.sleep(1)
        except (OSError, ValueError) as e:
            print(f"[{NAME}] hub unreachable ({e}); retry in 2 s", flush=True)
            time.sleep(2)


main()
