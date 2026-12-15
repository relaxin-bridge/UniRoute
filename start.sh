#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Ошибка: не найден Node.js (нужен Node 20+)."
  exit 1
fi

exec node start.mjs "$@"
