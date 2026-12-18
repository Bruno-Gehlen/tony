import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PHOTO_CONTENT_TYPES, PHOTO_MAX_BYTES, todayInSaoPaulo, type PhotoDto, type PhotosResponse } from '@tony/shared';
import { api, ApiError, uploadToStorage } from '../../../lib/api';
import { asApiError, useGroupEntry, type AutosaveStatus } from '../../../lib/autosave';
import { fmtBytes } from '../../../lib/format';
import { qk } from '../../../lib/query-keys';
import { useIsMobile } from '../../../lib/use-media';
import { Button } from '../../../ui/Button';
import { ConfirmDialog } from '../../../ui/ConfirmDialog';
import { Dialog } from '../../../ui/Dialog';
import { useToast } from '../../../ui/Toast';
import ui from '../../../ui/ui.module.css';
import styles from './drawer.module.css';

type Origin = 'factory' | 'site';
type Status = 'queued' | 'uploading' | 'confirming' | 'error';

interface Entry {
  id: number;
  file: File;
  origin: Origin;
  caption: string;
  status: Status;
  progress: number;
  error: ApiError | null;
  /** Preenchidos conforme o envio avança: permitem refazer só o `confirm`. */
  photoId: string | null;
  uploaded: boolean;
}

interface Props {
  projectId: string;
  /** Sem peça: fotos do projeto como um todo (aba Fotos). */
  itemId?: string;
}

const TYPES: readonly string[] = PHOTO_CONTENT_TYPES;

/** Dia (Brasília) em que a foto foi tirada, como `aaaa-mm-dd`; vazio se não houver data. */
const photoDay = (p: PhotoDto): string => (p.takenAt ? todayInSaoPaulo(new Date(p.takenAt)) : '');

export function validatePhoto(file: File): string | null {
  if (!TYPES.includes(file.type)) return 'Use JPG, PNG ou WebP.';
  if (file.size > PHOTO_MAX_BYTES) return 'Foto maior que 20 MB.';
  return null;
}

export function PhotosSection({ projectId, itemId }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const isMobile = useIsMobile();
  const [origin, setOrigin] = useState<Origin>('site');
  const [caption, setCaption] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [rejected, setRejected] = useState<{ id: number; name: string; message: string }[]>([]);
  const [viewing, setViewing] = useState<PhotoDto | null>(null);
  const [editCaption, setEditCaption] = useState('');
  const [editOrigin, setEditOrigin] = useState<Origin>('site');
  const [editDate, setEditDate] = useState('');
  const [deleting, setDeleting] = useState<PhotoDto | null>(null);
  const [dragging, setDragging] = useState(false);
  const ref = useRef<Entry[]>([]);
  /** O lote em andamento (um envio por vez), para `flush` esperar. */
  const running = useRef<Promise<void> | null>(null);
  const counter = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const photos = useQuery({
    queryKey: qk.photos(projectId, itemId),
    queryFn: () => api<PhotosResponse>(`/api/projects/${projectId}/photos${itemId ? `?itemId=${itemId}` : ''}`),
  });

  const refreshPhotos = () => {
    void qc.invalidateQueries({ queryKey: qk.photos(projectId) });
    if (itemId) void qc.invalidateQueries({ queryKey: qk.item(projectId, itemId) });
  };

  const sync = () => setEntries([...ref.current]);
  const update = (id: number, patch: Partial<Entry>) => {
    ref.current = ref.current.map((e) => (e.id === id ? { ...e, ...patch } : e));
    sync();
  };
  const remove = (id: number) => {
    ref.current = ref.current.filter((e) => e.id !== id);
    sync();
  };

  async function process(entry: Entry) {
    let photoId = entry.photoId;
    try {
      if (!entry.uploaded) {
        update(entry.id, { status: 'uploading', progress: 0, error: null });
        const target = await api<{ photoId: string; uploadUrl: string; headers: Record<string, string> }>(
          `/api/projects/${projectId}/photos/upload-url`,
          { method: 'POST', body: { itemId, contentType: entry.file.type, size: entry.file.size } },
        );
        photoId = target.photoId;
        update(entry.id, { photoId });
        await uploadToStorage(target.uploadUrl, target.headers, entry.file, (p) => update(entry.id, { progress: p }));
        update(entry.id, { uploaded: true, progress: 1 });
      }
      update(entry.id, { status: 'confirming', error: null });
      await api(`/api/photos/${photoId}/confirm`, {
        method: 'POST',
        body: {
          origin: entry.origin,
          ...(entry.caption ? { caption: entry.caption } : {}),
          takenAt: new Date(entry.file.lastModified).toISOString(),
        },
      });
      remove(entry.id);
      refreshPhotos();
    } catch (e) {
      update(entry.id, { status: 'error', error: e instanceof Error ? asApiError(e) : new ApiError(0, 'error', 'Não foi possível enviar a foto.') });
    }
  }

  /** Um envio por vez; uma falha não para o lote. */
  async function pump() {
    if (running.current) return running.current;
    const batch = (async () => {
      for (;;) {
        const next = ref.current.find((e) => e.status === 'queued');
        if (!next) break;
        await process(next);
      }
    })();
    running.current = batch;
    try {
      await batch;
    } finally {
      if (running.current === batch) running.current = null;
    }
  }

  function addFiles(files: File[]) {
    const bad: typeof rejected = [];
    const good: Entry[] = [];
    for (const file of files) {
      counter.current += 1;
      const message = validatePhoto(file);
      if (message) bad.push({ id: counter.current, name: file.name, message });
      else
        good.push({ id: counter.current, file, origin, caption: caption.trim(), status: 'queued', progress: 0, error: null, photoId: null, uploaded: false });
    }
    setRejected(bad);
    if (good.length === 0) return;
    ref.current = [...ref.current, ...good];
    sync();
    void pump();
  }

  const retry = (id: number) => {
    update(id, { status: 'queued', error: null });
    void pump();
  };

  // A fila faz parte do grupo da gaveta: sair espera os envios e não sai com foto falhada.
  const failed = entries.find((e) => e.status === 'error');
  const queueStatus: AutosaveStatus = failed ? 'error' : entries.length > 0 ? 'saving' : 'idle';
  useGroupEntry({
    status: queueStatus,
    error: failed?.error ?? null,
    flush: async () => {
      while (running.current) await running.current;
      const bad = ref.current.find((e) => e.status === 'error');
      if (bad?.error) throw bad.error;
    },
    retry: () => {
      for (const e of ref.current) if (e.status === 'error') update(e.id, { status: 'queued', error: null });
      void pump();
    },
    discard: () => {
      ref.current = [];
      sync();
    },
  });

  const openPhoto = (p: PhotoDto) => {
    setViewing(p);
    setEditCaption(p.caption ?? '');
    setEditOrigin(p.origin ?? 'site');
    setEditDate(photoDay(p));
  };

  const save = useMutation({
    mutationFn: (p: PhotoDto) =>
      api(`/api/photos/${p.id}`, {
        method: 'PATCH',
        body: {
          caption: editCaption.trim(),
          origin: editOrigin,
          // Meio-dia em Brasília: o dia escolhido não muda com o fuso.
          ...(editDate && editDate !== photoDay(p) ? { takenAt: `${editDate}T12:00:00-03:00` } : {}),
        },
      }),
    onSuccess: () => {
      setViewing(null);
      refreshPhotos();
      toast.show({ text: 'Foto atualizada.' });
    },
    onError: (e) => toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível salvar a foto.', tone: 'error' }),
  });

  const del = useMutation({
    mutationFn: (id: string) => api(`/api/photos/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleting(null);
      refreshPhotos();
    },
    onError: (e) => {
      setDeleting(null);
      toast.show({ text: e instanceof ApiError ? e.message : 'Não foi possível excluir a foto.', tone: 'error' });
    },
  });

  return (
    <section className={styles.section} aria-label="Fotos">
      {itemId && <h3 className={styles.label}>Fotos</h3>}
      <div className={styles.photoMeta}>
        <div role="group" aria-label="Origem das fotos" className={styles.originGroup}>
          {(['site', 'factory'] as const).map((o) => (
            <button key={o} type="button" aria-pressed={origin === o} onClick={() => setOrigin(o)}>
              {o === 'site' ? 'Obra' : 'Fábrica'}
            </button>
          ))}
        </div>
        <input
          className={styles.input}
          aria-label="Legenda das fotos"
          placeholder="Legenda (opcional)"
          maxLength={500}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </div>
      <div
        className={dragging ? `${styles.dropzone} ${styles.dragging}` : styles.dropzone}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles([...e.dataTransfer.files]);
        }}
      >
        <button type="button" className={styles.dropButton} onClick={() => input.current?.click()}>
          📷 Arraste fotos aqui ou toque para tirar uma foto
        </button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          aria-label="Escolher fotos"
          accept={PHOTO_CONTENT_TYPES.join(',')}
          {...(isMobile ? { capture: 'environment' as const } : {})}
          onChange={(e) => {
            addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>

      {(rejected.length > 0 || entries.length > 0) && (
        <ul className={styles.uploads} aria-label="Envios">
          {rejected.map((r) => (
            <li key={r.id} className={styles.upload}>
              <span>{r.name}</span>
              <span role="alert" className={styles.error}>
                {r.message}
              </span>
            </li>
          ))}
          {entries.map((e) => (
            <li key={e.id} className={styles.upload}>
              <span>{`${e.file.name} · ${fmtBytes(e.file.size)}`}</span>
              {e.status === 'error' ? (
                <span className={styles.uploadError}>
                  <span role="alert" className={styles.error}>
                    {e.error?.message}
                  </span>
                  <Button variant="ghost" onClick={() => retry(e.id)}>
                    Tentar de novo
                  </Button>
                </span>
              ) : e.status === 'queued' ? (
                <span className={styles.hint}>Na fila</span>
              ) : e.status === 'confirming' ? (
                <span className={styles.hint}>Finalizando…</span>
              ) : (
                <progress max={1} value={e.progress} aria-label={`Enviando ${e.file.name}`} />
              )}
            </li>
          ))}
        </ul>
      )}

      {photos.error && <p role="alert" className={styles.error}>{photos.error.message}</p>}
      {photos.data && photos.data.photos.length > 0 && (
        <ul className={styles.thumbs} aria-label={itemId ? 'Fotos do item' : 'Fotos do projeto'}>
          {photos.data.photos.map((p) => (
            <li key={p.id}>
              <button type="button" className={styles.thumb} aria-label={`Abrir foto${p.caption ? `: ${p.caption}` : ''}`} onClick={() => openPhoto(p)}>
                <img src={p.thumbUrl} alt={p.caption ?? 'Foto do item'} loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {viewing && (
        <Dialog title="Foto" onClose={() => setViewing(null)}>
          <img className={styles.photoLarge} src={viewing.mediumUrl} alt={viewing.caption ?? 'Foto do item'} />
          <div className={styles.photoMeta}>
            <div role="group" aria-label="Origem da foto" className={styles.originGroup}>
              {(['site', 'factory'] as const).map((o) => (
                <button key={o} type="button" aria-pressed={editOrigin === o} onClick={() => setEditOrigin(o)}>
                  {o === 'site' ? 'Obra' : 'Fábrica'}
                </button>
              ))}
            </div>
            <input
              className={styles.input}
              aria-label="Legenda da foto"
              placeholder="Legenda (opcional)"
              maxLength={500}
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
            />
            <label className={styles.photoDateField}>
              Tirada em
              <input
                className={styles.input}
                type="date"
                aria-label="Data da foto"
                max={todayInSaoPaulo()}
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
              />
            </label>
          </div>
          <div className={ui.actions}>
            <Button variant="ghost" onClick={() => setViewing(null)}>
              Fechar
            </Button>
            <Button
              disabled={
                save.isPending ||
                !editDate ||
                (editCaption.trim() === (viewing.caption ?? '') && editOrigin === (viewing.origin ?? 'site') && editDate === photoDay(viewing))
              }
              onClick={() => save.mutate(viewing)}
            >
              {save.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDeleting(viewing);
                setViewing(null);
              }}
            >
              Excluir foto
            </Button>
          </div>
        </Dialog>
      )}
      {deleting && (
        <ConfirmDialog title="Excluir foto" confirmLabel="Excluir" onCancel={() => setDeleting(null)} onConfirm={() => del.mutate(deleting.id)}>
          A foto sai do item e não pode ser recuperada.
        </ConfirmDialog>
      )}
    </section>
  );
}
