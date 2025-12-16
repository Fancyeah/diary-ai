@echo off
title Diary AI Launcher
echo ===================================================
echo           Starting Diary AI System
echo ===================================================

:: 1. Start Backend Server
echo [1/2] Starting Backend (FastAPI)...
start "Diary AI Backend" cmd /k "cd backend && call venv\Scripts\activate && uvicorn app.main:app --reload"

:: 2. Start Frontend Server
echo [2/2] Starting Frontend (Vite)...
start "Diary AI Frontend" cmd /k "cd frontend && npm run dev"

echo.
echo ===================================================
echo System is starting up!
echo.
echo - Frontend: http://localhost:5173
echo - Backend:  http://127.0.0.1:8000
echo - Swagger:  http://127.0.0.1:8000/docs
echo.
echo NOTE: Please ensure Ollama is running separately.
echo       You can use 'start-ollama.bat' to start it.
echo ===================================================
echo.
pause
