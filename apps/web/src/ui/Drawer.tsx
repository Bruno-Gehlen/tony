import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import styles from './ui.module.css';

interface Props {
  label: string;
  onClose(): void;
  children: ReactNode;
}

/** Painel lateral (~480 px); no celular ocupa a tela inteira. Esc fecha. */
export function Drawer({ label, onClose, children }: Props) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    // Esc dentro de um diálogo aberto sobre a gaveta fecha só o diálogo.
    if ((e.target as Element).closest('[aria-modal="true"]')) return;
    onClose();
  };

  return (
    <aside ref={ref} role="dialog" aria-label={label} tabIndex={-1} className={styles.drawer} onKeyDown={onKeyDown}>
      {children}
    </aside>
  );
}
