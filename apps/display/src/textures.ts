import Phaser from 'phaser';
import { SLOT_IDS, SLOTS, type SlotShape } from '@kiosk/shared';

export const PLAYER_SIZE = 130;

export const shapeKey = (slot: string) => `shape-${slot}`;

/** Draws one filled shape with a white outline, centred in a size×size box. */
function drawShape(g: Phaser.GameObjects.Graphics, shape: SlotShape, size: number, colour: number) {
  const c = size / 2;
  const r = size / 2 - 8; // leave room for the outline
  g.fillStyle(colour, 1);
  g.lineStyle(8, 0xffffff, 1);

  switch (shape) {
    case 'circle':
      g.fillCircle(c, c, r);
      g.strokeCircle(c, c, r);
      break;
    case 'square': {
      const s = r * 1.7;
      g.fillRoundedRect(c - s / 2, c - s / 2, s, s, 14);
      g.strokeRoundedRect(c - s / 2, c - s / 2, s, s, 14);
      break;
    }
    case 'triangle': {
      const pts = [0, 1, 2].map((i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
        return new Phaser.Math.Vector2(c + r * Math.cos(a), c + r * 1.05 * Math.sin(a) + r * 0.15);
      });
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
      break;
    }
    case 'star': {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.5;
        return new Phaser.Math.Vector2(c + rr * Math.cos(a), c + rr * Math.sin(a));
      });
      g.fillPoints(pts, true);
      g.strokePoints(pts, true);
      break;
    }
  }
}

/** Generates `shape-P1`..`shape-P4` textures once. */
export function createPlayerTextures(scene: Phaser.Scene) {
  for (const id of SLOT_IDS) {
    if (scene.textures.exists(shapeKey(id))) continue;
    const s = SLOTS[id];
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    drawShape(g, s.shape, PLAYER_SIZE, s.colourNum);
    g.generateTexture(shapeKey(id), PLAYER_SIZE, PLAYER_SIZE);
    g.destroy();
  }
}
