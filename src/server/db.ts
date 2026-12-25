import { DatabaseSync } from 'node:sqlite';
import type { Choice, PlanState } from '../shared/protocol.ts';

export interface Player {
  id: string;
  email: string;
  name: string;
}
export interface Passkey {
  id: string;
  player: string;
  rpId: string;
  publicKey: Uint8Array<ArrayBuffer>;
  counter: number;
  transports: string[];
}
/** An invite for a game later on. */
export interface Plan extends Choice {
  id: string;
  from: string;
  to: string;
  at: number;
  state: PlanState;
  reminded: boolean;
  /** Who still sees it after it ended. */
  viewer: string | null;
}
export type Db = ReturnType<typeof openDb>;

/** Opens the database and removes everyone whose address is no longer listed. */
export function openDb(file: string, emails: string[]) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS passkeys (
      id TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      rp_id TEXT NOT NULL, public_key BLOB NOT NULL, counter INTEGER NOT NULL, transports TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY, sender TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      receiver TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, game TEXT NOT NULL, region TEXT, type TEXT NOT NULL,
      at INTEGER NOT NULL, state TEXT NOT NULL, reminded INTEGER NOT NULL, viewer TEXT);`);
  db.prepare('DELETE FROM players WHERE email NOT IN (SELECT value FROM json_each(?))').run(JSON.stringify(emails));
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());

  const passkey = (r: any): Passkey => ({ id: r.id, player: r.player, rpId: r.rp_id, publicKey: r.public_key, counter: r.counter, transports: JSON.parse(r.transports) });
  const plan = (r: any): Plan => ({ id: r.id, from: r.sender, to: r.receiver, game: r.game, region: r.region, type: r.type, at: r.at, state: r.state, reminded: r.reminded === 1, viewer: r.viewer });
  return {
    plans: () => db.prepare('SELECT * FROM plans ORDER BY at, id').all().map(plan),
    savePlan: (p: Plan) =>
      void db.prepare('INSERT OR REPLACE INTO plans VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(p.id, p.from, p.to, p.game, p.region, p.type, p.at, p.state, p.reminded ? 1 : 0, p.viewer),
    dropPlan: (id: string) => void db.prepare('DELETE FROM plans WHERE id = ?').run(id),
    players: () => db.prepare('SELECT * FROM players ORDER BY name').all() as unknown as Player[],
    playerByEmail: (email: string) => db.prepare('SELECT * FROM players WHERE email = ?').get(email) as Player | undefined,
    addPlayer: (p: Player) => void db.prepare('INSERT INTO players (id, email, name) VALUES (?, ?, ?)').run(p.id, p.email, p.name),
    passkey(id: string) {
      const row = db.prepare('SELECT * FROM passkeys WHERE id = ?').get(id);
      return row && passkey(row);
    },
    passkeysOf: (player: string) => db.prepare('SELECT * FROM passkeys WHERE player = ?').all(player).map(passkey),
    addPasskey: (k: Passkey) =>
      void db.prepare('INSERT INTO passkeys VALUES (?, ?, ?, ?, ?, ?)').run(k.id, k.player, k.rpId, k.publicKey, k.counter, JSON.stringify(k.transports)),
    setCounter: (id: string, counter: number) => void db.prepare('UPDATE passkeys SET counter = ? WHERE id = ?').run(counter, id),
    addSession: (hash: string, player: string, expires: number) => void db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(hash, player, expires),
    sessionPlayer: (hash: string) =>
      db.prepare('SELECT p.* FROM sessions s JOIN players p ON p.id = s.player WHERE s.hash = ? AND s.expires > ?').get(hash, Date.now()) as Player | undefined,
    dropSession: (hash: string) => void db.prepare('DELETE FROM sessions WHERE hash = ?').run(hash),
    close: () => db.close(),
  };
}
