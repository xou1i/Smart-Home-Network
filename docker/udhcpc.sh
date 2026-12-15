#!/bin/sh
# busybox udhcpc hook: apply the lease the home router gave us
case "$1" in
  deconfig)
    ip addr flush dev "$interface"; ip link set "$interface" up ;;
  bound|renew)
    ip addr flush dev "$interface"
    ip addr add "$ip/$mask" dev "$interface"
    [ -n "$router" ] && ip route replace default via "${router%% *}" dev "$interface"
    echo "[dhcp] $interface -> $ip/$mask  gateway $router  lease ${lease}s" ;;
esac
