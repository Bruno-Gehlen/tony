import { describe, expect, it } from 'vitest';
import { STAGE_TEMPLATES } from '../src/constants.js';
import {
  DEMO_NO_MODEL_TAGS,
  DEMO_PROJECT,
  FABRICATION_STEPS,
  demoItemCalc,
  fabricationPercent,
  fabricationTasks,
  type StepStatus,
} from '../src/demo.js';
import { itemPercent } from '../src/progress.js';

/**
 * Tabela de peças da spec (docs/superpowers/specs/2026-12-18-demo-orizon-design.md), linha por linha:
 * setor, prefixo da tag, números (vazio = peça única sem número no nome), nome, status dos 9 passos e "% fab.".
 */
const SPEC: [zone: string, prefix: string, nums: number[], name: string, status: string, pct: number][] = [
  ['Z1', 'SL', [1, 2, 3], 'Silo', 'C C C C X X X X X', 100],
  ['Z1', 'FA', [1, 2, 3], 'Feeder de alimentação', 'C C C C C X C C C', 100],
  ['Z2', 'PT', [1, 2, 3], 'Plataforma triagem primária', 'C C C C X X X X X', 100],
  ['Z2', 'TT', [1, 2, 3], 'TC triagem primária', 'C C N N N N N N N', 22],
  ['Z2', 'BT', [1, 2, 3], 'Bicas triagem primária', 'C C C X X X X X X', 100],
  ['Z2', 'GP', [1, 2, 3], 'Guarda-corpo mezanino pesado', 'C C C C X X X X X', 100],
  ['Z3', 'RS', [1, 2, 3], 'Rasgador de sacolas', 'C C C C C X C I C', 94],
  ['Z4', 'CB', [1, 2, 3], 'Classificador balístico', 'C C A A N X A C C', 69],
  ['Z4', 'MS', [1, 2, 3], 'Multi-separador', 'C C A N N X N C N', 44],
  ['Z4', 'TH', [1, 2, 3], 'TC high speed', 'C N N N N N N N N', 11],
  ['Z4', 'TL', [1, 2, 3], 'Transportador de correia classificação leves', 'C N N N N N N N N', 11],
  ['Z4', 'TP', [1, 2, 3], 'TC classificação pesados', 'C N N N N N N N N', 11],
  ['Z4', 'PP', [1, 2, 3], 'TC produto pesado', 'C N N N N N N N N', 11],
  ['Z4', 'BC', [], 'Bicas de classificação', 'C N N X X X X X X', 33],
  ['Z4', 'GL', [1], 'Guarda-corpo mezanino leve', 'C C C A X X X X X', 88],
  ['Z4', 'GL', [2, 3], 'Guarda-corpo mezanino leve', 'C C C C X X X X X', 100],
  ['Z5', 'SM', [1, 2, 3], 'Separador magnético', 'C C C C C C C C C', 100],
  ['Z5', 'ES', [1, 2, 3], 'Estrutura separador magnético', 'A N N N X X X X X', 13],
  ['Z5', 'SA', [], 'Separador de alumínio', 'C C C C C C C C C', 100],
  ['Z6', 'TF', [1, 2, 3], 'Tubulação suspensão pneumática filme', 'C C C N X X X X X', 75],
  ['Z6', 'VF', [1, 2, 3, 4], 'Ventilador suspensão pneumática plástico filme', 'C C C C C X C C C', 100],
  ['Z6', 'VS', [1, 2, 3], 'Ventilador de suspensão pneumática', 'C C C C C X C C C', 100],
  ['Z6', 'VI', [1, 2, 3], 'Ventilador de insuflamento', 'C C C C C X C C C', 100],
  ['Z6', 'VD', [1, 2, 3], 'Válvula de descarga', 'C C C C C X C C C', 100],
  ['Z6', 'VP', [], 'Válvula descarga pratos distribuidores', 'C C C C N X C C C', 88],
  ['Z6', 'SC', [], 'Separador ciclone', 'C C C C X X X X X', 100],
  ['Z6', 'PV', [], 'Plataforma válvula', 'A N N A X X N X X', 20],
  ['Z7', 'TO', [1, 2, 3], 'TC coletor de orgânico', 'C C N N N N N N N', 22],
  ['Z7', 'OS', [], 'TC saída de orgânico', 'C N N N N N N N N', 11],
  ['Z7', 'TR', [], 'TC saída rejeito', 'C N N N N N N N N', 11],
  ['Z7', 'TG', [], 'Transportes coletores gerais', 'C N N N N N N N N', 11],
  ['Z7', 'TX', [], 'Transferências', 'A N N N X X N X X', 10],
  ['Z7', 'CV', [], 'Cavaletes esteira', 'A N N N X X N X X', 10],
  ['Z8', 'GA', [1, 2, 3, 4], 'Gaiola de armazenamento', 'C N N X X X X X X', 33],
  ['Z9', 'PN', [], 'Painel elétrico', 'A X X X X X N N X', 17],
  ['Z9', 'IE', [], 'Instalação elétrica', 'A X X X X X N N X', 17],
];

const steps = (s: string) => s.split(' ') as StepStatus[];

const EXPECTED = SPEC.flatMap(([zone, prefix, nums, name, status, pct]) =>
  (nums.length ? nums : [1]).map((n) => ({
    tag: `${prefix}-0${n}`,
    name: nums.length ? `${name} ${n}` : name,
    zone,
    status: steps(status),
    pct,
  })),
);

const ZONES = [
  ['Z1', 'Recepção e alimentação'],
  ['Z2', 'Triagem primária'],
  ['Z3', 'Abertura'],
  ['Z4', 'Classificação'],
  ['Z5', 'Separação de metais'],
  ['Z6', 'Aspiração de filmes'],
  ['Z7', 'Transportes e rejeito'],
  ['Z8', 'Armazenamento'],
  ['Z9', 'Elétrica'],
];

const PLANNED = [
  ['2026-07-01', '2027-03-30'],
  ['2027-02-01', '2027-04-10'],
  ['2027-02-10', '2027-04-30'],
  ['2027-04-01', '2027-05-30'],
];

describe('fabricationPercent (conta do Notion)', () => {
  it.each(SPEC.map(([, prefix, nums, , status, pct]) => [`${prefix}-0${nums[0] ?? 1}`, status, pct] as const))(
    '%s: %s → %i%%',
    (_tag, status, pct) => {
      expect(fabricationPercent(steps(status))).toBe(pct);
    },
  );

  it('os "Progresso" do Notion que a fábrica conhece de cor aparecem na tabela', () => {
    const seen = new Set(SPEC.map((r) => r[5]));
    for (const p of [94, 100, 69, 11, 33, 10, 17, 13, 88, 22, 75, 44, 20]) expect(seen.has(p), String(p)).toBe(true);
  });

  it('X não conta; C = 1, A = 0,5, I = 0,5, N = 0', () => {
    expect(fabricationPercent(steps('C X X X X X X X X'))).toBe(100);
    expect(fabricationPercent(steps('A I X X X X X X X'))).toBe(50);
    expect(fabricationPercent(steps('N C X X X X X X X'))).toBe(50);
  });
});

describe('fabricationTasks', () => {
  it('os 9 passos, na ordem', () => {
    expect(FABRICATION_STEPS).toEqual([
      'Detalhamento', 'Corte e dobra', 'Fabricação', 'Pintura', 'Acionamento', 'Correia',
      'Montagem (fábrica)', 'Elemento de máquina', 'Usinagem',
    ]);
  });

  it('rasgador: 8 tarefas, "Elemento de máquina (incompleto)" aberta, "Montagem (fábrica)" concluída', () => {
    const tasks = fabricationTasks(steps('C C C C C X C I C'));
    expect(tasks).toHaveLength(8);
    expect(tasks.find((t) => t.text === 'Elemento de máquina (incompleto)')).toEqual({ text: 'Elemento de máquina (incompleto)', done: false });
    expect(tasks.find((t) => t.text === 'Montagem (fábrica)')).toEqual({ text: 'Montagem (fábrica)', done: true });
    expect(tasks.map((t) => t.text)).not.toContain('Correia');
  });

  it('painel elétrico: só os passos que se aplicam, todos abertos', () => {
    expect(fabricationTasks(steps('A X X X X X N N X'))).toEqual([
      { text: 'Detalhamento (em andamento)', done: false },
      { text: 'Montagem (fábrica)', done: false },
      { text: 'Elemento de máquina', done: false },
    ]);
  });
});

describe('DEMO_PROJECT (UTM Orizon)', () => {
  const P = DEMO_PROJECT;

  it('dados do projeto pelos documentos oficiais', () => {
    expect(P).toMatchObject({
      code: 'ORIZON',
      name: 'UTM Orizon',
      city: 'A informar',
      state: '--',
      contractDate: '2025-03-30',
      contractDelivery: '2027-05-30',
      status: 'manufacturing',
      statusDate: '2026-12-08',
    });
    expect(P.pendings).toEqual([]);
  });

  it('9 setores, na ordem do processo', () => {
    expect(P.zones.map((z) => [z.code, z.name])).toEqual(ZONES);
    expect(P.zones.map((z) => z.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('83 peças com as tags, nomes e setores da tabela, na ordem; 6, 12, 3, 22, 7, 19, 8, 4, 2 por setor', () => {
    expect(P.items).toHaveLength(83);
    expect(P.items.map((i) => i.tag)).toEqual(EXPECTED.map((e) => e.tag));
    expect(P.items.map((i) => i.name)).toEqual(EXPECTED.map((e) => e.name));
    expect(P.items.map((i) => i.zone)).toEqual(EXPECTED.map((e) => e.zone));
    expect(ZONES.map(([code]) => P.items.filter((i) => i.zone === code).length)).toEqual([6, 12, 3, 22, 7, 19, 8, 4, 2]);
    expect(new Set(P.items.map((i) => i.tag)).size).toBe(83);
  });

  it('toda peça é equipamento de peso 1, sem obra civil', () => {
    for (const i of P.items) expect([i.kind, i.weight], i.tag).toEqual(['equipment', 1]);
    expect(P.items.some((i) => i.kind === 'civil')).toBe(false);
  });

  it('4 etapas do modelo equipment, com as datas previstas da spec', () => {
    const tpl = STAGE_TEMPLATES.equipment.stages;
    for (const i of P.items) {
      expect(i.stages.map((s) => [s.name, s.position, s.weight, s.visual, s.isField]), i.tag).toEqual(
        tpl.map((t, k) => [t.name, k, t.weight, t.visual, t.isField]),
      );
      expect(i.stages.map((s) => [s.plannedStart, s.plannedEnd]), i.tag).toEqual(PLANNED);
    }
  });

  it('Fabricação com o % do Notion, iniciada em 2026-07-01, sem previsão nem término; as outras a 0', () => {
    P.items.forEach((i, k) => {
      const [fab, ...rest] = i.stages;
      expect(fab, i.tag).toMatchObject({
        percent: EXPECTED[k]!.pct,
        actualStart: '2026-07-01',
        forecastEnd: null,
        actualEnd: null,
      });
      for (const s of rest) {
        expect(s, `${i.tag} ${s.name}`).toMatchObject({ percent: 0, actualStart: null, actualEnd: null, forecastEnd: null });
      }
    });
  });

  it('% da peça = metade do % de fabricação; tarefas = passos do Notion', () => {
    P.items.forEach((i, k) => {
      expect(itemPercent(demoItemCalc(i).stages), i.tag).toBeCloseTo(EXPECTED[k]!.pct / 2);
      expect(i.tasks, i.tag).toEqual(fabricationTasks(EXPECTED[k]!.status));
    });
  });

  it('os 6 marcos do cronograma', () => {
    expect(P.milestones).toEqual([
      { name: 'Projeto e Engenharia concluído', plannedDate: '2025-09-10', forecastDate: null, actualDate: '2025-09-10', note: 'Desenvolvimento do projeto, estruturação contratual e despesas pré-operacionais.' },
      { name: 'Serviços preliminares concluídos', plannedDate: '2026-07-31', forecastDate: null, actualDate: '2026-07-31', note: 'Projetos executivos, especificações e liberação técnica.' },
      { name: 'Fabricação e fornecimento concluídos', plannedDate: '2027-03-30', forecastDate: null, actualDate: null, note: 'Suprimentos, fabricação, usinagem, pintura e integração eletromecânica dos equipamentos.' },
      { name: 'Transporte e mobilização concluídos', plannedDate: '2027-04-10', forecastDate: null, actualDate: null, note: 'Embalagem, logística, transporte e descarga dos equipamentos.' },
      { name: 'Montagem e instalação concluídas', plannedDate: '2027-04-30', forecastDate: null, actualDate: null, note: 'Montagem mecânica, instalações elétricas, integração e inspeções.' },
      { name: 'Comissionamento e entrega definitiva', plannedDate: '2027-05-30', forecastDate: null, actualDate: null, note: 'Testes operacionais, ajustes, treinamento, aceite técnico e entrega definitiva.' },
    ]);
  });

  it('DEMO_NO_MODEL_TAGS: as 34 peças sem forma no 3D (o separador de alumínio entre elas), na ordem dos itens', () => {
    const spec = [
      'BC-01', 'MS-01', 'MS-02', 'MS-03', 'SA-01', 'TH-01', 'TH-02', 'TH-03', 'TP-01', 'TP-02', 'TP-03',
      'PP-01', 'PP-02', 'PP-03', 'VF-01', 'VF-02', 'VF-03', 'VF-04', 'VI-01', 'VI-02', 'VI-03',
      'VD-01', 'VD-02', 'VD-03', 'VP-01', 'PV-01', 'TO-01', 'TO-02', 'TO-03', 'OS-01', 'TX-01',
      'CV-01', 'PN-01', 'IE-01',
    ];
    expect(DEMO_NO_MODEL_TAGS).toHaveLength(34);
    expect([...DEMO_NO_MODEL_TAGS].sort()).toEqual([...spec].sort());
    const order = P.items.map((i) => i.tag);
    expect(DEMO_NO_MODEL_TAGS).toEqual(order.filter((t) => spec.includes(t)));
  });
});

describe('STAGE_TEMPLATES', () => {
  it('equipment: as 4 etapas oficiais, pesos somando 100', () => {
    expect(STAGE_TEMPLATES.equipment.stages).toEqual([
      { name: 'Fabricação', weight: 50, visual: 'outline', isField: false },
      { name: 'Transporte e mobilização', weight: 5, visual: 'translucent', isField: false },
      { name: 'Montagem e instalação', weight: 35, visual: 'assembling', isField: true },
      { name: 'Comissionamento e entrega', weight: 10, visual: 'assembled', isField: true },
    ]);
  });

  it('civil não muda', () => {
    expect(STAGE_TEMPLATES.civil.stages.map((s) => [s.name, s.weight])).toEqual([
      ['Projeto', 10], ['Fundação', 20], ['Estrutura metálica', 30], ['Cobertura', 25], ['Fechamento e piso', 15],
    ]);
  });
});
