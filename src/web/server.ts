import { useCallback, useEffect, useRef, useState } from 'react';
import { apply } from '../shared/changes.ts';
import type { Notice, Snapshot, ToClient, ToServer } from '../shared/protocol.ts';

const ERRORS: Record<string, string> = {
  code: 'Die code klopt niet of is niet meer geldig.',
  expired: 'Dat duurde te lang. Vraag een nieuwe code.',
  name: 'Kies een naam van 1 tot 20 tekens.',
  passkey: 'Deze passkey werkt hier niet. Vraag een nieuwe code aan.',
  mail: 'Aanmelden kan nog niet. De beheerder moet eerst de mail instellen.',
  busy: 'Even rustig aan. Probeer het over een minuut opnieuw.',
};

/** Its message can be shown to the player. */
export class Problem extends Error {}

export async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, init).catch(() => null);
  if (!res) throw new Problem('Geen verbinding. Probeer het opnieuw.');
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Problem(ERRORS[data?.error] ?? 'Er ging iets mis. Probeer het opnieuw.');
  return data;
}
export const post = (url: string, body: object = {}) =>
  request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export interface Session {
  player: { id: string; name: string } | null;
  signup: boolean;
  /** True for a guest whose visit is over. */
  ended: boolean;
}
/** A server that takes this long counts as no connection. */
const PATIENCE_MS = 4_000;
export const getSession = async (): Promise<Session> => (await request('/api/session', { signal: AbortSignal.timeout(PATIENCE_MS) })) ?? Promise.reject(new Problem());

export type Send = (msg: ToServer) => void;

/** The server pings every 5 seconds, so a longer silence means the line is dead. */
const SILENT_MS = 12_000;

/** The live connection. It reconnects by itself, and calls `onSignedOut` when the session is gone. `connected` is null during the first attempt. */
export function useServer(onSignedOut: () => void, offline: boolean) {
  const [state, setState] = useState<Snapshot | null>(null);
  const [connected, setConnected] = useState<boolean | null>(offline ? false : null);
  const [notice, setNotice] = useState<(Notice & { key: number }) | null>(null);
  const socket = useRef<WebSocket | null>(null);
  /** The game you left while there was no connection, and what else the server still has to hear. */
  const left = useRef<string | null>(null), late = useRef<ToServer[]>([]);

  useEffect(() => {
    let heard = 0, tries = 0, retry = 0, stopped = false;
    const open = () => {
      const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/ws?changes`);
      /** What this line told so far. */
      let held: Snapshot | null = null;
      socket.current = ws;
      heard = Date.now();
      ws.onmessage = (e) => {
        heard = Date.now();
        const msg: ToClient = JSON.parse(e.data);
        if (msg.t === 'ping') ws.send('{"t":"pong"}');
        else if (msg.t === 'notice') setNotice({ ...msg, key: heard });
        else if (msg.t === 'bye') onSignedOut();
        else {
          const now: Snapshot = msg.t === 'state' ? msg : apply(held, msg.change);
          held = now;
          if (now.room && now.room.id === left.current) return ws.send('{"t":"leave"}');
          for (const msg of late.current.splice(0)) ws.send(JSON.stringify(msg));
          tries = 0;
          setState(now);
          setConnected(true);
        }
      };
      ws.onclose = again;
    };
    const again = () => {
      if (stopped) return;
      setConnected(false);
      // The server ends it as well, unless you said yes in a group.
      setState((s) => s && { ...s, invite: s.invite?.dir === 'in' && s.invite.people ? s.invite : null });
      retry = window.setTimeout(async () => {
        const session = await getSession().catch(() => null);
        if (stopped) return;
        if (session && !session.player) onSignedOut();
        else open();
      }, Math.min(8000, 400 * 2 ** tries++));
    };
    const drop = () => {
      const ws = socket.current;
      if (!ws || ws.readyState > WebSocket.OPEN) return;
      ws.onclose = ws.onmessage = null;
      ws.close();
      again();
    };
    const check = () => {
      if (!document.hidden && Date.now() - heard >= SILENT_MS) drop();
    };
    open();
    const slow = window.setTimeout(() => setConnected((c) => c ?? false), PATIENCE_MS);
    const watch = window.setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('offline', drop);
    return () => {
      stopped = true;
      clearInterval(watch);
      clearTimeout(slow);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('offline', drop);
      socket.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const hide = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(hide);
  }, [notice]);

  const send = useCallback<Send>((msg) => {
    if (socket.current?.readyState === WebSocket.OPEN) return socket.current.send(JSON.stringify(msg));
    if (msg.t === 'home' || (msg.t === 'answer' && !msg.yes)) {
      late.current.push(msg);
      setState((s) => s && { ...s, [msg.t === 'home' ? 'host' : 'invite']: null });
    }
    if (msg.t !== 'leave') return;
    setState((s) => {
      left.current = s?.room?.id ?? left.current;
      return s && { ...s, room: null };
    });
  }, []);
  const say = (text: string) => setNotice({ t: 'notice', text, key: Date.now() });
  return { state, connected, notice, say, send };
}
