@echo off
chcp 65001 >nul
cd /d "%~dp0"

:MENU
cls
echo ============================================================
echo   跨平台財產盤點管理系統 - 本機端啟動與模式切換控制台
echo   (Web 端無法自行切換正式/測試模式，統一由本機端控制)
echo ============================================================
echo.
call npm run mode:status
echo.
echo 請選擇要執行的操作：
echo   [1] 直接啟動「正式模式 (LIVE)」- 連線正式 Google Sheets
echo   [2] 直接啟動「測試模式 (TEST)」- 本機共用測試環境（不影響正式資料）
echo   [3] 重設本機測試資料並啟動「測試模式 (TEST)」
echo   [4] 將 .env 預設模式設為「正式模式 (live)」
echo   [5] 將 .env 預設模式設為「測試模式 (test)」
echo   [0] 離開
echo.
set /p choice=請輸入選項 (0-5): 

if "%choice%"=="1" (
  echo.
  echo 正在以「正式模式 (LIVE)」啟動全網卡 HTTPS 伺服器...
  call npm run dev:live
  pause
  goto MENU
)
if "%choice%"=="2" (
  echo.
  echo 正在以「測試模式 (TEST)」啟動全網卡 HTTPS 伺服器...
  call npm run dev:test
  pause
  goto MENU
)
if "%choice%"=="3" (
  echo.
  call npm run test:reset
  echo 正在以「測試模式 (TEST)」啟動全網卡 HTTPS 伺服器...
  call npm run dev:test
  pause
  goto MENU
)
if "%choice%"=="4" (
  call npm run mode:live
  pause
  goto MENU
)
if "%choice%"=="5" (
  call npm run mode:test
  pause
  goto MENU
)
if "%choice%"=="0" exit /b 0
goto MENU
