import { Scene, GameObjects, Math as PhaserMath, Input } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { playSoundtrack, softUiBlip } from '../audio/soundtrack';
import { submitSession } from '../api/centreClient';
import {
  buildPathway,
  makeButton,
  nearestPathDistance,
  paletteFor,
  type Point,
} from '../game/theme';

type WalkData = {
  centre: CentreState;
};

type Pollen = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
};

export class NatureWalkSession extends Scene {
  private centre!: CentreState;
  private path: Point[] = [];
  private fxGfx!: GameObjects.Graphics;
  private pathGfx!: GameObjects.Graphics;
  private pollenGfx!: GameObjects.Graphics;
  private walker!: GameObjects.Arc;
  private glow!: GameObjects.Arc;
  private hud!: GameObjects.Text;
  private lockText!: GameObjects.Text;
  private samples = 0;
  private aligned = 0;
  private covered = new Set<string>();
  private startedAt = 0;
  private ended = false;
  private dosePulse = 0;
  private onPathGlow = 0;
  private onPathTarget = 0;
  private washTint = 0;
  private progress = 0;
  private pollen: Pollen[] = [];
  private playTop = 100;
  private playBottom = 0;

  constructor() {
    super('NatureWalkSession');
  }

  init(data: WalkData): void {
    this.centre = data.centre;
    this.path = [];
    this.samples = 0;
    this.aligned = 0;
    this.covered = new Set();
    this.ended = false;
    this.dosePulse = 0;
    this.onPathGlow = 0;
    this.onPathTarget = 0;
    this.progress = 0;
    this.pollen = [];
    this.startedAt = Date.now();
  }

  create(): void {
    this.cameras.main.fadeIn(240, 26, 58, 66);
    playSoundtrack(this);

    const { width, height } = this.scale;
    this.cameras.resize(width, height);
    this.playTop = 100;
    this.playBottom = height - 90;

    const { protocol } = this.centre;
    const pal = paletteFor(protocol.motif, protocol.dose);
    this.cameras.main.setBackgroundColor(pal.bg);
    this.washTint = pal.path;

    this.fxGfx = this.add.graphics().setDepth(0);
    this.drawCanopy(width, height, pal, protocol.dose);

    this.path = buildPathway(protocol.seed ^ 0xa11, width, height * 0.78);
    this.pathGfx = this.add.graphics().setDepth(1);
    this.drawPathGhost(protocol.dose, pal.path, 0.16 + protocol.dose * 0.05);

    this.pollenGfx = this.add.graphics().setDepth(2);

    const start = this.path[0]!;
    const end = this.path[this.path.length - 1]!;

    // Destination hush — soft marker at path end
    this.add
      .circle(end.x, end.y, 18, pal.path, 0.2)
      .setStrokeStyle(2, pal.accent, 0.35)
      .setDepth(3);
    this.add
      .circle(end.x, end.y, 6, pal.accent, 0.55)
      .setDepth(3);

    this.glow = this.add
      .circle(start.x, start.y, 28, pal.path, 0.15)
      .setDepth(4);
    this.walker = this.add
      .circle(start.x, start.y, 14, pal.accent, 0.95)
      .setStrokeStyle(2, pal.ink, 0.35)
      .setDepth(5)
      .setInteractive({ useHandCursor: true, draggable: true });

    this.input.setDraggable(this.walker);

    this.add
      .text(width / 2, 28, 'Walk the quiet path through the canopy', {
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
        `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · drag your light`,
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

    this.wireDrag();
    this.updateHud();

    this.tweens.add({
      targets: this.glow,
      scale: 1.25,
      alpha: 0.08,
      duration: 2400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private wireDrag(): void {
    this.input.on('dragstart', (_p: Input.Pointer, obj: GameObjects.GameObject) => {
      if (obj !== this.walker || this.ended) return;
      softUiBlip(this, 360);
      this.tweens.add({
        targets: this.walker,
        scale: 1.15,
        duration: 180,
        ease: 'Sine.easeOut',
      });
    });

    this.input.on(
      'drag',
      (
        _p: Input.Pointer,
        obj: GameObjects.GameObject,
        dragX: number,
        dragY: number
      ) => {
        if (obj !== this.walker || this.ended) return;
        const x = PhaserMath.Clamp(dragX, 30, this.scale.width - 30);
        const y = PhaserMath.Clamp(dragY, this.playTop, this.playBottom - 20);
        this.walker.setPosition(x, y);
        this.glow.setPosition(x, y);
        this.sampleStep(x, y);
      }
    );

    this.input.on('dragend', (_p: Input.Pointer, obj: GameObjects.GameObject) => {
      if (obj !== this.walker) return;
      this.tweens.add({
        targets: this.walker,
        scale: 1,
        duration: 240,
        ease: 'Cubic.easeOut',
      });
    });

    // Tap ahead on path to gently step
    this.input.on('pointerdown', (p: Input.Pointer) => {
      if (this.ended || p.y > this.playBottom) return;
      if (p.y < this.playTop) return;
      // ignore if starting a drag on walker
      const d = PhaserMath.Distance.Between(p.worldX, p.worldY, this.walker.x, this.walker.y);
      if (d < 28) return;

      const targetX = PhaserMath.Clamp(p.worldX, 30, this.scale.width - 30);
      const targetY = PhaserMath.Clamp(p.worldY, this.playTop, this.playBottom - 20);
      this.tweens.add({
        targets: [this.walker, this.glow],
        x: targetX,
        y: targetY,
        duration: 520,
        ease: 'Sine.easeInOut',
        onUpdate: () => this.sampleStep(this.walker.x, this.walker.y),
      });
    });
  }

  override update(_time: number, delta: number): void {
    if (this.ended) return;
    const dose = this.centre.protocol.dose;
    this.dosePulse += delta * 0.00045;

    const rising = this.onPathTarget > this.onPathGlow;
    const blend = Math.min(1, delta * (rising ? 0.0008 : 0.0035));
    this.onPathGlow += (this.onPathTarget - this.onPathGlow) * blend;

    this.lockText.setAlpha(this.onPathGlow * 0.5);

    const { width, height } = this.scale;
    const pal = paletteFor(this.centre.protocol.motif, dose);
    this.washTint = this.mix(this.washTint, pal.path, 0.02);

    this.fxGfx.clear();
    this.drawCanopy(width, height, pal, dose);

    this.pathGfx.clear();
    const alpha = 0.12 + dose * 0.05 + this.onPathGlow * 0.1;
    const pathColor = this.mix(pal.path, pal.accent, this.onPathGlow * 0.25);
    this.drawPathGhost(dose, pathColor, alpha);

    this.updatePollen(delta, dose, pal.path);

    // End of path auto-settle
    if (this.progress >= 0.92 && this.aligned / Math.max(1, this.samples) > 0.45) {
      void this.finish();
    }
  }

  private sampleStep(x: number, y: number): void {
    const dose = this.centre.protocol.dose;
    const dist = nearestPathDistance(this.path, x, y);
    const threshold = 32 + dose * 8;
    const onPath = dist <= threshold;
    this.onPathTarget = onPath ? 1 : 0;
    if (onPath) this.lockText.setText('on the path');

    this.samples += 1;
    if (onPath) {
      this.aligned += 1;
      if (Math.random() < 0.15) this.spawnPollen(x, y);
    }
    this.covered.add(`${Math.round(x / 28)}:${Math.round(y / 28)}`);

    // Progress = how far along path x-wise
    const startX = this.path[0]!.x;
    const endX = this.path[this.path.length - 1]!.x;
    this.progress = PhaserMath.Clamp((x - startX) / Math.max(1, endX - startX), 0, 1);
    this.updateHud();
  }

  private drawCanopy(
    width: number,
    height: number,
    pal: ReturnType<typeof paletteFor>,
    dose: number
  ): void {
    const pulse = this.dosePulse;
    const a = this.mix(pal.bgAlt, this.washTint, 0.2);
    const b = this.mix(pal.soft, this.washTint, 0.35);

    this.fxGfx.fillStyle(a, 0.45);
    this.fxGfx.fillCircle(
      width * (0.2 + Math.sin(pulse) * 0.01),
      height * 0.22,
      Math.max(width, height) * 0.34
    );
    this.fxGfx.fillStyle(b, 0.3);
    this.fxGfx.fillCircle(width * 0.78, height * 0.7, Math.max(width, height) * 0.38);
    this.fxGfx.fillStyle(pal.accent, 0.04 + dose * 0.015 + this.onPathGlow * 0.03);
    this.fxGfx.fillCircle(
      width * 0.5,
      height * (0.42 + Math.sin(pulse * 0.7) * 0.02),
      Math.max(width, height) * (0.16 + this.onPathGlow * 0.04)
    );

    // Soft tree trunks suggestion
    this.fxGfx.lineStyle(3, pal.soft, 0.12);
    for (let i = 0; i < 5; i++) {
      const x = width * (0.12 + i * 0.18);
      this.fxGfx.beginPath();
      this.fxGfx.moveTo(x, height * 0.35);
      this.fxGfx.lineTo(x + Math.sin(pulse + i) * 8, height * 0.85);
      this.fxGfx.strokePath();
    }
  }

  private drawPathGhost(dose: number, color: number, alpha: number): void {
    this.pathGfx.lineStyle(7 + dose + this.onPathGlow * 3, color, Math.min(0.45, alpha));
    this.pathGfx.beginPath();
    this.path.forEach((pt, i) => {
      if (i === 0) this.pathGfx.moveTo(pt.x, pt.y);
      else this.pathGfx.lineTo(pt.x, pt.y);
    });
    this.pathGfx.strokePath();

    // Stepping stones along path
    for (let i = 0; i < this.path.length; i += 4) {
      const pt = this.path[i]!;
      this.pathGfx.fillStyle(color, 0.12 + this.onPathGlow * 0.1);
      this.pathGfx.fillCircle(pt.x, pt.y, 5 + dose);
    }
  }

  private spawnPollen(x: number, y: number): void {
    this.pollen.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 20,
      vy: -10 - Math.random() * 20,
      life: 0.8 + Math.random() * 0.6,
      size: 1.5 + Math.random() * 2,
    });
    if (this.pollen.length > 40) this.pollen.splice(0, this.pollen.length - 40);
  }

  private updatePollen(delta: number, dose: number, color: number): void {
    this.pollenGfx.clear();
    const dt = delta / 1000;
    for (let i = this.pollen.length - 1; i >= 0; i--) {
      const p = this.pollen[i]!;
      p.life -= dt * (0.35 + dose * 0.05);
      if (p.life <= 0) {
        this.pollen.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx += Math.sin(this.dosePulse + p.x * 0.01) * 8 * dt;
      this.pollenGfx.fillStyle(color, Math.min(0.5, p.life));
      this.pollenGfx.fillCircle(p.x, p.y, p.size * p.life);
    }
  }

  private updateHud(): void {
    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const best = this.centre.bestToday;
    const bestBit = best ? ` · ward best ${(best.harmony * 100).toFixed(0)}%` : '';
    this.hud.setText(
      `Harmony ${(harmony * 100).toFixed(0)}% · Path ${(this.progress * 100).toFixed(0)}%${bestBit}`
    );
  }

  private async finish(): Promise<void> {
    if (this.ended) return;
    this.ended = true;

    const harmony = this.samples > 0 ? this.aligned / this.samples : 0;
    const coverage = this.progress;

    try {
      const data = await submitSession({
        harmony,
        coverage,
        strokeCount: this.samples,
        durationMs: Date.now() - this.startedAt,
      });
      this.scene.start('SessionReport', {
        centre: data.centre,
        report: data.report,
        ritual: 'walk',
      });
    } catch (error) {
      console.error('Walk session submit failed:', error);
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
        ritual: 'walk',
      });
    }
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
