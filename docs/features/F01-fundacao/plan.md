# F01 — plano

1. Esqueleto Node/TS: `package.json`, `tsconfig.json`, eslint (flat config, typescript-eslint), vitest config, `.env.example`.
2. `src/config.ts`, `src/db.ts`, `src/migrate.ts`, `migrations/001_users_sessions.sql`.
3. `src/seed.ts` (upsert), chamado no boot.
4. Auth: password (scrypt), sessões, guards, rotas `/signup`, `/login`, `/logout`; layout; `/health`; página `/` provisória (vitrine vazia "Eventos" — F03 substitui).
5. Placeholder `/organizer/events` protegido por `requireOrganizer` (F02 substitui) para provar o guard.
6. Dockerfile multi-stage + `docker-compose.yml` + `docker-compose.test.yml`.
7. `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh` (+ npm scripts).
8. Testes: hash de senha; signup/login/logout; duplicado; login inválido; guards; seed idempotente (rodar 2x).
9. AGENTS.md atualizado (comandos reais), `npm run gates` verde, `npm run up/down/up` testado manualmente.
