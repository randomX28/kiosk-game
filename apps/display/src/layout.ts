import type { Corner } from '@kiosk/shared';

export const W = 1080;
export const H = 1920;
export const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

/** Playable area in the Game scene: HUD rows above and below it. */
export const ARENA = { x: 40, y: 260, w: W - 80, h: H - 260 - 260 };
export type Arena = typeof ARENA;

/** Spawn points, one per player corner (plan §7 design notes). */
export function spawnPoint(corner: Corner, arena: Arena = ARENA, inset = 180) {
  const left = corner.endsWith('left');
  const top = corner.startsWith('top');
  return {
    x: left ? arena.x + inset : arena.x + arena.w - inset,
    y: top ? arena.y + inset : arena.y + arena.h - inset,
  };
}

export const text = (size: number, color = '#ffffff', bold = true) => ({
  fontFamily: FONT,
  fontSize: `${size}px`,
  fontStyle: bold ? 'bold' : 'normal',
  color,
});
