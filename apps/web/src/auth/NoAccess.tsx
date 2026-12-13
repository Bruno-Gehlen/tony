import { Link } from 'react-router';
import styles from './auth.module.css';

export function NoAccess() {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <p>Você não tem acesso a esta área.</p>
        <Link to="/">Voltar ao início</Link>
      </div>
    </main>
  );
}
