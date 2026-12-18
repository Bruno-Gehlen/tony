import { memo, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls, Html, type CameraControlsImpl } from '@react-three/drei';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  LineBasicMaterial,
  LineDashedMaterial,
  LineLoop,
  LineSegments,
  MathUtils,
  MeshBasicMaterial,
  Vector3,
  Raycaster,
  Vector2,
  NormalBlending,
  type Object3D,
  type Mesh,
  type PerspectiveCamera,
} from 'three';
import { DEMO_SITE, nodeBounds, type DemoNode, type Vec3 } from '@tony/demo-model';
import { fmtPct } from '../../lib/format';
import type { PaintMode } from '../tracking/use-tracking-url';
import { createHoloMaterial } from './holo-material';
import { LIME, PROJECT_EDGE, ZONE_PALETTE, visualParams, type VisualParams } from './holo-visual';
import {
  clickTarget,
  CONTEXT_HIT,
  frame,
  labelsFor,
  pickTarget,
  shouldAutoSpin,
  spreadLabels,
  type Scene,
  type SceneNode,
} from './scene-model';
import styles from './holo-canvas.module.css';

/** O que está selecionado: item pela `tag`, zona pelo `code`. */
export interface HoloSelection {
  kind: 'item' | 'zone';
  key: string;
}

export interface HoloCanvasProps {
  scene: Scene;
  paint: PaintMode;
  selected: HoloSelection | null;
  hoveredTag: string | null;
  onHover(tag: string | null): void;
  /** Tag já filtrada por `clickTarget`; `null` = clique no vazio. Clique só em contexto não chama. */
  onPick(tag: string | null): void;
  /** `false` enquanto o modo Dados está na tela: para de renderizar. */
  active: boolean;
  mobile: boolean;
  /** O navegador perdeu o contexto WebGL: a tela volta para o modo Dados. */
  onContextLost(): void;
}

const FOV = 40;
const DEG = Math.PI / 180;
/** Centro da usina no chão: grade, anel de projeção e feixe giram em volta dele. */
const PLANT_FLOOR = { x: (DEMO_SITE.x0 + DEMO_SITE.x1) / 2, z: (DEMO_SITE.z0 + DEMO_SITE.z1) / 2 };
/** O anel envolve o galpão inteiro, com folga. */
const RING_RADIUS = Math.hypot(DEMO_SITE.x1 - DEMO_SITE.x0, DEMO_SITE.z1 - DEMO_SITE.z0) / 2 + 3;
/** Grade quadrada de 4 m que cobre o anel. */
const GRID_SIZE = Math.ceil((RING_RADIUS * 2 + 8) / 8) * 8;
const GRID_COLOR = '#1d4130';
/** Clique só conta se o ponteiro andou menos que isto desde o `pointerdown` (arrastar gira). */
const CLICK_SLOP_PX = 5;
const SPIN_DEG_PER_S = 3;
const BEAM_TURN_S = 8;
/** Materialização: cada nó leva 300 ms, com início escalonado, terminando em ~1,5 s. */
const INTRO_NODE_S = 0.3;
const INTRO_TOTAL_S = 1.5;
/** Largura dos painéis do HUD no desktop (hud.module.css): o 3D se centraliza no espaço livre. */
const HUD_LEFT_PX = 336;
const HUD_DETAIL_PX = 410;
/** Celular com seleção: a gaveta cobre até 70% da altura; a peça sobe para a parte livre. */
const SHEET_LIFT = 0.3;
/** Galpão (peça de fundo, `lowPick`): o piso inteiro preenchido apagaria a usina (esboço 02: 0,22). */
const BACKDROP_FILL_SCALE = 0.22;

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------------------------------------------------------------- geometria

interface NodeGeometry {
  fill: BufferGeometry;
  lines: BufferGeometry;
}

const LINE_LIFT = new Color(PROJECT_EDGE);

function projectEdge(colors: readonly string[]): Color {
  const count = new Map<string, number>();
  for (const c of colors) count.set(c, (count.get(c) ?? 0) + 1);
  let best = PROJECT_EDGE;
  let n = 0;
  for (const [c, k] of count) if (k > n) [best, n] = [c, k];
  return new Color(best).lerp(new Color(PROJECT_EDGE), 0.2);
}

/** Luz fixa só para sombrear as cores do projeto (o holograma não usa luz). */
const SHADE_LIGHT = new Vector3(0.35, 1, 0.25).normalize();

/**
 * Faces convexas → triângulos em leque; linhas = `lines` do nó + arestas das faces (limiar 20°).
 * Cada vértice leva a cor de projeto da face, já sombreada pela inclinação da face.
 */
function buildNodeGeometry(node: DemoNode): NodeGeometry {
  const tri: number[] = [];
  const rgb: number[] = [];
  const c = new Color();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const push = (p: Vec3) => tri.push(p.x, p.y, p.z);
  node.faces.forEach((face, fi) => {
    const [a, b, d] = [face[0]!, face[1]!, face[2]!];
    e1.set(b.x - a.x, b.y - a.y, b.z - a.z);
    e2.set(d.x - a.x, d.y - a.y, d.z - a.z);
    const n = e1.cross(e2).normalize();
    const shade = 0.55 + 0.45 * Math.abs(n.dot(SHADE_LIGHT));
    c.set(node.faceColors[fi] ?? '#8e979c').multiplyScalar(shade);
    for (let i = 1; i < face.length - 1; i++) {
      push(face[0]!);
      push(face[i]!);
      push(face[i + 1]!);
      for (let k = 0; k < 3; k++) rgb.push(c.r, c.g, c.b);
    }
  });
  const fill = new BufferGeometry();
  fill.setAttribute('position', new Float32BufferAttribute(tri, 3));
  fill.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  fill.computeVertexNormals();

  // Linhas: cor própria do projeto (guarda-corpo amarelo, perna de aço) ou a cor das arestas da peça.
  const edge = projectEdge(node.faceColors);
  const seg: number[] = [];
  const segRgb: number[] = [];
  node.lines.forEach(([a, b], i) => {
    seg.push(a.x, a.y, a.z, b.x, b.y, b.z);
    const own = node.lineColors[i];
    if (own) c.set(own).lerp(LINE_LIFT, 0.15);
    else c.copy(edge);
    segRgb.push(c.r, c.g, c.b, c.r, c.g, c.b);
  });
  if (tri.length > 0) {
    const edges = new EdgesGeometry(fill, 20);
    const arr = (edges.getAttribute('position') as BufferAttribute).array;
    seg.push(...arr);
    for (let i = 0; i < arr.length / 3; i++) segRgb.push(edge.r, edge.g, edge.b);
    edges.dispose();
  }
  const lines = new BufferGeometry();
  lines.setAttribute('position', new Float32BufferAttribute(seg, 3));
  lines.setAttribute('color', new Float32BufferAttribute(segRgb, 3));
  // `lineDistance` para o tracejado de "não fabricado".
  new LineSegments(lines).computeLineDistances();
  return { fill, lines };
}

function sphereOfPlant(nodes: SceneNode[]): { center: Vec3; radius: number; half?: Vec3 } {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const n of nodes) {
    const b = nodeBounds(n.node);
    min.x = Math.min(min.x, b.min.x); min.y = Math.min(min.y, b.min.y); min.z = Math.min(min.z, b.min.z);
    max.x = Math.max(max.x, b.max.x); max.y = Math.max(max.y, b.max.y); max.z = Math.max(max.z, b.max.z);
  }
  if (!Number.isFinite(min.x)) return { center: { x: PLANT_FLOOR.x, y: 4, z: PLANT_FLOOR.z }, radius: RING_RADIUS };
  return {
    center: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 },
    radius: Math.hypot(max.x - min.x, max.y - min.y, max.z - min.z) / 2,
    half: { x: (max.x - min.x) / 2, y: (max.y - min.y) / 2, z: (max.z - min.z) / 2 },
  };
}

// ---------------------------------------------------------------- nós

/** Hora (relógio do r3f) do primeiro quadro: a materialização conta a partir dela. */
interface Clock {
  t0: number | null;
  reduced: boolean;
}

interface HoloNodeProps {
  sn: SceneNode;
  params: VisualParams;
  index: number;
  count: number;
  clock: Clock;
  register(tag: string, obj: Object3D | null): void;
}

const HoloNode = memo(function HoloNode({ sn, params, index, count, clock, register }: HoloNodeProps) {
  const { node, tag } = sn;
  const geo = useMemo(() => buildNodeGeometry(node), [node]);
  const mats = useMemo(
    () => ({
      fill: createHoloMaterial(false),
      shell: createHoloMaterial(true),
      project: new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
        side: DoubleSide,
      }),
      line: new LineBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }),
      dashed: new LineDashedMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        dashSize: 0.4,
        gapSize: 0.25,
      }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geo.fill.dispose();
      geo.lines.dispose();
      for (const m of Object.values(mats)) m.dispose();
    },
    [geo, mats],
  );

  const paramsRef = useRef(params);
  paramsRef.current = params;
  const color = useMemo(() => new Color(), []);
  const center = useMemo(() => {
    const b = nodeBounds(node);
    return { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
  }, [node]);

  const start = count > 1 ? (index * (INTRO_TOTAL_S - INTRO_NODE_S)) / (count - 1) : 0;

  useFrame(({ clock: c }) => {
    const t = c.elapsedTime;
    if (clock.t0 === null) clock.t0 = t;
    const intro = clock.reduced ? 1 : MathUtils.clamp((t - clock.t0 - start) / INTRO_NODE_S, 0, 1);
    const p = paramsRef.current;
    color.set(p.color);
    const pulse = p.pulse ? 0.8 + 0.2 * Math.sin(t * 2 * Math.PI * 1.2) : 1;

    const f = mats.fill.uniforms;
    f.uColor.value.copy(color);
    f.uFill.value = p.fill * intro;
    f.uPulse.value = p.pulse ? 1 : 0;
    f.uTime.value = t;

    const s = mats.shell.uniforms;
    s.uColor.value.copy(color);
    s.uFill.value = p.fill * 0.35 * intro;
    s.uTime.value = t;

    mats.project.opacity = p.fill * intro;

    for (const m of [mats.line, mats.dashed]) {
      // Linhas aditivas somam e viram branco onde se cruzam: no modo "Projeto" a cor tem de ficar.
      const blending = p.project ? NormalBlending : AdditiveBlending;
      if (m.blending !== blending || m.vertexColors !== p.project) {
        m.blending = blending;
        // No modo "Projeto" cada linha usa a cor do vértice (a cor do material fica branca).
        m.vertexColors = p.project;
        m.needsUpdate = true;
      }
      if (p.project) m.color.set(0xffffff);
      else m.color.copy(color);
      m.opacity = p.edge * intro * pulse;
    }
  });

  const k = 1.03;
  // O galpão (`lowPick`) só reage pelas arestas (pilares e tesouras): piso e mureta não pegam
  // clique nem hover, senão qualquer ponto vazio do galpão o selecionaria.
  const pickRef = (o: Object3D | null) => {
    register(tag, o);
    return () => register(tag, null);
  };
  return (
    <group>
      <mesh
        ref={node.lowPick ? undefined : pickRef}
        geometry={geo.fill}
        material={params.project ? mats.project : mats.fill}
        userData={{ tag }}
        dispose={null}
      />
      {params.glow && !params.project && (
        <mesh
          geometry={geo.fill}
          material={mats.shell}
          scale={k}
          position={[center.x * (1 - k), center.y * (1 - k), center.z * (1 - k)]}
          dispose={null}
        />
      )}
      <lineSegments
        ref={node.lowPick ? pickRef : undefined}
        geometry={geo.lines}
        material={params.dashed ? mats.dashed : mats.line}
        userData={{ tag }}
        dispose={null}
      />
    </group>
  );
});

// ---------------------------------------------------------------- cena de fundo

function circle(radius: number, segments = 128): BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(PLANT_FLOOR.x + Math.cos(a) * radius, 0.02, PLANT_FLOOR.z + Math.sin(a) * radius);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return g;
}

/** Rastro do feixe: um setor fino do anel que esmaece para trás. */
function beamGeometry(): BufferGeometry {
  const N = 14;
  const STEP = 0.035;
  const pos: number[] = [];
  const col: number[] = [];
  const lime = new Color(LIME);
  const at = (a: number, r: number) => [Math.cos(a) * r, 0.03, Math.sin(a) * r];
  for (let i = 0; i < N; i++) {
    const a0 = -i * STEP;
    const a1 = -(i + 1) * STEP;
    const fade0 = 0.8 * (1 - i / N);
    const fade1 = 0.8 * (1 - (i + 1) / N);
    const quad = [
      [at(a0, RING_RADIUS - 0.2), fade0], [at(a0, RING_RADIUS + 0.2), fade0], [at(a1, RING_RADIUS + 0.2), fade1],
      [at(a0, RING_RADIUS - 0.2), fade0], [at(a1, RING_RADIUS + 0.2), fade1], [at(a1, RING_RADIUS - 0.2), fade1],
    ] as const;
    for (const [p, fade] of quad) {
      pos.push(...p);
      col.push(lime.r * fade, lime.g * fade, lime.b * fade);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

function Stage({ reduced }: { reduced: boolean }) {
  const res = useMemo(() => {
    const dashedRing = circle(RING_RADIUS - 1.5);
    new LineLoop(dashedRing).computeLineDistances();
    return {
      ring: circle(RING_RADIUS),
      dashedRing,
      beam: beamGeometry(),
      ringMat: new LineBasicMaterial({ color: LIME, transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false }),
      dashedMat: new LineDashedMaterial({
        color: LIME, transparent: true, opacity: 0.14, dashSize: 0.3, gapSize: 0.9, blending: AdditiveBlending, depthWrite: false,
      }),
      beamMat: new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
    };
  }, []);
  useEffect(
    () => () => {
      for (const r of Object.values(res)) r.dispose();
    },
    [res],
  );
  const beam = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (beam.current && !reduced) beam.current.rotation.y = -(clock.elapsedTime / BEAM_TURN_S) * Math.PI * 2;
  });
  return (
    <group>
      <gridHelper args={[GRID_SIZE, GRID_SIZE / 4, GRID_COLOR, GRID_COLOR]} position={[PLANT_FLOOR.x, 0, PLANT_FLOOR.z]} />
      <lineLoop geometry={res.ring} material={res.ringMat} dispose={null} />
      <lineLoop geometry={res.dashedRing} material={res.dashedMat} dispose={null} />
      <mesh ref={beam} geometry={res.beam} material={res.beamMat} position={[PLANT_FLOOR.x, 0, PLANT_FLOOR.z]} dispose={null} />
    </group>
  );
}

// ---------------------------------------------------------------- câmera

interface CameraRigProps {
  selKey: string;
  /** Qualquer seleção, inclusive de item sem peça no 3D (que não muda `selKey`): sem giro automático. */
  hasSelection: boolean;
  target: { center: Vec3; radius: number; half?: Vec3 };
  /** Deslocamento da imagem para fugir dos painéis: `x` em px para a direita, `lift` em fração da altura para cima. */
  offset: { x: number; lift: number };
  reduced: boolean;
}

function CameraRig({ selKey, hasSelection, target, offset, reduced }: CameraRigProps) {
  const ref = useRef<CameraControlsImpl>(null);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const lastInteraction = useRef(performance.now());
  const first = useRef(true);
  const targetRef = useRef(target);
  targetRef.current = target;

  // Centraliza o 3D no espaço livre entre os painéis do HUD (desktop) ou acima da gaveta (celular).
  useEffect(() => {
    const y = Math.round(size.height * offset.lift);
    if (offset.x === 0 && y === 0) camera.clearViewOffset();
    else camera.setViewOffset(size.width, size.height, -offset.x, y, size.width, size.height);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, offset.x, offset.lift]);

  // Voo só quando a seleção muda: atualizações em tempo real não mexem na câmera.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const t = targetRef.current;
    const { position: p, target: g } = frame(t, FOV, size.width / Math.max(1, size.height));
    void c.setLookAt(p.x, p.y, p.z, g.x, g.y, g.z, !first.current && !reduced);
    first.current = false;
    lastInteraction.current = performance.now();
    // O tamanho e o alvo são lidos no momento do voo, de propósito fora das dependências.
  }, [selKey, reduced]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const bump = () => {
      lastInteraction.current = performance.now();
    };
    c.addEventListener('controlstart', bump);
    c.addEventListener('control', bump);
    return () => {
      c.removeEventListener('controlstart', bump);
      c.removeEventListener('control', bump);
    };
  }, []);

  useFrame((_, delta) => {
    const c = ref.current;
    if (!c) return;
    const idleMs = performance.now() - lastInteraction.current;
    if (!shouldAutoSpin({ hasSelection, reduced, idleMs })) return;
    void c.rotate(SPIN_DEG_PER_S * DEG * Math.min(delta, 0.1), 0, false);
  });

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minPolarAngle={10 * DEG}
      maxPolarAngle={85 * DEG}
      minDistance={12}
      maxDistance={RING_RADIUS * 5}
      smoothTime={0.25}
    />
  );
}

// ---------------------------------------------------------------- clique e hover

/** Tolerância, em pixels, para o clique e o hover acertarem uma aresta do galpão. */
const LINE_PICK_PX = 5;

interface PickerProps {
  meshes: Map<string, Object3D>;
  /** Centro da usina: dá a distância usada para converter a tolerância das arestas em metros. */
  center: Vec3;
  nodes: SceneNode[];
  hoverEnabled: boolean;
  onHover(tag: string | null): void;
  onPick(tag: string | null): void;
}

function Picker({ meshes, center, nodes, hoverEnabled, onHover, onPick }: PickerProps) {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const latest = useRef({ nodes, hoverEnabled, onHover, onPick, camera, center });
  latest.current = { nodes, hoverEnabled, onHover, onPick, camera, center };

  useEffect(() => {
    const el = gl.domElement;
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    let down: { x: number; y: number; id: number } | null = null;
    let hovered: string | null = null;
    let raf = 0;
    let lastMove: PointerEvent | null = null;

    const hitsAt = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const cam = latest.current.camera;
      raycaster.setFromCamera(ndc, cam);
      const { center: o } = latest.current;
      const dist = cam.position.distanceTo(new Vector3(o.x, o.y, o.z));
      const fov = (cam as PerspectiveCamera).fov ?? FOV;
      raycaster.params.Line = { threshold: (LINE_PICK_PX * 2 * dist * Math.tan((fov * Math.PI) / 360)) / r.height };
      return raycaster
        .intersectObjects([...meshes.values()], false)
        .map((h) => ({ tag: (h.object.userData as { tag: string }).tag, distance: h.distance }));
    };
    const hit = (e: PointerEvent): string | null => pickTarget(hitsAt(e), latest.current.nodes);
    const setHover = (tag: string | null) => {
      if (tag === hovered) return;
      hovered = tag;
      el.style.cursor = tag ? 'pointer' : '';
      latest.current.onHover(tag);
    };

    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d || d.id !== e.pointerId || e.button !== 0) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= CLICK_SLOP_PX) return;
      // Peça cinza (só contexto) não faz nada: a seleção atual fica.
      const target = clickTarget(hitsAt(e), latest.current.nodes);
      if (target !== CONTEXT_HIT) latest.current.onPick(target);
    };
    const onMove = (e: PointerEvent) => {
      if (!latest.current.hoverEnabled || e.pointerType === 'touch') return;
      if (e.buttons !== 0) return;
      lastMove = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (lastMove) setHover(hit(lastMove));
      });
    };
    const onLeave = () => {
      lastMove = null;
      setHover(null);
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }, [gl, meshes]);

  return null;
}

// ---------------------------------------------------------------- rótulos

interface LabelView {
  key: string;
  dataKey: string;
  anchor: Vec3;
  title: string;
  value: string;
  tone: 'zone' | 'item' | 'selected' | 'hover';
  color: string;
}

const HTML_STYLE = { pointerEvents: 'none' } as const;
/** Espaço mínimo entre rótulos empilhados (px). */
const LABEL_GAP_PX = 4;

/**
 * Rótulos não se sobrepõem: os de zona na visão geral e os de item no foco de um setor (peças da
 * mesma linha têm quase a mesma âncora). A cada quadro, projeta a âncora de cada rótulo, calcula o
 * deslocamento com `spreadLabels` e o aplica pela variável `--dy` (o CSS só a usa nos tons `zone`
 * e `item`; o selecionado e o do hover ficam exatamente na âncora).
 */
function LabelDeclutter({ labels, layer }: { labels: LabelView[]; layer: RefObject<HTMLDivElement | null> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const v = useMemo(() => new Vector3(), []);
  const sizes = useMemo(() => new WeakMap<HTMLElement, { text: string; w: number; h: number }>(), []);
  useFrame(() => {
    const root = layer.current;
    if (!root) return;
    const els = new Map<string, HTMLElement>();
    const dy = spreadLabels(
      labels,
      (l) => {
        const el = root.querySelector<HTMLElement>(`[data-tone="${l.tone}"][data-holo-label="${CSS.escape(l.dataKey)}"]`);
        if (!el) return null;
        const text = el.textContent ?? '';
        let m = sizes.get(el);
        if (!m || m.text !== text || m.w === 0) {
          m = { text, w: el.offsetWidth, h: el.offsetHeight };
          sizes.set(el, m);
        }
        v.set(l.anchor.x, l.anchor.y, l.anchor.z).project(camera);
        if (v.z > 1) return null;
        els.set(l.key, el);
        const cx = ((v.x + 1) / 2) * size.width;
        const cy = ((1 - v.y) / 2) * size.height;
        return { x: cx - m.w / 2, y: cy - m.h / 2, w: m.w, h: m.h };
      },
      LABEL_GAP_PX,
    );
    for (const [key, el] of els) {
      const value = `${Math.round(dy.get(key) ?? 0)}px`;
      if (el.style.getPropertyValue('--dy') !== value) el.style.setProperty('--dy', value);
    }
  });
  return null;
}

/**
 * Um `Html` por rótulo possível (zonas, itens e o do hover), sempre montado: o conteúdo aparece e
 * some, mas o `Html` não é desmontado a cada troca de seleção (ele cria e desmonta uma raiz React
 * própria, o que no meio de uma renderização o React reclama no console). Pelo mesmo motivo os
 * rótulos vão para uma camada nossa (`portal`), que existe desde o primeiro quadro: sem ela o `Html`
 * troca de pai quando o r3f liga os eventos e recria a raiz.
 */
function Labels({
  slots,
  labels,
  layer,
}: {
  slots: { key: string; anchor: Vec3 }[];
  labels: LabelView[];
  layer: RefObject<HTMLDivElement | null>;
}) {
  const byKey = new Map(labels.map((l) => [l.key, l]));
  return (
    <>
      {slots.map((slot) => {
        const l = byKey.get(slot.key);
        const anchor = l?.anchor ?? slot.anchor;
        return (
          <Html
            key={slot.key}
            position={[anchor.x, anchor.y, anchor.z]}
            center
            zIndexRange={[1, 0]}
            style={HTML_STYLE}
            portal={layer as RefObject<HTMLElement>}
          >
            {l && (
              <div
                className={styles.label}
                data-tone={l.tone}
                {...(l.tone === 'hover' ? { 'data-holo-hover': l.dataKey } : { 'data-holo-label': l.dataKey })}
                style={{ ['--c' as string]: l.color }}
              >
                <span>{l.title}</span>
                <b>{l.value}</b>
              </div>
            )}
          </Html>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- canvas

function zoneColor(paint: PaintMode, index: number): string {
  return paint === 'zona' ? ZONE_PALETTE[((index % ZONE_PALETTE.length) + ZONE_PALETTE.length) % ZONE_PALETTE.length]! : LIME;
}

/** Holograma em Three.js (§6.1): o único arquivo com WebGL. */
export function HoloCanvas({ scene, paint, selected, hoveredTag, onHover, onPick, active, mobile, onContextLost }: HoloCanvasProps) {
  const [reduced] = useState(reducedMotion);
  const clock = useMemo<Clock>(() => ({ t0: null, reduced }), [reduced]);
  const meshes = useMemo(() => new Map<string, Object3D>(), []);
  const register = useMemo(
    () => (tag: string, mesh: Object3D | null) => {
      if (mesh) meshes.set(tag, mesh);
      else meshes.delete(tag);
    },
    [meshes],
  );

  const labelLayer = useRef<HTMLDivElement>(null);
  const onContextLostRef = useRef(onContextLost);
  onContextLostRef.current = onContextLost;
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!canvasEl) return;
    const lost = () => onContextLostRef.current();
    canvasEl.addEventListener('webglcontextlost', lost);
    return () => canvasEl.removeEventListener('webglcontextlost', lost);
  }, [canvasEl]);

  const selZone = selected?.kind === 'zone' ? scene.zones.find((z) => z.code === selected.key) : undefined;
  const selNode =
    selected?.kind === 'item' ? scene.nodes.find((n) => n.tag === selected.key && n.itemId !== null) : undefined;

  const isDimmed = (n: SceneNode): boolean => {
    if (selNode) return n.tag !== selNode.tag;
    if (selZone) return n.zoneId !== selZone.id;
    return false;
  };

  const plant = useMemo(() => sphereOfPlant(scene.nodes), [scene.nodes]);
  const target = selNode ?? selZone ?? plant;
  const selKey = selNode ? `item:${selNode.tag}` : selZone ? `zone:${selZone.code}` : '';

  const nodeColor = new Map<string, string>();
  const nodes = scene.nodes.map((n, index) => {
    const params = visualParams(n.visual, paint, n.zoneIndex, {
      hovered: !mobile && hoveredTag === n.tag && n.visual !== 'context',
      dimmed: isDimmed(n),
    });
    nodeColor.set(n.tag, params.color);
    return { n, index, params: n.lowPick ? { ...params, fill: params.fill * BACKDROP_FILL_SCALE } : params };
  });

  const labels: LabelView[] = labelsFor(
    { selectedItemTag: selNode?.tag ?? null, selectedZoneCode: selZone?.code ?? null, mobile },
    scene,
  ).map((l) => {
    const [kind, dataKey] = [l.key.slice(0, l.key.indexOf(':')), l.key.slice(l.key.indexOf(':') + 1)];
    const zone = kind === 'zone' ? scene.zones.find((z) => z.code === dataKey) : undefined;
    return {
      ...l,
      dataKey,
      color: zone ? zoneColor(paint, zone.index) : (nodeColor.get(dataKey) ?? LIME),
    };
  });
  const hovered = !mobile && hoveredTag ? scene.nodes.find((n) => n.tag === hoveredTag && n.itemId !== null) : undefined;
  if (hovered && !labels.some((l) => l.dataKey === hovered.tag)) {
    labels.push({
      key: 'hover',
      dataKey: hovered.tag,
      anchor: hovered.anchor,
      title: `${hovered.name} · `,
      value: fmtPct(hovered.percent),
      tone: 'hover',
      color: nodeColor.get(hovered.tag) ?? LIME,
    });
  }

  const zoneSlots = useMemo(
    () => scene.zones.map((z) => ({ key: `zone:${z.code}`, anchor: z.anchor })),
    [scene.zones],
  );
  const slots = useMemo(
    () => [
      ...zoneSlots,
      ...scene.nodes.filter((n) => n.itemId !== null).map((n) => ({ key: `item:${n.tag}`, anchor: n.anchor })),
      { key: 'hover', anchor: { x: 0, y: 0, z: 0 } },
    ],
    [zoneSlots, scene.nodes],
  );

  const offset = mobile
    ? { x: 0, lift: selected ? SHEET_LIFT : 0 }
    : { x: (HUD_LEFT_PX - (selected ? HUD_DETAIL_PX : 0)) / 2, lift: 0 };

  return (
    <div className={styles.root}>
      <Canvas
        frameloop={active ? 'always' : 'never'}
        dpr={[1, 1.5]}
        gl={{ alpha: true, antialias: true }}
        camera={{ fov: FOV, near: 0.5, far: 1000, position: [60, 40, 70] }}
        onCreated={({ gl }) => {
          gl.setClearColor(0x000000, 0);
          gl.domElement.dataset.testid = 'holo-canvas';
          setCanvasEl(gl.domElement);
        }}
      >
        <Stage reduced={reduced} />
        {nodes.map(({ n, index, params }) => (
          <HoloNode
            key={n.tag}
            sn={n}
            params={params}
            index={index}
            count={nodes.length}
            clock={clock}
            register={register}
          />
        ))}
        <Labels slots={slots} labels={labels} layer={labelLayer} />
        <LabelDeclutter labels={labels} layer={labelLayer} />
        <CameraRig selKey={selKey} hasSelection={selected !== null} target={target} offset={offset} reduced={reduced} />
        <Picker meshes={meshes} center={plant.center} nodes={scene.nodes} hoverEnabled={!mobile} onHover={onHover} onPick={onPick} />
      </Canvas>
      <div className={styles.film} aria-hidden="true" />
      <div ref={labelLayer} className={styles.labels} />
    </div>
  );
}

export default HoloCanvas;
