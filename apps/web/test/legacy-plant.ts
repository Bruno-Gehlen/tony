import type * as DemoModel from '@tony/demo-model';

/**
 * Modelo 3D dos testes de interface que usam as fixtures da usina antiga (`ctItem` = CT-01): a usina de
 * demonstração atual (Orizon) não tem mais a cabine CT-01 nem a esteira EC-01. Duas peças reais ganham essas
 * tags (CT-01 com item nas fixtures, EC-01 sem item, como peça cinza); a ambientação fica como está.
 *
 *   vi.mock('@tony/demo-model', async (importOriginal) =>
 *     (await import('../../../test/legacy-plant')).withLegacyPlant(await importOriginal()));
 */
export function withLegacyPlant(actual: typeof DemoModel): typeof DemoModel {
  const as = (tag: string, newTag: string, name: string) => {
    const node = actual.DEMO_PLANT.find((n) => n.tag === tag);
    if (!node) throw new Error(`legacy-plant: peça ${tag} não existe no modelo 3D`);
    return { ...node, tag: newTag, name, zoneCode: 'Z3' };
  };
  return {
    ...actual,
    DEMO_PLANT: [
      as('PT-02', 'CT-01', 'Cabine de triagem'),
      as('TT-02', 'EC-01', 'Esteira de catação'),
      ...actual.DEMO_PLANT.filter((n) => n.tag.startsWith(actual.CONTEXT_TAG_PREFIX)),
    ],
  };
}
