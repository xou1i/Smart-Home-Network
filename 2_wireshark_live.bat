@echo off
REM Live capture of the whole home LAN (the router's built-in switch = br-home) into Wireshark
set WS="C:\Program Files\Wireshark\Wireshark.exe"
docker run --rm --net=host --cap-add NET_ADMIN --cap-add NET_RAW smarthome-node tcpdump -i br-home -U -s0 -w - | %WS% -k -i -
