# F03 — contrato de avaliação

## Pré-requisitos
- `npm run up` no modo padrão (**sem** `GATEWAY_DELAY_SCALE`, ou =1). `WEB=http://localhost:${APP_PORT:-3000}`.
- Jars: `jarA` (org.a@catraca.dev / catraca123), `jarP` (participante da seed). `FUT=$(date -d '+1 month' +%Y-%m-%dT20:00)`.
- Criar e publicar evento como A: `POST /organizer/events` (name, startsAt, venue, capacity, price) e `POST /organizer/events/:id/publish`.
- Novo participante: `POST /signup` com `jarN` (name, e-mail único, password).

## Itens verificáveis
1. **Rascunho fora / publicado dentro (R02, cross F02→F03):** crie E1 (lotação 2, `100,00`) sem publicar → `GET /` (sem cookie) não contém o id nem o nome de E1. Publique → `GET /` contém `data-event-id="<E1>"` com `<span class="available">2</span>`.
2. **Compra pendente → confirmada (R06, R08, R09, cross F01→F03):** com `jarN` (participante recém-cadastrado), `POST /events/<E1>/purchase` `cardNumber=4000000000000001` → 303 `/me/tickets` respondido em < 1 s (`-w %{time_total}`); `GET /me/tickets` imediatamente → linha com o nome de E1, `pendente` e um código de 8 caracteres; após ≤ 5 s → `confirmado`, mesmo código.
3. **Visitante:** `POST /events/<E1>/purchase` sem cookie → 303 `/login`; `GET /me/tickets` sem cookie → 303 `/login`.
4. **Isolamento "Meus ingressos":** com `jarP` (participante da seed), `/me/tickets` não contém o código do item 2.
5. **Pendente ocupa vaga, recusa libera (R05, R06, R08):** em E1 (1 vaga restante), com `jarP` compre com `4000000000000004` → 303; vitrine mostra `available">0` e `Ingressos esgotados` para E1 (R07); antes de 30 s, compra com `jarN` → 409 com `Ingressos esgotados`; após 45 s, `/me/tickets` (jarP) mostra `recusado` e a vitrine volta a `available">1`.
6. **Recusa rápida:** novo evento, compra com `4000000000000002` → `recusado` em ≤ 6 s; `4000000000000009` (outro final) → `recusado` em ≤ 6 s.
7. **Aprovado lento:** compra com `4000000000000003` → ainda `pendente` após 20 s e `confirmado` até 45 s.
8. **Cartão inválido (R09):** `cardNumber=123` → 422 `Número do cartão inválido` e nenhuma linha nova em `/me/tickets`; `cardNumber=400000000000000A` → 422.
9. **Lotação mínima (R03, cross F02→F03):** evento com 2 ocupadas (confirmada + pendente) → editar `capacity=1` → 422 `A lotação não pode ser menor que as vagas ocupadas`; `capacity=3` → 303 e a vitrine passa a mostrar 1 vaga.
10. **Preço por compra (R03, R12):** evento a `100,00`, 1 compra; editar preço para `150,00`; 2ª compra. Verificar via `docker compose exec db psql -U catraca -d catraca -c "select price_cents from tickets where event_id='<id>' order by created_at"` → `10000`, `15000`.
11. **Código único (R09):** `select count(*), count(distinct code) from tickets` → iguais; códigos com 8 caracteres.
12. **Concorrência (R07):** `npm run gates` → 0 e a saída lista o teste de concorrência (≥ 5 eventos × 30 compras → 5 ok / 25 sold_out). Rode `npm run gates` mais 2 vezes: sempre 0.
13. **Gates gerais:** saída de `npm run gates` com lint, typecheck e testes de F03 (gateway, worker, compra).

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F03-AC01 | 1 |
| F03-AC02 | 2 |
| F03-AC03 | 5, 6, 7 |
| F03-AC04 | 5 |
| F03-AC05 | 12 |
| F03-AC06 | 8, 11 |
| F03-AC07 | 10 |
| F03-X01 (F01→F03) | 2, 3, 4 |
| F03-X02 (F02→F03) | 1 |
| F03-X03 (F02→F03) | 9 |
| (gates) | 13 |
