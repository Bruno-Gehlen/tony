import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from 'three';

/**
 * Material do holograma (§6.1, §6.6): mistura aditiva, sem escrita de profundidade, borda por
 * fresnel e linhas de varredura horizontais finas que descem devagar.
 *
 * Uniforms: `uColor` (cor do modo de pintura), `uFill` (0–1, preenchimento), `uPulse` (0/1:
 * "em montagem" oscila o preenchimento entre 60% e 100% a 1,2 Hz), `uGlow` (0/1: casca de
 * "testado e pronto", fresnel mais forte) e `uTime` (segundos).
 */
const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vY;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vY = world.y;
    vec4 mv = viewMatrix * world;
    vView = -mv.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uFill;
  uniform float uPulse;
  uniform float uGlow;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vY;
  void main() {
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    float fresnel = pow(1.0 - facing, mix(2.4, 1.4, uGlow));
    // Pulso: de 60% a 100% do preenchimento, 1,2 vezes por segundo.
    float pulse = mix(1.0, 0.8 + 0.2 * sin(uTime * 7.5398), uPulse);
    // Varredura: faixas finas a cada ~0,18 m descendo 0,25 m/s.
    float scan = 0.82 + 0.18 * step(0.82, fract(vY * 5.5 + uTime * 1.4));
    float body = uFill * pulse * scan;
    float rim = fresnel * mix(0.35, 1.2, uGlow) * max(uFill, 0.15) * pulse;
    float a = clamp(body * 0.55 + rim, 0.0, 1.0);
    gl_FragColor = vec4(uColor, a);
  }
`;

export type HoloMaterial = ShaderMaterial & {
  uniforms: {
    uColor: { value: Color };
    uFill: { value: number };
    uPulse: { value: number };
    uGlow: { value: number };
    uTime: { value: number };
  };
};

export function createHoloMaterial(glow = false): HoloMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uColor: { value: new Color('#c4ec54') },
      uFill: { value: 0 },
      uPulse: { value: 0 },
      uGlow: { value: glow ? 1 : 0 },
      uTime: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }) as HoloMaterial;
}
