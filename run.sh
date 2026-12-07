#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-4000}"

if command -v lsof >/dev/null 2>&1; then
  for pid in $(lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null || true); do
    cmd="$(ps -p "$pid" -o comm= 2>/dev/null || true)"
    if [[ "$cmd" == *"project-pixie-dust"* ]] || [[ "$cmd" == *"program-assurance"* ]]; then
      echo "Stopping previous project-pixie-dust instance (PID $pid) on port $PORT..."
      kill "$pid" 2>/dev/null || true
      for _ in 1 2 3 4 5 6 7 8 9 10; do
        if ! kill -0 "$pid" 2>/dev/null; then
          break
        fi
        sleep 0.2
      done
    fi
  done
fi

if [ ! -x "node_modules/.bin/vite" ] && [ ! -x "web/node_modules/.bin/vite" ]; then
  echo "Installing frontend workspace dependencies..."
  npm install
fi

npm run build -w web

exec cargo run --release
