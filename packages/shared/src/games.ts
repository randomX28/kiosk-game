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
  /** One-line rules, shown in the lobby and on the phone */
  howTo: string;
  /** Teammates share one score (Air Hockey): a tie at the top is a team win */
  sharedTeamScore?: boolean;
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
    howTo: 'Move around and get used to the controls',
  },
  {
    id: 'sumo-bumpers',
    name: 'Sumo Bumpers',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
    howTo: 'Push the others off the shrinking platform',
  },
  {
    id: 'paint-arena',
    name: 'Paint Arena',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
    howTo: 'Paint the floor in your colour. Most floor wins',
  },
  {
    id: 'tower-race',
    name: 'Tower Race',
    controller: 'oneButton',
    players: { min: 1, max: 4 },
    teams: false,
    available: true,
    howTo: 'Tap to jump through the gap above you. Climb highest',
  },
  {
    id: 'quiz-battle',
    name: 'Quiz Battle',
    controller: 'choice4',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
    howTo: 'Answer on your phone. Fast and right scores most',
  },
  {
    id: 'air-hockey',
    name: 'Air Hockey',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
    howTo: "Hit the puck into the other team's goal",
  },
  {
    id: 'light-cycles',
    name: 'Light Cycles',
    controller: 'dpad',
    players: { min: 1, max: 4 },
    teams: false,
    available: true,
    howTo: 'Turn to dodge every trail. Last one riding scores',
  },
  {
    id: 'tank-battle',
    name: 'Tank Battle',
    controller: 'joystickFire',
    players: { min: 1, max: 4 },
    teams: true,
    available: true,
    howTo: 'Drive and FIRE. One point per hit',
  },
  {
    id: 'coin-rush',
    name: 'Coin Rush',
    controller: 'joystick',
    players: { min: 1, max: 4 },
    teams: false,
    available: true,
    howTo: 'Grab coins, dodge bombs. Bombs knock coins loose',
  },
] as const satisfies readonly GameInfo[];

export type GameId = (typeof GAMES)[number]['id'];
export const GAME_IDS = GAMES.map((g) => g.id) as [GameId, ...GameId[]];
export const DEFAULT_GAME: GameId = 'sumo-bumpers';

/** The game after `id` in the list, for "cycle games" (only playable ones, no warm-up). */
export function nextGame(id: string): GameId {
  const list = GAMES.filter((g) => g.available && g.id !== 'warm-up');
  const i = list.findIndex((g) => g.id === id);
  return list[(i + 1) % list.length]!.id;
}

export function getGame(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id);
}
