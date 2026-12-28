import { GAMES, type Choice, type GameId } from '../protocol.ts';
import { WORLD } from '../regions.ts';
import { landen } from './landen.ts';
import { minigolf } from './minigolf.ts';
import { oxo } from './oxo.ts';
import { CLASSIC, typeOf, type Game } from './types.ts';
import { uno } from './uno.ts';
import { vier } from './vier.ts';
import { vlaggen } from './vlaggen.ts';
import { zeeslag } from './zeeslag.ts';

// Each game only ever gets back the state it made itself, so the state type can stay open here.
export const games: Record<GameId, Game<any>> = { oxo, uno, vier, zeeslag, minigolf, vlaggen, landen };

/** What is special about a game: part of the world and version, when they are not the usual ones. */
export const special = ({ game, region, type }: Choice) => [region !== WORLD && region, type !== CLASSIC && typeOf(games[game].types, type).name].filter(Boolean).join(', ');
/** The name of a game with what is special about it. */
export const title = (choice: Choice) => GAMES[choice.game] + (special(choice) && ` (${special(choice)})`);
