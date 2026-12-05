# F02 — contrato de avaliação

## Pré-requisitos
- Ambiente de F01 (`npm run up`; `.env` com portas livres se preciso). `WEB=http://localhost:${APP_PORT:-3000}`.
- Jars: `jarA` (org.a@catraca.dev), `jarB` (org.b@catraca.dev), `jarP` (participante@catraca.dev), senha `catraca123`, via `POST /login`.
- `FUT=$(date -d '+1 month' +%Y-%m-%dT20:00)`; `PAST=$(date -d 'yesterday' +%Y-%m-%dT20:00)`.
- Criar evento: `curl -s -b jarA -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST $WEB/organizer/events --data-urlencode name=E1 --data-urlencode startsAt=$FUT --data-urlencode venue=Bar --data-urlencode capacity=2 --data-urlencode price=100,00`.

## Itens verificáveis
1. **Criar válido (R01):** o comando acima → 303 com `redirect_url` `/organizer/events/evt_...`; `GET` dessa URL com `jarA` → 200 contendo `E1`, `Rascunho`, `R$ 100,00`, `id="edit-form"` e `id="publish-form"`.
2. **Data passada ao criar (R01):** mesmo POST com `startsAt=$PAST` → 422 e `A data de início precisa estar no futuro`; a lista `/organizer/events` não ganha novo evento.
3. **Validações (R01):** `capacity=0` → 422 `A lotação deve ser um número inteiro maior ou igual a 1`; `capacity=1.5` → 422 mesma mensagem; `price=0` → 422 `O preço deve ser maior que zero`; `name` vazio → 422.
4. **Data passada ao editar (R01):** `POST /organizer/events/:id` com todos os campos e `startsAt=$PAST` → 422 `A data de início precisa estar no futuro`; o evento mantém a data anterior.
5. **Publicar (R02):** `POST /organizer/events/:id/publish` com `jarA` → 303; página mostra `Publicado` e não tem mais `id="publish-form"`; publicar de novo → 409.
6. **Editar publicado (R03):** `POST /organizer/events/:id` com `capacity=3` e `price=150,00` → 303; página mostra lotação 3 e `R$ 150,00`.
7. **Página de gestão com URL própria (R04):** a URL `/organizer/events/:id` existe por evento e contém as seções de edição/publicação; dois eventos têm URLs diferentes.
8. **Isolamento lista (R13):** `GET /organizer/events` com `jarB` não contém `E1` nem o id de E1; com `jarA` contém.
9. **Isolamento URL direta (R13):** com `jarB`: `GET /organizer/events/:idE1` → 404 contendo `Evento não encontrado` e sem `E1`, sem `Bar`, sem `R$`; `POST /organizer/events/:idE1` (editar) → 404 e o evento não muda (conferir com jarA); `POST .../publish` → 404.
10. **Guards (R13, cross F01→F02):** visitante `GET /organizer/events/:idE1` → 303 `/login`; `jarP` → 403 `Acesso restrito a organizadores`, sem `E1` no corpo; `jarA` (seed) → 200.
11. **Gates:** `npm run gates` → 0, com testes de F02 listados.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F02-AC01 | 1, 3 |
| F02-AC02 | 2, 4 |
| F02-AC03 | 1, 5 |
| F02-AC04 | 1, 7 |
| F02-AC05 | 8, 9 |
| F02-AC06 | 6 |
| F02-X01 (F01→F02) | 10 |
| (gates) | 11 |
