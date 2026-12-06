# F05 — plano

1. `decideCheckin` + testes unitários de precedência.
2. Rota `POST /organizer/events/:id/checkin` com transação e update condicional.
3. Seção `checkin.ts` na página de gestão + `#checkin-result`.
4. Testes de integração (vitrine → gateway (scale baixo / `processDueTickets`) → check-in).
5. `npm run gates` verde; commits e push frequentes.

## Progresso da implementação

- 2026-12-05: implementação iniciada (branch `feature/F05`, PR aberto).
- 2026-12-06: `decideCheckin` + `performCheckin` (transação, lock evento → ingresso, UPDATE condicional), rota e seção `#checkin-form`/`#checkin-result`; testes `tests/checkin-decide.test.ts` e `tests/checkin.test.ts` (todas as situações, ordem, vitrine e API, isolamento, corrida). `npm run gates` verde. Decisões D50–D52.
