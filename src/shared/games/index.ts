import type { GameId } from '../protocol.ts';
import { landen } from './landen.ts';
import { oxo } from './oxo.ts';
import type { Game } from './types.ts';
import { uno } from './uno.ts';
import { vier } from './vier.ts';
import { vlaggen } from './vlaggen.ts';
import { zeeslag } from './zeeslag.ts';

// Each game only ever gets back the state it made itself, so the state type can stay open here.
export const games: Record<GameId, Game<any>> = { oxo, uno, vier, zeeslag, vlaggen, landen };
