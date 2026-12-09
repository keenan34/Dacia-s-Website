import type { IncomingMessage, ServerResponse } from "node:http";
import { buildNbaDefensePayload } from "./defense.ts";
import { buildNbaSlatePayload } from "./slate.ts";

/**
 * Scheduled pre-game snapshot endpoint (Vercel Cron: 5:50 PM CT Mon-Fri, 11:50 AM CT Sat-Sun).
 * Calls buildNbaSlatePayload (which persists pre-game sportsbook lines into Supabase nba_pregame_lines)
 * and warms the 30-team DvP defense cache.
 */
export default async function handler(
  req: IncomingMessage & { url?: string },
  res: ServerResponse,
) {
  try {
    const url = new URL(req.url ?? "/api/nba/snapshot", "http://localhost");
    const dateParam = url.searchParams.get("date") ?? undefined;

    const [slate, defense] = await Promise.all([
      buildNbaSlatePayload(dateParam, {
        propLineApiKey: process.env.PROPLINE_API_KEY,
        oddsApiKey: process.env.ODDS_API_KEY,
      }),
      buildNbaDefensePayload(),
    ]);

    const playersWithBookLines = slate.players.filter(
      (p) => p.bookLines && Object.keys(p.bookLines).length > 0,
    ).length;

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(
      JSON.stringify({
        ok: true,
        date: slate.date,
        games: slate.games.length,
        players: slate.players.length,
        playersWithBookLines,
        oddsSource: slate.oddsSource,
        defenseTeams: Object.keys(defense.teams).length,
        capturedAt: new Date().toISOString(),
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: false,
        error:
          err instanceof Error ? err.message : "Failed to snapshot NBA slate",
      }),
    );
  }
}
