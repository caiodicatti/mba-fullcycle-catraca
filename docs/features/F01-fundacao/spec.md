# F01 — Fundação: spec

Critérios: PRD §3 F01 (F01-AC01..AC07). Convenções compartilhadas: PRD §2.

## Decisões técnicas
- **Runtime:** Node.js 22 LTS em container (`node:22-alpine`), TypeScript (ESM, `tsc` para `dist/`), Fastify 5, `@fastify/formbody`, `@fastify/cookie`, `pg`.
- **Estrutura:**
  - `src/server.ts` (boot: migrations → seed → worker(s) → listen), `src/app.ts` (`buildApp(deps)` registra plugins; usado nos testes com `app.inject`).
  - `src/db.ts` (Pool; `withTx(fn)`), `src/migrate.ts` (aplica `migrations/*.sql` em ordem, tabela `schema_migrations`, protegido por `pg_advisory_lock`), `src/seed.ts` (upsert por e-mail).
  - `src/auth/` (rotas signup/login/logout; `password.ts` com `crypto.scrypt`; `session.ts` com `currentUser`, `requireParticipant`, `requireOrganizer`).
  - `src/views/layout.ts` (`layout(title, body, user)`, `escapeHtml`), `src/config.ts` (env).
- **Sessões:** tabela `sessions(id text pk, user_id, created_at)`; cookie `sid` (httpOnly, sameSite=lax, path=/). Logout apaga a linha e o cookie.
- **Papéis:** `users.role in ('participant','organizer')`. Signup cria sempre `participant`. Não existe rota de cadastro de organizador.
- **Guards:** `requireOrganizer` → visitante: 303 `/login`; participante: 403 `Acesso restrito a organizadores`. `requireParticipant` → visitante: 303 `/login`; organizador: 403 `Acesso restrito a participantes`.
- **Seed (idempotente, upsert por e-mail):**
  - Organizador A: `Organizadora A` / `org.a@catraca.dev` / `catraca123`
  - Organizador B: `Organizador B` / `org.b@catraca.dev` / `catraca123`
  - Participante: `Participante Seed` / `participante@catraca.dev` / `catraca123`
  - Chave de parceiro: env `PARTNER_API_KEY`, default `catraca-partner-key`.
- **Login:** organizador → 303 `/organizer/events`; participante → 303 `/`. Inválido → 401 `E-mail ou senha inválidos`. Signup inválido (campo vazio, e-mail mal formado, senha < 6) → 422; duplicado → 422 `E-mail já cadastrado`; sucesso → loga e 303 `/`.
- **Header do layout:** logado mostra `Olá, {nome}` e botão de sair (`POST /logout`); visitante vê links Entrar/Criar conta.
- **Banco:** usuário `catraca`, senha `catraca`, database `catraca` (env `POSTGRES_*` com esses defaults); `DATABASE_URL` montada no compose.
- **Harness:**
  - `docker-compose.yml`: `db` (postgres:16-alpine, sem porta publicada, healthcheck `pg_isready`, volume nomeado), `app` (build do Dockerfile multi-stage, porta `${APP_PORT:-3000}:3000`, `depends_on: db healthy`, healthcheck `GET /health`). Nome do projeto via `COMPOSE_PROJECT_NAME` (default `catraca`).
  - `docker-compose.test.yml`: `db-test` publicado em `${TEST_DB_PORT:-55432}`, tmpfs, projeto `${COMPOSE_PROJECT_NAME:-catraca}-test`.
  - `scripts/up.sh`: carrega `.env` se existir; `docker compose up -d --build --wait`; espera `GET /health` = 200 (timeout 180 s); imprime $WEB/$API.
  - `scripts/down.sh`: `docker compose down --remove-orphans` (+ derruba o stack de teste se existir). Volume do banco é mantido (seed precisa ser idempotente). `npm run down -- -v` não é necessário.
  - `scripts/gates.sh`: `npm ci` se faltar `node_modules`; `npm run lint` (eslint) ; `npm run typecheck` (`tsc --noEmit`); sobe `db-test`, roda `vitest run` com `DATABASE_URL` de teste e `GATEWAY_DELAY_SCALE=0.01`; derruba `db-test` sempre (trap).
  - `package.json` scripts: `up`, `down`, `gates`, `lint`, `typecheck`, `test`, `build`, `dev`.
  - `.env.example` com `COMPOSE_PROJECT_NAME`, `APP_PORT`, `TEST_DB_PORT`, `PARTNER_API_KEY`, `GATEWAY_DELAY_SCALE`.
- **Testes:** vitest, `tests/helpers.ts` cria app contra o Postgres de teste (cada arquivo de teste usa schema limpo via `TRUNCATE` e roda migrations/seed). `fileParallelism: false`.
