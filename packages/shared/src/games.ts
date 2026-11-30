export const CONTROLLER_LAYOUTS = [
  'oneButton',
  'joystick',
  'dpad',
  'joystickFire',
  'joystickDash',
  'choice4',
] as const;
export type ControllerLayout = (typeof CONTROLLER_LAYOUTS)[number];

export interface GameInfo {
  id: string;
  name: string;
  controller: ControllerLayout;
  players: { min: number; max: number };
  teams: boolean;
  /** Built and playable on the display (the rest are on the roadmap) */
  available: boolean;
}

/** Game registry (plan §7). */
export const GAMES = [
  // Simple "move around" warm-up used to test the round flow before real games exist
  {
    id: 'warm-up',
    name: 'Warm-up',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: false,
    available: true,
  },
  {
    id: 'sumo-bumpers',
    name: 'Sumo Bumpers',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
  },
  {
    id: 'paint-arena',
    name: 'Paint Arena',
    controller: 'joystick',
    players: { min: 2, max: 4 },
    teams: true,
    available: false,
  },
  {
    id: 'tower-race',
    name: 'Tower Race',
    controller: 'oneButton',
    players: { min: 2, max: 4 },
    teams: false,
    available: false,
  },
  {
    id: 'quiz-battle',
    name: 'Quiz Battle',
    controller: 'choice4',
    players: { min: 2, max: 4 },
    teams: true,
    available: false,
  },
] as const satisfies readonly GameInfo[];

export type GameId = (typeof GAMES)[number]['id'];
export const GAME_IDS = GAMES.map((g) => g.id) as [GameId, ...GameId[]];
export const DEFAULT_GAME: GameId = 'sumo-bumpers';

export function getGame(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}
