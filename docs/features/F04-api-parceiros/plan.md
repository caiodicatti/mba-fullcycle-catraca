# F04 — plano

1. Hook de autenticação + parsers tolerantes no plugin `src/partner/routes.ts`.
2. `GET /events` com `availableSeats` e `startsAt` -03:00 (`src/views/format.ts` ou helper local `toIsoBrt`).
3. `POST /events/:id/purchases` com validação e mapeamento de erros de `createPurchase`.
4. `GET /tickets/:id`.
5. Testes de contrato, ordem de validação e concorrência (30 simultâneas, 5×202/25×409).
6. `npm run gates` verde. Commits pequenos e push frequente.

## Progresso da implementação

- 2026-12-05: implementação iniciada (branch `feature/F04`, W4 paralela).
