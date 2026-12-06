#!/usr/bin/env bash
# Clona a main do GitHub numa pasta vazia em /tmp e roda o fluxo do avaliador completo
# (passo 1 npm run up ... passo 17 gates/down/up), derrubando tudo no final.
set -euo pipefail
REPO="${REPO:-$(git -C "$(dirname "${BASH_SOURCE[0]}")/.." remote get-url origin)}"
DIR="/tmp/catraca-clean-$(date +%Y%m%d%H%M%S)"
echo "==> Clonando $REPO (main) em $DIR"
git clone --branch main --depth 50 "$REPO" "$DIR"
cd "$DIR"
rc=0
bash scripts/evaluator-flow.sh --with-lifecycle || rc=$?
npm run down >/dev/null 2>&1 || true
echo "==> clean-clone-check: $([ "$rc" = 0 ] && echo PASS || echo FAIL) (clone em $DIR)"
exit "$rc"
