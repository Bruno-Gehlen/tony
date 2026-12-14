import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** O elemento da barra superior reservado à chave Holograma | Dados (`#client-mode-slot`). */
export const ModeSlotContext = createContext<HTMLElement | null>(null);

/**
 * Coloca `children` no espaço da barra superior reservado à chave Holograma | Dados.
 * Renderiza nada enquanto o espaço não existe (primeiro commit) ou fora do `ClientLayout`.
 */
export function ModeSwitchSlot({ children }: { children: ReactNode }) {
  const slot = useContext(ModeSlotContext);
  return slot ? createPortal(children, slot) : null;
}
