import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { reloadPage } from '../../lib/reload';
import { hasWebGL2 } from '../../lib/webgl';
import { Button } from '../../ui/Button';
import { loadChunk } from './chunk-error';
import { DataView } from '../data/DataView';
import { HoloErrorBoundary, type HoloFailure } from './HoloErrorBoundary';
import { ModeSwitchSlot } from '../mode-slot';
import { useClientProject } from '../use-client-project';
import { useTrackingUrl, type TrackingMode } from './use-tracking-url';
import styles from '../client.module.css';

// Three.js e o HUD só chegam quando o holograma é mostrado pela primeira vez.
const HologramView = lazy(loadChunk(() => import('../hologram/HologramView')));

const NO_WEBGL = 'Seu navegador não conseguiu abrir o holograma. Mostrando os dados.';
const NO_MODEL = 'O modelo 3D desta usina ainda não está disponível.';
const NO_CHUNK = 'Não foi possível carregar o holograma.';
/** Duração da transição entre os modos (o CSS usa o mesmo valor). */
const TRANSITION_MS = 300;

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Tecla com o foco num campo de texto ou num `select` pertence ao campo. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(target.type);
  }
  return false;
}

/** Aba Acompanhamento: escolhe entre Holograma e Dados; a chave fica na barra superior. */
export function TrackingPage() {
  const { projectId, overview } = useClientProject();
  const data = overview.data!;
  const url = useTrackingUrl();

  // Contexto WebGL perdido durante o uso (ou o holograma quebrou ao desenhar): mesma saída de quando
  // não há WebGL. Se só o download do pedaço falhou (rede), o aviso é outro e dá para tentar de novo.
  const [failure, setFailure] = useState<'webgl' | 'chunk' | null>(null);
  const onContextLost = useCallback(() => setFailure('webgl'), []);
  const onHoloError = useCallback((kind: HoloFailure) => setFailure(kind === 'chunk' ? 'chunk' : 'webgl'), []);
  const onChunkError = useCallback(() => setFailure('chunk'), []);

  const unavailable =
    failure === 'webgl' || !hasWebGL2()
      ? NO_WEBGL
      : failure === 'chunk'
        ? NO_CHUNK
        : data.project.showDemoModel === false
          ? NO_MODEL
          : null;
  const mode: TrackingMode = unavailable ? 'dados' : url.mode;
  const { setMode } = url;

  // O holograma fica montado depois da primeira vez, para a câmera não reiniciar.
  const [holoMounted, setHoloMounted] = useState(mode === 'holo');
  if (mode === 'holo' && !holoMounted) setHoloMounted(true);

  // Ao sair do holograma, ele esmaece antes de ser escondido.
  const [leaving, setLeaving] = useState(false);
  const [prevMode, setPrevMode] = useState(mode);
  if (prevMode !== mode) {
    setPrevMode(mode);
    setLeaving(mode === 'dados' && holoMounted);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(false), reducedMotion() ? 0 : TRANSITION_MS);
    return () => window.clearTimeout(t);
  }, [leaving]);

  useEffect(() => {
    if (unavailable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'd' && e.key !== 'D') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented || isEditable(e.target)) return;
      // Com um diálogo, gaveta ou visualizador de fotos aberto, a tecla não troca o modo por baixo dele.
      if (document.querySelector('[role="dialog"]')) return;
      setMode(mode === 'holo' ? 'dados' : 'holo');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [unavailable, mode, setMode]);

  const holoClass = [styles.holoStage, mode !== 'holo' && styles.holoLeaving].filter(Boolean).join(' ');

  return (
    <div className={styles.tracking}>
      <ModeSwitchSlot>
        <div role="group" aria-label="Modo de visualização" className={styles.modeSwitch}>
          <button
            type="button"
            aria-pressed={mode === 'holo'}
            disabled={unavailable !== null}
            title={unavailable ?? undefined}
            onClick={() => setMode('holo')}
          >
            Holograma
          </button>
          <button type="button" aria-pressed={mode === 'dados'} onClick={() => setMode('dados')}>
            Dados
          </button>
        </div>
      </ModeSwitchSlot>
      {unavailable === NO_CHUNK ? (
        <div role="status" className={`${styles.notice} ${styles.noticeRow}`}>
          <span>{NO_CHUNK}</span>
          <Button variant="ghost" onClick={reloadPage}>
            Tentar de novo
          </Button>
        </div>
      ) : (
        unavailable && (
          <p role="status" className={styles.notice}>
            {unavailable}
          </p>
        )
      )}
      {holoMounted && !unavailable && (
        <div className={holoClass} hidden={mode !== 'holo' && !leaving}>
          <section aria-label="Holograma" data-active={mode === 'holo'}>
            <HoloErrorBoundary onError={onHoloError}>
              <Suspense fallback={<p role="status">Carregando o holograma…</p>}>
                <HologramView
                  projectId={projectId}
                  overview={data}
                  active={mode === 'holo'}
                  tracking={url}
                  onContextLost={onContextLost}
                  onChunkError={onChunkError}
                />
              </Suspense>
            </HoloErrorBoundary>
          </section>
        </div>
      )}
      {mode === 'dados' && (
        <div className={styles.dataEnter}>
          <DataView hologramAvailable={unavailable === null} tracking={url} />
        </div>
      )}
    </div>
  );
}
