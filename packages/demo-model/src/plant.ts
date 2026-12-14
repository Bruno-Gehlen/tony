import {
  box, conveyor, cylinder, frustum, v,
  type Face, type Geo, type Segment, type Vec3,
} from './geometry.js';

export interface DemoNode {
  tag: string;
  name: string;
  zoneCode: string;
  /** Peça de fundo (galpão): perde o clique para qualquer outra peça. */
  lowPick: boolean;
  faces: Face[];
  lines: Segment[];
}

/**
 * Usina de demonstração, inspirada no leiaute de uma UTM real da fábrica: galpão comprido com pilares
 * e mureta, recepção com três moegas, três linhas paralelas de triagem em duas plataformas elevadas
 * (com baias embaixo), aspiração de filmes, prensas ao lado e rejeito no fundo.
 * Metros; x segue o fluxo do material, z atravessa o galpão e y é a altura.
 */
export const DEMO_SITE = { x0: 0, x1: 76, z0: 0, z1: 36, eave: 10, ridge: 12 } as const;

/** Eixo (z) de cada uma das três linhas de triagem. */
const LINES = [12, 18, 24] as const;
/** Topo do piso das plataformas de triagem. */
const DECK1 = 3.6;
const DECK2 = 4.0;

const merge = (...parts: Geo[]): Geo => ({
  faces: parts.flatMap((p) => p.faces),
  lines: parts.flatMap((p) => p.lines),
});
const solid = (...faces: Face[][]): Geo => ({ faces: faces.flat(), lines: [] });
const wire = (lines: Segment[]): Geo => ({ faces: [], lines });

/** Contorno horizontal (retângulo) na altura y. */
function loop(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  return [
    [v(x0, y, z0), v(x1, y, z0)], [v(x1, y, z0), v(x1, y, z1)],
    [v(x1, y, z1), v(x0, y, z1)], [v(x0, y, z1), v(x0, y, z0)],
  ];
}

/** Pilares (linhas verticais) numa grade, do chão até y. */
function posts(xs: readonly number[], zs: readonly number[], y0: number, y1: number): Segment[] {
  return xs.flatMap((x) => zs.map((z): Segment => [v(x, y0, z), v(x, y1, z)]));
}

/** Escada reta de (x0, y) descendo até (x1, 0), com largura em z de z0 a z1. */
function stair(x0: number, x1: number, z0: number, z1: number, y: number): Segment[] {
  const L: Segment[] = [[v(x0, y, z0), v(x1, 0, z0)], [v(x0, y, z1), v(x1, 0, z1)]];
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const x = x0 + (x1 - x0) * t;
    L.push([v(x, y * (1 - t), z0), v(x, y * (1 - t), z1)]);
  }
  return L;
}

/** Monte de material (pilha): base retangular e topo estreito. */
function pile(x0: number, z0: number, x1: number, z1: number, h: number): Face[] {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return frustum(x0, z0, x1, z1, cx - 0.8, cz - 0.6, cx + 0.8, cz + 0.6, 0, h);
}

/** Duto (cilindro fino) passando pelos pontos dados. */
function duct(points: Vec3[], r: number): Geo {
  const faces: Face[] = [];
  for (let i = 1; i < points.length; i++) faces.push(...cylinder(points[i - 1]!, points[i]!, r, 8).faces);
  return { faces, lines: [] };
}

// ---------------------------------------------------------------- Z0 · obra civil

function galpao(): Geo {
  const { x0: X0, x1: X1, z0: Z0, z1: Z1, eave: H, ridge: R } = DEMO_SITE;
  const ZM = (Z0 + Z1) / 2;
  const bays = 10;
  const WALL = 2.4;
  const faces: Face[] = [
    [v(X0, 0, Z0), v(X1, 0, Z0), v(X1, 0, Z1), v(X0, 0, Z1)],
    // Mureta de placas pré-moldadas em volta.
    [v(X0, 0, Z0), v(X1, 0, Z0), v(X1, WALL, Z0), v(X0, WALL, Z0)],
    [v(X0, 0, Z1), v(X1, 0, Z1), v(X1, WALL, Z1), v(X0, WALL, Z1)],
    [v(X0, 0, Z0), v(X0, 0, Z1), v(X0, WALL, Z1), v(X0, WALL, Z0)],
    [v(X1, 0, Z0), v(X1, 0, Z1), v(X1, WALL, Z1), v(X1, WALL, Z0)],
  ];
  const lines: Segment[] = [];
  for (let i = 0; i <= bays; i++) {
    const x = X0 + ((X1 - X0) * i) / bays;
    // Pilares de concreto nas duas laterais.
    lines.push([v(x, 0, Z0), v(x, H, Z0)], [v(x, 0, Z1), v(x, H, Z1)]);
    // Tesoura da cobertura.
    lines.push([v(x, H, Z0), v(x, R, ZM)], [v(x, H, Z1), v(x, R, ZM)]);
  }
  lines.push([v(X0, H, Z0), v(X1, H, Z0)], [v(X0, H, Z1), v(X1, H, Z1)], [v(X0, R, ZM), v(X1, R, ZM)]);
  for (const f of [0.33, 0.66]) {
    const y = H + (R - H) * f;
    lines.push([v(X0, y, Z0 + (ZM - Z0) * f), v(X1, y, Z0 + (ZM - Z0) * f)], [v(X0, y, Z1 - (Z1 - ZM) * f), v(X1, y, Z1 - (Z1 - ZM) * f)]);
  }
  return { faces, lines };
}

// ---------------------------------------------------------------- Z1 · recepção

function moegas(): Geo {
  const parts: Geo[] = [solid(box(9.0, 0, 8.6, 9.5, 2.6, 27.4))];
  for (const z of LINES) parts.push(solid(frustum(10, z - 1.0, 13, z + 1.0, 9.5, z - 1.9, 13.6, z + 1.9, 0, 2.6)));
  return merge(...parts);
}

function esteirasAlimentacao(): Geo {
  return merge(...LINES.map((z) => conveyor(v(12.6, 1.8, z), v(20.6, 4.6, z), 1.3, 0.35)));
}

// ---------------------------------------------------------------- Z2 · abertura e peneiramento

function rasgaSacos(): Geo {
  return merge(
    ...LINES.map((z) =>
      solid(
        box(20.6, DECK1, z - 1.3, 23.6, 6.6, z + 1.3),
        frustum(20.9, z - 1.0, 23.3, z + 1.0, 20.6, z - 1.4, 23.6, z + 1.4, 6.6, 7.4),
      ),
    ),
  );
}

function trommels(): Geo {
  const parts: Geo[] = [];
  for (const z of LINES) {
    const P0 = v(23.8, 5.6, z);
    const P1 = v(29.4, 4.9, z);
    const c = cylinder(P0, P1, 1.15, 12);
    const lines: Segment[] = [];
    for (const x of [24.6, 28.6]) {
      const y = 5.6 - ((x - 23.8) / 5.6) * 0.7 - 1.15;
      lines.push([v(x, DECK1, z - 1.0), v(x, y, z - 0.6)], [v(x, DECK1, z + 1.0), v(x, y, z + 0.6)]);
    }
    for (const t of [0.3, 0.7]) {
      const P = v(P0.x + (P1.x - P0.x) * t, P0.y + (P1.y - P0.y) * t, z);
      const ring = cylinder(P, v(P.x + 0.01, P.y, z), 1.28, 12).ring(P);
      for (let i = 0; i < ring.length; i++) lines.push([ring[i]!, ring[(i + 1) % ring.length]!]);
    }
    parts.push({ faces: c.faces, lines });
  }
  return merge(...parts);
}

// ---------------------------------------------------------------- Z3 · catação

/** Plataforma elevada das três linhas, com guarda-corpo, escada e a cabine coberta sobre a catação. */
function cabineTriagem(): Geo {
  const X0 = 20, X1 = 47, Z0 = 8.6, Z1 = 27.4, ROOF = 7.6, CX0 = 30, CX1 = 45;
  const faces: Face[] = [
    ...box(X0, DECK1 - 0.25, Z0, X1, DECK1, Z1),
    [v(CX0, ROOF, Z0), v(CX1, ROOF, Z0), v(CX1, ROOF, Z1), v(CX0, ROOF, Z1)],
  ];
  const lines: Segment[] = [
    ...posts([20, 24.5, 29, 33.5, 38, 42.5, 47], [Z0, 15, 21, Z1], 0, DECK1 - 0.25),
    ...loop(X0, Z0, X1, Z1, DECK1 + 1.1),
    ...posts([CX0, 35, 40, CX1], [Z0, Z1], DECK1, ROOF),
    ...posts([CX0, CX1], [15, 21], DECK1, ROOF),
    ...loop(CX0, Z0, CX1, Z1, DECK1 + 2.0),
    ...stair(44, 41.2, 7.4, 8.6, DECK1),
  ];
  // Baias sob a plataforma, abaixo das calhas de descarte.
  for (const z of LINES) {
    for (let i = 0; i < 6; i++) {
      const x = 31 + i * 2.4;
      faces.push(...box(x, 0, z - 1.1, x + 2.0, 2.3, z + 1.1));
    }
  }
  return { faces, lines };
}

function esteirasCatacao(): Geo {
  return merge(
    ...LINES.map((z) => conveyor(v(29.6, 4.4, z), v(46.4, 4.4, z), 1.2, 0.3, DECK1)),
    ...LINES.map((z) => conveyor(v(46.6, 4.8, z), v(63.4, 4.8, z), 1.2, 0.3, DECK2)),
  );
}

/** Segunda plataforma de triagem, com as baias de recicláveis embaixo e a escada de acesso. */
function baias(): Geo {
  const X0 = 48, X1 = 63, Z0 = 8.6, Z1 = 27.4;
  const faces: Face[] = [...box(X0, DECK2 - 0.25, Z0, X1, DECK2, Z1)];
  for (const z of LINES) {
    for (let i = 0; i < 5; i++) {
      const x = 49 + i * 2.8;
      faces.push(...box(x, 0, z - 1.2, x + 2.4, 2.6, z + 1.2));
    }
  }
  return {
    faces,
    lines: [
      ...posts([48, 51.75, 55.5, 59.25, 63], [Z0, 15, 21, Z1], 0, DECK2 - 0.25),
      ...loop(X0, Z0, X1, Z1, DECK2 + 1.1),
      ...stair(62, 59, 27.4, 28.6, DECK2),
    ],
  };
}

function overbands(): Geo {
  return merge(
    ...LINES.map((z) => ({
      faces: box(45.4, 5.3, z - 0.9, 47.0, 5.9, z + 0.9),
      lines: posts([45.6, 46.8], [z - 0.7, z + 0.7], 5.9, 7.4),
    })),
  );
}

// ---------------------------------------------------------------- Z4 · prensagem

/** Eixo (x) de cada prensa, ao lado das linhas. */
const BALERS = [34, 42, 50] as const;

function prensas(): Geo {
  return merge(
    ...BALERS.map((c) =>
      solid(
        box(c - 3.2, 0, 31.0, c + 0.4, 1.9, 33.0),
        box(c + 0.4, 0, 30.4, c + 2.4, 3.4, 33.6),
        box(c - 2.0, 1.9, 31.4, c - 0.6, 2.5, 32.6),
      ),
    ),
  );
}

function esteirasPrensa(): Geo {
  return merge(...BALERS.map((c) => conveyor(v(c + 1.4, 0.5, 26.0), v(c + 1.4, 4.0, 31.0), 1.0, 0.3)));
}

// ---------------------------------------------------------------- Z5 · rejeito

function esteiraRejeito(): Geo {
  return merge(
    conveyor(v(64.2, 1.2, 26.0), v(64.2, 1.2, 6.0), 1.1, 0.3),
    conveyor(v(64.2, 1.2, 5.0), v(72.0, 5.0, 5.0), 1.1, 0.3),
  );
}

function cacambas(): Geo {
  return solid(
    frustum(70.2, 2.6, 73.4, 7.4, 69.8, 2.2, 73.8, 7.8, 0, 2.0),
    frustum(70.2, 8.6, 73.4, 12.6, 69.8, 8.2, 73.8, 13.0, 0, 2.0),
  );
}

// ---------------------------------------------------------------- contexto (sem item)

function pilhas(): Geo {
  return solid(
    pile(1.5, 4.0, 8.0, 10.0, 2.6),
    pile(1.5, 20.5, 7.0, 27.0, 2.4),
    box(65.5, 0, 26.5, 66.0, 2.5, 35.5),
    box(66.0, 0, 26.5, 75.5, 2.5, 27.0),
    pile(66.6, 27.6, 71.0, 34.8, 2.2),
    pile(70.6, 27.6, 75.2, 34.8, 2.0),
  );
}

function veiculos(): Geo {
  return solid(
    // Caminhão de coleta.
    box(1.0, 0, 31.0, 3.0, 3.0, 33.6),
    box(3.0, 0.6, 31.0, 10.5, 3.6, 33.6),
    // Pá carregadeira.
    box(5.0, 0.4, 15.8, 8.2, 2.6, 18.2),
    box(5.4, 2.6, 16.2, 7.0, 3.8, 17.8),
    box(8.2, 0.2, 15.4, 9.2, 1.4, 18.6),
    // Minicarregadeira.
    box(26.0, 0, 30.0, 27.6, 1.8, 31.4),
    // Caminhão de fardos.
    box(24.0, 0, 33.6, 26.0, 3.0, 35.6),
    box(26.0, 0.9, 33.6, 33.0, 1.3, 35.6),
    // Empilhadeira.
    box(63.5, 0, 31.0, 65.0, 2.2, 32.2),
  );
}

function aspiracao(): Geo {
  const tower = merge(solid(box(56.5, 0, 29.0, 62.5, 7.8, 34.5)), wire(loop(56.5, 29.0, 62.5, 34.5, 8.9)));
  const routes: [number, number, number, number][] = [
    [51, 12, 8.4, 58],
    [54, 18, 8.9, 59.5],
    [57.5, 24, 9.4, 61],
  ];
  return merge(
    tower,
    ...routes.map(([x, z, y, xt]) =>
      duct([v(x, 5.2, z), v(x, y, z), v(x, y, 30.5), v(xt, y, 30.5), v(xt, 7.8, 30.5)], 0.32),
    ),
  );
}

function fardos(): Geo {
  const faces: Face[] = [];
  for (const c of BALERS) {
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        faces.push(...box(c - 6.4 + i * 1.3, j * 1.1, 31.4, c - 5.2 + i * 1.3, 1.0 + j * 1.1, 32.6));
      }
    }
  }
  return { faces, lines: [] };
}

// ---------------------------------------------------------------- montagem

function node(tag: string, name: string, zoneCode: string, geo: Geo, lowPick = false): DemoNode {
  return { tag, name, zoneCode, lowPick, faces: geo.faces, lines: geo.lines };
}

/** Prefixo das peças de ambientação: não são itens, aparecem como "peça sem acompanhamento". */
export const CONTEXT_TAG_PREFIX = 'CTX-';

/** Um nó por item de DEMO_PROJECT.items, na mesma ordem, seguido das peças de ambientação. */
export const DEMO_PLANT: readonly DemoNode[] = [
  node('CIV-01', 'Galpão de triagem', 'Z0', galpao(), true),
  node('MR-01', 'Moega de recepção', 'Z1', moegas()),
  node('EA-01', 'Esteira de alimentação', 'Z1', esteirasAlimentacao()),
  node('RS-01', 'Rasga-sacos', 'Z2', rasgaSacos()),
  node('PR-01', 'Peneira rotativa (trommel)', 'Z2', trommels()),
  node('CT-01', 'Cabine de triagem', 'Z3', cabineTriagem()),
  node('EC-01', 'Esteira de catação', 'Z3', esteirasCatacao()),
  node('BR-01', 'Baias de recicláveis', 'Z3', baias()),
  node('SM-01', 'Separador magnético (overband)', 'Z3', overbands()),
  node('EP-01', 'Esteira da prensa', 'Z4', esteirasPrensa()),
  node('PE-01', 'Prensa enfardadeira', 'Z4', prensas()),
  node('ER-01', 'Esteira de rejeito', 'Z5', esteiraRejeito()),
  node('CR-01', 'Contêiner de rejeito', 'Z5', cacambas()),
  node(`${CONTEXT_TAG_PREFIX}PILHAS`, 'Pilhas de resíduos e de rejeito', 'Z1', pilhas()),
  node(`${CONTEXT_TAG_PREFIX}VEICULOS`, 'Caminhões e máquinas móveis', 'Z1', veiculos()),
  node(`${CONTEXT_TAG_PREFIX}ASPIRACAO`, 'Aspiração de filmes (dutos e torre)', 'Z3', aspiracao()),
  node(`${CONTEXT_TAG_PREFIX}FARDOS`, 'Fardos prontos', 'Z4', fardos()),
];

export function nodeBounds(n: DemoNode): { min: Vec3; max: Vec3 } {
  const pts = [...n.faces.flat(), ...n.lines.flat()];
  const min = v(Infinity, Infinity, Infinity);
  const max = v(-Infinity, -Infinity, -Infinity);
  for (const p of pts) {
    min.x = Math.min(min.x, p.x); min.y = Math.min(min.y, p.y); min.z = Math.min(min.z, p.z);
    max.x = Math.max(max.x, p.x); max.y = Math.max(max.y, p.y); max.z = Math.max(max.z, p.z);
  }
  return { min, max };
}
