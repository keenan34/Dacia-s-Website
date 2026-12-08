import type { IncomingMessage, ServerResponse } from "node:http";

const ESPN_HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; DaciasDisciplesNBA/1.0)",
  Accept: "application/json",
};

interface H2hRotationPlayer {
  id: string;
  name: string;
  min: number;
}

function parseMin(raw: string | undefined): number {
  if (!raw) return 0;
  const n = Number.parseFloat(String(raw));
  return Number.isFinite(n) ? n : 0;
}

async function fetchGameRotation(
  gameId: string,
): Promise<Record<string, H2hRotationPlayer[]>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${encodeURIComponent(gameId)}`,
      { headers: ESPN_HEADERS, signal: controller.signal },
    );
    if (!res.ok) return {};
    const summary = (await res.json()) as {
      boxscore?: {
        players?: Array<{
          team?: { abbreviation?: string };
          statistics?: Array<{
            labels?: string[];
            athletes?: Array<{
              didNotPlay?: boolean;
              athlete?: { id?: string; displayName?: string };
              stats?: string[];
            }>;
          }>;
        }>;
      };
    };

    const byTeam: Record<string, H2hRotationPlayer[]> = {};

    for (const teamBlock of summary?.boxscore?.players ?? []) {
      const teamAbbr = teamBlock.team?.abbreviation?.toUpperCase();
      if (!teamAbbr) continue;
      const group = teamBlock.statistics?.[0];
      const labels = (group?.labels ?? []).map((l) => l.toUpperCase());
      const iMin = labels.indexOf("MIN");
      if (iMin < 0) continue;

      const rotation: H2hRotationPlayer[] = [];
      for (const row of group?.athletes ?? []) {
        if (row.didNotPlay) continue;
        const id = row.athlete?.id;
        const name = row.athlete?.displayName;
        if (!id || !name) continue;
        const min = parseMin(row.stats?.[iMin]);
        if (min >= 15) {
          rotation.push({ id: String(id), name, min: Math.round(min) });
        }
      }

      rotation.sort((a, b) => b.min - a.min);
      byTeam[teamAbbr] = rotation;
    }

    return byTeam;
  } catch {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse,
) {
  try {
    const url = new URL(req.url ?? "/api/nba/h2h", "http://localhost");
    const rawIds = (url.searchParams.get("gameIds") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^\d{6,14}$/.test(s));

    const uniqueIds = Array.from(new Set(rawIds)).slice(0, 20);
    const games: Record<string, Record<string, H2hRotationPlayer[]>> = {};

    let nextIdx = 0;
    const workers = Array.from(
      { length: Math.min(8, uniqueIds.length) },
      async () => {
        while (nextIdx < uniqueIds.length) {
          const id = uniqueIds[nextIdx++];
          games[id] = await fetchGameRotation(id);
        }
      },
    );
    await Promise.all(workers);

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=43200, stale-while-revalidate=86400",
    );
    res.end(JSON.stringify({ games }));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Failed to load H2H lineups",
      }),
    );
  }
}
