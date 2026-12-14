# Relatório PDF do projeto — design

Fase 3 da plataforma de acompanhamento das UTMs. Documento-mãe: `docs/superpowers/specs/2026-12-13-plataforma-utm-design.md` (o % e as regras de acesso de lá valem aqui).

## 1. Para que serve

O cliente (prefeitura ou concessionária) precisa levar o andamento da obra para fora da plataforma: anexar ao processo, imprimir para uma reunião, mandar para quem não tem login. O relatório é um retrato fiel do que a plataforma mostra, num período escolhido, em papel, assinado pela fábrica.

**Sucesso:** o fiscal ou o secretário imprime o PDF, entende em poucos minutos onde a obra está e o que andou no período, e os números são exatamente os da tela.

## 2. Decidido com o usuário

- **Período escolhido na hora de exportar:** um **mês específico** ou **desde o início**.
- **Tom claro**, pensado para impressão.
- **Marca Vireo** (SVGs fornecidos: `vireo-wordmark.svg` verde `#144F32`, `vireo-wordmark-white.svg`, `vireo-symbol.svg`, `vireo-symbol-white.svg`, `favicon.svg`; vão para o repositório em `apps/api/src/report/assets/`).
- **Espaço para assinatura**, e **só a fábrica assina** (o responsável técnico).
- O desenho abaixo (seções, ordem, frase de aviso, quem exporta) foi aprovado como está.

## 3. O que o usuário vê

**Botão "Relatório PDF"** no topo do modo Dados, ao lado de "Planilha"; e o mesmo botão na página do projeto no painel da fábrica (líder e administrador).

Ao clicar, abre uma janela pequena:

```
Relatório PDF
( ) Mês   [ novembro de 2026 ▾ ]
( ) Desde o início (até hoje)
                         [Cancelar] [Gerar PDF]
```

- A lista de meses vai do mês da data do contrato até o mês atual, mais recente primeiro.
- Padrão: o **último mês fechado**; se o contrato é do mês atual, o mês atual.
- Ao gerar: botão vira "Gerando…", o arquivo baixa sozinho (alguns segundos). Em erro, mensagem na própria janela e botão para tentar de novo.

**Nome do arquivo:** `UTM-<código>-relatorio-2026-11.pdf` ou `UTM-<código>-relatorio-inicio-ate-2026-12-14.pdf`.

## 4. O documento

A4 retrato, fundo branco, texto escuro, verde `#144F32` da marca para títulos e destaques; o verde-lima só em detalhes. Tudo legível em impressão preto e branco: situação sempre escrita ("No prazo", "Atenção", "Atrasado"), nunca só cor.

```
┌──────────────────────────────┐
│ [VIREO]                      │  1. Capa
│                              │
│ Relatório de andamento       │
│ UTM Cliente Exemplo · P-001  │
│ Prefeitura X · Cidade/UF     │
│ Período: novembro de 2026    │
│ Emitido em 14/12/2026 10:32  │
│ (mês em andamento: posição   │
│  até hoje — só quando for o  │
│  mês atual)                  │
└──────────────────────────────┘
```

1. **Capa:** logo, título "Relatório de andamento", projeto (nome e código), cliente, cidade/UF, período, data e hora de emissão (horário de Brasília). Se o período é o mês atual: aviso "Mês em andamento: posição até dd/mm/aaaa".
2. **Resumo:**
   - % geral realizado × planejado no fim do período, e quanto avançou no período (em pontos percentuais);
   - previsão de entrega × data do contrato (dias de diferença);
   - curva de avanço planejado × realizado até o fim do período, com o período destacado.
3. **Por zona:** tabela com zona, % no fim do período, planejado, avanço no período, situação.
4. **Marcos e pendências do cliente:** marcos com datas previstas/realizadas e situação; pendências do cliente abertas no fim do período (e as resolvidas no período, marcadas como tal).
5. **O que foi feito no período:** as "Atualizações recentes" (resumo + nota para o cliente) cujo fim cai no período, agrupadas por zona, em ordem de data.
6. **Tabela de itens:** zona, item, etapa atual, % no fim do período, avanço no período, situação.
7. **Fotos do período:** até 12 fotos tiradas no período (as mais recentes), 2 por linha, com data, item e legenda.
8. **Última página — assinatura:**
   ```
   ________________________________
   Nome do responsável técnico
   Cargo · CREA 000000/SP
   [Nome da fábrica]            Local e data: ____________
   ```
   Abaixo, a frase fixa: **"Documento informativo do avanço físico segundo critério técnico da fábrica; não substitui o boletim de medição do contrato."**

**Rodapé de toda página (menos a capa):** `Projeto P-001 · novembro de 2026 · página X de Y`.

## 5. Regras

- **Mesmos números da tela.** Todo % sai das mesmas funções de `@tony/shared` (`summarizeProject` etc.) e dos mesmos snapshots diários (`progress_snapshots`) que desenham a curva. Nenhum cálculo novo de %.
- **Posição no fim do período:**
  - mês fechado: o snapshot do último dia do mês (ou o mais recente antes dele, se faltar o do dia);
  - mês atual e "desde o início": o cálculo ao vivo de hoje (o mesmo do modo Dados).
- **Avanço no período** = posição no fim − posição no fim do mês anterior (pelo mesmo critério de snapshot). Em "desde o início", o começo é 0. Para um item sem snapshot no começo (criado no meio do período), começo = 0.
- **Só o que o cliente pode ver.** Nada de notas internas, nomes de usuários internos além do autor que o cliente já vê no feed, ou dados de outros projetos. O relatório usa as mesmas regras de leitura do modo Dados.
- **Quem pode gerar:** quem pode ler o projeto (cliente com acesso, líder do projeto, administrador). Mesmo controle de acesso das demais rotas de leitura.
- **Responsável técnico:** um por projeto, com três campos novos no projeto, editáveis só pelo administrador na página do projeto: nome, cargo, registro profissional (ex.: "CREA 000000/SP"). O nome da fábrica sai do cadastro da organização de tipo `factory` (se houver mais de uma, a primeira criada). Se estiverem vazios, a página de assinatura sai com a linha em branco e os rótulos "Nome", "Cargo · Registro" para preencher à mão.
- **Fuso:** tudo em horário de Brasília (America/Sao_Paulo), como no resto da plataforma: "hoje", último dia do mês, hora de emissão.
- **Snapshots ausentes:** sem nenhum snapshot até a data → "—" (não 0%). Snapshots `manual` (histórico informado pelo administrador) valem como os `auto`. A lista de meses começa no mais tardio entre o mês do contrato e o mês do primeiro snapshot do projeto.
- **Etapa atual e situação** (No prazo/Atenção/Atrasado, de `situationOf` em `@tony/shared`) dependem de previsões que não ficam guardadas por dia. Por isso são sempre as **de hoje**; num relatório de mês fechado, as colunas se chamam "Etapa hoje" e "Situação hoje". Os % e o avanço é que são do período.
- **Marcos:** a situação é calculada pelas datas em relação ao fim do período: realizado até o fim → "Concluído em dd/mm"; não realizado e previsto antes do fim → "Atrasado"; senão "Previsto para dd/mm".
- **Pendências do cliente:** nova coluna `resolved_at` em `client_pendings`, preenchida quando a pendência passa a "done" e apagada se for reaberta. Aberta no fim do período = criada até o fim e (ainda aberta ou resolvida depois do fim). Resolvida no período = `resolved_at` dentro do período. Pendências já concluídas antes desta mudança (sem `resolved_at`) contam como resolvidas antes de qualquer período e não aparecem.
- **Atualizações do período:** cada entrada do feed mostra o resumo (gerado pelo sistema, o mesmo que o cliente já vê) e a nota para o cliente. O relatório usa a mesma consulta do feed do modo Dados (`listFeed`), nunca as notas internas (`item_notes` internas).
- **Fotos do período:** as mesmas que o cliente vê na aba Fotos (mesma consulta de `listPhotos`), só as prontas e com miniatura; a data é `taken_at`, ou `created_at` se não houver.
- **Fotos e logo vão embutidos no PDF** (não por link), para o arquivo funcionar offline e não expirar.

## 6. Como é feito (abordagens)

| Abordagem | Como | Prós | Contras |
|---|---|---|---|
| **A. Chromium headless na API** *(escolhida; já prevista no documento-mãe §8)* | A API monta uma página HTML com CSS de impressão (curva em SVG, imagens embutidas) e o Chromium a converte em PDF (`playwright-core`, `page.setContent` + `page.pdf`, com cabeçalho/rodapé e numeração). | Layout fiel e fácil de ajustar com HTML/CSS; tabelas quebram página sozinhas; numeração "X de Y" nativa. | Imagem Docker da API cresce (~300–400 MB com o Chromium e fontes); geração usa memória. |
| B. Biblioteca de desenho de PDF (pdfkit, react-pdf) | Desenhar texto, tabelas e gráfico por código. | Sem navegador; imagem leve. | Quebra de página, tabelas e curva desenhadas à mão; ajustes visuais caros. |
| C. Impressão do navegador (`window.print`) | Uma página de impressão no site; o usuário escolhe "Salvar como PDF". | Zero servidor. | Resultado muda por navegador; margens/numeração não confiáveis; passo extra para o usuário. |

**Escolha: A.** O documento-mãe já fixou Chromium headless para o PDF; B custaria muito em layout, e C não entrega um arquivo consistente para anexar em processo.

**Decisões de construção (minhas, para conferir):**
- **Geração na hora, não em fila.** O documento-mãe citava pg-boss para o PDF; um relatório leva poucos segundos, então a rota responde o PDF direto. Uma única instância do Chromium é aberta na primeira geração e reaproveitada; no máximo 2 gerações ao mesmo tempo; tempo-limite de 30 s. Ocupado ou estourou o tempo: resposta 503 com "Muitos relatórios sendo gerados agora; tente de novo em alguns segundos."
- **Rota:** `GET /api/projects/:projectId/report.pdf?periodo=2026-11` ou `?periodo=inicio`. Mês fora do intervalo contrato→hoje ou formato inválido: 400 com mensagem clara.
- **HTML gerado na API** por funções TypeScript simples (sem React no servidor), escapando todo texto vindo do banco.
- **Fontes embutidas** (Inter, a mesma do site), para o PDF sair igual no Docker e em qualquer máquina.
- **Docker:** as duas imagens da API (`Dockerfile` e `Dockerfile.dev`) passam a instalar o Chromium e as dependências de sistema dele. Caminho do executável por variável de ambiente (`CHROMIUM_PATH`), com padrão para o instalado na imagem.
- **Fotos:** usa a miniatura já gerada (não o original), redimensionada para caber; até 12.

## 7. Fora do escopo

- Enviar o PDF por e-mail ou gerar relatórios agendados (o resumo diário por e-mail é outro item da Fase 3).
- Assinatura digital (ICP-Brasil) ou certificação do documento.
- Escolher quais seções entram, ou personalizar o layout por cliente.
- Imagem do holograma no PDF.
- Qualquer número com cara de medição contratual.

## 8. O que seria um fracasso mesmo funcionando

- Um % no PDF diferente do da tela para o mesmo dia.
- Uma nota interna da fábrica aparecer no relatório do cliente.
- O PDF de um projeto acessível por quem não tem acesso a ele.
- O documento ser lido como boletim de medição.
- Texto cortado, tabela partida no meio de uma linha, ou página que só fica legível em cores.

## 9. Fica com o construtor

- Arquitetura interna dos módulos (montagem de dados × HTML × conversão).
- Detalhes visuais finos dentro das regras da §4 (tamanhos, espaçamentos, ícones).
- Como testar a geração real do PDF neste ambiente (Chromium em `/opt/pw-browsers/chromium` via `PW_CHROMIUM_PATH`).
