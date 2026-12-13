let cached: boolean | null = null;

/** O navegador consegue abrir um contexto WebGL 2? Testa uma vez e guarda o resultado. */
export function hasWebGL2(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    cached = canvas.getContext('webgl2') !== null;
  } catch {
    cached = false;
  }
  return cached;
}
