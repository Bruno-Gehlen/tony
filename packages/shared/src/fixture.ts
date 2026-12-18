import { addDays, type IsoDate } from './dates.js';
import type { ItemKind } from './constants.js';
import type { DemoItem, DemoProjectData, DemoStage } from './demo.js';

/**
 * Usina antiga de demonstração, usada só nos testes de cálculo (números fixados).
 * Tem o modelo de 5 etapas congelado aqui, para não depender de `STAGE_TEMPLATES`.
 */

interface RawItem {
  tag: string;
  name: string;
  zone: string;
  kind: ItemKind;
  weight: number;
  /** 0–4, ou 5 = tudo concluído */
  current: number;
  currentPercent: number;
  forecastEnd: IsoDate;
  plannedEnd: IsoDate;
  done?: string[];
  todo?: string[];
}

const FROZEN_TEMPLATES: Record<
  ItemKind,
  { name: string; weight: number; visual: DemoStage['visual']; isField: boolean }[]
> = {
  equipment: [
    { name: 'Projeto', weight: 10, visual: 'outline', isField: false },
    { name: 'Fabricação', weight: 35, visual: 'outline', isField: false },
    { name: 'Transporte', weight: 5, visual: 'translucent', isField: false },
    { name: 'Montagem em campo', weight: 40, visual: 'assembling', isField: true },
    { name: 'Testes', weight: 10, visual: 'assembled', isField: true },
  ],
  civil: [
    { name: 'Projeto', weight: 10, visual: 'outline', isField: false },
    { name: 'Fundação', weight: 20, visual: 'outline', isField: true },
    { name: 'Estrutura metálica', weight: 30, visual: 'translucent', isField: true },
    { name: 'Cobertura', weight: 25, visual: 'assembling', isField: true },
    { name: 'Fechamento e piso', weight: 15, visual: 'assembled', isField: true },
  ],
};

const RAW = {
  code: '0427',
  name: 'UTM Cliente Exemplo',
  city: 'Cidade Exemplo',
  state: 'SP',
  contractDate: '2026-06-02',
  contractDelivery: '2027-03-15',
  status: 'assembly',
  zones: [
    { code: 'Z0', name: 'Obra civil · galpão', position: 0 },
    { code: 'Z1', name: 'Recepção', position: 1 },
    { code: 'Z2', name: 'Abertura e peneiramento', position: 2 },
    { code: 'Z3', name: 'Catação', position: 3 },
    { code: 'Z4', name: 'Prensagem · plástico', position: 4 },
    { code: 'Z5', name: 'Rejeito', position: 5 },
  ],
  items: [
    { tag: 'CIV-01', name: 'Galpão de triagem', zone: 'Z0', kind: 'civil', weight: 3, current: 4, currentPercent: 40, forecastEnd: '2026-12-28', plannedEnd: '2026-12-20', done: ['Fundações e baldrames', 'Estrutura metálica — 8 vãos', 'Cobertura com telha termoacústica'], todo: ['Fechamento lateral (40% feito)', 'Piso industrial — juntas e acabamento', 'Calhas e drenagem pluvial'] },
    { tag: 'MR-01', name: 'Moega de recepção', zone: 'Z1', kind: 'equipment', weight: 1, current: 5, currentPercent: 0, forecastEnd: '2026-12-04', plannedEnd: '2026-12-05' },
    { tag: 'EA-01', name: 'Esteira de alimentação', zone: 'Z1', kind: 'equipment', weight: 1, current: 4, currentPercent: 30, forecastEnd: '2027-01-02', plannedEnd: '2027-01-02' },
    { tag: 'RS-01', name: 'Rasga-sacos', zone: 'Z2', kind: 'equipment', weight: 1, current: 3, currentPercent: 80, forecastEnd: '2027-01-08', plannedEnd: '2027-01-08' },
    { tag: 'PR-01', name: 'Peneira rotativa (trommel)', zone: 'Z2', kind: 'equipment', weight: 1, current: 3, currentPercent: 45, forecastEnd: '2027-01-18', plannedEnd: '2027-01-15', done: ['Base e mancais fixados', 'Tambor içado e alinhado na base'], todo: ['Motorredutor e transmissão', 'Chapas perfuradas (malha 80 mm)', 'Ligação elétrica e teste a vazio'] },
    { tag: 'CT-01', name: 'Cabine de triagem', zone: 'Z3', kind: 'equipment', weight: 1, current: 3, currentPercent: 60, forecastEnd: '2027-01-25', plannedEnd: '2027-01-20', done: ['Pilares e estrutura metálica montados', 'Piso da plataforma e guarda-corpos', 'Esteira de catação posicionada'], todo: ['Fechamento lateral e janelas', 'Elétrica, iluminação e exaustão', 'Calhas de descarte para as baias', 'Escada de acesso'] },
    { tag: 'EC-01', name: 'Esteira de catação', zone: 'Z3', kind: 'equipment', weight: 1, current: 3, currentPercent: 30, forecastEnd: '2027-01-28', plannedEnd: '2027-01-28' },
    { tag: 'BR-01', name: 'Baias de recicláveis', zone: 'Z3', kind: 'equipment', weight: 1, current: 1, currentPercent: 70, forecastEnd: '2027-02-12', plannedEnd: '2027-02-05', todo: ['Escada de acesso'] },
    { tag: 'SM-01', name: 'Separador magnético (overband)', zone: 'Z3', kind: 'equipment', weight: 1, current: 2, currentPercent: 50, forecastEnd: '2027-01-30', plannedEnd: '2027-01-30' },
    { tag: 'EP-01', name: 'Esteira da prensa', zone: 'Z4', kind: 'equipment', weight: 1, current: 2, currentPercent: 0, forecastEnd: '2027-02-05', plannedEnd: '2027-02-05' },
    { tag: 'PE-01', name: 'Prensa enfardadeira', zone: 'Z4', kind: 'equipment', weight: 1, current: 1, currentPercent: 40, forecastEnd: '2027-02-12', plannedEnd: '2027-02-12' },
    { tag: 'ER-01', name: 'Esteira de rejeito', zone: 'Z5', kind: 'equipment', weight: 1, current: 1, currentPercent: 80, forecastEnd: '2027-02-15', plannedEnd: '2027-02-15' },
    { tag: 'CR-01', name: 'Contêiner de rejeito', zone: 'Z5', kind: 'equipment', weight: 1, current: 1, currentPercent: 0, forecastEnd: '2027-02-19', plannedEnd: '2027-02-19' },
  ],
  milestones: [
    { name: 'Contrato assinado', plannedDate: '2026-06-02', forecastDate: null, actualDate: '2026-06-02', note: '' },
    { name: 'Projeto executivo aprovado', plannedDate: '2026-07-10', forecastDate: null, actualDate: '2026-07-08', note: '' },
    { name: 'Início da obra civil', plannedDate: '2026-08-03', forecastDate: null, actualDate: '2026-08-05', note: '' },
    { name: 'Estrutura do galpão concluída', plannedDate: '2026-10-18', forecastDate: null, actualDate: '2026-10-25', note: '7 dias depois do previsto' },
    { name: 'Início da montagem em campo', plannedDate: '2026-11-16', forecastDate: null, actualDate: '2026-11-16', note: '' },
    { name: 'Montagem concluída', plannedDate: '2027-02-05', forecastDate: '2027-02-12', actualDate: null, note: 'em risco: cabine e baias' },
    { name: 'Testes e comissionamento', plannedDate: '2027-02-26', forecastDate: '2027-02-26', actualDate: null, note: '' },
    { name: 'Entrega e operação assistida', plannedDate: '2027-03-15', forecastDate: '2027-03-19', actualDate: null, note: '' },
  ],
  pendings: [
    { title: 'Ligação de energia em média tensão', owner: 'Prefeitura + concessionária de energia', dueDate: '2026-12-20', status: 'open', note: '' },
    { title: 'Licença de operação (órgão ambiental)', owner: 'Prefeitura', dueDate: '2027-02-15', status: 'open', note: 'Protocolada em 28/11 · em análise' },
    { title: 'Acesso viário para carretas', owner: 'Prefeitura', dueDate: '2026-11-28', status: 'done', note: 'Concluído pela prefeitura' },
  ],
} satisfies Omit<DemoProjectData, 'items'> & { items: RawItem[] };

const BACK_EQ = [65, 35, 28, 7, 0];
const BACK_CIV = [120, 90, 50, 20, 0];

function buildStages(item: RawItem): DemoStage[] {
  const back = item.kind === 'civil' ? BACK_CIV : BACK_EQ;
  const stages = FROZEN_TEMPLATES[item.kind];
  const datePrev = (i: number) => addDays(item.forecastEnd, -back[i]!);
  const result: DemoStage[] = [];
  let prevPlannedEnd: IsoDate | null = null;
  stages.forEach((t, i) => {
    const plannedEnd = addDays(item.plannedEnd, -back[i]!);
    const plannedStart = i === 0 ? addDays(plannedEnd, -30) : prevPlannedEnd!;
    const percent = i < item.current ? 100 : i === item.current ? item.currentPercent : 0;
    const done = percent === 100;
    result.push({
      name: t.name,
      position: i,
      weight: t.weight,
      percent,
      plannedStart,
      plannedEnd,
      forecastEnd: done ? null : datePrev(i),
      actualStart: percent > 0 ? (i === 0 ? plannedStart : datePrev(i - 1)) : null,
      actualEnd: done ? datePrev(i) : null,
      visual: t.visual,
      isField: t.isField,
    });
    prevPlannedEnd = plannedEnd;
  });
  return result;
}


function toItem(raw: RawItem): DemoItem {
  return {
    tag: raw.tag,
    name: raw.name,
    zone: raw.zone,
    kind: raw.kind,
    weight: raw.weight,
    stages: buildStages(raw),
    tasks: [
      ...(raw.done ?? []).map((text) => ({ text, done: true })),
      ...(raw.todo ?? []).map((text) => ({ text, done: false })),
    ],
  };
}

export const FIXTURE_PROJECT: DemoProjectData = { ...RAW, items: RAW.items.map(toItem) };
