import { Scene, GameObjects } from 'phaser';
import type { CentreInitResponse, CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';
import { makeButton, paletteFor, protocolBlurb } from '../game/theme';

export class Hub extends Scene {
  private centre: CentreState | null = null;
  private voteButtons: GameObjects.Text[] = [];
  private loading = true;

  constructor() {
    super('Hub');
  }

  init(): void {
    this.centre = null;
    this.voteButtons = [];
    this.loading = true;
  }

  create(): void {
    void this.loadCentre();
    this.scale.on('resize', () => this.redraw());
  }

  private async loadCentre(): Promise<void> {
    try {
      const response = await fetch('/api/centre');
      if (!response.ok) throw new Error(`API ${response.status}`);
      this.centre = (await response.json()) as CentreInitResponse;
    } catch (error) {
      console.error('Failed to load centre:', error);
      this.centre = null;
    } finally {
      this.loading = false;
      this.redraw();
    }
  }

  private redraw(): void {
    this.children.removeAll();
    this.voteButtons = [];

    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const motif = this.centre?.protocol.motif ?? 'tide';
    const dose = this.centre?.protocol.dose ?? 1;
    const pal = paletteFor(motif, dose);
    this.cameras.main.setBackgroundColor(pal.bg);

    // Soft atmospheric wash
    const g = this.add.graphics();
    g.fillStyle(pal.bgAlt, 0.55);
    g.fillCircle(width * 0.18, height * 0.2, Math.max(width, height) * 0.35);
    g.fillStyle(pal.soft, 0.35);
    g.fillCircle(width * 0.85, height * 0.75, Math.max(width, height) * 0.4);
    g.fillStyle(pal.accent, 0.08 + dose * 0.04);
    g.fillCircle(width * 0.55, height * 0.35, Math.max(width, height) * 0.28);

    const title = this.add
      .text(width / 2, height * 0.1, 'Skipping Stones', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '42px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.17, 'Monitoring Centre · Paint Studio', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '16px',
        color: `#${pal.muted.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    if (this.loading) {
      this.add
        .text(width / 2, height * 0.45, 'Opening the ward…', {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '20px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        })
        .setOrigin(0.5);
      void title;
      return;
    }

    if (!this.centre) {
      this.add
        .text(width / 2, height * 0.4, 'Centre offline — tap to retry', {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '18px',
          color: `#${pal.accent.toString(16).padStart(6, '0')}`,
        })
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          this.loading = true;
          this.redraw();
          void this.loadCentre();
        });
      return;
    }

    const blurb = protocolBlurb(this.centre);
    this.add
      .text(
        width / 2,
        height * 0.26,
        [
          `Welcome, ${this.centre.username}`,
          blurb,
          `${this.centre.sessionsToday} sessions today · avg harmony ${(this.centre.avgHarmony * 100).toFixed(0)}%`,
          this.centre.protocol.source === 'ai'
            ? 'AI protocol running — votes season it once the ward wakes'
            : 'Ward vote is shaping today’s dose',
        ].join('\n'),
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '15px',
          color: `#${pal.ink.toString(16).padStart(6, '0')}`,
          align: 'center',
          lineSpacing: 6,
        }
      )
      .setOrigin(0.5);

    // Operator: enter the ride
    makeButton(
      this,
      width / 2,
      height * 0.48,
      'Enter paint session',
      `#${pal.accent.toString(16).padStart(6, '0')}`,
      () => {
        this.scene.start('PaintSession', { centre: this.centre });
      }
    );

    // Vote strip — optional seasoning
    this.add
      .text(width / 2, height * 0.58, 'Next protocol (optional vote)', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '13px',
        color: `#${pal.muted.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    const options = this.centre.voteOptions;
    const gap = Math.min(150, width / (options.length + 1));
    const startX = width / 2 - ((options.length - 1) * gap) / 2;
    options.forEach((opt, i) => {
      const tally = this.centre?.voteTallies[opt.id] ?? 0;
      const btn = makeButton(
        this,
        startX + i * gap,
        height * 0.68,
        `${opt.label}\n${tally}`,
        `#${pal.soft.toString(16).padStart(6, '0')}`,
        () => void this.vote(opt.id)
      );
      btn.setStyle({
        fontSize: '13px',
        align: 'center',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
        backgroundColor: `#${pal.soft.toString(16).padStart(6, '0')}`,
        padding: { x: 10, y: 8 },
      });
      this.voteButtons.push(btn);
    });

    const reports = this.centre.recentReports
      .slice(0, 4)
      .map(
        (r) =>
          `${r.username} · ${(r.harmony * 100).toFixed(0)}% · ${DOSE_LABELS[r.dose]} / ${MOTIF_LABELS[r.motif]}`
      )
      .join('\n');

    this.add
      .text(
        width / 2,
        height * 0.86,
        reports.length > 0 ? `Recent trip reports\n${reports}` : 'No sessions yet — be the first brush.',
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '12px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
          align: 'center',
          lineSpacing: 4,
        }
      )
      .setOrigin(0.5);
  }

  private async vote(optionId: string): Promise<void> {
    try {
      const response = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ optionId }),
      });
      if (!response.ok) throw new Error(`API ${response.status}`);
      const data = (await response.json()) as {
        centre: CentreState;
        message: string;
      };
      this.centre = data.centre;
      this.redraw();
      this.flash(data.message);
    } catch (error) {
      console.error('Vote failed:', error);
      this.flash('Vote failed — AI protocol still running.');
    }
  }

  private flash(message: string): void {
    const { width, height } = this.scale;
    const t = this.add
      .text(width / 2, height * 0.78, message, {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: '#f7efe6',
        backgroundColor: '#00000088',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5);
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1800,
      duration: 500,
      onComplete: () => t.destroy(),
    });
  }
}
