import styles from './ui.module.css';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface ToastInput {
  text: string;
  action?: { label: string; run(): void };
  tone?: 'ok' | 'error';
  durationMs?: number;
}

interface ToastApi {
  show(t: ToastInput): void;
}

interface Active extends ToastInput {
  key: number;
}

const DEFAULT_MS = 10_000;
const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Active | null>(null);
  const counter = useRef(0);

  const show = useCallback((t: ToastInput) => {
    counter.current += 1;
    setActive({ ...t, key: counter.current });
  }, []);

  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => setActive(null), active.durationMs ?? DEFAULT_MS);
    return () => clearTimeout(id);
  }, [active]);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" role="status" className={styles.toastHost}>
        {active && (
          <div className={styles.toast} data-tone={active.tone ?? 'ok'}>
            <span>{active.text}</span>
            {active.action && (
              <button
                type="button"
                onClick={() => {
                  active.action!.run();
                  setActive(null);
                }}
              >
                {active.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast fora do ToastProvider');
  return ctx;
}

/** Para código que roda também sem o provedor (ex.: testes de hooks). */
export function useOptionalToast(): ToastApi | null {
  return useContext(Ctx);
}
