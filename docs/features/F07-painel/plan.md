# F07 — plano

1. `getPanel` + testes com dados semeados diretamente no banco de teste.
2. Seção `panel.ts` na página de gestão, `formatBRL`.
3. Teste de integração com compras pela vitrine e mudança de preço.
4. `npm run gates` verde; commits e push frequentes.

## Progresso da implementação

- 2026-12-05: implementação iniciada (branch `feature/F07`).
- 2026-12-06: `getPanel` (query agregada única) + seção `panel.ts` implementados; testes em `tests/panel.test.ts` (cada número, receita 100+100+150 = R$ 350,00 com mudança de preço via edição, estorno fora da receita, cancelado com vagas 0, isolamento B → 404, compras pela vitrine e pela API). Decisões D70–D72. `npm run gates` verde.
