import type {
  CentreProtocol,
  DoseLevel,
  Motif,
  VoteOption,
} from './protocol';

export type TripReport = {
  username: string;
  harmony: number;
  coverage: number;
  dose: DoseLevel;
  motif: Motif;
  at: number;
};

export type CentreState = {
  protocol: CentreProtocol;
  sessionsToday: number;
  avgHarmony: number;
  bestToday: TripReport | null;
  recentReports: TripReport[];
  voteTallies: Record<string, number>;
  voteOptions: VoteOption[];
  username: string;
  postId: string;
};

export type CentreInitResponse = {
  type: 'centre';
} & CentreState;

export type SubmitSessionRequest = {
  harmony: number;
  coverage: number;
  strokeCount: number;
  durationMs: number;
};

export type SubmitSessionResponse = {
  type: 'session';
  report: TripReport;
  centre: CentreState;
};

export type CastVoteRequest = {
  optionId: string;
};

export type CastVoteResponse = {
  type: 'vote';
  centre: CentreState;
  applied: boolean;
  message: string;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
