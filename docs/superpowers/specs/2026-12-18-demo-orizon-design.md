# Demonstração Orizon — design

**Data:** 2026-12-18 · **Fontes oficiais (fornecidas pela fábrica):** "Cronograma Físico-Financeiro — Projeto
Orizon" (só datas e descrições das etapas; os valores financeiros são ignorados por decisão do usuário) e
"Cronograma de projeto | Orizon" (Notion, status de fabricação por equipamento, exportado em PDF).

## Por que

A usina de demonstração deixa de ser inventada e passa a ser a UTM da Orizon, com as peças, os status e as
datas dos documentos oficiais da fábrica. Nada que não esteja nos documentos entra como dado do projeto.

## Decisões do usuário

- Base **inteira** nos dois documentos; o que for financeiro é ignorado.
- % por **peso técnico**: Fabricação 50 · Transporte e mobilização 5 · Montagem e instalação 35 ·
  Comissionamento e entrega 10.
- Aprovado o desenho proposto (setores por etapa do processo, 4 etapas por peça, passos do Notion como
  checklist, marcos pelas etapas do cronograma, sem pendências inventadas, 3D por peça numerada).

## Abordagens consideradas

1. **4 etapas por peça + passos do Notion como checklist** *(escolhida)*. O % da Fabricação é a conta do
   Notion. Mantém o modelo de dados e os estados visuais do holograma; o cronograma oficial só dá datas por
   etapa, não por passo.
2. Cada passo do Notion como etapa própria (até 9 + 3). Descartada: o cronograma não dá datas por passo, a
   gaveta fica longa e o funil "por etapa" perde sentido.
3. Manter as 5 etapas antigas e só trocar datas. Descartada: "Projeto" por peça não existe nos documentos
   (Projeto e Engenharia é do projeto inteiro e já terminou) e os nomes não seriam os oficiais.

## O projeto

| Campo | Valor |
|---|---|
| Código (URL `/p/ORIZON`) | `ORIZON` |
| Nome | UTM Orizon |
| Cidade / UF | `A informar` / `--` (os documentos não dizem; o administrador corrige no painel) |
| Início | 2025-03-30 (início realizado de "Serviços preliminares", a data mais antiga do cronograma) |
| Entrega contratual | 2027-05-30 (fim de "Comissionamento e entrega") |
| Situação | Fabricação (`manufacturing`) |
| Data dos status | 2026-12-08 (término "realizado" informado para a Fabricação; usada como data das tarefas concluídas) |
| Pendências do cliente | nenhuma (os documentos não têm) |

## Etapas de cada equipamento (novo modelo padrão)

O modelo `equipment` de etapas passa a ser este — vale para peças novas cadastradas no painel e para a
demonstração. O modelo `civil` não muda.

| # | Etapa | Peso | Visual | Em campo | Previsto (todas as peças) |
|---|---|---|---|---|---|
| 0 | Fabricação | 50 | outline | não | 2026-07-01 → 2027-03-30 |
| 1 | Transporte e mobilização | 5 | translucent | não | 2027-02-01 → 2027-04-10 |
| 2 | Montagem e instalação | 35 | assembling | sim | 2027-02-10 → 2027-04-30 |
| 3 | Comissionamento e entrega | 10 | assembled | sim | 2027-04-01 → 2027-05-30 |

- **Fabricação:** % = conta do Notion; início realizado 2026-07-01 (todas as peças já começaram); sem previsão
  própria (o documento não indica atraso); término realizado **vazio** mesmo a 100%, porque os documentos não
  dizem quando cada peça terminou.
- As outras três etapas: 0%, sem datas realizadas.

**Conta do Notion (conferida com a coluna "Progresso"):** sobre os 9 passos, ignorando os "não se aplica":
completo = 1, em andamento = 0,5, incompleto = 0,5, não iniciado ou vazio = 0; % = arredondamento de
`soma / passos que se aplicam × 100`.

**Passos (nesta ordem) e texto no checklist:** Detalhamento · Corte e dobra · Fabricação · Pintura ·
Acionamento · Correia · **Montagem (fábrica)** · Elemento de máquina · Usinagem. Só entram os que se aplicam.
Completo = tarefa concluída; em andamento → texto com " (em andamento)"; incompleto → " (incompleto)";
não iniciado → só o nome.

## Setores e peças (50, do PDF do Notion)

Status na ordem dos 9 passos: **C** completo · **A** em andamento · **I** incompleto · **N** não iniciado ou
vazio · **X** não se aplica. Todas as peças com peso 1 (os documentos não pesam peças).

| Setor | Tags | Nome (n = 1, 2, 3…) | Status | % fab. |
|---|---|---|---|---|
| Z1 Recepção e alimentação | SL-01..03 | Silo n | C C C C X X X X X | 100 |
| Z1 | FA-01..03 | Feeder de alimentação n | C C C C C X C C C | 100 |
| Z2 Triagem primária | PT-01..03 | Plataforma triagem primária n | C C C C X X X X X | 100 |
| Z2 | TT-01..03 | TC triagem primária n | C C N N N N N N N | 22 |
| Z2 | BT-01..03 | Bicas triagem primária n | C C C X X X X X X | 100 |
| Z2 | GP-01..03 | Guarda-corpo mezanino pesado n | C C C C X X X X X | 100 |
| Z3 Abertura | RS-01..03 | Rasgador de sacolas n | C C C C C X C I C | 94 |
| Z4 Classificação | CB-01..03 | Classificador balístico n | C C A A N X A C C | 69 |
| Z4 | TL-01..03 | Transportador de correia classificação leves n | C N N N N N N N N | 11 |
| Z4 | BC-01 | Bicas de classificação | C N N X X X X X X | 33 |
| Z4 | TO-01..03 | TC coletor de orgânico n | C C N N N N N N N | 22 |
| Z4 | TH-01..03 | TC high speed n | C N N N N N N N N | 11 |
| Z4 | GL-01 | Guarda-corpo mezanino leve 1 | C C C A X X X X X | 88 |
| Z4 | GL-02..03 | Guarda-corpo mezanino leve n | C C C C X X X X X | 100 |
| Z5 Separação magnética | SM-01..03 | Separador magnético n | C C C C C C C C C | 100 |
| Z5 | ES-01..03 | Estrutura separador magnético n | A N N N X X X X X | 13 |
| Z6 Estruturas e elétrica | GA-01..04 | Gaiola n | C N N X X X X X X | 33 |
| Z6 | CV-01 | Cavaletes esteira | A N N N X X N X X | 10 |
| Z6 | PN-01 | Painel elétrico | A X X X X X N N X | 17 |
| Z6 | IE-01 | Instalação elétrica | A X X X X X N N X | 17 |

Ordem dos itens: a da tabela, linha 1 antes da 2 antes da 3 dentro de cada grupo. Com essas peças a usina
fica em torno de 30% (só a Fabricação andou).

**Refinamento em relação à conversa:** os guarda-corpos do mezanino leve ficam em Classificação (estão na
plataforma das esteiras de leves, longe da triagem primária), e Triagem primária vem antes de Abertura,
porque nas renderizações a catação primária acontece antes do rasgador.

## Marcos (as 6 etapas do cronograma)

| Marco | Previsto | Realizado | Observação (descrição oficial da etapa) |
|---|---|---|---|
| Projeto e Engenharia concluído | 2025-09-10 | 2025-09-10 | Desenvolvimento do projeto, estruturação contratual e despesas pré-operacionais. |
| Serviços preliminares concluídos | 2026-07-31 | 2026-07-31 | Projetos executivos, especificações e liberação técnica. |
| Fabricação e fornecimento concluídos | 2027-03-30 | — | Suprimentos, fabricação, usinagem, pintura e integração eletromecânica dos equipamentos. |
| Transporte e mobilização concluídos | 2027-04-10 | — | Embalagem, logística, transporte e descarga dos equipamentos. |
| Montagem e instalação concluídas | 2027-04-30 | — | Montagem mecânica, instalações elétricas, integração e inspeções. |
| Comissionamento e entrega definitiva | 2027-05-30 | — | Testes operacionais, ajustes, treinamento, aceite técnico e entrega definitiva. |

## O 3D

Cada peça numerada ganha o seu nó (hoje um nó cobre as 3 linhas). Mapeamento (palpite a partir das
renderizações; o usuário pode corrigir):

| Item | Geometria |
|---|---|
| SL-0n | moega da linha n |
| FA-0n | alimentador inclinado da linha n |
| PT-0n | faixa n do piso da plataforma primária, com os pilares dessa faixa e a escada da linha n |
| TT-0n | esteira de catação da linha n na plataforma primária |
| BT-0n | tambores (bicas) de descarte da linha n |
| GP-0n | guarda-corpo da plataforma primária na faixa n |
| RS-0n | rasgador da linha n |
| CB-0n | classificador balístico da linha n — **redesenhado** no lugar do "trommel": mesma carcaça inclinada, sem tambor nem janelas redondas, com o deck de pás e a saída de pesados na ponta baixa |
| TL-0n | esteira da linha n no piso superior do mezanino de leves |
| GL-0n | guarda-corpo do mezanino de leves na faixa n |
| SM-0n | overband da linha n (caixa, tambores, motor) |
| ES-0n | estrutura de apoio do overband da linha n (vira peça sólida, clicável) |
| GA-0n | gaiola amarela da prensa n (são 4 prensas e 4 gaiolas) |
| BC-01, TO-0n, TH-0n, CV-01, PN-01, IE-01 | sem forma no 3D: aparecem só no modo Dados |

O resto vira **ambientação** (sem acompanhamento): galpão (continua clicável só pelas arestas), muro de
empurre, baias de concreto sob a plataforma primária, estrutura do mezanino de leves, prensas (sem as
gaiolas) e as esteiras delas, esteiras de rejeito, caçambas e baia de rejeito, além das ambientações de hoje.

## Outras mudanças que isso exige

- **Funil "Equipamentos por etapa atual":** hoje usa as etapas do modelo padrão. Passa a usar as etapas das
  próprias peças do projeto (ordem por posição), para que projetos antigos e novos mostrem os nomes certos.
- **Cartão "Obra civil · galpão":** some quando o projeto não tem item de obra civil (hoje mostraria "—").
- **Testes:** os testes de cálculo continuam com a usina antiga, que vira um conjunto de dados só de teste
  (`FIXTURE_PROJECT`), com o modelo de 5 etapas congelado dentro dele; os números fixados neles não mudam.
- **Seed:** cria o projeto `ORIZON` se ele não existir, reaproveitando os usuários e organizações de
  demonstração que já existirem. O projeto antigo (0427) não é apagado: quem quiser só a Orizon recria o
  banco (`pnpm backend:reset` no PC; na VPS, os volumes do compose de produção).

## Fora do escopo

- As peças depois de "Carregar mais" no Notion (prensas, rejeito etc.): entram quando chegar a exportação
  completa (CSV).
- Importador de CSV do Notion.
- Medidas reais do 3D (aguardam o DWG/DXF).
