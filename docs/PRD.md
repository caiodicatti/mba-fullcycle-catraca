# PRD — Catraca MVP

Fonte da verdade do comportamento: [`docs/brief.md`](brief.md) (regras R01–R13, contrato fixo da API, fluxo do avaliador). Este PRD divide o produto em features rastreáveis, declara o que cada uma provê e consome, o grafo de dependências, as waves e os critérios de aceite (inclusive os cross-feature).

## 1. Visão

A Catraca vende ingressos para eventos pequenos. Visitantes veem a vitrine; participantes criam conta, compram e veem "Meus ingressos"; organizadores (vindos da seed) criam e operam os próprios eventos numa página de gestão com URL própria (editar, publicar, cancelar, check-in, painel); parceiros vendem pela API com chave. O pagamento passa por um gateway simulado assíncrono.

O fracasso anterior: features corretas isoladamente e erradas juntas (evento cancelado deixando entrar, estorno somado como receita, overbooking sob concorrência). Por isso, este PRD exige critérios cross-feature em cada aresta do grafo e uma feature final de integração (F08) que roda o fluxo do avaliador na main.

## 2. Glossário e convenções compartilhadas (handoff)

Estes contratos de interface são compartilhados por todas as features. Mudar qualquer um exige atualizar este PRD.

### 2.1 Status de ingresso

| Valor (API/banco) | Rótulo (UI) | Quando |
|---|---|---|
| `pending` | pendente | compra criada, aguardando gateway |
| `confirmed` | confirmado | gateway aprovou |
| `declined` | recusado | gateway recusou |
| `cancelled` | cancelado | estava pendente quando o evento foi cancelado |
| `refunded` | estornado | estava confirmado quando o evento foi cancelado |

Check-in não é status: coluna `checked_in_at` (API: `checkedIn`).

### 2.2 Status de evento

`draft` (rótulo "Rascunho") → `published` ("Publicado") → `cancelled` ("Cancelado"). "À venda" = `status = 'published'`.

### 2.3 Modelo de dados (dono entre parênteses)

- `users(id, name, email unique, password_hash, role 'participant'|'organizer', created_at)` (F01)
- `sessions(id token, user_id, created_at)` (F01)
- `events(id 'evt_*', organizer_id, name, starts_at timestamptz, venue, capacity int>=1, price_cents int>0, status, created_at, updated_at, published_at, cancelled_at)` (F02)
- `tickets(id 'tkt_*', event_id, user_id null, buyer_email, channel 'web'|'api', code unique 8 chars, status, price_cents, card_last4, gateway_result 'approved'|'declined', gateway_respond_at, checked_in_at null, created_at, updated_at)` (F03)

### 2.4 Rotas e marcação da UI (verificáveis por curl)

| Rota | Quem | Feature |
|---|---|---|
| `GET /health` → `200 {"ok":true}` | todos | F01 |
| `GET/POST /signup` (campos `name`, `email`, `password`) | visitante | F01 |
| `GET/POST /login` (campos `email`, `password`), `POST /logout` | todos | F01 |
| `GET /organizer/events` (lista), `GET /organizer/events/new`, `POST /organizer/events` | organizador | F02 |
| `GET /organizer/events/:id` (página de gestão), `POST /organizer/events/:id` (editar), `POST /organizer/events/:id/publish` | organizador dono | F02 |
| `GET /` (vitrine), `GET /events/:id`, `POST /events/:id/purchase` (campo `cardNumber`), `GET /me/tickets` | visitante/participante | F03 |
| `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id` | parceiro (X-Api-Key) | F04 |
| `POST /organizer/events/:id/checkin` (campo `code`) | organizador dono | F05 |
| `POST /organizer/events/:id/cancel` | organizador dono | F06 |
| seção `<section id="panel">` da página de gestão | organizador dono | F07 |

Campos do formulário de evento: `name`, `startsAt` (`YYYY-MM-DDTHH:MM`, fuso -03:00), `venue`, `capacity` (inteiro), `price` (reais: `100`, `100,00` ou `100.00`).

Marcação estável (para grep):
- Vitrine e página do evento: cada evento em `<li class="event" data-event-id="{id}">`; vagas em `<span class="available">N</span>`; sem vaga, o texto **`Ingressos esgotados`** no lugar do formulário de compra.
- "Meus ingressos": `<h1>Meus ingressos</h1>`; cada ingresso em `<tr class="ticket" data-ticket-id="{id}">` com `<td class="event">`, `<td class="status">{rótulo}</td>`, `<td class="code">{code}</td>`.
- Página de gestão: `<h1 class="event-name">`, `<span class="event-status">{rótulo}</span>`, formulário de edição `<form id="edit-form">`, `<form id="publish-form">`, `<form id="cancel-form">`, `<form id="checkin-form">`, resultado do check-in em `<p id="checkin-result">`, mensagens de erro em `<p class="error">`.
- Painel: `<span id="panel-confirmed">`, `panel-pending`, `panel-checkins`, `panel-available`, `panel-revenue` (formato `R$ 350,00`), `panel-refunded`, com os rótulos Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados.

### 2.5 Mensagens exatas

| Situação | Mensagem | HTTP |
|---|---|---|
| data no passado (criar/editar) | `A data de início precisa estar no futuro` | 422 |
| lotação inválida | `A lotação deve ser um número inteiro maior ou igual a 1` | 422 |
| preço inválido | `O preço deve ser maior que zero` | 422 |
| lotação < vagas ocupadas | `A lotação não pode ser menor que as vagas ocupadas` | 422 |
| editar evento cancelado | `Evento cancelado não pode ser editado` | 409 |
| sem vaga (vitrine) | `Ingressos esgotados` | 409 na tentativa |
| cartão inválido (vitrine) | `Número do cartão inválido` | 422 |
| login inválido | `E-mail ou senha inválidos` | 401 |
| e-mail já cadastrado | `E-mail já cadastrado` | 422 |
| participante na área de organizador | `Acesso restrito a organizadores` | 403 |
| evento de outro organizador / inexistente | `Evento não encontrado` (sem nenhum dado do evento) | 404 |
| check-in (R10, na ordem) | `Ingresso inválido para este evento` / `Evento cancelado` / `Ingresso não confirmado` / `Ingresso já utilizado` / `Entrada liberada` | 200 |

Visitante em rota de organizador ou de participante → `303` para `/login`.

### 2.6 Serviços de domínio compartilhados (providos por F03)

- `getSeatStats(db, eventId) → { capacity, occupied, available }` (R05; `available = 0` se cancelado).
- `createPurchase(db, { eventId, cardNumber, buyerEmail, userId?, channel }) → { ok: true, ticket } | { ok: false, error: 'invalid_card' | 'event_not_available' | 'sold_out' }` — transação com `FOR UPDATE`.
- `getTicketById`, `findTicketByCode`.

## 3. Features

### F01 — Fundação (auth, sessões, papéis, seed, harness)

- **Provides:** harness (`npm run up|down|gates`), Docker Compose, migrations, seed idempotente (organizador A, organizador B, participante), cadastro/entrada/saída de participante, sessões por cookie, helpers `requireOrganizer`/`requireParticipant`/`currentUser`, layout HTML, `GET /health`, AGENTS.md.
- **Consumes:** —
- **Critérios de aceite:**
  - **F01-AC01** Em clone limpo, `npm run up` deixa `GET $WEB/health` com 200, seed carregada, sem outro passo.
  - **F01-AC02** `npm run down` encerra tudo: nenhuma porta do produto responde, nenhum container do projeto em `docker ps`; `npm run up` de novo funciona e a seed continua válida (idempotente).
  - **F01-AC03** `npm run gates` roda lint, typecheck e testes automatizados e passa.
  - **F01-AC04** Participante cria conta (nome, e-mail, senha), entra e sai; e-mail duplicado é rejeitado com `E-mail já cadastrado`; senha errada → `E-mail ou senha inválidos`.
  - **F01-AC05** Não há cadastro de organizador pelo produto: contas de organizador A e B só vêm da seed e entram com as credenciais do README.
  - **F01-AC06** (R13) Visitante em `/organizer/events` é redirecionado para `/login`; participante recebe 403 `Acesso restrito a organizadores`.
  - **F01-AC07** O modo padrão sobe sem nenhuma chave de pagamento; `AGENTS.md` tem comandos e mapa de artefatos; `CLAUDE.md` aponta para ele.

### F02 — Eventos do organizador

- **Provides:** tabela `events`, criar/editar/publicar com validações (R01–R04), página de gestão `GET /organizer/events/:id` com seções (edição, publicação, slots para check-in, cancelamento e painel), lista do organizador, isolamento por `organizer_id` (R13), helper `loadOwnedEvent(req, id)` → 404 para não-dono.
- **Consumes:** F01 (sessão, papel organizador, layout, seed de organizadores).
- **Critérios de aceite:**
  - **F02-AC01** (R01) Criar evento com nome, data/hora, local, lotação e preço válidos funciona; lotação < 1, preço ≤ 0, campos faltando são rejeitados com a mensagem da tabela 2.5.
  - **F02-AC02** (R01) Data de início no passado (ex.: ontem) é rejeitada ao criar e ao editar com `A data de início precisa estar no futuro`.
  - **F02-AC03** (R02) Evento nasce `Rascunho`; o botão publicar o torna `Publicado`; publicar é idempotente/negado se não for rascunho.
  - **F02-AC04** (R04) Cada evento tem página de gestão em `/organizer/events/:id` com edição e publicação (e os slots de check-in, cancelamento e painel).
  - **F02-AC05** (R13) Organizador B não vê eventos de A na lista e `GET/POST /organizer/events/:idDeA` (página, editar, publicar) respondem 404 `Evento não encontrado` sem nome, números ou ingressos de A.
  - **F02-AC06** (R03) Aumentar a lotação e mudar o preço de um evento publicado é aceito.
  - **F02-X01** *(cross F01→F02)* Organizador A da seed entra com as credenciais do README e chega à lista `/organizer/events`; o participante da seed recebe 403 e o visitante é redirecionado ao login nas rotas de F02 (R13).

### F03 — Compra, gateway simulado e "Meus ingressos"

- **Provides:** tabela `tickets`; vitrine `GET /`; página `GET /events/:id`; compra `POST /events/:id/purchase`; "Meus ingressos"; serviços `getSeatStats`, `createPurchase`, `getTicketById`, `findTicketByCode`; gateway simulado durável + worker; `GATEWAY_DELAY_SCALE`; validação R03 de lotação mínima usando vagas ocupadas; stubs registrados para F04–F07.
- **Consumes:** F01 (sessão de participante), F02 (eventos publicados, página de gestão/edição).
- **Critérios de aceite:**
  - **F03-AC01** (R02) Vitrine mostra apenas eventos publicados e não cancelados, com vagas disponíveis.
  - **F03-AC02** (R06, R08, R09) Compra pela vitrine com cartão final 0001 cria ingresso `pendente`, responde sem esperar o gateway e em até 5 s fica `confirmado`; "Meus ingressos" mostra evento, status e código.
  - **F03-AC03** (R05, R06, R08) Compra pendente ocupa vaga; recusa (final 0002/0004/outros) libera a vaga; final 0003/0004 respondem entre 30 e 40 s.
  - **F03-AC04** (R07) Sem vaga, a vitrine exibe `Ingressos esgotados` no lugar do formulário e a tentativa de compra responde `Ingressos esgotados`.
  - **F03-AC05** (R07) Teste automatizado: 30 compras simultâneas num evento de lotação 5 → exatamente 5 sucessos e 25 sold_out; repetido em ≥ 5 eventos novos.
  - **F03-AC06** (R09) Cada ingresso tem código único de 8 caracteres; cartão sem 16 dígitos é rejeitado antes de criar ingresso (`Número do cartão inválido`).
  - **F03-AC07** (R03, R12) O ingresso grava `price_cents` vigente na compra; mudar o preço não altera ingressos anteriores.
  - **F03-X01** *(cross F01→F03)* Participante criado por `/signup` compra na vitrine e vê o ingresso em "Meus ingressos"; visitante que tenta comprar é levado ao login; "Meus ingressos" de um participante não mostra ingressos de outro.
  - **F03-X02** *(cross F02→F03)* Evento criado por F02 em rascunho não aparece na vitrine; depois de publicado aparece com vagas = lotação (R02).
  - **F03-X03** *(cross F02→F03)* (R03) Na edição de F02, reduzir a lotação abaixo das vagas ocupadas (pending+confirmed de F03) é rejeitado com `A lotação não pode ser menor que as vagas ocupadas`; aumentar é aceito e a vitrine reflete as novas vagas.

### F04 — API de parceiros (contrato fixo)

- **Provides:** `GET /api/partner/events`, `POST /api/partner/events/:id/purchases`, `GET /api/partner/tickets/:id`, autenticação `X-Api-Key` (`PARTNER_API_KEY`).
- **Consumes:** F03 (`createPurchase`, `getSeatStats`, `getTicketById`, gateway), F02 (eventos publicados).
- **Critérios de aceite:**
  - **F04-AC01** As três rotas seguem o contrato fixo do brief: campos, tipos, status HTTP (200/202) e códigos de erro.
  - **F04-AC02** Sem `X-Api-Key` ou com chave errada, as três rotas respondem 401 `{"error":"unauthorized"}` (inclusive com corpo inválido).
  - **F04-AC03** Ordem de validação da compra: 401 → 422 `invalid_request` (campo faltando, e-mail mal formado, cartão ≠ 16 dígitos, JSON inválido) → 404 `event_not_available` (inexistente, rascunho, cancelado) → 409 `sold_out`.
  - **F04-AC04** (R02) Listagem traz só eventos publicados e não cancelados; rascunho não aparece; `priceCents` em centavos; `availableSeats` = R05.
  - **F04-AC05** Ticket inexistente → 404 `{"error":"ticket_not_found"}`.
  - **F04-AC06** (R07) 30 compras simultâneas pela API num evento novo de lotação 5 → 5×202 e 25×409, em duas rodadas.
  - **F04-X01** *(cross F03→F04)* Compras da vitrine e da API dividem as mesmas vagas: compra na vitrine reduz `availableSeats` na API; esgotado pela API faz a vitrine exibir `Ingressos esgotados`; a compra pela API nasce `pending` e o worker de F03 a leva a `confirmed`/`declined` conforme o cartão (R06, R08).
  - **F04-X02** *(cross F03→F04)* `GET /api/partner/tickets/:id` consulta ingressos de qualquer canal, inclusive comprados na vitrine (R09).

### F05 — Check-in

- **Provides:** `POST /organizer/events/:id/checkin`, seção de check-in na página de gestão, marcação `checked_in_at`.
- **Consumes:** F02 (página de gestão, `loadOwnedEvent`), F03 (`findTicketByCode`, status dos ingressos).
- **Critérios de aceite:**
  - **F05-AC01** (R10) A primeira situação verdadeira define a mensagem, na ordem: código inexistente ou de outro evento → `Ingresso inválido para este evento`; evento cancelado → `Evento cancelado`; ingresso não confirmado → `Ingresso não confirmado`; já usado → `Ingresso já utilizado`; senão → `Entrada liberada`.
  - **F05-AC02** (R10) Check-in liberado grava o horário; segunda tentativa do mesmo código → `Ingresso já utilizado`.
  - **F05-AC03** (R13) Organizador B não faz check-in em evento de A (404 sem dados).
  - **F05-X01** *(cross F03→F05)* Ingresso comprado pela vitrine e confirmado pelo gateway → `Entrada liberada`; pendente ou recusado → `Ingresso não confirmado`.
  - **F05-X02** *(cross F02→F05)* O formulário de check-in fica na página de gestão do evento (R04) e um código válido de outro evento (inclusive de outro organizador) → `Ingresso inválido para este evento`.

### F06 — Cancelamento de evento

- **Provides:** `POST /organizer/events/:id/cancel`; transição irreversível; cascata de ingressos.
- **Consumes:** F02 (página de gestão, status do evento, bloqueio de edição), F03 (tickets, worker com `WHERE status='pending'`, vitrine).
- **Critérios de aceite:**
  - **F06-AC01** (R11) Só evento publicado pode ser cancelado; cancelado não pode ser editado (`Evento cancelado não pode ser editado`), nem republicado, nem cancelado de novo; a página de gestão não exibe o formulário de edição.
  - **F06-AC02** (R11) Em até 10 s (imediato, na mesma transação), confirmados → `refunded` e pendentes → `cancelled`.
  - **F06-AC03** (R11) Resposta do gateway que chegue depois não altera o status (pendente de cartão 0003 continua `cancelado` após 45 s).
  - **F06-AC04** (R13) Organizador B não cancela evento de A (404).
  - **F06-X01** *(cross F03→F06)* Evento cancelado sai da vitrine, `GET /events/:id` responde 404 e a compra pela vitrine é recusada; "Meus ingressos" mostra `estornado`/`cancelado` (R02, R05, R11).
  - **F06-X02** *(cross F02→F06)* O botão de cancelar fica na página de gestão (R04); após cancelar, o status exibido é `Cancelado`, sem formulário de edição nem de publicação, e POST de edição/publicação é recusado.

### F07 — Painel do evento

- **Provides:** seção `#panel` da página de gestão; função `getPanel(db, eventId)`.
- **Consumes:** F02 (página de gestão), F03 (`getSeatStats`, tickets com `price_cents`).
- **Critérios de aceite:**
  - **F07-AC01** (R12) Confirmados = confirmed (inclusive com check-in); Pendentes = pending; Check-ins = confirmed com `checked_in_at`; Vagas disponíveis = R05 (0 se cancelado); Receita = soma de `price_cents` dos confirmed, formato `R$ 1.234,56`; Estornados = refunded.
  - **F07-AC02** (R12) Estornados, cancelados e recusados não entram na receita.
  - **F07-AC03** (R13) Organizador B não vê o painel de evento de A.
  - **F07-X01** *(cross F03→F07)* Após compras pela vitrine (confirmada, recusada, pendente), o painel bate com o estado dos ingressos e com as vagas da vitrine (R05).
  - **F07-X02** *(cross F02→F07)* (R03, R12) Mudar o preço pela edição de F02 vale só para compras posteriores: 1 compra a R$ 100,00 + 1 a R$ 150,00 → Receita `R$ 250,00`.

### F08 — Integração final (fluxo do avaliador)

- **Provides:** `scripts/evaluator-flow.sh` (passos 1–17 via curl), README final, verificação em clone limpo.
- **Consumes:** F01–F07 (todas).
- **Critérios de aceite:**
  - **F08-X01** *(cross F04→F07)* Compras pela API contam no painel exatamente como as da vitrine (passo 9: Confirmados 3, Receita R$ 350,00) (R12).
  - **F08-X02** *(cross F04→F05)* Código de ingresso comprado pela API funciona no check-in: C2 (API, recusado) → `Ingresso não confirmado`; C3 (API, outro evento) → `Ingresso inválido para este evento` (R10).
  - **F08-X03** *(cross F04→F06)* Cancelamento afeta compras da API: T6 → `refunded`, T5 → `cancelled` em até 10 s e continua após 45 s; evento cancelado some da API e compra responde 404 `event_not_available` (R11).
  - **F08-X04** *(cross F05→F06)* Em evento cancelado, check-in de ingresso válido → `Evento cancelado` (R10, R11).
  - **F08-X05** *(cross F06→F07)* Painel de evento cancelado: Confirmados 0, Pendentes 0, Vagas 0, Receita R$ 0,00, Estornados = nº de confirmados antes do cancelamento (R05, R12).
  - **F08-X06** *(cross F05→F07)* Após check-in liberado, painel mostra Check-ins 1 e Confirmados inalterado (R12).
  - **F08-X07** *(cross F01→F08)* De um clone limpo da main: `npm run up`, fluxo 1–17 passa (incluindo rajada R07 ≥ 5 vezes em eventos novos), `npm run gates` passa, `npm run down` não deixa portas/containers, nova subida mantém a seed (R01–R13).

## 4. Grafo de dependências

```mermaid
graph LR
  F01[F01 Fundação] --> F02[F02 Eventos]
  F01 --> F03[F03 Compra/Gateway]
  F02 --> F03
  F03 --> F04[F04 API parceiros]
  F03 --> F05[F05 Check-in]
  F03 --> F06[F06 Cancelamento]
  F03 --> F07[F07 Painel]
  F02 --> F05
  F02 --> F06
  F02 --> F07
  F04 --> F08[F08 Integração final]
  F05 --> F08
  F06 --> F08
  F07 --> F08
  F01 --> F08
```

Arestas e critérios cross-feature que as comprovam:

| Aresta | Critério(s) | Contrato que cobre |
|---|---|---|
| F01→F02 | F02-X01 | F02 |
| F01→F03 | F03-X01 | F03 |
| F02→F03 | F03-X02, F03-X03 | F03 |
| F03→F04 | F04-X01, F04-X02 | F04 |
| F03→F05 | F05-X01 | F05 |
| F02→F05 | F05-X02 | F05 |
| F03→F06 | F06-X01 | F06 |
| F02→F06 | F06-X02 | F06 |
| F03→F07 | F07-X01 | F07 |
| F02→F07 | F07-X02 | F07 |
| F04→F08 | F08-X01, F08-X02, F08-X03 | F08 |
| F05→F08 | F08-X02, F08-X04, F08-X06 | F08 |
| F06→F08 | F08-X03, F08-X04, F08-X05 | F08 |
| F07→F08 | F08-X01, F08-X05, F08-X06 | F08 |
| F01→F08 | F08-X07 | F08 |

## 5. Waves

| Wave | Features | Modo |
|---|---|---|
| W1 | F01 | sequencial |
| W2 | F02 | sequencial |
| W3 | F03 | sequencial |
| **W4** | **F04, F05, F06, F07** | **paralelo** (4 worktrees, 4 branches, 4 PRs abertos ao mesmo tempo) |
| W5 | F08 | sequencial, na main |

Nenhuma feature de W4 depende de outra de W4; os cruzamentos entre elas ficam em F08.

## 6. Rastreabilidade R01–R13

| Regra | Critérios |
|---|---|
| R01 | F02-AC01, F02-AC02, F08-X07 |
| R02 | F02-AC03, F03-AC01, F03-X02, F04-AC04, F06-X01 |
| R03 | F02-AC06, F03-AC07, F03-X03, F07-X02 |
| R04 | F02-AC04, F05-X02, F06-X02 |
| R05 | F03-AC03, F06-X01, F07-AC01, F07-X01, F08-X05 |
| R06 | F03-AC02, F03-AC03, F04-X01 |
| R07 | F03-AC04, F03-AC05, F04-AC06 |
| R08 | F03-AC02, F03-AC03, F04-X01 |
| R09 | F03-AC02, F03-AC06, F04-X02 |
| R10 | F05-AC01, F05-AC02, F08-X02, F08-X04 |
| R11 | F06-AC01, F06-AC02, F06-AC03, F06-X01, F08-X03, F08-X04 |
| R12 | F03-AC07, F07-AC01, F07-AC02, F07-X02, F08-X01, F08-X05, F08-X06 |
| R13 | F01-AC06, F02-AC05, F02-X01, F05-AC03, F06-AC04, F07-AC03 |

## 7. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual (nenhum critério avalia design).
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real (recarregar a página basta).
- Fusos horários múltiplos (fuso fixo -03:00, ver D06).
- Recuperação de senha, edição de perfil, paginação, busca.
- Despublicar evento (só rascunho → publicado → cancelado).
