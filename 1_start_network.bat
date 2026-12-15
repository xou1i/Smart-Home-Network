@echo off
cd /d "%~dp0"
docker compose up -d --build
timeout /t 6 >nul
echo.
for %%d in (router home-server pc1 laptop smartphone) do (echo --- %%d --- & docker exec %%d ip -4 -br addr show eth0)
echo.
echo Dashboard: http://localhost:8080
start http://localhost:8080
pause
