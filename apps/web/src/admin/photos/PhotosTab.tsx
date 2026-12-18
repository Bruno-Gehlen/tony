import { PhotosSection } from '../items/drawer/PhotosSection';
import { useProjectContext } from '../projects/ProjectLayout';
import records from '../records.module.css';
import styles from '../admin.module.css';

/** Fotos do projeto como um todo, sem peça; a lista mostra todas as fotos do projeto. */
export function PhotosTab() {
  const { project } = useProjectContext();
  return (
    <section aria-label="Fotos do projeto">
      <div className={records.head}>
        <h2>Fotos</h2>
      </div>
      <p className={styles.muted}>
        Fotos gerais da obra ou da fábrica, sem ligar a uma peça. O cliente vê na aba Fotos e em "Últimas atualizações".
        Para ligar a foto a uma peça, envie pela ficha da peça em "Itens e progresso".
      </p>
      <PhotosSection projectId={project.id} />
    </section>
  );
}
