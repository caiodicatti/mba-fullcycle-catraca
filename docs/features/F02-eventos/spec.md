# F02 — Eventos do organizador: spec

Critérios: PRD §3 F02. Convenções: PRD §2 (rotas, marcação, mensagens exatas).

## Decisões técnicas
- **Migration** `migrations/002_events.sql`: tabela `events` (PRD §2.3), `status text check in ('draft','published','cancelled') default 'draft'`, `capacity int check >= 1`, `price_cents int check > 0`, índice por `organizer_id`.
- **IDs:** `evt_` + 10 caracteres base36 aleatórios (`crypto.randomBytes`).
- **Módulo** `src/events/`:
  - `repo.ts`: `createEvent`, `updateEvent`, `publishEvent`, `listByOrganizer`, `getEventById`.
  - `validate.ts`: `parseEventForm(body, now)` → `{ ok, value } | { ok:false, errors[] }`. Preço aceita `100`, `100,00`, `100.00`, `1.234,56` → centavos inteiros. `startsAt` `YYYY-MM-DDTHH:MM` (ou com segundos) interpretado em -03:00; precisa ser > agora (criar e editar).
  - `routes.ts`: rotas `/organizer/events*` (PRD §2.4), todas com `requireOrganizer`.
  - `loadOwnedEvent(req, id)`: busca `WHERE id=$1 AND organizer_id=$2`; se não achar → 404 com página `Evento não encontrado` (mesma resposta para inexistente e de outro organizador; nada do evento no corpo).
  - `manage-page.ts`: `renderManagePage({ event, user, message?, errors?, checkinResult? })` compõe seções de arquivos separados em `src/events/sections/`: `info.ts`, `edit.ts`, `publish.ts`, e **stubs** `checkin.ts`, `cancel.ts`, `panel.ts` que retornam `''` (preenchidos por F05/F06/F07). Cada seção recebe `ctx` (`{ event, db, ... }`) e pode ser assíncrona.
- **Regras:**
  - Criar: valida tudo; nasce `draft`; 303 → `/organizer/events/:id`. Erro → 422 re-renderizando o formulário com `<p class="error">mensagem</p>`.
  - Editar (`POST /organizer/events/:id`): permitido em `draft` e `published`; em `cancelled` → 409 `Evento cancelado não pode ser editado`. Mesmas validações de criação (data futura). A verificação de lotação mínima vs vagas ocupadas (R03) é um hook `assertCapacityAllowed(tx, eventId, newCapacity)` em `src/events/capacity.ts`; em F02 só valida `>= 1` (ainda não há ingressos); F03 implementa a contagem com `FOR UPDATE`. A edição roda em transação que faz `SELECT ... FOR UPDATE` no evento.
  - Publicar (`POST /organizer/events/:id/publish`): só `draft` → `published` (senão 409 `Somente rascunhos podem ser publicados`). 303 → página de gestão.
  - Página de gestão mostra nome, status (`Rascunho`/`Publicado`/`Cancelado`), data, local, lotação, preço `R$ 100,00`; `#edit-form` (exceto cancelado) pré-preenchido; `#publish-form` só em rascunho.
  - Lista `/organizer/events`: só eventos do organizador logado, link para cada página de gestão, botão "Novo evento".
- **Formatação:** `formatBRL(cents)` → `R$ 1.234,56` em `src/views/format.ts` (compartilhado).
