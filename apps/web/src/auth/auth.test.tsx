import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/render';
import { http, HttpResponse, server } from '../../test/msw';
import { adminUser, clientUser, leaderUser } from '../../test/fixtures';
import { useLocation } from 'react-router';
import { AppRoutes } from '../router';

function Probe() {
  const { pathname, search } = useLocation();
  return <output data-testid="location">{pathname + search}</output>;
}
const App = () => (
  <>
    <AppRoutes />
    <Probe />
  </>
);

const unauthenticated = () =>
  http.get('/api/auth/me', () =>
    HttpResponse.json({ error: { code: 'unauthenticated', message: 'Entre para continuar.' } }, { status: 401 }),
  );

async function fillLogin(email = 'lider@demo.local', password = 'segredo-123') {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('E-mail'), email);
  await user.type(screen.getByLabelText('Senha'), password);
  await user.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('sessão e rotas por papel', () => {
  it('401 numa chamada fora de /api/auth leva a /entrar?voltar=', async () => {
    // A sessão cai depois da primeira conferência.
    let meCalls = 0;
    server.use(
      http.get('/api/auth/me', () =>
        ++meCalls === 1
          ? HttpResponse.json({ user: adminUser })
          : HttpResponse.json({ error: { code: 'unauthenticated', message: 'Entre para continuar.' } }, { status: 401 }),
      ),
      http.get('/api/projects', () =>
        HttpResponse.json({ error: { code: 'unauthenticated', message: 'Entre para continuar.' } }, { status: 401 }),
      ),
    );
    renderWithProviders(<App />, { route: '/admin/projetos', user: adminUser });
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/entrar?voltar=%2Fadmin%2Fprojetos');
  });

  it('rota inexistente mostra "Página não encontrada." com link para o início', async () => {
    renderWithProviders(<App />, { route: '/nao-existe' });
    expect(await screen.findByText('Página não encontrada.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
  });

  it('sem sessão, /admin/projetos vai para /entrar?voltar=%2Fadmin%2Fprojetos', async () => {
    server.use(unauthenticated());
    renderWithProviders(<App />, { route: '/admin/projetos' });
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/entrar?voltar=%2Fadmin%2Fprojetos');
  });

  it('login de líder leva ao voltar; sem voltar leva a /admin/projetos', async () => {
    server.use(unauthenticated(), http.post('/api/auth/login', () => HttpResponse.json({ user: leaderUser })));
    const first = renderWithProviders(<App />, { route: '/entrar?voltar=%2Fadmin%2Fprojetos%3Fq%3D1' });
    await fillLogin();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos?q=1'));
    first.unmount();

    renderWithProviders(<App />, { route: '/entrar' });
    await fillLogin();
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
  });

  it('login de cliente leva a /p', async () => {
    // Depois do login a sessão existe: a conferência seguinte de /api/auth/me devolve o cliente.
    let loggedIn = false;
    server.use(
      http.get('/api/auth/me', () =>
        loggedIn
          ? HttpResponse.json({ user: clientUser })
          : HttpResponse.json({ error: { code: 'unauthenticated', message: 'Entre para continuar.' } }, { status: 401 }),
      ),
      http.post('/api/auth/login', () => {
        loggedIn = true;
        return HttpResponse.json({ user: clientUser });
      }),
      http.get('/api/projects', () => HttpResponse.json({ projects: [] })),
    );
    renderWithProviders(<App />, { route: '/entrar' });
    await fillLogin('cliente@demo.local');
    expect(await screen.findByText('Nenhum projeto disponível para o seu acesso.')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/p');
  });

  it('voltar externo (//evil.com) é ignorado', async () => {
    server.use(unauthenticated(), http.post('/api/auth/login', () => HttpResponse.json({ user: adminUser })));
    renderWithProviders(<App />, { route: '/entrar?voltar=%2F%2Fevil.com' });
    await fillLogin('admin@demo.local');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
  });

  it.each([
    ['%2F%5Cevil.com'],
    ['%2F%09%2Fevil.com'],
    ['%2F%0A%2Fevil.com'],
    ['https%3A%2F%2Fevil.com'],
    ['%2F.%2F%2Fevil.com'],
    ['%2F..%2F%2Fevil.com'],
    ['%2F%252e%252e%2F%2Fevil.com'],
    ['%2F%0D%2Fevil.com'],
  ])('voltar malicioso %s cai na home do papel', async (voltar) => {
    server.use(unauthenticated(), http.post('/api/auth/login', () => HttpResponse.json({ user: adminUser })));
    renderWithProviders(<App />, { route: `/entrar?voltar=${voltar}` });
    await fillLogin('admin@demo.local');
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
  });

  it('401 no login mostra a mensagem da API e mantém o e-mail preenchido', async () => {
    server.use(
      unauthenticated(),
      http.post('/api/auth/login', () =>
        HttpResponse.json({ error: { code: 'bad_credentials', message: 'E-mail ou senha incorretos.' } }, { status: 401 }),
      ),
    );
    renderWithProviders(<App />, { route: '/entrar' });
    await fillLogin('lider@demo.local', 'errada-errada');
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.getByLabelText('E-mail')).toHaveValue('lider@demo.local');
  });

  it('429 no login mostra a mensagem da API', async () => {
    server.use(
      unauthenticated(),
      http.post('/api/auth/login', () =>
        HttpResponse.json({ error: { code: 'rate_limited', message: 'Muitas tentativas. Aguarde.' } }, { status: 429 }),
      ),
    );
    renderWithProviders(<App />, { route: '/entrar' });
    await fillLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Aguarde.');
  });

  it('cliente abrindo /admin/projetos vê "Você não tem acesso a esta área."', async () => {
    renderWithProviders(<App />, { route: '/admin/projetos', user: clientUser });
    expect(await screen.findByText('Você não tem acesso a esta área.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/');
  });

  it('/ redireciona por papel', async () => {
    renderWithProviders(<App />, { route: '/', user: adminUser });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
  });
});

describe('senhas', () => {
  it('senhas diferentes bloqueiam o envio', async () => {
    server.use(unauthenticated());
    let called = false;
    server.use(
      http.post('/api/auth/invite/accept', () => {
        called = true;
        return HttpResponse.json({ user: leaderUser });
      }),
    );
    renderWithProviders(<App />, { route: '/criar-senha?token=abc' });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nova senha'), 'senha-longa-1');
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-longa-2');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByText('As senhas não conferem.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('convite aceito grava a sessão e vai para a home do papel', async () => {
    server.use(http.post('/api/auth/invite/accept', () => HttpResponse.json({ user: leaderUser })));
    renderWithProviders(<App />, { route: '/criar-senha?token=abc' });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nova senha'), 'senha-longa-1');
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-longa-1');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/admin/projetos'));
  });

  it('redefinição vai para /entrar com o aviso', async () => {
    server.use(unauthenticated(), http.post('/api/auth/password-reset/confirm', () => new HttpResponse(null, { status: 204 })));
    renderWithProviders(<App />, { route: '/redefinir-senha?token=abc' });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nova senha'), 'senha-longa-1');
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-longa-1');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByText('Senha definida. Entre com seu e-mail e a nova senha.')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/entrar');
  });

  it('token inválido mostra a mensagem da API e o link para recuperar senha', async () => {
    server.use(
      unauthenticated(),
      http.post('/api/auth/password-reset/confirm', () =>
        HttpResponse.json({ error: { code: 'invalid_token', message: 'Link inválido ou expirado.' } }, { status: 400 }),
      ),
    );
    renderWithProviders(<App />, { route: '/redefinir-senha?token=velho' });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('Nova senha'), 'senha-longa-1');
    await user.type(screen.getByLabelText('Confirmar senha'), 'senha-longa-1');
    await user.click(screen.getByRole('button', { name: 'Salvar senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Link inválido ou expirado.');
    expect(screen.getByRole('link', { name: 'Pedir um novo link' })).toHaveAttribute('href', '/recuperar-senha');
  });

  it('recuperar senha sempre mostra a mesma confirmação', async () => {
    server.use(unauthenticated(), http.post('/api/auth/password-reset/request', () => new HttpResponse(null, { status: 204 })));
    renderWithProviders(<App />, { route: '/recuperar-senha' });
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'qualquer@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText('Se o e-mail estiver cadastrado, você vai receber um link.')).toBeInTheDocument();
  });
});
