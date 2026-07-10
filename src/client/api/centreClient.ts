import type {
  CastVoteResponse,
  CentreInitResponse,
  CentreState,
  SubmitSessionRequest,
  SubmitSessionResponse,
  TripReport,
} from '../../shared/api';
import {
  VOTE_OPTIONS,
  aiFallbackProtocol,
  dayKeyFromDate,
  protocolFromVote,
} from '../../shared/protocol';

const DEMO = import.meta.env.VITE_DEMO === '1';
const STORAGE_KEY = 'skipping-stones-demo-centre';

type DemoStore = {
  dayKey: string;
  sessionsToday: number;
  harmonySum: number;
  recentReports: TripReport[];
  voteTallies: Record<string, number>;
  protocolJson: string;
  voters: string[];
};

function emptyTallies(): Record<string, number> {
  const tallies: Record<string, number> = {};
  for (const option of VOTE_OPTIONS) tallies[option.id] = 0;
  return tallies;
}

function freshStore(): DemoStore {
  const protocol = aiFallbackProtocol();
  return {
    dayKey: protocol.dayKey,
    sessionsToday: 0,
    harmonySum: 0,
    recentReports: [],
    voteTallies: emptyTallies(),
    protocolJson: JSON.stringify(protocol),
    voters: [],
  };
}

function readStore(): DemoStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshStore();
    const parsed = JSON.parse(raw) as DemoStore;
    if (parsed.dayKey !== dayKeyFromDate()) return freshStore();
    return parsed;
  } catch {
    return freshStore();
  }
}

function writeStore(store: DemoStore): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function toCentre(store: DemoStore): CentreState {
  const protocol = JSON.parse(store.protocolJson) as CentreState['protocol'];
  let bestToday: TripReport | null = null;
  for (const report of store.recentReports) {
    if (!bestToday || report.harmony > bestToday.harmony) bestToday = report;
  }
  return {
    protocol,
    sessionsToday: store.sessionsToday,
    avgHarmony:
      store.sessionsToday > 0 ? store.harmonySum / store.sessionsToday : 0,
    bestToday,
    recentReports: store.recentReports,
    voteTallies: store.voteTallies,
    voteOptions: VOTE_OPTIONS,
    username: 'demo-operator',
    postId: 'demo-local',
  };
}

async function demoCentre(): Promise<CentreInitResponse> {
  const centre = toCentre(readStore());
  return { type: 'centre', ...centre };
}

async function demoSession(
  body: SubmitSessionRequest
): Promise<SubmitSessionResponse> {
  const store = readStore();
  const protocol = JSON.parse(store.protocolJson) as CentreState['protocol'];
  const harmony = Math.max(0, Math.min(1, body.harmony));
  const coverage = Math.max(0, Math.min(1, body.coverage));
  const report: TripReport = {
    username: 'demo-operator',
    harmony,
    coverage,
    dose: protocol.dose,
    motif: protocol.motif,
    at: Date.now(),
  };
  store.sessionsToday += 1;
  store.harmonySum += harmony;
  store.recentReports = [report, ...store.recentReports].slice(0, 8);
  writeStore(store);
  return { type: 'session', report, centre: toCentre(store) };
}

async function demoVote(optionId: string): Promise<CastVoteResponse> {
  const store = readStore();
  if (store.voters.includes('demo-operator')) {
    return {
      type: 'vote',
      centre: toCentre(store),
      applied: false,
      message: 'You already voted on today’s protocol.',
    };
  }

  store.voters.push('demo-operator');
  store.voteTallies[optionId] = (store.voteTallies[optionId] ?? 0) + 1;

  const totalVotes = Object.values(store.voteTallies).reduce((a, b) => a + b, 0);
  const VOTE_THRESHOLD = 3;

  // Solo demo: one click counts as a full ward so you can feel the override.
  if (totalVotes >= 1) {
    const voted = protocolFromVote(optionId);
    if (voted) store.protocolJson = JSON.stringify(voted);
    writeStore(store);
    return {
      type: 'vote',
      centre: toCentre(store),
      applied: true,
      message:
        totalVotes >= VOTE_THRESHOLD
          ? 'Protocol shifted by the ward vote.'
          : 'Demo: vote applied immediately (prod needs 3).',
    };
  }

  writeStore(store);
  return {
    type: 'vote',
    centre: toCentre(store),
    applied: true,
    message: `Vote logged (${totalVotes}/${VOTE_THRESHOLD} to override AI).`,
  };
}

export function isDemoMode(): boolean {
  return DEMO;
}

export async function fetchCentre(): Promise<CentreInitResponse> {
  if (DEMO) return demoCentre();
  const response = await fetch('/api/centre');
  if (!response.ok) throw new Error(`API ${response.status}`);
  return (await response.json()) as CentreInitResponse;
}

export async function submitSession(
  body: SubmitSessionRequest
): Promise<SubmitSessionResponse> {
  if (DEMO) return demoSession(body);
  const response = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return (await response.json()) as SubmitSessionResponse;
}

export async function castVote(optionId: string): Promise<CastVoteResponse> {
  if (DEMO) return demoVote(optionId);
  const response = await fetch('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ optionId }),
  });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return (await response.json()) as CastVoteResponse;
}
