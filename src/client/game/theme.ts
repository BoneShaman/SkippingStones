import type { Scene, GameObjects } from 'phaser';
import type { CentreState } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';

export type Palette = {
  bg: number;
  bgAlt: number;
  ink: number;
  muted: number;
  accent: number;
  soft: number;
  path: number;
  brush: number[];
};

const MOTIF_PALETTES: Record<string, Palette> = {
  tide: {
    bg: 0x1a3a42,
    bgAlt: 0x24555f,
    ink: 0xe8f4f2,
    muted: 0x8eb8b4,
    accent: 0xf0a07a,
    soft: 0x3d7a82,
    path: 0x7ec8c0,
    brush: [0xf0a07a, 0x7ec8c0, 0xe8d5a3, 0xc4e0dc],
  },
  canopy: {
    bg: 0x1e3328,
    bgAlt: 0x2a4a38,
    ink: 0xf2f0e4,
    muted: 0xa3b89a,
    accent: 0xe8b86d,
    soft: 0x3f6b52,
    path: 0xa8d48a,
    brush: [0xe8b86d, 0xa8d48a, 0xd4e0c8, 0x6fa88a],
  },
  ember: {
    bg: 0x2a221c,
    bgAlt: 0x3d3028,
    ink: 0xf7efe6,
    muted: 0xc4a892,
    accent: 0xe07a5f,
    soft: 0x5c4036,
    path: 0xf2c14e,
    brush: [0xe07a5f, 0xf2c14e, 0xf7efe6, 0xb86b4b],
  },
  mist: {
    bg: 0x243038,
    bgAlt: 0x334550,
    ink: 0xeef3f6,
    muted: 0x9aafb8,
    accent: 0xd4a5c0,
    soft: 0x4a6270,
    path: 0xa8c5d4,
    brush: [0xd4a5c0, 0xa8c5d4, 0xeef3f6, 0x7a9eae],
  },
};

export function paletteFor(motif: string, dose: number): Palette {
  const base = MOTIF_PALETTES[motif] ?? MOTIF_PALETTES.tide!;
  if (dose < 2) return base;
  // Higher dose: push accent hotter / path brighter
  return {
    ...base,
    accent: dose >= 3 ? 0xff8f6b : base.accent,
    path: dose >= 3 ? 0xb8fff0 : base.path,
  };
}

export function protocolBlurb(centre: CentreState): string {
  const { protocol } = centre;
  const src = protocol.source === 'vote' ? 'ward vote' : 'AI fallback';
  return `${DOSE_LABELS[protocol.dose]} · ${MOTIF_LABELS[protocol.motif]} · ${src}`;
}

export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export type Point = { x: number; y: number };

/** Hidden subliminal pathway the patient tries to paint along */
export function buildPathway(
  seed: number,
  width: number,
  height: number,
  points = 48
): Point[] {
  const rand = mulberry32(seed);
  const path: Point[] = [];
  const marginX = width * 0.12;
  const marginY = height * 0.18;
  const amp = height * (0.12 + rand() * 0.18);
  const waves = 1.5 + rand() * 2.5;
  const phase = rand() * Math.PI * 2;

  for (let i = 0; i < points; i++) {
    const t = i / (points - 1);
    const x = marginX + t * (width - marginX * 2);
    const y =
      height * 0.5 +
      Math.sin(t * Math.PI * waves + phase) * amp +
      Math.sin(t * Math.PI * 2 + rand()) * amp * 0.25;
    path.push({
      x,
      y: Math.min(height - marginY, Math.max(marginY, y)),
    });
  }
  return path;
}

export function nearestPathDistance(path: Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const d = distToSegment(x, y, a.x, a.y, b.x, b.y);
    if (d < best) best = d;
  }
  return best;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function makeButton(
  scene: Scene,
  x: number,
  y: number,
  label: string,
  fill: string,
  onClick: () => void
): GameObjects.Text {
  const button = scene.add
    .text(x, y, label, {
      fontFamily: 'Fraunces, Georgia, serif',
      fontSize: '22px',
      color: '#1a2420',
      backgroundColor: fill,
      padding: { x: 18, y: 10 },
    })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true })
    .on('pointerover', () => button.setAlpha(0.88))
    .on('pointerout', () => button.setAlpha(1))
    .on('pointerdown', onClick);
  return button;
}
