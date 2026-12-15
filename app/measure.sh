#!/bin/sh
# Real latency measurement from this device to every other device.
# Usage (from Windows):  docker exec pc1 sh /app/measure.sh
N=${N:-30}
echo "Source: $(hostname) ($(ip -4 -o addr show eth0 | awk '{print $4}'))   pings per target: $N"
printf "%-24s %-6s %8s %8s %8s %8s %7s\n" TARGET LINK MIN AVG MAX JITTER LOSS
for t in "Router 192.168.1.1 wired" "Home-Server 192.168.1.10 wired" "PC1 192.168.1.20 wired" \
         "Laptop 192.168.1.102 wifi" "Smartphone 192.168.1.101 wifi"; do
  set -- $t
  out=$(ping -c "$N" -i 0.2 -q "$2" 2>/dev/null)
  loss=$(echo "$out" | grep -o '[0-9.]*% packet loss' | cut -d' ' -f1)
  rtt=$(echo "$out" | grep -E 'rtt|round-trip' | awk -F'= ' '{print $2}' | cut -d' ' -f1)
  IFS=/ read mn av mx md <<EOF
$rtt
EOF
  printf "%-24s %-6s %8s %8s %8s %8s %7s\n" "$1 ($2)" "$3" "${mn:--}" "${av:--}" "${mx:--}" "${md:--}" "${loss:-100%}"
done
echo "(times in ms; JITTER = mdev)"
