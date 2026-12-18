import {
  add, box, conveyor, cylinder, frustum, mul, norm, openBox, ringLines, sub, v, wall,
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
  /** Cor do projeto de cada face (mesmo índice de `faces`), para o modo "Pintar por: Projeto". */
  faceColors: string[];
  /** Cor do projeto de cada linha (mesmo índice de `lines`); '' = cor das arestas da peça. */
  lineColors: string[];
}

/** Cores do projeto (renderizações da fábrica). */
export const PROJECT_COLORS = {
  piso: '#d4d6d2',
  concreto: '#a9aaa4',
  aco: '#8e979c',
  escuro: '#4b5054',
  plataforma: '#a6abae',
  bege: '#cdb184',
  lona: '#16875a',
  azul: '#2f45a6',
  laranja: '#e39a1e',
  amarelo: '#efcd27',
  vermelho: '#c3362b',
  branco: '#e7eaea',
  verdeCacamba: '#1f7a3a',
  pilha: '#5d6163',
  fardo: '#c9cccb',
} as const;
const C = PROJECT_COLORS;

/**
 * Usina de demonstração, reconstruída a partir das imagens do projeto de uma UTM real da fábrica:
 * galpão comprido com grade de pilares e mureta de placas; pátio de recepção com pilhas e três moegas
 * com alimentadores inclinados; plataforma de catação primária com três linhas (tambores dos dois lados
 * e baias embaixo); rasga-sacos no fim de cada linha; peneiras enclausuradas subindo até a plataforma
 * secundária de dois níveis (overbands, aspiração de filmes e torre de decantação ao lado); prensas
 * horizontais e caçambas do lado das prensas; esteiras de rejeito ao longo da parede até a baia do fundo.
 * Metros; x segue o fluxo do material, z atravessa o galpão e y é a altura. As funções abaixo desenham com
 * z = 0 na parede do rejeito e z = 56 na das prensas; `node` espelha o resultado (z → 56 − z) para ficar
 * com a mesma mão do projeto: olhando da recepção para o fundo, as prensas à esquerda e o rejeito à direita.
 */
export const DEMO_SITE = { x0: 0, x1: 140, z0: 0, z1: 56, eave: 12, ridge: 14.5 } as const;

/**
 * Os equipamentos são desenhados a partir de x = 0 e deslocados `PLANT_DX` para dentro do galpão: o pátio
 * de recepção, com as pilhas de resíduo, fica entre a ponta do galpão e as moegas.
 */
const PLANT_DX = 16;

/** Eixo (z) de cada uma das três linhas de triagem. */
const LINES = [19, 25, 31] as const;
/** Plataforma de catação primária. */
const P1 = { x0: 32, x1: 58, z0: 15, z1: 35, deck: 3.6 } as const;
/** Plataforma secundária: nível de trabalho embaixo e piso superior com as esteiras. */
const P2 = { x0: 68, x1: 98, z0: 14, z1: 36, low: 3.0, up: 6.4 } as const;
/** Altura do guarda-corpo acima do piso. */
const RAIL = 1.1;

const merge = (...parts: Geo[]): Geo => ({
  faces: parts.flatMap((p) => p.faces),
  lines: parts.flatMap((p) => p.lines),
  colors: parts.flatMap((p) => p.faces.map((_, i) => p.colors?.[i] ?? '')),
  lineColors: parts.flatMap((p) => p.lines.map((_, i) => p.lineColors?.[i] ?? '')),
});
/** Pinta com `color` as linhas das partes que ainda não têm cor. */
const tintLines = (color: string, ...parts: Geo[]): Geo => {
  const g = merge(...parts);
  return { ...g, lineColors: g.lineColors!.map((c) => c || color) };
};

/** Guarda-corpos, escadas e gaiolas: amarelos no projeto. Marcados aqui, pintados em `node`. */
const YELLOW = new WeakSet<Segment>();
const yellow = (segs: Segment[]): Segment[] => {
  for (const s of segs) YELLOW.add(s);
  return segs;
};
/** Pinta com `color` as faces das partes que ainda não têm cor. */
const tint = (color: string, ...parts: Geo[]): Geo => {
  const g = merge(...parts);
  return { ...g, colors: g.colors!.map((c) => c || color) };
};
const solid = (...faces: (Face | Face[])[]): Geo => ({
  faces: faces.flatMap((f) => (Array.isArray(f[0]) ? (f as Face[]) : [f as Face])),
  lines: [],
});
const wire = (...lines: Segment[][]): Geo => ({ faces: [], lines: lines.flat() });

/** Contorno horizontal (retângulo) na altura y. */
function loop(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  return [
    [v(x0, y, z0), v(x1, y, z0)], [v(x1, y, z0), v(x1, y, z1)],
    [v(x1, y, z1), v(x0, y, z1)], [v(x0, y, z1), v(x0, y, z0)],
  ];
}

/** Guarda-corpo reto de (x0, z0) a (x1, z1) sobre o piso y: corrimão, travessa do meio e montantes. */
function rail(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  const L = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(L / 1.8));
  const out: Segment[] = [
    [v(x0, y + RAIL, z0), v(x1, y + RAIL, z1)],
    [v(x0, y + RAIL / 2, z0), v(x1, y + RAIL / 2, z1)],
  ];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    out.push([v(x, y, z), v(x, y + RAIL, z)]);
  }
  return yellow(out);
}

/** Guarda-corpo em volta de um retângulo. */
function railLoop(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  return [...rail(x0, z0, x1, z0, y), ...rail(x1, z0, x1, z1, y), ...rail(x1, z1, x0, z1, y), ...rail(x0, z1, x0, z0, y)];
}

/** Escada reta ao longo de x, de (xTop, yTop) descendo até (xBot, yBot), largura em z de z0 a z1, com corrimãos. */
function stair(xTop: number, xBot: number, z0: number, z1: number, yTop: number, yBot = 0): Segment[] {
  const L: Segment[] = [
    [v(xTop, yTop, z0), v(xBot, yBot, z0)], [v(xTop, yTop, z1), v(xBot, yBot, z1)],
    [v(xTop, yTop + RAIL, z0), v(xBot, yBot + RAIL, z0)], [v(xTop, yTop + RAIL, z1), v(xBot, yBot + RAIL, z1)],
    [v(xBot, yBot, z0), v(xBot, yBot + RAIL, z0)], [v(xBot, yBot, z1), v(xBot, yBot + RAIL, z1)],
  ];
  const steps = Math.max(4, Math.round((yTop - yBot) / 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = xTop + (xBot - xTop) * t;
    const y = yTop + (yBot - yTop) * t;
    L.push([v(x, y, z0), v(x, y, z1)]);
  }
  return yellow(L);
}

/** Escada reta ao longo de z (mesma ideia de `stair`, girada). */
function stairZ(zTop: number, zBot: number, x0: number, x1: number, yTop: number, yBot = 0): Segment[] {
  return yellow(stair(zTop, zBot, x0, x1, yTop, yBot).map(([a, b]): Segment => [v(a.z, a.y, a.x), v(b.z, b.y, b.x)]));
}

/** Pilar (caixa fina) de seção `s`, do y0 ao y1. */
function pillar(x: number, z: number, y0: number, y1: number, s: number): Face[] {
  return box(x - s / 2, y0, z - s / 2, x + s / 2, y1, z + s / 2);
}

/** Monte de material (pilha): base retangular e topo estreito. */
function pile(x0: number, z0: number, x1: number, z1: number, h: number): Face[] {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return frustum(x0, z0, x1, z1, cx - (x1 - x0) * 0.15, cz - (z1 - z0) * 0.12, cx + (x1 - x0) * 0.15, cz + (z1 - z0) * 0.12, 0, h);
}

/** Duto (cilindro) passando pelos pontos dados. */
function duct(points: Vec3[], r: number): Geo {
  const faces: Face[] = [];
  for (let i = 1; i < points.length; i++) faces.push(...cylinder(points[i - 1]!, points[i]!, r, 8).faces);
  return { faces, lines: [] };
}

/** Esteira de A a B com tambores de cabeça e de cauda. */
/**
 * Esteira de A a B como nas renderizações: lona verde por cima, longarinas de aço por baixo (com as
 * pernas até `floor`), tambores de cabeça e de cauda e o motorredutor amarelo ao lado da cabeça.
 */
function belt(A: Vec3, B: Vec3, w: number, floor = 0): Geo {
  const lona = conveyor(A, B, w, 0.06, floor);
  const dn = v(0, -0.06, 0);
  const frame = conveyor(add(A, dn), add(B, dn), w + 0.16, 0.3, floor);
  const dir = norm(sub(B, A));
  const side = norm(v(-dir.z, 0, dir.x));
  const drum = (P: Vec3) =>
    cylinder(add(P, mul(side, -w / 2 - 0.08)), add(P, mul(side, w / 2 + 0.08)), 0.2, 8).faces;
  const drums = [...drum(sub(A, v(0, 0.18, 0))), ...drum(sub(B, v(0, 0.18, 0)))];
  const m = add(add(B, mul(dir, -0.35)), add(mul(side, w / 2 + 0.38), v(0, -0.3, 0)));
  const motor = box(m.x - 0.28, m.y - 0.25, m.z - 0.28, m.x + 0.28, m.y + 0.25, m.z + 0.28);
  return merge(
    { faces: lona.faces, lines: [], colors: lona.faces.map(() => C.lona) },
    // Só as chapas laterais (sem tampo nem fundo): vista de cima, a lona verde não se mistura com o aço.
    tintLines(C.aco, tint(C.aco, { faces: frame.faces.slice(2), lines: frame.lines })),
    tint(C.escuro, solid(drums)),
    tint(C.amarelo, solid(motor)),
  );
}

/** Chapas laterais (saias) acima da lona, dos dois lados de uma esteira de A a B. */
function skirts(A: Vec3, B: Vec3, w: number, h: number): Face[] {
  const dir = norm(sub(B, A));
  const side = mul(norm(v(-dir.z, 0, dir.x)), w / 2);
  return [-1, 1].map((s): Face => {
    const a = add(A, mul(side, s));
    const b = add(B, mul(side, s));
    return [a, b, add(b, v(0, h, 0)), add(a, v(0, h, 0))];
  });
}

/** Roda (cilindro com eixo em z ou em x). */
function wheel(x: number, z: number, r: number, axis: 'x' | 'z', width = 0.45): Face[] {
  const c = v(x, r, z);
  const half = axis === 'z' ? v(0, 0, width / 2) : v(width / 2, 0, 0);
  return cylinder(sub(c, half), add(c, half), r, 10).faces;
}

// ---------------------------------------------------------------- Z0 · obra civil

function galpao(): Geo {
  const { x0: X0, x1: X1, z0: Z0, z1: Z1, eave: H, ridge: R } = DEMO_SITE;
  const ZM = (Z0 + Z1) / 2;
  const WALL = 3.0;
  const faces: Face[] = [
    [v(X0, 0, Z0), v(X1, 0, Z0), v(X1, 0, Z1), v(X0, 0, Z1)],
    // Mureta de placas pré-moldadas em volta.
    wall(X0, Z0, X1, Z0, 0, WALL),
    wall(X0, Z1, X1, Z1, 0, WALL),
    wall(X0, Z0, X0, Z1, 0, WALL),
    wall(X1, Z0, X1, Z1, 0, WALL),
  ];
  const colors = [C.piso, C.concreto, C.concreto, C.concreto, C.concreto];
  const lines: Segment[] = [];
  const col = (x: number, z: number): Segment => [v(x, 0, z), v(x, H, z)];
  // Pilares de concreto: 18 vãos nas laterais e 6 nas pontas (só o eixo, para não
  // esconder a usina atrás de dezenas de arestas).
  const frames: number[] = [];
  for (let i = 0; i <= 18; i++) frames.push(X0 + ((X1 - X0) * i) / 18);
  for (const x of frames) lines.push(col(x, Z0), col(x, Z1));
  for (let i = 1; i < 6; i++) {
    const z = Z0 + ((Z1 - Z0) * i) / 6;
    lines.push(col(X0, z), col(X1, z));
  }
  // Duas filas de pilares internos, nos corredores dos dois lados da usina.
  for (const x of frames.filter((_, i) => i % 2 === 0 && i > 0 && i < 18)) lines.push(col(x, 11), col(x, 37));

  // Cobertura: tesoura em cada pórtico, cumeeira, terças e frechal.
  for (const x of frames) {
    lines.push([v(x, H, Z0), v(x, R, ZM)], [v(x, H, Z1), v(x, R, ZM)], [v(x, H, Z0), v(x, H, Z1)]);
    for (const f of [0.25, 0.5, 0.75]) {
      const zl = Z0 + (ZM - Z0) * f;
      const zr = Z1 - (Z1 - ZM) * f;
      lines.push([v(x, H, zl), v(x, H + (R - H) * f, zl)], [v(x, H, zr), v(x, H + (R - H) * f, zr)]);
    }
  }
  lines.push([v(X0, H, Z0), v(X1, H, Z0)], [v(X0, H, Z1), v(X1, H, Z1)], [v(X0, R, ZM), v(X1, R, ZM)]);
  for (const f of [0.33, 0.66]) {
    const y = H + (R - H) * f;
    lines.push([v(X0, y, Z0 + (ZM - Z0) * f), v(X1, y, Z0 + (ZM - Z0) * f)], [v(X0, y, Z1 - (Z1 - ZM) * f), v(X1, y, Z1 - (Z1 - ZM) * f)]);
  }
  return { faces, lines, colors };
}

// ---------------------------------------------------------------- Z1 · recepção

/** Muro de empurre, onde a pá carregadeira descarrega, e uma moega por linha. */
function moegas(): Geo {
  const parts: Geo[] = [
    tint(C.concreto, solid(box(16.8, 0, 14.5, 17.2, 2.2, 35.5))),
    wire(loop(16.8, 14.5, 17.2, 35.5, 1.1)),
  ];
  for (const z of LINES) {
    parts.push(
      tint(C.escuro, solid(frustum(18.6, z - 0.8, 22.4, z + 0.8, 17.6, z - 2.3, 23.4, z + 2.3, 0.7, 3.0))),
      wire(
        [[v(18.8, 0, z - 0.7), v(18.8, 0.7, z - 0.7)], [v(22.2, 0, z - 0.7), v(22.2, 0.7, z - 0.7)]],
        [[v(18.8, 0, z + 0.7), v(18.8, 0.7, z + 0.7)], [v(22.2, 0, z + 0.7), v(22.2, 0.7, z + 0.7)]],
        loop(17.6, z - 2.3, 23.4, z + 2.3, 3.0),
      ),
    );
  }
  return merge(...parts);
}

/** Alimentadores inclinados: da moega até o começo da esteira de catação, com chapas laterais. */
function esteirasAlimentacao(): Geo {
  return merge(
    ...LINES.map((z) => {
      const A = v(21.0, 1.5, z);
      const B = v(32.8, 4.6, z);
      const c = conveyor(A, B, 1.6, 0.6);
      return tint(C.azul, { faces: [...c.faces, ...skirts(A, B, 1.6, 0.6)], lines: c.lines });
    }),
  );
}

// ---------------------------------------------------------------- Z2 · abertura e peneiramento

/** Rasga-sacos no fim de cada linha da plataforma primária: carcaça, capô, motor e janela de inspeção. */
function rasgaSacos(): Geo {
  return merge(
    ...LINES.map((z) =>
      merge(
        solid(
          box(54.2, P1.deck, z - 1.3, 57.4, 6.0, z + 1.3),
          frustum(54.4, z - 1.2, 57.2, z + 1.2, 54.9, z - 0.8, 56.7, z + 0.8, 6.0, 6.6),
        ),
        tint(C.amarelo, solid(box(55.1, 6.6, z + 0.2, 56.5, 7.3, z + 1.0), cylinder(v(55.8, 6.95, z - 0.9), v(55.8, 6.95, z + 0.2), 0.22, 8).faces)),
        // Faixa azul da carcaça, como nas renderizações.
        tint(C.azul, solid(box(54.15, 5.0, z - 1.35, 57.45, 5.35, z + 1.35))),
        wire(loop(54.2, z - 1.3, 57.4, z + 1.3, 4.8), [
          [v(54.6, 4.2, z - 1.3), v(56.0, 4.2, z - 1.3)], [v(56.0, 4.2, z - 1.3), v(56.0, 5.4, z - 1.3)],
          [v(56.0, 5.4, z - 1.3), v(54.6, 5.4, z - 1.3)], [v(54.6, 5.4, z - 1.3), v(54.6, 4.2, z - 1.3)],
        ]),
      ),
    ),
  );
}

/** Peneiras enclausuradas: carcaça inclinada com janelas redondas, tambor dentro e motor no topo. */
function trommels(): Geo {
  const parts: Geo[] = [];
  for (const z of LINES) {
    const A = v(57.6, 5.6, z);
    const B = v(68.2, 8.6, z);
    const shell = conveyor(A, B, 2.2, 2.0);
    const dir = norm(sub(B, A));
    const up = norm(v(-dir.y * dir.x, dir.x * dir.x + dir.z * dir.z, -dir.y * dir.z));
    const drum = cylinder(add(A, v(0.6, -1.0, 0)), add(B, v(-0.6, -1.0, 0)), 0.85, 10);
    const windows: Segment[] = [];
    const len = Math.hypot(B.x - A.x, B.y - A.y);
    for (let s = 1.4; s < len - 0.8; s += 1.8) {
      const c = add(add(A, mul(dir, s)), v(0, -1.0, 0));
      for (const side of [-1.11, 1.11]) windows.push(...ringLines(add(c, v(0, 0, side)), dir, up, 0.4, 10));
    }
    // Painéis azuis (janelas de inspeção) no topo da carcaça, na entrada da peneira.
    const panels: Face[] = [1.3, 3.0, 4.7].map((s) => {
      const c = add(add(A, mul(dir, s)), v(0, 0.04, 0));
      const d = mul(dir, 0.7);
      const zz = v(0, 0, 0.8);
      return [sub(sub(c, d), zz), sub(add(c, d), zz), add(add(c, d), zz), add(sub(c, d), zz)];
    });
    parts.push(
      tint(C.azul, solid(panels)),
      { faces: [...shell.faces, ...drum.faces], lines: [...shell.lines, ...windows] },
      tint(C.amarelo, solid(box(66.4, 8.1, z - 1.6, 67.8, 8.9, z - 1.1))),
    );
  }
  return merge(...parts);
}

// ---------------------------------------------------------------- Z3 · catação

/** Plataforma de catação primária: piso, pilares, guarda-corpo, tambores de descarte, escadas e baias embaixo. */
function cabineTriagem(): Geo {
  const { x0, x1, z0, z1, deck } = P1;
  const faces: Face[] = [];
  const colors: string[] = [];
  const put = (color: string, fs: Face[]) => {
    faces.push(...fs);
    colors.push(...fs.map(() => color));
  };
  put(C.plataforma, box(x0, deck - 0.25, z0, x1, deck, z1));
  const lines: Segment[] = [...railLoop(x0, z0, x1, z1, deck)];
  for (const x of [x0, 37, 43, 48.8, 53.4, x1]) {
    for (const z of [z0, 21.7, 28.3, z1]) put(C.aco, pillar(x, z, 0, deck - 0.25, 0.3));
  }
  // Tambores de descarte dos dois lados de cada esteira; os catadores ficam entre eles.
  for (const z of LINES) {
    for (let i = 0; i < 8; i++) {
      const x = 34.4 + i * 2.25;
      put(C.escuro, openBox(x, deck, z - 1.8, x + 1.2, deck + 0.9, z - 0.85));
      put(C.escuro, openBox(x, deck, z + 0.85, x + 1.2, deck + 0.9, z + 1.8));
    }
  }
  // Baias de concreto sob a plataforma, abertas para o corredor do rejeito.
  for (const x of [34, 40, 46, 52]) put(C.concreto, box(x - 0.12, 0, z0 + 0.4, x + 0.12, 3.1, z1 - 0.4));
  // Uma escada ao lado de cada alimentador e outra no fim, para o corredor.
  for (const z of LINES) lines.push(...stair(x0, 27.6, z - 2.9, z - 2.0, deck));
  lines.push(...stairZ(z0, 10.6, 49.0, 50.0, deck));
  return { faces, lines, colors };
}

function esteirasCatacao(): Geo {
  return merge(
    ...LINES.map((z) => belt(v(32.8, 4.6, z), v(54.4, 4.6, z), 1.2, P1.deck)),
    ...LINES.map((z) => belt(v(69.0, 7.4, z), v(96.8, 7.4, z), 1.2, P2.up)),
  );
}

/** Plataforma secundária: nível de trabalho, piso superior com vãos de descarte, escadas e baias embaixo. */
function baias(): Geo {
  const { x0, x1, z0, z1, low, up } = P2;
  const T = 0.25;
  const faces: Face[] = [...box(x0, low - T, z0, x1, low, z1)];
  const lines: Segment[] = [...railLoop(x0, z0, x1, z1, low)];
  for (const x of [x0, 74, 80, 86, 92, x1]) {
    for (const z of [z0, 22, 28, z1]) faces.push(...pillar(x, z, 0, up - T, 0.3));
  }
  // Piso superior: faixas sob as esteiras, passarelas nas bordas e nas pontas; o resto é vão.
  const XO0 = 73.6;
  const XO1 = 94;
  faces.push(...box(x0, up - T, z0, XO0, up, z1), ...box(XO1, up - T, z0, x1, up, z1));
  const strips: [number, number][] = [[z0, 15.6], ...LINES.map((z): [number, number] => [z - 1.6, z + 1.6]), [34.4, z1]];
  for (const [a, b] of strips) faces.push(...box(XO0, up - T, a, XO1, up, b));
  lines.push(...railLoop(x0, z0, x1, z1, up));
  // Vãos entre as faixas: vigas a cada ~4 m e guarda-corpo nas bordas.
  for (let i = 0; i < strips.length - 1; i++) {
    const a = strips[i]![1];
    const b = strips[i + 1]![0];
    lines.push(...rail(XO0, a, XO1, a, up), ...rail(XO0, b, XO1, b, up));
    for (const x of [77.7, 81.8, 85.9, 90]) lines.push([v(x, up - 0.1, a), v(x, up - 0.1, b)]);
  }
  // Baias de concreto sob o nível de trabalho, abertas para o corredor do rejeito.
  for (const x of [x0, 73, 78, 83, 88, 93, x1]) faces.push(...box(x - 0.12, 0, z0 + 0.4, x + 0.12, 2.6, z1 - 0.4));
  faces.push(...box(x0, 0, z1 - 0.52, x1, 2.6, z1 - 0.28));
  lines.push(...stair(x1, 102.6, 34.6, 35.6, low), ...stair(94.0, 89.4, 14.3, 15.3, up, low));
  return { faces, lines };
}

/** Overband sobre o começo de cada esteira da plataforma secundária: caixa do ímã, motor e suportes. */
function overbands(): Geo {
  return merge(
    ...LINES.map((z) => ({
      faces: [
        ...box(70.6, 8.1, z - 1.0, 73.2, 8.8, z + 1.0),
        ...box(71.2, 8.8, z + 0.2, 72.4, 9.4, z + 0.95),
        ...cylinder(v(70.6, 8.45, z - 0.9), v(70.6, 8.45, z + 0.9), 0.35, 8).faces,
        ...cylinder(v(73.2, 8.45, z - 0.9), v(73.2, 8.45, z + 0.9), 0.35, 8).faces,
      ],
      lines: [
        [v(70.9, P2.up, z - 1.4), v(70.9, 8.8, z - 1.4)], [v(72.9, P2.up, z - 1.4), v(72.9, 8.8, z - 1.4)],
        [v(70.9, P2.up, z + 1.4), v(70.9, 8.8, z + 1.4)], [v(72.9, P2.up, z + 1.4), v(72.9, 8.8, z + 1.4)],
        [v(70.9, 8.8, z - 1.4), v(70.9, 8.8, z + 1.4)], [v(72.9, 8.8, z - 1.4), v(72.9, 8.8, z + 1.4)],
      ] as Segment[],
    })),
  );
}

// ---------------------------------------------------------------- Z4 · prensagem

/** Eixo (x) de cada prensa horizontal; todas descarregam o fardo na direção da parede das prensas. */
const BALERS = [34, 40, 46, 64] as const;
const BALER_Z = 38.5;

function prensas(): Geo {
  return merge(
    ...BALERS.map((x): Geo => {
      const z = BALER_Z;
      const cage: Segment[] = [...loop(x + 0.8, z + 0.3, x + 2.4, z + 2.3, 0.2), ...loop(x + 0.8, z + 0.3, x + 2.4, z + 2.3, 2.2)];
      for (const [cx, cz] of [[x + 0.8, z + 0.3], [x + 2.4, z + 0.3], [x + 2.4, z + 2.3], [x + 0.8, z + 2.3]] as const) {
        cage.push([v(cx, 0, cz), v(cx, 2.2, cz)]);
      }
      for (const y of [0.8, 1.5]) cage.push(...loop(x + 0.8, z + 0.3, x + 2.4, z + 2.3, y));
      const body: Geo = {
        faces: [
          ...box(x - 0.7, 0, z, x + 0.7, 1.4, z + 6.0),
          ...box(x - 0.75, 0, z - 1.2, x + 0.75, 1.1, z),
          ...openBox(x - 0.8, 1.4, z + 0.5, x + 0.8, 2.5, z + 2.1),
          ...box(x - 0.85, 0, z + 6.0, x + 0.85, 1.7, z + 6.8),
        ],
        lines: [
          ...yellow(cage),
          ...loop(x - 0.7, z + 2.4, x + 0.7, z + 6.0, 0.7),
          [v(x - 0.7, 0, z + 4.2), v(x - 0.7, 1.4, z + 4.2)], [v(x + 0.7, 0, z + 4.2), v(x + 0.7, 1.4, z + 4.2)],
        ] as Segment[],
      };
      return merge(tint(C.escuro, solid(cylinder(v(x, 1.7, z + 6.4), v(x, 3.0, z + 6.4), 0.18, 8).faces)), body);
    }),
  );
}

/** Esteiras que sobem do piso até a moega de cada prensa (a última sai de um poço no piso). */
function esteirasPrensa(): Geo {
  const parts: Geo[] = BALERS.slice(0, 3).map((x) => belt(v(x + 1.6, 0.7, 30.0), v(x + 1.6, 3.4, BALER_Z + 1.3), 1.0));
  const x = BALERS[3];
  parts.push(
    belt(v(x + 1.6, 0.45, 33.2), v(x + 1.6, 3.4, BALER_Z + 1.3), 1.0),
    wire(loop(x + 0.6, 32.4, x + 2.6, 35.0, 0.02)),
  );
  return merge(...parts);
}

// ---------------------------------------------------------------- Z5 · rejeito

/** Esteiras de rejeito: coletoras sob as plataformas, duas longas ao longo da parede e a subida até a baia. */
function esteiraRejeito(): Geo {
  return merge(
    // Coletoras sob a plataforma primária, saindo pelo corredor.
    belt(v(39.0, 0.5, 15.6), v(39.0, 1.6, 7.4), 0.9),
    belt(v(51.0, 0.5, 15.6), v(51.0, 1.6, 7.4), 0.9),
    // Coletora na frente das baias da plataforma secundária.
    belt(v(69.0, 1.1, 12.2), v(103.0, 1.1, 12.2), 1.0),
    // Transportadora transversal no fim da plataforma secundária.
    belt(v(99.4, 6.6, 35.0), v(99.4, 1.9, 13.0), 1.0),
    // Duas longas ao longo da parede, que sobem até o empilhador da baia de rejeito.
    belt(v(36.0, 1.0, 6.6), v(104.0, 1.0, 6.6), 1.1),
    belt(v(104.6, 1.0, 6.6), v(113.0, 7.2, 6.6), 1.1),
    belt(v(56.0, 1.6, 9.1), v(104.0, 1.6, 9.1), 1.1),
    belt(v(104.6, 1.6, 9.1), v(113.0, 7.6, 9.1), 1.1),
    // Torre do empilhador.
    wire(
      loop(111.8, 5.4, 114.2, 10.3, 0), loop(111.8, 5.4, 114.2, 10.3, 3.6), loop(111.8, 5.4, 114.2, 10.3, 7.0),
      ([[111.8, 5.4], [114.2, 5.4], [114.2, 10.3], [111.8, 10.3]] as const).map(([x, z]): Segment => [v(x, 0, z), v(x, 7.0, z)]),
      [[v(111.8, 0, 5.4), v(114.2, 3.6, 5.4)], [v(111.8, 3.6, 5.4), v(114.2, 7.0, 5.4)],
        [v(111.8, 0, 10.3), v(114.2, 3.6, 10.3)], [v(111.8, 3.6, 10.3), v(114.2, 7.0, 10.3)]],
    ),
  );
}

/** Caçambas roll-on do lado das prensas e a baia de concreto do rejeito, no fundo do galpão. */
function cacambas(): Geo {
  const container = (x: number): Geo => {
    const ribs: Segment[] = [];
    for (let z = 37.3; z < 42.4; z += 1.0) ribs.push([v(x, 0.2, z), v(x, 1.9, z)], [v(x + 2.3, 0.2, z), v(x + 2.3, 1.9, z)]);
    return {
      faces: [...openBox(x, 0.2, 36.6, x + 2.3, 1.9, 42.6), ...frustum(x + 0.2, 36.8, x + 2.1, 42.4, x, 36.6, x + 2.3, 42.6, 0, 0.2)],
      lines: ribs,
    };
  };
  return merge(
    tint(C.verdeCacamba, container(53.2), container(56.2)),
    tint(C.concreto, solid(
      box(109.0, 0, 15.0, 119.6, 3.5, 15.4),
      box(108.6, 0, 0.4, 109.0, 3.5, 15.4),
    )),
  );
}

// ---------------------------------------------------------------- contexto (sem item)

function pilhas(): Geo {
  return merge(
    // Rejeito na baia do fundo.
    tint(C.pilha, solid(pile(111.0, 1.0, 119.0, 7.5, 3.2), pile(110.5, 6.5, 118.5, 14.0, 2.6))),
    // Baia de finos, no canto do lado das prensas, com a esteira que vem da peneira.
    tint(C.concreto, solid(box(103.4, 0, 41.0, 103.8, 3.0, 49.6), box(103.4, 0, 40.6, 112.0, 3.0, 41.0))),
    tint(C.pilha, solid(pile(104.5, 42.0, 111.0, 49.2, 2.2))),
    tint(C.lona, solid(conveyor(v(90.0, 1.2, 38.6), v(104.4, 4.4, 44.6), 0.9, 0.35).faces)),
  );
}

function veiculos(): Geo {
  const rodas = (...w: Face[][]) => tint(C.escuro, solid(...w));
  return merge(
    // Caminhão compactador de coleta, ao lado das pilhas: cabine branca, caçamba azul.
    tint(C.branco, solid(box(11.0, 0.5, 2.8, 13.2, 3.1, 5.4))),
    tint(C.azul, solid(box(13.2, 0.9, 2.8, 20.4, 3.7, 5.4))),
    rodas(
      wheel(12.0, 2.8, 0.55, 'z'), wheel(12.0, 5.4, 0.55, 'z'),
      wheel(17.6, 2.8, 0.55, 'z'), wheel(17.6, 5.4, 0.55, 'z'),
      wheel(19.0, 2.8, 0.55, 'z'), wheel(19.0, 5.4, 0.55, 'z'),
    ),
    // Pá carregadeira descarregando na moega do meio.
    tint(C.amarelo, solid(
      box(10.6, 0.8, 23.6, 14.2, 2.0, 26.4),
      box(10.8, 2.0, 24.0, 12.4, 3.6, 26.0),
      frustum(15.6, 23.4, 16.6, 26.6, 15.4, 23.4, 17.2, 26.6, 2.6, 3.6),
    )),
    rodas(
      wheel(11.4, 23.6, 0.8, 'z', 0.6), wheel(11.4, 26.4, 0.8, 'z', 0.6),
      wheel(13.6, 23.6, 0.8, 'z', 0.6), wheel(13.6, 26.4, 0.8, 'z', 0.6),
    ),
    // Minicarregadeiras: no corredor das baias e perto da baia de rejeito.
    tint(C.amarelo, solid(
      box(42.0, 0.2, 11.8, 43.5, 1.9, 13.2), frustum(43.5, 11.7, 44.1, 13.3, 43.5, 11.7, 44.3, 13.3, 0.1, 0.6),
      box(88.0, 0.2, 9.0, 89.5, 1.9, 10.4), frustum(86.9, 8.9, 88.0, 10.5, 86.7, 8.9, 88.0, 10.5, 0.1, 0.6),
      box(105.0, 0.2, 17.0, 106.5, 1.9, 18.4),
    )),
    // Caminhão com braço (roll-on) entre as prensas e as caçambas.
    tint(C.vermelho, solid(
      box(49.6, 0.6, 43.4, 52.0, 3.1, 45.6),
      box(49.9, 0.6, 37.0, 51.7, 1.1, 43.4),
      box(50.4, 1.1, 39.0, 51.2, 2.6, 39.6),
    )),
    rodas(wheel(49.6, 44.2, 0.5, 'x'), wheel(52.0, 44.2, 0.5, 'x'), wheel(49.6, 38.4, 0.5, 'x'), wheel(52.0, 38.4, 0.5, 'x')),
    // Empilhadeira.
    tint(C.amarelo, solid(box(58.6, 0.2, 45.2, 59.8, 1.4, 47.0), box(58.6, 1.4, 45.8, 59.8, 2.3, 47.0))),
    tint(C.escuro, solid(box(58.7, 0, 44.6, 59.7, 2.8, 44.8))),
  );
}

/** Aspiração de filmes: ciclones, dutos das peneiras aos ventiladores, dutos até a torre de decantação. */
function aspiracao(): Geo {
  const parts: Geo[] = [];
  const TX0 = 78, TX1 = 88, TZ0 = 39, TZ1 = 46, TH = 9.4;
  // Torre de decantação de filmes: três células, mezanino no topo com ventiladores e escada.
  parts.push(
    tint(C.branco, solid(box(TX0, 0, TZ0, TX1, TH, TZ1))),
    wire(
      loop(TX0, TZ0, TX1, TZ1, 3.1), loop(TX0, TZ0, TX1, TZ1, 6.2),
      [TX0 + 3.33, TX0 + 6.67].flatMap((x): Segment[] => [[v(x, 0, TZ0), v(x, TH, TZ0)], [v(x, 0, TZ1), v(x, TH, TZ1)]]),
      railLoop(TX0, TZ0, TX1, TZ1, TH),
      stair(TX1, TX1 + 4.2, TZ1 - 1.1, TZ1 - 0.1, TH),
    ),
  );
  for (const x of [TX0 + 1.8, TX0 + 5, TX0 + 8.2]) {
    parts.push(tint(C.azul, solid(cylinder(v(x, TH, 44.6), v(x, TH + 0.9, 44.6), 0.6, 10).faces, box(x - 0.3, TH, 43.2, x + 0.3, TH + 0.5, 43.8))));
  }
  LINES.forEach((z, i) => {
    // Ventilador ao lado de cada overband, puxando o ar da peneira.
    const fan = v(72.0, 8.4, z - 2.4);
    parts.push(
      tint(C.azul, solid(cylinder(v(fan.x, fan.y, fan.z - 0.35), v(fan.x, fan.y, fan.z + 0.35), 0.75, 10).faces)),
      tint(C.aco, solid(box(71.5, P2.up, z - 2.8, 72.5, 7.65, z - 2.0))),
      tint(C.aco, duct([v(62.6, 7.2, z - 0.3), v(64.0, 10.0, z - 0.3), v(70.4, 10.0, z - 2.4), v(fan.x, 9.15, fan.z)], 0.35)),
      // Ciclone azul na chegada da peneira.
      tint(C.azul, solid(cylinder(v(66.4, 3.4, z + 1.9), v(66.4, 6.2, z + 1.9), 0.55, 10).faces)),
    );
    // Duto branco do vão de descarte até o topo da torre.
    const xs = [90.0, 87.0, 84.0][i]!;
    const xt = [TX0 + 7.4, TX0 + 5.0, TX0 + 2.6][i]!;
    parts.push(tint(C.branco, duct([v(xs, P2.up + 0.4, z + 3.0), v(xs, 10.6, z + 3.0), v(xt, 10.6, 42.5), v(xt, TH + 0.05, 42.5)], 0.4)));
  });
  return merge(...parts);
}

/** Catadores (só para dar escala), entre os tambores da plataforma primária e no nível de trabalho da secundária. */
function catadores(): Geo {
  const faces: Face[] = [];
  const person = (x: number, y: number, z: number) => {
    faces.push(...box(x - 0.22, y, z - 0.16, x + 0.22, y + 1.35, z + 0.16), ...box(x - 0.12, y + 1.4, z - 0.12, x + 0.12, y + 1.68, z + 0.12));
  };
  for (const z of LINES) {
    for (let i = 0; i < 7; i++) {
      const x = 36.12 + i * 2.25;
      person(x, P1.deck, z - 1.25);
      person(x, P1.deck, z + 1.25);
    }
    for (let i = 0; i < 5; i++) person(76 + i * 4.1, P2.low, z + 3.0);
  }
  return { faces, lines: [] };
}

function fardos(): Geo {
  const faces: Face[] = [];
  for (const x of BALERS) {
    for (let i = 0; i < 6; i++) {
      const z = BALER_Z + 7.0 + i * 1.05;
      faces.push(...box(x - 0.5, 0, z, x + 0.5, 0.95, z + 0.95));
    }
  }
  return { faces, lines: [] };
}

// ---------------------------------------------------------------- montagem

/** Espelha em z (ver o comentário de DEMO_SITE); inverte a ordem dos vértices para manter a face orientada. */
const mirror = (p: Vec3): Vec3 => v(p.x, p.y, DEMO_SITE.z1 + DEMO_SITE.z0 - p.z);

/** Resíduo que chega, no canto do pátio de recepção (já em coordenadas do galpão, sem `PLANT_DX`). */
function pilhasRecepcao(): Geo {
  return solid(pile(1.5, 2.0, 10.0, 9.0, 3.2), pile(1.5, 8.5, 10.5, 15.5, 3.6), pile(1.5, 15.0, 10.0, 22.0, 3.0));
}

const shift = (g: Geo, dx: number): Geo => ({
  ...g,
  faces: g.faces.map((f) => f.map((p) => v(p.x + dx, p.y, p.z))),
  lines: g.lines.map(([a, b]): Segment => [v(a.x + dx, a.y, a.z), v(b.x + dx, b.y, b.z)]),
});

/** Monta o nó: desloca os equipamentos para dentro do galpão (o galpão em si não) e espelha em z. */
function node(tag: string, name: string, zoneCode: string, color: string, geo: Geo, lowPick = false): DemoNode {
  // As marcas de `yellow` valem pela identidade do segmento: lidas antes de `shift` criar segmentos novos.
  const lineColors = geo.lines.map((s, i) => (YELLOW.has(s) ? C.amarelo : (geo.lineColors?.[i] ?? '')));
  const g = tag === 'CIV-01' ? geo : shift(geo, PLANT_DX);
  return {
    tag, name, zoneCode, lowPick,
    faces: g.faces.map((f) => f.map(mirror).reverse()),
    lines: g.lines.map(([a, b]): Segment => [mirror(a), mirror(b)]),
    faceColors: g.faces.map((_, i) => g.colors?.[i] || color),
    lineColors,
  };
}

/** Prefixo das peças de ambientação: não são itens, aparecem como "peça sem acompanhamento". */
export const CONTEXT_TAG_PREFIX = 'CTX-';

/** Um nó por item de DEMO_PROJECT.items, na mesma ordem, seguido das peças de ambientação. */
export const DEMO_PLANT: readonly DemoNode[] = [
  node('CIV-01', 'Galpão de triagem', 'Z0', C.concreto, galpao(), true),
  node('MR-01', 'Moega de recepção', 'Z1', C.escuro, moegas()),
  node('EA-01', 'Esteira de alimentação', 'Z1', C.azul, esteirasAlimentacao()),
  node('RS-01', 'Rasga-sacos', 'Z2', C.aco, rasgaSacos()),
  node('PR-01', 'Peneira rotativa (trommel)', 'Z2', C.aco, trommels()),
  node('CT-01', 'Cabine de triagem', 'Z3', C.plataforma, cabineTriagem()),
  node('EC-01', 'Esteira de catação', 'Z3', C.lona, esteirasCatacao()),
  node('BR-01', 'Baias de recicláveis', 'Z3', C.bege, baias()),
  node('SM-01', 'Separador magnético (overband)', 'Z3', C.azul, overbands()),
  node('EP-01', 'Esteira da prensa', 'Z4', C.lona, esteirasPrensa()),
  node('PE-01', 'Prensa enfardadeira', 'Z4', C.laranja, prensas()),
  node('ER-01', 'Esteira de rejeito', 'Z5', C.lona, esteiraRejeito()),
  node('CR-01', 'Contêiner de rejeito', 'Z5', C.verdeCacamba, cacambas()),
  node(`${CONTEXT_TAG_PREFIX}PILHAS`, 'Pilhas, baias de rejeito e de finos', 'Z1', C.pilha, merge(pilhas(), shift(pilhasRecepcao(), -PLANT_DX))),
  node(`${CONTEXT_TAG_PREFIX}VEICULOS`, 'Caminhões e máquinas móveis', 'Z1', C.amarelo, veiculos()),
  node(`${CONTEXT_TAG_PREFIX}ASPIRACAO`, 'Aspiração de filmes (dutos, ciclones e torre)', 'Z3', C.aco, aspiracao()),
  node(`${CONTEXT_TAG_PREFIX}FARDOS`, 'Fardos prontos', 'Z4', C.fardo, fardos()),
  node(`${CONTEXT_TAG_PREFIX}CATADORES`, 'Catadores (escala)', 'Z3', C.laranja, catadores()),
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
