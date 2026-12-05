import type { User } from '../auth/types.js';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapes a value for safe interpolation in HTML text and attribute values. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

function header(user: User | null): string {
  const links: string[] = ['<a href="/">Eventos</a>'];
  if (user) {
    if (user.role === 'organizer') links.push('<a href="/organizer/events">Meus eventos</a>');
    else links.push('<a href="/me/tickets">Meus ingressos</a>');
    return `<header>
  <nav>${links.join(' | ')}</nav>
  <div class="session"><span class="greeting">Olá, ${escapeHtml(user.name)}</span>
    <form method="post" action="/logout" id="logout-form" style="display:inline"><button type="submit">Sair</button></form>
  </div>
</header>`;
  }
  links.push('<a href="/login">Entrar</a>', '<a href="/signup">Criar conta</a>');
  return `<header>
  <nav>${links.join(' | ')}</nav>
</header>`;
}

/**
 * Wraps `body` (already-escaped HTML) in the page shell. `title` is escaped here.
 */
export function layout(title: string, body: string, user: User | null): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Catraca</title>
</head>
<body>
${header(user)}
<main>
${body}
</main>
</body>
</html>
`;
}

/** `<p class="error">` block, or empty string when there is no message. */
export function errorMessage(message: string | null | undefined): string {
  return message ? `<p class="error">${escapeHtml(message)}</p>` : '';
}
