import { FIXTURE_PROJECT, demoItemCalc } from '@tony/shared';
import { describe, expect, it } from 'vitest';
import { fieldSchedule } from '../src/services/kpis.js';

describe('cronograma de campo', () => {
  it('zona com item não concluído e fim vencido usa hoje como previsão', () => {
    const it0 = demoItemCalc(FIXTURE_PROJECT.items.find((i) => i.tag === 'CT-01')!);
    const stages = it0.stages.map((s) => ({ ...s }));
    stages[stages.length - 1] = { ...stages[stages.length - 1]!, plannedEnd: '2026-12-01', forecastEnd: null, actualEnd: null };
    const [row] = fieldSchedule([{ ...it0, stages }], [it0.zoneId], '2026-12-13');
    expect(row).toMatchObject({ plannedEnd: '2026-12-01', forecastEnd: '2026-12-13', deviationDays: 12, situation: 'late' });
  });
});
