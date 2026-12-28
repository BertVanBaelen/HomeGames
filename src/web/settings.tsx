import { useState } from 'react';
import { games } from '../shared/games/index.ts';
import { CLASSIC, typeOf } from '../shared/games/types.ts';
import { GAMES, type GameId } from '../shared/protocol.ts';
import { Modal } from './ui.tsx';

interface Switches {
  tips: boolean;
  sort: boolean;
  confirm: boolean;
  calm: boolean;
}
/** What a player chose for a game: the version to start, and what only this player notices. */
export interface Settings extends Switches {
  type: string;
}
type Options = Partial<Record<keyof Switches, { name: string; on: boolean }>>;
const DECIDE = { name: 'Vakken die het spel kunnen beslissen lichten op', on: false };
const AREA = { name: 'Tip: in welk werelddeel of welke regio het land ligt', on: false };
/** The switches of every game, and how they are until someone changes them. */
const OPTIONS: Record<GameId, Options> = {
  oxo: { tips: DECIDE },
  uno: { tips: { name: 'Speelbare kaarten springen omhoog', on: true }, sort: { name: 'Kaarten sorteren op kleur', on: false } },
  vier: { tips: DECIDE },
  zeeslag: { tips: { name: 'Vakken waar geen schip meer past, worden donker', on: false }, confirm: { name: 'Twee keer tikken om te schieten', on: false } },
  minigolf: { tips: { name: 'Richtlijn: waar je bal eerst naartoe rolt', on: true }, calm: { name: 'Rustige camera van bovenaf', on: false } },
  vlaggen: { tips: AREA, confirm: { name: 'Twee keer tikken om te antwoorden', on: false } },
  landen: { tips: AREA, confirm: { name: 'Eerst bevestigen met “Dit is het”', on: true } },
};

/** Kept on this device for each player, so it also works without a connection. */
export function useSettings(who: string) {
  const key = `settings:${who}`;
  const [saved, setSaved] = useState<Partial<Record<GameId, Partial<Settings>>>>(() => JSON.parse(localStorage.getItem(key) ?? '{}'));
  return {
    of(game: GameId): Settings {
      const { tips, sort, confirm, calm } = OPTIONS[game], mine = saved[game];
      const type = mine?.type && Object.hasOwn(games[game].types, mine.type) ? mine.type : CLASSIC;
      return { tips: tips?.on ?? false, sort: sort?.on ?? false, confirm: confirm?.on ?? false, calm: calm?.on ?? false, ...mine, type };
    },
    change(game: GameId, change: Partial<Settings>) {
      const next = { ...saved, [game]: { ...saved[game], ...change } };
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
    },
  };
}

export const Sliders = () => (
  <svg aria-hidden="true" className="shrink-0" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M4 7h9m6 0h1M4 17h1m6 0h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" />
  </svg>
);

/** The settings of one game. During a game its version is fixed, so then `playing` tells which one it is. */
export function SettingsModal({ game, playing, open, settings, onChange, onClose }: { game: GameId; playing?: string; open: boolean; settings: Settings; onChange: (change: Partial<Settings>) => void; onClose: () => void }) {
  const { types } = games[game], now = typeOf(types, playing);
  return (
    <Modal open={open} label={`Instellingen van ${GAMES[game]}`} onClose={onClose}>
      <h2 className="text-3xl font-semibold">{GAMES[game]}</h2>
      {playing && <p className="rounded-3xl bg-base-200 px-4 py-3"><strong>{now.name}.</strong> {now.about}</p>}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-extrabold">Enkel voor jou</legend>
        {(Object.entries(OPTIONS[game]) as [keyof Switches, { name: string }][]).map(([key, { name }]) => (
          <label key={key} className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
            {name}
            <input type="checkbox" role="switch" className="toggle toggle-lg shrink-0 border-[#5b6488] checked:border-[#0f7a50] checked:bg-[#0f7a50] checked:text-white" checked={settings[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
          </label>
        ))}
      </fieldset>
      {!playing && (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-extrabold">Welke versie?</legend>
          {Object.entries(types).map(([id, { name, about }]) => (
            <label key={id} className="flex cursor-pointer items-center gap-4 rounded-3xl border-4 border-base-200 bg-base-200 px-4 py-2 transition-colors has-checked:border-secondary has-checked:bg-base-100">
              <input type="radio" name="type" className="radio radio-secondary shrink-0" checked={settings.type === id} onChange={() => onChange({ type: id })} />
              <span><strong className="font-display block text-xl font-semibold">{name}</strong>{about}</span>
            </label>
          ))}
        </fieldset>
      )}
      <button type="button" className="btn btn-primary push btn-xl border-0" onClick={onClose}>Klaar</button>
    </Modal>
  );
}
