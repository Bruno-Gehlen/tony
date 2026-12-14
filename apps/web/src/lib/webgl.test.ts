import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('hasWebGL2', () => {
  it('libera o contexto de teste (WEBGL_lose_context) depois de testar', async () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn((name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension } as never);
    const { hasWebGL2 } = await import('./webgl');
    expect(hasWebGL2()).toBe(true);
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledTimes(1);
    // O resultado fica guardado: não abre outro contexto.
    expect(hasWebGL2()).toBe(true);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('sem contexto devolve false', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { hasWebGL2 } = await import('./webgl');
    expect(hasWebGL2()).toBe(false);
  });
});
