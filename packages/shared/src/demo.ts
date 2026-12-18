import type { IsoDate } from './dates.js';
import { STAGE_TEMPLATES, type ItemKind, type ProjectStatus } from './constants.js';
import type { ItemCalc, StageCalc } from './progress.js';

export type DemoStage = StageCalc & { name: string; position: number };

export interface DemoTask {
  text: string;
  done: boolean;
}

export interface DemoItem {
  tag: string;
  name: string;
  /** código da zona */
  zone: string;
  kind: ItemKind;
  weight: number;
  stages: DemoStage[];
  tasks: DemoTask[];
}

export interface DemoProjectData {
  code: string;
  name: string;
  city: string;
  state: string;
  contractDate: IsoDate;
  contractDelivery: IsoDate;
  /** data das tarefas concluídas (sem ela, `contractDate`) */
  statusDate?: IsoDate;
  status: ProjectStatus;
  zones: { code: string; name: string; position: number }[];
  items: DemoItem[];
  milestones: {
    name: string;
    plannedDate: IsoDate;
    forecastDate: IsoDate | null;
    actualDate: IsoDate | null;
    note: string;
  }[];
  pendings: { title: string; owner: string; dueDate: IsoDate; status: 'open' | 'done'; note: string }[];
}

// ---------------------------------------------------------------- passos de fabricação (Notion)

/**
 * Status de um passo de fabricação no Notion: C completo · A em andamento · I incompleto ·
 * N não iniciado (ou vazio) · X não se aplica.
 */
export type StepStatus = 'C' | 'A' | 'I' | 'N' | 'X';

/** Os 9 passos de fabricação do Notion, na ordem, com o texto da tarefa no checklist. */
export const FABRICATION_STEPS: readonly string[] = [
  'Detalhamento',
  'Corte e dobra',
  'Fabricação',
  'Pintura',
  'Acionamento',
  'Correia',
  'Montagem (fábrica)',
  'Elemento de máquina',
  'Usinagem',
];

const STEP_SCORE: Record<Exclude<StepStatus, 'X'>, number> = { C: 1, A: 0.5, I: 0.5, N: 0 };
const STEP_SUFFIX: Record<Exclude<StepStatus, 'X'>, string> = { C: '', A: ' (em andamento)', I: ' (incompleto)', N: '' };

/** % de fabricação como a coluna "Progresso" do Notion: os passos "X" não contam. */
export function fabricationPercent(statuses: StepStatus[]): number {
  const counted = statuses.filter((s): s is Exclude<StepStatus, 'X'> => s !== 'X');
  if (counted.length === 0) return 0;
  const sum = counted.reduce((acc, s) => acc + STEP_SCORE[s], 0);
  return Math.round((sum / counted.length) * 100);
}

/** Checklist da peça: um item por passo que se aplica; completo = concluído. */
export function fabricationTasks(statuses: StepStatus[]): DemoTask[] {
  return statuses.flatMap((s, i) =>
    s === 'X' ? [] : [{ text: `${FABRICATION_STEPS[i]}${STEP_SUFFIX[s]}`, done: s === 'C' }],
  );
}

// ---------------------------------------------------------------- UTM Orizon

/**
 * Peças da UTM Orizon (Notion "Cronograma de projeto | Orizon"), na ordem da tabela da spec
 * (docs/superpowers/specs/2026-12-18-demo-orizon-design.md). `nums` vazio = peça única, sem número no nome;
 * `status` = os 9 passos de `FABRICATION_STEPS`; `model: false` = sem forma no 3D (só no modo Dados).
 */
interface OrizonGroup {
  zone: string;
  prefix: string;
  nums: number[];
  name: string;
  status: string;
  model?: false;
}

const N3 = [1, 2, 3];
const N4 = [1, 2, 3, 4];

const ORIZON_GROUPS: OrizonGroup[] = [
  { zone: 'Z1', prefix: 'SL', nums: N3, name: 'Silo', status: 'C C C C X X X X X' },
  { zone: 'Z1', prefix: 'FA', nums: N3, name: 'Feeder de alimentação', status: 'C C C C C X C C C' },
  { zone: 'Z2', prefix: 'PT', nums: N3, name: 'Plataforma triagem primária', status: 'C C C C X X X X X' },
  { zone: 'Z2', prefix: 'TT', nums: N3, name: 'TC triagem primária', status: 'C C N N N N N N N' },
  { zone: 'Z2', prefix: 'BT', nums: N3, name: 'Bicas triagem primária', status: 'C C C X X X X X X' },
  { zone: 'Z2', prefix: 'GP', nums: N3, name: 'Guarda-corpo mezanino pesado', status: 'C C C C X X X X X' },
  { zone: 'Z3', prefix: 'RS', nums: N3, name: 'Rasgador de sacolas', status: 'C C C C C X C I C' },
  { zone: 'Z4', prefix: 'CB', nums: N3, name: 'Classificador balístico', status: 'C C A A N X A C C' },
  { zone: 'Z4', prefix: 'MS', nums: N3, name: 'Multi-separador', status: 'C C A N N X N C N', model: false },
  { zone: 'Z4', prefix: 'TH', nums: N3, name: 'TC high speed', status: 'C N N N N N N N N', model: false },
  { zone: 'Z4', prefix: 'TL', nums: N3, name: 'Transportador de correia classificação leves', status: 'C N N N N N N N N' },
  { zone: 'Z4', prefix: 'TP', nums: N3, name: 'TC classificação pesados', status: 'C N N N N N N N N', model: false },
  { zone: 'Z4', prefix: 'PP', nums: N3, name: 'TC produto pesado', status: 'C N N N N N N N N', model: false },
  { zone: 'Z4', prefix: 'BC', nums: [], name: 'Bicas de classificação', status: 'C N N X X X X X X', model: false },
  { zone: 'Z4', prefix: 'GL', nums: [1], name: 'Guarda-corpo mezanino leve', status: 'C C C A X X X X X' },
  { zone: 'Z4', prefix: 'GL', nums: [2, 3], name: 'Guarda-corpo mezanino leve', status: 'C C C C X X X X X' },
  { zone: 'Z5', prefix: 'SM', nums: N3, name: 'Separador magnético', status: 'C C C C C C C C C' },
  { zone: 'Z5', prefix: 'ES', nums: N3, name: 'Estrutura separador magnético', status: 'A N N N X X X X X' },
  { zone: 'Z5', prefix: 'SA', nums: [], name: 'Separador de alumínio', status: 'C C C C C C C C C', model: false },
  { zone: 'Z6', prefix: 'TF', nums: N3, name: 'Tubulação suspensão pneumática filme', status: 'C C C N X X X X X' },
  { zone: 'Z6', prefix: 'VF', nums: N4, name: 'Ventilador suspensão pneumática plástico filme', status: 'C C C C C X C C C', model: false },
  { zone: 'Z6', prefix: 'VS', nums: N3, name: 'Ventilador de suspensão pneumática', status: 'C C C C C X C C C' },
  { zone: 'Z6', prefix: 'VI', nums: N3, name: 'Ventilador de insuflamento', status: 'C C C C C X C C C', model: false },
  { zone: 'Z6', prefix: 'VD', nums: N3, name: 'Válvula de descarga', status: 'C C C C C X C C C', model: false },
  { zone: 'Z6', prefix: 'VP', nums: [], name: 'Válvula descarga pratos distribuidores', status: 'C C C C N X C C C', model: false },
  { zone: 'Z6', prefix: 'SC', nums: [], name: 'Separador ciclone', status: 'C C C C X X X X X' },
  { zone: 'Z6', prefix: 'PV', nums: [], name: 'Plataforma válvula', status: 'A N N A X X N X X', model: false },
  { zone: 'Z7', prefix: 'TO', nums: N3, name: 'TC coletor de orgânico', status: 'C C N N N N N N N', model: false },
  { zone: 'Z7', prefix: 'OS', nums: [], name: 'TC saída de orgânico', status: 'C N N N N N N N N', model: false },
  { zone: 'Z7', prefix: 'TR', nums: [], name: 'TC saída rejeito', status: 'C N N N N N N N N' },
  { zone: 'Z7', prefix: 'TG', nums: [], name: 'Transportes coletores gerais', status: 'C N N N N N N N N' },
  { zone: 'Z7', prefix: 'TX', nums: [], name: 'Transferências', status: 'A N N N X X N X X', model: false },
  { zone: 'Z7', prefix: 'CV', nums: [], name: 'Cavaletes esteira', status: 'A N N N X X N X X', model: false },
  { zone: 'Z8', prefix: 'GA', nums: N4, name: 'Gaiola de armazenamento', status: 'C N N X X X X X X' },
  { zone: 'Z9', prefix: 'PN', nums: [], name: 'Painel elétrico', status: 'A X X X X X N N X', model: false },
  { zone: 'Z9', prefix: 'IE', nums: [], name: 'Instalação elétrica', status: 'A X X X X X N N X', model: false },
];

/** Datas previstas de cada etapa (cronograma físico), iguais para todas as peças. */
const ORIZON_PLANNED: [IsoDate, IsoDate][] = [
  ['2026-07-01', '2027-03-30'],
  ['2027-02-01', '2027-04-10'],
  ['2027-02-10', '2027-04-30'],
  ['2027-04-01', '2027-05-30'],
];
/** Todas as peças começaram a fabricação no início previsto (o documento não indica atraso). */
const ORIZON_FABRICATION_START: IsoDate = '2026-07-01';

function parseSteps(status: string): StepStatus[] {
  const steps = status.split(' ');
  if (steps.length !== FABRICATION_STEPS.length || steps.some((s) => !'CAINX'.includes(s) || s.length !== 1)) {
    throw new Error(`Status de fabricação inválido: "${status}"`);
  }
  return steps as StepStatus[];
}

/**
 * 4 etapas do modelo `equipment`. Só a Fabricação andou: % do Notion, sem previsão própria e sem término
 * realizado mesmo a 100% (os documentos não dizem quando cada peça terminou).
 */
function orizonStages(fabrication: number): DemoStage[] {
  return STAGE_TEMPLATES.equipment.stages.map((t, i) => {
    const [plannedStart, plannedEnd] = ORIZON_PLANNED[i]!;
    return {
      name: t.name,
      position: i,
      weight: t.weight,
      percent: i === 0 ? fabrication : 0,
      plannedStart,
      plannedEnd,
      forecastEnd: null,
      actualStart: i === 0 ? ORIZON_FABRICATION_START : null,
      actualEnd: null,
      visual: t.visual,
      isField: t.isField,
    };
  });
}

const ORIZON_PIECES = ORIZON_GROUPS.flatMap((g) => {
  const steps = parseSteps(g.status);
  return (g.nums.length ? g.nums : [1]).map((n) => ({
    model: g.model ?? true,
    item: {
      tag: `${g.prefix}-${String(n).padStart(2, '0')}`,
      name: g.nums.length ? `${g.name} ${n}` : g.name,
      zone: g.zone,
      kind: 'equipment',
      weight: 1,
      stages: orizonStages(fabricationPercent(steps)),
      tasks: fabricationTasks(steps),
    } satisfies DemoItem,
  }));
});

/**
 * Usina de demonstração: a UTM da Orizon, pelos cronogramas oficiais da fábrica (sem valores financeiros).
 * Cidade e UF não estão nos documentos: o administrador corrige no painel.
 */
export const DEMO_PROJECT: DemoProjectData = {
  code: 'ORIZON',
  name: 'UTM Orizon',
  city: 'A informar',
  state: '--',
  contractDate: '2025-03-30',
  contractDelivery: '2027-05-30',
  statusDate: '2026-12-08',
  status: 'manufacturing',
  zones: [
    { code: 'Z1', name: 'Recepção e alimentação', position: 0 },
    { code: 'Z2', name: 'Triagem primária', position: 1 },
    { code: 'Z3', name: 'Abertura', position: 2 },
    { code: 'Z4', name: 'Classificação', position: 3 },
    { code: 'Z5', name: 'Separação de metais', position: 4 },
    { code: 'Z6', name: 'Aspiração de filmes', position: 5 },
    { code: 'Z7', name: 'Transportes e rejeito', position: 6 },
    { code: 'Z8', name: 'Armazenamento', position: 7 },
    { code: 'Z9', name: 'Elétrica', position: 8 },
  ],
  items: ORIZON_PIECES.map((p) => p.item),
  milestones: [
    { name: 'Projeto e Engenharia concluído', plannedDate: '2025-09-10', forecastDate: null, actualDate: '2025-09-10', note: 'Desenvolvimento do projeto, estruturação contratual e despesas pré-operacionais.' },
    { name: 'Serviços preliminares concluídos', plannedDate: '2026-07-31', forecastDate: null, actualDate: '2026-07-31', note: 'Projetos executivos, especificações e liberação técnica.' },
    { name: 'Fabricação e fornecimento concluídos', plannedDate: '2027-03-30', forecastDate: null, actualDate: null, note: 'Suprimentos, fabricação, usinagem, pintura e integração eletromecânica dos equipamentos.' },
    { name: 'Transporte e mobilização concluídos', plannedDate: '2027-04-10', forecastDate: null, actualDate: null, note: 'Embalagem, logística, transporte e descarga dos equipamentos.' },
    { name: 'Montagem e instalação concluídas', plannedDate: '2027-04-30', forecastDate: null, actualDate: null, note: 'Montagem mecânica, instalações elétricas, integração e inspeções.' },
    { name: 'Comissionamento e entrega definitiva', plannedDate: '2027-05-30', forecastDate: null, actualDate: null, note: 'Testes operacionais, ajustes, treinamento, aceite técnico e entrega definitiva.' },
  ],
  pendings: [],
};

/** Peças da demonstração sem forma no modelo 3D (aparecem só no modo Dados), na ordem dos itens. */
export const DEMO_NO_MODEL_TAGS: readonly string[] = ORIZON_PIECES.filter((p) => !p.model).map((p) => p.item.tag);

export function demoItemCalc(item: DemoItem): ItemCalc {
  return {
    id: item.tag,
    zoneId: item.zone,
    kind: item.kind,
    weight: item.weight,
    stages: item.stages,
  };
}
