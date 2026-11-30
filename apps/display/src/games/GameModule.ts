import type Phaser from 'phaser';
import type { Input, RosterEntry } from '@kiosk/shared';
import type { Arena } from '../layout';

/**
 * One game, running inside the generic Game scene (plan §5.3).
 * The scene owns the HUD, timer, countdown and pause overlay; a module only
 * owns its arena contents and scoring.
 */
export interface GameModule {
  id: string;
  /** Build the arena. Called once when the round's Game scene starts. */
  create(scene: Phaser.Scene, arena: Arena): void;
  /** Spawn a sprite in the slot colour with a name tag. `score` restores it after a display restart. */
  addPlayer(p: RosterEntry): void;
  removePlayer(id: string): void;
  /** Status/name changed (e.g. disconnected → fade out during the grace period). */
  updatePlayer(p: RosterEntry): void;
  onInput(id: string, input: Input): void;
  /** Freeze physics, timers and animations (countdown, admin pause). */
  setPaused(paused: boolean): void;
  update(time: number, delta: number): void;
  /** Live scores, polled for the HUD and sent to the server about once a second. */
  getScores(): Record<string, number>;
  /** Final scores at time-up. */
  onTimeUp(): Record<string, number>;
  /**
   * Remove everything the module added. Not needed when the scene shuts down
   * (Phaser clears the scene itself); for switching modules within a scene.
   */
  destroy(): void;
}
