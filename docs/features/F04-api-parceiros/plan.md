# F04 — plano

1. Hook de autenticação + parsers tolerantes no plugin `src/partner/routes.ts`.
2. `GET /events` com `availableSeats` e `startsAt` -03:00 (`src/views/format.ts` ou helper local `toIsoBrt`).
3. `POST /events/:id/purchases` com validação e mapeamento de erros de `createPurchase`.
4. `GET /tickets/:id`.
5. Testes de contrato, ordem de validação e concorrência (30 simultâneas, 5×202/25×409).
6. `npm run gates` verde. Commits pequenos e push frequente.

## Progresso da implementação

- 2026-12-05: implementação iniciada (branch `feature/F04`, W4 paralela).
- 2026-12-06: passos 1–4 implementados em `src/partner/routes.ts` (hook `onRequest` 401, parser tolerante `*`, error/not-found handlers JSON do escopo, mapeamento de `createPurchase`).
- 2026-12-06: passo 5 em `tests/partner.test.ts` (contrato com `toEqual`, 401 nas 3 rotas inclusive com corpo inválido, 422 em 13+ variações, 422 > 404 > 409, gateway via API, vitrine ↔ API, 5 rodadas de 30 compras simultâneas → 5×202/25×409). Smoke real (`npm run up`, porta 3104): 3 rodadas `xargs -P 30` → `5 202 / 25 409`.
- 2026-12-06: passo 6 — `npm run gates` verde (13 arquivos, 215 testes).
