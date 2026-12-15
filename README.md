# Mini Smart Home Network

A small home LAN — one wireless router, a home server, a desktop, a laptop, a phone and four IoT devices —
built as a **real, running network with Docker**, analysed with **Wireshark**, and visualised in a live web dashboard.

**Live topology (interactive):** https://xou1i.github.io/Smart-Home-Network/

> The hosted page runs in demo mode: it replays the latency, jitter and loss measured on the real lab.
> Run the lab locally (below) and the same page switches to **Live · Docker lab** with real data.

![Network Observatory](screenshots/observatory.png)

Computer Networks Lab · Ghaith Ali Shayea · Class E · Ashur University

---

## The network

Star topology, one subnet `192.168.1.0/24`, gateway `192.168.1.1`. Solid = Ethernet, dashed = Wi-Fi.

| Device | IP | Link | Addressing |
|---|---|---|---|
| Wireless Router (switch + AP + DHCP) | 192.168.1.1 | core | Static |
| Home Server | 192.168.1.10 | Ethernet · 20 Mbps link | Static |
| PC1 (desktop) | 192.168.1.20 | Ethernet | Static |
| User 1 laptop | 192.168.1.102 | Wi-Fi | DHCP (reserved by MAC) |
| User 2 smartphone | 192.168.1.101 | Wi-Fi | DHCP (reserved by MAC) |
| IP Camera *(IoT)* | 192.168.1.110 | Wi-Fi | DHCP |
| Smart Light *(IoT)* | 192.168.1.111 | Wi-Fi | DHCP |
| Climate Sensor *(IoT)* | 192.168.1.112 | Wi-Fi | DHCP |
| Network Printer *(IoT)* | 192.168.1.40 | Ethernet | Static |

## How it is built

- Every device is an isolated Linux network host (Docker container) with its own MAC, IP and network stack.
- A Linux bridge (`br-home`) plays the router's **built-in switch**; Wireshark captures there like a mirror port.
- The router container runs **IP forwarding and a real DHCP server** (dnsmasq) with MAC reservations.
- Wi-Fi links are emulated with `tc netem` (delay, jitter, loss); the Home Server's port is limited to **20 Mbps** with a token bucket.
- The Home Server runs a multi-threaded **Smart Hub** (Python, standard library): device telemetry on TCP 7000, camera stream on UDP 7001, file transfers on TCP 7002, web UI on 8080.
- Web UI: React + Motion. Every animated dot is a real message; router port LEDs blink when traffic crosses them.

## Measured results

| From PC1 to | Link | Avg RTT | Jitter | Loss |
|---|---|---|---|---|
| Router | wired | 0.136 ms | 0.083 ms | 0 % |
| Home Server | wired | 0.118 ms | 0.044 ms | 0 % |
| Laptop | Wi-Fi | 9.82 ms | 3.37 ms | 3.3 % |
| Smartphone | Wi-Fi | 9.47 ms | 5.22 ms | 0 % |

**Bufferbloat experiment:** streaming 25 Mbps of camera video into the 20 Mbps server link fills the queue
and pushes every device's round-trip time — wired ones included — to ~200–250 ms. Back to 720p, it recovers.

![4K experiment](screenshots/observatory_4k.png)

## Wireshark

| | |
|---|---|
| TCP handshake, data and teardown (PC1 → server) | ![](screenshots/ws_pc1.png) |
| "Hello from PC1" in plain text on the wire | ![](screenshots/ws_hex.png) |
| DHCP Discover / Offer / Request / ACK | ![](screenshots/ws_dhcp.png) |
| Wi-Fi jitter: out-of-order ACK and TCP Dup ACK | ![](screenshots/ws_laptop.png) |
| The same exchange over TLS 1.3 — encrypted | ![](screenshots/tls_ws.png) |

Full analysis: [report/Mini_Smart_Home_Network_Report.pdf](report/Mini_Smart_Home_Network_Report.pdf)

## Run it

Requirements: Docker Desktop, Wireshark (Windows scripts included; the commands work on Linux/macOS too).

```bash
docker compose up -d --build            # router, server, PC1, laptop, phone + Smart Hub
docker compose --profile iot up -d      # add camera, light, sensor, printer
# open http://localhost:8080
```

| Script | What it does |
|---|---|
| `1_start_network.bat` | build, start, print IPs, open the dashboard |
| `2_wireshark_live.bat` | live capture of the whole LAN into Wireshark |
| `3_measure_latency.bat` | wired vs Wi-Fi ping table |
| `5_restart_dhcp_demo.bat` | Wi-Fi devices redo DHCP (filter `dhcp`) |
| `6_add_iot_devices.bat` / `7_remove_iot_devices.bat` | IoT devices join / leave |
| `9_stop_network.bat` | stop everything |

Task 3 (Python sockets):

```bash
docker exec -it home-server python3 /app/home_server.py
docker exec -it pc1 python3 /app/home_client.py
```

## Repository

```
docker-compose.yml   the network: devices, IPs, Wi-Fi emulation, server-link limit
Dockerfile, docker/  device image and boot script (DHCP client, netem, router)
app/                 Python: Task 3 server/client, Smart Hub, device agents, TLS demo, measure.sh
app/web, docs/       built web UI (docs/ = GitHub Pages)
web-src/             React source of the web UI
report/              PDF report + draw.io topology
screenshots/         Wireshark captures and dashboard
```
