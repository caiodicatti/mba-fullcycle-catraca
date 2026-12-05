# F05 — Check-in: spec

Critérios: PRD §3 F05. Mensagens exatas: PRD §2.5. Consome `loadOwnedEvent`/`renderManagePage` (F02) e `findTicketByCode` (F03).

## Decisões técnicas
- Implementar em `src/checkin/routes.ts` (stub de F03) e `src/events/sections/checkin.ts` (stub de F02).
- `POST /organizer/events/:id/checkin` (campo `code`): `requireOrganizer` + `loadOwnedEvent` (404 para não-dono, sem dados). Normaliza `code` (`trim().toUpperCase()`).
- Função pura `decideCheckin({ event, ticket })` em `src/checkin/decide.ts`, ordem de R10:
  1. `!ticket || ticket.event_id !== event.id` → `Ingresso inválido para este evento`
  2. `event.status === 'cancelled'` → `Evento cancelado`
  3. `ticket.status !== 'confirmed'` → `Ingresso não confirmado`
  4. `ticket.checked_in_at` → `Ingresso já utilizado`
  5. senão → `Entrada liberada` (grava `checked_in_at`)
- **Corrida:** em transação, `SELECT ... FROM tickets WHERE code=$1 FOR UPDATE` + evento; a marcação é `UPDATE tickets SET checked_in_at=now() WHERE id=$1 AND checked_in_at IS NULL AND status='confirmed'`; se 0 linhas, recalcula a decisão (resulta em já utilizado / não confirmado).
- Resposta: 200 com a página de gestão re-renderizada (`renderManagePage` com `checkinResult`) e `<p id="checkin-result">{mensagem}</p>`.
- Seção `checkin.ts`: `<form id="checkin-form" method="post" action="/organizer/events/:id/checkin">` com input `code`, botão "Validar ingresso"; exibida em todos os status (em evento cancelado, a lista de R10 resulta em `Evento cancelado`).
- **Testes:** `decideCheckin` (todas as combinações e precedências, inclusive evento cancelado + código de outro evento → inválido; cancelado + ingresso refunded → Evento cancelado), integração: liberada → já utilizado; pendente/recusado → não confirmado; código de outro evento/organizador → inválido; B → 404.
