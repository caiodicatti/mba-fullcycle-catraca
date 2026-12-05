# F06 — contrato de avaliação

## Pré-requisitos
- `npm run up` (modo padrão). `WEB=http://localhost:${APP_PORT:-3000}`. Jars `jarA`, `jarB`, `jarP` (participante seed), `jarN` (novo participante).
- E3 de A (lotação 5, `50,00`) publicado. Compras pela vitrine, status em `/me/tickets`.
- psql: `docker compose exec -T db psql -U catraca -d catraca -tAc "<sql>"`.

## Itens verificáveis
1. **Botão na gestão (R04, cross F02→F06):** `GET /organizer/events/$E3` (jarA) contém `id="cancel-form"`. Rascunho de A não contém `id="cancel-form"` e `POST .../cancel` num rascunho → 409.
2. **Cenário de cancelamento (R11):** `jarP` compra E3 com `4000000000000003` (T5, pendente lento) e logo `jarN` com `4000000000000001` (T6). Esperar T6 `confirmado` (≤ 5 s). Antes de 30 s da compra de T5: `POST /organizer/events/$E3/cancel` (jarA) → 303.
3. **Cascata em ≤ 10 s (R11, cross F03→F06):** em ≤ 10 s após o cancelamento, `/me/tickets` de jarN mostra T6 `estornado` e de jarP mostra T5 `cancelado` (conferir também via psql: `refunded` / `cancelled`).
4. **Resposta tardia (R11):** aguardar 45 s da compra de T5 → T5 continua `cancelado` / `cancelled`.
5. **Sai da vitrine (R02, R05, cross F03→F06):** `GET /` não contém `data-event-id="$E3"`; `GET /events/$E3` → 404; `POST /events/$E3/purchase` (jarN, `...0001`) → 404 e nenhum ticket novo no banco.
6. **Sem edição (R11, cross F02→F06):** `GET /organizer/events/$E3` (jarA) → contém `Cancelado`, não contém `id="edit-form"`, `id="publish-form"` nem `id="cancel-form"`; `POST /organizer/events/$E3` com campos válidos → 409 `Evento cancelado não pode ser editado` e dados inalterados; `POST .../publish` → 409; `POST .../cancel` de novo → 409.
7. **Isolamento (R13):** E-novo de A publicado; `POST /organizer/events/$Enovo/cancel` com `jarB` → 404 e o evento continua `Publicado` para A; visitante → 303 `/login`; `jarP` → 403.
8. **Recusado intacto:** ingresso `recusado` antes do cancelamento continua `recusado` (psql `declined`).
9. **Gates:** `npm run gates` → 0 com testes de cancelamento (inclui teste de worker que processa pendente vencido depois do cancelamento sem alterar).

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F06-AC01 | 1, 6 |
| F06-AC02 | 2, 3 |
| F06-AC03 | 4, 9 |
| F06-AC04 | 7 |
| F06-X01 (F03→F06) | 3, 5, 8 |
| F06-X02 (F02→F06) | 1, 6 |
| (gates) | 9 |
