# F06 — Cancelamento de evento: spec

Critérios: PRD §3 F06. R11. Consome F02 (página de gestão, edição), F03 (tickets, worker condicional, vitrine).

## Decisões técnicas
- Implementar em `src/cancel/routes.ts` (stub de F03) e `src/events/sections/cancel.ts` (stub de F02).
- `POST /organizer/events/:id/cancel`: `requireOrganizer` + `loadOwnedEvent` (404 não-dono). Serviço `cancelEvent(pool, eventId, organizerId)` em `src/cancel/service.ts`, numa transação:
  1. `SELECT status FROM events WHERE id=$1 AND organizer_id=$2 FOR UPDATE` (trava contra compras concorrentes, que também travam essa linha).
  2. `status <> 'published'` → 409 `Somente eventos publicados podem ser cancelados` (rascunho) / `Evento já cancelado` (cancelado).
  3. `UPDATE events SET status='cancelled', cancelled_at=now()`.
  4. `UPDATE tickets SET status='refunded' WHERE event_id=$1 AND status='confirmed'`.
  5. `UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status='pending'`.
  6. `COMMIT` → 303 para a página de gestão.
  Efeito imediato (≪ 10 s). O worker de F03 só altera `status='pending'`, então respostas tardias não mudam nada (R11).
- **Bloqueios:** confirmar que `POST /organizer/events/:id` (editar) em cancelado → 409 `Evento cancelado não pode ser editado` e publicar → 409 (F02 já prevê; F06 cobre com testes). Página de gestão de evento cancelado: status `Cancelado`, sem `#edit-form`, sem `#publish-form`, sem `#cancel-form`; mostra aviso `Evento cancelado`.
- Seção `cancel.ts`: `<form id="cancel-form" method="post" action="/organizer/events/:id/cancel">` com botão "Cancelar evento" (e `onsubmit` confirm opcional) só quando `published`.
- Vitrine/página pública/compra já filtram `status='published'` (F03) → cancelado some e compra → 404/`event_not_available`. Vagas = 0 (R05).
- "Meus ingressos" exibe `estornado` / `cancelado` (rótulos de F03).
- **Testes:** cascata (confirmed→refunded, pending→cancelled, declined intacto), worker após cancelamento não altera, rascunho não cancela, duplo cancelamento 409, edição/publicação bloqueadas, B → 404, vitrine sem o evento, compra 404.
