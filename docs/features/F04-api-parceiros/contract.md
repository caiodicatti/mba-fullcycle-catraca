# F04 — contrato de avaliação

## Pré-requisitos
- `npm run up` (modo padrão, gateway real-time). `API=http://localhost:${APP_PORT:-3000}`; `KEY=${PARTNER_API_KEY:-catraca-partner-key}`.
- Eventos criados/publicados pela UI do organizador A (jar `jarA`, ver contrato F02). `FUT=$(date -d '+1 month' +%Y-%m-%dT21:00)`.
- `buy(){ curl -s -w '\n%{http_code}\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }`

## Itens verificáveis
1. **Listagem (R02):** E1 rascunho (lotação 2, `100,00`) → `curl -s -H "X-Api-Key: $KEY" $API/api/partner/events` não contém E1. Publicado → contém objeto com exatamente as chaves `id,name,startsAt,priceCents,availableSeats`, `priceCents` 10000, `availableSeats` 2, `startsAt` no formato `YYYY-MM-DDTHH:MM:SS-03:00`, `id` string.
2. **Compra 202:** `buy $E1 t2@example.com 4000000000000004` → `202` e corpo com exatamente `ticketId` (string), `code` (8 chars), `status:"pending"`; listagem passa a `availableSeats` 1.
3. **Consulta:** `GET /api/partner/tickets/$T` → 200 com exatamente `ticketId, code, eventId, status, checkedIn` (`checkedIn:false`).
4. **Gateway via API (R06, R08, cross F03→F04):** `buy $E1 x@example.com 4000000000000001` → 202; em ≤ 5 s o ticket está `confirmed`. O ticket com `...0004` está `pending` aos 20 s e `declined` aos 45 s; após isso `availableSeats` volta a subir.
5. **sold_out:** com o evento esgotado → `409 {"error":"sold_out"}`.
6. **Vagas compartilhadas com a vitrine (cross F03→F04):** evento novo lotação 1; participante compra na vitrine (UI, `cardNumber=4000000000000001`) → API lista `availableSeats` 0 e `buy` → 409 sold_out. Outro evento lotação 1 esgotado pela API → `GET /` mostra `Ingressos esgotados` para ele.
7. **Ticket da vitrine pela API (R09, cross F03→F04):** obter o id do ticket da vitrine (`data-ticket-id` em `/me/tickets`) → `GET /api/partner/tickets/<id>` → 200 com o mesmo `code` e `status` coerente.
8. **401 (3 rotas):** sem header e com `X-Api-Key: errada`: `GET /events`, `POST /events/$E1/purchases` (com corpo válido e com corpo `{` inválido), `GET /tickets/$T` → `401 {"error":"unauthorized"}`.
9. **422:** `cardNumber":"123"` → `422 {"error":"invalid_request"}`; sem `buyerEmail`; `buyerEmail":"nao-email"`; corpo `{` (JSON inválido); cartão com 17 dígitos → todos 422. 422 vence 404: corpo inválido num `eventId` inexistente → 422.
10. **404 evento:** evento inexistente, rascunho → `404 {"error":"event_not_available"}` (corpo válido). (Cancelado → 404 é verificado em F08.)
11. **ticket_not_found:** `GET /api/partner/tickets/tkt_naoexiste` → `404 {"error":"ticket_not_found"}`.
12. **Concorrência (R07):** dois eventos novos (E4, E5) lotação 5, `10,00`, publicados; para cada: `seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c` → exatamente `5 202` e `25 409`. Repetir em mais 3 eventos novos (total ≥ 5 rodadas).
13. **Gates:** `npm run gates` → 0 com testes da API.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F04-AC01 | 1, 2, 3, 5 |
| F04-AC02 | 8 |
| F04-AC03 | 9, 10 |
| F04-AC04 | 1 |
| F04-AC05 | 11 |
| F04-AC06 | 12 |
| F04-X01 (F03→F04) | 4, 6 |
| F04-X02 (F03→F04) | 7 |
| (gates) | 13 |
