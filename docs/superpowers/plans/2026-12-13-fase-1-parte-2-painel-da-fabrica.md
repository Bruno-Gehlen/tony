# Fase 1 · Parte 2: Painel da fábrica (plano de implementação)

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`) para acompanhamento.

**Objetivo:** entregar o front-end `apps/web` com login e o painel da fábrica completo, para que o administrador monte um projeto e o líder de montagem atualize o progresso em segundos, no desktop ou no celular, com cada mudança salva e propagada na hora.

**Arquitetura:**
- **SPA React** em `apps/web` (Vite). Fala só com a API da Parte 1, na mesma origem: em desenvolvimento pelo proxy do Vite (`/api` → `http://localhost:3000`); em produção por um nginx que serve o estático e repassa `/api`. A API não tem CORS e continua sem ter.
- **Estado do servidor** em TanStack Query. Todas as chaves de um projeto ficam sob `['project', projectId, …]`, e o tempo real (SSE) só invalida chaves: nunca escreve dados no cache.
- **Salvamento na hora** por um único hook, `useAutosave`, usado na gaveta do item, nos marcos e nas pendências. Desfazer e histórico usam as rotas `/api/events/:id/{undo,restore}` da Parte 1.
- **Telas de login** (`/entrar` e afins) servem os três papéis. O cliente, por enquanto, cai numa página provisória; a tela dele é a Parte 3.

**Stack:** React 19, React Router 8 (modo biblioteca, `createBrowserRouter`), Vite 8 com @vitejs/plugin-react 6, TanStack Query 5, React Hook Form 7 com @hookform/resolvers 7 e os schemas Zod de `@tony/shared`, CSS Modules. Testes: Vitest 5 (jsdom 31), Testing Library (react 16, user-event 14, jest-dom 8), MSW 3; ponta a ponta com @playwright/test.

**Spec:** `docs/superpowers/specs/2026-12-13-plataforma-utm-design.md`, em especial §2 (papéis e divisão líder × admin), §6.4 (painel), §6.5 (mudanças na hora), §6.6 (sistema visual) e §8 (rotas). O esboço de referência é `docs/superpowers/specs/2026-12-13-plataforma-utm/esboco-03-painel-fabrica.html`, **sem** o fluxo de rascunho/publicar, que foi descartado (§6.5).

**API:** a da Parte 1, já no `main`. Os tipos de entrada e saída estão em `packages/shared/src/api/*.ts` e são importados de `@tony/shared`; o front não redeclara nenhum.

**Fora desta parte:**
- **Parte 3:** tela do cliente (`/p/:codigo`, holograma, modo Dados, Fotos, Documentos) e o pacote `demo-model`.
- **Fase 2:** aba Modelo 3D e página Modelos 3D (aqui só um aviso).
- **Fase 3:** Modelos de projeto (aqui só um aviso), e-mail diário, PDF.

## Restrições globais

- Tudo de `## Restrições globais` da Parte 1 continua valendo (pt-BR, fuso `America/Sao_Paulo`, nenhum identificador de modelo de IA em código, commits ou documentos).
- Toda requisição que altera dados leva `X-Requested-With: tony` e `credentials: 'same-origin'`. **Exceção:** o `PUT` direto para a URL pré-assinada do storage não leva esse cabeçalho nem cookies, só os `headers` devolvidos pela API.
- Datas exibidas em `dd/mm/aaaa` com `formatBR` de `@tony/shared`; no campo, `<input type="date">` com valor `AAAA-MM-DD`. "Hoje" sempre por `todayInSaoPaulo()`.
- Percentual exibido com `displayPercent` de `@tony/shared` (`null` → `"—"`, 54,5 → `"55%"`). O front nunca recalcula % de item, zona ou projeto: usa o que a API devolve.
- Rótulos de situação, estado visual e status do projeto vêm de `SITUATION_LABEL`, `VISUAL_LABEL` e `PROJECT_STATUS_LABEL`. Situação sempre com ícone + rótulo, nunca só cor.
- Tokens de cor e tipografia exatamente os de §6.6 da spec, em `apps/web/src/styles/tokens.css`. Só tema escuro.
- Celular = largura ≤ 760 px: sem barra lateral, tabelas viram cartões, gaveta em tela cheia, toda área de toque ≥ 44 px.
- Autosave: controle deslizante e texto salvam após **800 ms** sem mexer; checkbox, data, foto e seleção salvam no ato. Aviso "Salvo · Desfazer" por **10 s**.
- Controle deslizante de % em passos de 5, mas o campo numérico ao lado aceita qualquer inteiro 0–100.
- Nota interna sempre com borda âmbar (`--warn`, `#fbb315`) e o rótulo "Nota interna · o cliente não vê".
- O % nunca é chamado de "medição" em nenhum texto.
- Mensagens de erro da API (`error.message` e `error.fields`) são mostradas como vêm; o front não inventa textos para erros que a API já explica.

## Foco da revisão

Cinco situações que a spec implica, que os testes "naturais" não cobrem e que mais podem atingir uma pessoa real. Cada uma tem teste na tarefa dona do código.

1. **O próprio eco do tempo real atropelando a digitação.** O líder arrasta o % de 60 para 75; antes de soltar, o SSE da mudança anterior chega e a gaveta recarrega. O valor na tela não pode pular de volta para o do servidor enquanto há edição pendente naquele campo. (Tarefas 6 e 7)
2. **Sinal ruim na obra.** O salvamento falha por rede: o valor continua na tela, o indicador diz "Não salvo · Tentar de novo" e tentar de novo reenvia o mesmo PATCH (idempotente na API). Fechar a gaveta com edição pendente salva antes de fechar. (Tarefa 7)
3. **Desfazer que a API recusa.** Desfazer depois que outra pessoa mudou o mesmo campo (409 `conflict`) ou depois de 60 s (409 `undo_expired`) mostra a mensagem da API e não altera a tela por conta própria. (Tarefa 7)
4. **Líder chegando por link a uma área que não é dele.** URL de aba de admin (`/admin/projetos/:id/planejamento`), de outro projeto, ou de `/admin/usuarios`: a aba não aparece no menu e a URL mostra "Você não tem acesso a esta área." (403) ou "Projeto não encontrado." (404), nunca uma tela quebrada ou vazia. (Tarefas 3 e 4)
5. **Planejamento salvo pela metade.** Pesos de etapa que não somam 100, ou início depois do fim: o botão salvar fica bloqueado e a célula/linha com problema é marcada com a tag do item. Sair da aba com alterações não salvas pede confirmação. (Tarefa 9)

---

## Estrutura de arquivos

```
apps/web/
  package.json, tsconfig.json, vite.config.ts, vitest.config.ts, index.html
  Dockerfile, nginx.conf                      estático + repasse de /api (e SSE sem buffer)
  src/main.tsx                                QueryClient + RouterProvider
  src/router.tsx                              árvore de rotas (§8 da spec)
  src/styles/tokens.css | base.css            tokens de §6.6, reset, tipografia
  src/lib/api.ts                              api(), ApiError, uploadToStorage()
  src/lib/query-keys.ts                       qk.* (todas as chaves)
  src/lib/format.ts                           fmtDeviation, fmtRelative, fmtBytes
  src/lib/autosave.ts                         useAutosave
  src/lib/realtime.ts                         useProjectStream, invalidationFor
  src/lib/use-media.ts                        useIsMobile (≤ 760 px)
  src/auth/session.tsx                        useMe, useLogin, useLogout, RequireRole
  src/auth/pages/{Login,ForgotPassword,SetPassword}.tsx
  src/ui/                                     Button, Field, Dialog, Drawer, Toast (+ ToastProvider), Tabs, Badge, SituationBadge, EmptyState, ConfirmDialog, SaveIndicator
  src/admin/AdminLayout.tsx                   barra lateral / barra do celular
  src/admin/projects/{ProjectsPage,ProjectForm,ProjectLayout}.tsx
  src/admin/items/{ItemsTab,ItemsTable,ItemCards,StructureDialogs}.tsx
  src/admin/items/drawer/{ItemDrawer,StagesSection,TasksSection,PhotosSection,NotesSection,HistorySection}.tsx
  src/admin/planning/{PlanningTab,PlanningGrid,ZoneFillDialog,ImportDialog,BaselineSection}.tsx
  src/admin/planning/planning-model.ts        funções puras da grade
  src/admin/milestones/MilestonesTab.tsx
  src/admin/pendings/PendingsTab.tsx
  src/admin/documents/DocumentsTab.tsx
  src/admin/access/AccessTab.tsx
  src/admin/orgs/OrgsPage.tsx
  src/admin/users/{UsersPage,UserForm}.tsx
  src/admin/Placeholder.tsx                   Modelo 3D (Fase 2) e Modelos de projeto (Fase 3)
  src/client/ClientPlaceholder.tsx            destino provisório do papel client
  test/setup.ts | msw.ts | render.tsx | fixtures.ts
  src/**/*.test.tsx                           testes ao lado do código
  e2e/playwright.config.ts | panel.spec.ts
apps/api/src/routes/admin.ts                  (Tarefa 1) detalhe do projeto com líderes e acesso
packages/shared/src/api/admin.ts              (Tarefa 1) ProjectDetailResponse ampliado
```

Componentes de `src/ui/` não conhecem a API. Cada aba busca seus dados com TanStack Query e as chaves de `qk`.

---

### Task 1: Detalhe do projeto com líderes e organizações com acesso

A aba **Acesso do cliente** precisa saber quem já está ligado ao projeto, e a API de hoje só grava (`PUT …/leaders`, `PUT …/access`).

**Arquivos:**
- Modificar: `packages/shared/src/api/admin.ts`, `apps/api/src/routes/admin.ts`
- Testar: `apps/api/test/admin.test.ts` (acrescentar casos)

**Interfaces:**
- Produz: `ProjectDetailResponse = { project: ProjectOut; zones: ZoneOut[]; leaders: { id: string; name: string; email: string }[]; accessOrgs: { id: string; name: string }[] }`, em `GET /api/projects/:projectId`. Ordenados por nome. Para o papel `client`, `leaders` traz só `{ id, name, email }` dos líderes (é informação de contato) e `accessOrgs` traz **apenas a própria organização**: um cliente não descobre quais outras organizações veem o projeto.

- [ ] **Passo 1: testes que falham.**

```ts
it('detalhe do projeto lista líderes e organizações com acesso', ...)
// admin PUT leaders [leaderA], PUT access [orgA, orgB]; GET → leaders.map(l=>l.id) == [leaderA.id]; accessOrgs ids == [orgA, orgB] (por nome)
it('cliente só vê a própria organização em accessOrgs', ...)
// clientA GET → accessOrgs == [{ id: orgA.id, name }]
it('projeto sem líderes e sem acesso devolve listas vazias', ...)
```

- [ ] **Passo 2:** `pnpm vitest run apps/api/test/admin.test.ts` → falha (campos ausentes).
- [ ] **Passo 3:** ampliar o schema e a rota; duas consultas a mais (`project_leaders ⋈ users`, `project_access ⋈ organizations`).
- [ ] **Passo 4:** `pnpm vitest run apps/api/test/admin.test.ts` e `pnpm typecheck` passam.
- [ ] **Passo 5:** `git commit -m "feat(api): detalhe do projeto com líderes e organizações com acesso"`

---

### Task 2: Esqueleto do `apps/web` (build, testes, tokens, cliente da API)

**Arquivos:**
- Criar: `apps/web/{package.json,tsconfig.json,vite.config.ts,vitest.config.ts,index.html}`, `src/main.tsx`, `src/router.tsx` (só `/` com "tony · Obras" por enquanto), `src/styles/{tokens,base}.css`, `src/lib/{api,query-keys,format,use-media}.ts`, `test/{setup,msw,render,fixtures}.ts(x)`
- Modificar: `README.md` (como rodar o web), `.env.example` (nada novo do lado web; apenas lembrar `COOKIE_SECURE=false` em dev)
- Testar: `src/lib/api.test.ts`, `src/lib/format.test.ts`

**Interfaces:**
- Produz:
  - `class ApiError extends Error { status: number; code: string; fields?: Record<string, string> }`
  - `api<T>(path: string, init?: { method?: 'GET'|'POST'|'PATCH'|'PUT'|'DELETE'; body?: unknown; form?: FormData; signal?: AbortSignal }): Promise<T>`: prefixa nada (o caminho já começa com `/api`); envia JSON quando há `body`; `X-Requested-With: tony` em todo método que não seja GET; `credentials: 'same-origin'`; 204 → `undefined`; resposta não-2xx com corpo `{ error }` → `ApiError` com os campos dele; falha de rede → `ApiError` com `status 0`, `code 'network'`, mensagem "Sem conexão. Verifique a internet e tente de novo."
  - `uploadToStorage(url: string, headers: Record<string,string>, file: Blob, onProgress?: (fraction: number) => void): Promise<void>`: `XMLHttpRequest` `PUT` (para ter progresso), sem cookies e sem `X-Requested-With`.
  - `qk`: `me`, `projects`, `project(id)` (= `['project', id]`), `overview(id)`, `item(id, itemId)`, `history(id, itemId)`, `planning(id)`, `photos(id, itemId?)`, `documents(id)`, `orgs`, `users`, `stageTemplates`. Todas as do projeto começam com `['project', id]`.
  - `fmtDeviation(days: number | null): string` → `null`→`"—"`, `0`→`"0 d"`, `8`→`"+8 d"`, `-3`→`"−3 d"` (sinal de menos tipográfico).
  - `fmtRelative(iso: string, now: Date): string` → `"agora"` (< 1 min), `"há 5 min"`, `"há 3 h"`, `"ontem"`, senão `formatBR` da data em Brasília.
  - `fmtBytes(n: number): string` → `"840 KB"`, `"18,4 MB"`.
  - `useIsMobile(): boolean` (`matchMedia('(max-width: 760px)')`).
  - `test/render.tsx`: `renderWithProviders(ui, { route?: string; user?: SessionUser | null })` monta `QueryClient` (sem retry) + `MemoryRouter`/rotas reais + `ToastProvider`; `test/msw.ts` exporta `server` e `http`; `test/fixtures.ts` traz um `OverviewResponse` e um `ItemDetailResponse` mínimos do projeto de demonstração (CT-01 com 5 etapas, Montagem em campo 60%), usados por todos os testes de tela.

**Configuração:**
- `package.json`: nome `@tony/web`, scripts `dev` (vite), `build` (`tsc -p . && vite build`), `preview`, `typecheck`, `e2e` (`playwright test -c e2e/playwright.config.ts`).
- `vite.config.ts`: `server.proxy['/api'] = { target: 'http://localhost:3000', changeOrigin: false }`; `preview.proxy` igual.
- `vitest.config.ts`: `environment: 'jsdom'`, `setupFiles: ['test/setup.ts']` (jest-dom + `server.listen({ onUnhandledRequest: 'error' })`, `resetHandlers`, `close`). O `vitest.config.ts` da raiz já inclui `apps/*`.
- `index.html`: `lang="pt-BR"`, `<meta name="viewport" content="width=device-width, initial-scale=1">`, título "tony · Obras".

- [ ] **Passo 1: testes que falham.**

```ts
// api.test.ts
it('GET não manda X-Requested-With; POST manda e serializa JSON', ...)
it('erro da API vira ApiError com code, message e fields', ...)  // 400 { error:{code:'invalid',message:'Dados inválidos.',fields:{email:'E-mail inválido.'}} }
it('204 devolve undefined', ...)
it('falha de rede vira ApiError network com mensagem em pt-BR', ...)
// format.test.ts
it('fmtDeviation', () => { expect([null,0,8,-3].map(fmtDeviation)).toEqual(['—','0 d','+8 d','−3 d']) })
it('fmtRelative usa o dia de Brasília', ...)
// now = 2026-12-14T01:30Z (13/12 22:30 em Brasília):
//   2026-12-13T12:00Z → 'há 13 h'; 2026-12-13T02:00Z (12/12 23:00 em Brasília) → 'ontem'; 2026-12-11T15:00Z → '11/12/2026'
it('fmtBytes', () => { expect(fmtBytes(860_000)).toBe('840 KB'); expect(fmtBytes(19_293_798)).toBe('18,4 MB') })
```

- [ ] **Passo 2:** `pnpm install` e `pnpm vitest run apps/web` → falha.
- [ ] **Passo 3:** implementar os arquivos acima.
- [ ] **Passo 4:** `pnpm vitest run apps/web`, `pnpm --filter @tony/web typecheck` e `pnpm --filter @tony/web build` passam.
- [ ] **Passo 5:** `git commit -m "feat(web): esqueleto do front-end, tokens e cliente da API"`

---

### Task 3: Login, senha e sessão por papel

**Arquivos:**
- Criar: `src/auth/session.tsx`, `src/auth/pages/{Login,ForgotPassword,SetPassword}.tsx`, `src/client/ClientPlaceholder.tsx`, `src/ui/{Button,Field}.tsx`
- Modificar: `src/router.tsx`
- Testar: `src/auth/auth.test.tsx`

**Interfaces:**
- Consome: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` (401 sem sessão), `POST /api/auth/password-reset/request`, `POST /api/auth/password-reset/confirm`, `POST /api/auth/invite/accept`; schemas `LoginBody`, `PasswordResetRequestBody`, `TokenPasswordBody`, `NewPassword`.
- Produz:
  - `useMe(): { user: SessionUser | null; isLoading: boolean }` (401 → `null`, sem erro).
  - `useLogin()`, `useLogout()` (mutations; logout limpa todo o cache e vai para `/entrar`).
  - `<RequireRole roles={Role[]}>`: sem sessão → `/entrar?voltar=<caminho atual>`; papel fora da lista → página "Você não tem acesso a esta área." com link "Voltar ao início".
  - `homeFor(user: SessionUser): string` → `admin`/`leader`: `/admin/projetos`; `client`: `/p`.
- Rotas: `/entrar`, `/recuperar-senha`, `/criar-senha?token=…` (convite → `invite/accept`), `/redefinir-senha?token=…` (→ `password-reset/confirm`), `/` (redireciona por `homeFor`), `/p` → `ClientPlaceholder` ("A tela de acompanhamento chega na próxima versão." + lista de `GET /api/projects` + Sair).

**Comportamento:**
- Login: e-mail e senha; erro 401 mostra "E-mail ou senha incorretos." (vem da API); 429 mostra a mensagem da API. Depois do login, vai para `voltar` se for caminho interno começando por `/` (nunca `//` ou URL absoluta), senão `homeFor`.
- Recuperar senha: depois de enviar, sempre mostra "Se o e-mail estiver cadastrado, você vai receber um link." (a API sempre responde 204).
- Criar/redefinir senha: senha + confirmação; regra de `NewPassword` (≥ 10); confirmação diferente → "As senhas não conferem."; token inválido/expirado → mensagem da API + link para `/recuperar-senha`.
  - `/criar-senha`: `invite/accept` responde 200 `MeResponse` e já cria a sessão → grava `me` no cache e vai para `homeFor`.
  - `/redefinir-senha`: `password-reset/confirm` responde 204 sem sessão → vai para `/entrar` com o aviso "Senha definida. Entre com seu e-mail e a nova senha."

- [ ] **Passo 1: testes que falham.**

```ts
it('sem sessão, /admin/projetos vai para /entrar?voltar=%2Fadmin%2Fprojetos', ...)
it('login de líder leva ao voltar; sem voltar leva a /admin/projetos', ...)
it('login de cliente leva a /p', ...)
it('voltar externo (//evil.com) é ignorado', ...)
it('401 no login mostra a mensagem da API e mantém o e-mail preenchido', ...)
it('cliente abrindo /admin/projetos vê "Você não tem acesso a esta área."', ...)
it('senhas diferentes bloqueiam o envio', ...)
it('recuperar senha sempre mostra a mesma confirmação', ...)
```

- [ ] **Passo 2:** `pnpm vitest run apps/web/src/auth` → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): login, convite, redefinição de senha e rotas por papel"`

---

### Task 4: Casca do painel, lista e página do projeto

**Arquivos:**
- Criar: `src/admin/AdminLayout.tsx`, `src/admin/projects/{ProjectsPage,ProjectForm,ProjectLayout}.tsx`, `src/admin/Placeholder.tsx`, `src/ui/{Dialog,Tabs,Badge,EmptyState,Toast}.tsx`
- Modificar: `src/router.tsx`
- Testar: `src/admin/projects/projects.test.tsx`

**Interfaces:**
- Consome: `GET /api/projects`, `POST /api/projects` (`ProjectCreate`), `GET /api/projects/:projectId` (Tarefa 1), `PATCH /api/projects/:projectId` (`ProjectUpdate`).
- Produz:
  - Rotas sob `<RequireRole roles={['admin','leader']}>` e `AdminLayout`: `/admin/projetos`, `/admin/projetos/:projectId/:aba`, `/admin/clientes`, `/admin/usuarios`, `/admin/modelos-3d`, `/admin/modelos-de-projeto`. `/admin` e `/admin/projetos/:projectId` redirecionam para `/admin/projetos` e `…/itens`.
  - `PROJECT_TABS: { slug: 'itens'|'planejamento'|'marcos'|'pendencias'|'documentos'|'acesso'|'modelo'; label: string; roles: Role[] }[]`, nesta ordem e com estes rótulos: Itens e progresso; Planejamento (admin); Marcos; Pendências do cliente; Documentos; Acesso do cliente (admin); Modelo 3D (admin).
  - `useProjectContext(): { project: ProjectOut; zones: ZoneOut[]; leaders; accessOrgs; canAdmin: boolean }` (via `Outlet` context) para as abas.
  - `ToastProvider` + `useToast(): { show(t: { text: string; action?: { label: string; run(): void }; tone?: 'ok'|'error'; durationMs?: number }): void }`.

**Comportamento:**
- **Barra lateral** (desktop): marca "tony · Obras"; Projetos · Clientes · Usuários · Modelos 3D · Modelos de projeto; o líder vê só **Projetos**. Rodapé: nome, papel ("Administrador" / "Líder de montagem"), Sair. **Celular:** barra superior com a marca e um botão de menu que abre a mesma navegação.
- **Projetos:** tabela (código, nome, cidade/UF, status com `PROJECT_STATUS_LABEL`); no celular, cartões. Lista vazia: admin vê "Nenhum projeto ainda." + "Novo projeto"; líder vê "Você ainda não foi designado para nenhum projeto." Admin tem **Novo projeto** (diálogo com `ProjectForm` e erros de campo da API, inclusive 409 `code_taken` no campo código) e, ao criar, vai para a aba Itens do novo projeto.
- **Página do projeto:** cabeçalho "UTM · {nome} · Projeto {código}", cidade/UF, status; admin tem **Editar dados** (mesmo formulário com `ProjectUpdate`, incluindo "Mostrar modelo ilustrativo" = `showDemoModel`) e todos têm **Ver como o cliente ↗** (`/p/{código}` em nova aba; funciona a partir da Parte 3). Abas filtradas por papel; aba inexistente ou não permitida na URL → "Você não tem acesso a esta área.". `GET` do projeto com 404 → "Projeto não encontrado." com link para a lista.
- **Placeholders:** aba Modelo 3D e página Modelos 3D: "Chega na Fase 2, quando os arquivos CAD estiverem disponíveis."; Modelos de projeto: "Chega na Fase 3."

- [ ] **Passo 1: testes que falham.**

```ts
it('líder vê só Projetos no menu e as abas Itens, Marcos, Pendências, Documentos', ...)
it('admin vê as 7 abas na ordem de PROJECT_TABS', ...)
it('líder em /admin/projetos/:id/planejamento vê "Você não tem acesso a esta área."', ...)
it('líder em /admin/usuarios vê "Você não tem acesso a esta área."', ...)
it('projeto 404 mostra "Projeto não encontrado."', ...)
it('criar projeto com código repetido mostra o erro no campo código', ...)
it('criar projeto leva à aba itens do novo projeto', ...)
it('no celular a barra lateral vira menu', ...) // mock matchMedia
```

- [ ] **Passo 2:** `pnpm vitest run apps/web/src/admin/projects` → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): casca do painel, lista e página do projeto com abas por papel"`

---

### Task 5: Clientes, usuários e acesso do cliente

**Arquivos:**
- Criar: `src/admin/orgs/OrgsPage.tsx`, `src/admin/users/{UsersPage,UserForm}.tsx`, `src/admin/access/AccessTab.tsx`, `src/ui/ConfirmDialog.tsx`
- Testar: `src/admin/users/users.test.tsx`, `src/admin/access/access.test.tsx`

**Interfaces:**
- Consome: `GET/POST /api/orgs`, `PATCH /api/orgs/:id`; `GET /api/users[?orgId]`, `POST /api/users` (`UserCreate`, envia o convite), `PATCH /api/users/:id` (`UserUpdate`), `POST /api/users/:id/resend-invite`; `PUT /api/projects/:projectId/leaders` (`{ userIds }`), `PUT /api/projects/:projectId/access` (`{ orgIds }`); `useProjectContext()`.
- Produz: `<UserForm orgs fixedOrgId? onDone>` reaproveitado pela aba Acesso.

**Comportamento:**
- **Clientes:** organizações `client` (nome, CNPJ, nº de usuários); criar e editar. A organização `factory` aparece numa seção separada "Fábrica", só para edição do nome.
- **Usuários:** tabela com nome, e-mail, organização, papel, cargo e situação: "Ativo", "Convite pendente" (`!hasPassword`) ou "Desativado". Filtros por organização e papel. **Novo usuário:** escolher a organização limita o papel (fábrica → Administrador/Líder de montagem; cliente → Cliente). Ações: editar nome/cargo, desativar/reativar (com confirmação ao desativar: "A pessoa perde o acesso na hora."), **Reenviar convite** (só com convite pendente; aviso "Convite reenviado.").
- **Acesso do cliente** (admin), em três blocos:
  1. **Organizações que veem este projeto:** caixas de seleção com as organizações `client`; salvar no ato (`PUT access`). Desmarcar a última pede confirmação: "Nenhum cliente vai ver este projeto."
  2. **Líderes de montagem:** caixas com os usuários `leader` ativos; salvar no ato (`PUT leaders`).
  3. **Pessoas do cliente:** para cada organização com acesso, a lista dos seus usuários com situação e ações (Reenviar convite, Desativar/Reativar) e **Convidar pessoa** (`UserForm` com a organização fixa e papel `client`).

- [ ] **Passo 1: testes que falham.**

```ts
it('organização cliente só permite o papel Cliente; fábrica só Administrador e Líder', ...)
it('situação mostra Convite pendente quando hasPassword é false', ...)
it('reenviar convite chama a rota e mostra "Convite reenviado."', ...)
it('e-mail repetido mostra o erro da API no campo e-mail', ...)
it('marcar organização envia PUT access com todas as marcadas', ...)
it('desmarcar a última organização pede confirmação', ...)
it('convidar pessoa na aba Acesso cria usuário client na organização certa', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): clientes, usuários e acesso do cliente ao projeto"`

---

### Task 6: Tempo real no painel

**Arquivos:**
- Criar: `src/lib/realtime.ts`
- Modificar: `src/admin/projects/ProjectLayout.tsx` (liga o stream enquanto a página do projeto está aberta)
- Testar: `src/lib/realtime.test.ts`

**Interfaces:**
- Consome: `GET /api/projects/:projectId/stream`: evento `ready` (`{}`) ao conectar e `change` com `{ type: 'item'|'structure'|'feed'|'photos'|'documents'|'milestones'|'pendings'|'project'; itemId?: string }`.
- Produz:
  - `invalidationFor(projectId: string, e: { type: string; itemId?: string }): QueryKey[]` (função pura):
    - `item` → `overview`, `item(itemId)`, `history(itemId)`
    - `feed`, `milestones`, `pendings` → `overview`
    - `photos` → `overview`, `photos(projectId)` (prefixo, todas as variações), e `item(itemId)` se houver `itemId`
    - `documents` → `documents`
    - `structure` e `project` e tipo desconhecido → `project(projectId)` (tudo do projeto)
  - `useProjectStream(projectId: string): { connected: boolean }`: abre um `EventSource` por projeto; em `change` invalida as chaves de `invalidationFor`; no **segundo** `ready` em diante (reconexão) invalida `project(projectId)` inteiro, para recuperar o que se perdeu; fecha ao desmontar. `connected=false` mostra no cabeçalho do projeto "Reconectando…" discreto.
- **Regra para todos os formulários de edição** (usada nas Tarefas 7 e 8): ao receber dados novos do servidor, um campo só adota o valor do servidor quando **não** tem edição pendente (`useAutosave` com status `pending` ou `saving`).

- [ ] **Passo 1: testes que falham.**

```ts
it('invalidationFor mapeia cada tipo', ...) // tabela com os 8 tipos + desconhecido
it('change de item invalida overview, item e history daquele item', ...) // FakeEventSource
it('reconexão (segundo ready) invalida tudo do projeto; o primeiro ready não', ...)
it('fecha o EventSource ao desmontar', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar (`FakeEventSource` em `test/setup.ts`, instalado em `globalThis`). **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): tempo real por SSE invalidando as consultas do projeto"`

---

### Task 7: Itens e progresso, gaveta do item e salvamento na hora

É a tela que o líder mais usa. Tudo nela segue §6.4 e §6.5 da spec.

**Arquivos:**
- Criar: `src/lib/autosave.ts`, `src/ui/{Drawer,SaveIndicator,SituationBadge}.tsx`, `src/admin/items/{ItemsTab,ItemsTable,ItemCards}.tsx`, `src/admin/items/drawer/{ItemDrawer,StagesSection,TasksSection,NotesSection}.tsx`
- Testar: `src/lib/autosave.test.ts`, `src/admin/items/items.test.tsx`, `src/admin/items/drawer/drawer.test.tsx`

**Interfaces:**
- Consome: `GET /api/projects/:projectId/overview` (`OverviewResponse`), `GET /api/items/:id` (`ItemDetailResponse`), `PATCH /api/stages/:id` (`StagePatch` → `{ stage, item, events }`), `POST /api/items/:id/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`, `POST /api/items/:id/notes`, `POST /api/events/:id/undo`; `useToast`.
- Produz:
  - `useAutosave<V, R extends { events: { id: number }[] }>(save: (v: V) => Promise<R>, opts?: { delayMs?: number; onSaved?: (events: { id: number }[]) => void }): { schedule(v: V): void; saveNow(v: V): void; flush(): Promise<void>; retry(): void; status: 'idle'|'pending'|'saving'|'saved'|'error'; error: ApiError | null }`
    - `schedule` reinicia o timer de `delayMs` (padrão 800); `saveNow` salva sem esperar.
    - Um salvamento por vez: se chega valor novo durante um `saving`, ele é guardado e enviado logo depois (só o último).
    - `opts.onSaved?(events: { id: number }[])` é chamado em todo sucesso com `events.length > 0`; a gaveta usa isso para mostrar o aviso de desfazer.
    - `flush()` dispara na hora o que estiver pendente e resolve quando terminar; é chamado ao fechar a gaveta e ao trocar de item.
    - Erro: mantém o valor, `status='error'`; `retry()` reenvia o último valor.
  - `<SaveIndicator status error onRetry>`: `pending`/`saving` → "Salvando…"; `saved` → "Salvo"; `error` → "Não salvo · Tentar de novo" (botão) com `title` = mensagem da API.
  - `undoEvents(ids: number[]): Promise<void>`: chama `POST /api/events/:id/undo` em ordem **inversa**; no primeiro 409/403 para e lança o `ApiError`.
  - A gaveta abre por `?item=<itemId>` na URL da aba itens (link direto e botão voltar funcionam).

**Itens e progresso:**
- Tabela agrupada por zona (cabeçalho da zona com código, nome e % da zona), colunas: Tag · Item · Etapa atual · Progresso (barra + %) · Previsão (`formatBR`) · Situação (`SituationBadge`) · Última alteração (`fmtRelative(updatedAt)`). Linha inteira clicável e acessível por teclado (Enter abre).
- Busca por tag/nome e filtro de situação (Todas, No prazo, Atenção, Atrasado) no topo.
- Celular: cartões agrupados por zona com tag, nome, barra de %, etapa atual e situação.

**Gaveta do item** (desktop: painel lateral de ~480 px; celular: tela cheia):
- Cabeçalho: "{zona} · {tag}", nome, % total vindo do `item.percent` da última resposta do PATCH (atualiza ao vivo a cada salvamento), `SaveIndicator` e Fechar.
- **Etapas:** uma linha por etapa com nome, peso ("peso 40%"), controle deslizante (step 5) + campo numérico (0–100, inteiro), data de previsão de término (`<input type="date">`, salva no ato; vazio = `null`), selo "concluída" em 100%. Abaixo da última etapa: "Planejado: {formatBR(plannedEnd)}". % salva com `schedule` (800 ms); data com `saveNow`. Cada etapa tem seu próprio `useAutosave`.
- **O que falta · marque quando concluir:** tarefas `todo` com caixa (marca → `PATCH done:true` no ato), editar texto (800 ms), excluir (com confirmação); "Nova tarefa" (Enter cria).
- **Já feito:** tarefas `done` com "por {nome} · {formatBR}"; desmarcar reabre.
- **Nota para o cliente** e **Nota interna · o cliente não vê** (borda âmbar): campo + botão "Publicar nota" (nota não é autosave: é uma mensagem); a lista mostra as notas do item mais recentes primeiro, com a interna marcada.
- **Desfazer:** depois de cada salvamento com eventos, toast "Salvo · Desfazer" por 10 s; Desfazer chama `undoEvents(ids)` e, em sucesso, invalida `item` e `overview`; em erro mostra `error.message` (ex.: "Este registro já foi alterado por outra pessoa. Use o histórico para restaurar.") em toast de erro.
- **Eco do tempo real:** a linha de etapa com edição pendente não adota o `percent` que chega do servidor (regra da Tarefa 6).
- Fechar a gaveta chama `flush()` em todos os autosaves antes de fechar; se o flush falhar, a gaveta continua aberta com o erro visível.

- [ ] **Passo 1: testes que falham.**

```ts
// autosave.test.ts (timers falsos)
it('agrupa mudanças em 800 ms e salva só o último valor', ...)
it('valor que chega durante o salvamento é enviado depois, uma vez', ...)
it('erro mantém o valor e retry reenvia o mesmo', ...)
it('flush salva o pendente na hora', ...)
// items.test.tsx
it('agrupa por zona com o % da zona e mostra "—" para % nulo', ...)
it('filtro Atrasado mostra só itens late', ...)
it('Enter na linha abre a gaveta e põe ?item= na URL', ...)
// drawer.test.tsx  (fixtures: CT-01, Montagem em campo 60%)
it('mexer o % para 75 envia um PATCH após 800 ms e o total vira o item.percent da resposta', ...)
it('digitar 73 no campo envia percent 73', ...)
it('chegar dado do servidor com % antigo não sobrescreve a etapa com edição pendente', ...)
it('falha de rede mostra "Não salvo · Tentar de novo" e tentar de novo reenvia 75', ...)
it('fechar a gaveta com edição pendente salva antes de fechar', ...)
it('Desfazer chama undo dos eventos em ordem inversa', ...)
it('Desfazer com 409 conflict mostra a mensagem da API', ...)
it('marcar tarefa envia done:true no ato e ela vai para Já feito', ...)
it('nota interna tem o rótulo "Nota interna · o cliente não vê"', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): itens e progresso com gaveta, salvamento na hora e desfazer"`

---

### Task 8: Fotos, histórico e estrutura (zonas e itens)

**Arquivos:**
- Criar: `src/admin/items/drawer/{PhotosSection,HistorySection}.tsx`, `src/admin/items/StructureDialogs.tsx`
- Modificar: `ItemDrawer.tsx`, `ItemsTab.tsx`
- Testar: `src/admin/items/drawer/photos.test.tsx`, `src/admin/items/drawer/history.test.tsx`, `src/admin/items/structure.test.tsx`

**Interfaces:**
- Consome: `POST /api/projects/:projectId/photos/upload-url` (`PhotoUploadRequest` → `{ photoId, uploadUrl, headers }`), `uploadToStorage`, `POST /api/photos/:id/confirm` (`PhotoConfirm`), `DELETE /api/photos/:id`, `GET /api/projects/:projectId/photos?itemId=` (`PhotosResponse`); `GET /api/items/:id/history` (`HistoryResponse`), `POST /api/events/:id/restore`; `GET /api/stage-templates`, `POST /api/projects/:projectId/zones` (`ZoneCreate`), `PATCH /api/zones/:id`, `DELETE /api/zones/:id`, `POST /api/projects/:projectId/items` (`ItemCreate`), `PATCH /api/items/:id` (`ItemUpdate`), `DELETE /api/items/:id`; constantes `PHOTO_CONTENT_TYPES`, `PHOTO_MAX_BYTES`.

**Fotos (na gaveta):**
- Área "📷 Arraste fotos aqui ou toque para tirar uma foto": `<input type="file" accept="image/jpeg,image/png,image/webp" multiple>` e, no celular, `capture="environment"`. Origem (Obra / Fábrica, padrão **Obra**) e legenda opcional, valendo para o lote.
- Por arquivo, em fila (um envio por vez): valida tipo/tamanho no navegador ("Use JPG, PNG ou WebP." / "Foto maior que 20 MB.") → `upload-url` → `uploadToStorage` com barra de progresso → `confirm` com `origin`, `caption` e `takenAt = new Date(file.lastModified).toISOString()`. Uma falha mostra erro naquele arquivo e o lote continua; "Tentar de novo" refaz só ele **a partir do `confirm`** se o upload já tinha terminado (não sobe o arquivo duas vezes).
- Grade de miniaturas (`thumbUrl`), clique abre `mediumUrl` em diálogo; excluir com confirmação. Foto não tem aviso "Desfazer" (o `confirm` devolve só `{ photo }`): para tirar uma foto enviada por engano, exclui-se a foto.

**Histórico (na gaveta, seção recolhida "Histórico"):**
- Linhas: quando (`fmtRelative`), quem, `label`, "antes → depois" formatado (datas com `formatBR`, % com `%`, booleanos "feito"/"aberto"). Linha que é um desfazer mostra "(desfeito)" ligado à original.
- "Restaurar este valor" em cada linha com `before` restaurável; em sucesso invalida item, overview e history; erro da API em toast.

**Estrutura (admin, na aba Itens):** botões "Nova zona" e "Novo item"; no cabeçalho de cada zona, "Editar" e "Excluir"; na gaveta (admin), "Editar item" (tag, nome, zona, peso no projeto) e "Excluir item" (confirmação: "O item e todo o histórico dele saem do projeto."). Novo item: zona, tag, nome, tipo (Equipamento / Obra civil — as etapas vêm do modelo de etapas do tipo, mostrado no diálogo), peso (padrão 1). Erros 409 (`tag_taken`, `code_taken`, `zone_not_empty`) aparecem no campo ou como mensagem do diálogo.

- [ ] **Passo 1: testes que falham.**

```ts
// photos.test.tsx (uploadToStorage mockado)
it('arquivo PDF é recusado no navegador sem chamar a API', ...)
it('envia upload-url → storage → confirm com origin site e takenAt do arquivo', ...)
it('falha no confirm: tentar de novo refaz só o confirm', ...)
it('uma foto falha e as outras do lote seguem', ...)
// history.test.tsx
it('mostra quem, quando e antes → depois formatado', ...)  // 60 → 75 vira '60% → 75%'
it('restaurar chama restore e atualiza item e histórico', ...)
// structure.test.tsx
it('líder não vê Nova zona, Novo item nem Editar item', ...)
it('excluir zona com itens mostra "Mova ou exclua os itens desta zona antes."', ...)
it('tag repetida aparece no campo tag', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): fotos e histórico na gaveta; zonas e itens para o admin"`

---

### Task 9: Planejamento (admin)

**Arquivos:**
- Criar: `src/admin/planning/{planning-model.ts,PlanningTab,PlanningGrid,ZoneFillDialog,ImportDialog,BaselineSection}.tsx`
- Testar: `src/admin/planning/planning-model.test.ts`, `src/admin/planning/planning.test.tsx`

**Interfaces:**
- Consome: `GET /api/projects/:projectId/planning` (`PlanningResponse`), `PUT /api/projects/:projectId/planning` (`PlanningPut` → 204; 400 com `fields`), `GET …/planning/template.xlsx`, `POST …/planning/import?apply=0|1` (multipart `file`; 200 `{ changes, errors }`; 400 `{ error, changes, errors }`; 413), `PUT /api/projects/:projectId/baseline` (`{ months: { month: 'AAAA-MM'; percent: number }[] }` → 204).
- Produz (funções puras em `planning-model.ts`):
  - `type Draft = { contractDelivery: IsoDate; items: PlanningItem[] }`
  - `validateDraft(d: Draft): { itemId: string; tag: string; message: string }[]`: pesos de etapa ≠ 100 → `"{tag}: os pesos das etapas somam {n}, precisam somar 100."`; início depois do fim → `"{tag} · {etapa}: o início é depois do fim."`; data fora de 2000–2100 → `"{tag} · {etapa}: use uma data entre 2000 e 2100."`.
  - `fillZone(d: Draft, zoneCode: string, stagePosition: number, start: IsoDate, end: IsoDate, mode: 'same'|'sequence'): Draft`: `same` = todos os itens da zona com a mesma janela; `sequence` = a janela dividida em partes iguais em dias inteiros, na ordem dos itens; o último item termina exatamente em `end`; cada parte começa no dia seguinte ao fim da anterior. Se houver mais itens que dias, cada item recebe pelo menos 1 dia e a sequência passa de `end` — nesse caso a função não aplica e devolve erro `"A janela tem {d} dias para {n} itens."` (assinatura: `Draft | { error: string }`).
  - `toPut(original: PlanningResponse, d: Draft): PlanningPut`: só os itens alterados (e `contractDelivery` se mudou).
  - `isDirty(original, d): boolean`.

**Comportamento:**
- **Grade:** uma linha por item, agrupada por zona; primeira coluna fixa (tag + nome); colunas: peso no projeto; para cada posição de etapa, peso / início / fim. Itens com modelos de etapa diferentes (equipamento × civil) ficam em blocos separados por tipo, cada um com seus cabeçalhos de etapa. Rolagem horizontal; no celular, aviso "O planejamento é feito no computador." com a grade só para leitura.
- No topo: **Data contratual de entrega**, **Preencher por zona**, **Baixar modelo (.xlsx)**, **Importar planilha**, **Salvar planejamento** (desabilitado sem mudanças ou com erros de `validateDraft`; lista dos erros acima da grade e células marcadas). Erros 400 do servidor aparecem do mesmo jeito.
- Planejamento **não** é autosave: é uma edição em lote com botão salvar. Sair da aba (ou da página) com `isDirty` pede confirmação ("Há alterações não salvas no planejamento. Sair mesmo assim?"), via `useBlocker` do React Router e `beforeunload`.
- **Importar:** escolher arquivo → `apply=0` → diálogo com a tabela de mudanças (tag, etapa, campo, antes → depois) e, se houver, as linhas com erro (`linha {row}: {message}`) com "Nada foi gravado." → **Aplicar** reenvia o mesmo arquivo com `apply=1` e recarrega a grade. Importar com a grade suja pede para salvar ou descartar antes. 413 → "Arquivo maior que 5 MB." (da API).
- **Histórico anterior à plataforma** (`BaselineSection`): explicação curta ("Para obras que entraram já em andamento: informe o % realizado no fim de cada mês anterior, para a curva começar completa."), linhas mês (`<input type="month">`) + % (0–100), adicionar/remover, **Salvar histórico** → `PUT baseline`.

- [ ] **Passo 1: testes que falham.**

```ts
// planning-model.test.ts
it('validateDraft acusa soma ≠ 100 com a tag', ...)   // CT-01 com Fabricação 30 → 'CT-01: os pesos das etapas somam 95, precisam somar 100.'
it('validateDraft acusa início depois do fim', ...)
it('fillZone same aplica a mesma janela a todos os itens da zona e não mexe nas outras zonas', ...)
it('fillZone sequence divide 2027-01-01..2027-01-30 em 3 itens: 01–10, 11–20, 21–30', ...)
it('fillZone sequence com mais itens que dias devolve erro', ...)
it('toPut manda só itens alterados', ...)
// planning.test.tsx
it('Salvar fica desabilitado com erro e mostra a lista de erros', ...)
it('salvar envia PUT e limpa o estado sujo', ...)
it('trocar de aba com mudanças pede confirmação', ...)
it('importar mostra as mudanças e Aplicar reenvia com apply=1', ...)
it('importar com erros mostra as linhas e não oferece Aplicar', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): planejamento em grade, preencher por zona, importação e histórico anterior"`

---

### Task 10: Marcos, pendências do cliente e documentos

**Arquivos:**
- Criar: `src/admin/milestones/MilestonesTab.tsx`, `src/admin/pendings/PendingsTab.tsx`, `src/admin/documents/DocumentsTab.tsx`
- Testar: `src/admin/milestones/milestones.test.tsx`, `src/admin/pendings/pendings.test.tsx`, `src/admin/documents/documents.test.tsx`

**Interfaces:**
- Consome: `overview.milestones` e `overview.pendings` (não há GET próprio); `POST /api/projects/:projectId/milestones` (`MilestoneCreate`, admin), `PATCH /api/milestones/:id` (`MilestoneUpdate`; líder só `forecastDate`, `actualDate`, `note`), `DELETE /api/milestones/:id` (admin); `POST /api/projects/:projectId/pendings` (`PendingCreate`), `PATCH /api/pendings/:id` (`PendingUpdate`), `DELETE /api/pendings/:id`; `POST …/documents/upload-url` (`DocumentUploadRequest` → `{ documentId, uploadUrl, headers }`), `POST /api/documents/:id/confirm`, `GET /api/projects/:projectId/documents`, `GET /api/documents/:id/download` (302 para a URL assinada: usar como `href` com `download`), `DELETE /api/documents/:id`; `DOCUMENT_CATEGORIES`, `DOCUMENT_CONTENT_TYPES`, `DOCUMENT_MAX_BYTES`; `useAutosave`.

**Marcos:** tabela por `position`: Marco · Previsto · Previsão · Realizado · Situação (`done` → "Concluído", `on_track` → "No prazo", `at_risk` → "Em risco", com ícone) · Observação. Datas salvam no ato; observação em 800 ms; cada linha com seu `SaveIndicator`. Admin: "Novo marco" (nome + data prevista), editar nome e data prevista, excluir com confirmação. Líder: nome e data prevista só leitura.

**Pendências do cliente:** lista com Título · Responsável · Prazo · Situação (Aberta / Concluída; "vence em breve" e "vencida" vindos de `dueSoon`/`overdue`) · Observação. Líder e admin: criar, editar (texto em 800 ms, data e situação no ato), marcar concluída, excluir com confirmação. Abertas primeiro, por prazo.

**Documentos:** lista por categoria (Contrato, ART, Licença, Manual, Relatório, Outro) com nome, tamanho (`fmtBytes`), data de envio, **Baixar** e **Excluir** (confirmação). **Enviar documento:** arquivo + nome (preenchido com o nome do arquivo sem extensão) + categoria; validação de tipo/tamanho no navegador ("Tipo de arquivo não aceito." / "Arquivo maior que 100 MB."), barra de progresso, mesmo fluxo de upload das fotos.

- [ ] **Passo 1: testes que falham.**

```ts
it('líder vê nome e previsto do marco só para leitura e edita realizado', ...)
it('mudar a data realizada envia PATCH actualDate no ato', ...)
it('admin cria marco com nome e data prevista', ...)
it('pendência vencida aparece marcada e abertas vêm antes das concluídas', ...)
it('marcar pendência concluída envia status done', ...)
it('documento .exe é recusado no navegador', ...)
it('envio de documento faz upload-url → storage → confirm e a lista atualiza', ...)
it('Baixar aponta para /api/documents/:id/download', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): marcos, pendências do cliente e documentos"`

---

### Task 11: Deploy do web e ponta a ponta

**Arquivos:**
- Criar: `apps/web/Dockerfile` (build com pnpm → nginx), `apps/web/nginx.conf`, `apps/web/e2e/playwright.config.ts`, `apps/web/e2e/panel.spec.ts`
- Modificar: `infra/docker-compose.yml` (serviço `web` opcional, perfil `full`, porta 8080, repassando para `api`), `README.md` (como rodar web, e2e e o CORS do MinIO para upload direto do navegador), `.gitignore` (`apps/web/dist`, `test-results`, `playwright-report`)

**nginx.conf:**
- `location /api/` → `proxy_pass http://api:3000;` com `proxy_http_version 1.1`, `proxy_buffering off` e `proxy_read_timeout 1h` (SSE), repassando `Host` e `X-Forwarded-For`/`X-Forwarded-Proto` (a API usa `TRUST_PROXY`).
- `location /` → `try_files $uri /index.html;` (SPA); `assets/` com cache longo e `index.html` sem cache.

**Playwright:**
- `playwright.config.ts`: `webServer` sobe a API (`pnpm --filter @tony/api dev`, com `COOKIE_SECURE=false`) e o web (`pnpm --filter @tony/web dev`), `baseURL http://localhost:5173`, `trace: 'off'`. Se `PW_CHROMIUM_PATH` estiver definido, usar em `launchOptions.executablePath`.
- Pré-requisito documentado: Postgres com o seed de demonstração (`pnpm --filter @tony/api seed`). Os testes alteram dados do seed; o README diz para rodar o seed de novo antes de cada execução.
- `@playwright/test` como devDependency do `@tony/web`.

**Cenários (`panel.spec.ts`):**
1. Líder (`lider@demo.local` / `demo-tony-1234`) entra, abre o projeto 0427, abre CT-01, muda Montagem em campo de 60 para 75 → "Salvo"; recarrega a página → continua 75 e o total do item é 80%.
2. **Tempo real:** duas abas do líder (dois contextos com login); na aba A muda uma etapa; a aba B, sem recarregar, mostra o novo % na tabela em até 5 s.
3. Desfazer: muda e clica Desfazer no aviso → volta ao valor anterior.
4. Líder abre `/admin/projetos/<id>/planejamento` → "Você não tem acesso a esta área."
5. Admin (`admin@demo.local`) cria um marco e o líder vê o marco na aba Marcos.

- [ ] **Passo 1:** escrever `panel.spec.ts` com os 5 cenários.
- [ ] **Passo 2:** com o Postgres local e o seed rodados, `pnpm --filter @tony/web e2e` → os 5 passam. (Sem MinIO, nenhum cenário depende de upload.)
- [ ] **Passo 3:** `docker build -f apps/web/Dockerfile .` — se não houver Docker no ambiente, registrar como não verificado no relatório final.
- [ ] **Passo 4:** `pnpm test`, `pnpm typecheck` e `pnpm --filter @tony/web build` passam.
- [ ] **Passo 5:** `git commit -m "feat(web): imagem nginx do front, compose e testes ponta a ponta do painel"`

---

## Checagem final da Parte 2

- `pnpm test` (API + shared + web), `pnpm typecheck`, `pnpm --filter @tony/web build` e `pnpm --filter @tony/web e2e` passam.
- Abrir o painel no navegador com o seed e conferir contra o esboço 03 (desktop e 390 px de largura): menu, tabela por zona, gaveta, nota interna em âmbar, autosave com "Salvo · Desfazer".
- Nenhum texto chama o % de "medição"; nenhum fluxo de rascunho/publicar sobrou do esboço.
- Não verificado sem Docker/MinIO: upload real de foto e documento a partir do navegador (CORS do bucket) e a imagem nginx — listar no relatório.
