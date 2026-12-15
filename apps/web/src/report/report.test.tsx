import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, server } from '../../test/msw';
import { renderWithProviders } from '../../test/render';
import { ReportButton } from './ReportButton';

const BUSY = 'Muitos relatórios sendo gerados agora; tente de novo em alguns segundos.';

let requested: string[];
let pdfHandler: () => Response | Promise<Response>;
let created: Blob[];
let clicked: string[];

beforeEach(() => {
  requested = [];
  created = [];
  clicked = [];
  pdfHandler = () =>
    new HttpResponse('%PDF-1.4 x', {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="UTM-0427-relatorio-2026-11.pdf"',
      },
    });
  server.use(
    http.get('/api/projects/p1/report/periods', () =>
      HttpResponse.json({ months: ['2026-12', '2026-11', '2026-10'], default: '2026-11' }),
    ),
    http.get('/api/projects/p1/report.pdf', ({ request }) => {
      requested.push(new URL(request.url).searchParams.get('periodo')!);
      return pdfHandler();
    }),
  );
  URL.createObjectURL = vi.fn((b: Blob) => {
    created.push(b);
    return 'blob:x';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.download);
  });
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const user = userEvent.setup();
  renderWithProviders(<ReportButton projectId="p1" />);
  await user.click(screen.getByRole('button', { name: 'Relatório PDF' }));
  await screen.findByRole('dialog', { name: 'Relatório PDF' });
  return user;
}

describe('Relatório PDF', () => {
  it('abre com Mês marcado e o mês padrão selecionado', async () => {
    await open();
    expect(screen.getByRole('radio', { name: 'Mês' })).toBeChecked();
    const select = await screen.findByRole('combobox', { name: 'Mês do relatório' });
    await waitFor(() => expect(select).toHaveValue('2026-11'));
    expect(screen.getByRole('option', { name: 'novembro de 2026' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Desde o início (até hoje)' })).not.toBeChecked();
  });

  it('gera o mês, baixa com o nome do servidor e fecha', async () => {
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    await waitFor(() => expect(clicked).toEqual(['UTM-0427-relatorio-2026-11.pdf']));
    expect(requested).toEqual(['2026-11']);
    expect(created).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('só libera o blob depois de um tempo, não logo após o clique', async () => {
    const timeout = vi.spyOn(window, 'setTimeout');
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    await waitFor(() => expect(clicked).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    const call = timeout.mock.calls.find(([, ms]) => ms === 30_000);
    expect(call).toBeDefined();
    (call![0] as () => void)();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });

  it('mostra Gerando… e desabilita enquanto espera', async () => {
    let release!: () => void;
    pdfHandler = () =>
      new Promise((r) => {
        release = () => r(new HttpResponse('%PDF', { headers: { 'Content-Disposition': 'attachment; filename="a.pdf"' } }));
      });
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByRole('button', { name: 'Gerando…' })).toBeDisabled();
    await waitFor(() => expect(release).toBeTypeOf('function'));
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Desde o início pede periodo=inicio', async () => {
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('radio', { name: 'Desde o início (até hoje)' }));
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    await waitFor(() => expect(requested).toEqual(['inicio']));
  });

  it('503 mostra a mensagem do servidor e libera o botão', async () => {
    pdfHandler = () => HttpResponse.json({ error: { code: 'report_busy', message: BUSY } }, { status: 503 });
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByText(BUSY)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled();
  });

  it('falha de rede mostra "Sem conexão"', async () => {
    pdfHandler = () => HttpResponse.error();
    const user = await open();
    await screen.findByRole('option', { name: 'novembro de 2026' });
    await user.click(screen.getByRole('button', { name: 'Gerar PDF' }));
    expect(await screen.findByText('Sem conexão. Verifique a internet e tente de novo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Gerar PDF' })).toBeEnabled();
  });

  it('Cancelar fecha sem pedir o PDF', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requested).toEqual([]);
  });
});
