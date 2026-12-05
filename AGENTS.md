# AGENTS.md — porta de entrada dos agentes (Catraca)

Leia isto inteiro antes de agir. Fonte da verdade do produto: `docs/brief.md`. Especificação: `docs/PRD.md`.

## Comandos
| Comando | O que faz |
|---|---|
| `npm run up` | Sobe tudo (build, migrations, seed idempotente) via Docker Compose e só retorna quando `GET /health` responde 200. Nenhum outro passo. |
| `npm run down` | `docker compose down --remove-orphans` do stack do produto e do stack de teste. Nenhuma porta responde depois. |
| `npm run gates` | Lint (eslint) + typecheck (`tsc --noEmit`) + testes vitest contra um Postgres de teste efêmero (sobe e derruba sozinho). Precisa passar antes de qualquer PR/merge. |

Eventos (F02): `src/events/` — `loadOwnedEvent(req, id, { db?, forUpdate? })` + `sendEventNotFound(req, reply)` para toda rota `/organizer/events/:id/*`; página de gestão = `renderManagePage(ctx)` compondo `src/events/sections/*.ts` (F05 `checkin.ts`, F06 `cancel.ts`, F07 `panel.ts` — edite só o seu arquivo); hook de lotação `assertCapacityAllowed` em `src/events/capacity.ts` (F03); formatação em `src/views/format.ts` (`formatBRL`, `toIsoWithOffset`, datas -03:00). Testes: `truncateEvents(db)` em `tests/helpers.ts`.

Ingressos (F03): `src/tickets/` (importe de `src/tickets/index.js`) — `createPurchase(db, { eventId, cardNumber, buyerEmail, userId?, channel })` → `{ ok, ticket } | { ok:false, error:'invalid_card'|'event_not_available'|'sold_out' }` (única forma de comprar; transação + `FOR UPDATE`), `getSeatStats`, `listEventsForSale`/`getEventForSale` (com `availableSeats`), `availableSeatsMap`, `getTicketById`, `findTicketByCode`, `listTicketsByUser`, `TICKET_STATUS_LABEL`; worker `processDueTickets` (só `status='pending'`). Stubs da W4: `src/partner/routes.ts` (F04, prefixo `/api/partner`), `src/checkin/routes.ts` (F05), `src/cancel/routes.ts` (F06), `src/panel/panel.ts` (F07). Testes: `createTestEvent(db, {...})`, `createTestParticipant(db, email)` em `tests/helpers.ts`.

Outros: `npm run lint`, `npm run typecheck`, `npm test` (exige `DATABASE_URL` de um Postgres de teste; o `gates` cuida disso), `npm run build`. Testes reutilizam `tests/helpers.ts` (`setupTestApp()` → `{ app, db, loginAs, signup, close }`).

Endereços padrão: `$WEB = $API = http://localhost:3000` (`APP_PORT`). Chave de parceiro: `catraca-partner-key` (`PARTNER_API_KEY`).
Seed: `org.a@catraca.dev`, `org.b@catraca.dev`, `participante@catraca.dev`, senha `catraca123`.

### Variáveis de ambiente (`.env`, opcional, gitignored; ver `.env.example`)
- `COMPOSE_PROJECT_NAME` (default `catraca`) — **use um nome único por worktree**.
- `APP_PORT` (default 3000), `TEST_DB_PORT` (default 55432) — **portas únicas por worktree**. Nunca use 5432/5433 (ocupadas no host).
- `GATEWAY_DELAY_SCALE` (default 1 = modo do avaliador; só reduza em testes locais).
- `PARTNER_API_KEY` (default `catraca-partner-key`).

## Regras do projeto
1. Mensagens, rótulos, rotas e marcação HTML seguem **exatamente** PRD §2 (handoff compartilhado). Contrato da API exatamente como no brief.
2. Painel e vagas sempre calculados a partir de `tickets` (fonte única). Preço gravado no ingresso na compra.
3. Compra sempre por `createPurchase` (transação + `SELECT ... FOR UPDATE` no evento). Worker do gateway só altera `status='pending'`.
4. Toda rota de organizador usa `requireOrganizer` + `loadOwnedEvent` (404 `Evento não encontrado` sem dados para não-dono).
5. Commits pequenos e frequentes; branch `feature/FXX`; PR para `main`; merge com merge commit; nunca force push na main.
6. Scripts `.sh` com LF. Testes novos para todo comportamento novo. `npm run gates` verde antes de pedir avaliação.
7. Decisões novas → `docs/decisions.md`.

## Mapa de artefatos
| Artefato | Caminho |
|---|---|
| Brief (enunciado) | `docs/brief.md` |
| PRD (features, grafo, waves, critérios) | `docs/PRD.md` |
| Decisões | `docs/decisions.md` |
| Features (spec, plano, contrato, avaliações) | `docs/features/FXX-nome/{spec.md,plan.md,contract.md,evaluations/}` |
| Estado do projeto | `state.json` |
| Fluxo do avaliador automatizado | `scripts/evaluator-flow.sh` (F08) |
| Código | `src/` (app Fastify), `migrations/`, `tests/` |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `docker-compose.yml`, `docker-compose.test.yml` |

## Fluxo implementar → avaliar → corrigir
1. **Implementador** (agente da feature): lê PRD + `spec.md` + `plan.md` + `contract.md` da feature; trabalha na worktree/branch `feature/FXX`; commits frequentes com push; abre PR cedo; roda `npm run gates`; atualiza `state.json` só via orquestrador.
2. **Avaliador** (agente NOVO, contexto vazio, nunca o implementador): recebe apenas este arquivo, o `contract.md` e o SHA. Faz checkout do SHA numa worktree própria com `.env` de portas únicas, sobe o ambiente, executa cada item do contrato e escreve um relatório novo `docs/features/FXX-nome/evaluations/<AAAA-MM-DDTHHMM>-<sha7>.md` com data, commit avaliado, ferramenta (Claude Code) e modelo, veredito PASS/FAIL por item com evidência (comando + saída real). Derruba o ambiente ao final.
3. O relatório é commitado em **um único commit** e **nunca editado**. Nova avaliação = novo arquivo.
4. Qualquer FAIL → implementador corrige → novo avaliador → novo relatório. Merge só quando o relatório mais recente aprova 100%.
5. Ao final, F08 roda o fluxo do avaliador (passos 1–17) na main a partir de clone limpo.

## Estado
`state.json`: `{ features: { FXX: { name, status: pending|in_progress|evaluating|fixing|done, branch, pr, latestReport } } }`. Retome sempre a partir dele.
