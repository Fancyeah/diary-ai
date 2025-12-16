@echo off
echo ===================================================
echo           Stopping Diary AI System
echo ===================================================
echo.

:: 终止占用 8000 端口的进程 (Backend)
echo Stopping Backend (port 8000)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8000.*LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
    echo   - Killed process %%a
)

:: 终止占用 5173 端口的进程 (Frontend)
echo Stopping Frontend (port 5173)...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173.*LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
    echo   - Killed process %%a
)

echo.
echo ===================================================
echo           All services stopped
echo ===================================================
