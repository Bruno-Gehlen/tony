import {
  add, box, conveyor, cylinder, frustum, mul, norm, openBox, prism, sub, v, wall,
  type Face, type Geo, type Segment, type Vec3,
} from './geometry.js';
import {
  PROJECT_COLORS, bandGuard, belt, duct, guard, isYellow, loop, merge, pile, pillar, railLoop, skirts, solid,
  stair, stairZ, tint, wheel, wire, yellow,
} from './parts.js';

export { PROJECT_COLORS } from './parts.js';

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

const C = PROJECT_COLORS;

/**
 * Usina de demonstração: a UTM da Orizon, reconstruída a partir das renderizações do projeto da fábrica
 * (medidas aproximadas, até chegar o desenho): galpão comprido com grade de pilares e mureta de placas;
 * pátio de recepção com pilhas e três silos com feeders inclinados; plataforma de triagem primária com três
 * linhas (bicas dos dois lados e baias embaixo); rasgador de sacolas no fim de cada linha; classificadores
 * balísticos subindo até o mezanino de leves de dois níveis (overbands, aspiração de filmes e torre de
 * decantação ao lado); prensas horizontais com gaiolas e caçambas do lado das prensas; esteiras de rejeito
 * ao longo da parede até a baia do fundo. Cada peça numerada do Notion tem o seu nó (uma por linha onde há
 * três); o que não é peça acompanhada vira ambientação (`CTX-…`).
 * Metros; x segue o fluxo do material, z atravessa o galpão e y é a altura. As funções abaixo desenham com
 * z = 0 na parede do rejeito e z = 56 na das prensas; `node` espelha o resultado (z → 56 − z) para ficar
 * com a mesma mão do projeto: olhando da recepção para o fundo, as prensas à esquerda e o rejeito à direita.
 */
export const DEMO_SITE = { x0: 0, x1: 140, z0: 0, z1: 56, eave: 12, ridge: 14.5 } as const;

/**
 * Os equipamentos são desenhados a partir de x = 0 e deslocados `PLANT_DX` para dentro do galpão: o pátio
 * de recepção, com as pilhas de resíduo, fica entre a ponta do galpão e os silos.
 */
const PLANT_DX = 16;

/** Eixo (z) de cada uma das três linhas de triagem (linha 1, 2 e 3). */
const LINES = [19, 25, 31] as const;
/** Plataforma de triagem primária ("mezanino pesado"). */
const P1 = { x0: 32, x1: 58, z0: 15, z1: 35, deck: 3.6 } as const;
/** Faixas de z da plataforma primária, uma por linha (piso, pilares e guarda-corpo de cada uma). */
const P1_BANDS = [[15, 21.7], [21.7, 28.3], [28.3, 35]] as const;
/** Filas de pilares (z) de cada faixa da primária: as internas ficam com a faixa do meio. */
const P1_PILLAR_ROWS = [[15], [21.7, 28.3], [35]] as const;
const P1_PILLAR_X = [32, 37, 43, 48.8, 53.4, 58] as const;
/** Mezanino de leves: nível de trabalho embaixo e piso superior com as esteiras. */
const P2 = { x0: 68, x1: 98, z0: 14, z1: 36, low: 3.0, up: 6.4 } as const;
/** Faixas de z do mezanino de leves, uma por linha (entre as filas de pilares). */
const P2_BANDS = [[14, 22], [22, 28], [28, 36]] as const;
/** Trecho em x do piso superior com vãos de descarte entre as faixas sob as esteiras. */
const P2_OPEN = { x0: 73.6, x1: 94 } as const;
/** Faixas de piso do trecho com vãos: passarela, uma sob cada esteira e passarela. */
const P2_STRIPS: readonly (readonly [number, number])[] = [[P2.z0, 15.6], ...LINES.map((z) => [z - 1.6, z + 1.6] as const), [34.4, P2.z1]];
/** Torre de decantação de filmes. */
const TOWER = { x0: 78, x1: 88, z0: 39, z1: 46, h: 9.4 } as const;
/** Eixo (x) de cada prensa horizontal; todas descarregam o fardo na direção da parede das prensas. */
const BALERS = [34, 40, 46, 64] as const;
const BALER_Z = 38.5;

const inBand = (z: number, [a, b]: readonly [number, number]) => z >= a && z < b;

// ---------------------------------------------------------------- galpão (ambientação)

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

// ---------------------------------------------------------------- Z1 · recepção e alimentação

/** Muro de empurre, onde a pá carregadeira descarrega (ambientação). */
function muroEmpurre(): Geo {
  return merge(tint(C.concreto, solid(box(16.8, 0, 14.5, 17.2, 2.2, 35.5))), wire(loop(16.8, 14.5, 17.2, 35.5, 1.1)));
}

/** Silo (moega) da linha: tronco de pirâmide sobre pés. */
function silo(z: number): Geo {
  return merge(
    tint(C.escuro, solid(frustum(18.6, z - 0.8, 22.4, z + 0.8, 17.6, z - 2.3, 23.4, z + 2.3, 0.7, 3.0))),
    wire(
      [[v(18.8, 0, z - 0.7), v(18.8, 0.7, z - 0.7)], [v(22.2, 0, z - 0.7), v(22.2, 0.7, z - 0.7)]],
      [[v(18.8, 0, z + 0.7), v(18.8, 0.7, z + 0.7)], [v(22.2, 0, z + 0.7), v(22.2, 0.7, z + 0.7)]],
      loop(17.6, z - 2.3, 23.4, z + 2.3, 3.0),
    ),
  );
}

/** Feeder de alimentação inclinado: do silo até o começo da esteira de triagem, com chapas laterais. */
function feeder(z: number): Geo {
  const A = v(21.0, 1.5, z);
  const B = v(32.8, 4.6, z);
  const c = conveyor(A, B, 1.6, 0.6);
  return tint(C.azul, { faces: [...c.faces, ...skirts(A, B, 1.6, 0.6)], lines: c.lines });
}

// ---------------------------------------------------------------- Z2 · triagem primária

/**
 * Faixa `i` da plataforma primária: piso (sem as laterais encostadas na faixa vizinha), pilares da faixa
 * e a escada ao lado do feeder da linha; a faixa 1 leva também a escada do corredor.
 */
function plataformaFaixa(z: number, i: number): Geo {
  const { x0, x1, z0, z1, deck } = P1;
  const [a, b] = P1_BANDS[i]!;
  // box: 2 = lateral em z = a, 4 = lateral em z = b.
  const slab = box(x0, deck - 0.25, a, x1, deck, b).filter((_, k) => !(k === 2 && a !== z0) && !(k === 4 && b !== z1));
  const pillars = P1_PILLAR_ROWS[i]!.flatMap((pz) => P1_PILLAR_X.flatMap((px) => pillar(px, pz, 0, deck - 0.25, 0.3)));
  const lines = stair(x0, 27.6, z - 2.9, z - 2.0, deck);
  if (i === 0) lines.push(...stairZ(z0, 10.6, 49.0, 50.0, deck));
  return merge(tint(C.plataforma, solid(slab)), tint(C.aco, solid(pillars)), wire(lines));
}

/** Esteira de triagem (catação) da linha, sobre a plataforma primária. */
function esteiraTriagem(z: number): Geo {
  return belt(v(32.8, 4.6, z), v(54.4, 4.6, z), 1.2, P1.deck);
}

/** Bicas (tambores de descarte) dos dois lados da esteira da linha; os catadores ficam entre elas. */
function bicas(z: number): Geo {
  const faces: Face[] = [];
  for (let k = 0; k < 8; k++) {
    const x = 34.4 + k * 2.25;
    faces.push(...openBox(x, P1.deck, z - 1.8, x + 1.2, P1.deck + 0.9, z - 0.85));
    faces.push(...openBox(x, P1.deck, z + 0.85, x + 1.2, P1.deck + 0.9, z + 1.8));
  }
  return tint(C.escuro, solid(faces));
}

/** Guarda-corpo da plataforma primária na faixa `i`. */
function guardaCorpoPrimaria(_z: number, i: number): Geo {
  const { x0, x1, z0, z1, deck } = P1;
  return bandGuard(x0, x1, z0, z1, P1_BANDS[i]!, deck);
}

/** Baias de concreto sob a plataforma primária, abertas para o corredor do rejeito (ambientação). */
function baiasPrimaria(): Geo {
  const { z0, z1 } = P1;
  return tint(C.concreto, solid(...[34, 40, 46, 52].map((x) => box(x - 0.12, 0, z0 + 0.4, x + 0.12, 3.1, z1 - 0.4))));
}

// ---------------------------------------------------------------- Z3 · abertura

/** Rasgador de sacolas no fim da linha da plataforma primária: carcaça, capô, motor e janela de inspeção. */
function rasgador(z: number): Geo {
  return merge(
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
  );
}

// ---------------------------------------------------------------- Z4 · classificação

/**
 * Classificador balístico da linha: carcaça inclinada enclausurada (do rasgador até o mezanino de leves),
 * deck de pás no topo (as pás em linhas, com os eixos das manivelas), painéis azuis de inspeção na entrada,
 * motor amarelo na ponta alta e a saída de pesados embaixo da ponta baixa.
 */
function classificador(z: number): Geo {
  const A = v(57.6, 5.6, z);
  const B = v(68.2, 8.6, z);
  const H = 2.0;
  const shell = conveyor(A, B, 2.2, H);
  const dir = norm(sub(B, A));
  const len = Math.hypot(B.x - A.x, B.y - A.y);
  const at = (s: number, dz: number, dy = 0.05) => add(add(A, mul(dir, s)), v(0, dy, dz));
  // Deck de pás: seis pás ao longo da carcaça, depois dos painéis, e três eixos de manivela atravessando.
  const S0 = 5.6;
  const S1 = len - 0.5;
  const paddles: Segment[] = [-0.88, -0.53, -0.18, 0.18, 0.53, 0.88].map((dz): Segment => [at(S0, dz), at(S1, dz)]);
  for (const s of [S0, (S0 + S1) / 2, S1]) paddles.push([at(s, -0.98), at(s, 0.98)]);
  // Painéis azuis (janelas de inspeção) no topo da carcaça, na entrada.
  const panels: Face[] = [1.3, 3.0, 4.7].map((s) => {
    const c = at(s, 0, 0.04);
    const d = mul(dir, 0.7);
    const zz = v(0, 0, 0.8);
    return [sub(sub(c, d), zz), sub(add(c, d), zz), add(add(c, d), zz), add(sub(c, d), zz)];
  });
  // Saída de pesados: moega sob a ponta baixa (o topo acompanha o fundo inclinado da carcaça) e bocal.
  const bottom = (x: number) => A.y - H + ((x - A.x) * (B.y - A.y)) / (B.x - A.x);
  const hopper = prism([
    v(58.4, 2.2, z - 0.5), v(59.2, 2.2, z - 0.5), v(59.2, 2.2, z + 0.5), v(58.4, 2.2, z + 0.5),
    v(58.1, bottom(58.1), z - 0.9), v(59.7, bottom(59.7), z - 0.9), v(59.7, bottom(59.7), z + 0.9), v(58.1, bottom(58.1), z + 0.9),
  ]);
  // Painéis depois da carcaça: no desenho translúcido, o que vem depois fica por cima.
  return merge(
    { faces: shell.faces, lines: [...shell.lines, ...paddles] },
    tint(C.azul, solid(panels)),
    tint(C.aco, solid(hopper, box(58.5, 1.4, z - 0.35, 59.1, 2.2, z + 0.35))),
    tint(C.amarelo, solid(box(66.4, 8.1, z - 1.6, 67.8, 8.9, z - 1.1))),
  );
}

/** Esteira de leves da linha, no piso superior do mezanino de leves. */
function esteiraLeves(z: number): Geo {
  return belt(v(69.0, 7.4, z), v(96.8, 7.4, z), 1.2, P2.up);
}

/** Guarda-corpo do mezanino de leves na faixa `i`: contorno dos dois níveis e as bordas dos vãos da faixa. */
function guardaCorpoLeves(_z: number, i: number): Geo {
  const { x0, x1, z0, z1, low, up } = P2;
  const band = P2_BANDS[i]!;
  const parts = [bandGuard(x0, x1, z0, z1, band, low), bandGuard(x0, x1, z0, z1, band, up)];
  for (let k = 0; k < P2_STRIPS.length - 1; k++) {
    for (const ze of [P2_STRIPS[k]![1], P2_STRIPS[k + 1]![0]]) {
      if (inBand(ze, band)) parts.push(guard(P2_OPEN.x0, ze, P2_OPEN.x1, ze, up));
    }
  }
  return merge(...parts);
}

/** Estrutura do mezanino de leves: pisos, pilares, vigas dos vãos, baias embaixo e escadas (ambientação). */
function mezaninoLeves(): Geo {
  const { x0, x1, z0, z1, low, up } = P2;
  const T = 0.25;
  const faces: Face[] = [...box(x0, low - T, z0, x1, low, z1)];
  const lines: Segment[] = [];
  for (const x of [x0, 74, 80, 86, 92, x1]) {
    for (const z of [z0, 22, 28, z1]) faces.push(...pillar(x, z, 0, up - T, 0.3));
  }
  // Piso superior: passarelas nas pontas e faixas sob as esteiras; o resto é vão.
  faces.push(...box(x0, up - T, z0, P2_OPEN.x0, up, z1), ...box(P2_OPEN.x1, up - T, z0, x1, up, z1));
  for (const [a, b] of P2_STRIPS) faces.push(...box(P2_OPEN.x0, up - T, a, P2_OPEN.x1, up, b));
  // Vãos entre as faixas: vigas a cada ~4 m.
  for (let k = 0; k < P2_STRIPS.length - 1; k++) {
    const a = P2_STRIPS[k]![1];
    const b = P2_STRIPS[k + 1]![0];
    for (const x of [77.7, 81.8, 85.9, 90]) lines.push([v(x, up - 0.1, a), v(x, up - 0.1, b)]);
  }
  // Baias de concreto sob o nível de trabalho, abertas para o corredor do rejeito.
  for (const x of [x0, 73, 78, 83, 88, 93, x1]) faces.push(...box(x - 0.12, 0, z0 + 0.4, x + 0.12, 2.6, z1 - 0.4));
  faces.push(...box(x0, 0, z1 - 0.52, x1, 2.6, z1 - 0.28));
  lines.push(...stair(x1, 102.6, 34.6, 35.6, low), ...stair(94.0, 89.4, 14.3, 15.3, up, low));
  return { faces, lines };
}

// ---------------------------------------------------------------- Z5 · separação de metais

/** Separador magnético (overband) sobre o começo da esteira de leves da linha: caixa do ímã, tambores e motor. */
function overband(z: number): Geo {
  return solid(
    box(70.6, 8.1, z - 1.0, 73.2, 8.8, z + 1.0),
    box(71.2, 8.8, z + 0.2, 72.4, 9.4, z + 0.95),
    cylinder(v(70.6, 8.45, z - 0.9), v(70.6, 8.45, z + 0.9), 0.35, 8).faces,
    cylinder(v(73.2, 8.45, z - 0.9), v(73.2, 8.45, z + 0.9), 0.35, 8).faces,
  );
}

/** Estrutura de apoio do overband da linha: quatro montantes sobre o piso superior e as duas vigas. */
function estruturaOverband(z: number): Geo {
  const xs = [70.9, 72.9];
  return solid(
    ...xs.flatMap((x) => [z - 1.4, z + 1.4].map((pz) => pillar(x, pz, P2.up, 8.96, 0.16))),
    ...xs.map((x) => box(x - 0.08, 8.8, z - 1.48, x + 0.08, 8.96, z + 1.48)),
  );
}

/**
 * Separador de alumínio (correntes parasitas): esteira curta com o rotor sob a capa azul na cabeça e a
 * calha divisora, no piso ao lado das saídas de pesados dos classificadores.
 */
function separadorAluminio(): Geo {
  const z = 14.0;
  return merge(
    belt(v(59.6, 0.9, z), v(64.0, 1.4, z), 1.2),
    tint(C.azul, solid(box(63.5, 0.75, z - 0.68, 65.0, 2.0, z + 0.68))),
    tint(C.aco, solid(openBox(65.0, 0, z - 0.8, 66.0, 1.1, z + 0.8), openBox(66.0, 0, z - 0.8, 67.0, 0.8, z + 0.8))),
  );
}

// ---------------------------------------------------------------- Z6 · aspiração de filmes

/** Ventilador de sucção ao lado do overband da linha (puxa o ar do classificador). */
const fanAt = (z: number): Vec3 => v(72.0, 8.4, z - 2.4);

/**
 * Tubulação de sucção de filme da linha: o duto cinza, do classificador ao ventilador, e o branco, do vão de
 * descarte do mezanino até o topo da torre de decantação.
 */
function dutosAspiracao(z: number, i: number): Geo {
  const fan = fanAt(z);
  const xs = [90.0, 87.0, 84.0][i]!;
  const xt = TOWER.x0 + [7.4, 5.0, 2.6][i]!;
  return merge(
    tint(C.aco, duct([v(62.6, 7.2, z - 0.3), v(64.0, 10.0, z - 0.3), v(70.4, 10.0, z - 2.4), v(fan.x, 9.15, fan.z)], 0.35)),
    tint(C.branco, duct([v(xs, P2.up + 0.4, z + 3.0), v(xs, 10.6, z + 3.0), v(xt, 10.6, 42.5), v(xt, TOWER.h + 0.05, 42.5)], 0.4)),
  );
}

/** Ventilador de sucção da linha, com o suporte sobre o piso superior. */
function ventilador(z: number): Geo {
  const fan = fanAt(z);
  return merge(
    tint(C.azul, solid(cylinder(v(fan.x, fan.y, fan.z - 0.35), v(fan.x, fan.y, fan.z + 0.35), 0.75, 10).faces)),
    tint(C.aco, solid(box(71.5, P2.up, z - 2.8, 72.5, 7.65, z - 2.0))),
  );
}

/** Separador ciclone: os três ciclones azuis na saída dos classificadores. */
function ciclones(): Geo {
  return solid(...LINES.map((z) => cylinder(v(66.4, 3.4, z + 1.9), v(66.4, 6.2, z + 1.9), 0.55, 10).faces));
}

/** Torre de decantação de filmes: três células, mezanino no topo com os ventiladores e escada (ambientação). */
function torreDecantacao(): Geo {
  const { x0, x1, z0, z1, h } = TOWER;
  const parts: Geo[] = [
    tint(C.branco, solid(box(x0, 0, z0, x1, h, z1))),
    wire(
      loop(x0, z0, x1, z1, 3.1), loop(x0, z0, x1, z1, 6.2),
      [x0 + 3.33, x0 + 6.67].flatMap((x): Segment[] => [[v(x, 0, z0), v(x, h, z0)], [v(x, 0, z1), v(x, h, z1)]]),
      railLoop(x0, z0, x1, z1, h),
      stair(x1, x1 + 4.2, z1 - 1.1, z1 - 0.1, h),
    ),
  ];
  for (const x of [x0 + 1.8, x0 + 5, x0 + 8.2]) {
    parts.push(tint(C.azul, solid(cylinder(v(x, h, 44.6), v(x, h + 0.9, 44.6), 0.6, 10).faces, box(x - 0.3, h, 43.2, x + 0.3, h + 0.5, 43.8))));
  }
  return merge(...parts);
}

// ---------------------------------------------------------------- Z7 · transportes e rejeito

/** TC saída rejeito: as duas esteiras longas ao longo da parede e as subidas até o empilhador. */
function esteirasRejeito(): Geo {
  return merge(
    belt(v(36.0, 1.0, 6.6), v(104.0, 1.0, 6.6), 1.1),
    belt(v(104.6, 1.0, 6.6), v(113.0, 7.2, 6.6), 1.1),
    belt(v(56.0, 1.6, 9.1), v(104.0, 1.6, 9.1), 1.1),
    belt(v(104.6, 1.6, 9.1), v(113.0, 7.6, 9.1), 1.1),
  );
}

/** Transportes coletores gerais: as esteiras coletoras sob as plataformas. */
function coletoras(): Geo {
  return merge(
    // Duas sob a plataforma primária, saindo pelo corredor.
    belt(v(39.0, 0.5, 15.6), v(39.0, 1.6, 7.4), 0.9),
    belt(v(51.0, 0.5, 15.6), v(51.0, 1.6, 7.4), 0.9),
    // A da frente das baias do mezanino de leves.
    belt(v(69.0, 1.1, 12.2), v(103.0, 1.1, 12.2), 1.0),
    // A transversal no fim do mezanino de leves.
    belt(v(99.4, 6.6, 35.0), v(99.4, 1.9, 13.0), 1.0),
  );
}

/** Torre do empilhador e baia de concreto do rejeito, no fundo do galpão (ambientação). */
function baiaRejeito(): Geo {
  return merge(
    tint(C.concreto, solid(box(109.0, 0, 15.0, 119.6, 3.5, 15.4), box(108.6, 0, 0.4, 109.0, 3.5, 15.4))),
    wire(
      loop(111.8, 5.4, 114.2, 10.3, 0), loop(111.8, 5.4, 114.2, 10.3, 3.6), loop(111.8, 5.4, 114.2, 10.3, 7.0),
      ([[111.8, 5.4], [114.2, 5.4], [114.2, 10.3], [111.8, 10.3]] as const).map(([x, z]): Segment => [v(x, 0, z), v(x, 7.0, z)]),
      [[v(111.8, 0, 5.4), v(114.2, 3.6, 5.4)], [v(111.8, 3.6, 5.4), v(114.2, 7.0, 5.4)],
        [v(111.8, 0, 10.3), v(114.2, 3.6, 10.3)], [v(111.8, 3.6, 10.3), v(114.2, 7.0, 10.3)]],
    ),
  );
}

/** Caçambas roll-on do lado das prensas (ambientação). */
function cacambas(): Geo {
  const container = (x: number): Geo => {
    const ribs: Segment[] = [];
    for (let z = 37.3; z < 42.4; z += 1.0) ribs.push([v(x, 0.2, z), v(x, 1.9, z)], [v(x + 2.3, 0.2, z), v(x + 2.3, 1.9, z)]);
    return {
      faces: [...openBox(x, 0.2, 36.6, x + 2.3, 1.9, 42.6), ...frustum(x + 0.2, 36.8, x + 2.1, 42.4, x, 36.6, x + 2.3, 42.6, 0, 0.2)],
      lines: ribs,
    };
  };
  return tint(C.verdeCacamba, container(53.2), container(56.2));
}

// ---------------------------------------------------------------- Z8 · estruturas

/** Gaiola amarela da prensa em `x`: quadro de tubos e a tela das quatro laterais. */
function gaiola(x: number): Geo {
  const z = BALER_Z;
  const gx0 = x + 0.8, gx1 = x + 2.4, gz0 = z + 0.3, gz1 = z + 2.3;
  const frame: Segment[] = [...loop(gx0, gz0, gx1, gz1, 0.2), ...loop(gx0, gz0, gx1, gz1, 2.2)];
  for (const [cx, cz] of [[gx0, gz0], [gx1, gz0], [gx1, gz1], [gx0, gz1]] as const) frame.push([v(cx, 0, cz), v(cx, 2.2, cz)]);
  for (const y of [0.8, 1.5]) frame.push(...loop(gx0, gz0, gx1, gz1, y));
  const tela = [
    wall(gx0, gz0, gx1, gz0, 0.2, 2.2), wall(gx1, gz0, gx1, gz1, 0.2, 2.2),
    wall(gx1, gz1, gx0, gz1, 0.2, 2.2), wall(gx0, gz1, gx0, gz0, 0.2, 2.2),
  ];
  return { faces: tela, lines: yellow(frame), colors: tela.map(() => C.amarelo) };
}

/** Prensas horizontais (sem as gaiolas) e as esteiras que sobem até a moega de cada uma (ambientação). */
function prensas(): Geo {
  const z = BALER_Z;
  const bodies = BALERS.map((x): Geo => merge(
    tint(C.escuro, solid(cylinder(v(x, 1.7, z + 6.4), v(x, 3.0, z + 6.4), 0.18, 8).faces)),
    {
      faces: [
        ...box(x - 0.7, 0, z, x + 0.7, 1.4, z + 6.0),
        ...box(x - 0.75, 0, z - 1.2, x + 0.75, 1.1, z),
        ...openBox(x - 0.8, 1.4, z + 0.5, x + 0.8, 2.5, z + 2.1),
        ...box(x - 0.85, 0, z + 6.0, x + 0.85, 1.7, z + 6.8),
      ],
      lines: [
        ...loop(x - 0.7, z + 2.4, x + 0.7, z + 6.0, 0.7),
        [v(x - 0.7, 0, z + 4.2), v(x - 0.7, 1.4, z + 4.2)], [v(x + 0.7, 0, z + 4.2), v(x + 0.7, 1.4, z + 4.2)],
      ],
    },
  ));
  // A última esteira sai de um poço no piso.
  const belts = BALERS.slice(0, 3).map((x) => belt(v(x + 1.6, 0.7, 30.0), v(x + 1.6, 3.4, z + 1.3), 1.0));
  const x = BALERS[3];
  belts.push(belt(v(x + 1.6, 0.45, 33.2), v(x + 1.6, 3.4, z + 1.3), 1.0), wire(loop(x + 0.6, 32.4, x + 2.6, 35.0, 0.02)));
  return merge(...bodies, ...belts);
}

// ---------------------------------------------------------------- outras ambientações

function pilhas(): Geo {
  return merge(
    // Rejeito na baia do fundo.
    tint(C.pilha, solid(pile(111.0, 1.0, 119.0, 7.5, 3.2), pile(110.5, 6.5, 118.5, 14.0, 2.6))),
    // Baia de finos, no canto do lado das prensas, com a esteira que vem da classificação.
    tint(C.concreto, solid(box(103.4, 0, 41.0, 103.8, 3.0, 49.6), box(103.4, 0, 40.6, 112.0, 3.0, 41.0))),
    tint(C.pilha, solid(pile(104.5, 42.0, 111.0, 49.2, 2.2))),
    tint(C.lona, solid(conveyor(v(90.0, 1.2, 38.6), v(104.4, 4.4, 44.6), 0.9, 0.35).faces)),
  );
}

/** Resíduo que chega, no canto do pátio de recepção (já em coordenadas do galpão, sem `PLANT_DX`). */
function pilhasRecepcao(): Geo {
  return solid(pile(1.5, 2.0, 10.0, 9.0, 3.2), pile(1.5, 8.5, 10.5, 15.5, 3.6), pile(1.5, 15.0, 10.0, 22.0, 3.0));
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
    // Pá carregadeira descarregando no silo do meio.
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

/** Catadores (só para dar escala), entre as bicas da plataforma primária e no nível de trabalho do mezanino. */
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

const shift = (g: Geo, dx: number): Geo => ({
  ...g,
  faces: g.faces.map((f) => f.map((p) => v(p.x + dx, p.y, p.z))),
  lines: g.lines.map(([a, b]): Segment => [v(a.x + dx, a.y, a.z), v(b.x + dx, b.y, b.z)]),
});

/** Prefixo das peças de ambientação: não são itens, aparecem como "peça sem acompanhamento". */
export const CONTEXT_TAG_PREFIX = 'CTX-';
const GALPAO = `${CONTEXT_TAG_PREFIX}GALPAO`;

/** Monta o nó: desloca os equipamentos para dentro do galpão (o galpão em si não) e espelha em z. */
function node(tag: string, name: string, zoneCode: string, color: string, geo: Geo, lowPick = false): DemoNode {
  // As marcas de `yellow` valem pela identidade do segmento: lidas antes de `shift` criar segmentos novos.
  const lineColors = geo.lines.map((s, i) => (isYellow(s) ? C.amarelo : (geo.lineColors?.[i] ?? '')));
  const g = tag === GALPAO ? geo : shift(geo, PLANT_DX);
  return {
    tag, name, zoneCode, lowPick,
    faces: g.faces.map((f) => f.map(mirror).reverse()),
    lines: g.lines.map(([a, b]): Segment => [mirror(a), mirror(b)]),
    faceColors: g.faces.map((_, i) => g.colors?.[i] || color),
    lineColors,
  };
}

/** Uma peça por linha de triagem: tags `PREFIXO-01..03`, nomes "Nome 1..3". */
function perLine(prefix: string, name: string, zoneCode: string, color: string, build: (z: number, i: number) => Geo): DemoNode[] {
  return LINES.map((z, i) => node(`${prefix}-0${i + 1}`, `${name} ${i + 1}`, zoneCode, color, build(z, i)));
}

const ctx = (key: string, name: string, zoneCode: string, color: string, geo: Geo, lowPick = false): DemoNode =>
  node(`${CONTEXT_TAG_PREFIX}${key}`, name, zoneCode, color, geo, lowPick);

/**
 * Um nó por peça da demonstração com forma no 3D (as de `DEMO_NO_MODEL_TAGS` só aparecem no modo Dados), com
 * a tag, o nome e o setor do item e na mesma ordem dos itens; depois, as peças de ambientação.
 */
export const DEMO_PLANT: readonly DemoNode[] = [
  ...perLine('SL', 'Silo', 'Z1', C.escuro, silo),
  ...perLine('FA', 'Feeder de alimentação', 'Z1', C.azul, feeder),
  ...perLine('PT', 'Plataforma triagem primária', 'Z2', C.plataforma, plataformaFaixa),
  ...perLine('TT', 'TC triagem primária', 'Z2', C.lona, esteiraTriagem),
  ...perLine('BT', 'Bicas triagem primária', 'Z2', C.escuro, bicas),
  ...perLine('GP', 'Guarda-corpo mezanino pesado', 'Z2', C.amarelo, guardaCorpoPrimaria),
  ...perLine('RS', 'Rasgador de sacolas', 'Z3', C.aco, rasgador),
  ...perLine('CB', 'Classificador balístico', 'Z4', C.aco, classificador),
  ...perLine('TL', 'Transportador de correia classificação leves', 'Z4', C.lona, esteiraLeves),
  ...perLine('GL', 'Guarda-corpo mezanino leve', 'Z4', C.amarelo, guardaCorpoLeves),
  ...perLine('SM', 'Separador magnético', 'Z5', C.azul, overband),
  ...perLine('ES', 'Estrutura separador magnético', 'Z5', C.aco, estruturaOverband),
  node('SA-01', 'Separador de alumínio', 'Z5', C.azul, separadorAluminio()),
  ...perLine('TF', 'Tubulação sucção filme', 'Z6', C.aco, dutosAspiracao),
  ...perLine('VS', 'Ventilador de sucção', 'Z6', C.azul, ventilador),
  node('SC-01', 'Separador ciclone', 'Z6', C.azul, ciclones()),
  node('TR-01', 'TC saída rejeito', 'Z7', C.lona, esteirasRejeito()),
  node('TG-01', 'Transportes coletores gerais', 'Z7', C.lona, coletoras()),
  ...BALERS.map((x, k) => node(`GA-0${k + 1}`, `Gaiola ${k + 1}`, 'Z8', C.amarelo, gaiola(x))),
  ctx('GALPAO', 'Galpão', 'Z8', C.concreto, galpao(), true),
  ctx('MURO', 'Muro de empurre', 'Z1', C.concreto, muroEmpurre()),
  ctx('BAIAS', 'Baias sob a plataforma primária', 'Z2', C.concreto, baiasPrimaria()),
  ctx('MEZANINO', 'Estrutura do mezanino de leves', 'Z4', C.bege, mezaninoLeves()),
  ctx('TORRE', 'Torre de decantação de filmes', 'Z6', C.branco, torreDecantacao()),
  ctx('PRENSAS', 'Prensas e esteiras das prensas', 'Z8', C.laranja, prensas()),
  ctx('REJEITO', 'Torre do empilhador e baia de rejeito', 'Z7', C.concreto, baiaRejeito()),
  ctx('CACAMBAS', 'Caçambas', 'Z7', C.verdeCacamba, cacambas()),
  ctx('PILHAS', 'Pilhas, baias de rejeito e de finos', 'Z1', C.pilha, merge(pilhas(), shift(pilhasRecepcao(), -PLANT_DX))),
  ctx('VEICULOS', 'Caminhões e máquinas móveis', 'Z1', C.amarelo, veiculos()),
  ctx('FARDOS', 'Fardos prontos', 'Z8', C.fardo, fardos()),
  ctx('CATADORES', 'Catadores (escala)', 'Z2', C.laranja, catadores()),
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
