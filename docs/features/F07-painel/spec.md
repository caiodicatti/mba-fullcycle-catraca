# F07 — Painel do evento: spec

Critérios: PRD §3 F07. R12, R05. Consome F02 (página de gestão), F03 (`getSeatStats`, `price_cents`).

## Decisões técnicas
- Implementar `getPanel(db, eventId)` em `src/panel/panel.ts` (stub de F03) e a seção `src/events/sections/panel.ts` (stub de F02).
- Uma query agregada sobre `tickets` do evento:
  - `confirmed = count(*) filter (where status='confirmed')`
  - `pending = count(*) filter (where status='pending')`
  - `checkins = count(*) filter (where status='confirmed' and checked_in_at is not null)`
  - `refunded = count(*) filter (where status='refunded')`
  - `revenue_cents = coalesce(sum(price_cents) filter (where status='confirmed'),0)`
  - `available` = `getSeatStats(...).available` (0 se cancelado).
- Marcação (PRD §2.4): `<section id="panel"><h2>Painel</h2><ul>` com `<li>Confirmados: <span id="panel-confirmed">N</span></li>`, `Pendentes` (`panel-pending`), `Check-ins` (`panel-checkins`), `Vagas disponíveis` (`panel-available`), `Receita` (`panel-revenue`, `formatBRL`, ex. `R$ 350,00`), `Estornados` (`panel-refunded`).
- Sempre calculado na hora (recarregar a página atualiza). Nada de contadores denormalizados.
- **Testes:** unitário/integrado de `getPanel` com ingressos em todos os status, preços diferentes, check-ins, evento cancelado (available 0, receita só confirmed → 0 após cascata); render com ids/rótulos; isolamento (B → 404 sem painel).
