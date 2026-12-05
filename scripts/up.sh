#!/usr/bin/env bash
# Builds and starts the product stack (db + app; the app runs migrations + idempotent seed on boot).
# Returns only when GET /health answers 200.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/env.sh"

URL="http://localhost:${APP_PORT}"
echo "==> Subindo o projeto '${PROJECT}' (app em ${URL})"
compose_app up -d --build --wait --wait-timeout 180

echo "==> Aguardando ${URL}/health"
deadline=$((SECONDS + 180))
until [ "$(curl -s -o /dev/null -w '%{http_code}' "${URL}/health" || true)" = "200" ]; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "ERRO: ${URL}/health não respondeu 200 em 180 s" >&2
    compose_app logs --tail 100 app >&2 || true
    exit 1
  fi
  sleep 1
done

echo
echo "Catraca no ar."
echo "  WEB = ${URL}"
echo "  API = ${URL}  (rotas /api/partner/*, header X-Api-Key: ${PARTNER_API_KEY})"
echo "  Seed: org.a@catraca.dev, org.b@catraca.dev, participante@catraca.dev (senha catraca123)"
