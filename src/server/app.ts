import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import cookies from '@fastify/cookie';
import staticFiles from '@fastify/static';
import websocket, { type WebSocket } from '@fastify/websocket';
import fastify, { type FastifyRequest, type FastifyServerOptions } from 'fastify';
import { auth, sessionPlayer, wasGuest } from './auth.ts';
import type { Db } from './db.ts';
import { flagSvg } from './flags.ts';
import { Lobby } from './lobby.ts';
import type { SendCode } from './mail.ts';

export interface Site {
  origin: string;
  /** The domain a passkey belongs to. */
  rpId: string;
}
declare module 'fastify' {
  interface FastifyRequest {
    site: Site;
  }
}

/** Cloudflare drops silent connections, and a phone that goes to sleep does not say goodbye. */
const PING_MS = 5_000, SILENT_MS = 12_000;

const WEB = resolve(import.meta.dirname, '../../dist');
const NOT_HERE = `<!doctype html><html lang="nl"><meta charset="utf-8"><title>HomeGames</title>
<h1>Open HomeGames via je eigen https-adres</h1><p>Inloggen met een passkey werkt alleen via het adres van je tunnel, bijvoorbeeld https://games.voorbeeld.be.</p></html>`;

/** The address the visitor used, or null when a passkey cannot work there. */
function siteOf(req: FastifyRequest): Site | null {
  const secure = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim() === 'https';
  const url = URL.parse(`${secure ? 'https' : 'http'}://${req.headers.host}`);
  return url && (secure || url.hostname === 'localhost') ? { origin: url.origin, rpId: url.hostname } : null;
}

export async function buildApp({ db, emails, sendCode, logger = false }: { db: Db; emails: string[]; sendCode: SendCode | null; logger?: FastifyServerOptions['logger'] }) {
  const app = fastify({ logger, bodyLimit: 64 * 1024 });

  // Before our own hook: this plugin hangs up on the connections that hook refuses.
  await app.register(websocket, { options: { maxPayload: 4096 } });
  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/healthz') return;
    const site = siteOf(req);
    if (!site) return reply.code(403).type('text/html').send(NOT_HERE);
    req.site = site;
    const changes = req.method !== 'GET' && req.method !== 'HEAD';
    if ((changes || req.headers.upgrade) && req.headers.origin !== site.origin) return reply.code(403).send({ error: 'origin' });
    reply.headers({
      'content-security-policy': `default-src 'self'; img-src 'self' data:; connect-src 'self' ${site.origin.replace(/^http/, 'ws')}; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
      'strict-transport-security': 'max-age=31536000',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (req.url.startsWith('/api/')) reply.header('cache-control', 'no-store');
  });
  app.setErrorHandler((err: { statusCode?: number }, _req, reply) => {
    const status = err.statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.code(status).send({ error: status === 429 ? 'busy' : status >= 500 ? 'server' : 'request' });
  });

  interface Line {
    heard: number;
    /** This device plays a game alone. */
    busy: boolean;
    /** False once the player logged out, also in another tab, or the session expired. */
    signedIn: () => boolean;
  }
  const sockets = new Map<string, Map<WebSocket, Line>>();
  const lobby = new Lobby(db.players, (id, msg) => sockets.get(id)?.forEach((_, socket) => socket.send(JSON.stringify(msg))));
  const visitor = (req: FastifyRequest) => sessionPlayer(db, lobby, req);

  await app.register(cookies);
  app.get('/healthz', async () => 'ok');
  app.get('/api/session', async (req) => {
    const player = visitor(req);
    return { player: player ? { id: player.id, name: player.name } : null, signup: sendCode !== null, ended: !player && wasGuest(req) };
  });
  await app.register(auth, { db, emails, sendCode, lobby });

  const ping = setInterval(() => {
    for (const mine of sockets.values())
      for (const [socket, line] of mine) {
        if (line.heard < Date.now() - SILENT_MS || !line.signedIn()) socket.terminate();
        else socket.send('{"t":"ping"}');
      }
  }, PING_MS);
  app.addHook('onClose', async () => clearInterval(ping));

  app.get('/api/ws', { websocket: true, preValidation: async (req, reply) => visitor(req) || reply.code(401).send({ error: 'session' }) }, (socket, req) => {
    const { id } = visitor(req)!;
    const mine = sockets.get(id) ?? new Map<WebSocket, Line>();
    const line: Line = { heard: Date.now(), busy: false, signedIn: () => visitor(req) !== undefined };
    sockets.set(id, mine.set(socket, line));
    const busy = () => lobby.busy(id, [...mine.values()].some((l) => l.busy));
    socket.on('message', (data) => {
      line.heard = Date.now();
      let msg: any;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      if (msg?.t !== 'busy') return lobby.handle(id, msg);
      line.busy = msg.busy === true;
      busy();
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      mine.delete(socket);
      if (mine.size) return busy();
      sockets.delete(id);
      lobby.disconnect(id);
    });
    lobby.connect(id);
  });
  app.get<{ Params: { id: string } }>('/api/flag/:id', async (req, reply) => {
    const player = visitor(req);
    const code = player && lobby.flag(player.id, req.params.id);
    return code ? reply.type('image/svg+xml').send(flagSvg(code)) : reply.code(404).send({ error: 'flag' });
  });

  if (existsSync(WEB))
    await app.register(staticFiles, {
      root: WEB,
      setHeaders: (res, path) => void res.header('cache-control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
  return app;
}
