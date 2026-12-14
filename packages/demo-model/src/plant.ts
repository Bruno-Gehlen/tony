import {
  add, box, conveyor, cylinder, frustum, mul, sub, v,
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

function galpao(): Geo {
  const L: Segment[] = [];
  const X0 = 0, X1 = 44, Z0 = 0, Z1 = 20, H = 9, R = 11.5, ZM = 10, bays = 8;
  for (let i = 0; i <= bays; i++) {
    const x = X0 + ((X1 - X0) * i) / bays;
    L.push([v(x, 0, Z0), v(x, H, Z0)], [v(x, 0, Z1), v(x, H, Z1)], [v(x, H, Z0), v(x, R, ZM)], [v(x, H, Z1), v(x, R, ZM)]);
  }
  L.push([v(X0, H, Z0), v(X1, H, Z0)], [v(X0, H, Z1), v(X1, H, Z1)], [v(X0, R, ZM), v(X1, R, ZM)]);
  for (const f of [0.33, 0.66]) {
    const y = H + (R - H) * f;
    L.push([v(X0, y, Z0 + ZM * f), v(X1, y, Z0 + ZM * f)], [v(X0, y, Z1 - ZM * f), v(X1, y, Z1 - ZM * f)]);
  }
  for (let i = 0; i < bays; i++) {
    const x0 = X0 + ((X1 - X0) * i) / bays;
    const x1 = X0 + ((X1 - X0) * (i + 1)) / bays;
    L.push([v(x0, 0, Z0), v(x1, H, Z0)], [v(x0, 0, Z1), v(x1, H, Z1)]);
  }
  return { faces: [[v(X0, 0, Z0), v(X1, 0, Z0), v(X1, 0, Z1), v(X0, 0, Z1)]], lines: L };
}

function trommel(): Geo {
  const P0 = v(16.6, 5.4, 10);
  const P1 = v(25, 4.4, 10);
  const c = cylinder(P0, P1, 1.7, 14);
  const lines: Segment[] = [];
  for (const x of [17.6, 24]) {
    const y = 5.4 - (x - 16.6) / 8.4;
    lines.push([v(x, 0, 8.1), v(x, y, 8.4)], [v(x, 0, 11.9), v(x, y, 11.6)], [v(x, 0, 8.1), v(x, 0, 11.9)]);
  }
  for (const t of [0.25, 0.5, 0.75]) {
    const P = add(P0, mul(sub(P1, P0), t));
    const rg = cylinder(P, add(P, v(0.01, 0, 0)), 1.85, 14).ring(P);
    for (let i = 0; i < rg.length; i++) lines.push([rg[i]!, rg[(i + 1) % rg.length]!]);
  }
  return { faces: c.faces, lines };
}

function cabine(): Geo {
  const faces = box(26, 3.4, 7, 35.4, 6.6, 13);
  const lines: Segment[] = [];
  for (const x of [26, 30.7, 35.4]) for (const z of [7, 13]) lines.push([v(x, 0, z), v(x, 3.4, z)]);
  const y = 5.1;
  lines.push([v(26, y, 7), v(35.4, y, 7)], [v(35.4, y, 7), v(35.4, y, 13)], [v(35.4, y, 13), v(26, y, 13)], [v(26, y, 13), v(26, y, 7)]);
  lines.push([v(35.4, 3.4, 13.3), v(38.2, 0, 13.3)], [v(35.4, 3.4, 14.2), v(38.2, 0, 14.2)]);
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    lines.push([v(35.4 + 2.8 * t, 3.4 - 3.4 * t, 13.3), v(35.4 + 2.8 * t, 3.4 - 3.4 * t, 14.2)]);
  }
  return { faces, lines };
}

function baias(): Geo {
  const faces: Face[] = [];
  for (let i = 0; i < 6; i++) {
    const x = 26.4 + i * 1.5;
    faces.push(...box(x, 0, 13.4, x + 1.3, 1.9, 15.8));
  }
  return { faces, lines: [] };
}

function overband(): Geo {
  return {
    faces: box(36.8, 5.0, 9, 38.8, 5.8, 11),
    lines: [
      [v(37, 5.8, 9.2), v(37, 9, 9.2)],
      [v(38.6, 5.8, 9.2), v(38.6, 9, 9.2)],
      [v(37, 5.8, 10.8), v(37, 9, 10.8)],
      [v(38.6, 5.8, 10.8), v(38.6, 9, 10.8)],
    ],
  };
}

function prensa(): Geo {
  return { faces: [...box(40.2, 0, 14.2, 43.4, 3.6, 17.8), ...box(40.6, 3.6, 15.4, 43, 4.3, 16.6)], lines: [] };
}

const solid = (faces: Face[]): Geo => ({ faces, lines: [] });

function node(tag: string, name: string, zoneCode: string, geo: Geo, lowPick = false): DemoNode {
  return { tag, name, zoneCode, lowPick, faces: geo.faces, lines: geo.lines };
}

/** Um nó por item de DEMO_PROJECT.items, na mesma ordem. */
export const DEMO_PLANT: readonly DemoNode[] = [
  node('CIV-01', 'Galpão de triagem', 'Z0', galpao(), true),
  node('MR-01', 'Moega de recepção', 'Z1', solid(frustum(3, 8, 6, 12, 1.8, 6.8, 7.2, 13.2, 0, 2.4))),
  node('EA-01', 'Esteira de alimentação', 'Z1', conveyor(v(6.5, 2.2, 10), v(12.6, 5.0, 10), 1.4, 0.35)),
  node('RS-01', 'Rasga-sacos', 'Z2', solid(box(12.6, 0, 8.4, 15.8, 5.4, 11.6))),
  node('PR-01', 'Peneira rotativa (trommel)', 'Z2', trommel()),
  node('CT-01', 'Cabine de triagem', 'Z3', cabine()),
  node('EC-01', 'Esteira de catação', 'Z3', conveyor(v(25.2, 4.0, 10), v(36.6, 4.0, 10), 1.2, 0.3)),
  node('BR-01', 'Baias de recicláveis', 'Z3', baias()),
  node('SM-01', 'Separador magnético (overband)', 'Z3', overband()),
  node('EP-01', 'Esteira da prensa', 'Z4', conveyor(v(36.5, 0.5, 16), v(40.2, 3.4, 16), 1.1, 0.3)),
  node('PE-01', 'Prensa enfardadeira', 'Z4', prensa()),
  node('ER-01', 'Esteira de rejeito', 'Z5', conveyor(v(37.2, 3.8, 10), v(40.8, 2.6, 5.2), 1.1, 0.3)),
  node('CR-01', 'Contêiner de rejeito', 'Z5', solid(frustum(40, 2, 43.5, 4.8, 39.6, 1.6, 43.9, 5.2, 0, 2.2))),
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
