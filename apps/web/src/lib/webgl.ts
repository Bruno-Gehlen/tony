let cached: boolean | null = null;

/** O navegador consegue abrir um contexto WebGL 2? Testa uma vez e guarda o resultado. */
export function hasWebGL2(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    cached = gl !== null;
    // O navegador limita os contextos WebGL abertos: o de teste é liberado logo.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}
