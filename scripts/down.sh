#!/usr/bin/env bash
# Stops everything `up` (and `gates`) started. The product DB volume is kept (seed is idempotent).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/env.sh"

echo "==> Derrubando o projeto '${PROJECT}'"
compose_app down --remove-orphans
echo "==> Derrubando o projeto de teste '${TEST_PROJECT}'"
compose_test down --remove-orphans --volumes
echo "Tudo derrubado."
