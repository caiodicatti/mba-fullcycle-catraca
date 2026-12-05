# F08 — Integração final (fluxo do avaliador): spec

Critérios: PRD §3 F08 (F08-X01..X07). Executado na main depois do merge de toda a W4.

## Decisões técnicas
- `scripts/evaluator-flow.sh` (bash + curl + jq-free: parsing com `grep -o`/`sed` ou `node -e`), executa os passos 1–17 do brief contra `$WEB`/`$API` (default `http://localhost:${APP_PORT:-3000}`) e `KEY` (default `catraca-partner-key`), no modo padrão do gateway (esperas reais: ≤ 5 s, 45 s).
  - Cookie jars por ator em diretório temporário; cada passo imprime `PASS`/`FAIL` com a evidência; termina com código ≠ 0 se algum falhar.
  - Passo 15 repete a rajada de 30 compras em `BURSTS` eventos novos (default 5) e exige `5 202` / `25 409` em todos, mais painel Confirmados 5 / Vagas 0 em ≤ 10 s.
  - Opcional `--with-lifecycle`: executa passo 1 (`npm run up`) e 17 (`gates`, `down`, `docker ps`, porta fechada, `up` de novo, login da seed).
  - Nomes de evento com sufixo aleatório para rodar várias vezes no mesmo banco.
- `scripts/clean-clone-check.sh`: clona a main do GitHub em `/tmp/catraca-clean-<ts>`, roda o fluxo completo com lifecycle e reporta.
- README final com todas as seções do Entregável.
