# F04 — API de parceiros: spec

Critérios: PRD §3 F04. Contrato fixo: `docs/brief.md` seção "API de parceiros". Consome serviços de F03 (PRD §2.6).

## Decisões técnicas
- Implementar em `src/partner/routes.ts` (stub criado por F03, já registrado com prefix `/api/partner`). Não alterar serviços de F03 além do necessário.
- **Autenticação:** hook `onRequest` no plugin (roda antes do parse do corpo): `X-Api-Key` ausente ou ≠ `config.partnerApiKey` (`PARTNER_API_KEY`, default `catraca-partner-key`) → `401 {"error":"unauthorized"}`. Comparação com `crypto.timingSafeEqual` (tamanhos iguais).
- **Parser:** no escopo do plugin, `addContentTypeParser` para `application/json` que nunca lança (corpo inválido vira `undefined`), e parser catch-all `*` para outros content-types (corpo → `undefined`). Corpo que não é objeto → 422.
- **Validação** (`validatePurchaseBody`): `buyerEmail` string com regex `^[^\s@]+@[^\s@]+\.[^\s@]+$`; `cardNumber` string `^\d{16}$`. Qualquer falha → `422 {"error":"invalid_request"}`.
- **Ordem:** 401 → 422 → 404 `event_not_available` (inexistente, `draft`, `cancelled`) → 409 `sold_out` — reaproveitando `createPurchase(..., channel:'api', userId:null)`.
- **Respostas** (exatamente estes campos):
  - `GET /api/partner/events` → `200 [{ id, name, startsAt, priceCents, availableSeats }]`, só `published`, ordenado por `startsAt`. `startsAt` ISO 8601 com offset `-03:00` (ex.: `2026-12-05T21:00:00-03:00`). `availableSeats` via `getSeatStats`/mapa (R05).
  - `POST /api/partner/events/:eventId/purchases` → `202 { ticketId, code, status:"pending" }`.
  - `GET /api/partner/tickets/:ticketId` → `200 { ticketId, code, eventId, status, checkedIn }` (`checkedIn = checked_in_at != null`), de qualquer canal; inexistente → `404 {"error":"ticket_not_found"}`.
- `Content-Type: application/json; charset=utf-8` em todas as respostas.
- **Testes:** contrato (campos exatos com `toEqual`), 401 nas 3 rotas (sem header/errado, inclusive com corpo inválido), ordem de validação (combinações), rascunho/inexistente → 404, sold_out, concorrência via `app.inject` (30 simultâneas, 2+ eventos novos), compra da vitrine consultável pela API.
