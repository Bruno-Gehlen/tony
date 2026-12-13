import { describe, expect, it } from 'vitest';
import { buildFeedSummary, type FeedEventInput } from '../src/services/feed.js';

const ev = (
  entity: FeedEventInput['entity'],
  field: string,
  before: unknown,
  after: unknown,
  meta: FeedEventInput['meta'] = {},
): FeedEventInput => ({ entity, field, before, after, meta });

const m = { stageName: 'Montagem em campo', stagePosition: 3 };

describe('buildFeedSummary', () => {
  it('formato do resumo', () => {
    expect(
      buildFeedSummary([
        ev('stage', 'percent', 60, 70, { stageName: 'Montagem em campo', stagePosition: 3 }),
        ev('stage', 'percent', 70, 75, { stageName: 'Montagem em campo', stagePosition: 3 }),
        ev('photo', 'added', null, 'p1'),
        ev('photo', 'added', null, 'p2'),
        ev('task', 'done', false, true, { taskText: 'Escada de acesso' }),
      ]),
    ).toBe('Montagem em campo 60% → 75% · 2 fotos · concluído: Escada de acesso');
  });

  it('mudanças que se anulam somem', () => {
    expect(buildFeedSummary([ev('stage', 'percent', 60, 75, m), ev('stage', 'percent', 75, 60, m)])).toBe('');
  });

  it('previsão', () => {
    expect(buildFeedSummary([ev('stage', 'forecastEnd', '2027-01-20', '2027-01-25', m)])).toBe(
      'previsão Montagem em campo: 20/01 → 25/01',
    );
  });

  it('previsão nula vira travessão', () => {
    expect(buildFeedSummary([ev('stage', 'forecastEnd', null, '2027-01-25', m)])).toBe(
      'previsão Montagem em campo: — → 25/01',
    );
  });

  it('ordem completa das partes e etapas ordenadas por posição', () => {
    expect(
      buildFeedSummary([
        ev('task', 'created', null, 'Pintura', { taskText: 'Pintura' }),
        ev('task', 'done', true, false, { taskText: 'Piso' }),
        ev('task', 'done', false, true, { taskText: 'Escada' }),
        ev('task', 'done', false, true, { taskText: 'Calhas' }),
        ev('photo', 'added', null, 'p1'),
        ev('stage', 'forecastEnd', '2027-01-20', null, m),
        ev('stage', 'percent', 60, 65, m),
        ev('stage', 'percent', 90, 100, { stageName: 'Fabricação', stagePosition: 1 }),
      ]),
    ).toBe(
      'Fabricação 90% → 100% · Montagem em campo 60% → 65% · previsão Montagem em campo: 20/01 → — · 1 foto · concluído: Escada, Calhas · reaberto: Piso · nova tarefa: Pintura',
    );
  });

  it('foto removida desconta; tarefa concluída e reaberta some', () => {
    expect(
      buildFeedSummary([
        ev('photo', 'added', null, 'p1'),
        ev('photo', 'removed', 'p1', null),
        ev('task', 'done', false, true, { taskText: 'Escada' }),
        ev('task', 'done', true, false, { taskText: 'Escada' }),
      ]),
    ).toBe('');
  });

  it('nota não entra no resumo', () => {
    expect(buildFeedSummary([ev('note', 'created', null, 'Oi', { noteText: 'Oi' })])).toBe('');
  });
});
