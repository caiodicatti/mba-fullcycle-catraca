#!/usr/bin/env bash
# Gates: lint + typecheck + vitest against an ephemeral Postgres (started here and always torn down).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/env.sh"

if [ ! -d node_modules ]; then
  echo "==> npm ci"
  npm ci --no-audit --no-fund
fi

echo "==> [gate 1/3] lint (eslint)"
npm run --silent lint
echo "lint OK"

echo "==> [gate 2/3] typecheck (tsc --noEmit)"
npm run --silent typecheck
echo "typecheck OK"

cleanup() {
  echo "==> Derrubando banco de teste '${TEST_PROJECT}'"
  compose_test down --remove-orphans --volumes >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "==> Subindo banco de teste '${TEST_PROJECT}' na porta ${TEST_DB_PORT}"
compose_test up -d --wait --wait-timeout 120

echo "==> [gate 3/3] testes (vitest)"
DATABASE_URL="postgres://catraca:catraca@localhost:${TEST_DB_PORT}/catraca" \
GATEWAY_DELAY_SCALE=0.01 \
PARTNER_API_KEY="catraca-partner-key" \
  npx vitest run --reporter=verbose

echo "==> Gates OK"
