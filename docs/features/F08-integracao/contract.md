# F08 — contrato de avaliação

## Pré-requisitos
- Clone limpo da main (em `/tmp/...`), Docker, Node LTS, curl. Nenhum container do projeto rodando antes. Porta `APP_PORT` (default 3000) livre ou `.env` ajustado.
- `WEB=API=http://localhost:${APP_PORT:-3000}`, `KEY=catraca-partner-key`.

## Itens verificáveis
1. **Subida limpa:** `npm run up` no clone → 0; `GET /health` 200.
2. **Fluxo 2–16:** `bash scripts/evaluator-flow.sh` → todos os passos `PASS`, código 0. O avaliador também confere manualmente, com curl, ao menos os passos 9, 10, 13 e 14 (painel/check-in/cancelamento com compras da API).
3. **API no painel (F04→F07):** passo 9 → Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 350,00`, Estornados 0 (2 das 3 compras confirmadas vieram da API).
4. **API no check-in (F04→F05):** passo 10/11 → C2 (API, recusado) `Ingresso não confirmado`; C3 (API, evento de B) em E1 → `Ingresso inválido para este evento`.
5. **Check-in no painel (F05→F07):** passo 10 → Check-ins 1, Confirmados 3.
6. **Cancelamento com compras da API (F04→F06):** passos 12–14 → E3 fora da vitrine e da API, compra 404 `event_not_available`, T6 `refunded` e T5 `cancelled` em ≤ 10 s, T5 continua `cancelled` após 45 s, página de gestão sem `id="edit-form"`.
7. **Check-in em cancelado (F05→F06):** C6 em E3 → `Evento cancelado`.
8. **Painel cancelado (F06→F07):** E3 → Confirmados 0, Pendentes 0, Check-ins 0, Vagas 0, Receita `R$ 0,00`, Estornados 1.
9. **Concorrência (R07):** passo 15 com ≥ 5 eventos novos → sempre `5 202` / `25 409`; painel Confirmados 5 e Vagas 0 em ≤ 10 s.
10. **Gates/down/up (F01→F08):** `npm run gates` → 0; `npm run down` → `docker ps` sem containers do projeto e `curl $WEB/health` falha; `npm run up` → 0 e login de `org.a@catraca.dev` / `participante@catraca.dev` funciona.
11. **README:** contém as seções Como rodar, Endereços, Credenciais, Mapa dos artefatos (com links dos PRs da W4), Decisões, Regras de entrega.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F08-X01 (F04→F07) | 2, 3 |
| F08-X02 (F04→F05) | 2, 4 |
| F08-X03 (F04→F06) | 2, 6 |
| F08-X04 (F05→F06) | 7 |
| F08-X05 (F06→F07) | 8 |
| F08-X06 (F05→F07) | 5 |
| F08-X07 (F01→F08) | 1, 2, 9, 10, 11 |
