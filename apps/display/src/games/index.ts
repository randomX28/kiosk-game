import type { GameModule } from './GameModule';
import { AirHockey } from './air-hockey/AirHockey';
import { CoinRush } from './coin-rush/CoinRush';
import { LightCycles } from './light-cycles/LightCycles';
import { PaintArena } from './paint-arena/PaintArena';
import { QuizBattle } from './quiz-battle/QuizBattle';
import { SumoBumpers } from './sumo-bumpers/SumoBumpers';
import { TankBattle } from './tank-battle/TankBattle';
import { TowerRace } from './tower-race/TowerRace';
import { WarmUp } from './warm-up/WarmUp';

/** Display-side implementations, keyed by game id from the shared registry. */
const MODULES: Record<string, () => GameModule> = {
  'warm-up': () => new WarmUp(),
  'sumo-bumpers': () => new SumoBumpers(),
  'paint-arena': () => new PaintArena(),
  'tower-race': () => new TowerRace(),
  'quiz-battle': () => new QuizBattle(),
  'air-hockey': () => new AirHockey(),
  'light-cycles': () => new LightCycles(),
  'tank-battle': () => new TankBattle(),
  'coin-rush': () => new CoinRush(),
};

export function createModule(gameId: string): GameModule {
  return (MODULES[gameId] ?? MODULES['warm-up']!)();
}

/** Ids with a display implementation (checked against the shared registry in tests). */
export const MODULE_IDS = Object.keys(MODULES);
