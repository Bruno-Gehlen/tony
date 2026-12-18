# tony
projeto para visualização/acompanhamento de entrega das UTMs

## Ambiente local

Requisitos: Node 22, pnpm 10 (`corepack enable`) e Docker Desktop recente (Compose 2.20 ou mais novo).

São dois terminais, ambos na raiz do repositório:

```sh
pnpm install          # uma vez (e depois de cada git pull que mude dependências)

# Terminal 1: banco, Mailpit e API, já configurados
pnpm backend

# Terminal 2: o site
pnpm dev              # http://localhost:5173
```

`pnpm backend` sobe tudo em Docker e fica mostrando o log da API (Ctrl+C só fecha o log; os containers continuam rodando). Na primeira vez a API cria o banco e a **usina de demonstração** (projeto `ORIZON`) com três usuários, todos com a senha `demo-tony-1234`: `admin@demo.local`, `lider@demo.local` e `cliente@demo.local`. Nas vezes seguintes os dados continuam onde estavam.

A API recarrega sozinha quando você edita `apps/api/src`, `apps/api/drizzle` ou `packages/shared/src` (no Windows e no macOS pode levar alguns segundos). Mudou `package.json` ou o lockfile? Rode `pnpm backend` de novo, que reconstrói a imagem.

| Comando | O que faz |
| --- | --- |
| `pnpm backend` | sobe (ou atualiza) os serviços e a API e mostra o log da API |
| `pnpm backend:logs` | volta a mostrar o log da API |
| `pnpm backend:stop` | para tudo, mantendo os dados |
| `pnpm backend:reset` | para tudo e **apaga os dados** (na próxima subida a demonstração é recriada) |
| `pnpm dev` | o site (Vite em :5173; `/api` vai para a API em :3000) |
| `pnpm prod` / `pnpm prod:stop` | conferência "como em produção" (abaixo) |

Endereços:

- Site: `http://localhost:5173/entrar`
- API: `http://localhost:3000` (saúde em `/api/health`)
- Mailpit (todo e-mail enviado pelo sistema: convites, recuperação de senha): `http://localhost:8025`
- Postgres: `localhost:5439` (porta 5439 no seu PC; dentro do Docker continua 5432) (usuário, senha e banco `tony`)

A configuração da API em Docker fica em `infra/docker-compose.yml`; os serviços de apoio, em `infra/compose.servicos.yml`. O `.env.example` só é necessário para rodar a API fora do Docker (`cp .env.example .env`, `set -a; . ./.env; set +a`, `pnpm --filter @tony/api seed` e `pnpm --filter @tony/api dev`, com `pnpm backend:stop` antes e só os serviços de apoio de pé).

O snapshot diário de progresso roda às 00:05 (America/Sao_Paulo) por pg-boss, no mesmo Postgres. Depois de alterar `apps/api/src/db/schema.ts`: `pnpm --filter @tony/api drizzle-kit generate`.

**Fotos e documentos:** ficam no próprio Postgres, na tabela `stored_files` (fotos até 20 MB, documentos até 25 MB). O navegador envia e lê cada arquivo pela própria API (`/api/arquivos/...`), com links assinados que valem 10 minutos e só são gerados depois da checagem de acesso ao projeto. O backup do banco já inclui os arquivos. Defina `FILES_SECRET` (qualquer texto longo e aleatório) em produção para os links continuarem válidos depois de reiniciar a API; sem ele, a API sorteia um segredo a cada subida.

Para usar um S3 (ou MinIO) no lugar do Postgres: `STORAGE=s3` e as variáveis `S3_*` na API. O MinIO de desenvolvimento só sobe com `--profile s3` (ex.: `docker compose -f infra/docker-compose.yml --profile s3 up -d minio minio-init`); aí o navegador envia direto ao armazenamento por URL pré-assinada, e o bucket precisa liberar a origem do site no CORS e `S3_PUBLIC_ENDPOINT` apontar para o endereço que o navegador alcança.

**Relatório PDF:** a API converte o relatório em PDF com um Chromium headless (`playwright-core`), aberto na primeira geração e reaproveitado; no máximo 2 gerações ao mesmo tempo, 30 s cada. Nas imagens Docker da API o Chromium já vem instalado (`/ms-playwright`). Fora do Docker o `playwright-core` usa o Chromium do Playwright instalado na máquina (`pnpm --filter @tony/web exec playwright install chromium`, o mesmo dos testes ponta a ponta) ou o executável apontado por `CHROMIUM_PATH`.

### Conferência "como em produção"

```sh
pnpm backend:stop     # mesmas portas: pare o ambiente de desenvolvimento antes
pnpm prod             # site em http://localhost:8080
pnpm prod:stop
```

Sobe as imagens de produção da API (`apps/api/Dockerfile`) e do site (nginx, `apps/web/Dockerfile`, que serve o estático e repassa `/api` sem buffer para o SSE), com banco e arquivos próprios (não mexe nos dados do desenvolvimento). Um serviço `seed` cria a mesma demonstração na primeira subida.

### Demonstração Orizon

A demonstração é a **UTM Orizon**: 83 peças em 8 setores, com as quatro etapas de cada peça, as datas previstas e o % de fabricação vindos dos dois cronogramas da fábrica (o plano de etapas e o acompanhamento de fabricação). O 3D (`@tony/demo-model`) tem um nó por peça numerada; as peças sem forma no modelo aparecem só no modo Dados.

O seed cria o projeto `ORIZON` uma vez só e reaproveita as organizações e os usuários de demonstração que já existirem (sem mudar nome nem senha), então ele roda também em um banco que já tem a demonstração antiga (projeto `0427`), que fica como estava: os dados dele ficam, mas o holograma dele deixa de corresponder, porque o 3D agora é o da Orizon. Para ver uma demonstração coerente, troque a antiga pela nova do zero (**apaga os dados do banco e das fotos da demonstração**):

- no PC: `pnpm backend:reset` e depois `pnpm backend`;
- na VPS: `docker compose -f infra/docker-compose.prod.yml down -v` e depois `pnpm prod`.

### Web (painel)

```sh
pnpm --filter @tony/web build        # typecheck + build estático em apps/web/dist
pnpm vitest run apps/web             # testes do front (jsdom + MSW)
```

Em desenvolvimento a API usa `COOKIE_SECURE=false` (já no compose e no `.env.example`), senão o navegador não guarda o cookie de sessão em `http://localhost`.

### Tela do cliente

Com `pnpm backend` e `pnpm dev` rodando, entre com `cliente@demo.local` (senha `demo-tony-1234`) em `http://localhost:5173/entrar`. Rotas:

- `/p`: projetos que o usuário pode ver; com um só, abre direto nele (`/p/ORIZON` na demonstração).
- `/p/:codigo`: aba **Acompanhamento**, com os modos **Holograma** e **Dados**. O estado fica na URL (`?modo=dados&item=CB-01&zona=Z4&pintar=status`): recarregar, voltar e compartilhar o link mostram a mesma coisa.
- `/p/:codigo/fotos` e `/p/:codigo/documentos`: abas **Fotos** e **Documentos**. Voltar pela aba Acompanhamento reabre o mesmo modo.
- Código inexistente ou de outra organização (ex.: `/p/9999`): "Projeto não encontrado."

A tecla **D** alterna entre Holograma e Dados (fora de campos de texto). No celular (largura ≤ 760 px) a tela abre no modo Dados. Sem WebGL, a tela fica no modo Dados com um aviso. Admin e líder também abrem a tela do cliente, com o link "Painel".

Até a Fase 2, o holograma mostra a **usina de demonstração** (`@tony/demo-model`) para todo projeto, ligada aos itens pela tag; item cuja tag não existe nela aparece como "sem peça no modelo 3D". O modelo 3D real (GLB) por projeto chega na Fase 2.

#### Verificações manuais de desempenho

O ambiente de testes automáticos não tem GPU nem rede real, então estas duas conferências são feitas à mão, num notebook comum:

- **Holograma a ≥ 30 fps em 1080p com vídeo integrado:** abra `/p/ORIZON` no Chrome em tela cheia a 1920 × 1080, abra o DevTools → menu ⋮ → More tools → **Rendering** → marque **Frame Rendering Stats** e observe o contador de quadros por uns 30 s, girando e clicando nas peças. Deve ficar em 30 fps ou mais.
- **Tela do cliente interativa em < 3 s a 20 Mbps:** com o build de produção (`pnpm --filter @tony/web build` + `vite preview` ou a imagem nginx), rode o **Lighthouse** (DevTools → Lighthouse, modo Navigation) com a limitação de rede ajustada para cerca de 20 Mbps, ou use o throttling do DevTools (aba Network → perfil personalizado de 20 Mbps) e recarregue `/p/ORIZON` sem cache. O tempo até a tela ficar interativa (Time to Interactive / o holograma respondendo ao clique) deve ser menor que 3 s.

### Testes ponta a ponta do painel (Playwright)

Exigem apenas o Postgres (o do `pnpm backend` serve: papel `tony` com `CREATEDB`); não usam SMTP; o envio de foto usa o armazenamento no próprio Postgres. Os testes alteram dados, por isso rodam num banco próprio, `tony_e2e`, que é apagado, recriado, migrado e povoado com o seed de demonstração a cada execução (script `pnpm --filter @tony/api e2e:reset`, chamado pelo `webServer` da API antes de ela subir). O banco `tony` de desenvolvimento não é tocado.

```sh
pnpm --filter @tony/web exec playwright install chromium   # uma vez
docker compose -f infra/docker-compose.yml stop api        # libera a porta 3000 (pare também o `pnpm dev`)
pnpm --filter @tony/web e2e
pnpm backend                                               # depois, volta a API
# com um Chromium já instalado: PW_CHROMIUM_PATH=/caminho/do/chromium pnpm --filter @tony/web e2e
```

O Playwright sobe a API em :3000 (`DATABASE_URL` do `tony_e2e`, `COOKIE_SECURE=false`) e o Vite em :5173; portas ocupadas fazem a execução falhar de propósito. Outro banco: `E2E_DATABASE_URL` (o nome deve terminar em `_e2e`).

### Testes

Os testes da API usam um Postgres real (o banco `tony_test` é criado se não existir). Eles incluem testes que geram PDFs de verdade e precisam do Chromium do Playwright na máquina (`pnpm --filter @tony/web exec playwright install chromium`, uma vez; o mesmo dos testes ponta a ponta):

```sh
TEST_DATABASE_URL=postgres://tony:tony@localhost:5439/tony_test pnpm test
pnpm typecheck
```
