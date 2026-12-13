import styles from './ui.module.css';

/** A atualização falhou, mas o que já foi carregado continua na tela. */
export function StaleNotice() {
  return (
    <p role="status" className={styles.staleNotice}>
      Sem conexão — dados podem estar desatualizados
    </p>
  );
}
