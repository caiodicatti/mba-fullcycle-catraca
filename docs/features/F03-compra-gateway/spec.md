# F03 — Compra, gateway simulado e "Meus ingressos": spec

Critérios: PRD §3 F03. Convenções: PRD §2. Decisões D04, D05, D09.

## Decisões técnicas
- **Migration** `migrations/003_tickets.sql`: tabela `tickets` (PRD §2.3) com `status check in ('pending','confirmed','declined','cancelled','refunded')`, `channel check in ('web','api')`, `code unique`, índices `(event_id, status)` e parcial `(gateway_respond_at) where status='pending'`. Inclui `checked_in_at timestamptz null` (usado por F05) para que a W4 não precise de migrations.
- **IDs/códigos:** `tkt_` + 10 base36; `code` = 8 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (`crypto.randomInt`), retry em colisão (unique violation).
- **Serviços** `src/tickets/` (contrato do PRD §2.6):
  - `seats.ts`: `getSeatStats(db, eventId)` → `{ capacity, occupied, available }`, `occupied = count(status in ('pending','confirmed'))`, `available = status==='cancelled' ? 0 : max(0, capacity-occupied)`. Também `availableSeatsMap` para listar vários eventos numa query.
  - `gateway.ts`: `decideGateway(cardNumber, rng)` → `{ result, delayMs }` pelo final: `0001` aprovado rápido; `0002` recusado rápido; `0003` aprovado lento; `0004` recusado lento; outros recusado rápido. Rápido = 2000–4500 ms; lento = 30000–40000 ms; multiplicado por `GATEWAY_DELAY_SCALE` (default 1).
  - `purchase.ts`: `createPurchase(pool, { eventId, cardNumber, buyerEmail, userId?, channel })`:
    1. `cardNumber` deve casar `^\d{16}$` senão `{ ok:false, error:'invalid_card' }` (antes de qualquer ingresso).
    2. `BEGIN`; `SELECT id, capacity, price_cents, status FROM events WHERE id=$1 FOR UPDATE`; inexistente ou `status<>'published'` → `ROLLBACK`, `event_not_available`.
    3. `SELECT count(*) FROM tickets WHERE event_id=$1 AND status IN ('pending','confirmed')`; `>= capacity` → `ROLLBACK`, `sold_out`.
    4. `INSERT` ticket `pending` com `price_cents` do evento, `card_last4`, `gateway_result`, `gateway_respond_at = now() + delay`; `COMMIT`.
  - `worker.ts`: `startGatewayWorker(pool, { intervalMs = 200 })` e `processDueTickets(pool)`: seleciona `pending` com `gateway_respond_at <= now()` e, para cada um, `UPDATE tickets SET status = CASE gateway_result WHEN 'approved' THEN 'confirmed' ELSE 'declined' END, updated_at=now() WHERE id=$1 AND status='pending'` (R11: nunca altera cancelado/estornado). Pode ser um único UPDATE em lote com a mesma condição. Iniciado no boot (`WORKER_ENABLED` default true; testes chamam `processDueTickets` diretamente ou usam scale baixo).
  - `queries.ts`: `getTicketById`, `findTicketByCode(code)`, `listTicketsByUser(userId)` (join com evento).
- **Lotação mínima (R03):** implementar `assertCapacityAllowed(tx, eventId, newCapacity)` de F02: dentro da transação com o evento travado (`FOR UPDATE`), se `newCapacity < occupied` → erro `A lotação não pode ser menor que as vagas ocupadas` (422).
- **Rotas UI** `src/storefront/`:
  - `GET /` vitrine: eventos `published` ordenados por data; cada um em `<li class="event" data-event-id>` com nome, data, local, preço, `Vagas disponíveis: <span class="available">N</span>`, link `/events/:id`; se `N=0` → `Ingressos esgotados`; senão, para participante logado, formulário de compra (`cardNumber`) e, para visitante, link "Entre para comprar".
  - `GET /events/:id`: evento à venda (senão 404 `Evento não encontrado`), mesma regra de esgotado/formulário.
  - `POST /events/:id/purchase`: `requireParticipant` (visitante → 303 `/login`). `invalid_card` → 422 `Número do cartão inválido`; `event_not_available` → 404; `sold_out` → 409 página com `Ingressos esgotados`; ok → 303 `/me/tickets`. `buyerEmail` = e-mail do participante; `channel='web'`.
  - `GET /me/tickets` (`requireParticipant`): `<h1>Meus ingressos</h1>` e tabela (PRD §2.4) só com ingressos do usuário, com rótulos pt-BR.
- **Stubs para W4 (D09):** `src/partner/routes.ts` (F04, plugin vazio registrado em `app.ts` com prefix `/api/partner`), `src/checkin/routes.ts` (F05), `src/cancel/routes.ts` (F06), `src/panel/panel.ts` (F07, `getPanel` não implementado). Cada stub tem comentário `// F0X implementa aqui`.
- **Testes:** gateway (finais), seats, compra (invalid_card, not_available, sold_out, preço gravado), worker (não altera não-pendentes), R03, **concorrência**: `tests/concurrency.test.ts` cria ≥ 5 eventos novos de lotação 5 e para cada um dispara 30 `createPurchase` simultâneos com `Promise.all` (pool ≥ 30 conexões) → exatamente 5 ok e 25 `sold_out`, e `occupied = 5` no banco; mais 1 rodada via HTTP (`app.inject` concorrente na rota da vitrine com 30 participantes).
