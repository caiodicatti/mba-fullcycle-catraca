import { describe, expect, it } from 'vitest';
import { escapeHtml, layout } from '../src/views/layout.js';

describe('escapeHtml / layout', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<script>"x" & 'y'</script>`)).toBe('&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });

  it('header shows greeting + logout for users and Entrar/Criar conta for visitors', () => {
    const logged = layout('T', '<p>x</p>', { id: 1, name: '<Ana>', email: 'a@b.co', role: 'participant' });
    expect(logged).toContain('Olá, &lt;Ana&gt;');
    expect(logged).toContain('action="/logout"');
    const visitor = layout('T', '<p>x</p>', null);
    expect(visitor).not.toContain('Olá,');
    expect(visitor).toContain('href="/login"');
    expect(visitor).toContain('href="/signup"');
  });
});
