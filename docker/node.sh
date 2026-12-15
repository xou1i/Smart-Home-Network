#!/bin/sh
# Boot script for every device in the smart home LAN.
IF=eth0
echo "[$(hostname)] role=$ROLE"

case "$ROLE" in
  router)
    echo "[router] ip_forward=$(cat /proc/sys/net/ipv4/ip_forward)  -> starting DHCP server"
    exec dnsmasq --no-daemon --port=0 --interface=$IF --bind-interfaces \
      --dhcp-authoritative --log-dhcp \
      --dhcp-range=192.168.1.100,192.168.1.150,255.255.255.0,12h \
      --dhcp-option=3,192.168.1.1 \
      --dhcp-host=02:00:c0:a8:01:66,192.168.1.102,laptop \
      --dhcp-host=02:00:c0:a8:01:65,192.168.1.101,smartphone \
      --dhcp-host=02:00:c0:a8:01:6e,192.168.1.110,camera \
      --dhcp-host=02:00:c0:a8:01:6f,192.168.1.111,smart-light \
      --dhcp-host=02:00:c0:a8:01:70,192.168.1.112,sensor
    ;;

  shaper)
    # Runs in the switch's namespace: find the Home Server's switch port and limit it.
    CUR=""
    while true; do
      if [ -f /app/.lab/server_iflink ]; then
        N=$(cat /app/.lab/server_iflink)
        DEV=$(ip -o link | awk -F': ' -v n="$N" '$1==n {split($2,a,"@"); print a[1]}')
        if [ -n "$DEV" ] && ! tc qdisc show dev "$DEV" | grep -q tbf; then
          tc qdisc replace dev "$DEV" root tbf rate "$SERVER_LINK" burst 32kb latency 250ms \
            && echo "[server-link] $DEV (Home Server port) limited to $SERVER_LINK"
        fi
      fi
      sleep 3
    done
    ;;

  wired)
    # Static address comes from compose; default gateway = home router
    ip route replace default via 192.168.1.1 dev $IF
    if [ -n "$IS_SERVER" ]; then
      mkdir -p /app/.lab && cat /sys/class/net/$IF/iflink > /app/.lab/server_iflink
    fi
    ;;

  wireless)
    # Drop Docker's temporary IP and ask the home router for one (real DHCP DORA)
    ip addr flush dev $IF
    until udhcpc -i $IF -q -f -t 5 -T 2 -x hostname:$(hostname) -s /usr/local/bin/udhcpc.sh; do
      echo "[dhcp] retrying..."; sleep 1
    done
    # Emulate a Wi-Fi link: latency + jitter + loss
    if tc qdisc replace dev $IF root netem delay "$WIFI_DELAY" "$WIFI_JITTER" distribution normal loss "$WIFI_LOSS" limit 5000; then
      echo "[wifi] netem: delay $WIFI_DELAY ±$WIFI_JITTER, loss $WIFI_LOSS"
    else
      echo "[wifi] WARNING: netem not available on this kernel (link stays ideal)"
    fi
    ;;
esac

ip -4 addr show $IF | grep inet
if [ -n "$START" ]; then
  echo "[$(hostname)] starting: $START"
  sh -c "$START" > /tmp/app.log 2>&1 &
fi
exec sleep infinity
