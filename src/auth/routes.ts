import type { FastifyInstance, FastifyReply } from 'fastify';
import { field } from '../http.js';
import { errorMessage, escapeHtml, layout } from '../views/layout.js';
import type { User } from './types.js';
import { clearSessionCookie, createSession, currentUser, deleteSession, SESSION_COOKIE, setSessionCookie } from './session.js';
import { authenticate, createUser, EMAIL_PATTERN } from './users.js';

export const MSG_INVALID_LOGIN = 'E-mail ou senha inválidos';
export const MSG_EMAIL_TAKEN = 'E-mail já cadastrado';
export const MIN_PASSWORD_LENGTH = 6;

function homeFor(user: User): string {
  return user.role === 'organizer' ? '/organizer/events' : '/';
}

function loginPage(user: User | null, values: { email?: string }, error?: string): string {
  return layout(
    'Entrar',
    `<h1>Entrar</h1>
${errorMessage(error)}
<form method="post" action="/login" id="login-form">
  <label>E-mail <input type="email" name="email" required value="${escapeHtml(values.email ?? '')}"></label>
  <label>Senha <input type="password" name="password" required></label>
  <button type="submit">Entrar</button>
</form>
<p>Não tem conta? <a href="/signup">Criar conta</a></p>`,
    user,
  );
}

function signupPage(user: User | null, values: { name?: string; email?: string }, error?: string): string {
  return layout(
    'Criar conta',
    `<h1>Criar conta</h1>
${errorMessage(error)}
<form method="post" action="/signup" id="signup-form">
  <label>Nome <input type="text" name="name" required value="${escapeHtml(values.name ?? '')}"></label>
  <label>E-mail <input type="email" name="email" required value="${escapeHtml(values.email ?? '')}"></label>
  <label>Senha <input type="password" name="password" required minlength="${MIN_PASSWORD_LENGTH}"></label>
  <button type="submit">Criar conta</button>
</form>
<p>Já tem conta? <a href="/login">Entrar</a></p>`,
    user,
  );
}

function html(reply: FastifyReply, status: number, body: string): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(body);
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.get('/login', async (req, reply) => html(reply, 200, loginPage(currentUser(req), {})));

  app.post('/login', async (req, reply) => {
    const email = field(req.body, 'email');
    const password = field(req.body, 'password');
    const user = email && password ? await authenticate(app.db, email, password) : null;
    if (!user) return html(reply, 401, loginPage(currentUser(req), { email }, MSG_INVALID_LOGIN));
    const sid = await createSession(app.db, user.id);
    setSessionCookie(reply, sid);
    return reply.redirect(homeFor(user), 303);
  });

  app.get('/signup', async (req, reply) => html(reply, 200, signupPage(currentUser(req), {})));

  app.post('/signup', async (req, reply) => {
    // Only name/email/password are read: any `role` field is ignored (signup always creates participants).
    const name = field(req.body, 'name').trim();
    const email = field(req.body, 'email').trim();
    const password = field(req.body, 'password');
    const values = { name, email };

    let error: string | null = null;
    if (!name) error = 'Informe o nome';
    else if (!EMAIL_PATTERN.test(email)) error = 'Informe um e-mail válido';
    else if (password.length < MIN_PASSWORD_LENGTH)
      error = `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`;
    if (error) return html(reply, 422, signupPage(currentUser(req), values, error));

    const user = await createUser(app.db, { name, email, password, role: 'participant' });
    if (!user) return html(reply, 422, signupPage(currentUser(req), values, MSG_EMAIL_TAKEN));

    const sid = await createSession(app.db, user.id);
    setSessionCookie(reply, sid);
    return reply.redirect('/', 303);
  });

  app.post('/logout', async (req, reply) => {
    const sid = req.cookies[SESSION_COOKIE];
    if (sid) await deleteSession(app.db, sid);
    clearSessionCookie(reply);
    return reply.redirect('/', 303);
  });
}
