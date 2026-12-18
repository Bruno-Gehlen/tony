import type { IsoDate } from './dates.js';
import type { ItemKind, ProjectStatus } from './constants.js';
import type { ItemCalc, StageCalc } from './progress.js';
import { FIXTURE_PROJECT } from './fixture.js';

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

/** Provisoriamente a usina antiga; a Tarefa 3 troca pela Orizon. */
export const DEMO_PROJECT: DemoProjectData = FIXTURE_PROJECT;

export function demoItemCalc(item: DemoItem): ItemCalc {
  return {
    id: item.tag,
    zoneId: item.zone,
    kind: item.kind,
    weight: item.weight,
    stages: item.stages,
  };
}
