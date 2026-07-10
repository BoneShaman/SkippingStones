import { Scene, GameObjects, Math as PhaserMath, Input } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import {
  playSoundtrack,
  softUiBlip,
} from '../audio/soundtrack';
import { submitSession } from '../api/centreClient';
import { makeButton, mulberry32, paletteFor } from '../game/theme';

type ShellData = {
  centre: CentreState;
};

type ShellSprite = {
  kindId: number;
  color: number;
  body: GameObjects.Arc;
  shadow: GameObjects.Ellipse;
  matched: boolean;
  homeX: number;
  homeY: number;
};

const MATCH_RADIUS = 58;
const UI_BOTTOM = 90;

export class ShellSession extends Scene {
  private centre!: CentreState;
  private shells: ShellSprite[] = [];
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
  private playTop = 100;
  private playBottom = 0;
  private active: ShellSprite | null = null;

  constructor() {
    super('ShellSession');
  }

  init(data: ShellData): void {
    this.centre = data.centre;
    this.shells = [];
    this.active = null;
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
    this.cameras.main.fadeIn(240, 26, 58, 66);
    playSoundtrack(this);

    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.playTop = 100;
    this.playBottom = height - UI_BOTTOM;

    const { protocol } = this.centre;
    const pal = paletteFor(protocol.motif, protocol.dose);
    this.cameras.main.setBackgroundColor(pal.bg);
    this.washTint = pal.accent;

    this.fxGfx = this.add.graphics().setDepth(0);
    this.drawBeach(width, height, pal.bgAlt, pal.soft, this.washTint, protocol.dose);

    this.add
      .text(width / 2, 28, 'Drag shells together on the tide', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '22px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.add
      .text(
        width / 2,
        54,
        `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · slide them slow`,
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '13px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        }
      )
      .setOrigin(0.5)
      .setDepth(20);

    this.lockText = this.add
      .text(width / 2, 78, '', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '13px',
        color: `#${pal.accent.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setAlpha(0);

    this.hud = this.add
      .text(16, height - 56, '', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setDepth(20);

    makeButton(
      this,
      width - 90,
      height - 36,
      'Settle',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => void this.finish()
    ).setDepth(20);

    makeButton(
      this,
      70,
      height - 36,
      'Hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    ).setDepth(20);

    this.spawnShells(width, height, pal.brush, protocol.dose, protocol.seed);
    this.wireDrag();
    this.updateHud();

    this.tweens.add({
      targets: this.cameras.main,
      zoom: 1.008,
      duration: 5200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private wireDrag(): void {
    this.input.on(
      'dragstart',
      (
        _pointer: Input.Pointer,
        gameObject: GameObjects.GameObject
      ) => {
        if (this.ended || this.busy) return;
        const shell = this.shells.find((s) => s.body === gameObject);
        if (!shell || shell.matched) return;
        this.active = shell;
        shell.body.setDepth(12);
        softUiBlip(this, 380);
        this.tweens.add({
          targets: shell.body,
          scale: 1.2,
          duration: 180,
          ease: 'Sine.easeOut',
        });
        this.washTint = this.mix(this.washTint, shell.color, 0.35);
        this.pulseLock('easy…', 0.4);
      }
    );

    this.input.on(
      'drag',
      (
        _pointer: Input.Pointer,
        gameObject: GameObjects.GameObject,
        dragX: number,
        dragY: number
      ) => {
        if (this.ended || this.busy) return;
        const shell = this.shells.find((s) => s.body === gameObject);
        if (!shell || shell.matched) return;

        const x = PhaserMath.Clamp(dragX, 36, this.scale.width - 36);
        const y = PhaserMath.Clamp(dragY, this.playTop, this.playBottom - 20);
        shell.body.setPosition(x, y);
        shell.shadow.setPosition(x + 4, y + 10);

        // Magnetic hint
        const partner = this.nearestMatch(shell);
        if (partner) {
          const d = PhaserMath.Distance.Between(x, y, partner.body.x, partner.body.y);
          if (d < MATCH_RADIUS * 1.85) {
            const pull = (1 - d / (MATCH_RADIUS * 1.85)) * 0.15;
            shell.body.x += (partner.body.x - shell.body.x) * pull;
            shell.body.y += (partner.body.y - shell.body.y) * pull;
            shell.shadow.setPosition(shell.body.x + 4, shell.body.y + 10);
            partner.body.setScale(1.1);
          } else if (!partner.matched) {
            partner.body.setScale(1);
          }
        }
      }
    );

    this.input.on(
      'dragend',
      (
        _pointer: Input.Pointer,
        gameObject: GameObjects.GameObject
      ) => {
        const shell = this.shells.find((s) => s.body === gameObject);
        if (!shell || shell.matched) return;
        this.releaseShell(shell);
      }
    );
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;
    const dose = this.centre.protocol.dose;
    this.dosePulse += delta * 0.00045;

    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);
    this.fxGfx.clear();
    this.drawBeach(width, height, pal.bgAlt, pal.soft, this.washTint, dose);

    // Idle drift only when not dragging
    if (dose >= 2 && !this.active) {
      for (const shell of this.shells) {
        if (shell.matched) continue;
        const t = this.dosePulse + shell.homeX * 0.01;
        shell.body.x = shell.homeX + Math.sin(t) * (1.5 + dose * 0.4);
        shell.body.y = shell.homeY + Math.cos(t * 0.8) * (1 + dose * 0.3);
        shell.shadow.setPosition(shell.body.x + 3, shell.body.y + 8);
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
    this.fxGfx.fillCircle(width * 0.75, height * 0.72, Math.max(width, height) * 0.36);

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
    const pairCount = 4 + Math.min(2, dose);
    this.pairsTotal = pairCount;

    const kinds: { id: number; color: number }[] = [];
    for (let i = 0; i < pairCount; i++) {
      const base = brush[i % brush.length]!;
      const shift = Math.floor((rand() - 0.5) * (8 + dose * 18));
      kinds.push({ id: i, color: this.shiftColor(base, shift) });
    }

    const deck = [...kinds, ...kinds];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = deck[i]!;
      deck[i] = deck[j]!;
      deck[j] = tmp;
    }

    const cols = Math.ceil(Math.sqrt(deck.length));
    const rows = Math.ceil(deck.length / cols);
    const gridW = Math.min(width * 0.78, cols * 110);
    const gridH = Math.min(height * 0.45, rows * 110);
    const startX = width / 2 - gridW / 2 + gridW / cols / 2;
    const startY = height * 0.3;

    deck.forEach((kind, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const homeX = startX + col * (gridW / cols) + (rand() - 0.5) * 14;
      const homeY =
        startY + row * (gridH / Math.max(1, rows - 0.15)) + (rand() - 0.5) * 12;

      const shadow = this.add
        .ellipse(homeX + 3, homeY + 8, 36, 14, 0x000000, 0.18)
        .setDepth(4);

      // Native Arc = reliable Phaser drag hit target
      const rim = this.mix(kind.color, 0xffffff, 0.2);
      const body = this.add
        .circle(homeX, homeY, 26, kind.color, 0.95)
        .setStrokeStyle(3, rim, 0.7)
        .setDepth(5)
        .setInteractive({ useHandCursor: true, draggable: true });

      this.input.setDraggable(body);

      const sprite: ShellSprite = {
        kindId: kind.id,
        color: kind.color,
        body,
        shadow,
        matched: false,
        homeX,
        homeY,
      };

      // Soft press feedback
      body.on('pointerover', () => {
        if (!sprite.matched && this.active !== sprite) body.setScale(1.06);
      });
      body.on('pointerout', () => {
        if (!sprite.matched && this.active !== sprite) body.setScale(1);
      });

      this.shells.push(sprite);
    });
  }

  private releaseShell(shell: ShellSprite): void {
    this.active = null;
    const partner = this.nearestMatch(shell);
    const dist = partner
      ? PhaserMath.Distance.Between(
          shell.body.x,
          shell.body.y,
          partner.body.x,
          partner.body.y
        )
      : Infinity;

    if (partner && dist < MATCH_RADIUS) {
      this.resolveMatch(shell, partner);
      return;
    }

    shell.homeX = shell.body.x;
    shell.homeY = shell.body.y;
    shell.body.setDepth(5);

    this.tweens.add({
      targets: shell.body,
      scale: 1,
      duration: 280,
      ease: 'Cubic.easeOut',
    });
    this.tweens.add({
      targets: shell.shadow,
      x: shell.body.x + 3,
      y: shell.body.y + 8,
      duration: 280,
      ease: 'Cubic.easeOut',
    });

    softUiBlip(this, 260);
    this.pulseLock('', 0);
  }

  private nearestMatch(shell: ShellSprite): ShellSprite | null {
    let best: ShellSprite | null = null;
    let bestD = Infinity;
    for (const other of this.shells) {
      if (other === shell || other.matched || other.kindId !== shell.kindId) continue;
      const d = PhaserMath.Distance.Between(
        shell.body.x,
        shell.body.y,
        other.body.x,
        other.body.y
      );
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    return best;
  }

  private resolveMatch(a: ShellSprite, b: ShellSprite): void {
    this.busy = true;
    this.attempts += 1;
    this.correct += 1;
    this.pairsFound += 1;
    a.matched = true;
    b.matched = true;
    this.washTint = a.color;
    this.pulseLock('pair settled', 0.75);
    softUiBlip(this, 520);

    a.body.disableInteractive();
    b.body.disableInteractive();

    const midX = (a.body.x + b.body.x) / 2;
    const midY = (a.body.y + b.body.y) / 2;

    this.tweens.add({
      targets: [a.body, b.body],
      x: midX,
      y: midY,
      scale: 0.88,
      alpha: 0.4,
      duration: 480,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        a.shadow.setAlpha(0.05);
        b.shadow.setAlpha(0.05);
        this.busy = false;
        this.updateHud();
        if (this.pairsFound >= this.pairsTotal) void this.finish();
      },
    });
  }

  private pulseLock(text: string, alpha: number): void {
    this.lockText.setText(text);
    this.lockText.setAlpha(alpha);
    if (alpha > 0) {
      this.tweens.add({
        targets: this.lockText,
        alpha: 0,
        delay: 900,
        duration: 600,
      });
    }
  }

  private updateHud(): void {
    const harmony = this.attempts > 0 ? this.correct / this.attempts : 1;
    const best = this.centre.bestToday;
    const bestBit = best ? ` · ward best ${(best.harmony * 100).toFixed(0)}%` : '';
    this.hud.setText(
      `Harmony ${(harmony * 100).toFixed(0)}% · Pairs ${this.pairsFound}/${this.pairsTotal}${bestBit}`
    );
  }

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.active = null;

    const harmony =
      this.attempts > 0 ? this.correct / this.attempts : this.pairsFound > 0 ? 1 : 0;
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
