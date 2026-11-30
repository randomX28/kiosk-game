import type { GameModule } from './GameModule';
import { SumoBumpers } from './sumo-bumpers/SumoBumpers';
import { WarmUp } from './warm-up/WarmUp';

/** Display-side implementations, keyed by game id from the shared registry. */
const MODULES: Record<string, () => GameModule> = {
  'warm-up': () => new WarmUp(),
  'sumo-bumpers': () => new SumoBumpers(),
};

export function createModule(gameId: string): GameModule {
  return (MODULES[gameId] ?? MODULES['warm-up']!)();
}
