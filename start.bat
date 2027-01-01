@echo off
setlocal
set ROOT_DIR=%~dp0
set BACKEND_DIR=%ROOT_DIR%backend
set FRONTEND_DIR=%ROOT_DIR%frontend

if not exist "%ROOT_DIR%.env" (
  copy "%ROOT_DIR%.env.example" "%ROOT_DIR%.env" >nul
  echo [FirstPrinciples Studio] Created .env from .env.example.
)

if not exist "%BACKEND_DIR%\.venv" (
  echo [FirstPrinciples Studio] Creating Python venv and installing requirements...
  python -m venv "%BACKEND_DIR%\.venv"
  "%BACKEND_DIR%\.venv\Scripts\pip.exe" install -r "%BACKEND_DIR%\requirements.txt"
)

if not exist "%FRONTEND_DIR%\node_modules" (
  echo [FirstPrinciples Studio] Installing frontend packages...
  npm --prefix "%FRONTEND_DIR%" install
)

echo [FirstPrinciples Studio] Launching FastAPI (:8000) and Next.js (:3000)...
start "FirstPrinciples Backend" cmd /k "cd /d "%BACKEND_DIR%" && set MPLBACKEND=Agg && .venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000"
start "FirstPrinciples Frontend" cmd /k "cd /d "%FRONTEND_DIR%" && npm run dev"

echo Workspace UI: http://localhost:3000
echo FastAPI Docs: http://127.0.0.1:8000/docs
