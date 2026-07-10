/** Dose intensity 0 soft studio → 1 full psychedelic transform */
export type DoseLevel = 0 | 1 | 2 | 3;

export type ProtocolSource = 'ai' | 'vote';

export type Motif = 'tide' | 'canopy' | 'ember' | 'mist';

export type CentreProtocol = {
  dayKey: string;
  dose: DoseLevel;
  motif: Motif;
  seed: number;
  source: ProtocolSource;
  votingEnabled: boolean;
};

export type VoteOption = {
  id: string;
  label: string;
  dose: DoseLevel;
  motif: Motif;
};

export const DOSE_LABELS: Record<DoseLevel, string> = {
  0: 'Soft light',
  1: 'Warm bloom',
  2: 'Open pathway',
  3: 'Deep colour',
};

export const MOTIF_LABELS: Record<Motif, string> = {
  tide: 'Tide wash',
  canopy: 'Canopy drift',
  ember: 'Ember hush',
  mist: 'Morning mist',
};

export const VOTE_OPTIONS: VoteOption[] = [
  { id: 'soft-tide', label: 'Soft tide', dose: 0, motif: 'tide' },
  { id: 'warm-canopy', label: 'Warm canopy', dose: 1, motif: 'canopy' },
  { id: 'open-ember', label: 'Open ember', dose: 2, motif: 'ember' },
  { id: 'deep-mist', label: 'Deep mist', dose: 3, motif: 'mist' },
];

const MOTIFS: Motif[] = ['tide', 'canopy', 'ember', 'mist'];

export function dayKeyFromDate(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Deterministic hash for AI fallback protocols */
export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Always-on AI protocol so the centre runs without voters.
 * Voting only seasons the next session when people show up.
 */
export function aiFallbackProtocol(dayKey = dayKeyFromDate()): CentreProtocol {
  const h = hashString(`centre:${dayKey}`);
  const dose = (h % 4) as DoseLevel;
  const motif = MOTIFS[(h >>> 3) % MOTIFS.length]!;
  return {
    dayKey,
    dose,
    motif,
    seed: h,
    source: 'ai',
    votingEnabled: true,
  };
}

export function protocolFromVote(
  optionId: string,
  dayKey = dayKeyFromDate()
): CentreProtocol | null {
  const option = VOTE_OPTIONS.find((o) => o.id === optionId);
  if (!option) return null;
  const seed = hashString(`vote:${dayKey}:${option.id}`);
  return {
    dayKey,
    dose: option.dose,
    motif: option.motif,
    seed,
    source: 'vote',
    votingEnabled: true,
  };
}
