#!/usr/bin/env bash
# Sourced by up/down/gates: loads .env (if present), exports defaults and compose helpers.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

export COMPOSE_PROJECT_NAME="${COMPOSE_PROJECT_NAME:-catraca}"
export APP_PORT="${APP_PORT:-3000}"
export TEST_DB_PORT="${TEST_DB_PORT:-55432}"
export PARTNER_API_KEY="${PARTNER_API_KEY:-catraca-partner-key}"
export GATEWAY_DELAY_SCALE="${GATEWAY_DELAY_SCALE:-1}"

PROJECT="$COMPOSE_PROJECT_NAME"
TEST_PROJECT="${COMPOSE_PROJECT_NAME}-test"

compose_app() { docker compose -p "$PROJECT" -f docker-compose.yml "$@"; }
compose_test() { docker compose -p "$TEST_PROJECT" -f docker-compose.test.yml "$@"; }
