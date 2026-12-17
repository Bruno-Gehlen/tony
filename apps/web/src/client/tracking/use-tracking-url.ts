import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useIsMobile } from '../../lib/use-media';

export type TrackingMode = 'holo' | 'dados';
export type PaintMode = 'holo' | 'status' | 'zona' | 'projeto';

export interface TrackingUrl {
  mode: TrackingMode;
  itemTag: string | null;
  zoneCode: string | null;
  paint: PaintMode;
  setMode(m: TrackingMode): void;
  selectItem(tag: string | null, opts?: { mode?: TrackingMode }): void;
  selectZone(code: string | null): void;
  setPaint(p: PaintMode): void;
}

/**
 * Estado do Acompanhamento na URL: `modo` (`dados`; ausente = holograma), `item`, `zona` e
 * `pintar` (`holo`, `status`, `zona`; ausente = cores do projeto). Seleção usa `replace`; troca de modo, `push`.
 *
 * No celular, sem `modo` na URL o padrão é Dados; ao escolher o Holograma ali, a URL leva
 * `modo=holo` para que recarregar e voltar mostrem o mesmo modo.
 */
export function useTrackingUrl(): TrackingUrl {
  const [params, setParams] = useSearchParams();
  const isMobile = useIsMobile();
  // O padrão do celular vale para a abertura da tela; girar ou redimensionar não troca o modo.
  const [defaultMode] = useState<TrackingMode>(isMobile ? 'dados' : 'holo');

  const modo = params.get('modo');
  const mode: TrackingMode = modo === 'dados' ? 'dados' : modo === 'holo' ? 'holo' : defaultMode;
  const itemTag = params.get('item') || null;
  const zoneCode = params.get('zona') || null;
  const pintar = params.get('pintar');
  const paint: PaintMode = pintar === 'holo' || pintar === 'status' || pintar === 'zona' ? pintar : 'projeto';

  const update = useCallback(
    (edit: (p: URLSearchParams) => void, nextMode?: TrackingMode) => {
      const next = new URLSearchParams(params);
      edit(next);
      if (nextMode) {
        if (nextMode === defaultMode) next.delete('modo');
        else next.set('modo', nextMode);
      }
      const modeChanged = nextMode !== undefined && nextMode !== mode;
      void setParams(next, { replace: !modeChanged });
    },
    [params, setParams, defaultMode, mode],
  );

  const setMode = useCallback(
    (m: TrackingMode) => {
      if (m !== mode) update(() => {}, m);
    },
    [mode, update],
  );

  const selectItem = useCallback(
    (tag: string | null, opts?: { mode?: TrackingMode }) =>
      update((p) => {
        if (tag) {
          p.set('item', tag);
          p.delete('zona');
        } else p.delete('item');
      }, opts?.mode),
    [update],
  );

  const selectZone = useCallback(
    (code: string | null) =>
      update((p) => {
        if (code) {
          p.set('zona', code);
          p.delete('item');
        } else p.delete('zona');
      }),
    [update],
  );

  const setPaint = useCallback(
    (p: PaintMode) =>
      update((next) => {
        if (p === 'projeto') next.delete('pintar');
        else next.set('pintar', p);
      }),
    [update],
  );

  return { mode, itemTag, zoneCode, paint, setMode, selectItem, selectZone, setPaint };
}
