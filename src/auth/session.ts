import { randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db.js';
import { errorMessage, layout } from '../views/layout.js';
import type { User } from './types.js';

export const SESSION_COOKIE = 'sid';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export async function createSession(db: Db, userId: number): Promise<string> {
  const id = randomBytes(32).toString('base64url');
  await db.query('INSERT INTO sessions (id, user_id) VALUES ($1, $2)', [id, userId]);
  return id;
}

export async function deleteSession(db: Db, sessionId: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE id = $1', [sessionId]);
}

export async function findUserBySession(db: Db, sessionId: string): Promise<User | null> {
  const { rows } = await db.query<User>(
    `SELECT u.id, u.name, u.email, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1`,
    [sessionId],
  );
  return rows[0] ?? null;
}

export function setSessionCookie(reply: FastifyReply, sessionId: string): void {
  reply.setCookie(SESSION_COOKIE, sessionId, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** The logged-in user of this request (loaded by the root `onRequest` hook), or null. */
export function currentUser(req: FastifyRequest): User | null {
  return req.user ?? null;
}

function forbidden(reply: FastifyReply, user: User, message: string): FastifyReply {
  return reply
    .code(403)
    .type('text/html; charset=utf-8')
    .send(layout('Acesso negado', `<h1>Acesso negado</h1>\n${errorMessage(message)}`, user));
}

/**
 * preHandler guard for the organizer area.
 * Visitor → 303 /login; participant → 403 `Acesso restrito a organizadores`.
 */
export async function requireOrganizer(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  const user = currentUser(req);
  if (!user) return reply.redirect('/login', 303);
  if (user.role !== 'organizer') return forbidden(reply, user, 'Acesso restrito a organizadores');
}

/**
 * preHandler guard for participant-only pages.
 * Visitor → 303 /login; organizer → 403 `Acesso restrito a participantes`.
 */
export async function requireParticipant(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | void> {
  const user = currentUser(req);
  if (!user) return reply.redirect('/login', 303);
  if (user.role !== 'participant') return forbidden(reply, user, 'Acesso restrito a participantes');
}
