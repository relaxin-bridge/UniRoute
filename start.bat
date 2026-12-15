@echo off
setlocal
chcp 65001 >nul

:: Автоматический перезапуск с правами администратора (UAC)
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo [UniRoute] Запрос прав администратора для запуска панели...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -ArgumentList '%*' -Verb RunAs"
  exit /b 0
)

cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Ошибка: не найден Node.js. Установите Node.js 20+ и повторите запуск.
  pause
  exit /b 1
)

node start.mjs %*
if errorlevel 1 pause
