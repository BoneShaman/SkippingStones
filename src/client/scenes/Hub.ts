import { Scene, GameObjects } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS } from '../../shared/protocol';
import { castVote, fetchCentre, isDemoMode } from '../api/centreClient';
import {
  isSoundtrackOn,
  playSoundtrack,
  setSoundtrackEnabled,
  softUiBlip,
} from '../audio/soundtrack';
import { paletteFor, protocolBlurb } from '../game/theme';

type RoomDef = {
  title: string;
  blurb: string;
  fill: number;
  scene: string;
};

export class Hub extends Scene {
  private centre: CentreState | null = null;
  private loading = true;

  constructor() {
    super('Hub');
  }

  init(): void {
    this.centre = null;
    this.loading = true;
  }

  create(): void {
    this.cameras.main.fadeIn(280, 26, 58, 66);
    void this.loadCentre();
    this.scale.on('resize', () => this.redraw());
  }

  private async loadCentre(): Promise<void> {
    try {
      this.centre = await fetchCentre();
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

    const { width, height } = this.scale;
    this.cameras.resize(width, height);

    const motif = this.centre?.protocol.motif ?? 'tide';
    const dose = this.centre?.protocol.dose ?? 1;
    const pal = paletteFor(motif, dose);
    this.cameras.main.setBackgroundColor(pal.bg);

    const g = this.add.graphics();
    g.fillStyle(pal.bgAlt, 0.55);
    g.fillCircle(width * 0.18, height * 0.18, Math.max(width, height) * 0.32);
    g.fillStyle(pal.soft, 0.32);
    g.fillCircle(width * 0.86, height * 0.78, Math.max(width, height) * 0.38);
    g.fillStyle(pal.accent, 0.07 + dose * 0.03);
    g.fillCircle(width * 0.55, height * 0.32, Math.max(width, height) * 0.24);

    this.add
      .text(width / 2, height * 0.07, 'Skipping Stones', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '40px',
        color: `#${pal.ink.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    this.add
      .text(width / 2, height * 0.13, 'Monitoring Centre · three quiet rooms', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '15px',
        color: `#${pal.muted.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    if (isDemoMode()) {
      this.add
        .text(width / 2, height * 0.165, 'local demo · localStorage ward', {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '12px',
          color: `#${pal.accent.toString(16).padStart(6, '0')}`,
        })
        .setOrigin(0.5);
    }

    if (this.loading) {
      this.add
        .text(width / 2, height * 0.45, 'Opening the ward…', {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '20px',
          color: `#${pal.muted.toString(16).padStart(6, '0')}`,
        })
        .setOrigin(0.5);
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
    const best = this.centre.bestToday;
    const leadLine = best
      ? `Ward lead · ${best.username} · ${(best.harmony * 100).toFixed(0)}%`
      : 'Ward lead · open';

    this.add
      .text(
        width / 2,
        height * 0.22,
        [
          `Welcome, ${this.centre.username}`,
          blurb,
          `${this.centre.sessionsToday} sessions · avg ${(this.centre.avgHarmony * 100).toFixed(0)}% · ${leadLine}`,
        ].join('\n'),
        {
          fontFamily: 'Nunito, system-ui, sans-serif',
          fontSize: '14px',
          color: `#${pal.ink.toString(16).padStart(6, '0')}`,
          align: 'center',
          lineSpacing: 5,
        }
      )
      .setOrigin(0.5);

    const rooms: RoomDef[] = [
      {
        title: 'Paint',
        blurb: 'Trace the pathway',
        fill: pal.accent,
        scene: 'PaintSession',
      },
      {
        title: 'Shells',
        blurb: 'Match on the tide',
        fill: pal.path,
        scene: 'ShellSession',
      },
      {
        title: 'Walk',
        blurb: 'Follow the canopy',
        fill: pal.soft,
        scene: 'NatureWalkSession',
      },
    ];

    const cardW = Math.min(150, width * 0.28);
    const cardH = Math.min(110, height * 0.16);
    const gap = 16;
    const totalW = rooms.length * cardW + (rooms.length - 1) * gap;
    const startX = width / 2 - totalW / 2 + cardW / 2;
    const cardY = height * 0.4;

    rooms.forEach((room, i) => {
      this.addRoomCard(
        startX + i * (cardW + gap),
        cardY,
        cardW,
        cardH,
        room,
        pal.ink,
        pal.muted
      );
    });

    const soundLabel = isSoundtrackOn() ? 'Cosy chill · on' : 'Cosy chill · off';
    this.addTextButton(
      width / 2,
      height * 0.54,
      soundLabel,
      pal.soft,
      pal.ink,
      () => {
        const next = !isSoundtrackOn();
        void setSoundtrackEnabled(this, next).then(() => this.redraw());
      }
    );

    this.add
      .text(width / 2, height * 0.6, 'Season tomorrow’s protocol', {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '12px',
        color: `#${pal.muted.toString(16).padStart(6, '0')}`,
      })
      .setOrigin(0.5);

    const options = this.centre.voteOptions;
    const vGap = Math.min(120, width / (options.length + 1));
    const vStart = width / 2 - ((options.length - 1) * vGap) / 2;
    options.forEach((opt, i) => {
      const tally = this.centre?.voteTallies[opt.id] ?? 0;
      this.addTextButton(
        vStart + i * vGap,
        height * 0.68,
        `${opt.label}\n${tally}`,
        pal.soft,
        pal.ink,
        () => void this.vote(opt.id),
        12
      );
    });

    const ranked = [...this.centre.recentReports]
      .sort((a, b) => b.harmony - a.harmony)
      .slice(0, 4);
    const reports = ranked
      .map(
        (r, i) =>
          `${i + 1}. ${r.username} · ${(r.harmony * 100).toFixed(0)}% · ${DOSE_LABELS[r.dose]}`
      )
      .join('\n');

    this.add
      .text(
        width / 2,
        height * 0.86,
        reports.length > 0
          ? `Today’s pathway board\n${reports}`
          : 'Pathway board empty — step into a room.',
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

  private addRoomCard(
    x: number,
    y: number,
    w: number,
    h: number,
    room: RoomDef,
    ink: number,
    muted: number
  ): void {
    const gfx = this.add.graphics();
    gfx.fillStyle(room.fill, 0.88);
    gfx.fillRoundedRect(x - w / 2, y - h / 2, w, h, 16);
    gfx.lineStyle(2, 0xffffff, 0.18);
    gfx.strokeRoundedRect(x - w / 2, y - h / 2, w, h, 16);

    this.add
      .text(x, y - 14, room.title, {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '22px',
        color: '#1a2420',
      })
      .setOrigin(0.5);

    this.add
      .text(x, y + 18, room.blurb, {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '12px',
        color: '#1a2420',
      })
      .setOrigin(0.5)
      .setAlpha(0.75);

    const zone = this.add
      .zone(x, y, w, h)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => gfx.setAlpha(0.82))
      .on('pointerout', () => gfx.setAlpha(1))
      .on('pointerdown', () => {
        softUiBlip(this, 340);
        playSoundtrack(this);
        this.cameras.main.fadeOut(200, 26, 58, 66);
        this.cameras.main.once('camerafadeoutcomplete', () => {
          this.scene.start(room.scene, { centre: this.centre });
        });
      });

    void zone;
    void ink;
    void muted;
  }

  private addTextButton(
    x: number,
    y: number,
    label: string,
    fill: number,
    ink: number,
    onClick: () => void,
    fontSize = 14
  ): GameObjects.Text {
    const btn = this.add
      .text(x, y, label, {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: `${fontSize}px`,
        color: `#${ink.toString(16).padStart(6, '0')}`,
        backgroundColor: `#${fill.toString(16).padStart(6, '0')}`,
        padding: { x: 12, y: 8 },
        align: 'center',
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true })
      .on('pointerover', () => btn.setAlpha(0.88))
      .on('pointerout', () => btn.setAlpha(1))
      .on('pointerdown', onClick);
    return btn;
  }

  private async vote(optionId: string): Promise<void> {
    try {
      const data = await castVote(optionId);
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
      .text(width / 2, height * 0.76, message, {
        fontFamily: 'Nunito, system-ui, sans-serif',
        fontSize: '14px',
        color: '#f7efe6',
        backgroundColor: '#00000088',
        padding: { x: 12, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(30);
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 1800,
      duration: 500,
      onComplete: () => t.destroy(),
    });
  }
}
