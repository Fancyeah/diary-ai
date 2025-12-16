@echo off
title Diary AI Launcher

:: 获取脚本所在目录的绝对路径
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

echo ===================================================
echo           Starting Diary AI System
echo ===================================================

echo - Frontend: http://localhost:5173
echo - Backend:  http://127.0.0.1:8000
echo - Swagger:  http://127.0.0.1:8000/docs
echo.
echo NOTE: Please ensure Ollama is running separately.
echo       You can use 'start-ollama.bat' to start it.
echo ===================================================
echo.
echo Starting services in the current terminal...
echo Press Ctrl+C to stop.
echo.

:: Use npx concurrently to run both backend and frontend in the same terminal
:: 使用绝对路径确保在任何目录下都能正确启动
call npx -y concurrently -k -n "BACKEND,FRONTEND" -c "blue,green" "cd /d \"%SCRIPT_DIR%backend\" && venv\Scripts\python -m uvicorn app.main:app --reload" "cd /d \"%SCRIPT_DIR%frontend\" && npm run dev"

:: 清理残留进程（当用户按 Ctrl+C 或关闭窗口时执行）
echo.
echo Cleaning up processes...

:: 终止占用 8000 端口的进程
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000.*LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

:: 终止占用 5173 端口的进程  
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173.*LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)

echo Cleanup complete.

