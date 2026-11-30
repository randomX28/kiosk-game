import { getGame, type ControllerLayout, type Input } from '@kiosk/shared';

/** How each controller layout's buttons are pressed by a CPU, and how often (ms). */
const BUTTONS: Partial<Record<ControllerLayout, { ids: string[]; every: [number, number] }>> = {
  oneButton: { ids: ['a'], every: [350, 1100] },
  dpad: { ids: ['up', 'down', 'left', 'right'], every: [400, 1500] },
  choice4: { ids: ['a', 'b', 'c', 'd'], every: [2500, 6000] },
  joystickFire: { ids: ['fire'], every: [500, 1300] },
};

interface CpuState {
  axis: { x: number; y: number };
  nextSteer: number;
  nextPress: number;
}

/**
 * Plays for CPU players (plan §9). It doesn't see the game, so it plays like an
 * eager beginner: wanders with the joystick, keeps drifting back towards the
 * middle, and presses the game's buttons now and then. Good enough to give a
 * lone player someone to play against.
 */
export class CpuDriver {
  private cpus = new Map<string, CpuState>();

  constructor(private readonly random: () => number = Math.random) {}

  /** Inputs to send this tick (call about every 40 ms while PLAYING). */
  tick(now: number, gameId: string, cpuIds: string[]): { playerId: string; input: Input }[] {
    const layout = getGame(gameId)?.controller ?? 'joystick';
    const out: { playerId: string; input: Input }[] = [];
    for (const id of [...this.cpus.keys()]) if (!cpuIds.includes(id)) this.cpus.delete(id);

    for (const id of cpuIds) {
      let s = this.cpus.get(id);
      if (!s) {
        s = { axis: { x: 0, y: 0 }, nextSteer: now, nextPress: now + 800 };
        this.cpus.set(id, s);
      }
      if (layout !== 'oneButton' && layout !== 'choice4' && layout !== 'dpad') {
        if (now >= s.nextSteer) {
          s.nextSteer = now + 400 + this.random() * 1200;
          const a = this.random() * Math.PI * 2;
          const f = 0.55 + this.random() * 0.45;
          s.axis = { x: round(Math.cos(a) * f), y: round(Math.sin(a) * f) };
        }
        out.push({ playerId: id, input: { type: 'axis', ...s.axis } });
      }
      const b = BUTTONS[layout];
      if (b && now >= s.nextPress) {
        const [lo, hi] = b.every;
        s.nextPress = now + lo + this.random() * (hi - lo);
        const btn = b.ids[Math.floor(this.random() * b.ids.length)]!;
        out.push({ playerId: id, input: { type: 'btn', id: btn, down: true } });
        out.push({ playerId: id, input: { type: 'btn', id: btn, down: false } });
      }
    }
    return out;
  }
}

const round = (n: number) => Math.round(n * 100) / 100;
