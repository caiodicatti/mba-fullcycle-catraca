# F05 — contrato de avaliação

## Pré-requisitos
- `npm run up` (modo padrão). `WEB=http://localhost:${APP_PORT:-3000}`. Jars `jarA`, `jarB` (organizadores), `jarP` (participante da seed), `jarN` (participante novo via `/signup`).
- Evento E1 de A (lotação 5) e EB de B (lotação 5), ambos publicados. Compras pela vitrine (`POST /events/:id/purchase`, `cardNumber`), códigos lidos em `/me/tickets` (`<td class="code">`).
- `checkin(){ curl -s -b $1 -X POST "$WEB/organizer/events/$2/checkin" --data-urlencode code=$3 | grep -o '<p id="checkin-result">[^<]*'; }`

## Itens verificáveis
1. **Formulário na página de gestão (R04, cross F02→F05):** `GET /organizer/events/$E1` (jarA) contém `id="checkin-form"`.
2. **Entrada liberada (R10, cross F03→F05):** `jarN` compra E1 com `4000000000000001`; após `confirmado` em `/me/tickets` (≤ 5 s), `checkin jarA $E1 $C1` → `Entrada liberada`.
3. **Já utilizado:** repetir → `Ingresso já utilizado`.
4. **Não confirmado (pendente):** `jarP` compra E1 com `4000000000000003`; imediatamente `checkin jarA $E1 $Cpend` → `Ingresso não confirmado`.
5. **Não confirmado (recusado):** compra com `4000000000000002`; após `recusado` (≤ 6 s) → `Ingresso não confirmado`.
6. **Inválido:** `checkin jarA $E1 ZZZZZZZZ` → `Ingresso inválido para este evento`.
7. **Código de outro evento/organizador (cross F02→F05):** `jarN` compra EB (de B) com `...0001` (código CB, confirmado) → `checkin jarA $E1 $CB` → `Ingresso inválido para este evento`; e um código confirmado de outro evento de A também → inválido.
8. **Isolamento (R13):** `curl -s -b jarB -o /dev/null -w '%{http_code}' -X POST $WEB/organizer/events/$E1/checkin --data-urlencode code=$C1` → 404, corpo sem o nome de E1; visitante → 303 `/login`; `jarP` → 403.
9. **Normalização:** código em minúsculas de um ingresso confirmado ainda não usado → `Entrada liberada`.
10. **Precedência evento cancelado (R10):** `npm run gates` inclui teste unitário de `decideCheckin` cobrindo: evento cancelado + código de outro evento → inválido; evento cancelado + ingresso refunded → `Evento cancelado`; confirmado + checked-in → já utilizado. (O cenário ponta a ponta com cancelamento é verificado em F08.)
11. **Gates:** `npm run gates` → 0.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F05-AC01 | 2, 3, 4, 5, 6, 10 |
| F05-AC02 | 2, 3, 9 |
| F05-AC03 | 8 |
| F05-X01 (F03→F05) | 2, 4, 5 |
| F05-X02 (F02→F05) | 1, 7 |
| (gates) | 11 |
