import Phaser from 'phaser';
import type { RoundInfo, RoundState } from '@kiosk/shared';
import { bus, store } from './net';
import { GameScene } from './scenes/Game';
import { LobbyScene } from './scenes/Lobby';
import { ResultsScene } from './scenes/Results';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0b0d17',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1080,
    height: 1920,
  },
  physics: {
    default: 'arcade',
    arcade: { debug: false },
  },
  // Lobby first; the director below switches as the round state changes
  scene: [LobbyScene, GameScene, ResultsScene],
});

// ---------- director: round state → scene (plan §3.3) ----------

const sceneFor = (s: RoundState) =>
  s === 'LOBBY' ? 'Lobby' : s === 'RESULTS' ? 'Results' : 'Game';

function direct(r: RoundInfo) {
  const target = sceneFor(r.state);
  const active = game.scene.getScenes(true)[0];
  if (!active || active.scene.key === target) return;
  // Leaving a round: the Game scene sends final scores first (time-up handshake)
  if (active instanceof GameScene) active.finish(r.state === 'RESULTS');
  active.scene.start(target);
}

bus.on('round', direct);
game.events.once(Phaser.Core.Events.READY, () => store.round && direct(store.round));

// ?debug: expose the game for inspection from DevTools / test scripts
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { game: Phaser.Game }).game = game;
}
