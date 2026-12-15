@echo off
REM Restart the Wi-Fi devices so they redo DHCP (Discover/Offer/Request/Ack) - start Wireshark first
docker restart laptop smartphone
timeout /t 4 >nul
docker logs router 2>&1 | findstr /i "DHCP"
pause
