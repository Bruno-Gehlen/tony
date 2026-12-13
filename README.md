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
pnpm --filter @tony/api dev          # migra, garante os modelos de etapa e sobe em :3000
pnpm --filter @tony/api build        # gera apps/api/dist/server.js
```

Depois de alterar `apps/api/src/db/schema.ts`: `pnpm --filter @tony/api drizzle-kit generate`.

### Testes

Os testes da API usam um Postgres real (o banco `tony_test` é criado se não existir):

```sh
TEST_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_test pnpm test
pnpm typecheck
```
