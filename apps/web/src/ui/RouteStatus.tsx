import { Link } from 'react-router';
import styles from '../auth/auth.module.css';

function Message({ text }: { text: string }) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <p>{text}</p>
        <Link to="/">Voltar ao início</Link>
      </div>
    </main>
  );
}

/** Erro inesperado ao montar uma tela (errorElement da rota raiz). */
export function RootError() {
  return <Message text="Algo deu errado." />;
}

export function NotFoundPage() {
  return <Message text="Página não encontrada." />;
}
