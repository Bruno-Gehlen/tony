import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEMO_PLANT } from '@tony/demo-model';
import type { CurveResponse, OverviewItem } from '@tony/shared';
import { api } from '../../lib/api';
import { qk } from '../../lib/query-keys';
import { Drawer } from '../../ui/Drawer';
import { FieldSchedule } from '../charts/FieldSchedule';
import { SCurve } from '../charts/SCurve';
import { StageFunnel } from '../charts/StageFunnel';
import { ZoneGauges } from '../charts/ZoneGauges';
import { ItemDetailPanel } from '../detail/ItemDetailPanel';
import type { TrackingUrl } from '../tracking/use-tracking-url';
import { useClientProject } from '../use-client-project';
import { DataHeader } from './DataHeader';
import { FeedDialog } from './FeedDialog';
import { FeedList } from './FeedList';
import { ItemsTable } from './ItemsTable';
import { Kpis } from './Kpis';
import { Milestones } from './Milestones';
import { Pendings } from './Pendings';
import styles from '../client.module.css';

interface Props {
  /** Holograma disponível (WebGL 2 e modelo liberado): decidido pela `TrackingPage`. */
  hologramAvailable: boolean;
  /** Estado da URL, o mesmo da `TrackingPage` (um só padrão de modo para a tela). */
  tracking: TrackingUrl;
}

/** Tags que têm peça no modelo 3D de demonstração (só dados, sem Three.js). */
const DEMO_TAGS: ReadonlySet<string> = new Set(DEMO_PLANT.map((n) => n.tag));
const NO_TAGS: ReadonlySet<string> = new Set();

/** Página rolável do modo Dados (§6.2). */
export function DataView({ hologramAvailable, tracking }: Props) {
  const { projectId, overview } = useClientProject();
  const data = overview.data!;
  const [feedOpen, setFeedOpen] = useState(false);
  const { itemTag, selectItem } = tracking;

  // Itens cuja tag não existe no modelo 3D: no holograma nada seria destacado (só conta com holograma).
  const withoutNode = useMemo(
    () => (hologramAvailable ? new Set(data.items.filter((i) => !DEMO_TAGS.has(i.tag)).map((i) => i.tag)) : NO_TAGS),
    [hologramAvailable, data.items],
  );
  // Com holograma, a linha leva até a peça; sem ele (ou sem peça no 3D), o detalhe abre numa gaveta aqui mesmo (§3).
  const openItem = (item: OverviewItem) =>
    hologramAvailable && !withoutNode.has(item.tag) ? selectItem(item.tag, { mode: 'holo' }) : selectItem(item.tag);
  const selectedItem = itemTag ? data.items.find((i) => i.tag === itemTag) : undefined;
  const drawerItem = selectedItem && (!hologramAvailable || withoutNode.has(selectedItem.tag)) ? selectedItem : undefined;
  const curve = useQuery({
    queryKey: qk.curve(projectId),
    queryFn: () => api<CurveResponse>(`/api/projects/${projectId}/curve`),
  });
  return (
    <div className={styles.dataView}>
      <DataHeader project={data.project} />
      <Kpis kpis={data.kpis} />
      <div className={styles.gridCurve}>
        <section className={styles.card} aria-labelledby="curve-title">
          <h2 id="curve-title" className={styles.cardTitle}>Avanço físico acumulado — planejado × realizado</h2>
          <p className={styles.cardSub}>% concluído do projeto inteiro, semana a semana</p>
          {curve.data ? (
            <SCurve points={curve.data.points} today={curve.data.today} contractDelivery={curve.data.contractDelivery} />
          ) : curve.isError ? (
            <p className={styles.empty}>Não foi possível carregar a curva.</p>
          ) : (
            <p className={styles.empty}>Carregando a curva…</p>
          )}
        </section>
        <section className={styles.card} aria-labelledby="ms-title">
          <h2 id="ms-title" className={styles.cardTitle}>Marcos do contrato</h2>
          <p className={styles.cardSub}>datas previstas e realizadas</p>
          <Milestones milestones={data.milestones} />
        </section>
      </div>
      <div className={styles.gridThree}>
        <section className={styles.card} aria-labelledby="zones-title">
          <h2 id="zones-title" className={styles.cardTitle}>Progresso por zona</h2>
          <p className={styles.cardSub}>realizado × planejado, o traço marca o planejado</p>
          <ZoneGauges zones={data.zones} />
        </section>
        <section className={styles.card} aria-labelledby="funnel-title">
          <h2 id="funnel-title" className={styles.cardTitle}>Equipamentos por etapa</h2>
          <p className={styles.cardSub}>toque numa barra para ver os equipamentos</p>
          <StageFunnel stages={data.stageFunnel} items={data.items} />
        </section>
      </div>
      <section className={styles.card} aria-labelledby="field-title">
        <h2 id="field-title" className={styles.cardTitle}>Cronograma de campo</h2>
        <p className={styles.cardSub}>montagem e testes por zona</p>
        <FieldSchedule zones={data.zones} schedule={data.fieldSchedule} />
      </section>
      <section className={styles.card} aria-labelledby="items-title">
        <h2 id="items-title" className={styles.cardTitle}>Todos os itens da usina</h2>
        <p className={styles.cardSub}>
          {hologramAvailable ? 'clique numa linha para ver a peça no holograma' : 'clique numa linha para ver o detalhe do item'}
        </p>
        <ItemsTable
          items={data.items}
          zones={data.zones}
          highlightTag={itemTag}
          hologramAvailable={hologramAvailable}
          onOpen={openItem}
          withoutNode={withoutNode}
        />
      </section>
      <div className={styles.gridThree}>
        <section className={styles.card} aria-labelledby="pendings-title">
          <h2 id="pendings-title" className={styles.cardTitle}>Pendências do cliente</h2>
          <p className={styles.cardSub}>o que depende da prefeitura ou da concessionária para não atrasar a obra</p>
          <Pendings pendings={data.pendings} />
        </section>
        <section className={styles.card} aria-labelledby="feed-title">
          <div className={styles.cardHeadRow}>
            <div>
              <h2 id="feed-title" className={styles.cardTitle}>Atualizações recentes</h2>
              <p className={styles.cardSub}>registradas pela equipe de montagem</p>
            </div>
            <button type="button" className={styles.linkButton} onClick={() => setFeedOpen(true)}>
              Ver todas
            </button>
          </div>
          <FeedList entries={data.feed} onPhotoError={() => void overview.refetch()} />
        </section>
      </div>
      {feedOpen && <FeedDialog projectId={projectId} onClose={() => setFeedOpen(false)} />}
      {drawerItem && (
        <Drawer label="Detalhe do item" onClose={() => selectItem(null)}>
          <ItemDetailPanel
            projectId={projectId}
            itemId={drawerItem.id}
            onClose={() => selectItem(null)}
            withoutNode={withoutNode.has(drawerItem.tag)}
          />
        </Drawer>
      )}
    </div>
  );
}
