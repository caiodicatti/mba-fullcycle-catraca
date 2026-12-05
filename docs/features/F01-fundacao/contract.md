# F01 — contrato de avaliação

## Pré-requisitos
- Docker, Node.js LTS, git, curl. Checkout do SHA avaliado numa pasta própria.
- Se a porta 3000 estiver ocupada, crie `.env` a partir de `.env.example` com `APP_PORT`, `TEST_DB_PORT` e `COMPOSE_PROJECT_NAME` livres/únicos.
- `WEB=http://localhost:${APP_PORT:-3000}`.
- Login com cookie jar: `curl -s -c jar -b jar -o /dev/null -w '%{http_code} %{redirect_url}\n' -X POST "$WEB/login" --data-urlencode email=... --data-urlencode password=...`.

## Itens verificáveis
1. **Subida limpa:** em pasta sem `node_modules` e sem containers do projeto, `npm run up` retorna código 0 e `curl -s $WEB/health` → `{"ok":true}`.
2. **Seed:** login de `org.a@catraca.dev`/`catraca123` → 303 para `/organizer/events`; `org.b@catraca.dev`/`catraca123` → 303 `/organizer/events`; `participante@catraca.dev`/`catraca123` → 303 `/`.
3. **Down:** `npm run down` → `docker ps` não lista containers do projeto (`COMPOSE_PROJECT_NAME`) e `curl $WEB/health` falha (conexão recusada).
4. **Re-up idempotente:** `npm run up` de novo retorna 0 sem erro de seed (logs do app sem erro de chave duplicada); item 2 continua passando.
5. **Gates:** `npm run gates` retorna 0 e a saída mostra lint, typecheck e testes vitest executados (> 0 testes).
6. **Signup:** `POST /signup` (name, email novo, password `segredo123`) → 303 `/`; `GET /` com o jar mostra `Olá, {nome}`.
7. **Duplicado:** repetir o signup com o mesmo e-mail → 422 e corpo contém `E-mail já cadastrado`.
8. **Login inválido:** senha errada → 401 e `E-mail ou senha inválidos`.
9. **Logout:** `POST /logout` com o jar → 303; `GET /` não mostra mais `Olá,`.
10. **Sem cadastro de organizador:** não existe rota/campo para escolher papel: `POST /signup` com `role=organizer` cria participante (login → 303 `/`, e `/organizer/events` → 403).
11. **Guards (R13):** visitante `GET /organizer/events` → 303 para `/login`; participante da seed → 403 e corpo `Acesso restrito a organizadores`; organizador A → 200.
12. **Sem chave de pagamento:** `.env.example`/compose não exigem nenhuma chave de gateway; `grep -ri "gateway" .env.example` mostra só `GATEWAY_DELAY_SCALE`.
13. **AGENTS.md/CLAUDE.md:** `AGENTS.md` contém os comandos `npm run up`, `npm run down`, `npm run gates` e o mapa de artefatos; `cat CLAUDE.md` → `Leia e siga AGENTS.md`.
14. **Scripts LF:** `file scripts/*.sh` não mostra CRLF; `.gitattributes` contém `*.sh text eol=lf`.

## Mapeamento critério → itens
| Critério | Itens |
|---|---|
| F01-AC01 | 1, 2 |
| F01-AC02 | 3, 4 |
| F01-AC03 | 5 |
| F01-AC04 | 6, 7, 8, 9 |
| F01-AC05 | 2, 10 |
| F01-AC06 | 11 |
| F01-AC07 | 12, 13, 14 |
