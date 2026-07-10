import { Scene } from 'phaser';
import type { CentreState, TripReport } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { isDemoMode } from '../api/centreClient';
import { playSettleChime } from '../audio/soundtrack';
import { makeButton, paletteFor } from '../game/theme';
import {
  buildTripCardModel,
  copyTripReport,
  type TripCardModel,
} from '../game/tripCard';

type ReportData = {
  centre: CentreState;
  report: TripReport;
  offline?: boolean;
  ritual?: 'paint' | 'shells' | 'walk';
};

export class SessionReport extends Scene {
  private centre!: CentreState;
  private report!: TripReport;
  private offline = false;
  private ritual: 'paint' | 'shells' | 'walk' = 'paint';
  private model!: TripCardModel;

  constructor() {
    super('SessionReport');
  }

  init(data: ReportData): void {
    this.centre = data.centre;
    this.report = data.report;
    this.offline = data.offline ?? false;
    this.ritual = data.ritual ?? 'paint';
    this.model = buildTripCardModel(this.report, this.centre, this.ritual);
  }

  create(): void {
    this.cameras.main.fadeIn(260, 26, 58, 66);
    playSettleChime(this, this.report.harmony);

    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const pal = paletteFor(this.report.motif, this.report.dose);
    this.cameras.main.setBackgroundColor(pal.bg);

    const wash = this.add.graphics();
    wash.fillStyle(pal.bgAlt, 0.5);
    wash.fillCircle(width * 0.18, height * 0.22, Math.max(width, height) * 0.28);
    wash.fillStyle(this.mix(pal.accent, pal.path, this.report.harmony), 0.14);
    wash.fillCircle(width * 0.82, height * 0.7, Math.max(width, height) * 0.32);

    // Share card
    const cardW = Math.min(420, width * 0.86);
    const cardH = Math.min(320, height * 0.52);
    const cardX = width / 2;
    const cardY = height * 0.42;

    const card = this.add.graphics().setDepth(1);
    card.fillStyle(pal.bgAlt, 0.92);
    card.fillRoundedRect(cardX - cardW / 2, cardY - cardH / 2, cardW, cardH, 18);
    card.lineStyle(2, pal.accent, 0.35 + this.report.harmony * 0.4);
    card.strokeRoundedRect(cardX - cardW / 2, cardY - cardH / 2, cardW, cardH, 18);

    // Mini pathway motif on card
    const pathGfx = this.add.graphics().setDepth(2);
    pathGfx.lineStyle(3, pal.path, 0.45 + this.report.harmony * 0.35);
    pathGfx.beginPath();
    const pathY = cardY - cardH * 0.28;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = cardX - cardW * 0.38 + t * cardW * 0.76;
      const y = pathY + Math.sin(t * Math.PI * 2.2) * 14 * (0.6 + this.report.harmony);
      if (i === 0) pathGfx.moveTo(x, y);
      else pathGfx.lineTo(x, y);
    }
    pathGfx.strokePath();

    // Harmony meter
    const meterW = cardW * 0.7;
    const meterX = cardX - meterW / 2;
    const meterY = cardY + cardH * 0.08;
    card.fillStyle(pal.soft, 0.55);
    card.fillRoundedRect(meterX, meterY, meterW, 10, 5);
    card.fillStyle(pal.accent, 0.95);
    card.fillRoundedRect(
      meterX,
      meterY,
      Math.max(8, meterW * this.report.harmony),
      10,
      5
    );

    const ink = `#${pal.ink.toString(16).padStart(6, '0')}`;
    const muted = `#${pal.muted.toString(16).padStart(6, '0')}`;

    this.add
      .text(cardX, cardY - cardH * 0.42, ritualLabel(this.ritual), {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '15px',
        color: muted,
      })
      .setOrigin(0.5)
      .setDepth(3);

    this.add
      .text(cardX, cardY - cardH * 0.12, this.model.headline, {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '34px',
        color: ink,
      })
      .setOrigin(0.5)
      .setDepth(3);

    const body = [
      `${this.report.username}`,
      `Harmony ${(this.report.harmony * 100).toFixed(0)}% · Coverage ${(this.report.coverage * 100).toFixed(0)}%`,
      `${DOSE_LABELS[this.report.dose]} · ${MOTIF_LABELS[this.report.motif]}`,
      this.model.compare,
      this.model.leadLine,
      this.offline ? 'saved locally' : 'logged to the shared centre',
    ]
      .filter(Boolean)
      .join('\n');

    this.add
      .text(cardX, cardY + cardH * 0.28, body, {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: muted,
        align: 'center',
        lineSpacing: 5,
      })
      .setOrigin(0.5)
      .setDepth(3);

    makeButton(
      this,
      width / 2,
      height * 0.74,
      'Copy trip report',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => void this.copyShare()
    ).setDepth(10);

    makeButton(
      this,
      width / 2 - 110,
      height * 0.86,
      againLabel(this.ritual),
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start(sceneForRitual(this.ritual), { centre: this.centre })
    ).setDepth(10);

    makeButton(
      this,
      width / 2 + 110,
      height * 0.86,
      'Back to hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    ).setDepth(10);

    this.tweens.add({
      targets: wash,
      alpha: 0.75,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private async copyShare(): Promise<void> {
    const ok = await copyTripReport(this.model.shareText);
    this.flash(ok ? 'Trip report copied — paste in the comments' : 'Copy failed');

    if (ok && !isDemoMode()) {
      try {
        const { showToast } = await import('@devvit/web/client');
        showToast('Trip report copied');
      } catch {
        // demo / unavailable
      }
    }
  }

  private flash(message: string): void {
    const { width, height } = this.scale;
    const t = this.add
      .text(width / 2, height * 0.68, message, {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: '#f7efe6',
        backgroundColor: '#00000088',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(20);
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1600,
      duration: 400,
      onComplete: () => t.destroy(),
    });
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

function ritualLabel(ritual: 'paint' | 'shells' | 'walk'): string {
  if (ritual === 'shells') return 'Skipping Stones · Shell shore';
  if (ritual === 'walk') return 'Skipping Stones · Nature walk';
  return 'Skipping Stones · Paint studio';
}

function againLabel(ritual: 'paint' | 'shells' | 'walk'): string {
  if (ritual === 'shells') return 'Shells again';
  if (ritual === 'walk') return 'Walk again';
  return 'Paint again';
}

function sceneForRitual(ritual: 'paint' | 'shells' | 'walk'): string {
  if (ritual === 'shells') return 'ShellSession';
  if (ritual === 'walk') return 'NatureWalkSession';
  return 'PaintSession';
}
