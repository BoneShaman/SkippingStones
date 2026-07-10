import { Scene, GameObjects, Input, Structs } from 'phaser';
import type { CentreState, SubmitSessionResponse } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import {
  buildPathway,
  makeButton,
  nearestPathDistance,
  paletteFor,
  type Point,
} from '../game/theme';

type PaintData = {
  centre: CentreState;
};

export class PaintSession extends Scene {
  private centre!: CentreState;
  private path: Point[] = [];
  private canvas!: GameObjects.RenderTexture;
  private pathGfx!: GameObjects.Graphics;
  private fxGfx!: GameObjects.Graphics;
  private hud!: GameObjects.Text;
  private painting = false;
  private brushIndex = 0;
  private lastX = 0;
  private lastY = 0;
  private samples = 0;
  private aligned = 0;
  private covered = new Set<string>();
  private strokeCount = 0;
  private startedAt = 0;
  private ended = false;
  private dosePulse = 0;

  constructor() {
    super('PaintSession');
  }

  init(data: PaintData): void {
    this.centre = data.centre;
    this.path = [];
    this.painting = false;
    this.brushIndex = 0;
    this.samples = 0;
    this.aligned = 0;
    this.covered = new Set();
    this.strokeCount = 0;
    this.ended = false;
    this.dosePulse = 0;
    this.startedAt = Date.now();
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const { protocol } = this.centre;
    const pal = paletteFor(protocol.motif, protocol.dose);
    this.cameras.main.setBackgroundColor(pal.bg);

    // Studio wash
    this.fxGfx = this.add.graphics();
    this.drawAtmosphere(width, height, pal.bgAlt, pal.soft, pal.accent, protocol.dose);

    this.path = buildPathway(protocol.seed, width, height * 0.78);
    this.pathGfx = this.add.graphics();
    this.drawPathGhost(protocol.dose, pal.path);

    this.canvas = this.add.renderTexture(0, 0, width, height).setOrigin(0);

    this.add
      .text(width / 2, 28, 'Paint along the subliminal pathway', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '22px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    this.add
      .text(
        width / 2,
        54,
        `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · drag to paint`,
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '13px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        }
      )
      .setOrigin(0.5);

    this.hud = this.add.text(16, height - 72, '', {
      fontFamily: 'Nunito, system-ui, sans-serif',
      fontSize: '14px',
      color: `#${pal.ink.toString(16).padStart(6, '0')}`,
    });

    const brushY = height - 36;
    pal.brush.forEach((color, i) => {
      const swatch = this.add
        .circle(width / 2 - 70 + i * 46, brushY, 14, color)
        .setStrokeStyle(i === 0 ? 3 : 1, pal.ink, i === 0 ? 0.9 : 0.35)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          this.brushIndex = i;
          // refresh strokes
          this.children.list.forEach((obj) => {
            if (obj instanceof GameObjects.Arc && obj.y === brushY) {
              obj.setStrokeStyle(1, pal.ink, 0.35);
            }
          });
          swatch.setStrokeStyle(3, pal.ink, 0.9);
        });
    });

    makeButton(
      this,
      width - 90,
      brushY,
      'Settle',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => void this.finish()
    );

    makeButton(
      this,
      70,
      brushY,
      'Hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    );

    this.input.on('pointerdown', (p: Input.Pointer) => {
      if (this.ended || p.y > height - 90) return;
      this.painting = true;
      this.strokeCount += 1;
      this.lastX = p.x;
      this.lastY = p.y;
      this.paintAt(p.x, p.y, true);
    });
    this.input.on('pointerup', () => {
      this.painting = false;
    });
    this.input.on('pointermove', (p: Input.Pointer) => {
      if (!this.painting || this.ended) return;
      this.paintAt(p.x, p.y, false);
      this.lastX = p.x;
      this.lastY = p.y;
    });

    this.scale.on('resize', (gameSize: Structs.Size) => {
      // Keep playable; full rebuild on rotate is fine for v1
      if (!this.ended) {
        this.scene.restart({ centre: this.centre });
      }
      void gameSize;
    });

    this.updateHud();

    // Dose transform: path ghost + camera breathe
    if (protocol.dose >= 1) {
      this.tweens.add({
        targets: this.cameras.main,
        zoom: 1 + protocol.dose * 0.015,
        duration: 3200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;
    const dose = this.centre.protocol.dose;
    if (dose < 2) return;

    this.dosePulse += delta * 0.001;
    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);
    this.fxGfx.clear();
    this.drawAtmosphere(
      width,
      height,
      pal.bgAlt,
      pal.soft,
      pal.accent,
      dose,
      this.dosePulse
    );
    // Soft path shimmer
    this.pathGfx.clear();
    this.drawPathGhost(dose, pal.path, 0.15 + Math.sin(this.dosePulse * 2) * 0.08);
  }

  private drawAtmosphere(
    width: number,
    height: number,
    bgAlt: number,
    soft: number,
    accent: number,
    dose: number,
    pulse = 0
  ): void {
    this.fxGfx.fillStyle(bgAlt, 0.5);
    this.fxGfx.fillCircle(
      width * (0.2 + Math.sin(pulse) * 0.02 * dose),
      height * 0.25,
      Math.max(width, height) * 0.32
    );
    this.fxGfx.fillStyle(soft, 0.3 + dose * 0.05);
    this.fxGfx.fillCircle(
      width * (0.8 + Math.cos(pulse * 0.7) * 0.03 * dose),
      height * 0.7,
      Math.max(width, height) * 0.36
    );
    if (dose >= 2) {
      this.fxGfx.fillStyle(accent, 0.06 + dose * 0.03);
      this.fxGfx.fillCircle(
        width * 0.5,
        height * (0.45 + Math.sin(pulse * 1.3) * 0.04),
        Math.max(width, height) * (0.2 + dose * 0.04)
      );
    }
  }

  private drawPathGhost(dose: number, color: number, alphaBase?: number): void {
    const alpha =
      alphaBase ?? (0.12 + dose * 0.1);
    this.pathGfx.lineStyle(6 + dose * 2, color, alpha);
    this.pathGfx.beginPath();
    this.path.forEach((pt, i) => {
      if (i === 0) this.pathGfx.moveTo(pt.x, pt.y);
      else this.pathGfx.lineTo(pt.x, pt.y);
    });
    this.pathGfx.strokePath();
  }

  private paintAt(x: number, y: number, start: boolean): void {
    const pal = paletteFor(this.centre.protocol.motif, this.centre.protocol.dose);
    const color = pal.brush[this.brushIndex] ?? pal.accent;
    const dose = this.centre.protocol.dose;
    const radius = 7 + dose * 2;

    const brush = this.make.graphics({ x: 0, y: 0 });
    brush.fillStyle(color, 0.85);
    if (start) {
      brush.fillCircle(x, y, radius);
    } else {
      brush.lineStyle(radius * 2, color, 0.85);
      brush.beginPath();
      brush.moveTo(this.lastX, this.lastY);
      brush.lineTo(x, y);
      brush.strokePath();
      brush.fillCircle(x, y, radius);
    }

    // High dose smear: secondary ghost offset
    if (dose >= 2) {
      const ox = Math.sin(this.dosePulse * 3 + x * 0.01) * (4 + dose * 3);
      const oy = Math.cos(this.dosePulse * 2 + y * 0.01) * (4 + dose * 3);
      brush.fillStyle(color, 0.25);
      brush.fillCircle(x + ox, y + oy, radius * 1.4);
    }

    this.canvas.draw(brush);
    brush.destroy();

    // Scoring
    const dist = nearestPathDistance(this.path, x, y);
    const threshold = 28 + dose * 6;
    this.samples += 1;
    if (dist <= threshold) this.aligned += 1;
    this.covered.add(`${Math.round(x / 24)}:${Math.round(y / 24)}`);
    this.updateHud();
  }

  private updateHud(): void {
    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const coverage = Math.min(1, this.covered.size / 40);
    this.hud.setText(
      `Harmony ${(harmony * 100).toFixed(0)}% · Coverage ${(coverage * 100).toFixed(0)}% · Strokes ${this.strokeCount}`
    );
  }

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.painting = false;

    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const coverage = Math.min(1, this.covered.size / 40);

    try {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          harmony,
          coverage,
          strokeCount: this.strokeCount,
          durationMs: Date.now() - this.startedAt,
        }),
      });
      if (!response.ok) throw new Error(`API ${response.status}`);
      const data = (await response.json()) as SubmitSessionResponse;
      this.scene.start('SessionReport', {
        centre: data.centre,
        report: data.report,
      });
    } catch (error) {
      console.error('Session submit failed:', error);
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
      });
    }
  }
}
