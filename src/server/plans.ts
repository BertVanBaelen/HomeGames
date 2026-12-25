import { randomUUID } from 'node:crypto';
import { title } from '../shared/games/index.ts';
import type { Choice, PushMessage } from '../shared/protocol.ts';
import type { Db, Plan } from './db.ts';

export type Notify = (to: string, message: PushMessage) => void;
/** How long before the hour the reminder goes out, and how long after it a plan is still there. */
export const REMIND_MS = 5 * 60_000, KEEP_MS = 15 * 60_000;

const running = (plan: Plan) => plan.state === 'open' || plan.state === 'accepted';
const both = (plan: Plan) => [plan.from, plan.to];
const partner = (plan: Plan, id: string) => (plan.from === id ? plan.to : plan.from);

/** Invites for a game later on: who may do what with them, and when a reminder goes out. */
export class Plans {
  #db: Db;
  #notify: Notify;

  constructor(db: Db, notify: Notify) {
    this.#db = db;
    this.#notify = notify;
  }

  /** False when these two have a running plan already. */
  add(from: string, to: string, { game, region, type }: Choice, minutes: number): boolean {
    if (this.#db.plans().some((p) => running(p) && both(p).includes(from) && both(p).includes(to))) return false;
    const plan: Plan = { id: randomUUID(), from, to, game, region, type, at: Date.now() + minutes * 60_000, state: 'open', reminded: false, viewer: null };
    this.#db.savePlan(plan);
    this.#tell(plan, to, 'invite');
    return true;
  }

  /** These all return the players who see something change, or null when it no longer holds. */
  answer(by: string, id: string, yes: boolean): string[] | null {
    const plan = this.#find(id);
    if (plan?.state !== 'open' || plan.to !== by || Date.now() >= plan.at) return null;
    if (yes) this.#db.savePlan({ ...plan, state: 'accepted', reminded: plan.at - Date.now() <= REMIND_MS });
    else this.#db.savePlan({ ...plan, state: 'declined', viewer: plan.from });
    this.#tell(plan, plan.from, yes ? 'accepted' : 'declined');
    return both(plan);
  }

  cancel(by: string, id: string): string[] | null {
    const plan = this.#find(id);
    // Who was asked and has not answered yet says no instead.
    const may = plan && (plan.state === 'accepted' ? both(plan).includes(by) : plan.state === 'open' && plan.from === by);
    if (!may) return null;
    const other = partner(plan, by);
    this.#db.savePlan({ ...plan, state: 'cancelled', viewer: other });
    this.#tell(plan, other, 'cancelled');
    return both(plan);
  }

  dismiss(by: string, id: string): string[] | null {
    const plan = this.#find(id);
    if (!plan || running(plan) || plan.viewer !== by) return null;
    this.#db.dropPlan(id);
    return [by];
  }

  /** An accepted plan of this player, which is all that can be started. */
  ready(by: string, id: string): Plan | null {
    const plan = this.#find(id);
    return plan?.state === 'accepted' && both(plan).includes(by) ? plan : null;
  }

  remove(id: string) {
    this.#db.dropPlan(id);
  }

  of(player: string): Plan[] {
    return this.#db.plans().filter((p) => (running(p) ? both(p).includes(player) : p.viewer === player));
  }

  /** What the clock does: remind, give up on an answer, and clean up. */
  tick(): string[] {
    const now = Date.now(), changed = new Set<string>();
    for (const plan of this.#db.plans()) {
      if (now >= plan.at + KEEP_MS) {
        this.#db.dropPlan(plan.id);
        both(plan).forEach((id) => changed.add(id));
      } else if (plan.state === 'open' && now >= plan.at) {
        this.#db.savePlan({ ...plan, state: 'unanswered', viewer: plan.from });
        this.#tell(plan, plan.from, 'unanswered');
        both(plan).forEach((id) => changed.add(id));
      } else if (plan.state === 'accepted' && !plan.reminded && now >= plan.at - REMIND_MS && now < plan.at) {
        // Saved first: after a crash one reminder too few is better than one too many.
        this.#db.savePlan({ ...plan, reminded: true });
        for (const id of both(plan)) this.#tell(plan, id, 'reminder');
      }
    }
    return [...changed];
  }

  #find = (id: string) => this.#db.plans().find((p) => p.id === id);

  #tell(plan: Plan, to: string, kind: PushMessage['kind']) {
    const name = this.#db.players().find((p) => p.id === partner(plan, to))?.name ?? 'Iemand';
    this.#notify(to, { kind, plan: plan.id, name, title: title(plan), at: plan.at });
  }
}
