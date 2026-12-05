# Registro de decisões

Decisões tomadas de forma autônoma pelo orquestrador (sem humano disponível). Cada entrada: data, decisão, motivo.

| # | Data | Decisão | Motivo |
|---|------|---------|--------|
| D01 | 2026-12-05 | Stack: Node.js 22 LTS (container) + TypeScript + Fastify, páginas SSR com template strings, formulários HTML, sem SPA. | Toda a UI fica verificável por `curl` com cookie jar; um único servidor serve $WEB e $API. Avaliador só tem Node/Docker. |
| D02 | 2026-12-05 | PostgreSQL 16 em Docker Compose; driver `pg`; migrations SQL versionadas aplicadas no boot do app; seed idempotente (upsert) no boot. | Transações e `SELECT ... FOR UPDATE` resolvem R07; subir = um comando. |
| D03 | 2026-12-05 | $WEB = $API = `http://localhost:3000` (porta configurável por `APP_PORT`). Postgres do produto NÃO é publicado no host. Postgres de teste (gates) publicado em `TEST_DB_PORT` (default 55432). | Portas 5432/5433 do host já ocupadas por outros projetos; worktrees paralelas usam portas distintas. |
| D04 | 2026-12-05 | R07: compra em transação com `SELECT ... FROM events WHERE id=$1 FOR UPDATE`, contagem de pending+confirmed e INSERT na mesma transação. Edição de lotação também trava a linha do evento. | Serializa compras do mesmo evento; impossível ultrapassar a lotação. Provado por teste de 30 compras paralelas repetido em eventos novos. |
| D05 | 2026-12-05 | Gateway simulado durável: ao criar o ingresso grava `gateway_result` e `gateway_respond_at`. Worker no próprio processo (tick 200 ms) faz `UPDATE tickets SET status=... WHERE id=$1 AND status='pending'`. Faixas: rápido 2,0–4,5 s; lento 30–40 s. `GATEWAY_DELAY_SCALE` (default 1) só para testes. | Durável (sobrevive a restart), R11 garantido pela condição `status='pending'`. Faixa rápida limitada a 4,5 s + tick 200 ms para cumprir "confirmado em até 5 s" com folga, ainda dentro de 2–5 s do brief. |
| D06 | 2026-12-05 | Fuso fixo America/Sao_Paulo (-03:00): `datetime-local` do formulário é interpretado como -03:00 e a API devolve `startsAt` com offset -03:00. | Brief deixa livre; Brasil sem horário de verão. |
| D07 | 2026-12-05 | Sessões em tabela `sessions` (token aleatório em cookie `sid` httpOnly); senhas com `crypto.scrypt`. | Sem dependências nativas; sessões duráveis. |
| D08 | 2026-12-05 | Features F01–F08; W4 (F04, F05, F06, F07) em paralelo; F08 = integração final (fluxo do avaliador) para hospedar os critérios cross-feature entre features da mesma wave paralela. | Uma wave paralela não pode ter dependências internas; os critérios que cruzam F04×F05/F06/F07 ficam em F08, avaliados na main. |
| D09 | 2026-12-05 | F03 cria stubs registrados (módulos vazios) para F04–F07 e a página de gestão (F02) é composta por seções em arquivos separados. Migrations de W4 desnecessárias (colunas `checked_in_at` etc. já criadas em F03). | Reduz conflitos de merge na wave paralela. |
| D10 | 2026-12-05 | Avaliação: subagente novo, contexto vazio, recebe só AGENTS.md, contract.md e SHA; avalia em worktree destacada com portas próprias; escreve relatório que o orquestrador commita sem edição, em um único commit, na branch da feature. | Isola avaliador do implementador (self-evaluation bias). |
| D11 | 2026-12-05 | PRs mergeados com merge commit (`gh pr merge --merge`), sem squash, sem force push. | Preserva commits dos PRs como prova do paralelismo. |
