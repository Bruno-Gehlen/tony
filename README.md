# tony
projeto para visualização/acompanhamento de entrega das UTMs

## Ambiente local

Requisitos: Node 22, pnpm 10 e Docker (ou um Postgres 16 local com o papel `tony`/`tony`).

```sh
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d   # Postgres, MinIO (bucket `tony`) e Mailpit
```

- Postgres: `localhost:5432` (usuário, senha e banco `tony`)
- MinIO: API em `localhost:9000`, console em `localhost:9001` (`tony` / `tony-minio-secret`)
- Mailpit: SMTP em `localhost:1025`, interface em `localhost:8025`

### API

```sh
set -a; . ./.env; set +a
pnpm --filter @tony/api seed         # migra e cria a usina de demonstração (projeto 0427) e os usuários demo
pnpm --filter @tony/api dev          # migra, garante os modelos de etapa e sobe em :3000
pnpm --filter @tony/api build        # gera apps/api/dist/server.js
```

Usuários da demonstração (senha `demo-tony-1234`): `admin@demo.local`, `lider@demo.local` e `cliente@demo.local`. O seed não roda com `NODE_ENV=production`.

O snapshot diário de progresso roda às 00:05 (America/Sao_Paulo) por pg-boss, no mesmo Postgres.

Depois de alterar `apps/api/src/db/schema.ts`: `pnpm --filter @tony/api drizzle-kit generate`.

### Web (painel)

```sh
pnpm --filter @tony/web dev          # Vite em :5173; `/api` passa pelo proxy para :3000 (suba a API antes)
pnpm --filter @tony/web build        # typecheck + build estático em apps/web/dist
pnpm vitest run apps/web             # testes do front (jsdom + MSW)
```

Imagem de produção (nginx serve o estático e repassa `/api` para o serviço `api`, sem buffer para o SSE):

```sh
docker build -f apps/web/Dockerfile .
docker compose -f infra/docker-compose.yml --profile full up --build   # painel em http://localhost:8080
```

Upload de fotos e documentos: o navegador envia direto ao MinIO por URL pré-assinada (outra origem), então o bucket precisa de CORS liberando `PUT` e `GET` a partir da origem do painel (`http://localhost:5173` em desenvolvimento, `http://localhost:8080` no perfil `full`). Ex. com o MinIO local: `mc admin config set local api cors_allow_origin="http://localhost:5173,http://localhost:8080"` e reiniciar o MinIO. Em produção, configure o CORS do bucket para a origem pública do painel.

Em desenvolvimento use `COOKIE_SECURE=false` (já no `.env.example`), senão o navegador não guarda o cookie de sessão em `http://localhost`.

### Testes ponta a ponta do painel (Playwright)

Exigem apenas o Postgres local (papel `tony` com `CREATEDB`); não usam MinIO nem SMTP e nenhum cenário envia arquivo. Os testes alteram dados, por isso rodam num banco próprio, `tony_e2e`, que é apagado, recriado, migrado e povoado com o seed de demonstração a cada execução (script `pnpm --filter @tony/api e2e:reset`, chamado pelo `webServer` da API antes de ela subir). O banco `tony` de desenvolvimento não é tocado.

```sh
pnpm --filter @tony/web exec playwright install chromium   # uma vez
pnpm --filter @tony/web e2e
# com um Chromium já instalado: PW_CHROMIUM_PATH=/caminho/do/chromium pnpm --filter @tony/web e2e
```

O Playwright sobe a API em :3000 (`DATABASE_URL` do `tony_e2e`, `COOKIE_SECURE=false`) e o Vite em :5173; portas ocupadas fazem a execução falhar de propósito. Outro banco: `E2E_DATABASE_URL` (o nome deve terminar em `_e2e`).

### Testes

Os testes da API usam um Postgres real (o banco `tony_test` é criado se não existir):

```sh
TEST_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_test pnpm test
pnpm typecheck
```
