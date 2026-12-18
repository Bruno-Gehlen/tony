/** Geometria da usina de demonstração (porte do esboço 02). Metros; y é a altura. */
export type Vec3 = { x: number; y: number; z: number };
/** Polígono convexo com 3 ou mais vértices. */
export type Face = Vec3[];
export type Segment = [Vec3, Vec3];
export interface Geo {
  faces: Face[];
  lines: Segment[];
  /** Cor de projeto de cada face (mesmo índice de `faces`); vazio ou ausente = cor padrão da peça. */
  colors?: string[];
  /** Cor de projeto de cada linha (mesmo índice de `lines`); vazio ou ausente = cor das arestas da peça. */
  lineColors?: string[];
}

export const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const add = (a: Vec3, b: Vec3): Vec3 => v(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v(a.x - b.x, a.y - b.y, a.z - b.z);
export const mul = (a: Vec3, s: number): Vec3 => v(a.x * s, a.y * s, a.z * s);
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  v(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const norm = (a: Vec3): Vec3 => mul(a, 1 / (Math.hypot(a.x, a.y, a.z) || 1));

/** Hexaedro de 8 cantos: os 4 de baixo e os 4 de cima, na mesma ordem (6 faces de 4 vértices). */
export function prism(c: Vec3[]): Face[] {
  return [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ].map((f) => f.map((i) => c[i]!));
}

export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Face[] {
  return prism([
    v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1),
    v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1),
  ]);
}

/** Caixa sem tampa (tambor, caçamba, baia): 5 faces. */
export function openBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Face[] {
  return box(x0, y0, z0, x1, y1, z1).filter((_, i) => i !== 1);
}

/** Quadrilátero vertical de (x0, z0) a (x1, z1), do y0 ao y1 (parede, chapa). */
export function wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): Face {
  return [v(x0, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z0)];
}

/** Círculo (polígono de `n` lados) no plano dos vetores unitários `u` e `w`, como segmentos. */
export function ringLines(c: Vec3, u: Vec3, w: Vec3, r: number, n: number): Segment[] {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return add(c, add(mul(u, Math.cos(a) * r), mul(w, Math.sin(a) * r)));
  });
  return pts.map((p, i): Segment => [p, pts[(i + 1) % n]!]);
}

export function frustum(
  bx0: number, bz0: number, bx1: number, bz1: number,
  tx0: number, tz0: number, tx1: number, tz1: number,
  y0: number, y1: number,
): Face[] {
  return prism([
    v(bx0, y0, bz0), v(bx1, y0, bz0), v(bx1, y0, bz1), v(bx0, y0, bz1),
    v(tx0, y1, tz0), v(tx1, y1, tz0), v(tx1, y1, tz1), v(tx0, y1, tz1),
  ]);
}

/** Esteira de A a B (topo da lona), largura `w`, espessura `t`; pernas descem até `floor` (piso ou plataforma). */
export function conveyor(A: Vec3, B: Vec3, w: number, t: number, floor = 0): Geo {
  const d = sub(B, A);
  const dir = norm(d);
  const side = norm(cross(dir, v(0, 1, 0)));
  const hw = mul(side, w / 2);
  const dn = v(0, -t, 0);
  const a0 = sub(A, hw), a1 = add(A, hw), b0 = sub(B, hw), b1 = add(B, hw);
  const faces = prism([add(a0, dn), add(b0, dn), add(b1, dn), add(a1, dn), a0, b0, b1, a1]);
  const lines: Segment[] = [];
  const L = Math.hypot(d.x, d.z);
  const n = Math.max(1, Math.round(L / 2.8));
  for (let i = 0; i <= n; i++) {
    const p = add(A, mul(d, i / n));
    const h = p.y - t;
    if (h - floor < 0.25) continue;
    const l = add(p, mul(side, -(w / 2 - 0.12)));
    const r = add(p, mul(side, w / 2 - 0.12));
    lines.push([v(l.x, floor, l.z), v(l.x, h, l.z)], [v(r.x, floor, r.z), v(r.x, h, r.z)]);
  }
  const m = Math.max(3, Math.round(Math.hypot(d.x, d.y, d.z) / 1.3));
  for (let i = 1; i < m; i++) {
    const p = add(A, mul(d, i / m));
    lines.push([sub(p, hw), add(p, hw)]);
  }
  return { faces, lines };
}

export function cylinder(P0: Vec3, P1: Vec3, r: number, n: number): { faces: Face[]; ring: (P: Vec3) => Vec3[] } {
  const ax = norm(sub(P1, P0));
  const u = norm(cross(ax, Math.abs(ax.y) < 0.9 ? v(0, 1, 0) : v(1, 0, 0)));
  const w = cross(ax, u);
  const ring = (P: Vec3): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return add(P, add(mul(u, Math.cos(a) * r), mul(w, Math.sin(a) * r)));
    });
  const r0 = ring(P0);
  const r1 = ring(P1);
  const faces: Face[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([r0[i]!, r0[j]!, r1[j]!, r1[i]!]);
  }
  faces.push(r0.slice().reverse(), r1);
  return { faces, ring };
}
