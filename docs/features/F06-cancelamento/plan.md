# F06 — plano

1. `cancelEvent` transacional + testes (cascata, worker tardio).
2. Rota + seção `cancel.ts`; ajustes na página de gestão para estado cancelado (sem edição/publicação).
3. Testes de integração: vitrine, compra, edição/publicação bloqueadas, isolamento.
4. `npm run gates` verde; commits e push frequentes.

## Progresso da implementação

- 2026-12-05: implementação iniciada (branch `feature/F06`, W4 paralela).
- 2026-12-06: passos 1–4 concluídos — `src/cancel/service.ts`, rota em `src/cancel/routes.ts`, seção `src/events/sections/cancel.ts`, testes em `tests/cancel.test.ts` (10 casos); bloqueios de edição/publicação já existiam (F02). `npm run gates` verde.
