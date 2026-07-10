import { Scene, GameObjects, Input } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { playSoundtrack } from '../audio/soundtrack';
import { submitSession } from '../api/centreClient';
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

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
  size: number;
};

type Dab = {
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  color: number;
  radius: number;
  start: boolean;
  onPath: boolean;
};

export class PaintSession extends Scene {
  private centre!: CentreState;
  private path: Point[] = [];
  private paintGfx!: GameObjects.Graphics;
  private pathGfx!: GameObjects.Graphics;
  private fxGfx!: GameObjects.Graphics;
  private sparkGfx!: GameObjects.Graphics;
  private hud!: GameObjects.Text;
  private lockText!: GameObjects.Text;
  private painting = false;
  private brushIndex = 0;
  private eraseMode = false;
  private lastX = 0;
  private lastY = 0;
  private samples = 0;
  private aligned = 0;
  private covered = new Set<string>();
  private strokeCount = 0;
  private startedAt = 0;
  private ended = false;
  private dosePulse = 0;
  private uiBottom = 0;
  private onPathGlow = 0;
  private onPathTarget = 0;
  private washTint = 0;
  private washTintTarget = 0;
  private sparks: Spark[] = [];
  private strokes: Dab[][] = [];
  private currentStroke: Dab[] = [];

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
    this.onPathGlow = 0;
    this.onPathTarget = 0;
    this.washTint = 0;
    this.washTintTarget = 0;
    this.sparks = [];
    this.strokes = [];
    this.currentStroke = [];
    this.eraseMode = false;
    this.startedAt = Date.now();
  }

  create(): void {
    this.cameras.main.fadeIn(240, 26, 58, 66);
    playSoundtrack(this);

    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.uiBottom = height - 100;

    const { protocol } = this.centre;
    const pal = paletteFor(protocol.motif, protocol.dose);
    this.cameras.main.setBackgroundColor(pal.bg);
    this.washTint = pal.accent;
    this.washTintTarget = pal.accent;

    this.fxGfx = this.add.graphics().setDepth(0);
    this.drawAtmosphere(width, height, pal.bgAlt, pal.soft, pal.accent, protocol.dose);

    this.path = buildPathway(protocol.seed, width, height * 0.78);
    this.pathGfx = this.add.graphics().setDepth(1);
    this.drawPathGhost(protocol.dose, pal.path);

    this.paintGfx = this.add.graphics().setDepth(2);
    this.sparkGfx = this.add.graphics().setDepth(3);

    this.add
      .text(width / 2, 28, 'Paint along the subliminal pathway', {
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
        `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · drag to paint`,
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
      .text(16, height - 72, '', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setDepth(10);

    const brushY = height - 36;
    const swatchBaseX = width / 2 - 100;
    pal.brush.forEach((color, i) => {
      const swatch = this.add
        .circle(swatchBaseX + i * 42, brushY, 13, color)
        .setStrokeStyle(i === 0 ? 3 : 1, pal.ink, i === 0 ? 0.9 : 0.35)
        .setDepth(10)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', (pointer: Input.Pointer) => {
          pointer.event?.stopPropagation?.();
          this.brushIndex = i;
          this.eraseMode = false;
          this.refreshSwatches(brushY, pal.ink);
          swatch.setStrokeStyle(3, pal.ink, 0.9);
        });
    });

    // Soft eraser swatch
    const eraseSwatch = this.add
      .circle(swatchBaseX + pal.brush.length * 42, brushY, 13, 0xd8e4e0)
      .setStrokeStyle(1, pal.ink, 0.35)
      .setDepth(10)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', (pointer: Input.Pointer) => {
        pointer.event?.stopPropagation?.();
        this.eraseMode = true;
        this.refreshSwatches(brushY, pal.ink);
        eraseSwatch.setStrokeStyle(3, pal.ink, 0.9);
      });
    this.add
      .text(eraseSwatch.x, brushY, '⌫', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '11px',
        color: '#1a2420',
      })
      .setOrigin(0.5)
      .setDepth(11);

    makeButton(
      this,
      width - 88,
      brushY,
      'Settle',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => void this.finish()
    ).setDepth(10);

    makeButton(
      this,
      58,
      brushY,
      'Hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    ).setDepth(10);

    makeButton(
      this,
      width / 2,
      height - 72,
      'Undo stroke',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.undoStroke()
    )
      .setStyle({ fontSize: '14px', padding: { x: 12, y: 6 } })
      .setDepth(10);

    this.input.on('pointerdown', (p: Input.Pointer) => {
      if (this.ended || p.y > this.uiBottom) return;
      this.painting = true;
      this.currentStroke = [];
      this.strokeCount += 1;
      this.lastX = p.worldX;
      this.lastY = p.worldY;
      this.paintAt(p.worldX, p.worldY, true);
    });
    this.input.on('pointerup', () => {
      if (this.painting && this.currentStroke.length > 0) {
        this.strokes.push(this.currentStroke);
        this.currentStroke = [];
      }
      this.painting = false;
    });
    this.input.on('pointermove', (p: Input.Pointer) => {
      if (!this.painting || this.ended || !p.isDown) return;
      if (p.y > this.uiBottom) return;
      this.paintAt(p.worldX, p.worldY, false);
      this.lastX = p.worldX;
      this.lastY = p.worldY;
    });

    this.updateHud();

    this.tweens.add({
      targets: this.cameras.main,
      zoom: 1 + 0.006 + protocol.dose * 0.008,
      duration: 4200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private refreshSwatches(brushY: number, ink: number): void {
    this.children.list.forEach((obj) => {
      if (obj instanceof GameObjects.Arc && Math.abs(obj.y - brushY) < 1) {
        obj.setStrokeStyle(1, ink, 0.35);
      }
    });
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;

    const dose = this.centre.protocol.dose;
    this.dosePulse += delta * 0.00055;

    // Asymmetric: slow lock-on attack, keep the nicer deflate
    const rising = this.onPathTarget > this.onPathGlow;
    const glowBlend = Math.min(1, delta * (rising ? 0.0009 : 0.004));
    this.onPathGlow += (this.onPathTarget - this.onPathGlow) * glowBlend;
    if (!this.painting) {
      this.onPathTarget = Math.max(0, this.onPathTarget - delta * 0.0012);
    }

    // Atmosphere circles slowly drink the brush colour
    const tintBlend = Math.min(1, delta * 0.0015);
    this.washTint = this.mixColor(this.washTint, this.washTintTarget, tintBlend);

    this.lockText.setAlpha(this.onPathGlow * 0.45);

    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);

    this.fxGfx.clear();
    this.drawAtmosphere(
      width,
      height,
      pal.bgAlt,
      pal.soft,
      this.washTint,
      dose,
      this.dosePulse
    );

    this.pathGfx.clear();
    const ghostAlpha = 0.14 + dose * 0.05 + this.onPathGlow * 0.08;
    const pathColor = this.mixColor(pal.path, this.washTint, 0.35 * this.onPathGlow);
    this.drawPathGhost(dose, pathColor, ghostAlpha);

    this.updateSparks(delta);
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
    // Circles pick up brush tint — soft bleed into the wash
    const washA = this.mixColor(bgAlt, accent, 0.22);
    const washB = this.mixColor(soft, accent, 0.4);
    const washC = accent;

    this.fxGfx.fillStyle(washA, 0.42);
    this.fxGfx.fillCircle(
      width * (0.2 + Math.sin(pulse) * 0.012),
      height * 0.25,
      Math.max(width, height) * (0.3 + dose * 0.02)
    );
    this.fxGfx.fillStyle(washB, 0.26 + dose * 0.03);
    this.fxGfx.fillCircle(
      width * (0.8 + Math.cos(pulse * 0.7) * 0.012),
      height * 0.7,
      Math.max(width, height) * (0.34 + dose * 0.025)
    );
    this.fxGfx.fillStyle(washC, 0.06 + dose * 0.02 + this.onPathGlow * 0.025);
    this.fxGfx.fillCircle(
      width * 0.5,
      height * (0.45 + Math.sin(pulse * 0.8) * 0.015),
      Math.max(width, height) * (0.18 + dose * 0.03 + this.onPathGlow * 0.025)
    );

    if (dose >= 2) {
      for (let i = 0; i < 3; i++) {
        const t = pulse * 0.35 + i * 2.1;
        const x = width * (0.25 + i * 0.22 + Math.sin(t) * 0.03);
        const y = height * (0.3 + i * 0.12 + Math.cos(t * 0.7) * 0.03);
        this.fxGfx.fillStyle(accent, 0.04);
        this.fxGfx.fillCircle(x, y, 14 + dose * 3);
      }
    }
  }

  private drawPathGhost(dose: number, color: number, alphaBase?: number): void {
    const alpha = Math.min(0.42, alphaBase ?? 0.16 + dose * 0.05);
    const width = 6 + dose * 1.5 + this.onPathGlow * 2.5;
    this.pathGfx.lineStyle(width, color, alpha);
    this.pathGfx.beginPath();
    this.path.forEach((pt, i) => {
      if (i === 0) this.pathGfx.moveTo(pt.x, pt.y);
      else this.pathGfx.lineTo(pt.x, pt.y);
    });
    this.pathGfx.strokePath();
  }

  private paintAt(x: number, y: number, start: boolean): void {
    if (this.eraseMode) {
      this.eraseAt(x, y);
      return;
    }

    const pal = paletteFor(this.centre.protocol.motif, this.centre.protocol.dose);
    const baseColor = pal.brush[this.brushIndex] ?? pal.accent;
    const dose = this.centre.protocol.dose;
    const dist = nearestPathDistance(this.path, x, y);
    const threshold = 28 + dose * 6;
    const onPath = dist <= threshold;

    this.onPathTarget = onPath ? 1 : 0;
    if (onPath) this.lockText.setText('pathway locked');

    this.washTintTarget = baseColor;

    const color = onPath ? this.mixColor(baseColor, pal.path, 0.25) : baseColor;
    const radius = (8 + dose * 2) * (onPath ? 1.12 : 1);

    const dab: Dab = {
      x,
      y,
      lastX: this.lastX,
      lastY: this.lastY,
      color,
      radius,
      start,
      onPath,
    };
    this.currentStroke.push(dab);
    this.drawDab(dab);

    if (dose >= 2) {
      const ox = Math.sin(this.dosePulse * 1.2 + x * 0.008) * (2 + dose);
      const oy = Math.cos(this.dosePulse * 0.9 + y * 0.008) * (2 + dose);
      this.paintGfx.fillStyle(color, 0.12);
      this.paintGfx.fillCircle(x + ox, y + oy, radius * 1.15);
    }

    if (onPath && dose >= 1 && Math.random() < 0.2) {
      this.spawnSparks(x, y, pal.path, dose);
    }

    this.samples += 1;
    if (onPath) this.aligned += 1;
    this.covered.add(`${Math.round(x / 24)}:${Math.round(y / 24)}`);
    this.updateHud();
  }

  private drawDab(dab: Dab): void {
    if (dab.start) {
      this.paintGfx.fillStyle(dab.color, 0.9);
      this.paintGfx.fillCircle(dab.x, dab.y, dab.radius);
    } else {
      this.paintGfx.lineStyle(dab.radius * 2, dab.color, 0.9);
      this.paintGfx.beginPath();
      this.paintGfx.moveTo(dab.lastX, dab.lastY);
      this.paintGfx.lineTo(dab.x, dab.y);
      this.paintGfx.strokePath();
      this.paintGfx.fillStyle(dab.color, 0.9);
      this.paintGfx.fillCircle(dab.x, dab.y, dab.radius);
    }
  }

  private eraseAt(x: number, y: number): void {
    const radius = 22;
    let changed = false;
    const next: Dab[][] = [];
    for (const stroke of this.strokes) {
      const kept = stroke.filter((d) => Math.hypot(d.x - x, d.y - y) > radius);
      if (kept.length !== stroke.length) changed = true;
      if (kept.length > 0) next.push(kept);
    }
    if (this.currentStroke.length > 0) {
      const kept = this.currentStroke.filter(
        (d) => Math.hypot(d.x - x, d.y - y) > radius
      );
      if (kept.length !== this.currentStroke.length) changed = true;
      this.currentStroke = kept;
    }
    if (!changed) return;
    this.strokes = next;
    this.rebuildPaint();
    this.recomputeScore();
    this.updateHud();
  }

  private undoStroke(): void {
    if (this.strokes.length === 0) {
      this.lockText.setText('nothing to undo');
      this.lockText.setAlpha(0.5);
      this.tweens.add({ targets: this.lockText, alpha: 0, delay: 700, duration: 400 });
      return;
    }
    this.strokes.pop();
    this.strokeCount = Math.max(0, this.strokeCount - 1);
    this.rebuildPaint();
    this.recomputeScore();
    this.updateHud();
    this.lockText.setText('stroke lifted');
    this.lockText.setAlpha(0.55);
    this.tweens.add({ targets: this.lockText, alpha: 0, delay: 700, duration: 400 });
  }

  private rebuildPaint(): void {
    this.paintGfx.clear();
    for (const stroke of this.strokes) {
      for (const dab of stroke) this.drawDab(dab);
    }
    for (const dab of this.currentStroke) this.drawDab(dab);
  }

  private recomputeScore(): void {
    this.samples = 0;
    this.aligned = 0;
    this.covered = new Set();
    for (const stroke of this.strokes) {
      for (const dab of stroke) {
        this.samples += 1;
        if (dab.onPath) this.aligned += 1;
        this.covered.add(`${Math.round(dab.x / 24)}:${Math.round(dab.y / 24)}`);
      }
    }
  }

  private spawnSparks(x: number, y: number, color: number, dose: number): void {
    const a = Math.random() * Math.PI * 2;
    const speed = 12 + Math.random() * 18;
    this.sparks.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - 10,
      life: 0.45 + Math.random() * 0.25,
      color,
      size: 1.5 + Math.random() * 2 + dose * 0.3,
    });
    if (this.sparks.length > 24) this.sparks.splice(0, this.sparks.length - 24);
  }

  private updateSparks(delta: number): void {
    this.sparkGfx.clear();
    const dt = delta / 1000;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.life -= dt;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 40 * dt;
      this.sparkGfx.fillStyle(s.color, Math.min(1, s.life * 2));
      this.sparkGfx.fillCircle(s.x, s.y, s.size * s.life);
    }
  }

  private mixColor(a: number, b: number, t: number): number {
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

  private updateHud(): void {
    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const coverage = Math.min(1, this.covered.size / 40);
    const best = this.centre.bestToday;
    const bestBit = best
      ? ` · ward best ${(best.harmony * 100).toFixed(0)}%`
      : '';
    this.hud.setText(
      `Harmony ${(harmony * 100).toFixed(0)}% · Coverage ${(coverage * 100).toFixed(0)}% · Strokes ${this.strokeCount}${bestBit}`
    );
  }

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;
    this.painting = false;

    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const coverage = Math.min(1, this.covered.size / 40);

    try {
      const data = await submitSession({
        harmony,
        coverage,
        strokeCount: this.strokeCount,
        durationMs: Date.now() - this.startedAt,
      });
      this.scene.start('SessionReport', {
        centre: data.centre,
        report: data.report,
        ritual: 'paint',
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
        ritual: 'paint',
      });
    }
  }
}
