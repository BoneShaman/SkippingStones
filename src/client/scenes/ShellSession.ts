import { Scene, GameObjects, Geom, Math as PhaserMath } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { submitSession } from '../api/centreClient';
import { makeButton, mulberry32, paletteFor } from '../game/theme';

type ShellData = {
  centre: CentreState;
};

type ShellKind = {
  id: number;
  color: number;
  shape: 'round' | 'oval' | 'fan' | 'stone';
};

type ShellSprite = {
  kindId: number;
  color: number;
  container: GameObjects.Container;
  matched: boolean;
  homeX: number;
  homeY: number;
};

export class ShellSession extends Scene {
  private centre!: CentreState;
  private shells: ShellSprite[] = [];
  private selected: ShellSprite | null = null;
  private fxGfx!: GameObjects.Graphics;
  private hud!: GameObjects.Text;
  private lockText!: GameObjects.Text;
  private pairsTotal = 0;
  private pairsFound = 0;
  private attempts = 0;
  private correct = 0;
  private startedAt = 0;
  private ended = false;
  private dosePulse = 0;
  private washTint = 0;
  private busy = false;

  constructor() {
    super('ShellSession');
  }

  init(data: ShellData): void {
    this.centre = data.centre;
    this.shells = [];
    this.selected = null;
    this.pairsTotal = 0;
    this.pairsFound = 0;
    this.attempts = 0;
    this.correct = 0;
    this.ended = false;
    this.dosePulse = 0;
    this.busy = false;
    this.startedAt = Date.now();
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const { protocol } = this.centre;
    const pal = paletteFor(protocol.motif, protocol.dose);
    this.cameras.main.setBackgroundColor(pal.bg);
    this.washTint = pal.accent;

    this.fxGfx = this.add.graphics().setDepth(0);
    this.drawBeach(width, height, pal.bgAlt, pal.soft, this.washTint, protocol.dose);

    this.add
      .text(width / 2, 28, 'Match the shells on the tide line', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '22px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.add
      .text(
        width / 2,
        54,
        `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · tap pairs`,
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '13px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        }
      )
      .setOrigin(0.5)
      .setDepth(10);

    this.lockText = this.add
      .text(width / 2, 78, '', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '13px',
        color: `#${pal.accent.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5)
      .setDepth(10)
      .setAlpha(0);

    this.hud = this.add
      .text(16, height - 56, '', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setDepth(10);

    makeButton(
      this,
      width - 90,
      height - 36,
      'Settle',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => void this.finish()
    ).setDepth(10);

    makeButton(
      this,
      70,
      height - 36,
      'Hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    ).setDepth(10);

    this.spawnShells(width, height, pal.brush, protocol.dose, protocol.seed);
    this.updateHud();

    this.tweens.add({
      targets: this.cameras.main,
      zoom: 1 + 0.005 + protocol.dose * 0.006,
      duration: 4800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;
    const dose = this.centre.protocol.dose;
    this.dosePulse += delta * 0.0005;

    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);
    this.fxGfx.clear();
    this.drawBeach(width, height, pal.bgAlt, pal.soft, this.washTint, dose);

    // Gentle drift at higher dose
    if (dose >= 2) {
      for (const shell of this.shells) {
        if (shell.matched) continue;
        const t = this.dosePulse + shell.homeX * 0.01;
        shell.container.x = shell.homeX + Math.sin(t) * (2 + dose);
        shell.container.y = shell.homeY + Math.cos(t * 0.8) * (1.5 + dose * 0.5);
      }
    }
  }

  private drawBeach(
    width: number,
    height: number,
    bgAlt: number,
    soft: number,
    accent: number,
    dose: number
  ): void {
    const pulse = this.dosePulse;
    const washA = this.mix(bgAlt, accent, 0.18);
    const washB = this.mix(soft, accent, 0.35);

    this.fxGfx.fillStyle(washA, 0.4);
    this.fxGfx.fillCircle(
      width * (0.25 + Math.sin(pulse) * 0.01),
      height * 0.3,
      Math.max(width, height) * 0.32
    );
    this.fxGfx.fillStyle(washB, 0.28);
    this.fxGfx.fillCircle(
      width * 0.75,
      height * 0.72,
      Math.max(width, height) * 0.36
    );

    // Tide line
    this.fxGfx.lineStyle(3, accent, 0.12 + dose * 0.04);
    this.fxGfx.beginPath();
    const tideY = height * 0.62;
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      const x = t * width;
      const y = tideY + Math.sin(t * Math.PI * 3 + pulse) * (6 + dose * 2);
      if (i === 0) this.fxGfx.moveTo(x, y);
      else this.fxGfx.lineTo(x, y);
    }
    this.fxGfx.strokePath();
  }

  private spawnShells(
    width: number,
    height: number,
    brush: number[],
    dose: number,
    seed: number
  ): void {
    const rand = mulberry32(seed ^ 0x5e11);
    const pairCount = 4 + Math.min(2, dose); // 4–6 pairs
    this.pairsTotal = pairCount;

    const kinds: ShellKind[] = [];
    const shapes: ShellKind['shape'][] = ['round', 'oval', 'fan', 'stone'];

    for (let i = 0; i < pairCount; i++) {
      const base = brush[i % brush.length]!;
      // Higher dose: pull colours closer → harder matches
      const shift = Math.floor((rand() - 0.5) * (8 + dose * 18));
      const color = this.shiftColor(base, shift);
      kinds.push({
        id: i,
        color,
        shape: shapes[i % shapes.length]!,
      });
    }

    const deck: ShellKind[] = [];
    for (const kind of kinds) {
      deck.push(kind, kind);
    }
    // shuffle
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = deck[i]!;
      deck[i] = deck[j]!;
      deck[j] = tmp;
    }

    const cols = Math.ceil(Math.sqrt(deck.length));
    const rows = Math.ceil(deck.length / cols);
    const gridW = Math.min(width * 0.8, cols * 100);
    const gridH = Math.min(height * 0.48, rows * 100);
    const startX = width / 2 - gridW / 2 + gridW / cols / 2;
    const startY = height * 0.28;

    deck.forEach((kind, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const x = startX + col * (gridW / cols);
      const y = startY + row * (gridH / Math.max(1, rows - 0.2));
      const jitterX = (rand() - 0.5) * 12;
      const jitterY = (rand() - 0.5) * 10;
      const homeX = x + jitterX;
      const homeY = y + jitterY;

      const gfx = this.add.graphics();
      this.drawShellShape(gfx, kind.shape, kind.color, dose);
      const container = this.add.container(homeX, homeY, [gfx]).setDepth(5);
      container.setSize(56, 56);
      container.setInteractive(
        new Geom.Circle(0, 0, 28),
        Geom.Circle.Contains
      );

      const sprite: ShellSprite = {
        kindId: kind.id,
        color: kind.color,
        container,
        matched: false,
        homeX,
        homeY,
      };

      container.on('pointerdown', () => this.onShellTap(sprite));
      container.on('pointerover', () => {
        if (!sprite.matched) container.setScale(1.06);
      });
      container.on('pointerout', () => {
        if (!sprite.matched && sprite !== this.selected) container.setScale(1);
      });

      this.shells.push(sprite);
    });
  }

  private drawShellShape(
    gfx: GameObjects.Graphics,
    shape: ShellKind['shape'],
    color: number,
    dose: number
  ): void {
    const rim = this.mix(color, 0xffffff, 0.15);
    gfx.fillStyle(color, 0.92);
    gfx.lineStyle(2, rim, 0.5);

    if (shape === 'round') {
      gfx.fillCircle(0, 0, 22);
      gfx.strokeCircle(0, 0, 22);
      gfx.lineStyle(1, rim, 0.35);
      for (let i = 0; i < 3; i++) {
        gfx.strokeCircle(0, 2, 8 + i * 4);
      }
    } else if (shape === 'oval') {
      gfx.fillEllipse(0, 0, 40, 28);
      gfx.strokeEllipse(0, 0, 40, 28);
    } else if (shape === 'fan') {
      gfx.slice(0, 8, 26, PhaserMath.DegToRad(200), PhaserMath.DegToRad(340), false);
      gfx.fillPath();
      gfx.strokePath();
    } else {
      gfx.fillRoundedRect(-18, -14, 36, 28, 10);
      gfx.strokeRoundedRect(-18, -14, 36, 28, 10);
    }

    // Dose shimmer speck
    if (dose >= 2) {
      gfx.fillStyle(0xffffff, 0.2);
      gfx.fillCircle(6, -6, 3);
    }
  }

  private onShellTap(shell: ShellSprite): void {
    if (this.ended || this.busy || shell.matched) return;

    if (!this.selected) {
      this.selected = shell;
      shell.container.setScale(1.12);
      this.washTint = this.mix(this.washTint, shell.color, 0.4);
      this.pulseLock('listening…', 0.35);
      return;
    }

    if (this.selected === shell) {
      shell.container.setScale(1);
      this.selected = null;
      this.pulseLock('', 0);
      return;
    }

    this.busy = true;
    this.attempts += 1;
    const a = this.selected;
    const b = shell;
    b.container.setScale(1.12);

    const match = a.kindId === b.kindId;
    if (match) {
      this.correct += 1;
      this.pairsFound += 1;
      a.matched = true;
      b.matched = true;
      this.washTint = a.color;
      this.pulseLock('pair settled', 0.7);

      this.tweens.add({
        targets: [a.container, b.container],
        alpha: 0.35,
        scale: 0.85,
        duration: 420,
        ease: 'Sine.easeOut',
        onComplete: () => {
          a.container.disableInteractive();
          b.container.disableInteractive();
          this.selected = null;
          this.busy = false;
          this.updateHud();
          if (this.pairsFound >= this.pairsTotal) {
            void this.finish();
          }
        },
      });
    } else {
      this.pulseLock('not this tide', 0.45);
      this.tweens.add({
        targets: [a.container, b.container],
        x: '+=6',
        duration: 60,
        yoyo: true,
        repeat: 3,
        onComplete: () => {
          a.container.setScale(1);
          b.container.setScale(1);
          a.container.x = a.homeX;
          b.container.x = b.homeX;
          this.selected = null;
          this.busy = false;
          this.updateHud();
        },
      });
    }

    this.updateHud();
  }

  private pulseLock(text: string, alpha: number): void {
    this.lockText.setText(text);
    this.lockText.setAlpha(alpha);
    this.tweens.add({
      targets: this.lockText,
      alpha: 0,
      delay: 700,
      duration: 500,
    });
  }

  private updateHud(): void {
    const harmony = this.attempts > 0 ? this.correct / this.attempts : 0;
    const coverage = this.pairsTotal > 0 ? this.pairsFound / this.pairsTotal : 0;
    const best = this.centre.bestToday;
    const bestBit = best ? ` · ward best ${(best.harmony * 100).toFixed(0)}%` : '';
    this.hud.setText(
      `Harmony ${(harmony * 100).toFixed(0)}% · Pairs ${this.pairsFound}/${this.pairsTotal}${bestBit}`
    );
    void coverage;
  }

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;

    const harmony = this.attempts > 0 ? this.correct / this.attempts : 0;
    const coverage = this.pairsTotal > 0 ? this.pairsFound / this.pairsTotal : 0;

    try {
      const data = await submitSession({
        harmony,
        coverage,
        strokeCount: this.attempts,
        durationMs: Date.now() - this.startedAt,
      });
      this.scene.start('SessionReport', {
        centre: data.centre,
        report: data.report,
        ritual: 'shells',
      });
    } catch (error) {
      console.error('Shell session submit failed:', error);
      this.scene.start('SessionReport', {
        centre: this.centre,
        report: {
          username: this.centre.username,
          harmony,
          coverage,
          dose: this.centre.protocol.dose,
          motif: this.centre.protocol.motif,
          at: Date.now(),
        },
        offline: true,
        ritual: 'shells',
      });
    }
  }

  private shiftColor(color: number, amount: number): number {
    const r = Math.max(0, Math.min(255, ((color >> 16) & 0xff) + amount));
    const g = Math.max(0, Math.min(255, ((color >> 8) & 0xff) + amount));
    const b = Math.max(0, Math.min(255, (color & 0xff) + amount));
    return (r << 16) | (g << 8) | b;
  }

  private mix(a: number, b: number, t: number): number {
    const ar = (a >> 16) & 0xff;
    const ag = (a >> 8) & 0xff;
    const ab = a & 0xff;
    const br = (b >> 16) & 0xff;
    const bg = (b >> 8) & 0xff;
    const bb = b & 0xff;
    const r = Math.round(ar + (br - ar) * t);
    const g = Math.round(ag + (bg - ag) * t);
    const bl = Math.round(ab + (bb - ab) * t);
    return (r << 16) | (g << 8) | bl;
  }
}
