import { Scene } from 'phaser';
import type { CentreState, TripReport } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { makeButton, paletteFor } from '../game/theme';

type ReportData = {
  centre: CentreState;
  report: TripReport;
  offline?: boolean;
};

export class SessionReport extends Scene {
  private centre!: CentreState;
  private report!: TripReport;
  private offline = false;

  constructor() {
    super('SessionReport');
  }

  init(data: ReportData): void {
    this.centre = data.centre;
    this.report = data.report;
    this.offline = data.offline ?? false;
  }

  create(): void {
    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const pal = paletteFor(this.report.motif, this.report.dose);
    this.cameras.main.setBackgroundColor(pal.bg);

    const g = this.add.graphics();
    g.fillStyle(pal.bgAlt, 0.5);
    g.fillCircle(width * 0.3, height * 0.35, Math.max(width, height) * 0.3);
    g.fillStyle(pal.accent, 0.12);
    g.fillCircle(width * 0.7, height * 0.55, Math.max(width, height) * 0.28);

    this.add
      .text(width / 2, height * 0.22, 'Session settled', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '36px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    const lines = [
      `${this.report.username}'s trip report`,
      `Harmony ${(this.report.harmony * 100).toFixed(0)}%`,
      `Coverage ${(this.report.coverage * 100).toFixed(0)}%`,
      `${DOSE_LABELS[this.report.dose]} · ${MOTIF_LABELS[this.report.motif]}`,
      this.offline ? '(saved locally — centre sync missed)' : 'Logged to the shared centre',
      '',
      `${this.centre.sessionsToday} sessions today · ward avg ${(this.centre.avgHarmony * 100).toFixed(0)}%`,
    ];

    this.add
      .text(width / 2, height * 0.42, lines.join('\n'), {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '16px',
        color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        align: 'center',
        lineSpacing: 6,
      })
      .setOrigin(0.5);

    makeButton(
      this,
      width / 2 - 100,
      height * 0.72,
      'Paint again',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => this.scene.start('PaintSession', { centre: this.centre })
    );

    makeButton(
      this,
      width / 2 + 100,
      height * 0.72,
      'Back to hub',
      `#${pal.soft.toString(16).padStart(6, '0')}`,
      () => this.scene.start('Hub')
    );

    this.scale.on('resize', () => {
      this.scene.restart({
        centre: this.centre,
        report: this.report,
        offline: this.offline,
      });
    });
  }
}
