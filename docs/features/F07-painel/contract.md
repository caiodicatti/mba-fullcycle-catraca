# F07 — contrato de avaliação

## Pré-requisitos
- `npm run up` (modo padrão). `WEB=http://localhost:${APP_PORT:-3000}`. Jars `jarA`, `jarB`, `jarP`, `jarN1`, `jarN2`, `jarN3` (participantes novos).
- `panel(){ curl -s -b jarA "$WEB/organizer/events/$1" | grep -oE 'id="panel-[a-z]+">[^<]*'; }`
- psql: `docker compose exec -T db psql -U catraca -d catraca -tAc "<sql>"`.

## Itens verificáveis
1. **Painel na gestão:** `GET /organizer/events/$E` (jarA) contém `id="panel"` e os rótulos `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`. Evento novo (lotação 3, `100,00`) → confirmed 0, pending 0, checkins 0, available 3, revenue `R$ 0,00`, refunded 0.
2. **Contagens e vagas (R05, R12, cross F03→F07):** pela vitrine: N1 compra `...0001` (confirma), N2 `...0003` (pendente lento), N3 `...0002` (recusa). Após 6 s → painel: confirmed 1, pending 1, checkins 0, available 1 (igual ao `<span class="available">` da vitrine), revenue `R$ 100,00`, refunded 0.
3. **Preço vigente (R03, R12, cross F02→F07):** editar o preço para `150,00` (lotação 3); N3 compra `...0001`; após confirmar, painel: confirmed 2, revenue `R$ 250,00`. Depois que o pendente lento for confirmado (≤ 45 s): confirmed 3, pending 0, available 0, revenue `R$ 350,00` (100 + 100 + 150, pois N2 comprou antes da mudança).
4. **Recusado fora da receita (R12):** a compra recusada do item 2 não aparece em nenhum contador nem na receita.
5. **Check-ins (R12):** marcar `checked_in_at` de um confirmado (via psql `update tickets set checked_in_at=now() where code='...'`, ou pela rota de check-in se existir) → checkins 1, confirmed inalterado.
6. **Estornados e cancelado (R12):** via psql em evento de teste: `update events set status='cancelled'` e `update tickets set status='refunded' where status='confirmed'` → painel: confirmed 0, available 0, revenue `R$ 0,00`, refunded = nº de antes. (Fluxo real de cancelamento verificado em F08.)
7. **Isolamento (R13):** `GET /organizer/events/$E` com jarB → 404, sem `id="panel"` e sem números; visitante → 303; jarP → 403.
8. **Gates:** `npm run gates` → 0 com testes de `getPanel`.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F07-AC01 | 1, 2, 3, 5, 6 |
| F07-AC02 | 4, 6 |
| F07-AC03 | 7 |
| F07-X01 (F03→F07) | 2 |
| F07-X02 (F02→F07) | 3 |
| (gates) | 8 |
