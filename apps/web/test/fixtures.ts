import type { ItemDetailResponse, OverviewItem, OverviewResponse, SessionUser } from '@tony/shared';

/** Cabine de triagem (CT-01) do projeto de demonstração: Montagem em campo a 60%, item a 74%. */
export const ctStages: OverviewItem['stages'] = [
  { id: 'st-ct-0', name: 'Projeto', position: 0, weight: 10, percent: 100, plannedStart: '2026-10-17', plannedEnd: '2026-11-16', forecastEnd: null, actualStart: '2026-10-17', actualEnd: '2026-11-21', isField: false, visual: 'outline' },
  { id: 'st-ct-1', name: 'Fabricação', position: 1, weight: 35, percent: 100, plannedStart: '2026-11-16', plannedEnd: '2026-12-16', forecastEnd: null, actualStart: '2026-11-21', actualEnd: '2026-12-21', isField: false, visual: 'outline' },
  { id: 'st-ct-2', name: 'Transporte', position: 2, weight: 5, percent: 100, plannedStart: '2026-12-16', plannedEnd: '2026-12-23', forecastEnd: null, actualStart: '2026-12-21', actualEnd: '2026-12-28', isField: false, visual: 'translucent' },
  { id: 'st-ct-3', name: 'Montagem em campo', position: 3, weight: 40, percent: 60, plannedStart: '2026-12-23', plannedEnd: '2027-01-13', forecastEnd: '2027-01-18', actualStart: '2026-12-28', actualEnd: null, isField: true, visual: 'assembling' },
  { id: 'st-ct-4', name: 'Testes', position: 4, weight: 10, percent: 0, plannedStart: '2027-01-13', plannedEnd: '2027-01-20', forecastEnd: '2027-01-25', actualStart: null, actualEnd: null, isField: true, visual: 'assembled' },
];

export const ctItem: OverviewItem = {
  id: 'item-ct-01',
  zoneId: 'zone-z3',
  tag: 'CT-01',
  name: 'Cabine de triagem',
  kind: 'equipment',
  weight: 1,
  position: 0,
  updatedAt: '2026-12-13T14:20:00.000Z',
  currentStageName: 'Montagem em campo',
  percent: 74,
  plannedPercent: 78,
  currentStage: 3,
  visual: 'assembling',
  forecastEnd: '2027-01-25',
  deviationDays: 5,
  situation: 'attention',
  stages: ctStages,
};

export const overviewFixture: OverviewResponse = {
  project: {
    id: 'proj-0427',
    code: '0427',
    name: 'UTM Cliente Exemplo',
    city: 'Cidade Exemplo',
    state: 'SP',
    status: 'assembly',
    statusLabel: 'Montagem',
    contractDate: '2026-06-02',
    contractDelivery: '2027-03-15',
    showDemoModel: true,
    lastUpdateAt: '2026-12-13T14:20:00.000Z',
  },
  summary: {
    percent: 74,
    plannedPercent: 78,
    items: [
      { id: ctItem.id, percent: 74, plannedPercent: 78, currentStage: 3, visual: 'assembling', forecastEnd: '2027-01-25', deviationDays: 5, situation: 'attention' },
    ],
    zones: [{ id: 'zone-z3', percent: 74, plannedPercent: 78, itemCount: 1 }],
    forecastDelivery: '2027-03-19',
    deliveryDeviationDays: 4,
    daysLeft: 96,
  },
  zones: [{ id: 'zone-z3', code: 'Z3', name: 'Catação', position: 3, percent: 74, plannedPercent: 78, itemCount: 1 }],
  items: [ctItem],
  milestones: [
    { id: 'ms-1', name: 'Início da montagem em campo', plannedDate: '2026-11-16', forecastDate: null, actualDate: '2026-11-16', note: '', position: 4, status: 'done' },
    { id: 'ms-2', name: 'Montagem concluída', plannedDate: '2027-02-05', forecastDate: '2027-02-12', actualDate: null, note: 'em risco: cabine e baias', position: 5, status: 'at_risk' },
  ],
  pendings: [
    { id: 'pd-1', title: 'Ligação de energia em média tensão', owner: 'Prefeitura + concessionária de energia', dueDate: '2026-12-20', status: 'open', note: '', dueSoon: true, overdue: false },
  ],
  kpis: {
    progress: { percent: 74, plannedPercent: 78, deltaPp: -4, spark: [60, 64, 68, 71, 74] },
    delivery: { forecast: '2027-03-19', contract: '2027-03-15', deviationDays: 4, daysLeft: 96 },
    equipment: { assembled: 0, total: 1, assembling: 1, inTransit: 0 },
    civil: { percent: null, remaining: [] },
    pendings: { open: 1, dueIn7Days: 1 },
  },
  stageFunnel: [{ label: 'Montagem em campo', count: 1, itemIds: [ctItem.id] }],
  fieldSchedule: [
    { zoneId: 'zone-z3', plannedStart: '2026-12-23', plannedEnd: '2027-01-20', actualStart: '2026-12-28', forecastEnd: '2027-01-25', deviationDays: 5, situation: 'attention' },
  ],
  feed: [],
};

export const itemDetailFixture: ItemDetailResponse = {
  item: ctItem,
  tasks: {
    todo: [
      { id: 'tk-1', text: 'Fechamento lateral e janelas' },
      { id: 'tk-2', text: 'Elétrica, iluminação e exaustão' },
      { id: 'tk-3', text: 'Calhas de descarte para as baias' },
      { id: 'tk-4', text: 'Escada de acesso' },
    ],
    done: [
      { id: 'tk-5', text: 'Pilares e estrutura metálica montados', doneAt: '2026-12-10T13:00:00.000Z', doneBy: { name: 'Líder Demo' } },
      { id: 'tk-6', text: 'Piso da plataforma e guarda-corpos', doneAt: '2026-12-11T13:00:00.000Z', doneBy: { name: 'Líder Demo' } },
      { id: 'tk-7', text: 'Esteira de catação posicionada', doneAt: '2026-12-12T13:00:00.000Z', doneBy: null },
    ],
  },
  notes: [],
  photos: [],
};

export const adminUser: SessionUser = { id: 'u-admin', orgId: 'org-fab', name: 'Admin Demo', email: 'admin@demo.local', role: 'admin' };
export const leaderUser: SessionUser = { id: 'u-lider', orgId: 'org-fab', name: 'Líder Demo', email: 'lider@demo.local', role: 'leader' };
export const clientUser: SessionUser = { id: 'u-cliente', orgId: 'org-cli', name: 'Cliente Demo', email: 'cliente@demo.local', role: 'client' };
