import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { OverviewResponse, ProjectListResponse } from '@tony/shared';
import { useLogout, useMe } from '../auth/session';
import { api, ApiError } from '../lib/api';
import { qk } from '../lib/query-keys';
import { useProjectStream } from '../lib/realtime';
import { useIsMobile } from '../lib/use-media';
import { Button } from '../ui/Button';
import { StaleNotice } from '../ui/StaleNotice';
import { ModeSlotContext } from './mode-slot';
import { Brand, useClientProjects } from './ProjectPicker';
import { ClientProjectContext, type ClientProject } from './use-client-project';
import styles from './client.module.css';

type ProjectListItem = ProjectListResponse['projects'][number];

/** Abas que continuam ao trocar de projeto: o caminho depois de `/p/:codigo`. */
const TAB_SUFFIXES = ['fotos', 'documentos'];

function ProjectSelect({ projects, code }: { projects: ProjectListItem[]; code: string }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const tab = pathname.split('/')[3] ?? '';
  const suffix = TAB_SUFFIXES.includes(tab) ? `/${tab}` : '';
  return (
    <select
      aria-label="Projeto"
      className={styles.select}
      value={code}
      onChange={(e) => void navigate(`/p/${encodeURIComponent(e.target.value)}${suffix}`)}
    >
      {projects.map((p) => (
        <option key={p.id} value={p.code}>{`${p.code} · ${p.name}`}</option>
      ))}
    </select>
  );
}

function Message({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topRow}>
          <Brand />
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.message}>{children}</div>
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <Message>
      <p>Projeto não encontrado.</p>
      <Link to="/p">Voltar aos meus projetos</Link>
    </Message>
  );
}

/** `/p/:codigo`: resolve o código na lista de projetos, abre o stream e monta a barra superior. */
export function ClientLayout() {
  const { codigo = '' } = useParams();
  const projects = useClientProjects();
  const list = projects.data?.projects;
  const project = list?.find((p) => p.code === codigo);
  const projectId = project?.id ?? '';

  const overview = useQuery<OverviewResponse, ApiError>({
    queryKey: qk.overview(projectId),
    queryFn: () => api<OverviewResponse>(`/api/projects/${projectId}/overview`),
    enabled: projectId !== '',
  });
  // Sem projeto resolvido, o id é vazio e o stream não abre.
  const { connected } = useProjectStream(projectId);

  if (projects.isLoading) return <p role="status">Carregando…</p>;
  if (!list) {
    return (
      <Message>
        <p role="alert">{projects.error?.message}</p>
        <Button onClick={() => void projects.refetch()}>Tentar de novo</Button>
      </Message>
    );
  }
  // Código inexistente ou de outra organização: a lista só traz o que o usuário pode ver.
  if (!project) return <NotFound />;
  // O projeto sumiu ou o acesso saiu entre a lista e o overview.
  if (overview.error instanceof ApiError && (overview.error.status === 404 || overview.error.status === 403)) {
    return <NotFound />;
  }

  const ctx: ClientProject = { projectId, code: codigo, overview };
  const stale = Boolean((projects.error && projects.data) || (overview.error && overview.data));

  let body: ReactNode;
  if (overview.isLoading) body = <p role="status">Carregando…</p>;
  else if (!overview.data) {
    body = (
      <div className={styles.message}>
        <p role="alert">{overview.error?.message}</p>
        <Button onClick={() => void overview.refetch()}>Tentar de novo</Button>
      </div>
    );
  } else {
    body = (
      <div data-testid="client-outlet" className={styles.outlet}>
        <Outlet />
      </div>
    );
  }

  return (
    <ClientProjectContext.Provider value={ctx}>
      <ClientShell projects={list} project={project} connected={connected} stale={stale}>
        {body}
      </ClientShell>
    </ClientProjectContext.Provider>
  );
}

function ClientShell({
  projects,
  project,
  connected,
  stale,
  children,
}: {
  projects: ProjectListItem[];
  project: ProjectListItem;
  connected: boolean;
  stale: boolean;
  children: ReactNode;
}) {
  const { user } = useMe();
  const logout = useLogout();
  const isMobile = useIsMobile();
  const { pathname, search } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modeSlot, setModeSlot] = useState<HTMLElement | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Altura real da barra superior em `--topbar-h`: o holograma ocupa exatamente o resto da tela.
  useLayoutEffect(() => {
    const shell = shellRef.current;
    const header = headerRef.current;
    if (!shell || !header) return;
    const update = () => shell.style.setProperty('--topbar-h', `${header.offsetHeight}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);

  const base = `/p/${encodeURIComponent(project.code)}`;

  // Voltar ao Acompanhamento pela aba reabre o mesmo modo (e seleção e pintura) de antes de Fotos ou Documentos.
  const onTracking = pathname === base;
  const [tracking, setTracking] = useState({ code: project.code, search: onTracking ? search : '' });
  if (onTracking && (tracking.code !== project.code || tracking.search !== search)) {
    setTracking({ code: project.code, search });
  }
  const trackingSearch = tracking.code === project.code ? tracking.search : '';
  const canPanel = user?.role === 'admin' || user?.role === 'leader';

  const tabs = (
    <nav aria-label="Abas do projeto" className={styles.tabs}>
      {[
        { to: `${base}${trackingSearch}`, label: 'Acompanhamento', end: true },
        { to: `${base}/fotos`, label: 'Fotos', end: false },
        { to: `${base}/documentos`, label: 'Documentos', end: false },
      ].map((t) => (
        <NavLink
          key={t.label}
          to={t.to}
          end={t.end}
          className={({ isActive }) => (isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab)}
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
  const select = projects.length >= 2 ? <ProjectSelect projects={projects} code={project.code} /> : null;
  const panel = canPanel ? (
    <Link className={styles.panelLink} to={`/admin/projetos/${project.id}/itens`}>
      Painel
    </Link>
  ) : null;
  const sair = (
    <Button variant="ghost" onClick={() => logout.mutate()} disabled={logout.isPending}>
      Sair
    </Button>
  );
  const reconnecting = !connected && (
    <span role="status" className={styles.reconnecting}>
      Reconectando…
    </span>
  );
  // Preenchido pela chave Holograma | Dados (ModeSwitchSlot), só na aba Acompanhamento.
  const slot = <div id="client-mode-slot" ref={setModeSlot} className={styles.modeSlot} />;

  return (
    <ModeSlotContext.Provider value={modeSlot}>
      <div ref={shellRef} className={styles.shell}>
        <header ref={headerRef} className={styles.topbar}>
          {isMobile ? (
            <>
              <div className={styles.topRow}>
                <Brand />
                {reconnecting}
                <div className={styles.spacer} />
                {slot}
                <Button
                  variant="ghost"
                  aria-label="Mais opções"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  ⋯
                </Button>
              </div>
              {menuOpen && (
                <div className={styles.mobileMenu}>
                  {select}
                  {panel}
                  {sair}
                </div>
              )}
              {tabs}
            </>
          ) : (
            <div className={styles.topRow}>
              <Brand />
              {tabs}
              <div className={styles.spacer} />
              {reconnecting}
              {slot}
              {select}
              {panel}
              {sair}
            </div>
          )}
        </header>
        <main className={styles.main}>
          {stale && <StaleNotice />}
          {children}
        </main>
      </div>
    </ModeSlotContext.Provider>
  );
}
