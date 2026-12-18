import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEMO_PLANT } from '@tony/demo-model';
import type { OverviewResponse } from '@tony/shared';
import { useIsMobile } from '../../lib/use-media';
import { ItemDetailPanel } from '../detail/ItemDetailPanel';
import { ZoneDetailPanel } from '../detail/ZoneDetailPanel';
import { loadChunk } from '../tracking/chunk-error';
import { HoloErrorBoundary } from '../tracking/HoloErrorBoundary';
import type { TrackingUrl } from '../tracking/use-tracking-url';
import type { HoloSelection } from './HoloCanvas';
import { FeedPanel } from './panels/FeedPanel';
import { Legend } from './panels/Legend';
import { PaintControls } from './panels/PaintControls';
import { SummaryPanel } from './panels/SummaryPanel';
import { buildScene } from './scene-model';
import styles from './hud.module.css';

// O único pedaço com WebGL (Three.js) chega sob demanda.
const HoloCanvas = lazy(loadChunk(() => import('./HoloCanvas')));

export interface HologramViewProps {
  projectId: string;
  overview: OverviewResponse;
  /** `false` enquanto o modo Dados está na tela: o holograma para de renderizar. */
  active: boolean;
  /** Estado da URL, a mesma instância da `TrackingPage` (um só padrão de modo para a tela). */
  tracking: TrackingUrl;
  /** O contexto WebGL foi perdido: a `TrackingPage` volta para o modo Dados com o aviso. */
  onContextLost(): void;
  /** O download do canvas 3D falhou (rede): a `TrackingPage` mostra o aviso com "Tentar de novo". */
  onChunkError(): void;
}

/** Tecla com o foco num campo de texto pertence ao campo. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(target.type))
  );
}

/**
 * Celular: gaveta inferior com o detalhe. Ao abrir recebe o foco (o leitor de tela vai até ela) e,
 * ao fechar, devolve o foco a quem o tinha. Trocar de zona para item mantém a gaveta e refaz o foco.
 */
function DetailSheet({ label, onClose, children }: { label: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  useEffect(() => {
    ref.current?.focus();
  }, [label]);
  return (
    <section ref={ref} role="dialog" aria-label={label} tabIndex={-1} className={styles.sheet}>
      <div className={styles.sheetBar}>
        <span className={styles.handle} aria-hidden="true" />
        <button type="button" className={styles.sheetClose} aria-label="Fechar gaveta" onClick={onClose}>
          Fechar
        </button>
      </div>
      <div className={styles.sheetBody}>{children}</div>
    </section>
  );
}

/** Modo Holograma (§6.1): o canvas por baixo e os painéis do HUD por cima. */
export function HologramView({ projectId, overview, active, tracking, onContextLost, onChunkError }: HologramViewProps) {
  const { itemTag, zoneCode, paint, selectItem, selectZone, setPaint } = tracking;
  const mobile = useIsMobile();
  const scene = useMemo(() => buildScene(DEMO_PLANT, overview), [overview]);
  const withoutNode = useMemo(() => new Set(scene.itemsWithoutNode), [scene]);
  const [hoveredTag, setHoveredTag] = useState<string | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);

  const item = itemTag ? overview.items.find((i) => i.tag === itemTag) : undefined;
  const zone = !itemTag && zoneCode ? overview.zones.find((z) => z.code === zoneCode) : undefined;
  const selected: HoloSelection | null = item
    ? { kind: 'item', key: item.tag }
    : zone
      ? { kind: 'zone', key: zone.code }
      : null;

  // Item ou zona da URL que não existe (endereço velho, ou excluído enquanto selecionado): sai da URL.
  const unknownItem = itemTag !== null && !item;
  const unknownZone = !itemTag && zoneCode !== null && !zone;
  useEffect(() => {
    if (unknownItem) selectItem(null);
    else if (unknownZone) selectZone(null);
  }, [unknownItem, unknownZone, selectItem, selectZone]);

  const clearSelection = useCallback(() => {
    if (itemTag) selectItem(null);
    else if (zoneCode) selectZone(null);
  }, [itemTag, zoneCode, selectItem, selectZone]);

  const hasSelection = itemTag !== null || zoneCode !== null;
  useEffect(() => {
    if (!active || !hasSelection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isEditable(e.target)) return;
      if (e.target instanceof Element && e.target.closest('[aria-modal="true"]')) return;
      clearSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, hasSelection, clearSelection]);

  const onPick = useCallback(
    (tag: string | null) => {
      if (tag === null) clearSelection();
      else if (overview.items.some((i) => i.tag === tag)) selectItem(tag);
    },
    [clearSelection, overview.items, selectItem],
  );

  const onSelectZone = (code: string) => {
    setSummaryOpen(false);
    selectZone(code);
  };
  const onSelectItem = (tag: string) => selectItem(tag);

  const summary = (
    <SummaryPanel overview={overview} paint={paint} selectedZone={zone?.code ?? null} onSelectZone={onSelectZone} />
  );

  let detail: { label: string; body: ReactNode } | null = null;
  // Escondido (modo Dados), o HUD não mostra nem busca o detalhe.
  if (active && item) {
    detail = {
      label: 'Detalhe do item',
      body: (
        <ItemDetailPanel
          key={item.id}
          projectId={projectId}
          itemId={item.id}
          onClose={() => selectItem(null)}
          onShowInData={() => selectItem(item.tag, { mode: 'dados' })}
          withoutNode={withoutNode.has(item.id)}
        />
      ),
    };
  } else if (active && zone) {
    detail = {
      label: 'Detalhe da zona',
      body: (
        <ZoneDetailPanel
          zone={zone}
          items={overview.items.filter((i) => i.zoneId === zone.id).sort((a, b) => a.position - b.position)}
          withoutNode={withoutNode}
          onSelectItem={onSelectItem}
          onClose={() => selectZone(null)}
        />
      ),
    };
  }

  const rootClass = [styles.holo, mobile && styles.mobile, detail && styles.hasDetail, paint === 'zona' && styles.paintZona].filter(Boolean).join(' ');

  return (
    <div className={rootClass}>
      <div className={styles.canvas}>
        <HoloErrorBoundary onError={(kind) => (kind === 'chunk' ? onChunkError() : onContextLost())}>
          <Suspense fallback={null}>
            <HoloCanvas
              scene={scene}
              paint={paint}
              selected={selected}
              hoveredTag={hoveredTag}
              onHover={setHoveredTag}
              onPick={onPick}
              active={active}
              mobile={mobile}
              onContextLost={onContextLost}
            />
          </Suspense>
        </HoloErrorBoundary>
      </div>

      {mobile ? (
        <>
          <button
            type="button"
            className={styles.zonesToggle}
            aria-expanded={summaryOpen}
            onClick={() => setSummaryOpen((o) => !o)}
          >
            Zonas
          </button>
          {summaryOpen && summary}
        </>
      ) : (
        summary
      )}
      {!mobile && !detail && <FeedPanel entries={overview.feed} />}
      {!mobile && <Legend paint={paint} zones={overview.zones} />}
      <PaintControls paint={paint} onPaint={setPaint} onReset={clearSelection} />
      <p className={styles.note}>Modelo ilustrativo</p>

      {detail &&
        (mobile ? (
          <DetailSheet label={detail.label} onClose={clearSelection}>
            {detail.body}
          </DetailSheet>
        ) : (
          <section aria-label={detail.label} className={`${styles.hud} ${styles.detail}`}>
            {detail.body}
          </section>
        ))}
    </div>
  );
}

export default HologramView;
