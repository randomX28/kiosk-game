export const SLOT_IDS = ['P1', 'P2', 'P3', 'P4'] as const;
export type SlotId = (typeof SLOT_IDS)[number];

export type SlotShape = 'circle' | 'square' | 'triangle' | 'star';
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface SlotStyle {
  id: SlotId;
  name: string;
  /** CSS hex colour, e.g. '#e53935' */
  colour: string;
  /** Same colour as a number, for Phaser */
  colourNum: number;
  /** Shape marker so players can be told apart without relying on colour */
  shape: SlotShape;
  /** Spawn point and HUD corner */
  corner: Corner;
}

export const SLOTS: Record<SlotId, SlotStyle> = {
  P1: {
    id: 'P1',
    name: 'Red',
    colour: '#e53935',
    colourNum: 0xe53935,
    shape: 'circle',
    corner: 'top-left',
  },
  P2: {
    id: 'P2',
    name: 'Blue',
    colour: '#1e88e5',
    colourNum: 0x1e88e5,
    shape: 'square',
    corner: 'top-right',
  },
  P3: {
    id: 'P3',
    name: 'Yellow',
    colour: '#fdd835',
    colourNum: 0xfdd835,
    shape: 'triangle',
    corner: 'bottom-left',
  },
  P4: {
    id: 'P4',
    name: 'Green',
    colour: '#43a047',
    colourNum: 0x43a047,
    shape: 'star',
    corner: 'bottom-right',
  },
};
