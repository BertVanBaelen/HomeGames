import { apply } from '../shared/changes.ts';
import type { Snapshot, ToClient } from '../shared/protocol.ts';

/** For the tests: what everyone has on screen after the messages of the server, just like a page works it out. */
export function screens() {
  const inbox: Record<string, ToClient[]> = {}, seen: Record<string, Snapshot> = {};
  /** How many characters went out. */
  const sent = { size: 0, messages: 0 };
  const send = (id: string, msg: ToClient) => {
    const text = JSON.stringify(msg), copy: ToClient = JSON.parse(text);
    sent.size += text.length;
    sent.messages++;
    (inbox[id] ??= []).push(copy);
    if (copy.t === 'state') seen[id] = copy;
    if (copy.t === 'change') seen[id] = apply(seen[id], copy.change);
  };
  return { inbox, sent, send, last: (id: string) => seen[id], notices: (id: string) => (inbox[id] ?? []).flatMap((m) => (m.t === 'notice' ? [m.text] : [])) };
}
