export type VisualState = 'outline' | 'translucent' | 'assembling' | 'assembled' | 'tested';
export type Situation = 'on_track' | 'attention' | 'late';
export type ItemKind = 'equipment' | 'civil';
export type ProjectStatus = 'design' | 'manufacturing' | 'assembly' | 'testing' | 'delivered';

/** Desvio máximo (em dias) ainda tratado como "Atenção". */
export const ATTENTION_MAX_DAYS = 5;

export interface TemplateStage {
  name: string;
  weight: number;
  visual: Exclude<VisualState, 'tested'>;
  isField: boolean;
}

export const STAGE_TEMPLATES: Record<ItemKind, { name: string; stages: TemplateStage[] }> = {
  equipment: {
    name: 'Equipamento',
    stages: [
      { name: 'Projeto', weight: 10, visual: 'outline', isField: false },
      { name: 'Fabricação', weight: 35, visual: 'outline', isField: false },
      { name: 'Transporte', weight: 5, visual: 'translucent', isField: false },
      { name: 'Montagem em campo', weight: 40, visual: 'assembling', isField: true },
      { name: 'Testes', weight: 10, visual: 'assembled', isField: true },
    ],
  },
  civil: {
    name: 'Obra civil',
    stages: [
      { name: 'Projeto', weight: 10, visual: 'outline', isField: false },
      { name: 'Fundação', weight: 20, visual: 'outline', isField: true },
      { name: 'Estrutura metálica', weight: 30, visual: 'translucent', isField: true },
      { name: 'Cobertura', weight: 25, visual: 'assembling', isField: true },
      { name: 'Fechamento e piso', weight: 15, visual: 'assembled', isField: true },
    ],
  },
};

export const SITUATION_LABEL: Record<Situation, string> = {
  on_track: 'No prazo',
  attention: 'Atenção',
  late: 'Atrasado',
};

export const VISUAL_LABEL: Record<VisualState, string> = {
  outline: 'Não fabricado',
  translucent: 'Fabricado / em transporte',
  assembling: 'Em montagem',
  assembled: 'Montado',
  tested: 'Testado e pronto',
};

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  design: 'Projeto',
  manufacturing: 'Fabricação',
  assembly: 'Montagem',
  testing: 'Testes',
  delivered: 'Entregue',
};
