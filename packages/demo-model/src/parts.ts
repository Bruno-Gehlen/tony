import {
  add, box, conveyor, cylinder, frustum, mul, norm, sub, v, wall,
  type Face, type Geo, type Segment, type Vec3,
} from './geometry.js';

/** Peças compostas da usina de demonstração (esteiras, guarda-corpos, escadas…), sobre as primitivas de `geometry`. */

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

/** Altura do guarda-corpo acima do piso. */
export const RAIL = 1.1;
/** Altura do rodapé (chapa no pé do guarda-corpo). */
const RODAPE = 0.2;

export const merge = (...parts: Geo[]): Geo => ({
  faces: parts.flatMap((p) => p.faces),
  lines: parts.flatMap((p) => p.lines),
  colors: parts.flatMap((p) => p.faces.map((_, i) => p.colors?.[i] ?? '')),
  lineColors: parts.flatMap((p) => p.lines.map((_, i) => p.lineColors?.[i] ?? '')),
});
/** Pinta com `color` as linhas das partes que ainda não têm cor. */
export const tintLines = (color: string, ...parts: Geo[]): Geo => {
  const g = merge(...parts);
  return { ...g, lineColors: g.lineColors!.map((c) => c || color) };
};

/** Guarda-corpos, escadas e gaiolas: amarelos no projeto. Marcados aqui, pintados ao montar o nó. */
const YELLOW = new WeakSet<Segment>();
export const yellow = (segs: Segment[]): Segment[] => {
  for (const s of segs) YELLOW.add(s);
  return segs;
};
/** O segmento foi marcado por `yellow` (vale pela identidade do segmento). */
export const isYellow = (s: Segment): boolean => YELLOW.has(s);

/** Pinta com `color` as faces das partes que ainda não têm cor. */
export const tint = (color: string, ...parts: Geo[]): Geo => {
  const g = merge(...parts);
  return { ...g, colors: g.colors!.map((c) => c || color) };
};
export const solid = (...faces: (Face | Face[])[]): Geo => ({
  faces: faces.flatMap((f) => (Array.isArray(f[0]) ? (f as Face[]) : [f as Face])),
  lines: [],
});
export const wire = (...lines: Segment[][]): Geo => ({ faces: [], lines: lines.flat() });

/** Contorno horizontal (retângulo) na altura y. */
export function loop(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  return [
    [v(x0, y, z0), v(x1, y, z0)], [v(x1, y, z0), v(x1, y, z1)],
    [v(x1, y, z1), v(x0, y, z1)], [v(x0, y, z1), v(x0, y, z0)],
  ];
}

/** Guarda-corpo reto de (x0, z0) a (x1, z1) sobre o piso y: corrimão, travessa do meio e montantes. */
export function rail(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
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

/** Guarda-corpo com rodapé: as linhas de `rail` e a chapa amarela no pé (dá face ao guarda-corpo, para o clique). */
export function guard(x0: number, z0: number, x1: number, z1: number, y: number): Geo {
  return { faces: [wall(x0, z0, x1, z1, y, y + RODAPE)], lines: rail(x0, z0, x1, z1, y), colors: [C.amarelo] };
}

/** Guarda-corpo em volta de um retângulo. */
export function railLoop(x0: number, z0: number, x1: number, z1: number, y: number): Segment[] {
  return [...rail(x0, z0, x1, z0, y), ...rail(x1, z0, x1, z1, y), ...rail(x1, z1, x0, z1, y), ...rail(x0, z1, x0, z0, y)];
}

/**
 * Guarda-corpo do contorno de uma plataforma (x0..x1 × z0..z1) só na faixa [a, b] de z: as bordas em x da
 * faixa e, nas faixas das pontas, a borda em z.
 */
export function bandGuard(x0: number, x1: number, z0: number, z1: number, [a, b]: readonly [number, number], y: number): Geo {
  const parts = [guard(x1, a, x1, b, y), guard(x0, b, x0, a, y)];
  if (a === z0) parts.unshift(guard(x0, z0, x1, z0, y));
  if (b === z1) parts.push(guard(x1, z1, x0, z1, y));
  return merge(...parts);
}

/** Escada reta ao longo de x, de (xTop, yTop) descendo até (xBot, yBot), largura em z de z0 a z1, com corrimãos. */
export function stair(xTop: number, xBot: number, z0: number, z1: number, yTop: number, yBot = 0): Segment[] {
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
export function stairZ(zTop: number, zBot: number, x0: number, x1: number, yTop: number, yBot = 0): Segment[] {
  return yellow(stair(zTop, zBot, x0, x1, yTop, yBot).map(([a, b]): Segment => [v(a.z, a.y, a.x), v(b.z, b.y, b.x)]));
}

/** Pilar (caixa fina) de seção `s`, do y0 ao y1. */
export function pillar(x: number, z: number, y0: number, y1: number, s: number): Face[] {
  return box(x - s / 2, y0, z - s / 2, x + s / 2, y1, z + s / 2);
}

/** Monte de material (pilha): base retangular e topo estreito. */
export function pile(x0: number, z0: number, x1: number, z1: number, h: number): Face[] {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return frustum(x0, z0, x1, z1, cx - (x1 - x0) * 0.15, cz - (z1 - z0) * 0.12, cx + (x1 - x0) * 0.15, cz + (z1 - z0) * 0.12, 0, h);
}

/** Duto (cilindro) passando pelos pontos dados. */
export function duct(points: Vec3[], r: number): Geo {
  const faces: Face[] = [];
  for (let i = 1; i < points.length; i++) faces.push(...cylinder(points[i - 1]!, points[i]!, r, 8).faces);
  return { faces, lines: [] };
}

/**
 * Esteira de A a B como nas renderizações: lona verde por cima, longarinas de aço por baixo (com as
 * pernas até `floor`), tambores de cabeça e de cauda e o motorredutor amarelo ao lado da cabeça.
 */
export function belt(A: Vec3, B: Vec3, w: number, floor = 0): Geo {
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
export function skirts(A: Vec3, B: Vec3, w: number, h: number): Face[] {
  const dir = norm(sub(B, A));
  const side = mul(norm(v(-dir.z, 0, dir.x)), w / 2);
  return [-1, 1].map((s): Face => {
    const a = add(A, mul(side, s));
    const b = add(B, mul(side, s));
    return [a, b, add(b, v(0, h, 0)), add(a, v(0, h, 0))];
  });
}

/** Roda (cilindro com eixo em z ou em x). */
export function wheel(x: number, z: number, r: number, axis: 'x' | 'z', width = 0.45): Face[] {
  const c = v(x, r, z);
  const half = axis === 'z' ? v(0, 0, width / 2) : v(width / 2, 0, 0);
  return cylinder(sub(c, half), add(c, half), r, 10).faces;
}
