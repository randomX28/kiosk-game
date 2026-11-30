import type Phaser from 'phaser';
import { teamOf, type SlotId } from '@kiosk/shared';
import { store } from '../net';
import { text } from '../layout';
import { PLAYER_SIZE } from '../textures';

/** Player name tag: white bold text with a dark outline, drawn above sprites. */
export function makeTag(scene: Phaser.Scene, name: string) {
  return scene.add
    .text(0, 0, name, { ...text(38), stroke: '#000', strokeThickness: 8 })
    .setOrigin(0.5, 1)
    .setDepth(10);
}

/** Put the tag above the sprite, or below it when there's no room above `minY`. */
export function placeTag(
  tag: Phaser.GameObjects.Text,
  x: number,
  y: number,
  minY: number,
  size = PLAYER_SIZE,
) {
  const above = y - size / 2 - tag.height - 12 >= minY;
  tag.setOrigin(0.5, above ? 1 : 0).setPosition(x, y + (above ? -1 : 1) * (size / 2 + 12));
}

/** Floating text that rises and fades out ("+1 KO"). */
export function popText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  msg: string,
  colour = '#ffffff',
  size = 56,
) {
  const t = scene.add
    .text(x, y, msg, { ...text(size, colour), stroke: '#000', strokeThickness: 10 })
    .setOrigin(0.5)
    .setDepth(25);
  scene.tweens.add({
    targets: t,
    y: y - 120,
    alpha: 0,
    duration: 1100,
    ease: 'Cubic.easeOut',
    onComplete: () => t.destroy(),
  });
}

/** True in a 2v2 round when both slots are on the same team (no friendly fire, shared paint). */
export function sameTeam(a: SlotId, b: SlotId): boolean {
  return Boolean(store.round?.teams) && teamOf(a) === teamOf(b);
}

/** Is this round 2v2? */
export const teamRound = () => Boolean(store.round?.teams);
