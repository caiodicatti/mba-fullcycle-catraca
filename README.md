# Catraca — venda de ingressos para eventos pequenos (MVP)

MVP construído em modo agente a partir de [`docs/brief.md`](docs/brief.md): PRD com features conectadas, spec/plano/contrato por feature, avaliação independente de cada feature e uma wave implementada em paralelo.

## Como rodar

**Pré-requisitos:** Linux ou macOS (no Windows, WSL), Docker com Compose v2, Git, Node.js LTS (≥ 20) e `curl`. A porta `3000` do host precisa estar livre (ou defina `APP_PORT`, ver abaixo). O Postgres do produto **não** é publicado no host.

| Comando | O que faz |
|---|---|
| `npm run up` | Sobe tudo a partir de um clone limpo (build da imagem, Postgres, migrations e seed idempotente) e só retorna quando `GET /health` responde 200. Nenhum outro passo é necessário (não precisa de `npm install`). |
| `npm run down` | Derruba tudo que a subida iniciou (`docker compose down --remove-orphans` do stack do produto e do stack de teste). Nenhuma porta do produto responde depois. |
| `npm run gates` | Lint (eslint) + typecheck (`tsc --noEmit`) + testes automatizados (vitest, unitários e integração contra um Postgres de teste efêmero em container). Instala dependências se faltarem. |

```bash
git clone <este repositório> catraca && cd catraca
npm run up       # produto em http://localhost:3000
npm run gates    # lint + typecheck + testes
npm run down     # derruba tudo
```

Extras: `bash scripts/evaluator-flow.sh` roda o Fluxo do avaliador (passos 2–16) contra o produto no ar; `bash scripts/evaluator-flow.sh --with-lifecycle` inclui os passos 1 e 17; `bash scripts/clean-clone-check.sh` clona a main em `/tmp` e roda tudo.

Variáveis opcionais (arquivo `.env`, ver [`.env.example`](.env.example)): `APP_PORT` (default `3000`), `COMPOSE_PROJECT_NAME` (default `catraca`), `TEST_DB_PORT` (default `55432`), `PARTNER_API_KEY`, `GATEWAY_DELAY_SCALE` (default `1` = modo padrão do avaliador; só reduza em testes locais). O modo padrão usa o gateway simulado, sem nenhuma chave de pagamento.

## Endereços

- **Produto ($WEB):** http://localhost:3000 (vitrine em `/`, login em `/login`, cadastro em `/signup`, área do organizador em `/organizer/events`, "Meus ingressos" em `/me/tickets`)
- **API de parceiros ($API):** http://localhost:3000 — rotas `/api/partner/events`, `/api/partner/events/{eventId}/purchases`, `/api/partner/tickets/{ticketId}`, cabeçalho `X-Api-Key`

(Com `APP_PORT` diferente, troque a porta nos dois.)

## Credenciais

| Papel | E-mail | Senha |
|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` |
| Organizador B | `org.b@catraca.dev` | `catraca123` |
| Participante (seed) | `participante@catraca.dev` | `catraca123` |
| Chave de parceiro ($KEY) | `catraca-partner-key` (cabeçalho `X-Api-Key`; configurável por `PARTNER_API_KEY`) | — |

## Mapa dos artefatos

| Artefato | Onde |
|---|---|
| Brief (enunciado) | [`docs/brief.md`](docs/brief.md) |
| PRD (features, Provides/Consumes, grafo, waves, critérios, fora de escopo) | [`docs/PRD.md`](docs/PRD.md) |
| Decisões | [`docs/decisions.md`](docs/decisions.md) |
| Arquivo de estado | [`state.json`](state.json) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (o [`CLAUDE.md`](CLAUDE.md) aponta para ele) |
| Fluxo do avaliador automatizado | [`scripts/evaluator-flow.sh`](scripts/evaluator-flow.sh), [`scripts/clean-clone-check.sh`](scripts/clean-clone-check.sh) |
| Harness | [`scripts/up.sh`](scripts/up.sh), [`scripts/down.sh`](scripts/down.sh), [`scripts/gates.sh`](scripts/gates.sh), [`docker-compose.yml`](docker-compose.yml), [`docker-compose.test.yml`](docker-compose.test.yml), seed em [`src/seed.ts`](src/seed.ts) |

Pastas das features (cada uma com `spec.md`, `plan.md`, `contract.md` e `evaluations/`):

| Feature | Pasta | Wave |
|---|---|---|
| F01 Fundação | [`docs/features/F01-fundacao/`](docs/features/F01-fundacao/) | W1 |
| F02 Eventos do organizador | [`docs/features/F02-eventos/`](docs/features/F02-eventos/) | W2 |
| F03 Compra, gateway e Meus ingressos | [`docs/features/F03-compra-gateway/`](docs/features/F03-compra-gateway/) | W3 |
| F04 API de parceiros | [`docs/features/F04-api-parceiros/`](docs/features/F04-api-parceiros/) | W4 (paralela) |
| F05 Check-in | [`docs/features/F05-checkin/`](docs/features/F05-checkin/) | W4 (paralela) |
| F06 Cancelamento | [`docs/features/F06-cancelamento/`](docs/features/F06-cancelamento/) | W4 (paralela) |
| F07 Painel | [`docs/features/F07-painel/`](docs/features/F07-painel/) | W4 (paralela) |
| F08 Integração final (fluxo do avaliador) | [`docs/features/F08-integracao/`](docs/features/F08-integracao/) | W5 |

**PRs da wave paralela (W4)** — implementados ao mesmo tempo em worktrees separadas e integrados por merge commit:

- F04 API de parceiros — https://github.com/caiodicatti/mba-fullcycle-catraca/pull/4
- F05 Check-in — https://github.com/caiodicatti/mba-fullcycle-catraca/pull/5
- F06 Cancelamento — https://github.com/caiodicatti/mba-fullcycle-catraca/pull/6
- F07 Painel — https://github.com/caiodicatti/mba-fullcycle-catraca/pull/7

Verificação: `gh pr view <n> --json commits` — o primeiro commit de cada PR (05/12, 16:30 UTC) é anterior ao último commit de todos os outros (06/12).

## Decisões

Registro completo em [`docs/decisions.md`](docs/decisions.md).

- **Stack:** Node.js 22 LTS + TypeScript + Fastify num único servidor (vitrine, área do organizador e API de parceiros), páginas renderizadas no servidor com formulários HTML (sem SPA) e PostgreSQL 16, tudo em Docker Compose. Motivo: a máquina do avaliador só tem Docker/Git/Node; SSR torna toda a UI verificável por `curl` com cookie jar; Postgres dá transações e locks de linha para R07. Testes com vitest contra um Postgres de teste efêmero.
- **R07 sob concorrência:** toda compra (vitrine ou API) passa por `createPurchase`, que abre uma transação, faz `SELECT ... FROM events WHERE id = $1 FOR UPDATE` (serializa as compras do mesmo evento), conta os ingressos `pending` + `confirmed` e só então insere o ingresso pendente. A edição de lotação trava a mesma linha e rejeita lotação menor que as vagas ocupadas. Prova: testes automatizados com 30 compras simultâneas em vários eventos novos (sempre 5×202 / 25×409) e o passo 15 do `scripts/evaluator-flow.sh`, que repete a rajada em 5 eventos novos.
- **Gateway assíncrono:** ao criar a compra, o resultado do gateway simulado (pelo final do cartão) e o instante da resposta (`gateway_respond_at`) são gravados no próprio ingresso — a compra responde imediatamente como pendente. Um worker no processo do app (tick de 200 ms) aplica as respostas vencidas com `UPDATE tickets SET status = ... WHERE status = 'pending' AND gateway_respond_at <= now()`; por só tocar em `pending`, uma resposta que chega depois do cancelamento não altera ingressos `cancelled`/`refunded` (R11). Durável: sobrevive a restart. Faixas usadas: 2–4 s (rápido) e 31–39 s (lento), dentro das faixas do brief. `GATEWAY_DELAY_SCALE` acelera apenas os testes.
- **Cancelamento, painel e preço:** cancelar é uma transação (evento → `cancelled`, `confirmed` → `refunded`, `pending` → `cancelled`), imediata. O preço é gravado no ingresso na compra; receita = soma de `price_cents` dos confirmados. Painel e vagas são sempre calculados a partir dos ingressos (fonte única). Toda rota de organizador filtra por `organizer_id` da sessão (evento de outro organizador → 404 sem dados).
- **Avaliação isolada do implementador:** cada feature foi implementada por um subagente (branch `feature/FXX`, PR) e avaliada por **outro** subagente novo, de contexto vazio, que recebeu apenas o caminho do `AGENTS.md`, o `contract.md` e o SHA. O avaliador faz checkout do SHA numa worktree própria com portas e `COMPOSE_PROJECT_NAME` exclusivos, sobe o ambiente, exercita cada item do contrato e grava um relatório novo em `docs/features/FXX/evaluations/<data>-<sha7>.md` (data, commit, ferramenta, modelo, veredito por item com evidência) em um único commit, nunca editado. FAIL → correção → novo avaliador → novo relatório. Merge só com o relatório mais recente 100% PASS.

## Regras de entrega

- Um projeto por repositório: este repositório contém apenas a Catraca, com tudo na branch `main`.
- Os PRs da wave paralela (#4, #5, #6, #7) continuam visíveis no GitHub com a lista de commits, mesmo que as branches sejam apagadas depois do merge.
- Relatórios de avaliação nunca são alterados depois do commit que os criou: `git log --format="%h %ad" --date=iso -- <relatório>` mostra um único commit.
- `state.json` lista todas as features como concluídas com o caminho do relatório mais recente.
