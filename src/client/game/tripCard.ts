import type { CentreState, TripReport } from '../../shared/api';
import { DOSE_LABELS, MOTIF_LABELS } from '../../shared/protocol';

export type TripCardModel = {
  headline: string;
  compare: string;
  leadLine: string;
  isLead: boolean;
  shareText: string;
};

export function buildTripCardModel(
  report: TripReport,
  centre: CentreState,
  ritual: 'paint' | 'shells' | 'walk' = 'paint'
): TripCardModel {
  const best = centre.bestToday;
  const isLead =
    !!best &&
    best.username === report.username &&
    Math.abs(best.harmony - report.harmony) < 0.001;

  const vsAvg =
    centre.sessionsToday > 1 ? report.harmony - centre.avgHarmony : 0;

  const headline = isLead
    ? 'Ward lead'
    : report.harmony >= 0.75
      ? ritual === 'shells'
        ? 'Tide clear'
        : ritual === 'walk'
          ? 'Path found'
          : 'Pathway clear'
      : report.harmony >= 0.45
        ? 'Session settled'
        : 'Soft drift';

  const compare =
    centre.sessionsToday <= 1
      ? ritual === 'shells'
        ? 'First shells of the day'
        : ritual === 'walk'
          ? 'First walk of the day'
          : 'First brush of the day'
      : vsAvg >= 0.05
        ? `Above ward avg by ${(vsAvg * 100).toFixed(0)} pts`
        : vsAvg <= -0.05
          ? `Below ward avg by ${(Math.abs(vsAvg) * 100).toFixed(0)} pts`
          : 'Right on the ward average';

  const leadLine = best
    ? isLead
      ? 'You hold today’s pathway board'
      : `Lead stays with ${best.username} · ${(best.harmony * 100).toFixed(0)}%`
    : '';

  const room =
    ritual === 'shells'
      ? 'Shell shore'
      : ritual === 'walk'
        ? 'Nature walk'
        : 'Paint studio';

  const shareLines = [
    `Skipping Stones — ${room} trip report`,
    `${headline} · ${(report.harmony * 100).toFixed(0)}% harmony · ${(report.coverage * 100).toFixed(0)}% coverage`,
    `${DOSE_LABELS[report.dose]} · ${MOTIF_LABELS[report.motif]}`,
    compare,
  ];
  if (leadLine) shareLines.push(leadLine);
  shareLines.push(
    `${centre.sessionsToday} sessions today · ward avg ${(centre.avgHarmony * 100).toFixed(0)}%`,
    '',
    ritual === 'shells'
      ? 'Match the shells at the Monitoring Centre.'
      : ritual === 'walk'
        ? 'Walk the quiet path at the Monitoring Centre.'
        : 'Paint the pathway at the Monitoring Centre.'
  );

  return {
    headline,
    compare,
    leadLine,
    isLead,
    shareText: shareLines.join('\n'),
  };
}

export async function copyTripReport(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    } catch {
      return false;
    }
  }
}
