@echo off
cd /d "%~dp0"
docker compose --profile iot down
pause
