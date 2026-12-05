# F03 — plano

1. Migration `003_tickets.sql`.
2. `gateway.ts` + testes unitários (todos os finais, faixas de atraso, scale).
3. `seats.ts`, `purchase.ts` (transação `FOR UPDATE`) + testes; `queries.ts`.
4. `worker.ts` + testes (aprovação, recusa libera vaga, não altera `cancelled`/`refunded`).
5. Implementar `assertCapacityAllowed` (R03) + teste (reduzir abaixo de ocupadas → 422; aumentar → ok).
6. Vitrine, página do evento, compra, "Meus ingressos" (substitui a `/` provisória).
7. Teste de concorrência (≥ 5 eventos novos × 30 compras) — rodar `npm run gates` 3× seguidas.
8. Stubs de F04–F07 registrados.
9. Verificação manual com `GATEWAY_DELAY_SCALE=1`: compra 0001 confirma em ≤ 5 s.
