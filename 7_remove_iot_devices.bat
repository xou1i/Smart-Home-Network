@echo off
cd /d "%~dp0"
docker compose --profile iot stop camera smart-light sensor printer
docker compose --profile iot rm -f camera smart-light sensor printer
pause
