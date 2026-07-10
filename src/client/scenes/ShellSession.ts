import { Scene, GameObjects, Geom, Math as PhaserMath, Input } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { softBlip, startChillhop } from '../audio/chillhop';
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
  shadow: GameObjects.Ellipse;
  matched: boolean;
  homeX: number;
  homeY: number;
  dragging: boolean;
  /** Smooth follow targets while dragging */
  targetX: number;
  targetY: number;
  velX: number;
  velY: number;
};

const MATCH_RADIUS = 56;
const UI_BOTTOM = 90;

export class ShellSession extends Scene {
  private centre!: CentreState;
  private shells: ShellSprite[] = [];
  private dragging: ShellSprite | null = null;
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

  constructor() {
    super('ShellSession');
  }

  init(data: ShellData): void {
    this.centre = data.centre;
    this.shells = [];
    this.dragging = null;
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
    void startChillhop();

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
    this.updateHud();

    this.input.on('pointermove', (p: Input.Pointer) => {
      if (!this.dragging || this.ended) return;
      this.dragging.targetX = this.clampX(p.worldX);
      this.dragging.targetY = this.clampY(p.worldY);
    });

    this.input.on('pointerup', () => {
      if (this.dragging) this.releaseShell(this.dragging);
    });

    this.tweens.add({
      targets: this.cameras.main,
      zoom: 1.008,
      duration: 5200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;
    const dose = this.centre.protocol.dose;
    this.dosePulse += delta * 0.00045;
    const dt = Math.min(0.05, delta / 1000);

    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);
    this.fxGfx.clear();
    this.drawBeach(width, height, pal.bgAlt, pal.soft, this.washTint, dose);

    for (const shell of this.shells) {
      if (shell.matched) continue;

      if (shell.dragging) {
        // Buttery follow — heavy, calm lag
        const ease = 1 - Math.exp(-dt * 9);
        const prevX = shell.container.x;
        const prevY = shell.container.y;
        shell.container.x += (shell.targetX - shell.container.x) * ease;
        shell.container.y += (shell.targetY - shell.container.y) * ease;
        shell.velX = (shell.container.x - prevX) / Math.max(dt, 0.001);
        shell.velY = (shell.container.y - prevY) / Math.max(dt, 0.001);
        const tilt = PhaserMath.Clamp(shell.velX * 0.002, -0.18, 0.18);
        shell.container.setRotation(tilt);
        shell.shadow.setPosition(shell.container.x + 4, shell.container.y + 10);
        shell.shadow.setAlpha(0.22);
        shell.shadow.setScale(1.15);

        // Magnetic hint toward matching shell
        const magnet = this.nearestMatch(shell);
        if (magnet) {
          const d = PhaserMath.Distance.Between(
            shell.container.x,
            shell.container.y,
            magnet.container.x,
            magnet.container.y
          );
          if (d < MATCH_RADIUS * 1.8) {
            const pull = (1 - d / (MATCH_RADIUS * 1.8)) * 0.12;
            shell.container.x += (magnet.container.x - shell.container.x) * pull;
            shell.container.y += (magnet.container.y - shell.container.y) * pull;
            magnet.container.setScale(1.08);
          }
        }
      } else if (dose >= 2 && !this.dragging) {
        // Idle tide drift only when nothing is held
        const t = this.dosePulse + shell.homeX * 0.01;
        shell.container.x = shell.homeX + Math.sin(t) * (1.5 + dose * 0.4);
        shell.container.y = shell.homeY + Math.cos(t * 0.8) * (1 + dose * 0.3);
        shell.shadow.setPosition(shell.container.x + 3, shell.container.y + 8);
      } else {
        shell.shadow.setPosition(shell.container.x + 3, shell.container.y + 8);
      }
    }
  }

  private clampX(x: number): number {
    return PhaserMath.Clamp(x, 36, this.scale.width - 36);
  }

  private clampY(y: number): number {
    return PhaserMath.Clamp(y, this.playTop, this.playBottom - 20);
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

    const kinds: ShellKind[] = [];
    const shapes: ShellKind['shape'][] = ['round', 'oval', 'fan', 'stone'];

    for (let i = 0; i < pairCount; i++) {
      const base = brush[i % brush.length]!;
      const shift = Math.floor((rand() - 0.5) * (8 + dose * 18));
      kinds.push({
        id: i,
        color: this.shiftColor(base, shift),
        shape: shapes[i % shapes.length]!,
      });
    }

    const deck: ShellKind[] = [];
    for (const kind of kinds) deck.push(kind, kind);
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
      const homeY = startY + row * (gridH / Math.max(1, rows - 0.15)) + (rand() - 0.5) * 12;

      const shadow = this.add
        .ellipse(homeX + 3, homeY + 8, 34, 14, 0x000000, 0.16)
        .setDepth(4);

      const gfx = this.add.graphics();
      this.drawShellShape(gfx, kind.shape, kind.color, dose);
      const container = this.add.container(homeX, homeY, [gfx]).setDepth(5);
      container.setSize(64, 64);
      container.setInteractive(
        new Geom.Circle(0, 0, 32),
        Geom.Circle.Contains
      );

      const sprite: ShellSprite = {
        kindId: kind.id,
        color: kind.color,
        container,
        shadow,
        matched: false,
        homeX,
        homeY,
        dragging: false,
        targetX: homeX,
        targetY: homeY,
        velX: 0,
        velY: 0,
      };

      container.on('pointerdown', (pointer: Input.Pointer) => {
        pointer.event?.stopPropagation?.();
        this.pickupShell(sprite, pointer);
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
    gfx.fillStyle(color, 0.94);
    gfx.lineStyle(2, rim, 0.55);

    if (shape === 'round') {
      gfx.fillCircle(0, 0, 24);
      gfx.strokeCircle(0, 0, 24);
      gfx.lineStyle(1, rim, 0.35);
      for (let i = 0; i < 3; i++) gfx.strokeCircle(0, 2, 9 + i * 4);
    } else if (shape === 'oval') {
      gfx.fillEllipse(0, 0, 44, 30);
      gfx.strokeEllipse(0, 0, 44, 30);
    } else if (shape === 'fan') {
      gfx.slice(0, 8, 28, PhaserMath.DegToRad(200), PhaserMath.DegToRad(340), false);
      gfx.fillPath();
      gfx.strokePath();
    } else {
      gfx.fillRoundedRect(-20, -15, 40, 30, 11);
      gfx.strokeRoundedRect(-20, -15, 40, 30, 11);
    }

    if (dose >= 2) {
      gfx.fillStyle(0xffffff, 0.22);
      gfx.fillCircle(7, -7, 3.5);
    }
  }

  private pickupShell(shell: ShellSprite, pointer: Input.Pointer): void {
    if (this.ended || this.busy || shell.matched || this.dragging) return;

    this.dragging = shell;
    shell.dragging = true;
    shell.targetX = this.clampX(pointer.worldX);
    shell.targetY = this.clampY(pointer.worldY);
    shell.container.setDepth(12);
    softBlip(380);

    this.tweens.add({
      targets: shell.container,
      scale: 1.18,
      duration: 220,
      ease: 'Sine.easeOut',
    });

    this.washTint = this.mix(this.washTint, shell.color, 0.35);
    this.pulseLock('easy…', 0.4);
  }

  private releaseShell(shell: ShellSprite): void {
    if (!shell.dragging) return;
    shell.dragging = false;
    this.dragging = null;

    const partner = this.nearestMatch(shell);
    const dist = partner
      ? PhaserMath.Distance.Between(
          shell.container.x,
          shell.container.y,
          partner.container.x,
          partner.container.y
        )
      : Infinity;

    if (partner && dist < MATCH_RADIUS) {
      this.resolveMatch(shell, partner);
      return;
    }

    // Soft land where you left it — shells stay moved
    shell.homeX = shell.container.x;
    shell.homeY = shell.container.y;
    shell.container.setDepth(5);

    // Settle bounce from velocity
    const coastX = PhaserMath.Clamp(shell.velX * 0.04, -18, 18);
    const coastY = PhaserMath.Clamp(shell.velY * 0.04, -18, 18);
    const landX = this.clampX(shell.container.x + coastX);
    const landY = this.clampY(shell.container.y + coastY);
    shell.homeX = landX;
    shell.homeY = landY;

    this.tweens.add({
      targets: shell.container,
      x: landX,
      y: landY,
      scale: 1,
      rotation: 0,
      duration: 380,
      ease: 'Cubic.easeOut',
    });
    this.tweens.add({
      targets: shell.shadow,
      x: landX + 3,
      y: landY + 8,
      scale: 1,
      alpha: 0.16,
      duration: 380,
      ease: 'Cubic.easeOut',
    });

    softBlip(260);
    this.pulseLock('', 0);
  }

  private nearestMatch(shell: ShellSprite): ShellSprite | null {
    let best: ShellSprite | null = null;
    let bestD = Infinity;
    for (const other of this.shells) {
      if (other === shell || other.matched || other.kindId !== shell.kindId) continue;
      const d = PhaserMath.Distance.Between(
        shell.container.x,
        shell.container.y,
        other.container.x,
        other.container.y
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
    softBlip(520);
    softBlip(660);

    const midX = (a.container.x + b.container.x) / 2;
    const midY = (a.container.y + b.container.y) / 2;

    this.tweens.add({
      targets: [a.container, b.container],
      x: midX,
      y: midY,
      scale: 0.9,
      rotation: 0,
      alpha: 0.4,
      duration: 480,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        a.container.disableInteractive();
        b.container.disableInteractive();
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
    if (this.dragging) {
      this.dragging.dragging = false;
      this.dragging = null;
    }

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
