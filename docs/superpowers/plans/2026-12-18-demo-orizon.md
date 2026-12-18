# Demonstração Orizon — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A usina de demonstração vira a UTM da Orizon (83 peças, 8 setores, 4 etapas por peça com as datas
oficiais e o % de fabricação do Notion), com o 3D por peça numerada, sem mudar os números fixados nos testes
de cálculo.

**Architecture:** Os conjuntos de dados passam a carregar as etapas e tarefas prontas por item
(`DemoItem.stages`/`tasks`); a usina antiga vira `FIXTURE_PROJECT`, só para testes, com o modelo de 5 etapas
congelado; `DEMO_PROJECT` passa a ser a Orizon e o modelo `equipment` passa a ter as 4 etapas oficiais. O 3D
(`@tony/demo-model`) ganha um nó por peça numerada; o funil por etapa usa as etapas das próprias peças.

**Tech Stack:** TypeScript ESM, pnpm workspaces, Vitest, Fastify + Drizzle/Postgres, React + three.js,
Playwright.

**Spec:** `docs/superpowers/specs/2026-12-18-demo-orizon-design.md` (tem as tabelas completas de peças,
status, marcos e mapeamento 3D — elas são os valores exatos a usar).

## Global Constraints

- Textos da interface, comentários e mensagens de commit em português do Brasil, como o resto do código.
- Nada financeiro dos documentos entra (valores em R$, % financeiro, medição).
- Modelo `equipment` (em `STAGE_TEMPLATES`), nesta ordem: `Fabricação` 50 `outline` campo=não ·
  `Transporte e mobilização` 5 `translucent` não · `Montagem e instalação` 35 `assembling` sim ·
  `Comissionamento e entrega` 10 `assembled` sim. O modelo `civil` não muda.
- Datas previstas, iguais para todas as peças da Orizon: Fabricação 2026-07-01→2027-03-30 · Transporte e
  mobilização 2027-02-01→2027-04-10 · Montagem e instalação 2027-02-10→2027-04-30 · Comissionamento e
  entrega 2027-04-01→2027-05-30.
- Fabricação da Orizon: `actualStart` 2026-07-01, `forecastEnd` null, `actualEnd` null (mesmo a 100%); as
  outras etapas a 0% e sem datas realizadas.
- Conta do Notion: passos que não são "X" contam; C = 1, A = 0,5, I = 0,5, N = 0;
  `Math.round(soma / contados × 100)`.
- Passos, nesta ordem, e texto da tarefa: `Detalhamento`, `Corte e dobra`, `Fabricação`, `Pintura`,
  `Acionamento`, `Correia`, `Montagem (fábrica)`, `Elemento de máquina`, `Usinagem`; sufixo
  ` (em andamento)` para A e ` (incompleto)` para I; C = tarefa concluída.
- Projeto: código `ORIZON`, nome `UTM Orizon`, cidade `A informar`, UF `--`, início 2025-03-30, entrega
  2027-05-30, situação `manufacturing`, data dos status 2026-12-08, sem pendências, os 6 marcos da spec.
- Tags, nomes, setores, ordem e status das 50 peças: exatamente as tabelas da spec.
- Os números já fixados nos testes de cálculo (63%, Catação 55%, Cabine 74% etc.) não mudam: esses testes
  passam a usar `FIXTURE_PROJECT`.
- Comandos de verificação (Postgres local na 5432):
  `TEST_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_test pnpm test` · `pnpm typecheck` ·
  `pnpm --filter @tony/web build` ·
  `E2E_DATABASE_URL=postgres://tony:tony@localhost:5432/tony_e2e pnpm --filter @tony/web e2e`.

## Review Focus

1. **Banco que já tem a demonstração antiga** (PC do usuário e VPS): o seed não pode falhar por e-mail ou
   organização repetidos e precisa criar a Orizon para os usuários de demonstração que já existem. → Tarefa 4.
2. **% de cada peça igual ao "Progresso" do Notion** (94, 100, 69, 11, 33, 10, 17, 13, 88, 22, 75, 44, 20): um
   erro de leitura de status muda o número que a fábrica conhece de cor. → Tarefa 3.
3. **Peças sem forma no 3D** (as 34 de `DEMO_NO_MODEL_TAGS`): aparecem no modo Dados e não oferecem
   "ver no holograma"; o holograma não quebra. → Tarefa 3.
4. **Fabricação a 100% sem data de término**: a gaveta e a ficha da peça não mostram data inventada nem
   "Atrasado"; a peça fica "No prazo". → Tarefa 3.
5. **Rótulos dos 8 setores no holograma**: Classificação, Separação de metais e Aspiração de filmes ficam próximas; os rótulos não
   podem se sobrepor (o e2e já confere). → Tarefa 4.

---

### Task 1: Conjuntos de dados com etapas prontas e a usina antiga como `FIXTURE_PROJECT`

Refatoração pura: nenhum número muda.

**Files:**
- Create: `packages/shared/src/fixture.ts`
- Modify: `packages/shared/src/demo.ts`, `packages/shared/src/index.ts`, `apps/api/src/seed/insert.ts`,
  `apps/api/src/seed/demo.ts`
- Modify (testes, só troca de dado): `packages/shared/test/progress.test.ts`, `apps/api/test/factories.ts`,
  `apps/api/test/kpis.test.ts`, `apps/api/test/curve.test.ts`, `apps/api/test/overview.test.ts`,
  `apps/api/test/report-data.test.ts`, `apps/api/test/spreadsheet.test.ts`

**Interfaces:**
- Produces (em `demo.ts`):
  - `type DemoStage = StageCalc & { name: string; position: number }`
  - `interface DemoTask { text: string; done: boolean }`
  - `interface DemoItem { tag; name; zone; kind: ItemKind; weight: number; stages: DemoStage[]; tasks: DemoTask[] }`
  - `DemoProjectData` ganha `statusDate?: IsoDate` (data das tarefas concluídas; sem ela, `contractDate`)
  - `demoItemCalc(item: DemoItem): ItemCalc` (usa `item.stages`); `buildDemoStages` deixa de existir
  - `DEMO_PROJECT` = `FIXTURE_PROJECT` **provisoriamente** (a Tarefa 3 troca)
- Produces (em `fixture.ts`): `FIXTURE_PROJECT: DemoProjectData` com os dados de hoje do `DEMO_PROJECT`
  (mesmas tags, zonas, marcos, pendências, `done`/`todo` viram `tasks`), etapas geradas pela lógica atual de
  `buildDemoStages` (`BACK_EQ`/`BACK_CIV`) a partir de uma cópia congelada do modelo de 5 etapas de hoje
  (não importa `STAGE_TEMPLATES`).
- Produces (em `apps/api/src/seed/demo.ts`): `seedDemoProject(db, opts, data: DemoProjectData = DEMO_PROJECT)`.

- [ ] **Step 1:** Mover os dados e a lógica atuais para `fixture.ts` como descrito; `insertProjectData` passa
  a inserir `item.stages` e `item.tasks` (`doneAt` = `statusDate ?? contractDate` ao meio-dia UTC).
- [ ] **Step 2:** Trocar, nos testes listados, `DEMO_PROJECT` por `FIXTURE_PROJECT` e as chamadas de
  `seedDemoProject(db, opts)` por `seedDemoProject(db, opts, FIXTURE_PROJECT)`. `scene-model.test.ts`,
  `plant.test.ts` e `jobs.test.ts` continuam com a demonstração padrão.
- [ ] **Step 3:** Rodar a suíte completa e o typecheck. Esperado: tudo verde, e `git diff -- '*.test.ts*'`
  mostra só trocas de nome/import, nenhum número alterado.
- [ ] **Step 4:** Commit `demo: dados com etapas prontas; usina antiga vira FIXTURE_PROJECT`.

### Task 2: Funil pelas etapas das próprias peças e cartão de obra civil opcional

**Files:**
- Modify: `apps/api/src/services/kpis.ts`, `apps/web/src/client/data/Kpis.tsx`
- Test: `apps/api/test/kpis.test.ts`, `apps/web/src/client/data/kpis.test.tsx`

**Interfaces:**
- `stageFunnel(items: ItemCalc[], summary: ProjectSummary)` mantém a assinatura. Rótulos = nomes distintos das
  etapas das peças `equipment` do projeto, ordenados pela posição da etapa (empate: ordem em que aparecem),
  seguidos de `FUNNEL_DONE_LABEL`; cada peça vai para a barra com o **nome** da sua etapa atual (ou
  "Concluído"). Sem peça de equipamento: só a barra "Concluído", com 0.

- [ ] **Step 1:** Testes em `kpis.test.ts`:
  - duas peças com as 4 etapas novas (uma na Fabricação, outra na Montagem e instalação) →
    `[['Fabricação',1],['Transporte e mobilização',0],['Montagem e instalação',1],['Comissionamento e entrega',0],['Concluído',0]]`;
  - peças de `FIXTURE_PROJECT` → rótulos `Projeto, Fabricação, Transporte, Montagem em campo, Testes, Concluído`
    (o teste de funil de `overview.test.ts` continua passando sem mudança).
- [ ] **Step 2:** Implementar; rodar os testes da API.
- [ ] **Step 3:** Teste em `kpis.test.tsx`: com `civil.percent: null` o cartão "Obra civil · galpão" não é
  renderizado; com número, continua. Implementar em `Kpis.tsx`.
- [ ] **Step 4:** Suíte e typecheck verdes. Commit `dados: funil pelas etapas do projeto; cartão de obra civil só com obra civil`.

### Task 3: Orizon — dados, modelo de etapas e 3D

**Files:**
- Modify: `packages/shared/src/constants.ts`, `packages/shared/src/demo.ts`,
  `packages/demo-model/src/plant.ts`
- Test: `packages/shared/test/demo.test.ts` (novo), `packages/demo-model/test/plant.test.ts`,
  `apps/web/src/client/hologram/scene-model.test.ts`

**Interfaces:**
- Consumes: `DemoItem`/`DemoStage`/`DemoTask` (Tarefa 1).
- Produces (em `demo.ts`):
  - `type StepStatus = 'C' | 'A' | 'I' | 'N' | 'X'`
  - `FABRICATION_STEPS: readonly string[]` (os 9 textos de tarefa, na ordem)
  - `fabricationPercent(statuses: StepStatus[]): number`
  - `fabricationTasks(statuses: StepStatus[]): DemoTask[]`
  - `DEMO_PROJECT: DemoProjectData` = Orizon (spec), `DEMO_NO_MODEL_TAGS: readonly string[]` = as 34 tags
    sem forma no 3D da spec, na ordem dos itens: BC-01, MS-01..03, TH-01..03, TP-01..03, PP-01..03,
    VF-01..04, VI-01..03, VD-01..03, VP-01, PV-01, TO-01..03, OS-01, TX-01, CV-01, PN-01, IE-01
- Produces (em `plant.ts`): `DEMO_PLANT` com um nó por item de `DEMO_PROJECT` que não está em
  `DEMO_NO_MODEL_TAGS`, na ordem dos itens, com tag, nome e setor iguais aos do item, seguido das
  ambientações (`CTX-…`), entre elas `CTX-GALPAO` com `lowPick`.

- [ ] **Step 1:** Testes em `demo.test.ts`:
  - `fabricationPercent` para cada combinação de status da tabela da spec dá o "% fab." dela (todas as
    linhas da tabela, inclusive 75, 44, 88 e 20);
  - `fabricationTasks(RS)` → 8 tarefas, `Elemento de máquina (incompleto)` aberta, `Montagem (fábrica)`
    concluída; `fabricationTasks(PN)` → `Detalhamento (em andamento)`, `Montagem (fábrica)`,
    `Elemento de máquina`, todas abertas;
  - `DEMO_PROJECT`: 83 itens; por setor Z1..Z8 = 6, 12, 3, 22, 7, 19, 8, 6; tags na ordem da spec; todo item com as
    4 etapas do modelo `equipment` (nome, peso, visual, campo) e as datas da spec; Fabricação com o %
    do Notion e as demais a 0; % do item = metade do % de fabricação; os 6 marcos; `pendings` vazio;
    nenhum item `civil`.
- [ ] **Step 2:** Rodar: falham. Trocar o modelo `equipment` em `STAGE_TEMPLATES` e escrever a Orizon em
  `demo.ts` (status codificados como na tabela da spec). Rodar: passam.
- [ ] **Step 3:** `plant.test.ts`: as tags rastreadas são os itens fora de `DEMO_NO_MODEL_TAGS`, na ordem, com
  nome e setor iguais; cada tag de `DEMO_NO_MODEL_TAGS` não tem nó; prioridade baixa só em `CTX-GALPAO`;
  continuam valendo "dentro do galpão", "cor hexadecimal em toda face" e "guarda-corpos amarelos" (agora nos
  nós `GP-0n`/`GL-0n`/`GA-0n` em vez de `CT-01`). Rodar: falham.
- [ ] **Step 4:** Reorganizar `plant.ts` pelo mapeamento da spec: dividir por linha os construtores que hoje
  desenham as 3 linhas juntas; a plataforma primária em 3 faixas de z (`[15, 21.7]`, `[21.7, 28.3]`,
  `[28.3, 35]`); guarda-corpos por faixa; estrutura do overband como peça sólida; gaiolas das 4 prensas como
  `GA-01..04`; a aspiração de filmes dividida em `TF-0n`, `VS-0n` e `SC-01` (a torre e os ventiladores do
  topo ficam como ambientação); as esteiras de rejeito em `TR-01` e `TG-01`; o "trommel" vira classificador balístico (mesma carcaça inclinada de `(57.6, 5.6, z)` a
  `(68.2, 8.6, z)`, largura 2,2; sem tambor nem janelas redondas; deck de pás em linhas; painéis azuis e motor
  amarelo mantidos; saída de pesados na ponta baixa); o resto vira ambientação, como diz a spec. Cores do
  modo Projeto pela paleta existente. Rodar `plant.test.ts`: passa.
- [ ] **Step 5:** Ajustar `scene-model.test.ts` às novas tags/setores sem perder nenhum caso que ele cobre
  (inclusive `itemsWithoutNode` com as tags de `DEMO_NO_MODEL_TAGS`).
- [ ] **Step 6:** Conferir no navegador (dev + seed num banco limpo): visão geral, foco em Classificação,
  clique em `CB-01` e em `RS-02`; ficha de `PN-01` no modo Dados sem botão de holograma; gaveta de `FA-01`
  sem data de término da Fabricação e "No prazo". Capturas para o relatório.
- [ ] **Step 7:** Suíte, typecheck e build verdes. Commit `demo: usina Orizon pelos cronogramas oficiais`.

### Task 4: Seed para bancos existentes, testes ponta a ponta e README

**Files:**
- Modify: `apps/api/src/seed/cli.ts`, `apps/web/e2e/client.spec.ts`, `apps/web/e2e/panel.spec.ts`,
  `README.md`
- Test: `apps/api/test/jobs.test.ts` (ou `seed.test.ts` novo)

**Interfaces:**
- `runSeed(db): Promise<{ created: boolean }>`: reaproveita as organizações de demonstração (por nome) e os
  usuários (por e-mail) que já existirem, cria o que faltar, e cria o projeto `ORIZON` se ele não existir
  (`created` = criou o projeto). Não apaga o projeto 0427.

- [ ] **Step 1:** Testes: banco vazio → `{created: true}` e depois `{created: false}` (já existe);
  banco com o seed antigo simulado (as duas organizações, os três usuários e um projeto `0427`) →
  `{created: true}`, nenhum usuário duplicado, o cliente de demonstração tem acesso à `ORIZON` e o líder de
  demonstração é líder dela, o `0427` continua lá.
- [ ] **Step 2:** Implementar; testes da API verdes.
- [ ] **Step 3:** e2e: `0427` → `ORIZON`; `CT-01`/"Cabine de triagem" → `CB-01`/"Classificador balístico 1";
  setor "Catação" → "Classificação"; etapa `Montagem em campo` → `Montagem e instalação`; o resto do roteiro
  igual. Rodar o e2e completo: 15/15, inclusive o de rótulos sem sobreposição (se falhar por causa de
  Classificação × Separação magnética, ajustar o espalhamento de rótulos em `scene-model.ts`, com teste).
- [ ] **Step 4:** README: seção curta "Demonstração Orizon" — de onde vêm os dados (os dois cronogramas), e
  como trocar a demonstração antiga: no PC `pnpm backend:reset` e `pnpm backend`; na VPS
  `docker compose -f infra/docker-compose.prod.yml down -v` e `pnpm prod` (apaga os dados do banco e das
  fotos da demonstração).
- [ ] **Step 5:** Suíte, typecheck, build e e2e verdes. Commit `seed: Orizon em bancos que já têm a demonstração; e2e e README`.
