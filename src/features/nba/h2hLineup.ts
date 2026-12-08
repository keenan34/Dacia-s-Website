import type {
  H2hRotationPlayer,
  NbaH2hResponse,
  NbaPlayerSlateData,
} from "./types";

export interface H2hLineupDiff {
  sameCore: boolean;
  teamOutFromThen: string[];
  teamNewTonight: string[];
  oppOutFromThen: string[];
  oppNewTonight: string[];
}

export async function fetchH2hLineups(
  gameIds: string[],
): Promise<NbaH2hResponse> {
  const res = await fetch(
    `/api/nba/h2h?gameIds=${encodeURIComponent(gameIds.join(","))}`,
  );
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} loading H2H lineups`);
  }
  return (await res.json()) as NbaH2hResponse;
}

function lastName(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : full;
}

function compareTeamLineup(
  priorRotation: H2hRotationPlayer[] | undefined,
  tonightActive: NbaPlayerSlateData[],
): { outFromThen: string[]; newTonight: string[] } {
  if (!priorRotation || priorRotation.length === 0) {
    return { outFromThen: [], newTonight: [] };
  }
  const tonightIds = new Set(tonightActive.map((p) => p.id));
  const priorIds = new Set(priorRotation.map((p) => p.id));

  // Core players (18+ min) from that prior H2H game who are NOT active tonight
  const outFromThen = priorRotation
    .filter((p) => p.min >= 18 && !tonightIds.has(p.id))
    .slice(0, 4)
    .map((p) => `${lastName(p.name)} (${p.min}m)`);

  // Core players active tonight (18+ proj/avg min) who didn't play 15+ min in that prior H2H game
  const newTonight = tonightActive
    .filter((p) => (p.projMin ?? p.avgMin) >= 18 && !priorIds.has(p.id))
    .sort((a, b) => (b.projMin ?? b.avgMin) - (a.projMin ?? a.avgMin))
    .slice(0, 4)
    .map((p) => lastName(p.name));

  return { outFromThen, newTonight };
}

export function computeH2hLineupDiff(input: {
  gameRotations: Record<string, H2hRotationPlayer[]> | undefined;
  teamAbbr: string;
  opponentAbbr: string;
  slatePlayers: NbaPlayerSlateData[];
}): H2hLineupDiff | null {
  const { gameRotations, teamAbbr, opponentAbbr, slatePlayers } = input;
  if (!gameRotations || slatePlayers.length === 0) return null;

  const teamKey = teamAbbr.toUpperCase();
  const oppKey = opponentAbbr.toUpperCase();
  if (!gameRotations[teamKey]?.length && !gameRotations[oppKey]?.length) {
    return null;
  }

  const tonightTeam = slatePlayers.filter(
    (p) => p.teamAbbr.toUpperCase() === teamKey,
  );
  const tonightOpp = slatePlayers.filter(
    (p) => p.teamAbbr.toUpperCase() === oppKey,
  );

  const teamCmp = compareTeamLineup(gameRotations[teamKey], tonightTeam);
  const oppCmp = compareTeamLineup(gameRotations[oppKey], tonightOpp);

  const sameCore =
    teamCmp.outFromThen.length === 0 &&
    teamCmp.newTonight.length === 0 &&
    oppCmp.outFromThen.length === 0 &&
    oppCmp.newTonight.length === 0;

  return {
    sameCore,
    teamOutFromThen: teamCmp.outFromThen,
    teamNewTonight: teamCmp.newTonight,
    oppOutFromThen: oppCmp.outFromThen,
    oppNewTonight: oppCmp.newTonight,
  };
}
