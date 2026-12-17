import type { PaintMode } from '../../tracking/use-tracking-url';
import styles from '../hud.module.css';

const OPTIONS: { value: PaintMode; label: string }[] = [
  { value: 'projeto', label: 'Projeto' },
  { value: 'holo', label: 'Holograma' },
  { value: 'status', label: 'Status' },
  { value: 'zona', label: 'Zona' },
];

interface Props {
  paint: PaintMode;
  onPaint(p: PaintMode): void;
  onReset(): void;
}

/** Baixo-centro do HUD: "Pintar por" e "⟲ Visão geral" (limpa a seleção). */
export function PaintControls({ paint, onPaint, onReset }: Props) {
  return (
    <div className={`${styles.hud} ${styles.bc}`}>
      <span className={styles.label} id="hud-paint">
        Pintar por
      </span>
      <div role="group" aria-labelledby="hud-paint" className={styles.seg}>
        {OPTIONS.map((o) => (
          <button key={o.value} type="button" aria-pressed={paint === o.value} onClick={() => onPaint(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <button type="button" className={styles.btn} onClick={onReset}>
        ⟲ Visão geral
      </button>
    </div>
  );
}
