import { formatBR } from '@tony/shared';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import ui from '../../ui/ui.module.css';
import styles from './planning.module.css';

export interface ImportChange {
  tag: string;
  stage: string;
  field: 'weight' | 'plannedStart' | 'plannedEnd';
  before: string | number | null;
  after: string | number | null;
}

export interface ImportPreview {
  changes: ImportChange[];
  errors: { row: number; message: string }[];
}

const FIELD_LABEL: Record<ImportChange['field'], string> = { weight: 'Peso', plannedStart: 'Início', plannedEnd: 'Fim' };

function show(field: ImportChange['field'], v: string | number | null): string {
  if (v === null || v === '') return '—';
  return field === 'weight' ? String(v) : formatBR(String(v));
}

interface Props {
  preview: ImportPreview;
  applying: boolean;
  applyError: string | null;
  onApply(): void;
  onClose(): void;
}

export function ImportDialog({ preview, applying, applyError, onApply, onClose }: Props) {
  const { changes, errors } = preview;
  const hasErrors = errors.length > 0;
  return (
    <Dialog title="Importar planilha" onClose={onClose}>
      {hasErrors && (
        <div role="alert">
          <ul>
            {errors.map((e, i) => (
              <li key={i}>{`linha ${e.row}: ${e.message}`}</li>
            ))}
          </ul>
          <p>Nada foi gravado.</p>
        </div>
      )}
      {changes.length === 0 ? (
        !hasErrors && <p>A planilha não muda nada no planejamento.</p>
      ) : (
        <table className={styles.changes}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Etapa</th>
              <th>Campo</th>
              <th>Antes → depois</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((c, i) => (
              <tr key={i}>
                <td>{c.tag}</td>
                <td>{c.stage}</td>
                <td>{FIELD_LABEL[c.field]}</td>
                <td>{`${show(c.field, c.before)} → ${show(c.field, c.after)}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {applyError && <p role="alert" className={ui.error}>{applyError}</p>}
      <div className={ui.actions}>
        <Button variant="ghost" onClick={onClose}>
          {hasErrors ? 'Fechar' : 'Cancelar'}
        </Button>
        {!hasErrors && (
          <Button onClick={onApply} disabled={applying || changes.length === 0}>
            Aplicar
          </Button>
        )}
      </div>
    </Dialog>
  );
}
