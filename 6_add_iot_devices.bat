@echo off
cd /d "%~dp0"
REM Camera, smart light and sensor join by DHCP (watch Wireshark: filter dhcp); printer is wired/static
docker compose --profile iot up -d
pause
