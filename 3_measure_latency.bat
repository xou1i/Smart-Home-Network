@echo off
echo ===== Measured from PC1 (wired) =====
docker exec pc1 sh /app/measure.sh
echo.
echo ===== Measured from Laptop (Wi-Fi) =====
docker exec laptop sh /app/measure.sh
pause
