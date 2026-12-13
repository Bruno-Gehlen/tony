# Plataforma de acompanhamento de obra das UTMs — documento de design

**Data:** 13/12/2026
**Status:** aguardando aprovação
**Esboços aprovados (abrir no navegador):**
- [`esboco-02-holograma-e-dados.html`](2026-12-13-plataforma-utm/esboco-02-holograma-e-dados.html): tela do cliente, modo Holograma + modo Dados
- [`esboco-03-painel-fabrica.html`](2026-12-13-plataforma-utm/esboco-03-painel-fabrica.html): painel da fábrica (líder de montagem / administrador)

Os esboços são a referência visual e de comportamento. Todos os números neles são fictícios e servem de **dados de demonstração (seed)**.

---

## 1. Intenção e porquê

A empresa do cliente fabrica **Usinas de Triagem Mecanizada (UTM)** sob medida e as vende para prefeituras (com lixões/aterros) e concessionárias de resíduos. Entre a assinatura do contrato e a entrega passam meses de projeto, fabricação, transporte, obra civil do galpão, montagem em campo e testes. O comprador hoje acompanha isso por ligações, visitas e relatórios avulsos.

A plataforma é um site com login por cliente onde o comprador **entende 100% do andamento da sua UTM** sem precisar perguntar a ninguém. O diferencial é um **"holograma" 3D da usina** no estilo das interfaces do Homem de Ferro: a usina "se materializa" conforme a obra avança, e o cliente clica em qualquer parte para ver %, o que foi feito, o que falta, datas e fotos. Ao lado do holograma há um **modo Dados**, estilo painel de BI, com números, gráficos e tabelas, para quem quer ler o andamento sem o 3D.

Do lado da fábrica, o **líder de montagem** de cada obra alimenta tudo pelo painel interno, principalmente no desktop mas também pelo celular. Cada mudança aparece na hora para o cliente. A plataforma só tem valor se esse lado for rápido de usar: dado desatualizado destrói a confiança.

## 2. Usuários e papéis

| Papel | Quem é | O que pode |
|---|---|---|
| **Cliente** (visualizador) | Pessoas da prefeitura/concessionária: prefeito, secretário, fiscal do contrato. Vários logins por cliente. | Ver apenas os projetos do seu cliente. Não edita nada. |
| **Líder de montagem** | Pessoa interna que lidera a montagem de uma UTM. Pode liderar mais de um projeto; um projeto pode ter mais de um líder. | Atualizar progresso, previsões, checklist, fotos e notas **dos projetos em que está designado**. |
| **Administrador da fábrica** | Equipe interna de gestão. | Tudo: clientes, usuários, projetos, zonas, itens, pesos, planejamento, marcos, pendências, documentos, modelo 3D. |

Contas são criadas pela fábrica (não há autocadastro). Login por e-mail + senha, com recuperação de senha por e-mail.

**Um projeto pode ser visível a mais de uma organização cliente:** por exemplo, a prefeitura que contratou e a concessionária que vai operar, ou as prefeituras de um consórcio intermunicipal.

**Divisão de edição entre líder e admin:**
- O **líder** edita:
  - % e previsões das etapas;
  - checklist, fotos e notas;
  - datas realizadas e previsões dos **marcos**;
  - **pendências do cliente**;
  - envio de **documentos**.
- Só o **admin** mexe em:
  - estrutura (zonas, itens, pesos);
  - **planejamento** (datas-base);
  - acesso do cliente e modelo 3D;
  - clientes e usuários.

## 3. Objetivos, não objetivos e anti-objetivos

**Objetivos**
- O cliente vê, para cada parte da usina, % concluído, etapa atual, o que foi feito, o que falta, datas previstas/realizadas e fotos.
- Holograma 3D interativo: girar, aproximar, clicar numa peça e focar nela, colorir por situação/status/zona.
- Modo Dados com indicadores, curva planejado × realizado, marcos, progresso por zona, equipamentos por etapa, cronograma de campo, tabela completa de itens, pendências do cliente e atualizações recentes.
- O líder de montagem atualiza um item em poucos segundos, no desktop ou no celular, e o cliente vê a mudança imediatamente.
- Cada UTM tem seu próprio modelo 3D (vindo do CAD da fábrica). Até os arquivos chegarem, uma usina de demonstração montada em código.

**Não objetivos (fora desta versão)**
- Cliente comentar, aprovar ou editar qualquer coisa.
- App nativo (iOS/Android). O site responsivo atende o celular.
- Integração com ERP, MS Project ou planilhas da fábrica (importação automática de cronograma).
- Outros idiomas além de português do Brasil.
- Conversão de CAD 100% automática sem intervenção humana: a ligação peças ↔ itens é feita por uma pessoa (Fase 2).

**Anti-objetivos (falharia mesmo "funcionando")**
- **Números que não batem.** O % de um item, de uma zona ou da usina tem que ser o mesmo no holograma, nos indicadores, na tabela, no PDF e no e-mail. Um único conjunto de funções de cálculo, usado em todo lugar.
- **Um cliente vendo dados de outro.** Isolamento por cliente verificado em toda rota da API.
- **Holograma bonito mas travado** no notebook comum de uma prefeitura (vídeo integrado). Há orçamento de desempenho (§9.5).
- **Painel interno trabalhoso.** Se atualizar der trabalho, o líder para de atualizar.
- **Depender do 3D para entender a obra.** Tudo que o holograma mostra também está no modo Dados.

## 4. Restrições

- **Cada UTM é sob medida.** As zonas se repetem (recepção, catação, prensagem/plástico, rejeito…), mas os equipamentos e o layout mudam por projeto. Nada da usina pode estar fixo no código, exceto a usina de demonstração.
- **Os arquivos CAD ainda não estão disponíveis** (a empresa tem STEP/OBJ ou similares). O sistema precisa funcionar com a usina de demonstração e aceitar o modelo real de cada projeto depois.
- **Identidade visual:** mesma família da plataforma Vireo Atlas da equipe (verde-escuro, verde-lima, rótulos em fonte mono maiúscula espaçada, cards de indicadores, tabelas). Os tokens estão em §6.6.
- **Stack escolhida pelo usuário:** front-end separado, API separada, Postgres (abordagem C, §5).
- **Idioma e formatos:** pt-BR, datas dd/mm/aaaa, fuso America/Sao_Paulo.
- **Público com hardware modesto:** precisa rodar em WebGL2 com vídeo integrado.
- **LGPD:** dados pessoais mínimos (nome, e-mail, cargo dos usuários). As fotos de obra podem mostrar trabalhadores, então ficam só para usuários autorizados, via URL assinada e temporária.

## 5. Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| A | Next.js + Supabase (auth, Postgres, storage, realtime) + Three.js | Mais rápida até o produto; login, permissões no banco e tempo real prontos | Dependência de um serviço gerenciado |
| B | Next.js + Postgres + auth/upload/permissões próprios | Controle total, sem fornecedor | Mais código antes de chegar ao que importa |
| **C** | **Front-end React separado + API separada + Postgres** | Separação clara de responsabilidades; API pode servir um app nativo ou integrações no futuro; equipes podem trabalhar em paralelo | Duas bases e dois deploys; login, permissões, upload e tempo real feitos por nós |

**Escolhida: C**, por decisão do usuário. As ferramentas de BI embutidas (não fazem o holograma interativo) e os motores de jogo no navegador (pesados, difíceis de integrar com tabelas/formulários) foram descartados antes da comparação.

---

## 6. Comportamento decidido

### 6.1 Cliente — modo Holograma (esboço 02)

Layout **imersivo**: o holograma ocupa toda a área abaixo da barra superior, e os painéis flutuam por cima com cantoneiras estilo HUD. Holograma em **verde-lima**.

**Painéis**
- **Topo-esquerda:** cliente · projeto; nome da usina; anel com % geral; etapa atual da obra; entrega prevista, dias que faltam e desvio vs. contrato. Abaixo, a lista de **zonas** com barra e %. Clicar numa zona foca a câmera nela e abre o painel da zona.
- **Topo-direita:** últimas atualizações (3 mais recentes), escondido quando o painel de detalhe está aberto.
- **Baixo-esquerda:** legenda, que muda conforme o modo de pintura.
- **Baixo-centro:** "Pintar por" (Holograma | Status | Zona) e "⟲ Visão geral".
- **Direita (ao selecionar):** painel de detalhe.

**Interação com o 3D**
- Arrastar gira, a roda aproxima e afasta, e o modelo gira devagar sozinho quando ninguém mexe e nada está selecionado.
- **Passar o mouse** sobre uma peça destaca e mostra um rótulo flutuante (nome + %).
- **Clicar** numa peça: a câmera voa até ela, as outras peças esmaecem e o painel de detalhe abre. Clicar no vazio ou em Esc volta à visão geral.
- O galpão (estrutura que envolve tudo) tem prioridade baixa no clique: ele não "rouba" o clique das peças de dentro. Ele é selecionado clicando nele onde não há outra peça, ou pela lista de zonas.
- Rótulos flutuantes por zona na visão geral (`Z3 · CATAÇÃO 55%`), por item com uma zona selecionada, e do item selecionado.
- Na abertura, as peças "se materializam" uma a uma (≈1,5 s).

**Estados visuais de cada peça** (derivados das etapas, §7.3)

| Situação | Visual no modo Holograma | Cor no modo Status |
|---|---|---|
| Não fabricado | só contorno, tracejado | cinza `#96a89e` |
| Fabricado / em transporte | translúcido | azul `#5aa8e8` |
| Em montagem | translúcido mais forte, **pulsando** | âmbar `#e3b33a` |
| Montado | sólido | verde `#4fb36d` |
| Testado e pronto | sólido e **aceso** (brilho) | lima `#c8e54a` |

No modo **Zona**, cada zona tem uma cor (Z0 `#b9c6be`, Z1 `#5aa8e8`, Z2 `#9d84ea`, Z3 `#45d3c0`, Z4 `#e3b33a`, Z5 `#e0735a`). As zonas reais vêm do projeto, então a cor é atribuída pela ordem da zona numa paleta fixa.

**Painel de detalhe do item:** zona · tag; nome; selo de situação; % grande + barra; **etapas** (bolinha concluída/em andamento/a fazer, nome, "concluída" / "previsão dd/mm" / "prevista dd/mm", %); **o que já foi feito**; **o que falta**; **fotos recentes** (3, com data e origem fábrica/obra); "atualizado há…"; link **"Ver nos dados →"**.

**Painel de detalhe da zona:** % médio da zona e a lista de itens (nome, tag, situação, %). Clicar num item abre o item.

### 6.2 Cliente — modo Dados (esboço 02)

Uma chave **Holograma | Dados** fixa na barra superior, com a opção ativa preenchida em lima e atalho de teclado **D**. A troca tem transição: o holograma se dissolve e os painéis sobem. Com o modo Dados ativo, o holograma para de renderizar (economia de bateria/GPU).

Página rolável, de cima para baixo:
1. **Cabeçalho:** cliente · projeto; nome; "Situação em dd/mm/aaaa · última atualização …"; botões **Relatório PDF** e **Planilha**.
2. **Indicadores (5):**
   - Progresso geral (número grande, desvio em pontos percentuais vs. planejado, minigráfico das últimas 12 semanas);
   - Entrega prevista (+ desvio vs. contrato, dias que faltam);
   - Equipamentos montados (x de N, em montagem agora, a caminho);
   - Obra civil · galpão (%, o que falta);
   - Pendências do cliente (quantas, quantas vencem em 7 dias).
3. **Avanço físico acumulado: planejado × realizado** (curva S semanal). Linha realizada em lima com área suave, linha planejada em cinza. Linhas de referência "Hoje" e "Contrato". Rótulos só nos pontos de hoje. Ao passar o mouse, uma linha vertical mostra a semana com os dois valores e a diferença. Botão **"Ver tabela"** troca o gráfico pela tabela mensal equivalente.
4. **Marcos do contrato:** ícone + rótulo de situação (concluído / no prazo / em risco), nome, observação, data realizada ou prevista.
5. **Progresso por zona:** lista de medidores, com barra = realizado e um traço = onde deveria estar hoje. Subtítulo "n itens · x p.p. atrás / em dia" e detalhe ao passar o mouse.
6. **Equipamentos por etapa atual:** barras horizontais Projeto → Fabricação → Transporte → Montagem → Testes → Concluído, em escala ordinal de lima (mais claro = mais perto de concluído). O valor fica na ponta, e passar o mouse lista os itens.
7. **Cronograma de campo por zona:** para cada zona, faixa planejada (lima 16%), executado (lima sólido, do início real até hoje), previsão (lima 45%) e trecho além do prazo (âmbar). À direita: ícone de situação, término previsto e desvio. Linha "Hoje".
8. **Tabela de todos os itens:** busca; filtros por zona e por situação (No prazo / Atenção / Atrasado); ordenação por item, zona, progresso, término e situação. Colunas: tag, item, zona, etapa atual (bolinhas de etapa + nome), progresso (minibarra + %), término previsto, situação (ícone + rótulo + "+n d"), atualizado e botão "◈ Ver" (abre o item no holograma).
9. **Pendências do cliente:** o que depende da prefeitura/concessionária, com responsável, prazo e situação.
10. **Atualizações recentes:** hora, item, texto e miniaturas de fotos. "Ver todas" abre o histórico completo.

**Ligações entre os modos:** clicar numa linha da tabela (ou em "Ver") muda para o holograma com o item focado. "Ver nos dados →" no detalhe do holograma muda para Dados com a linha do item destacada e centralizada.

**Regras de gráficos** (aplicadas nos esboços, manter):
- Cores validadas contra a superfície do card.
- Situação sempre com ícone + rótulo, nunca só cor.
- Texto sempre em cores de texto, não na cor da série.
- Toda informação de tooltip também acessível sem passar o mouse (rótulo, tabela ou "Ver tabela").
- Barras ≤ 24 px com ponta arredondada de 4 px.
- Grade em linha fina sólida.
- Nunca dois eixos Y.

### 6.3 Navegação do cliente

Barra superior: marca · **Acompanhamento** | Cronograma | Fotos | Documentos · chave Holograma/Dados · seletor de projeto (se o cliente tiver mais de uma UTM) · sair.

| Aba | Conteúdo |
|---|---|
| **Acompanhamento** | Modos Holograma e Dados (acima). |
| **Fotos** | Galeria de todas as fotos do projeto, com filtros por zona, item, origem (fábrica/obra) e período, e visualizador em tela cheia. |
| **Documentos** | Arquivos que a fábrica disponibiliza (contrato, ARTs, licenças, manuais, relatórios), com download. |
| **Cronograma** | Gantt detalhado por item e etapa: a versão expandida do cronograma de campo. |

Fotos, Documentos e Cronograma não foram desenhados; seguem o mesmo sistema visual (§6.6).

**Cliente no celular** (o prefeito vai abrir pelo telefone):
- abre no **modo Dados**, com as seções empilhadas em uma coluna, indicadores 2 × 2 e a tabela virando cartões;
- o Holograma continua disponível em tela cheia, com os painéis de zona e detalhe virando uma "gaveta" que sobe de baixo;
- os rótulos flutuantes se limitam ao item selecionado.

### 6.4 Painel da fábrica (esboço 03, com a mudança de §6.5)

**Navegação lateral:** Projetos · Clientes · Usuários · Modelos 3D · Modelos de projeto. No rodapé, o usuário e o papel.

**Página do projeto**, com abas:
- **Itens e progresso:** tabela agrupada por zona (tag, item, etapa atual, progresso, previsão, situação, última alteração). Clicar abre a **gaveta do item**.
- **Modelo 3D** (Fase 2): ver §6.7.
- **Planejamento** (admin): pesos das etapas por item, peso de cada item no projeto, datas planejadas de início/fim de cada etapa, data contratual de entrega.
  - A tela é uma **grade editável tipo planilha**: uma linha por item, colunas de início/fim por etapa.
  - Pode-se preencher por zona e distribuir as datas entre os itens.
  - Também é possível **importar CSV/XLSX** de um modelo baixado da própria tela.
  - Uma UTM tem dezenas de itens × 5 etapas: digitar data por data não pode ser o único caminho.
- **Marcos:** lista editável (nome, data prevista, data realizada, observação).
- **Pendências do cliente:** lista editável (título, responsável, prazo, situação, observação).
- **Documentos:** upload e organização dos arquivos visíveis ao cliente.
- **Acesso do cliente:** usuários do cliente que veem este projeto. O admin convida, desativa e reenvia o convite.

**Gaveta do item:**
- Cabeçalho com zona · tag, nome e % total recalculado ao vivo.
- **Etapas:** nome, peso, controle deslizante de % (passos de 5, também aceita digitação), data de previsão de término e "concluída" quando está em 100%. A data planejada da última etapa aparece como referência.
- **O que falta:** checkbox para marcar como feito, mais "Nova tarefa".
- **Já feito:** tarefas concluídas, com quem e quando.
- **Fotos:** arrastar e soltar ou, no celular, tirar foto direto da câmera; legenda opcional; marcar origem fábrica/obra.
- **Nota para o cliente:** aparece no histórico/atualizações.
- **Nota interna:** nunca visível ao cliente, com borda âmbar para deixar isso claro.

**Celular:** sem barra lateral; itens viram cartões agrupados por zona; a gaveta ocupa a tela inteira; controles com área de toque ≥ 44 px.

### 6.5 Mudanças aparecem na hora (decisão do usuário)

Não há rascunho nem botão "publicar". O esboço 03 mostra um fluxo de rascunho que foi **descartado**.

- Cada alteração é salva automaticamente. Controles deslizantes e campos de texto salvam depois de ~800 ms sem mexer; checkbox, foto e data salvam no ato. Um indicador mostra "salvando… / salvo".
- A mudança chega à tela de qualquer cliente que esteja com o projeto aberto **sem recarregar** (tempo real, §9.3).
- **Desfazer:** depois de cada alteração, um aviso "Salvo · Desfazer" fica 10 s na tela.
- **Histórico por item:** quem, quando e valor antes → depois de cada campo, com a opção "restaurar este valor" para admin e líder.
- **Atualizações recentes geradas sozinhas:** alterações do mesmo usuário no mesmo item com menos de 30 min entre si viram **uma** entrada no feed. Exemplo: "Cabine de triagem — Montagem em campo 60% → 75% · 2 fotos · concluído: Escada de acesso". A nota para o cliente, se houver, entra no texto. Nota interna nunca entra.
- **E-mail ao cliente:** um **resumo diário** às 18h (horário de Brasília), só se houve mudança no dia, com link direto. Cada usuário do cliente pode desligar o e-mail.

### 6.6 Sistema visual

Família do Vireo Atlas. Tokens usados nos esboços:

| Token | Valor | Uso |
|---|---|---|
| `--bg` | `#0b2016` | fundo da página |
| `--bg2` | `#0d251a` | campos |
| `--card` | `#102c1e` | cards (superfície dos gráficos) |
| `--card2` | `#153625` | item ativo, hover forte |
| `--line` / `--line2` | `#1d4130` / `#2a573f` | bordas, grade |
| `--text` / `--muted` / `--dim` | `#e6eee8` / `#93a99b` / `#68806f` | textos |
| `--lime` | `#c4ec54` | destaque, realizado, holograma |
| `--plan` | `#7f978a` | planejado (série de contexto) |
| status | bom `#0aac23` · atenção `#fbb315` · crítico `#dc3c3d` | sempre com ícone + rótulo |
| ordinal (etapas) | `#586d03` `#70890b` `#88a714` `#a2c51d` `#bce426` `#d0fd20` | equipamentos por etapa |

- **Tipografia:** sans do sistema (Inter quando disponível) para texto e números grandes; mono para rótulos pequenos em maiúsculas espaçadas (`letter-spacing .14em`), tags e eixos.
- **Holograma:** linhas de varredura sutis, vinheta, grade no chão, anel de projeção com um feixe girando, cantoneiras nos painéis.
- Há só tema escuro nesta versão.

### 6.7 Modelo 3D por projeto (Fase 2)

Fluxo na aba **Modelo 3D**, desenhado no esboço 03:
1. O admin envia o arquivo do CAD (STEP, OBJ, FBX, glTF…).
2. O sistema converte para **GLB** otimizado para a web (simplificação + compressão) e mostra o antes/depois (triângulos e tamanho).
3. O sistema lista os **grupos/assemblies** do arquivo com a contagem de peças. Para cada grupo, o admin escolhe o **item de progresso** ou "Só contexto (sem progresso)". Os grupos sem escolha ficam destacados.
4. A prévia acende o grupo selecionado.
5. O admin publica o modelo para o cliente. O holograma do projeto passa a usar o arquivo real; os grupos "só contexto" aparecem em cinza, sem progresso.

Enquanto um projeto não tem modelo publicado, o holograma mostra a **usina de demonstração** (§9.4) com um aviso discreto "modelo ilustrativo", ou só o modo Dados. Essa escolha fica na configuração do projeto.

---

## 7. Modelo de dados e regras de cálculo

### 7.1 Entidades

| Entidade | Campos principais |
|---|---|
| `organizations` | id, nome, tipo (`fabrica` \| `cliente`), CNPJ opcional |
| `users` | id, org_id, nome, e-mail (único), hash da senha, papel (`admin` \| `lider` \| `cliente`), cargo, ativo, recebe_resumo_diario |
| `projects` | id, código (ex. 0427), nome, cidade/UF, data do contrato, data contratual de entrega, status (`em_projeto` \| `em_fabricacao` \| `em_montagem` \| `em_testes` \| `entregue`), modelo 3D ativo, mostrar_modelo_ilustrativo |
| `project_access` | project_id, org_id: organizações cliente que veem o projeto |
| `project_leaders` | project_id, user_id |
| `zones` | id, project_id, código (Z0…), nome, ordem |
| `items` | id, project_id, zone_id, tag, nome, tipo (`equipamento` \| `civil`), peso no projeto (padrão 1), ordem |
| `item_stages` | id, item_id, ordem, nome, peso (%), percentual (0–100), início planejado, fim planejado, previsão de término, início real, fim real |
| `checklist_tasks` | id, item_id, texto, feito, feito_em, feito_por, ordem |
| `photos` | id, project_id, item_id (opcional), chave no storage, chaves das miniaturas, legenda, origem (`fabrica` \| `obra`), tirada_em, enviada_por |
| `item_notes` | id, item_id, texto, visibilidade (`cliente` \| `interna`), autor, criada_em |
| `milestones` | id, project_id, nome, data prevista, data realizada, observação, ordem |
| `client_pendings` | id, project_id, título, responsável, prazo, situação (`aberta` \| `concluida`), observação |
| `documents` | id, project_id, nome, categoria, chave no storage, tamanho, enviado_por |
| `change_events` | id, project_id, item_id, entidade, campo, valor_antes, valor_depois, usuário, em (**somente inserção**) |
| `feed_entries` | id, project_id, item_id, usuário, início, fim, resumo (texto gerado), ids de eventos/fotos |
| `progress_snapshots` | project_id, data, escopo (`projeto` \| `zona` \| `item`), escopo_id, percentual_realizado, percentual_planejado |
| `models_3d` | id, project_id, arquivo original, GLB, status (`enviado` \| `convertendo` \| `pronto` \| `erro` \| `publicado`), triângulos antes/depois, tamanho |
| `model_groups` | id, model_id, nome no CAD, nº de peças, item_id (nulo = só contexto), caminho do nó no GLB |
| `stage_templates` | id, nome (`Equipamento`, `Obra civil`, …), lista de etapas com pesos padrão |
| `sessions`, `password_resets`, `invites` | autenticação |

### 7.2 Cálculo do progresso (fonte única, em `packages/shared`)

- **Etapas padrão** (editáveis por projeto/item pelo admin):
  - Equipamento: Projeto 10 · Fabricação 35 · Transporte 5 · Montagem em campo 40 · Testes 10.
  - Obra civil: Projeto 10 · Fundação 20 · Estrutura metálica 30 · Cobertura 25 · Fechamento e piso 15.
  - Os pesos das etapas de um item somam 100.
- **% do item** = Σ (peso da etapa × % da etapa) / 100, arredondado ao inteiro só na exibição.
- **% da zona** = média dos % dos itens ponderada pelo peso de cada item no projeto.
- **% do projeto** = média de todos os itens ponderada pelo peso no projeto (na demo, o galpão pesa 3 e os demais 1).
- **% planejado numa data d:** cada etapa avança linearmente entre início e fim planejados (0% antes, 100% depois). Aplica-se a mesma soma ponderada. É isso que desenha a linha "planejado" da curva S e o traço "planejado hoje" das zonas.
- **% realizado no passado:** vem de `progress_snapshots`, gravados ao fim de cada dia (00:05 de Brasília) e também a cada alteração (sobrescreve o snapshot do dia).
- **Projetos que entram na plataforma já em andamento** não têm histórico. O admin pode informar o % realizado de meses anteriores (um valor por mês) para desenhar a curva; se não informar, a linha realizada começa na data de entrada na plataforma.
- **Etapa atual** de um item = a primeira etapa com % < 100. Se todas estão em 100: "Concluído".
- **Término previsto do item** = previsão de término da última etapa. **Desvio (dias)** = término previsto − fim planejado da última etapa.
- **Situação:** desvio ≤ 0 → *No prazo*; 1–5 dias → *Atenção*; > 5 dias → *Atrasado*. Os limites são configuráveis.
- **Entrega prevista do projeto** = maior término previsto entre todos os itens e o marco final. **Desvio de entrega** = entrega prevista − data contratual.

### 7.3 Estado visual de cada peça no holograma

Para itens com 5 etapas, com i = índice da etapa atual (0–4):
- i ≤ 1 (projeto/fabricação em curso) → **não fabricado**;
- i = 2 → **fabricado/em transporte**;
- i = 3 → **em montagem**;
- i = 4 → **montado**;
- todas em 100% → **testado e pronto**.

A mesma posição vale para obra civil (fundação/estrutura → contorno, cobertura → montagem…). Para modelos de etapa com outra quantidade de etapas, o admin define em qual etapa cada estado visual começa (campo `estado_visual_inicial` por etapa do modelo).

---

## 8. Telas e rotas (resumo)

**Cliente** (`/`): `/entrar`, `/recuperar-senha`, `/p/:codigo` (Acompanhamento; `?modo=dados`, `?item=…`), `/p/:codigo/cronograma`, `/p/:codigo/fotos`, `/p/:codigo/documentos`. Com um único projeto, entrar leva direto a ele.

**Fábrica** (`/admin`): `/admin/projetos`, `/admin/projetos/:id/{itens|modelo|planejamento|marcos|pendencias|documentos|acesso}`, `/admin/clientes`, `/admin/usuarios`, `/admin/modelos-3d`, `/admin/modelos-de-projeto`. O líder só vê os seus projetos e as abas que pode editar.

## 9. Arquitetura (abordagem C)

### 9.1 Repositório

Monorepo com **pnpm workspaces**:

```
apps/
  web/        front-end React (cliente + painel da fábrica, rotas por papel)
  api/        API HTTP
packages/
  shared/     schemas Zod, tipos, funções de cálculo (§7.2–7.3), constantes
  demo-model/ geometria da usina de demonstração (gerada em código)
infra/
  docker-compose.yml  Postgres 16, MinIO (S3), Mailpit (e-mail de teste)
docs/
```

### 9.2 Front-end (`apps/web`)

- **React + TypeScript + Vite**, React Router, TanStack Query (cache e revalidação), formulários com React Hook Form + Zod.
- **Holograma:** Three.js via **@react-three/fiber** e drei.
  - Material de holograma próprio: borda por fresnel, linhas de varredura, mistura aditiva, uniforms por estado (opacidade, pulso, brilho).
  - Contornos com `EdgesGeometry`; tracejado para "não fabricado".
  - Brilho seletivo (bloom) só nas peças "testado e pronto".
  - Picking por raycaster, com o galpão em prioridade baixa.
  - Câmera com voo suave até o alvo (camera-controls ou equivalente).
  - Rótulos flutuantes em HTML.
- **Gráficos:** SVG próprio, seguindo as regras de §6.2. São poucos tipos e todos já existem nos esboços.
- **CSS:** variáveis de §6.6 + CSS Modules.
- **Code splitting:** o painel da fábrica e o Three.js carregam só quando necessários.

### 9.3 API (`apps/api`)

- **Node 22 + Fastify + TypeScript**, validação com os schemas Zod de `packages/shared` e OpenAPI gerado a partir deles.
- **Postgres 16** com **Drizzle ORM** e migrações SQL versionadas.
- **Autenticação:**
  - e-mail + senha (argon2id);
  - sessão em cookie `httpOnly; Secure; SameSite=Lax`, guardada no banco;
  - proteção CSRF (SameSite + cabeçalho próprio nas requisições que alteram dados);
  - limite de tentativas no login;
  - convite por e-mail com link de definição de senha.
- **Autorização em toda rota:**
  - cliente → só projetos da sua organização, só leitura;
  - líder → escrita nos projetos em que está designado;
  - admin → tudo;
  - testes automatizados cobrem o isolamento entre clientes.
- **Tempo real:**
  - endpoint **Server-Sent Events** `GET /projects/:id/stream`;
  - a cada alteração, a API grava o evento e emite `NOTIFY` no Postgres;
  - todas as instâncias da API, ouvindo com `LISTEN`, repassam aos clientes conectados;
  - o front invalida as consultas afetadas.
- **Arquivos:**
  - storage compatível com S3 (MinIO local; S3/R2/equivalente em produção);
  - upload direto do navegador por URL pré-assinada;
  - miniaturas geradas no servidor (sharp);
  - leitura por URL assinada de curta duração, emitida depois da checagem de permissão.
- **Tarefas em segundo plano** com **pg-boss** (fila no próprio Postgres): miniaturas, snapshots diários, agrupamento do feed, resumo diário por e-mail, relatório PDF e, na Fase 2, conversão de CAD.
- **E-mail:** SMTP configurável (Mailpit no desenvolvimento).
- **Relatório PDF:** página de relatório renderizada em Chromium headless (Playwright) a partir dos mesmos dados.
- **Planilha:** exportação XLSX da tabela de itens (com etapas) e dos marcos.

### 9.4 Usina de demonstração (`packages/demo-model`)

A UTM fictícia dos esboços é recriada em código (galpão, moega, esteiras, rasga-sacos, trommel, cabine de triagem, baias, overband, esteira e prensa enfardadeira, esteira de rejeito, contêiner). Cada peça sai como um nó nomeado com a tag do item (`CT-01`…), exatamente como sairá um GLB real depois do mapeamento. O holograma, portanto, só conhece um formato: **"nós do modelo ligados a itens"**. O seed cria o projeto "UTM · Cliente Exemplo · 0427" com os dados dos esboços e um usuário de cada papel.

### 9.5 Orçamento de desempenho

- Holograma a **≥ 30 fps em 1080p com vídeo integrado** (alvo: notebook comum de escritório).
- Modelo publicado ≤ ~500 mil triângulos e ≤ ~25 MB em GLB comprimido (meshopt/Draco), carregado com barra de progresso.
- Tela do cliente interativa em < 3 s numa conexão de 20 Mbps, sem contar o modelo.
- Modo Dados sem WebGL: funciona mesmo onde o 3D não roda. Se o WebGL falhar, o sistema abre direto no modo Dados com um aviso.

### 9.6 Testes

- **Unitários (Vitest):** funções de `packages/shared`. Os números dos esboços servem de casos de teste, por exemplo: Cabine 74%, Catação 55%, projeto 63%, desvio do galpão +8 d.
- **Integração da API:** contra Postgres real (docker), cobrindo permissões (cliente A nunca lê projeto de B; líder não edita projeto alheio), salvamento, desfazer, histórico e tempo real.
- **Ponta a ponta (Playwright):** login do cliente → holograma → clicar peça → dados → tabela → voltar ao holograma; líder altera % no painel e o cliente, em outra aba, vê a mudança sem recarregar.

### 9.7 Deploy

Imagens Docker separadas para web (estático) e API, mais Postgres gerenciado e storage S3 compatível. O provedor ainda não foi escolhido (§12); nada no design depende de um provedor específico.

---

## 10. Fases

| Fase | Entrega |
|---|---|
| **1 — Produto com a usina de demonstração** | Monorepo; ambiente local (docker-compose); autenticação, convites e papéis; modelo de dados e migrações; painel da fábrica (clientes, usuários, projetos, zonas, itens, etapas, planejamento, marcos, pendências, documentos, acesso do cliente); gaveta do item com salvamento na hora, desfazer, histórico e fotos; tempo real; feed automático; tela do cliente completa (Holograma com a usina de demonstração + Dados com todas as seções); abas Fotos e Documentos; exportação de planilha; seed de demonstração. |
| **2 — Modelo 3D real por projeto** | Upload do CAD, conversão para GLB, simplificação, tela de ligação grupos ↔ itens, prévia, publicação, holograma lendo o GLB do projeto. Depende de receber arquivos reais da fábrica. |
| **3 — Complementos** | Resumo diário por e-mail; relatório PDF; aba Cronograma (Gantt por item); modelos de projeto (templates de zonas/itens/etapas); ajustes de desempenho com modelos reais. |

O primeiro plano de implementação cobre a **Fase 1**, provavelmente em partes: fundação + API + painel, depois a tela do cliente.

## 11. Decisões do construtor (não definidas aqui)

Bibliotecas exatas dentro da stack (ex.: camera-controls vs. OrbitControls), estrutura de pastas e componentes, nomes de rotas da API, estratégia de CSS, implementação do material de holograma e do bloom, ferramenta de conversão de CAD na Fase 2 (ex.: pipeline com Blender/FreeCAD em modo headless + gltf-transform).

## 12. Decisões que tomei sem consulta explícita (para conferência)

1. Três papéis (cliente, líder, admin) com as permissões de §2; o líder edita só os projetos em que está designado.
2. Contas criadas pela fábrica, sem autocadastro; login por e-mail + senha.
3. Pesos padrão das etapas (§7.2) e média ponderada por peso do item para zona e projeto.
4. Situação por desvio: no prazo ≤ 0 d, atenção 1–5 d, atrasado > 5 d.
5. Feed automático agrupando alterações em janelas de 30 min; desfazer por 10 s; histórico com restauração.
6. Resumo diário por e-mail às 18h em vez de aviso por alteração.
7. Abas Fotos, Documentos e Cronograma com o conteúdo de §6.3.
8. Sem modelo real publicado: usina de demonstração com aviso "modelo ilustrativo" (configurável).
9. Detalhes técnicos de §9: Fastify, Drizzle, SSE + LISTEN/NOTIFY, pg-boss, MinIO/S3, pnpm monorepo.
10. Só tema escuro e só pt-BR nesta versão.
11. Um projeto pode ser visto por mais de uma organização cliente (prefeitura + concessionária, consórcio).
12. Divisão de edição líder × admin de §2 (o líder cuida de marcos, pendências e documentos; o admin, de estrutura, planejamento e acessos).
13. Planejamento em grade tipo planilha, com preenchimento por zona e importação CSV/XLSX.
14. Histórico realizado de meses anteriores informado à mão para projetos que entram já em andamento.
15. Cliente no celular abre no modo Dados; Holograma em tela cheia com painéis em gaveta.

**Pergunta em aberto que muda §7.2:** os pesos que formam o % devem seguir o **cronograma físico-financeiro / boletins de medição** do contrato (peso = valor de cada item) ou um critério técnico interno da fábrica? Até a resposta, vale o critério técnico de §7.2.

**Em aberto, sem bloquear a Fase 1:** nome e marca do produto (os esboços usam "tony · Obras" como provisório) e provedor de hospedagem.
