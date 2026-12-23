import { DatabaseSync } from 'node:sqlite';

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
      hash TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, expires INTEGER NOT NULL);`);
  db.prepare('DELETE FROM players WHERE email NOT IN (SELECT value FROM json_each(?))').run(JSON.stringify(emails));
  db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());

  const passkey = (r: any): Passkey => ({ id: r.id, player: r.player, rpId: r.rp_id, publicKey: r.public_key, counter: r.counter, transports: JSON.parse(r.transports) });
  return {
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
