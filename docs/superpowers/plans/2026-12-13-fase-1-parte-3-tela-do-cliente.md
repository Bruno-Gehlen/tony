# Fase 1 · Parte 3: Tela do cliente (plano de implementação)

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans para executar este plano tarefa por tarefa. Os passos usam caixas de seleção (`- [ ]`) para acompanhamento.

**Objetivo:** entregar a tela do cliente em `apps/web` (Acompanhamento com os modos Holograma e Dados, Fotos e Documentos) e o pacote `@tony/demo-model`, para que a prefeitura entenda 100% do andamento da sua UTM, no desktop ou no celular, com cada mudança do líder aparecendo sem recarregar.

**Arquitetura:**
- **Nenhuma mudança na API.** Tudo vem das rotas da Parte 1, que já aceitam o papel `client` em leitura: `GET /api/projects`, `…/overview`, `…/curve`, `…/feed`, `GET /api/items/:id` (sem notas internas para o cliente), `…/photos`, `…/documents`, `GET /api/documents/:id/download` (redireciona para URL assinada), `…/export.xlsx` e o stream SSE.
- **`@tony/demo-model`** é TypeScript puro, sem Three.js: devolve a usina de demonstração como uma lista de **nós** (tag, nome, zona, faces, linhas). O holograma só conhece esse formato, "nós ligados a itens pela tag", que é o mesmo que um GLB real terá na Fase 2 (§9.4).
- **O holograma é um pedaço carregado sob demanda** (`React.lazy`). O modo Dados, as Fotos e os Documentos não carregam Three.js. O painel da fábrica também passa a ser carregado sob demanda, resolvendo o aviso de tamanho de pacote da Parte 2.
- **A lógica do 3D fica em funções puras** (`scene-model.ts`, `holo-visual.ts`), testadas em Vitest. O componente com WebGL (`HoloCanvas.tsx`) só traduz essas funções para Three.js e é testado de ponta a ponta no Playwright. Os painéis do HUD são DOM comum e são testados com o canvas substituído por um dublê.
- **O estado da tela mora na URL** (`/p/:codigo?modo=dados&item=CT-01&zona=Z3&pintar=status`): recarregar, voltar e compartilhar o link mostram a mesma coisa.

**Stack:** a da Parte 2, mais three 0.187, @react-three/fiber 9.8, @react-three/drei 10.7 (`CameraControls`, `Html`) e @types/three 0.187. Gráficos em SVG próprio, sem biblioteca.

**Spec:** `docs/superpowers/specs/2026-12-13-plataforma-utm-design.md`, em especial §6.1 (Holograma), §6.2 (Dados), §6.3 (navegação e celular), §6.6 (sistema visual), §7.2–7.3 (cálculo e estado visual), §9.2, §9.4 e §9.5. O esboço de referência, visual e de comportamento, é `docs/superpowers/specs/2026-12-13-plataforma-utm/esboco-02-holograma-e-dados.html`; a geometria da usina está nas linhas 440–520 dele.

**Fora desta parte:**
- **Fase 2:** modelo 3D real (GLB) por projeto.
- **Fase 3:** aba Cronograma (Gantt por item), Relatório PDF, resumo diário por e-mail. Nesta parte, a barra superior não mostra a aba Cronograma e o cabeçalho do modo Dados não mostra o botão "Relatório PDF".

## Restrições globais

- Tudo de `## Restrições globais` das Partes 1 e 2 continua valendo (pt-BR, fuso `America/Sao_Paulo`, `formatBR`, `todayInSaoPaulo()`, `displayPercent`/`fmtPct`, `SITUATION_LABEL`, `VISUAL_LABEL`, nenhum identificador de modelo de IA em código, commits ou documentos).
- O front nunca recalcula % de item, zona ou projeto, nem situação, desvio ou estado visual: usa o que a API devolve (`percent`, `plannedPercent`, `situation`, `deviationDays`, `visual`).
- Valor ausente (`null`) aparece como `"—"` em texto; em gráfico, o ponto ou a barra simplesmente não é desenhado (nunca `NaN` num atributo SVG).
- Situação sempre com ícone + rótulo, nunca só cor. Ícones: No prazo `✓`, Atenção `!`, Atrasado `▲`.
- Holograma em verde-lima `--lime` `#c4ec54`.
- Cores do modo **Status** (§6.1): não fabricado `#96a89e`, fabricado/em transporte `#5aa8e8`, em montagem `#e3b33a`, montado `#4fb36d`, testado e pronto `#c8e54a`. Peça sem item ("só contexto"): `#68806f` (`--dim`).
- Cores do modo **Zona**, pela ordem (`position`) da zona, repetindo depois da sexta: `#b9c6be`, `#5aa8e8`, `#9d84ea`, `#45d3c0`, `#e3b33a`, `#e0735a`.
- Escala ordinal de etapas (§6.6): `#586d03` `#70890b` `#88a714` `#a2c51d` `#bce426` `#d0fd20` (Projeto → Concluído).
- Regras de gráfico de §6.2: texto nunca na cor da série; barras ≤ 24 px com ponta arredondada de 4 px; grade em linha fina sólida (`--line`); nunca dois eixos Y; toda informação de tooltip também acessível sem passar o mouse.
- Celular = largura ≤ 760 px (`useIsMobile`): abre no modo Dados; indicadores 2 × 2; tabela vira cartões; Holograma em tela cheia com os painéis numa gaveta que sobe de baixo; rótulos flutuantes só do item selecionado; áreas de toque ≥ 44 px.
- URLs assinadas de fotos valem 10 min (`SIGNED_URL_TTL_SECONDS = 600`): consultas que trazem URLs de foto (`overview`, `feed`, `photos`, `item`) usam `staleTime` de no máximo 5 min, e uma imagem que falha ao carregar pede a consulta de novo uma vez.
- O % nunca é chamado de "medição".

## Foco da revisão

1. **Endereço de projeto que o cliente não pode ver.** `/p/9999` (código inexistente) ou o código de um projeto de outra organização: "Projeto não encontrado." com o link "Voltar aos meus projetos", nunca tela em branco nem dado de outro cliente. Cliente sem nenhum projeto: "Nenhum projeto disponível para o seu acesso." (Tarefa 2)
2. **Notebook sem WebGL ou contexto WebGL perdido.** A tela abre no modo Dados com o aviso "Seu navegador não conseguiu abrir o holograma. Mostrando os dados." e a chave Holograma fica desabilitada; nunca um canvas preto. (Tarefas 3 e 9)
3. **Tempo real com uma peça selecionada.** O líder muda o % do item que o cliente está olhando: o painel de detalhe e o rótulo atualizam, a seleção e a câmera ficam onde estão. Se o item for excluído, o painel fecha e a URL perde o `item`. (Tarefas 8 e 9)
4. **Projeto incompleto.** Item sem planejamento (`plannedPercent`, `forecastEnd`, `situation` nulos), zona sem itens, curva sem pontos, nenhum marco, nenhuma foto: tudo mostra `"—"` ou um estado vazio com texto, e nenhum gráfico desenha `NaN`. (Tarefas 3 a 6)
5. **Item e modelo que não batem.** Item cuja tag não existe na usina de demonstração aparece no modo Dados e na lista da zona com "sem peça no modelo 3D"; nó do modelo sem item aparece em cinza, sem clique; `?item=XYZ` desconhecido é ignorado e removido da URL. (Tarefas 7 e 8)

---

## Estrutura de arquivos

```
packages/demo-model/
  package.json, tsconfig.json
  src/geometry.ts        Vec3, Face, Segment; box, frustum, conveyor, cylinder (porte do esboço 02)
  src/plant.ts           DEMO_PLANT: DemoNode[] (galpão, moega, esteiras, rasga-sacos, trommel, cabine, baias, overband, prensa, contêiner)
  src/index.ts
  test/plant.test.ts
apps/web/src/
  router.tsx                         rotas do cliente; painel da fábrica com `lazy`
  lib/query-keys.ts                  + qk.curve, qk.feed, qk.photoList
  lib/realtime.ts                    invalidationFor também invalida curve e feed
  lib/webgl.ts                       hasWebGL2()
  client/ClientLayout.tsx            barra superior, resolução do código, stream
  client/ProjectPicker.tsx           /p: lista, redireciona quando há um só, vazio
  client/use-client-project.ts       useClientProject(): { projectId, code, overview }
  client/tracking/TrackingPage.tsx   escolhe o modo; tecla D; transição
  client/tracking/use-tracking-url.ts  estado na URL (modo, item, zona, pintar)
  client/charts/scale.ts             escalas lineares e de tempo, ticks de mês
  client/charts/{Spark,SCurve,ZoneGauges,StageFunnel,FieldSchedule}.tsx
  client/data/DataView.tsx           página rolável do modo Dados
  client/data/{DataHeader,Kpis,Milestones,ItemsTable,ItemCards,Pendings,FeedList,FeedDialog}.tsx
  client/detail/ItemDetailPanel.tsx  usado no HUD e na gaveta de reserva do modo Dados
  client/detail/ZoneDetailPanel.tsx
  client/hologram/HologramView.tsx   HUD (painéis) + <HoloCanvas> carregado sob demanda
  client/hologram/HoloCanvas.tsx     único arquivo com WebGL (r3f)
  client/hologram/scene-model.ts     funções puras: nós ↔ itens, enquadramento, clique, rótulos
  client/hologram/holo-visual.ts     funções puras: estado visual → parâmetros do material
  client/hologram/holo-material.ts   ShaderMaterial do holograma
  client/hologram/panels/{SummaryPanel,FeedPanel,Legend,PaintControls}.tsx
  client/photos/{PhotosPage,PhotoViewer}.tsx
  client/documents/DocumentsPage.tsx
  client/client.module.css, hologram/hud.module.css
test/client.tsx                      renderClient(): MSW com overview/curve/feed/projects do cliente
e2e/client.spec.ts                   fluxo do cliente + tempo real com o líder
```

A pasta `client/ClientPlaceholder.tsx` da Parte 2 é apagada na Tarefa 2.

---

### Task 1: Pacote `@tony/demo-model`

**Arquivos:**
- Criar: `packages/demo-model/{package.json,tsconfig.json,src/geometry.ts,src/plant.ts,src/index.ts,test/plant.test.ts}`
- Modificar: `apps/web/package.json` (dependência `"@tony/demo-model": "workspace:*"`)

**Interfaces:**
- Produz:
  - `type Vec3 = { x: number; y: number; z: number }`, `type Face = Vec3[]` (polígono convexo, 3 ou mais vértices), `type Segment = [Vec3, Vec3]`.
  - `interface DemoNode { tag: string; name: string; zoneCode: string; lowPick: boolean; faces: Face[]; lines: Segment[] }`.
  - `const DEMO_PLANT: readonly DemoNode[]`, um nó por item de `DEMO_PROJECT.items` (tags idênticas), na ordem de lá.
  - `function nodeBounds(node: DemoNode): { min: Vec3; max: Vec3 }`.
- Unidades: metros; o galpão ocupa x 0–44, z 0–20, cumeeira em y 11,5 (como no esboço).

- [ ] **Passo 1: testes que falham** em `test/plant.test.ts`.

```ts
it('tem exatamente um nó por item da demonstração, com a mesma tag e zona', ...)
// DEMO_PLANT.map(n => n.tag) toEqual DEMO_PROJECT.items.map(i => i.tag); zoneCode igual ao `zone` do item
it('só o galpão tem prioridade baixa de clique', ...)
// DEMO_PLANT.filter(n => n.lowPick).map(n => n.tag) toEqual ['CIV-01']
it('toda peça fica dentro do galpão e acima do chão', ...)
// para cada nó: nodeBounds min.x >= 0, max.x <= 44, min.z >= 0, max.z <= 20, min.y >= 0, max.y <= 11.5
it('nenhuma coordenada é NaN e toda face tem ao menos 3 vértices', ...)
it('box gera 6 faces de 4 vértices', ...)
```

- [ ] **Passo 2:** `pnpm vitest run packages/demo-model` → falha (pacote vazio).
- [ ] **Passo 3:** portar `prism`, `box`, `frustum`, `conveyor`, `cylinder` (14 lados) e as peças `galpao`, `trommel`, `cabine`, `baias`, `overband`, `prensa` e as coordenadas de `ITEMS[].geo` das linhas 440–520 do esboço 02, sem mudar números. O nó `BR-01` é o das baias (no esboço a tag é `BR-01…06`). `package.json` igual ao de `@tony/shared` (`exports: { ".": "./src/index.ts" }`, script `typecheck`), com `@tony/shared` como dependência só de teste.
- [ ] **Passo 4:** `pnpm vitest run packages/demo-model` e `pnpm typecheck` passam.
- [ ] **Passo 5:** `git commit -m "feat(demo-model): usina de demonstração como nós ligados a itens pela tag"`

---

### Task 2: Estrutura do cliente: rotas, seletor de projeto e barra superior

**Arquivos:**
- Criar: `apps/web/src/client/{ClientLayout,ProjectPicker}.tsx`, `client/use-client-project.ts`, `client/client.module.css`, `apps/web/test/client.tsx`, `client/client-shell.test.tsx`
- Modificar: `router.tsx`, `lib/query-keys.ts`, `lib/realtime.ts` (+ `realtime.test.tsx`), `admin/projects/ProjectLayout.tsx` (link "Ver tela do cliente")
- Apagar: `client/ClientPlaceholder.tsx`

**Interfaces:**
- Rotas:
  - `/p` → `ProjectPicker`;
  - `/p/:codigo` → `ClientLayout`, com os filhos: índice `TrackingPage` (Tarefa 3; nesta tarefa, um `<p>` provisório), `fotos` → `PhotosPage`, `documentos` → `DocumentsPage` (Tarefa 10; provisórios até lá).
  - Todas sob `RequireRole roles={['client','leader','admin']}`: a fábrica também pode ver a tela do cliente.
  - As rotas `/admin/**` passam a usar `lazy: () => import('./admin/routes')`, com `admin/routes.tsx` exportando os filhos atuais sem mudança de comportamento.
- `useClientProject(): { projectId: string; code: string; overview: UseQueryResult<OverviewResponse, ApiError> }`. O código vem de `:codigo`, e o `id` sai da lista `qk.projects`. Exportado também `ClientProjectContext`, para os filhos não buscarem de novo.
- `qk.curve(id) = ['project', id, 'curve']`, `qk.feed(id) = ['project', id, 'feed']`, `qk.photoList(id, filters) = ['project', id, 'photos', 'list', filters]` (prefixo comum com `qk.photos(id)`, para o tempo real pegar).
- `invalidationFor`: `item` passa a invalidar também `qk.curve` e `qk.feed`; `feed` invalida `qk.overview` e `qk.feed`; `milestones` e `pendings` também `qk.curve` (o marco final muda a entrega prevista).

**Comportamento decidido:**
- **`ProjectPicker`:** 0 projetos → "Nenhum projeto disponível para o seu acesso." com "Sair"; 1 projeto → `Navigate` para `/p/<código>` (replace); 2 ou mais → lista de cartões (código, nome, cidade/UF, status).
- **`ClientLayout`:** código que não está na lista (inexistente ou de outra organização) → "Projeto não encontrado." + link "Voltar aos meus projetos" (`/p`). Erro de rede sem dados → mensagem da API + "Tentar de novo"; com dados, mantém a tela e mostra `<StaleNotice/>`.
- **Barra superior**, da esquerda para a direita:
  - marca "tony · Obras";
  - abas Acompanhamento | Fotos | Documentos (`NavLink`);
  - espaço reservado à direita para a chave Holograma | Dados (preenchido pela Tarefa 3, só na aba Acompanhamento);
  - seletor de projeto (um `<select>` só se houver 2 ou mais; troca para `/p/<código>` mantendo a aba);
  - para admin/líder, o link "Painel" (`/admin/projetos/<id>/itens`);
  - "Sair".
- No celular, as abas viram uma linha rolável abaixo da marca, e o seletor e "Sair" vão para um menu `⋯`.
- `useProjectStream(projectId)` é chamado no `ClientLayout`; "Reconectando…" aparece como no painel.
- `ProjectLayout` do admin ganha o link "Ver tela do cliente" → `/p/<código>`.

- [ ] **Passo 1: testes que falham** (`client-shell.test.tsx`, com `renderWithDataRouter` e MSW).

```ts
it('cliente com um projeto vai direto para /p/0427', ...)
it('cliente com dois projetos vê a lista e escolhe um', ...)
it('cliente sem projetos vê "Nenhum projeto disponível para o seu acesso."', ...)
it('código desconhecido mostra "Projeto não encontrado." e o link para /p', ...)
// GET /api/projects devolve só 0427; rota /p/9999
it('seletor de projeto aparece só com 2 ou mais e mantém a aba ao trocar', ...)
// em /p/0427/fotos, escolher 0533 → /p/0533/fotos
it('admin vê o link "Painel"; cliente não', ...)
it('falha de rede com dados já carregados mantém a tela e mostra o aviso', ...)
```

Em `realtime.test.tsx`: `invalidationFor(P, {type:'item', itemId:'i'})` contém `qk.curve(P)` e `qk.feed(P)`; `{type:'milestones'}` contém `qk.curve(P)`.

- [ ] **Passo 2:** `pnpm vitest run apps/web/src/client apps/web/src/lib/realtime.test.tsx` → falha.
- [ ] **Passo 3:** implementar. `test/client.tsx` exporta `renderClient(route, { user?, overview?, projects? })`, que registra os handlers MSW de `projects`, `overview`, `curve`, `feed`, `photos`, `documents` e `stream` (um `EventSource` falso que não emite nada) e chama `renderWithDataRouter`.
- [ ] **Passo 4:** `pnpm vitest run apps/web` e `pnpm typecheck` passam; `pnpm --filter @tony/web build` não mostra mais o aviso de tamanho para o pacote de entrada.
- [ ] **Passo 5:** `git commit -m "feat(web): estrutura da tela do cliente, seletor de projeto e painel carregado sob demanda"`

---

### Task 3: Acompanhamento: modos, URL e topo do modo Dados

**Arquivos:**
- Criar: `client/tracking/{TrackingPage.tsx,use-tracking-url.ts}`, `lib/webgl.ts`, `client/data/{DataView,DataHeader,Kpis}.tsx`, `client/charts/{scale.ts,Spark.tsx}`, testes `tracking.test.tsx`, `charts/scale.test.ts`, `data/kpis.test.tsx`

**Interfaces:**
- `useTrackingUrl(): { mode: 'holo' | 'dados'; itemTag: string | null; zoneCode: string | null; paint: 'holo' | 'status' | 'zona'; setMode(m): void; selectItem(tag: string | null, opts?: { mode?: 'holo' | 'dados' }): void; selectZone(code: string | null): void; setPaint(p): void }`.
  - Parâmetros: `modo` (`dados` ou ausente = holo), `item`, `zona`, `pintar` (`status`, `zona` ou ausente = holo). Selecionar item limpa `zona` e vice-versa.
  - Mudanças de seleção usam `replace`; a troca de modo usa `push`, para "voltar" desfazer a troca.
- `hasWebGL2(): boolean`: cria um canvas e pede `webgl2`; resultado guardado em módulo.
- `linearScale(domain: [number, number], range: [number, number]): (v: number) => number`; `timeScale(start: IsoDate, end: IsoDate, range): (d: IsoDate) => number`; `monthTicks(start: IsoDate, end: IsoDate): { date: IsoDate; label: string }[]` (rótulos `jun`, `jul`… e `jan/27` na virada do ano, como no esboço).

**Comportamento decidido:**
- **Modo inicial**, nesta ordem:
  1. `?modo=dados` → Dados;
  2. holograma indisponível → Dados com aviso. Indisponível quer dizer `!hasWebGL2()` ("Seu navegador não conseguiu abrir o holograma. Mostrando os dados.") ou `overview.project.showDemoModel === false` ("O modelo 3D desta usina ainda não está disponível."). Nos dois casos, a opção Holograma da chave fica desabilitada com o motivo no `title`;
  3. celular sem `modo` na URL → Dados;
  4. senão, Holograma.
- **Chave Holograma | Dados** na barra superior (portal no espaço da Tarefa 2), com a opção ativa preenchida em lima. A tecla **D** alterna, exceto com o foco num campo de texto ou num `select`.
- **Transição:** o holograma esmaece (`opacity` 0, 300 ms) e os painéis do Dados sobem (`translateY(12px)` → 0, 300 ms). Com `prefers-reduced-motion`, sem animação.
- O `HologramView` fica montado depois da primeira vez, escondido com `hidden` e `active={false}`, para a câmera não reiniciar. Nesta tarefa ele é um provisório; a Tarefa 8 o implementa.
- **`DataHeader`:**
  - cliente · código;
  - nome do projeto;
  - "Situação em dd/mm/aaaa · última atualização há …", com `lastUpdateAt` e `fmtRelative`; sem valor → "· sem atualizações ainda";
  - botão **Planilha**: um `<a href="/api/projects/:id/export.xlsx" download>`.
- **`Kpis`**, 5 cards conforme §6.2 item 2, com os dados de `overview.kpis`:
  - **Progresso geral:** `fmtPct`, desvio "−5 p.p. vs. planejado" (sinal sempre visível; `null` → "—") e `Spark` com `spark`;
  - **Entrega prevista:** data, "+4 d vs. contrato" (`fmtDeviation`), "faltam 96 dias";
  - **Equipamentos montados:** "x de N", "n em montagem · m a caminho";
  - **Obra civil · galpão:** % e `remaining` em lista (no máximo 3);
  - **Pendências do cliente:** quantas abertas e "n vencem em 7 dias".
- `Spark`: SVG 120 × 32, linha lima, sem eixos, `aria-label` com o primeiro e o último valor; com menos de 2 pontos, não desenha nada.

- [ ] **Passo 1: testes que falham.**

```ts
// tracking.test.tsx
it('desktop sem parâmetro abre no Holograma; ?modo=dados abre no Dados', ...)
it('celular sem parâmetro abre no Dados', ...)          // matchMedia (max-width: 760px) = true
it('sem WebGL abre no Dados com o aviso e a opção Holograma desabilitada', ...)  // vi.mock('../../lib/webgl')
it('showDemoModel=false abre no Dados com "O modelo 3D desta usina ainda não está disponível."', ...)
it('tecla D alterna o modo, mas não quando o foco está num campo de texto', ...)
it('selecionar item tira a zona da URL e vice-versa', ...)
// scale.test.ts
it('monthTicks de 2026-06-02 a 2027-03-15 começa em jun e marca jan/27', ...)
it('linearScale com domínio degenerado [5,5] devolve o meio do intervalo, nunca NaN', ...)
// kpis.test.tsx
it('mostra 74%, "−4 p.p. vs. planejado", 19/03/2027, "+4 d vs. contrato", "faltam 96 dias"', ...)   // overviewFixture
it('com kpis nulos mostra "—" e não desenha o minigráfico', ...)
```

- [ ] **Passo 2:** `pnpm vitest run apps/web/src/client` → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** `pnpm vitest run apps/web` e `pnpm typecheck` passam.
- [ ] **Passo 5:** `git commit -m "feat(web): modos Holograma e Dados com estado na URL, cabeçalho e indicadores"`

---

### Task 4: Curva S e marcos do contrato

**Arquivos:**
- Criar: `client/charts/SCurve.tsx`, `client/data/Milestones.tsx`, testes `charts/scurve.test.tsx`, `data/milestones.test.tsx`
- Modificar: `client/data/DataView.tsx`

**Interfaces:**
- `<SCurve points={CurvePoint[]} today={IsoDate} contractDelivery={IsoDate | null} />`, com os dados de `GET …/curve` (`qk.curve`).

**Comportamento decidido** (§6.2 item 3):
- Eixo Y de 0 a 100% com linhas de grade em 0, 25, 50, 75 e 100; eixo X por `monthTicks`.
- Linha **realizada** em lima com área suave (lima 12%) até o último ponto com `actual` não nulo; linha **planejada** em `--plan`.
- Linhas verticais de referência "Hoje" e "Contrato" (esta só se `contractDelivery` existir), com rótulos em `--muted`.
- Rótulos só no ponto de hoje, por exemplo "74% realizado" e "78% planejado".
- **Passar o mouse** (ou mover o foco com ← e →, com o gráfico focável) mostra uma linha vertical na semana mais próxima e um quadro com: data, realizado, planejado e diferença em p.p.
- **"Ver tabela"** troca o gráfico por uma tabela mensal (último ponto de cada mês: mês, planejado, realizado, diferença); o botão vira "Ver gráfico".
- Sem pontos → "A curva aparece quando o planejamento do projeto for preenchido."
- **Marcos:** um por linha, ordenados por `position`. Mostram ícone + rótulo (`done` "Concluído" ✓, `on_track` "No prazo" ●, `at_risk` "Em risco" ▲), nome, observação, e "realizado dd/mm/aaaa" ou "previsto dd/mm/aaaa" (`forecastDate ?? plannedDate`). Sem marcos → "Nenhum marco cadastrado."

- [ ] **Passo 1: testes que falham.**

```ts
it('desenha as duas séries e as linhas Hoje e Contrato', ...)        // paths com data-series="actual"/"planned"
it('ponto com actual nulo encerra a linha realizada sem NaN', ...)   // nenhum atributo contém "NaN"
it('Ver tabela mostra uma linha por mês com planejado, realizado e diferença', ...)
it('setas do teclado movem o cursor e o quadro mostra a semana', ...)
it('sem pontos mostra o texto de estado vazio', ...)
it('marco em risco mostra ▲ "Em risco" e a data prevista', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** `pnpm vitest run apps/web` passa.
- [ ] **Passo 5:** `git commit -m "feat(web): curva planejado × realizado e marcos do contrato"`

---

### Task 5: Progresso por zona, equipamentos por etapa e cronograma de campo

**Arquivos:**
- Criar: `client/charts/{ZoneGauges,StageFunnel,FieldSchedule}.tsx`, teste `charts/zones-funnel-schedule.test.tsx`
- Modificar: `client/data/DataView.tsx`

**Comportamento decidido** (§6.2 itens 5–7):
- **ZoneGauges:** uma linha por zona de `overview.zones`, com:
  - código · nome e `fmtPct`;
  - barra (realizado, lima) com um traço vertical em `plannedPercent`;
  - subtítulo "n itens · x p.p. atrás" quando realizado < planejado em 1 ou mais, ou "n itens · em dia" (singular "1 item").
  - A diferença aparece também como texto, então o detalhe "ao passar o mouse" é só um `title` redundante.
  - Zona com `percent` nulo: barra vazia e "—".
- **StageFunnel:** barras horizontais na ordem de `overview.stageFunnel`, coloridas pela escala ordinal, com o valor na ponta.
  - Cada barra é um botão: clicar ou dar Enter abre logo abaixo a lista dos itens (tag · nome, a partir de `itemIds`); clicar de novo fecha.
  - Passar o mouse mostra a mesma lista num `title`.
- **FieldSchedule:** uma linha por zona, com o eixo de tempo de `monthTicks` entre o menor início e o maior término. Cada linha tem quatro faixas:
  - **planejado:** de `plannedStart` a `plannedEnd`, lima 16%;
  - **executado:** de `actualStart` até o menor entre hoje e `forecastEnd`, lima sólido;
  - **previsão:** de hoje a `forecastEnd`, lima 45%;
  - **além do prazo:** de `plannedEnd` a `forecastEnd`, quando `forecastEnd > plannedEnd`, em âmbar `#fbb315`, desenhado por cima.
  - À direita: ícone + rótulo de situação, "término dd/mm" e desvio (`fmtDeviation`). Linha vertical "Hoje".
  - Faixa com alguma ponta nula não é desenhada.

- [ ] **Passo 1: testes que falham.**

```ts
it('zona Catação mostra 74%, traço em 78% e "1 item · 4 p.p. atrás"', ...)   // valores do overviewFixture
it('zona sem itens mostra "—" e "0 itens · em dia" sem NaN', ...)
it('clicar na barra Montagem lista os itens dela; clicar de novo esconde', ...)
it('cronograma desenha o trecho além do prazo só quando a previsão passa do planejado', ...)
it('faixa com data nula não é desenhada e nenhum atributo contém NaN', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): progresso por zona, equipamentos por etapa e cronograma de campo"`

---

### Task 6: Tabela de itens, pendências e atualizações

**Arquivos:**
- Criar: `client/data/{ItemsTable,ItemCards,Pendings,FeedList,FeedDialog}.tsx`, `client/detail/ItemDetailPanel.tsx`, testes `data/items-table.test.tsx`, `data/feed.test.tsx`, `detail/item-detail.test.tsx`
- Modificar: `client/data/DataView.tsx`

**Interfaces:**
- `<ItemDetailPanel projectId itemId onClose onShowInData? onShowInHologram? />`.
  - Busca `GET /api/items/:id` (`qk.item`) e as 3 fotos mais recentes por `GET …/photos?itemId=…&limit=3` (`qk.photoList(id, { itemId, limit: 3 })`).
  - Item que a API devolve como 404 (excluído) chama `onClose()`.
  - A Tarefa 8 reaproveita este componente no HUD.
- `<FeedList entries={FeedItem[]} />` e `<FeedDialog projectId />` (paginado por `nextBefore`, 20 por página, botão "Carregar mais").

**Comportamento decidido** (§6.2 itens 8–10):
- **Tabela:**
  - busca por tag ou nome, sem diferenciar maiúsculas nem acentos;
  - filtros por zona e por situação (Todas, No prazo, Atenção, Atrasado);
  - ordenação clicando no cabeçalho (item, zona, progresso, término, situação; o segundo clique inverte), com `aria-sort`;
  - colunas de §6.2 item 8; a etapa atual aparece como bolinhas (uma por etapa: cheia = 100%, meia = em andamento, vazia = 0) seguidas do nome;
  - "atualizado" usa `fmtRelative(updatedAt)`;
  - os filtros não vão para a URL.
- **Clique na linha ou em "◈ Ver":** com holograma disponível, `selectItem(tag, { mode: 'holo' })`. Sem holograma (sem WebGL ou sem modelo), "◈ Ver" some, e o clique abre o `ItemDetailPanel` numa gaveta à direita do próprio modo Dados. Assim, tudo que o holograma mostra continua alcançável (anti-objetivo de §3).
- **Linha destacada:** chegando com `?modo=dados&item=CT-01` (vindo de "Ver nos dados →"), a linha fica destacada (`--card2`), é rolada até o centro e recebe o foco.
- **Celular:** a tabela vira `ItemCards`, com os mesmos filtros.
- **Pendências:** título, responsável, prazo e situação, com estes rótulos:
  - aberta → "Aberta";
  - aberta e `dueSoon` → "Vence em breve" (!);
  - aberta e `overdue` → "Vencida" (▲);
  - concluída → "Concluída" (✓).
  - As abertas vêm primeiro, por prazo.
- **Atualizações recentes:** hora (`fmtRelative`), "tag · item", `summary`, `clientNote` em itálico e miniaturas. "Ver todas" abre o `FeedDialog`.
- **`ItemDetailPanel`** (§6.1), com:
  - zona · tag; nome; selo do estado visual (`VISUAL_LABEL`); % grande + barra;
  - **etapas:** bolinha, nome, e "concluída" / "previsão dd/mm" (em andamento, `forecastEnd`) / "prevista dd/mm" (a fazer, `plannedEnd`), além do %;
  - **o que já foi feito** (`tasks.done`) e **o que falta** (`tasks.todo`);
  - a última nota para o cliente, se houver;
  - **fotos recentes** (3, com data e "Fábrica"/"Obra"; clicar abre o `PhotoViewer` da Tarefa 10, ou, até lá, a foto média numa nova aba);
  - "atualizado há…"; os links "Ver nos dados →" / "◈ Ver no holograma", conforme o contexto.

- [ ] **Passo 1: testes que falham.**

```ts
it('busca "cabine" e "CABINE" e "cabíne" acha CT-01', ...)
it('filtro Atrasado mostra só itens late; ordenar por progresso inverte no segundo clique e marca aria-sort', ...)
it('clique na linha muda para o holograma com ?item=CT-01', ...)
it('sem holograma, o clique abre o detalhe numa gaveta e "◈ Ver" não aparece', ...)
it('?modo=dados&item=CT-01 destaca a linha e dá foco a ela', ...)
it('item sem planejamento mostra "—" em término e situação', ...)
it('pendência vencida mostra ▲ "Vencida" e vem antes das concluídas', ...)
it('Ver todas carrega a primeira página e "Carregar mais" usa nextBefore', ...)
it('detalhe mostra etapas com "concluída" / "previsão 25/01" / "prevista 20/01"', ...)
it('detalhe de item excluído (404) chama onClose', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): tabela de itens, detalhe do item, pendências e atualizações no modo Dados"`

---

### Task 7: Modelo da cena do holograma (funções puras)

**Arquivos:**
- Criar: `client/hologram/{scene-model.ts,holo-visual.ts}`, testes `hologram/scene-model.test.ts`, `hologram/holo-visual.test.ts`

**Interfaces:**
- `interface SceneNode { tag: string; itemId: string | null; zoneId: string | null; zoneIndex: number; name: string; lowPick: boolean; visual: VisualState | 'context'; percent: number | null; center: Vec3; radius: number; anchor: Vec3; node: DemoNode }`.
- `buildScene(plant: readonly DemoNode[], overview: OverviewResponse): { nodes: SceneNode[]; zones: SceneZone[]; itemsWithoutNode: string[] }`.
  - Liga nó a item pela tag. Um nó sem item vira `visual: 'context'`, com `itemId: null`. Um item sem nó entra em `itemsWithoutNode`, com os ids.
  - `zoneIndex` = posição da zona entre as zonas do projeto, ordenadas por `position`.
  - `anchor` = topo da caixa + 1,2 m.
- `interface SceneZone { id: string; code: string; name: string; index: number; percent: number | null; center: Vec3; radius: number; anchor: Vec3 }`, que junta as caixas dos nós da zona. Uma zona sem nó não entra.
- `pickTarget(hits: { tag: string; distance: number }[], nodes: SceneNode[]): string | null`:
  - descarta os nós `context`;
  - fica com o hit mais próximo que não seja `lowPick`;
  - se só sobrarem `lowPick`, fica com o mais próximo deles;
  - sem hits, devolve `null`.
- `frame(target: { center: Vec3; radius: number }, fovDeg: number, aspect: number): { position: Vec3; target: Vec3 }`: distância que enquadra a esfera com 15% de folga, olhando de cima e de lado (azimute 35°, elevação 30°).
- `labelsFor(state: { selectedItemTag: string | null; selectedZoneCode: string | null; mobile: boolean }, scene): { key: string; anchor: Vec3; title: string; value: string; tone: 'zone' | 'item' | 'selected' }[]`:
  - **visão geral:** um rótulo por zona, `"Z3 · CATAÇÃO"` + `"74%"` (nome em maiúsculas);
  - **zona selecionada:** um por item da zona;
  - **item selecionado:** só ele;
  - **celular:** só o item selecionado.
- `visualParams(v: VisualState | 'context', paint: 'holo' | 'status' | 'zona', zoneIndex: number, state: { hovered: boolean; dimmed: boolean }): { color: string; fill: number; edge: number; dashed: boolean; pulse: boolean; glow: boolean }`. Na pintura `holo`:

| v | color | fill | edge | dashed | pulse | glow |
|---|---|---|---|---|---|---|
| outline | `#c4ec54` | 0 | 0.55 | sim | não | não |
| translucent | `#c4ec54` | 0.10 | 0.8 | não | não | não |
| assembling | `#c4ec54` | 0.22 | 0.95 | não | sim | não |
| assembled | `#c4ec54` | 0.55 | 1 | não | não | não |
| tested | `#c4ec54` | 0.75 | 1 | não | não | sim |
| context | `#68806f` | 0.04 | 0.35 | não | não | não |

  - Na pintura `status`, `color` vem das cores de status das Restrições globais, e o resto da tabela fica igual.
  - Na pintura `zona`, `color` vem da paleta de zonas por `zoneIndex % 6`.
  - `hovered` soma 0.15 a `fill` e põe `edge` em 1.
  - `dimmed` multiplica `fill` e `edge` por 0.25.
  - Os valores são limitados a [0, 1].

- [ ] **Passo 1: testes que falham.**

```ts
it('liga os 13 nós da demonstração aos 13 itens de demoOverview() pela tag', ...)
// demoOverview(): helper do próprio teste, overviewFixture com um item por DEMO_PROJECT.items (mesma tag e zona)
it('item sem nó vai para itemsWithoutNode; nó sem item vira context sem itemId', ...)
it('clique atravessa o galpão: hits [CIV-01 d=5, CT-01 d=9] → CT-01', ...)
it('só o galpão no raio → CIV-01; só context → null', ...)
it('frame enquadra a esfera: distância cresce com o raio e o alvo é o centro', ...)
it('visão geral tem um rótulo por zona "Z3 · CATAÇÃO" "74%"; no celular, nenhum sem seleção', ...)
it('visualParams holo/tested acende; status/assembling é âmbar #e3b33a e pulsa; zona usa a cor pelo índice', ...)
it('dimmed reduz fill e edge a 25%', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.
- [ ] **Passo 5:** `git commit -m "feat(web): modelo da cena do holograma em funções puras"`

---

### Task 8: HUD do holograma (painéis, sem WebGL)

**Arquivos:**
- Criar: `client/hologram/HologramView.tsx`, `client/hologram/panels/{SummaryPanel,FeedPanel,Legend,PaintControls}.tsx`, `client/detail/ZoneDetailPanel.tsx`, `client/hologram/hud.module.css`, teste `hologram/hud.test.tsx`
- Modificar: `client/tracking/TrackingPage.tsx` (usa `lazy(() => import('../hologram/HologramView'))`)

**Interfaces:**
- `HologramView` recebe `{ projectId, overview, active: boolean }`, lê e escreve `useTrackingUrl` e monta `<HoloCanvas>` (Tarefa 9) por `lazy` com estas props:
  - `scene`;
  - `paint`;
  - `selected: { kind: 'item' | 'zone'; key: string } | null`;
  - `hoveredTag`;
  - `onHover(tag | null)`, `onPick(tag | null)`;
  - `active`;
  - `mobile`;
  - `onContextLost()`.
- Nos testes, `vi.mock('./HoloCanvas', …)` troca o canvas por um dublê com botões `pick:<tag>`, `pick:vazio` e `hover:<tag>`.

**Comportamento decidido** (§6.1):
- **Topo-esquerda (`SummaryPanel`):**
  - cliente · projeto; nome;
  - anel SVG com o % geral (lima sobre `--line`);
  - `statusLabel`;
  - "Entrega dd/mm/aaaa · faltam n dias · +4 d vs. contrato".
  - **Lista de zonas** (código, nome, barra, %): clicar seleciona a zona.
  - Os itens de `itemsWithoutNode` aparecem no painel da zona com a nota "sem peça no modelo 3D".
- **Topo-direita (`FeedPanel`):** as 3 atualizações mais recentes; some quando há seleção.
- **Baixo-esquerda (`Legend`):** muda com a pintura.
  - `holo`: os 5 estados, com uma amostra do traço/preenchimento e `VISUAL_LABEL`;
  - `status`: as 5 cores;
  - `zona`: as zonas com as cores;
  - em todos, "Peça sem acompanhamento" para `context`.
- **Baixo-centro (`PaintControls`):** "Pintar por" Holograma | Status | Zona, e "⟲ Visão geral" (limpa a seleção).
- **Direita, com seleção:**
  - item → `ItemDetailPanel` (Tarefa 6) com "Ver nos dados →" = `selectItem(tag, { mode: 'dados' })`;
  - zona → `ZoneDetailPanel`, com % da zona, lista dos itens (nome, tag, ícone de situação, %) e clique no item.
- **Esc** limpa a seleção. Pick no vazio também limpa. Pick num nó `context` não faz nada (`pickTarget` já devolve `null`).
- **Aviso "modelo ilustrativo"** discreto no canto inferior direito, sempre (na Fase 1 toda usina é a de demonstração).
- **Celular:** o holograma ocupa a tela abaixo da barra. O `SummaryPanel` fica recolhido num botão "Zonas", e os painéis de zona e item viram uma gaveta que sobe de baixo (até 70% da altura, com alça e "Fechar"). Legenda e `FeedPanel` não aparecem.
- **Item da URL que não existe** no projeto: some da URL (`selectItem(null)`) sem erro.
- **Contexto WebGL perdido** (`onContextLost`): muda para Dados e mostra o aviso de §Foco 2.
- Os cantos dos painéis têm cantoneiras HUD (pseudo-elementos com borda lima de 10 px).

- [ ] **Passo 1: testes que falham.**

```ts
it('mostra o anel com 74% e as zonas; clicar em Catação põe ?zona=Z3 e abre o painel da zona', ...)
it('pick:CT-01 põe ?item=CT-01, abre o detalhe e esconde as atualizações', ...)
it('Esc e pick:vazio limpam a seleção', ...)
it('Ver nos dados → muda para ?modo=dados&item=CT-01', ...)
it('trocar "Pintar por" para Status troca a legenda pelas cores de status', ...)
it('?item=XYZ desconhecido é retirado da URL', ...)
it('tempo real: overview novo com CT-01 em 80% atualiza o detalhe sem perder a seleção', ...)
it('item excluído enquanto selecionado fecha o painel e tira o item da URL', ...)
it('celular: zonas num botão e detalhe em gaveta inferior', ...)
it('onContextLost muda para o modo Dados com o aviso', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** `pnpm vitest run apps/web` passa.
- [ ] **Passo 5:** `git commit -m "feat(web): painéis do holograma, detalhe da zona e gaveta no celular"`

---

### Task 9: HoloCanvas (Three.js) e teste de ponta a ponta do holograma

**Arquivos:**
- Criar: `client/hologram/{HoloCanvas.tsx,holo-material.ts}`, `e2e/client.spec.ts`
- Modificar: `apps/web/package.json` (three, @react-three/fiber, @react-three/drei, @types/three), `e2e/playwright.config.ts` (`testMatch: ['panel.spec.ts', 'client.spec.ts']`)

**Interfaces:**
- Consome: `SceneNode`, `SceneZone`, `pickTarget`, `frame`, `labelsFor`, `visualParams` (Tarefa 7) e as props de `HoloCanvas` (Tarefa 8).
- Cada rótulo HTML recebe `data-holo-label="<tag ou código da zona>"`, e o elemento do canvas, `data-testid="holo-canvas"`. É assim que o Playwright encontra a posição na tela de uma peça.

**Comportamento decidido** (§6.1, §6.6, §9.2, §9.5):
- **Geometria:** cada `DemoNode` vira um `BufferGeometry` de triângulos (faces triangularizadas em leque) para o preenchimento e um `LineSegments` com as `lines` mais as arestas das faces (`EdgesGeometry` com limiar de 20°). `dashed` usa `LineDashedMaterial` (traço 0,4 m, espaço 0,25 m).
- **Material** (`holo-material.ts`): `ShaderMaterial` com mistura aditiva, `depthWrite: false`, borda por fresnel, linhas de varredura horizontais finas que descem devagar, e os uniforms `uColor`, `uFill`, `uPulse` (0/1) e `uGlow` (0/1).
  - O pulso oscila `fill` entre 60% e 100% a 1,2 Hz.
  - O brilho de "testado e pronto" é uma segunda casca do mesmo nó, escalada 1,03, com fresnel mais forte. Bloom de pós-processamento **não** é usado: custa caro em vídeo integrado.
- **Cena:** fundo transparente sobre `--bg`, vinheta CSS e linhas de varredura CSS por cima, grade no chão (`gridHelper` em `--line`) e anel de projeção sob a usina com um feixe girando (uma volta a cada 8 s).
- **Câmera:**
  - drei `CameraControls`: arrastar gira, a roda aproxima e afasta;
  - azimute livre, polar limitado a 10°–85°, distância 12–120 m;
  - voo suave de 0,8 s com `frame()` ao selecionar item ou zona; "Visão geral" volta ao enquadramento da usina inteira;
  - **giro automático** a 3°/s quando não há seleção e ninguém mexe há 5 s.
- **Clique e passar o mouse:**
  - raycast em todos os preenchimentos; `pickTarget` decide;
  - clique conta só se o ponteiro andou menos de 5 px desde o `pointerdown` (arrastar não seleciona);
  - passar o mouse destaca a peça (`hovered`) e mostra o rótulo flutuante "nome · %";
  - com seleção, os nós fora dela ficam `dimmed`.
- **Rótulos:** `Html` do drei, um por entrada de `labelsFor`, com `pointer-events: none`.
- **Materialização** na abertura: cada nó entra com `fill` e `edge` de 0 ao valor final em 300 ms, com início escalonado pela ordem dos nós, terminando em cerca de 1,5 s. Com `prefers-reduced-motion`, sem animação.
- **Desempenho:**
  - `dpr={[1, 1.5]}`;
  - `frameloop` = `'always'` quando `active` e `'never'` quando não (modo Dados não renderiza);
  - geometrias e materiais criados uma vez por cena e descartados ao desmontar;
  - `webglcontextlost` no canvas → `onContextLost()`.
- **WebGL indisponível** já é tratado antes de montar (Tarefa 3); este componente não precisa de outro aviso.

- [ ] **Passo 1: cenário de ponta a ponta que falha** (`e2e/client.spec.ts`, com o banco `tony_e2e` da Parte 2).

```ts
test('cliente entra, vê o holograma, clica na cabine e vê o detalhe', ...)
// login cliente@demo.local → /p/0427; espera [data-holo-label="Z3"]; seleciona a zona Catação na lista;
// espera [data-holo-label="CT-01"]; page.mouse.click no centro do bounding box do rótulo, deslocado 30 px para baixo (corpo da peça)
// → URL contém item=CT-01 e o painel mostra "Cabine de triagem" e "Montagem em campo"
test('Ver nos dados → leva à tabela com a linha da cabine destacada', ...)
test('líder muda a etapa da cabine e o holograma do cliente atualiza sem recarregar', ...)
// segundo contexto: lider@demo.local muda Montagem em campo de CT-01 para 75 na gaveta;
// no contexto do cliente, o painel de detalhe mostra o novo % do item em até 7 s, ainda com item=CT-01
test('celular abre no modo Dados com os indicadores', ...)   // viewport 390 × 844
```

- [ ] **Passo 2:** `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm --filter @tony/web e2e` → os cenários novos falham.
- [ ] **Passo 3:** implementar `holo-material.ts` e `HoloCanvas.tsx`.
- [ ] **Passo 4:** os 5 cenários do painel e os 4 do cliente passam; `pnpm vitest run apps/web`, `pnpm typecheck` e `pnpm --filter @tony/web build` passam. O pacote do holograma sai separado no build (há um arquivo `HoloCanvas-*.js` em `dist/assets`).
- [ ] **Passo 5: verificação visual.** Fazer uma captura de tela do holograma em 1440 × 900 e outra em 390 × 844, e compará-las com o esboço 02 (layout A, verde-lima).
- [ ] **Passo 6:** `git commit -m "feat(web): holograma em Three.js com clique, voo da câmera, estados visuais e teste de ponta a ponta"`

---

### Task 10: Fotos e Documentos

**Arquivos:**
- Criar: `client/photos/{PhotosPage,PhotoViewer}.tsx`, `client/documents/DocumentsPage.tsx`, testes `photos/photos.test.tsx`, `documents/documents.test.tsx`
- Modificar: `router.tsx` (troca os provisórios), `client/detail/ItemDetailPanel.tsx` (as fotos abrem o `PhotoViewer`)

**Interfaces:**
- `<PhotoViewer photos={PhotoDto[]} index={number} onIndex(i) onClose />`, também usado pelo `ItemDetailPanel`.
- Filtros da galeria em `?zona=&item=&origem=&de=&ate=`, convertidos para `PhotosQuery`:
  - `de=2026-12-01` → `from=2026-12-01T00:00:00-03:00`;
  - `ate=2026-12-10` → `to=2026-12-10T23:59:59.999-03:00`;
  - `origem` `fabrica`/`obra` → `factory`/`site`.

**Comportamento decidido** (§6.3):
- **Fotos:**
  - filtros zona, item (lista filtrada pela zona escolhida), origem (Todas, Fábrica, Obra), "de" e "até" (`<input type="date">`), e "Limpar filtros";
  - grade de miniaturas (`thumbUrl`) com data (`formatBR(takenAt)`, ou "sem data"), origem e "tag · item";
  - "Carregar mais" com `before = nextBefore`, 40 por página;
  - sem fotos → "Nenhuma foto encontrada." (com filtros, + "Limpar filtros").
- **Visualizador em tela cheia:**
  - foto média (`mediumUrl`), legenda, data, origem, item, e o link "Abrir original" (`originalUrl`, nova aba);
  - ← e → navegam, e Esc fecha; o foco fica preso no visualizador e volta à miniatura ao fechar;
  - no celular, deslizar para os lados navega.
  - Uma imagem que falha ao carregar invalida `qk.photoList` uma vez (URL vencida) e tenta de novo.
- **Documentos:**
  - agrupados por categoria, na ordem de `DOCUMENT_CATEGORIES`, com os rótulos Contrato, ARTs, Licenças, Manuais, Relatórios e Outros;
  - cada linha mostra nome, tamanho (`fmtBytes`), data (`formatBR`) e "Baixar", que é um `<a href="/api/documents/:id/download">` (a API redireciona para a URL assinada);
  - sem documentos → "Nenhum documento disponível ainda.";
  - categoria vazia não aparece.

- [ ] **Passo 1: testes que falham.**

```ts
it('filtro de período envia from/to com -03:00 e origem obra envia site', ...)
it('escolher a zona limita a lista de itens', ...)
it('Carregar mais pede a próxima página com before', ...)
it('visualizador: → vai à próxima, Esc fecha e devolve o foco à miniatura', ...)
it('imagem que falha recarrega a lista uma vez', ...)
it('documentos agrupados por categoria na ordem fixa; categoria vazia some', ...)
it('Baixar aponta para /api/documents/:id/download', ...)
it('sem fotos e sem documentos mostram os textos de estado vazio', ...)
```

- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** `pnpm vitest run apps/web` passa.
- [ ] **Passo 5:** `git commit -m "feat(web): galeria de fotos com visualizador e lista de documentos do cliente"`

---

### Task 11: Fechamento: ponta a ponta completo, README e verificação

**Arquivos:**
- Modificar: `e2e/client.spec.ts`, `README.md`

- [ ] **Passo 1: cenários finais** em `client.spec.ts`:

```ts
test('cliente navega para Fotos e Documentos e volta ao Acompanhamento no mesmo modo', ...)
test('cliente digitando /p/9999 vê "Projeto não encontrado."', ...)
test('tecla D alterna para o modo Dados e o holograma para de renderizar', ...)
// após D: o canvas fica oculto (hidden) e a URL tem modo=dados
```

- [ ] **Passo 2:** rodar e corrigir o que falhar.
- [ ] **Passo 3: README.** Acrescentar a seção "Tela do cliente": as rotas, como entrar como `cliente@demo.local`, e a tecla D. Explicar também que o holograma usa a usina de demonstração até a Fase 2.
- [ ] **Passo 4: verificação completa.** `pnpm test`, `pnpm typecheck`, `pnpm --filter @tony/web build` e `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm --filter @tony/web e2e` passam.
- [ ] **Passo 5:** `git commit -m "test(web): ponta a ponta do cliente e README da tela do cliente"`

---

## Verificações que não cabem neste ambiente

- **≥ 30 fps em 1080p com vídeo integrado (§9.5):** o ambiente de testes não tem GPU. O README pede uma conferência manual num notebook comum, com o contador de quadros do Chrome (DevTools → Rendering → Frame Rendering Stats).
- **Tela do cliente interativa em < 3 s a 20 Mbps:** conferir com o Lighthouse ou com o throttling do DevTools, na máquina do usuário.
