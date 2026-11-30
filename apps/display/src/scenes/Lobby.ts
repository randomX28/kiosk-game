import Phaser from 'phaser';
import { SLOT_IDS, SLOTS, getGame, type SlotId } from '@kiosk/shared';
import { W, text } from '../layout';
import { fmtClock, listen, msLeft, store } from '../net';
import { createPlayerTextures, shapeKey } from '../textures';

const QR = 400;
const CARD = { w: 480, h: 220 };

interface Card {
  box: Phaser.GameObjects.Rectangle;
  shape: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  status: Phaser.GameObjects.Text;
}

/** Big QR codes, four player cards, and "next round in" (plan §3.3). */
export class LobbyScene extends Phaser.Scene {
  private cards = new Map<SlotId, Card>();
  private gameName!: Phaser.GameObjects.Text;
  private howTo!: Phaser.GameObjects.Text;
  private statusLine!: Phaser.GameObjects.Text;
  private queueLine!: Phaser.GameObjects.Text;
  private joinQr!: Phaser.GameObjects.Image;
  private wifiQr!: Phaser.GameObjects.Image;
  private wifiName!: Phaser.GameObjects.Text;
  private joinUrl!: Phaser.GameObjects.Text;
  private conn!: Phaser.GameObjects.Text;

  constructor() {
    super('Lobby');
  }

  create() {
    createPlayerTextures(this);
    this.cards.clear();

    this.add.text(W / 2, 100, 'GAME ZONE', text(110)).setOrigin(0.5);
    this.gameName = this.add.text(W / 2, 195, '', text(52, '#ffd54f')).setOrigin(0.5);
    this.howTo = this.add.text(W / 2, 252, '', text(30, '#c5cae9', false)).setOrigin(0.5);

    // Step 1: Wi-Fi, step 2: join
    const qy = 300;
    const lx = W / 4 + 10;
    const rx = (W * 3) / 4 - 10;
    this.add.text(lx, qy, '1. Join the Wi-Fi', text(40)).setOrigin(0.5, 0);
    this.add.text(rx, qy, '2. Scan to play', text(40)).setOrigin(0.5, 0);
    const qrTop = qy + 70;
    for (const x of [lx, rx])
      this.add.rectangle(x, qrTop + QR / 2, QR + 24, QR + 24, 0xffffff).setOrigin(0.5);
    this.wifiQr = this.add.image(lx, qrTop + QR / 2, '__DEFAULT').setVisible(false);
    this.joinQr = this.add.image(rx, qrTop + QR / 2, '__DEFAULT').setVisible(false);
    this.wifiName = this.add
      .text(lx, qrTop + QR + 30, '', text(34, '#9aa0b4', false))
      .setOrigin(0.5, 0);
    this.joinUrl = this.add
      .text(rx, qrTop + QR + 30, '', text(26, '#9aa0b4', false))
      .setOrigin(0.5, 0);

    // Player cards, 2×2 (same corners as in the game)
    const cy = 1050;
    for (const id of SLOT_IDS) {
      const s = SLOTS[id];
      const x = s.corner.endsWith('left') ? lx : rx;
      const y = s.corner.startsWith('top') ? cy : cy + CARD.h + 40;
      const box = this.add.rectangle(x, y, CARD.w, CARD.h, 0x161a2e).setStrokeStyle(6, s.colourNum);
      const shape = this.add.image(x - CARD.w / 2 + 80, y, shapeKey(id)).setScale(0.75);
      const name = this.add.text(x - CARD.w / 2 + 160, y - 22, '', text(46)).setOrigin(0, 0.5);
      const status = this.add
        .text(x - CARD.w / 2 + 160, y + 36, '', text(32, '#9aa0b4', false))
        .setOrigin(0, 0.5);
      this.cards.set(id, { box, shape, name, status });
    }

    this.statusLine = this.add.text(W / 2, 1610, '', text(64)).setOrigin(0.5);
    this.queueLine = this.add.text(W / 2, 1710, '', text(40, '#9aa0b4', false)).setOrigin(0.5);
    this.conn = this.add.text(W / 2, 1850, '', text(32, '#ff8a80', false)).setOrigin(0.5);

    listen(this, {
      roster: () => this.renderCards(),
      round: () => this.renderRound(),
      info: () => this.renderInfo(),
      connection: (up: boolean) => this.conn.setText(up ? '' : 'Reconnecting to server…'),
    });
    this.renderInfo();
    this.renderCards();
    this.renderRound();
  }

  private renderInfo() {
    const info = store.info;
    if (!info) return;
    this.wifiName.setText(info.wifiSsid);
    this.joinUrl.setText(info.joinUrl.replace(/^http:\/\//, ''));
    this.setQr(this.wifiQr, `qr-wifi-${info.wifiSsid}`, info.wifiQr);
    this.setQr(this.joinQr, `qr-join-${info.joinUrl}`, info.joinQr);
  }

  /** Load a PNG data URL as a texture (once per key) and show it. */
  private setQr(img: Phaser.GameObjects.Image, key: string, dataUrl: string) {
    const apply = () => img.active && img.setTexture(key).setDisplaySize(QR, QR).setVisible(true);
    if (this.textures.exists(key)) return void apply();
    this.textures.once(`${Phaser.Textures.Events.ADD_KEY}${key}`, apply);
    this.textures.addBase64(key, dataUrl);
  }

  private renderCards() {
    const bySlot = new Map(store.roster.map((r) => [r.slot, r]));
    for (const [id, c] of this.cards) {
      const r = bySlot.get(id);
      c.shape.setAlpha(r ? 1 : 0.25);
      c.box.setFillStyle(r?.status === 'ready' ? 0x1f2a4a : 0x161a2e);
      c.box.setStrokeStyle(r?.status === 'ready' ? 12 : 6, SLOTS[id].colourNum, r ? 1 : 0.35);
      c.name.setText(r ? r.name : 'Open').setAlpha(r ? 1 : 0.4);
      const status = !r
        ? 'Scan to join'
        : r.status === 'ready'
          ? 'READY ✓'
          : r.status === 'disconnected'
            ? 'Reconnecting…'
            : 'Not ready yet';
      c.status.setText(status).setColor(r?.status === 'ready' ? '#a5f3a8' : '#9aa0b4');
    }
    this.renderRound();
  }

  private renderRound() {
    const r = store.round;
    if (!r) return;
    const game = getGame(r.gameId);
    this.gameName.setText(`Next game: ${game?.name ?? r.gameId}`);
    // 2v2 next round: the top row of cards plays the bottom row
    this.howTo
      .setText(r.teams ? 'TEAM ROUND: top two vs bottom two' : (game?.howTo ?? ''))
      .setColor(r.teams ? '#ffd54f' : '#c5cae9');
    this.queueLine.setText(
      r.queueLength === 0
        ? ''
        : r.queueLength === 1
          ? '1 person waiting in line'
          : `${r.queueLength} people waiting in line`,
    );
  }

  update() {
    const r = store.round;
    if (!r) return;
    let line: string;
    if (r.endsAt !== null) {
      line = `Next round in ${fmtClock(msLeft(r.endsAt))}`;
    } else if (store.roster.length === 0) {
      line = 'Scan the code to play!';
    } else if (!r.autoLoop) {
      line = 'Waiting for the host to start';
    } else {
      const ready = store.roster.filter((p) => p.status === 'ready').length;
      const need = Math.max(0, r.minPlayers - ready);
      line =
        need > 0 ? `Need ${need} more ${need === 1 ? 'player' : 'players'} READY` : 'Get ready…';
    }
    if (this.statusLine.text !== line) this.statusLine.setText(line);
  }
}
