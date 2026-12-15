import { useState } from 'react';
import { Button } from '../ui/Button';
import { ReportDialog } from './ReportDialog';

/** Botão "Relatório PDF" + a janela de escolha do período. */
export function ReportButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Relatório PDF
      </Button>
      {open && <ReportDialog projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}
