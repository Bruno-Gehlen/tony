import styles from './admin.module.css';

export function Placeholder({ title, text }: { title: string; text: string }) {
  return (
    <section className={styles.placeholder}>
      <h2>{title}</h2>
      <p>{text}</p>
    </section>
  );
}

export const PHASE_2_TEXT = 'Chega na Fase 2, quando os arquivos CAD estiverem disponíveis.';
export const PHASE_3_TEXT = 'Chega na Fase 3.';
