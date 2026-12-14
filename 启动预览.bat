@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动 Noel Studio 本地服务器 (http://localhost:8080) ...
start "" http://localhost:8080
python -m http.server 8080
