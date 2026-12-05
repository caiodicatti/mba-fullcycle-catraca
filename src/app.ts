import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { authRoutes } from './auth/routes.js';
import { findUserBySession, SESSION_COOKIE } from './auth/session.js';
import type { User } from './auth/types.js';
import { type AppConfig, loadConfig } from './config.js';
import type { Db } from './db.js';
import { healthRoutes } from './routes/health.js';
import { eventRoutes } from './events/routes.js';
import { storefrontRoutes } from './storefront/routes.js';
import { partnerRoutes } from './partner/routes.js';
import { checkinRoutes } from './checkin/routes.js';
import { cancelRoutes } from './cancel/routes.js';
import { layout } from './views/layout.js';

declare module 'fastify' {
  interface FastifyInstance {
    db: Db;
    config: AppConfig;
  }
  interface FastifyRequest {
    /** Logged-in user (from the `sid` cookie), or null for visitors. Use `currentUser(req)`. */
    user: User | null;
  }
}

export interface AppDeps {
  db: Db;
  config?: AppConfig;
  logger?: FastifyServerOptions['logger'];
}

/**
 * Builds the Fastify app (no listen). Used by `server.ts` and by tests via `app.inject`.
 * Later features register their route plugins in the list below.
 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const config = deps.config ?? loadConfig();
  const app = Fastify({ logger: deps.logger ?? false });

  app.decorate('db', deps.db);
  app.decorate('config', config);
  app.decorateRequest('user', null);

  await app.register(cookie);
  await app.register(formbody);

  // Root-level hook: loads the session user for every request.
  app.addHook('onRequest', async (req) => {
    const sid = req.cookies[SESSION_COOKIE];
    req.user = sid ? await findUserBySession(app.db, sid) : null;
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not_found' });
    return reply
      .code(404)
      .type('text/html; charset=utf-8')
      .send(layout('Página não encontrada', '<h1>Página não encontrada</h1>', req.user ?? null));
  });

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(eventRoutes);
  await app.register(storefrontRoutes); // F03
  await app.register(partnerRoutes, { prefix: '/api/partner' }); // F04
  await app.register(checkinRoutes); // F05
  await app.register(cancelRoutes); // F06

  return app;
}
