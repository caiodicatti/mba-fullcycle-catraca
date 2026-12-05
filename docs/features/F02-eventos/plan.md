# F02 — plano

1. Migration `002_events.sql`.
2. `src/views/format.ts` (`formatBRL`, `formatDateTimeBR`, `toDatetimeLocal`), `src/events/validate.ts` + testes unitários (preço, data passada, lotação).
3. `src/events/repo.ts`, `capacity.ts` (hook), `loadOwnedEvent`.
4. Rotas: lista, novo, criar, gestão, editar, publicar. Substituir o placeholder de F01.
5. `manage-page.ts` com seções em arquivos separados e stubs `checkin.ts`, `cancel.ts`, `panel.ts`.
6. Testes de integração (app.inject + Postgres de teste): criação válida/ inválida, data passada em criar/editar, publicar, isolamento A×B (lista, GET, POST editar, POST publicar → 404 sem nome), guards participante/visitante.
7. `npm run gates` verde; atualizar AGENTS.md se necessário.
