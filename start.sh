#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
MODE="dev"

for arg in "$@"; do
  if [ "$arg" = "--prod" ]; then
    MODE="prod"
  fi
done

if [ ! -f "$ROOT_DIR/.env" ] && [ -f "$ROOT_DIR/.env.example" ]; then
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
  echo "[DayPulse Studio] Created .env from .env.example."
fi

if [ ! -d "$BACKEND_DIR/.venv" ]; then
  echo "[DayPulse Studio] Creating Python virtual environment..."
  if command -v uv >/dev/null 2>&1; then
    uv venv "$BACKEND_DIR/.venv" --python 3.12 || uv venv "$BACKEND_DIR/.venv"
    uv pip install --python "$BACKEND_DIR/.venv/bin/python" -r "$BACKEND_DIR/requirements.txt"
  else
    python3 -m venv "$BACKEND_DIR/.venv"
    "$BACKEND_DIR/.venv/bin/pip" install -r "$BACKEND_DIR/requirements.txt"
  fi
fi

if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo "[DayPulse Studio] Installing frontend packages..."
  npm --prefix "$FRONTEND_DIR" install
fi

if [ "$MODE" = "prod" ] && [ ! -f "$FRONTEND_DIR/.next/BUILD_ID" ]; then
  echo "[DayPulse Studio] Building production PWA bundle..."
  npm --prefix "$FRONTEND_DIR" run build
fi

cleanup() {
  echo ""
  echo "[DayPulse Studio] Shutting down servers..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[DayPulse Studio] Starting FastAPI backend on http://127.0.0.1:8000 ..."
(
  cd "$BACKEND_DIR"
  MPLBACKEND=Agg MPLCONFIGDIR="$BACKEND_DIR/data/mpl_cache" \
    "$BACKEND_DIR/.venv/bin/uvicorn" app.main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

echo "[DayPulse Studio] Starting unified Next.js PWA on http://0.0.0.0:3000 ($MODE) ..."
(
  cd "$FRONTEND_DIR"
  if [ "$MODE" = "prod" ]; then
    npm run start:lan
  else
    npm run dev:lan
  fi
) &
FRONTEND_PID=$!

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
TS_HOST=""
if command -v tailscale >/dev/null 2>&1; then
  TS_HOST="$(tailscale status --json 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); print((d.get("Self") or {}).get("DNSName","").rstrip("."))' 2>/dev/null || true)"
fi

echo "================================================================="
echo " DayPulse × FirstPrinciples Studio is running ($MODE)!"
echo " -> MacBook Studio  : http://localhost:3000"
echo " -> MacBook DayPulse: http://localhost:3000/daypulse"
if [ -n "$LAN_IP" ]; then
echo " -> Android Wi-Fi   : http://${LAN_IP}:3000/daypulse"
fi
if [ -n "$TS_HOST" ]; then
echo " -> Tailscale HTTPS : https://${TS_HOST}/daypulse (run: tailscale serve 3000)"
fi
echo " -> FastAPI Docs    : http://127.0.0.1:8000/docs"
echo " Press Ctrl+C to stop both servers."
echo "================================================================="

wait "$BACKEND_PID" "$FRONTEND_PID"
