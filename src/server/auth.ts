import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import rateLimit, { normalizeIP } from '@fastify/rate-limit';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Db, Player } from './db.ts';
import type { Lobby } from './lobby.ts';
import type { SendCode } from './mail.ts';
import { normalise } from './options.ts';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const CODE_TTL = 10 * MINUTE, CHALLENGE_TTL = 5 * MINUTE, SESSION_TTL = 30 * DAY, MAX_TRIES = 5, MAX_WRONG = 10;
const SESSION = '__Host-hg_session', SIGNUP = '__Host-hg_signup', LOGIN = '__Host-hg_login';
/** What the session of a guest starts with, so we can tell why it no longer works. */
const GUEST = 'guest.';

interface Signup {
  email: string;
  /** Null for an address that is not listed, and after the code has been used. */
  hash: Buffer | null;
  tries: number;
  checked: boolean;
  player?: Player;
  challenge?: string;
}

/** Short-lived entries by random token. The size limit keeps strangers from filling the memory. */
class Expiring<T> {
  #map = new Map<string, { value: T; expires: number }>();
  set(token: string, value: T, ttl: number) {
    for (const [k, v] of this.#map) if (v.expires < Date.now() || this.#map.size >= 10_000) this.#map.delete(k);
    this.#map.set(token, { value, expires: Date.now() + ttl });
  }
  get(token = ''): T | undefined {
    const entry = this.#map.get(token);
    return entry && entry.expires > Date.now() ? entry.value : undefined;
  }
  delete(token = '') {
    this.#map.delete(token);
  }
}

const sha256 = (text: string) => createHash('sha256').update(text).digest();
const token = () => randomBytes(32).toString('base64url');
const hash = (value: string) => sha256(value).toString('hex');
const cookie = (ttl: number) => ({ path: '/', secure: true, httpOnly: true, sameSite: 'lax', maxAge: ttl / 1000 }) as const;
const body = (properties: Record<string, object>) => ({ schema: { body: { type: 'object', required: Object.keys(properties), properties } } });
const text = (maxLength: number) => ({ type: 'string', maxLength });

/** The player or guest who is asking. */
export const sessionPlayer = (db: Db, lobby: Lobby, req: FastifyRequest): Pick<Player, 'id' | 'name'> | undefined => {
  const value = req.cookies[SESSION];
  return value ? (db.sessionPlayer(hash(value)) ?? lobby.guest(hash(value))) : undefined;
};
/** Someone with an account, never a guest. */
export const account = (db: Db, req: FastifyRequest): Player | undefined => {
  const value = req.cookies[SESSION];
  return value ? db.sessionPlayer(hash(value)) : undefined;
};
export const wasGuest = (req: FastifyRequest) => req.cookies[SESSION]?.startsWith(GUEST) ?? false;

export async function auth(app: FastifyInstance, { db, emails, sendCode, lobby }: { db: Db; emails: string[]; sendCode: SendCode | null; lobby: Lobby }) {
  const signups = new Expiring<Signup>();
  const logins = new Expiring<string>();
  const sends = new Expiring<number[]>();
  /** How often an address tried a game code that does not exist. */
  const wrong = new Expiring<number>();

  // A whole family shares one address, so this only stops floods. Codes have their own, stricter limits.
  // One IPv6 connection has countless addresses; `normalizeIP` keeps only the part they share.
  const address = (req: FastifyRequest) => normalizeIP(String(req.headers['cf-connecting-ip'] ?? req.ip));
  await app.register(rateLimit, { max: 60, timeWindow: MINUTE, keyGenerator: address });

  const refuse = (reply: FastifyReply, status: number, error: string) => reply.code(status).send({ error });
  const signIn = (reply: FastifyReply, player: Player) => {
    const value = token();
    db.addSession(hash(value), player.id, Date.now() + SESSION_TTL);
    reply.setCookie(SESSION, value, cookie(SESSION_TTL));
    return { player: { id: player.id, name: player.name } };
  };

  app.post<{ Body: { email: string } }>('/api/code', body({ email: text(254) }), async (req, reply) => {
    if (!sendCode) return refuse(reply, 503, 'mail');
    const email = normalise(req.body.email);
    const recent = (sends.get(email) ?? []).filter((t) => t > Date.now() - HOUR);
    const limited = recent.length >= 5 || recent.some((t) => t > Date.now() - MINUTE);
    const current = signups.get(req.cookies[SIGNUP]);
    // Every step up to here is the same for an address that is not listed, so the answer gives nothing away.
    if (!limited || current?.email !== email) {
      const id = token(), code = String(randomInt(1_000_000)).padStart(6, '0');
      const send = !limited && emails.includes(email);
      signups.delete(req.cookies[SIGNUP]);
      signups.set(id, { email, hash: send ? sha256(id + code) : null, tries: 0, checked: false }, CODE_TTL);
      reply.setCookie(SIGNUP, id, cookie(2 * CODE_TTL));
      if (!limited) sends.set(email, [...recent, Date.now()], HOUR);
      // After the answer, so the time it takes gives nothing away either.
      if (send) reply.raw.once('finish', () => void sendCode(email, code).catch((err: Error) => app.log.error(`The code for ${email[0]}***${email.slice(email.indexOf('@'))} was not sent: ${err.message}`)));
    }
    return reply.code(204).send();
  });

  app.post<{ Body: { code: string } }>('/api/code/check', body({ code: text(20) }), async (req, reply) => {
    const id = req.cookies[SIGNUP], signup = signups.get(id);
    if (!id || !signup || signup.checked || ++signup.tries > MAX_TRIES) return refuse(reply, 400, 'code');
    if (!signup.hash || !timingSafeEqual(signup.hash, sha256(id + req.body.code))) return refuse(reply, 400, 'code');
    signups.set(id, { ...signup, hash: null, checked: true }, CODE_TTL);
    return { name: db.playerByEmail(signup.email)?.name ?? null };
  });

  app.post<{ Body: { name?: string } }>('/api/passkey/options', async (req, reply) => {
    const signup = signups.get(req.cookies[SIGNUP]);
    if (!signup?.checked) return refuse(reply, 403, 'expired');
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const known = db.playerByEmail(signup.email);
    if (!known && (name.length < 1 || name.length > 20)) return refuse(reply, 400, 'name');
    signup.player = known ?? { id: randomUUID(), email: signup.email, name };
    const options = await generateRegistrationOptions({
      rpName: 'HomeGames',
      rpID: req.site.rpId,
      userID: new Uint8Array(Buffer.from(signup.player.id)),
      userName: signup.email,
      userDisplayName: signup.player.name,
      excludeCredentials: db.passkeysOf(signup.player.id).filter((k) => k.rpId === req.site.rpId),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    signup.challenge = options.challenge;
    return options;
  });

  app.post<{ Body: { response: any } }>('/api/passkey', body({ response: { type: 'object' } }), async (req, reply) => {
    const id = req.cookies[SIGNUP], signup = signups.get(id);
    if (!signup?.player || !signup.challenge) return refuse(reply, 403, 'expired');
    const { player, challenge } = signup;
    signup.challenge = undefined;
    const check = await verifyRegistrationResponse({
      response: req.body.response,
      expectedChallenge: challenge,
      expectedOrigin: req.site.origin,
      expectedRPID: req.site.rpId,
      requireUserVerification: true,
    }).catch(() => null);
    if (!check?.verified) return refuse(reply, 400, 'passkey');
    signups.delete(id);
    // Another browser may have finished for the same address in the meantime.
    const known = db.playerByEmail(player.email);
    if (!known) db.addPlayer(player);
    const owner = known ?? player;
    const { credential } = check.registrationInfo;
    db.addPasskey({ id: credential.id, player: owner.id, rpId: req.site.rpId, publicKey: credential.publicKey, counter: credential.counter, transports: credential.transports ?? [] });
    reply.clearCookie(SIGNUP, cookie(0));
    return signIn(reply, owner);
  });

  app.post('/api/login/options', async (req, reply) => {
    const options = await generateAuthenticationOptions({ rpID: req.site.rpId, userVerification: 'required' });
    const id = token();
    logins.set(id, options.challenge, CHALLENGE_TTL);
    reply.setCookie(LOGIN, id, cookie(CHALLENGE_TTL));
    return options;
  });

  app.post<{ Body: { response: any } }>('/api/login', body({ response: { type: 'object' } }), async (req, reply) => {
    const id = req.cookies[LOGIN], challenge = logins.get(id);
    logins.delete(id);
    const key = typeof req.body.response.id === 'string' ? db.passkey(req.body.response.id) : undefined;
    const player = key && db.players().find((p) => p.id === key.player);
    if (!challenge || !key || !player) return refuse(reply, 400, 'passkey');
    const check = await verifyAuthenticationResponse({
      response: req.body.response,
      expectedChallenge: challenge,
      expectedOrigin: req.site.origin,
      expectedRPID: key.rpId,
      requireUserVerification: true,
      credential: key,
    }).catch(() => null);
    if (!check?.verified) return refuse(reply, 400, 'passkey');
    db.setCounter(key.id, check.authenticationInfo.newCounter);
    return signIn(reply, player);
  });

  // The code is short, so guessing is slow; whoever guesses right only gets to play along. Right codes do not count: a whole party comes in through one address.
  app.post<{ Body: { code: string; name: string } }>('/api/guest', { ...body({ code: text(20), name: text(100) }), config: { rateLimit: { max: 300 } } }, async (req, reply) => {
    const name = req.body.name.trim();
    if (name.length < 1 || name.length > 20) return refuse(reply, 400, 'name');
    const from = address(req), tries = wrong.get(from) ?? 0;
    if (tries >= MAX_WRONG) return refuse(reply, 429, 'busy');
    // Someone with an account comes as themselves, and stays logged in.
    const value = GUEST + token(), me = account(db, req);
    const player = me ? lobby.visit(req.body.code, me.id) : lobby.join(req.body.code, name, hash(value));
    if (!player) {
      wrong.set(from, tries + 1, MINUTE);
      return refuse(reply, 400, 'code');
    }
    if (!me) reply.setCookie(SESSION, value, cookie(DAY));
    return { player: { id: player.id, name: player.name } };
  });

  app.post<{ Body: { device?: unknown } | undefined }>('/api/logout', async (req, reply) => {
    const value = req.cookies[SESSION], player = sessionPlayer(db, lobby, req), device = req.body?.device;
    if (value) db.dropSession(hash(value));
    // Nothing may arrive on a device after its player logged out here.
    if (player && typeof device === 'string') {
      db.dropDevice(device, player.id);
      lobby.refresh();
    }
    if (player) lobby.signOut(player.id);
    reply.clearCookie(SESSION, cookie(0));
    return reply.code(204).send();
  });
}
