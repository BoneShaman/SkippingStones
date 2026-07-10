import { redis, reddit } from '@devvit/web/server';
import type { CentreState, TripReport } from '../../shared/api';
import {
  VOTE_OPTIONS,
  aiFallbackProtocol,
  dayKeyFromDate,
  protocolFromVote,
  type CentreProtocol,
} from '../../shared/protocol';

const KEYS = {
  protocol: 'centre:protocol',
  sessions: 'centre:sessions',
  harmonySum: 'centre:harmonySum',
  reports: 'centre:reports',
  bestToday: 'centre:bestToday',
  votes: 'centre:votes',
  voterPrefix: 'centre:voter:',
} as const;

function parseStoredProtocol(raw: string | undefined): CentreProtocol | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as CentreProtocol;
    if (!parsed.dayKey || parsed.dose === undefined || !parsed.motif) return null;
    return { ...parsed, votingEnabled: parsed.votingEnabled ?? true };
  } catch {
    return null;
  }
}

async function readVoteTallies(): Promise<Record<string, number>> {
  const tallies: Record<string, number> = {};
  for (const option of VOTE_OPTIONS) {
    const n = await redis.get(`${KEYS.votes}:${option.id}`);
    tallies[option.id] = n ? parseInt(n, 10) : 0;
  }
  return tallies;
}

async function readReports(): Promise<TripReport[]> {
  const raw = await redis.get(KEYS.reports);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as TripReport[];
    return Array.isArray(list) ? list.slice(0, 8) : [];
  } catch {
    return [];
  }
}

/** Active protocol for today — vote winner if set, else AI fallback. */
export async function ensureProtocol(): Promise<CentreProtocol> {
  const today = dayKeyFromDate();
  const stored = parseStoredProtocol(await redis.get(KEYS.protocol));

  if (stored && stored.dayKey === today) {
    return stored;
  }

  const fallback = aiFallbackProtocol(today);
  await redis.set(KEYS.protocol, JSON.stringify(fallback));
  // New day: clear vote tallies / best so AI owns the morning
  for (const option of VOTE_OPTIONS) {
    await redis.del(`${KEYS.votes}:${option.id}`);
  }
  await redis.del(KEYS.bestToday);
  return fallback;
}

async function readBestToday(): Promise<TripReport | null> {
  const raw = await redis.get(KEYS.bestToday);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as TripReport;
  } catch {
    return null;
  }
}

function pickBest(reports: TripReport[], current: TripReport | null): TripReport | null {
  let best = current;
  for (const report of reports) {
    if (!best || report.harmony > best.harmony) best = report;
  }
  return best;
}

export async function getCentreState(postId: string): Promise<CentreState> {
  const [protocol, sessionsRaw, harmonyRaw, reports, bestToday, voteTallies, username] =
    await Promise.all([
      ensureProtocol(),
      redis.get(KEYS.sessions),
      redis.get(KEYS.harmonySum),
      readReports(),
      readBestToday(),
      readVoteTallies(),
      reddit.getCurrentUsername(),
    ]);

  const sessionsToday = sessionsRaw ? parseInt(sessionsRaw, 10) : 0;
  const harmonySum = harmonyRaw ? parseFloat(harmonyRaw) : 0;

  return {
    protocol,
    sessionsToday,
    avgHarmony: sessionsToday > 0 ? harmonySum / sessionsToday : 0,
    bestToday: pickBest(reports, bestToday),
    recentReports: reports,
    voteTallies,
    voteOptions: VOTE_OPTIONS,
    username: username ?? 'anonymous',
    postId,
  };
}

export async function submitSession(
  postId: string,
  input: {
    harmony: number;
    coverage: number;
    strokeCount: number;
    durationMs: number;
  }
): Promise<{ report: TripReport; centre: CentreState }> {
  const protocol = await ensureProtocol();
  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const harmony = Math.max(0, Math.min(1, input.harmony));
  const coverage = Math.max(0, Math.min(1, input.coverage));

  const report: TripReport = {
    username,
    harmony,
    coverage,
    dose: protocol.dose,
    motif: protocol.motif,
    at: Date.now(),
  };

  await redis.incrBy(KEYS.sessions, 1);
  const prevSum = (await redis.get(KEYS.harmonySum)) ?? '0';
  await redis.set(KEYS.harmonySum, String(parseFloat(prevSum) + harmony));

  const reports = await readReports();
  reports.unshift(report);
  await redis.set(KEYS.reports, JSON.stringify(reports.slice(0, 8)));

  const prevBest = await readBestToday();
  if (!prevBest || report.harmony > prevBest.harmony) {
    await redis.set(KEYS.bestToday, JSON.stringify(report));
  }

  void input.strokeCount;
  void input.durationMs;

  return { report, centre: await getCentreState(postId) };
}

/**
 * Vote seasons the protocol when people show up.
 * Below threshold, AI fallback keeps the centre playable.
 */
export async function castVote(
  postId: string,
  optionId: string
): Promise<{ centre: CentreState; applied: boolean; message: string }> {
  const protocol = await ensureProtocol();

  if (!protocol.votingEnabled) {
    return {
      centre: await getCentreState(postId),
      applied: false,
      message: 'Voting is off — AI protocol is running the centre.',
    };
  }

  const option = VOTE_OPTIONS.find((o) => o.id === optionId);
  if (!option) {
    return {
      centre: await getCentreState(postId),
      applied: false,
      message: 'Unknown protocol option.',
    };
  }

  const username = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const voterKey = `${KEYS.voterPrefix}${dayKeyFromDate()}:${username}`;
  const already = await redis.get(voterKey);
  if (already) {
    return {
      centre: await getCentreState(postId),
      applied: false,
      message: 'You already voted on today’s protocol.',
    };
  }

  await redis.set(voterKey, optionId);
  await redis.incrBy(`${KEYS.votes}:${optionId}`, 1);

  const tallies = await readVoteTallies();
  const totalVotes = Object.values(tallies).reduce((a, b) => a + b, 0);

  const VOTE_THRESHOLD = 3;
  if (totalVotes >= VOTE_THRESHOLD) {
    let winnerId = optionId;
    let best = -1;
    for (const [id, n] of Object.entries(tallies)) {
      if (n > best) {
        best = n;
        winnerId = id;
      }
    }
    const voted = protocolFromVote(winnerId);
    if (voted) {
      await redis.set(KEYS.protocol, JSON.stringify(voted));
    }
    return {
      centre: await getCentreState(postId),
      applied: true,
      message: 'Protocol shifted by the ward vote.',
    };
  }

  return {
    centre: await getCentreState(postId),
    applied: true,
    message: `Vote logged (${totalVotes}/${VOTE_THRESHOLD} to override AI).`,
  };
}
